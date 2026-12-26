import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Bookmark, BookmarkDataset, BookmarkOverride, OverrideMap, QuickFilter, SortKey, ViewMode } from './types'
import {
  firstThumb,
  formatDate,
  hasLinks,
  hasMedia,
  hasNote,
  hasQuoted,
  searchHaystack,
} from './lib/format'
import {
  FIXED_FOLDERS,
  applyOverride,
  compactOverride,
  downloadOverrides,
  parseOverrides,
  readOverrides,
  writeOverrides,
} from './lib/overrides'
import { Avatar } from './components/Avatar'
import { FolderSidebar } from './components/FolderSidebar'
import {
  GridIcon,
  ListIcon,
  MenuIcon,
  MoonIcon,
  SearchIcon,
  SunIcon,
  VerifiedIcon,
} from './components/Icons'
import { MediaBlock } from './components/MediaBlock'
import { OrganizeControls } from './components/OrganizeControls'
import { PostPreview } from './components/PostPreview'
import { TagPills } from './components/TagPills'

const PAGE_SIZE = 40
const HOVER_DELAY = 120
const TOP_TAGS = 24

type IndexedBookmark = Bookmark & { haystack: string }

type HoverState = {
  id: string
  anchor: HTMLElement
}

function readStored<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  try {
    const value = localStorage.getItem(key)
    if (value && (allowed as readonly string[]).includes(value)) return value as T
  } catch {
    /* ignore */
  }
  return fallback
}

function usePrefersTouch() {
  const [touch, setTouch] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(hover: none), (pointer: coarse)').matches : false,
  )
  useEffect(() => {
    const media = window.matchMedia('(hover: none), (pointer: coarse)')
    const onChange = () => setTouch(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return touch
}

export default function App() {
  const [dataset, setDataset] = useState<BookmarkDataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<OverrideMap>(() => readOverrides())
  const [query, setQuery] = useState('')
  const [folder, setFolder] = useState<string | null>(null)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [tagQuery, setTagQuery] = useState('')
  const [quick, setQuick] = useState<QuickFilter>('all')
  const [sort, setSort] = useState<SortKey>(() => readStored('shelf-sort', 'recent', ['recent', 'newest', 'liked', 'bookmarked']))
  const [view, setView] = useState<ViewMode>(() => readStored('shelf-view', 'list', ['list', 'grid']))
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('shelf-theme') === 'dark'
    } catch {
      return false
    }
  })
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [hover, setHover] = useState<HoverState | null>(null)
  const [modalId, setModalId] = useState<string | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const touch = usePrefersTouch()
  const openTimer = useRef<number | null>(null)
  const closeTimer = useRef<number | null>(null)
  const hoverRef = useRef<HoverState | null>(null)
  const importRef = useRef<HTMLInputElement>(null)

  const folders = useMemo(() => (dataset?.folders?.length ? dataset.folders : [...FIXED_FOLDERS]), [dataset])

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('shelf-theme', dark ? 'dark' : 'light')
    } catch {
      /* ignore */
    }
  }, [dark])

  useEffect(() => {
    try {
      localStorage.setItem('shelf-sort', sort)
      localStorage.setItem('shelf-view', view)
    } catch {
      /* ignore */
    }
  }, [sort, view])

  useEffect(() => {
    writeOverrides(overrides)
  }, [overrides])

  useEffect(() => {
    let cancelled = false
    fetch('/data/bookmarks.json')
      .then((response) => {
        if (!response.ok) throw new Error(`Could not load bookmarks (${response.status})`)
        return response.json() as Promise<BookmarkDataset>
      })
      .then((data) => {
        if (!cancelled) setDataset(data)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load bookmarks')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const sourceById = useMemo(() => {
    const map = new Map<string, Bookmark>()
    for (const bookmark of dataset?.bookmarks || []) map.set(bookmark.id, bookmark)
    return map
  }, [dataset])

  const organized = useMemo<Bookmark[]>(() => {
    if (!dataset) return []
    return dataset.bookmarks.map((bookmark) => applyOverride(bookmark, overrides[bookmark.id], folders))
  }, [dataset, overrides, folders])

  const indexed = useMemo<IndexedBookmark[]>(() => {
    return organized.map((bookmark) => ({ ...bookmark, haystack: searchHaystack(bookmark) }))
  }, [organized])

  const byId = useMemo(() => {
    const map = new Map<string, IndexedBookmark>()
    for (const bookmark of indexed) map.set(bookmark.id, bookmark)
    return map
  }, [indexed])

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = Object.fromEntries(folders.map((name) => [name, 0]))
    for (const bookmark of organized) counts[bookmark.folder] = (counts[bookmark.folder] || 0) + 1
    return counts
  }, [organized, folders])

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const bookmark of organized) {
      for (const tag of bookmark.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [organized])

  const allTags = useMemo(() => tagCounts.map(([tag]) => tag), [tagCounts])
  const sidebarTags = useMemo(() => {
    const selected = tagCounts.filter(([tag]) => selectedTags.includes(tag))
    const rest = tagCounts.filter(([tag]) => !selectedTags.includes(tag)).slice(0, TOP_TAGS)
    return [...selected, ...rest]
  }, [tagCounts, selectedTags])

  const notesExist = organized.some(hasNote)

  const searched = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return indexed
    return indexed.filter((bookmark) => bookmark.haystack.includes(needle))
  }, [indexed, query])

  const afterTags = useMemo(() => {
    if (!selectedTags.length) return searched
    return searched.filter((bookmark) => selectedTags.every((tag) => bookmark.tags.includes(tag)))
  }, [searched, selectedTags])

  const afterFolder = useMemo(() => {
    if (!folder) return afterTags
    return afterTags.filter((bookmark) => bookmark.folder === folder)
  }, [afterTags, folder])

  const quickCounts = useMemo(() => {
    return {
      all: afterFolder.length,
      media: afterFolder.filter(hasMedia).length,
      links: afterFolder.filter(hasLinks).length,
      quoted: afterFolder.filter(hasQuoted).length,
      note: afterFolder.filter(hasNote).length,
    }
  }, [afterFolder])

  const afterQuick = useMemo(() => {
    return afterFolder.filter((bookmark) => {
      if (quick === 'media') return hasMedia(bookmark)
      if (quick === 'links') return hasLinks(bookmark)
      if (quick === 'quoted') return hasQuoted(bookmark)
      if (quick === 'note') return hasNote(bookmark)
      return true
    })
  }, [afterFolder, quick])

  const filtered = useMemo(() => {
    const next = [...afterQuick]
    next.sort((a, b) => {
      if (sort === 'newest') return (b.createdAt || b.date).localeCompare(a.createdAt || a.date)
      if (sort === 'liked') return b.currentLikes - a.currentLikes || a.order - b.order
      if (sort === 'bookmarked') return b.currentBookmarks - a.currentBookmarks || a.order - b.order
      return a.order - b.order
    })
    return next
  }, [afterQuick, sort])

  const filterKey = `${query}|${folder}|${selectedTags.join(',')}|${quick}|${sort}|${view}`
  const [pageKey, setPageKey] = useState(filterKey)
  if (pageKey !== filterKey) {
    setPageKey(filterKey)
    setVisibleCount(PAGE_SIZE)
  }

  const visible = filtered.slice(0, visibleCount)
  const hoverBookmark = hover ? byId.get(hover.id) : undefined
  const modalBookmark = modalId ? byId.get(modalId) : undefined
  const total = dataset?.count || indexed.length

  function patchOverride(id: string, patch: BookmarkOverride) {
    const source = sourceById.get(id)
    if (!source) return
    setOverrides((current) => {
      const merged = { ...current[id], ...patch }
      const compact = compactOverride(source, merged, folders)
      const next = { ...current }
      if (compact) next[id] = compact
      else delete next[id]
      return next
    })
  }

  function toggleTag(tag: string) {
    setSelectedTags((current) => (current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag]))
  }

  function clearTimers() {
    if (openTimer.current) window.clearTimeout(openTimer.current)
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    openTimer.current = null
    closeTimer.current = null
  }

  function scheduleOpen(id: string, anchor: HTMLElement) {
    if (touch) return
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    closeTimer.current = null
    if (hoverRef.current?.id === id) return
    if (openTimer.current) window.clearTimeout(openTimer.current)
    openTimer.current = window.setTimeout(() => {
      const next = { id, anchor }
      hoverRef.current = next
      setHover(next)
    }, HOVER_DELAY)
  }

  function scheduleClose() {
    if (openTimer.current) window.clearTimeout(openTimer.current)
    openTimer.current = null
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => {
      hoverRef.current = null
      setHover(null)
    }, 140)
  }

  function keepOpen() {
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    closeTimer.current = null
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setModalId(null)
        setMenuOpen(false)
        setMobileOpen(false)
        hoverRef.current = null
        setHover(null)
      }
    }
    function onScroll(event: Event) {
      const target = event.target
      if (target instanceof Element && target.closest('.hover-card, .modal-sheet, .folder-sidebar')) return
      hoverRef.current = null
      setHover(null)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      clearTimers()
    }
  }, [])

  async function importOverrides(file: File) {
    try {
      const parsed = parseOverrides(JSON.parse(await file.text()) as unknown)
      setOverrides((current) => ({ ...current, ...parsed }))
    } catch {
      setError('Could not import overrides.json')
    }
  }

  function organizeFor(bookmark: Bookmark) {
    return (
      <OrganizeControls
        key={`${bookmark.id}:${bookmark.userNote || ''}`}
        bookmark={bookmark}
        folders={folders}
        allTags={allTags}
        onFolder={(next) => patchOverride(bookmark.id, { folder: next })}
        onTags={(tags) => patchOverride(bookmark.id, { tags })}
        onNote={(userNote) => patchOverride(bookmark.id, { userNote })}
      />
    )
  }

  const quickFilters: Array<[QuickFilter, string, number]> = [
    ['all', 'All', quickCounts.all],
    ['media', 'With Media', quickCounts.media],
    ['links', 'With External Links', quickCounts.links],
    ['quoted', 'Quoted Posts', quickCounts.quoted],
  ]
  if (notesExist) quickFilters.push(['note', 'Has Note', quickCounts.note])

  return (
    <div className={`app-frame${sidebarCollapsed ? ' is-collapsed' : ''}`}>
      {dataset ? (
        <FolderSidebar
          folders={folders}
          folderCounts={folderCounts}
          total={organized.length}
          selectedFolder={folder}
          onSelectFolder={setFolder}
          tags={sidebarTags}
          selectedTags={selectedTags}
          tagQuery={tagQuery}
          onTagQuery={setTagQuery}
          onToggleTag={toggleTag}
          onClearTags={() => setSelectedTags([])}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />
      ) : null}

      <div className="app-shell">
        <header className="topbar">
          <div className="brand">
            <button
              type="button"
              className="icon-btn sidebar-toggle"
              onClick={() => {
                if (window.matchMedia('(max-width: 900px)').matches) setMobileOpen(true)
                else setSidebarCollapsed((value) => !value)
              }}
              aria-label="Toggle folders"
            >
              <MenuIcon />
            </button>
            <span className="brand-mark" aria-hidden="true" />
            <div>
              <h1>Bookmark Shelf</h1>
              <p>
                {dataset ? `${filtered.length} of ${total} saved posts` : 'Loading saved posts'}
                {dataset?.generatedAt ? ` · updated ${dataset.generatedAt}` : ''}
              </p>
            </div>
          </div>
          <div className="top-actions">
            <label className="search-field">
              <SearchIcon />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search notes, posts, authors, folders, tags, links"
                aria-label="Search bookmarks"
              />
            </label>
            <div className="menu-wrap">
              <button type="button" className="icon-btn" onClick={() => setMenuOpen((value) => !value)} aria-label="Overrides menu">
                ⋯
              </button>
              {menuOpen ? (
                <div className="menu-pop">
                  <button
                    type="button"
                    onClick={() => {
                      downloadOverrides(overrides)
                      setMenuOpen(false)
                    }}
                  >
                    Export Overrides
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      importRef.current?.click()
                      setMenuOpen(false)
                    }}
                  >
                    Import Overrides
                  </button>
                </div>
              ) : null}
              <input
                ref={importRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void importOverrides(file)
                  event.target.value = ''
                }}
              />
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setDark((value) => !value)}
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {dark ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
        </header>

        {error ? <div className="status-banner">{error}</div> : null}
        {!dataset && !error ? <div className="status-banner">Loading bookmarks…</div> : null}

        {dataset ? (
          <>
            {selectedTags.length ? (
              <div className="active-tags">
                {selectedTags.map((tag) => (
                  <button key={tag} type="button" className="tag-pill is-active" onClick={() => toggleTag(tag)}>
                    {tag} ×
                  </button>
                ))}
                <button type="button" className="text-btn" onClick={() => setSelectedTags([])}>
                  Clear tags
                </button>
              </div>
            ) : null}

            <section className="toolbar">
              <div className="chip-row" role="group" aria-label="Quick filters">
                {quickFilters.map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    className={`chip${quick === key ? ' is-active' : ''}`}
                    onClick={() => setQuick(key)}
                  >
                    {label} <span>{count}</span>
                  </button>
                ))}
              </div>
              <div className="toolbar-right">
                <label className="sort-field">
                  Sort
                  <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
                    <option value="recent">Recently Bookmarked</option>
                    <option value="newest">Newest Post Date</option>
                    <option value="liked">Most Liked</option>
                    <option value="bookmarked">Most Bookmarked</option>
                  </select>
                </label>
                <div className="view-toggle" role="group" aria-label="View">
                  <button
                    type="button"
                    className={view === 'list' ? 'is-active' : ''}
                    onClick={() => setView('list')}
                    aria-label="List view"
                  >
                    <ListIcon />
                  </button>
                  <button
                    type="button"
                    className={view === 'grid' ? 'is-active' : ''}
                    onClick={() => setView('grid')}
                    aria-label="Card grid view"
                  >
                    <GridIcon />
                  </button>
                </div>
              </div>
            </section>

            {filtered.length === 0 ? (
              <div className="empty-state">No bookmarks match that search.</div>
            ) : view === 'list' ? (
              <ol className="bookmark-list">
                {visible.map((bookmark) => (
                  <li key={bookmark.id}>
                    <article
                      className="bookmark-row"
                      onMouseEnter={(event) => scheduleOpen(bookmark.id, event.currentTarget)}
                      onMouseLeave={scheduleClose}
                      onFocus={(event) => scheduleOpen(bookmark.id, event.currentTarget)}
                    >
                      <Avatar src={bookmark.avatarUrl} name={bookmark.authorName} handle={bookmark.handle} size={40} />
                      <div className="row-main">
                        <div className="row-kicker">
                          <span className="theme-tag">{bookmark.folder}</span>
                          <span>{formatDate(bookmark.date)}</span>
                        </div>
                        <a className="row-title" href={bookmark.url} target="_blank" rel="noreferrer noopener">
                          {bookmark.note}
                        </a>
                        <p className="row-excerpt">{bookmark.excerpt}</p>
                        {bookmark.userNote ? <p className="user-note">{bookmark.userNote}</p> : null}
                        <TagPills tags={bookmark.tags} activeTags={selectedTags} onTagClick={toggleTag} />
                        {organizeFor(bookmark)}
                        <div className="row-author">
                          <strong>{bookmark.authorName}</strong>
                          {bookmark.verified && bookmark.verifiedType !== 'none' ? (
                            <VerifiedIcon kind={bookmark.verifiedType} size={14} />
                          ) : null}
                          <span>@{bookmark.handle}</span>
                        </div>
                      </div>
                      <div className="row-side">
                        {firstThumb(bookmark) ? (
                          <img className="row-thumb" src={firstThumb(bookmark) || ''} alt="" referrerPolicy="no-referrer" loading="lazy" />
                        ) : null}
                        <button type="button" className="preview-btn" onClick={() => setModalId(bookmark.id)}>
                          Preview
                        </button>
                      </div>
                    </article>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="bookmark-grid">
                {visible.map((bookmark) => (
                  <article
                    key={bookmark.id}
                    className="grid-card"
                    onMouseEnter={(event) => scheduleOpen(bookmark.id, event.currentTarget)}
                    onMouseLeave={scheduleClose}
                  >
                    <div className="grid-media">
                      {bookmark.media?.length ? (
                        <MediaBlock media={bookmark.media} size="grid" />
                      ) : firstThumb(bookmark) ? (
                        <img src={firstThumb(bookmark) || ''} alt="" referrerPolicy="no-referrer" loading="lazy" />
                      ) : (
                        <div className="grid-empty">No image</div>
                      )}
                    </div>
                    <div className="grid-body">
                      <div className="row-kicker">
                        <span className="theme-tag">{bookmark.folder}</span>
                      </div>
                      <a className="row-title" href={bookmark.url} target="_blank" rel="noreferrer noopener">
                        {bookmark.note}
                      </a>
                      {bookmark.userNote ? <p className="user-note">{bookmark.userNote}</p> : null}
                      <TagPills tags={bookmark.tags} activeTags={selectedTags} onTagClick={toggleTag} />
                      {organizeFor(bookmark)}
                      <div className="row-author">
                        <Avatar src={bookmark.avatarUrl} name={bookmark.authorName} handle={bookmark.handle} size={22} />
                        <span className="grid-author-text">
                          <strong>{bookmark.authorName}</strong>
                          <span>@{bookmark.handle}</span>
                        </span>
                      </div>
                      <button type="button" className="preview-btn" onClick={() => setModalId(bookmark.id)}>
                        Preview
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {visibleCount < filtered.length ? (
              <div className="load-more-wrap">
                <button type="button" className="load-more" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
                  Load more · {filtered.length - visibleCount} remaining
                </button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {hover && hoverBookmark && !touch
        ? createPortal(
            <HoverCard
              bookmark={hoverBookmark}
              anchor={hover.anchor}
              activeTags={selectedTags}
              onTagClick={toggleTag}
              onEnter={keepOpen}
              onLeave={scheduleClose}
            />,
            document.body,
          )
        : null}

      {modalBookmark
        ? createPortal(
            <div className="modal-backdrop" onClick={() => setModalId(null)}>
              <div
                className="modal-sheet"
                role="dialog"
                aria-modal="true"
                aria-label="Post preview"
                onClick={(event) => event.stopPropagation()}
              >
                <PostPreview
                  bookmark={modalBookmark}
                  onClose={() => setModalId(null)}
                  activeTags={selectedTags}
                  onTagClick={toggleTag}
                  organize={organizeFor(modalBookmark)}
                />
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

function vhSafe() {
  return Math.max(240, window.innerHeight - 20)
}

function HoverCard({
  bookmark,
  anchor,
  activeTags,
  onTagClick,
  onEnter,
  onLeave,
}: {
  bookmark: Bookmark
  anchor: HTMLElement
  activeTags: string[]
  onTagClick: (tag: string) => void
  onEnter: () => void
  onLeave: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: 0, top: 0, ready: false })

  useLayoutEffect(() => {
    const card = ref.current
    if (!card) return

    function place() {
      const node = ref.current
      if (!node) return
      const rect = anchor.getBoundingClientRect()
      const pad = 10
      const width = node.offsetWidth
      const height = Math.min(node.offsetHeight, vhSafe())
      const vw = window.innerWidth
      const vh = window.innerHeight
      let left = rect.left
      if (left + width > vw - pad) left = vw - width - pad
      if (left < pad) left = pad

      const below = rect.bottom + 8
      const above = rect.top - height - 8
      let top = below
      if (below + height > vh - pad && above >= pad) top = above
      if (top + height > vh - pad) top = vh - height - pad
      if (top < pad) top = pad
      setPos({ left, top, ready: true })
    }

    place()
    const observer = new ResizeObserver(place)
    observer.observe(card)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [anchor, bookmark.id])

  return (
    <div
      ref={ref}
      className={`hover-card${pos.ready ? ' is-ready' : ''}`}
      style={{ left: pos.left, top: pos.top }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <PostPreview bookmark={bookmark} activeTags={activeTags} onTagClick={onTagClick} />
    </div>
  )
}

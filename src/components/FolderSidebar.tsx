import { FolderIcon, SearchIcon, TagIcon } from './Icons'

type FolderSidebarProps = {
  folders: string[]
  folderCounts: Record<string, number>
  total: number
  selectedFolder: string | null
  onSelectFolder: (folder: string | null) => void
  tags: Array<[string, number]>
  selectedTags: string[]
  tagQuery: string
  onTagQuery: (value: string) => void
  onToggleTag: (tag: string) => void
  onClearTags: () => void
  collapsed: boolean
  mobileOpen: boolean
  onCloseMobile: () => void
}

export function FolderSidebar({
  folders,
  folderCounts,
  total,
  selectedFolder,
  onSelectFolder,
  tags,
  selectedTags,
  tagQuery,
  onTagQuery,
  onToggleTag,
  onClearTags,
  collapsed,
  mobileOpen,
  onCloseMobile,
}: FolderSidebarProps) {
  const visibleTags = tags.filter(([tag]) => !tagQuery.trim() || tag.includes(tagQuery.trim().toLowerCase()))

  return (
    <>
      {mobileOpen ? <button type="button" className="sidebar-backdrop" aria-label="Close folders" onClick={onCloseMobile} /> : null}
      <aside className={`folder-sidebar${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-open' : ''}`} aria-label="Folders and tags">
        <div className="sidebar-section">
          <h2>Folders</h2>
          <button
            type="button"
            className={`folder-item${selectedFolder === null ? ' is-active' : ''}`}
            onClick={() => {
              onSelectFolder(null)
              onCloseMobile()
            }}
          >
            <FolderIcon />
            <span>All Bookmarks</span>
            <em>{total}</em>
          </button>
          {folders.map((folder) => (
            <button
              key={folder}
              type="button"
              className={`folder-item${selectedFolder === folder ? ' is-active' : ''}`}
              onClick={() => {
                onSelectFolder(folder)
                onCloseMobile()
              }}
            >
              <FolderIcon />
              <span>{folder}</span>
              <em>{folderCounts[folder] || 0}</em>
            </button>
          ))}
        </div>

        <div className="sidebar-section">
          <div className="sidebar-heading">
            <h2>Tags</h2>
            {selectedTags.length ? (
              <button type="button" className="text-btn" onClick={onClearTags}>
                Clear
              </button>
            ) : null}
          </div>
          <label className="tag-filter">
            <SearchIcon size={14} />
            <input
              value={tagQuery}
              onChange={(event) => onTagQuery(event.target.value)}
              placeholder="Filter tags"
              aria-label="Filter tags"
            />
          </label>
          <div className="sidebar-tags">
            {visibleTags.map(([tag, count]) => (
              <button
                key={tag}
                type="button"
                className={`folder-item tag-item${selectedTags.includes(tag) ? ' is-active' : ''}`}
                onClick={() => onToggleTag(tag)}
              >
                <TagIcon />
                <span>{tag}</span>
                <em>{count}</em>
              </button>
            ))}
          </div>
        </div>
      </aside>
    </>
  )
}

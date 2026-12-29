import type { Bookmark, BookmarkOverride, OverrideMap } from '../types'

export const OVERRIDE_KEY = 'shelf-overrides-v1'

export const FIXED_FOLDERS = [
  'AI Music & Video',
  'Sci-Fi Art & Worldbuilding',
  'Games',
  'Game Dev & 3D',
  'AI Models & Agents',
  'Linux, Mac & Desktop Apps',
  'Hardware & Homelab',
  'Security & Privacy',
  'Space & Science',
  'Everything Else',
] as const

export function normTag(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function isFixedFolder(folder: string, folders: readonly string[] = FIXED_FOLDERS): boolean {
  return folders.includes(folder)
}

export function readOverrides(): OverrideMap {
  try {
    const raw = localStorage.getItem(OVERRIDE_KEY)
    if (!raw) return {}
    return parseOverrides(JSON.parse(raw) as unknown)
  } catch {
    return {}
  }
}

export function writeOverrides(overrides: OverrideMap) {
  try {
    localStorage.setItem(OVERRIDE_KEY, JSON.stringify(overrides))
  } catch {
    /* ignore quota / private mode */
  }
}

export function parseOverrides(value: unknown): OverrideMap {
  const source =
    value && typeof value === 'object' && !Array.isArray(value) && 'overrides' in value
      ? (value as { overrides: unknown }).overrides
      : value
  const entries: Array<[string, unknown]> = Array.isArray(source)
    ? source
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item) => [String(item.id || item.url || ''), item])
    : source && typeof source === 'object'
      ? Object.entries(source as Record<string, unknown>)
      : []

  const next: OverrideMap = {}
  for (const [rawKey, rawValue] of entries) {
    const id = idFromKey(rawKey)
    if (!id) continue
    const parsed = parseOverride(rawValue)
    if (parsed) next[id] = { ...next[id], ...parsed }
  }
  return next
}

function parseOverride(value: unknown): BookmarkOverride | null {
  if (typeof value === 'string') return { folder: value }
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const next: BookmarkOverride = {}
  if (typeof record.folder === 'string' && record.folder.trim()) next.folder = record.folder.trim()
  if (Array.isArray(record.tags)) {
    next.tags = uniqueTags(record.tags.map((tag) => normTag(String(tag))).filter(Boolean))
  }
  if (typeof record.userNote === 'string') next.userNote = record.userNote
  return Object.keys(next).length ? next : null
}

function idFromKey(key: string): string {
  const trimmed = key.trim()
  const match = trimmed.match(/\/status\/(\d+)/)
  return match ? match[1] : trimmed
}

export function uniqueTags(tags: string[]): string[] {
  const seen = new Set<string>()
  const next: string[] = []
  for (const tag of tags) {
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    next.push(tag)
  }
  return next
}

export function applyOverride(bookmark: Bookmark, override: BookmarkOverride | undefined, folders: readonly string[]): Bookmark {
  if (!override) return bookmark
  const folder = override.folder && isFixedFolder(override.folder, folders) ? override.folder : bookmark.folder
  const tags = override.tags ? uniqueTags(override.tags.map(normTag).filter(Boolean)) : bookmark.tags
  const userNote = override.userNote !== undefined ? override.userNote : bookmark.userNote
  return {
    ...bookmark,
    folder,
    folderIndex: Math.max(0, folders.indexOf(folder)),
    tags,
    userNote,
    overridden: true,
  }
}

export function compactOverride(
  bookmark: Bookmark,
  override: BookmarkOverride,
  folders: readonly string[],
): BookmarkOverride | null {
  const next: BookmarkOverride = {}
  if (override.folder && isFixedFolder(override.folder, folders) && override.folder !== bookmark.folder) {
    next.folder = override.folder
  }
  if (override.tags) {
    const tags = uniqueTags(override.tags.map(normTag).filter(Boolean))
    if (tags.join('\0') !== bookmark.tags.join('\0')) next.tags = tags
  }
  if (override.userNote !== undefined && override.userNote !== (bookmark.userNote || '')) {
    next.userNote = override.userNote
  }
  return Object.keys(next).length ? next : null
}

export function downloadOverrides(overrides: OverrideMap) {
  const blob = new Blob([JSON.stringify(overrides, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'overrides.json'
  link.click()
  URL.revokeObjectURL(url)
}

import type { Bookmark, MediaItem, QuotedPost } from '../types'

const TCO_TRAIL = /(?:\s*https?:\/\/t\.co\/[A-Za-z0-9]+)+\s*$/g
const URL_SPLIT = /(https?:\/\/[^\s]+)/g

export function cleanPostText(text: string | null | undefined): string {
  if (!text) return ''
  return text.replace(/\u00a0/g, ' ').replace(TCO_TRAIL, '').trim()
}

export function splitTextLinks(text: string): Array<{ type: 'text' | 'link'; value: string }> {
  const parts = text.split(URL_SPLIT).filter(Boolean)
  return parts.map((part) =>
    /^https?:\/\//.test(part) ? { type: 'link' as const, value: part } : { type: 'text' as const, value: part },
  )
}

export function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href
  } catch {
    return null
  }
  return null
}

export function largerAvatar(url: string | null | undefined): string | null {
  if (!url) return null
  return url.replace('_normal.', '_400x400.')
}

export function twimg(url: string, size: 'small' | 'medium' | 'large' = 'medium'): string {
  try {
    const parsed = new URL(url)
    if (parsed.hostname.endsWith('twimg.com')) {
      parsed.searchParams.set('name', size)
      return parsed.toString()
    }
  } catch {
    return url
  }
  return url
}

export function mediaSrc(item: MediaItem, size: 'small' | 'medium' | 'large' = 'medium'): string | null {
  const raw = item.type === 'photo' ? item.url : item.preview_image_url || item.url
  const safe = safeHttpUrl(raw)
  return safe ? twimg(safe, size) : null
}

export function isPlayable(item: MediaItem): boolean {
  return (item.type === 'video' || item.type === 'animated_gif') && Boolean(safeHttpUrl(item.video_url))
}

export function formatDuration(ms: number | null | undefined): string | null {
  if (!ms || ms < 0) return null
  const total = Math.round(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function compactNumber(value: number | null | undefined): string {
  const n = Number(value) || 0
  if (n >= 1_000_000) {
    const scaled = n / 1_000_000
    return `${scaled >= 10 ? Math.round(scaled) : scaled.toFixed(1).replace(/\.0$/, '')}M`
  }
  if (n >= 1_000) {
    const scaled = n / 1_000
    return `${scaled >= 10 ? Math.round(scaled) : scaled.toFixed(1).replace(/\.0$/, '')}K`
  }
  return String(n)
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value.includes('T') ? value : `${value}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function initials(name: string, handle: string): string {
  const source = (name || handle || '?').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return source.slice(0, 2).toUpperCase()
}

export function hasMedia(bookmark: Bookmark): boolean {
  if ((bookmark.media || []).some((item) => mediaSrc(item))) return true
  const quoted = bookmark.quotedPost
  if (quoted && quoted.available !== false) {
    return (quoted.media || []).some((item) => mediaSrc(item))
  }
  return false
}

export function hasQuoted(bookmark: Bookmark): boolean {
  return Boolean(bookmark.quotedPost)
}

export function hasLinks(bookmark: Bookmark): boolean {
  return (bookmark.links || []).length > 0
}

export function hasNote(bookmark: Bookmark): boolean {
  return Boolean((bookmark.userNote || '').trim())
}

export function firstThumb(bookmark: Bookmark): string | null {
  for (const item of bookmark.media || []) {
    const src = mediaSrc(item, 'small')
    if (src) return src
  }
  const quoted = bookmark.quotedPost
  if (quoted && quoted.available !== false) {
    for (const item of quoted.media || []) {
      const src = mediaSrc(item, 'small')
      if (src) return src
    }
  }
  return null
}

export function quotedAvailable(quoted: QuotedPost | null | undefined): quoted is QuotedPost {
  return Boolean(quoted && quoted.available !== false && (quoted.authorName || quoted.handle || quoted.text))
}

export function linkParts(link: string[]): { url: string; title: string; domain: string } | null {
  const url = safeHttpUrl(link[0])
  if (!url) return null
  const title = (link[1] || '').trim()
  const domain = (link[2] || '').trim() || new URL(url).hostname.replace(/^www\./, '')
  return { url, title: title || domain, domain }
}

export function searchHaystack(bookmark: Bookmark): string {
  const linkBits = (bookmark.links || []).flat().join(' ')
  return [
    bookmark.note,
    bookmark.fullText,
    bookmark.excerpt,
    bookmark.authorName,
    bookmark.handle,
    `@${bookmark.handle}`,
    bookmark.theme,
    bookmark.folder || '',
    (bookmark.tags || []).join(' '),
    bookmark.userNote || '',
    bookmark.articleTitle || '',
    linkBits,
    bookmark.quotedPost?.text || '',
    bookmark.quotedPost?.authorName || '',
    bookmark.quotedPost?.handle || '',
  ]
    .join(' ')
    .toLowerCase()
}

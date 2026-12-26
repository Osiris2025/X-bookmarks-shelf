export type VerifiedType = 'none' | 'blue' | 'business' | 'government' | string

export type MediaItem = {
  type: 'photo' | 'video' | 'animated_gif' | string
  url: string | null
  preview_image_url: string | null
  width: number | null
  height: number | null
  alt_text: string | null
  video_url?: string | null
  duration_ms?: number | null
}

export type QuotedPost = {
  id?: string
  url?: string
  authorName?: string
  handle?: string
  avatarUrl?: string | null
  verified?: boolean
  verifiedType?: VerifiedType
  createdAt?: string
  text?: string | null
  media?: MediaItem[]
  available?: boolean
}

export type PostLink = {
  url: string
  display?: string | null
  title?: string | null
  description?: string | null
}

export type Bookmark = {
  order: number
  id: string
  url: string
  date: string
  handle: string
  themeIndex: number
  theme: string
  note: string
  links: string[][]
  authorName: string
  excerpt: string
  avatarUrl: string | null
  verified: boolean
  verifiedType: VerifiedType
  fullText: string
  createdAt: string
  media: MediaItem[]
  postLinks: PostLink[]
  articleTitle: string | null
  replies: number
  quotes: number
  views: number
  currentLikes: number
  currentReposts: number
  currentBookmarks: number
  quotedPost: QuotedPost | null
  folder: string
  folderIndex: number
  tags: string[]
  userNote?: string
  overridden?: boolean
}

export type BookmarkDataset = {
  generatedAt: string
  source: string
  themes: string[]
  count: number
  bookmarks: Bookmark[]
  folders: string[]
  folderCounts: Record<string, number>
  tagCounts: Record<string, number>
  classifiedAt: string
  classifierVersion: string
}

export type BookmarkOverride = {
  folder?: string
  tags?: string[]
  userNote?: string
}

export type OverrideMap = Record<string, BookmarkOverride>

export type QuickFilter = 'all' | 'media' | 'links' | 'quoted' | 'note'
export type SortKey = 'recent' | 'newest' | 'liked' | 'bookmarked'
export type ViewMode = 'list' | 'grid'

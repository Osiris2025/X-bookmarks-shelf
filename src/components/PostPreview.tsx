import { useState, type ReactNode } from 'react'
import type { Bookmark } from '../types'
import {
  cleanPostText,
  compactNumber,
  formatDate,
  linkParts,
  quotedAvailable,
  safeHttpUrl,
} from '../lib/format'
import { Avatar } from './Avatar'
import {
  BookmarkIcon,
  CloseIcon,
  CopyIcon,
  ExternalIcon,
  HeartIcon,
  RepostIcon,
  VerifiedIcon,
  ViewsIcon,
} from './Icons'
import { MediaBlock } from './MediaBlock'
import { RichText } from './RichText'
import { TagPills } from './TagPills'

type PostPreviewProps = {
  bookmark: Bookmark
  onClose?: () => void
  activeTags?: string[]
  onTagClick?: (tag: string) => void
  organize?: ReactNode
}

export function PostPreview({ bookmark, onClose, activeTags, onTagClick, organize }: PostPreviewProps) {
  const [copied, setCopied] = useState(false)
  const postUrl = safeHttpUrl(bookmark.url)
  const text = cleanPostText(bookmark.fullText)
  const quoted = bookmark.quotedPost
  const links = (bookmark.links || []).map(linkParts).filter((item): item is NonNullable<typeof item> => Boolean(item))

  async function copyLink() {
    if (!postUrl) return
    try {
      await navigator.clipboard.writeText(postUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      setCopied(false)
    }
  }

  return (
    <article className="x-card">
      <header className="x-card-head">
        <Avatar src={bookmark.avatarUrl} name={bookmark.authorName} handle={bookmark.handle} size={42} />
        <div className="x-card-id">
          <div className="x-card-name-row">
            <strong>{bookmark.authorName}</strong>
            {bookmark.verified && bookmark.verifiedType !== 'none' ? <VerifiedIcon kind={bookmark.verifiedType} /> : null}
          </div>
          <div className="x-card-sub">
            @{bookmark.handle} · {formatDate(bookmark.createdAt || bookmark.date)}
          </div>
        </div>
        <div className="x-card-actions">
          <button type="button" className="icon-btn x-copy" onClick={copyLink} aria-label="Copy link" title={copied ? 'Copied' : 'Copy link'}>
            <CopyIcon />
            {copied ? <span className="copied-label">Copied</span> : null}
          </button>
          {onClose ? (
            <button type="button" className="icon-btn x-copy" onClick={onClose} aria-label="Close preview">
              <CloseIcon />
            </button>
          ) : null}
        </div>
      </header>

      {bookmark.articleTitle ? <h3 className="x-article">{bookmark.articleTitle}</h3> : null}

      {text ? (
        <p className="x-body">
          <RichText text={text} />
        </p>
      ) : null}

      <MediaBlock media={bookmark.media || []} />

      {quoted ? (
        quotedAvailable(quoted) ? (
          <a className="quote-card" href={safeHttpUrl(quoted.url) || undefined} target="_blank" rel="noreferrer noopener">
            <div className="quote-head">
              <Avatar src={quoted.avatarUrl} name={quoted.authorName || ''} handle={quoted.handle || ''} size={20} />
              <strong>{quoted.authorName}</strong>
              {quoted.verified && quoted.verifiedType && quoted.verifiedType !== 'none' ? (
                <VerifiedIcon kind={quoted.verifiedType} size={14} />
              ) : null}
              <span>@{quoted.handle}</span>
            </div>
            {quoted.text ? (
              <p className="quote-text">
                <RichText text={cleanPostText(quoted.text)} />
              </p>
            ) : null}
            <MediaBlock media={quoted.media || []} size="quote" />
          </a>
        ) : (
          <div className="quote-card quote-missing">This quoted post is unavailable.</div>
        )
      ) : null}

      {links.length ? (
        <div className="link-chips">
          {links.map((link) => (
            <a key={link.url} className="link-chip" href={link.url} target="_blank" rel="noreferrer noopener">
              <span className="link-domain">{link.domain}</span>
              <span className="link-title">{link.title}</span>
            </a>
          ))}
        </div>
      ) : null}

      <div className="preview-meta">
        <span className="theme-tag">{bookmark.folder}</span>
        <TagPills tags={bookmark.tags || []} activeTags={activeTags} onTagClick={onTagClick} />
        {bookmark.userNote ? <p className="user-note">{bookmark.userNote}</p> : null}
        {organize}
      </div>

      <footer className="x-card-foot">
        <div className="x-stats">
          <span title="Likes">
            <HeartIcon /> {compactNumber(bookmark.currentLikes)}
          </span>
          <span title="Reposts">
            <RepostIcon /> {compactNumber(bookmark.currentReposts)}
          </span>
          <span title="Bookmarks">
            <BookmarkIcon size={14} /> {compactNumber(bookmark.currentBookmarks)}
          </span>
          <span title="Views">
            <ViewsIcon /> {compactNumber(bookmark.views)}
          </span>
        </div>
        {postUrl ? (
          <a className="open-x" href={postUrl} target="_blank" rel="noreferrer noopener">
            <BookmarkIcon size={14} />
            Open on X
            <ExternalIcon />
          </a>
        ) : null}
      </footer>
    </article>
  )
}

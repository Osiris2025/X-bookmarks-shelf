import { useState } from 'react'
import type { MediaItem } from '../types'
import { formatDuration, isPlayable, mediaSrc, safeHttpUrl } from '../lib/format'
import { PlayIcon } from './Icons'

type MediaBlockProps = {
  media: MediaItem[]
  size?: 'card' | 'quote' | 'grid'
}

export function MediaBlock({ media, size = 'card' }: MediaBlockProps) {
  const items = media.filter((item) => mediaSrc(item) || isPlayable(item)).slice(0, size === 'quote' ? 1 : 4)
  const extra = Math.max(0, media.length - items.length)
  const [playing, setPlaying] = useState<number | null>(null)

  if (!items.length) return null

  const layout = items.length === 1 ? 'one' : items.length === 2 ? 'two' : items.length === 3 ? 'three' : 'four'

  return (
    <div className={`media-block media-${size} media-${layout}`}>
      {items.map((item, index) => {
        const thumb = mediaSrc(item, size === 'grid' ? 'small' : 'medium')
        const videoUrl = safeHttpUrl(item.video_url)
        const playable = isPlayable(item)
        const duration = formatDuration(item.duration_ms)
        const showPlayer = playing === index && videoUrl

        return (
          <div className="media-tile" key={`${item.url || item.preview_image_url || index}-${index}`}>
            {showPlayer ? (
              <video
                className="media-video"
                src={videoUrl}
                poster={thumb || undefined}
                controls
                autoPlay
                playsInline
                loop={item.type === 'animated_gif'}
                muted={item.type === 'animated_gif'}
              />
            ) : (
              <>
                {thumb ? (
                  <img
                    src={thumb}
                    alt={item.alt_text || ''}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                  />
                ) : (
                  <div className="media-fallback" />
                )}
                {playable ? (
                  <button
                    type="button"
                    className="media-play"
                    aria-label={item.type === 'animated_gif' ? 'Play GIF' : 'Play video'}
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setPlaying(index)
                    }}
                  >
                    <span className="media-play-icon">
                      <PlayIcon />
                    </span>
                    {duration ? <span className="media-duration">{duration}</span> : null}
                    {item.type === 'animated_gif' ? <span className="media-duration">GIF</span> : null}
                  </button>
                ) : null}
                {extra > 0 && index === items.length - 1 ? <span className="media-more">+{extra}</span> : null}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

type TagPillsProps = {
  tags: string[]
  activeTags?: string[]
  onTagClick?: (tag: string) => void
}

export function TagPills({ tags, activeTags = [], onTagClick }: TagPillsProps) {
  if (!tags.length) return null
  return (
    <div className="tag-pills">
      {tags.map((tag) => (
        <button
          key={tag}
          type="button"
          className={`tag-pill${activeTags.includes(tag) ? ' is-active' : ''}`}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onTagClick?.(tag)
          }}
        >
          {tag}
        </button>
      ))}
    </div>
  )
}

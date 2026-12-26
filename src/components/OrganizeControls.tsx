import { useMemo, useState } from 'react'
import type { Bookmark } from '../types'
import { normTag, uniqueTags } from '../lib/overrides'

type OrganizeControlsProps = {
  bookmark: Bookmark
  folders: string[]
  allTags: string[]
  onFolder: (folder: string) => void
  onTags: (tags: string[]) => void
  onNote: (note: string) => void
}

export function OrganizeControls({ bookmark, folders, allTags, onFolder, onTags, onNote }: OrganizeControlsProps) {
  const [editingTags, setEditingTags] = useState(false)
  const [draft, setDraft] = useState('')
  const [noteDraft, setNoteDraft] = useState(bookmark.userNote || '')

  const suggestions = useMemo(() => {
    const needle = normTag(draft)
    return allTags.filter((tag) => !bookmark.tags.includes(tag) && (!needle || tag.includes(needle))).slice(0, 8)
  }, [allTags, bookmark.tags, draft])

  function addTag(raw: string) {
    const tag = normTag(raw)
    if (!tag || bookmark.tags.includes(tag)) {
      setDraft('')
      return
    }
    onTags(uniqueTags([...bookmark.tags, tag]))
    setDraft('')
  }

  return (
    <div className="organize" onClick={(event) => event.stopPropagation()}>
      <label className="organize-folder">
        Folder
        <select value={bookmark.folder} onChange={(event) => onFolder(event.target.value)} aria-label="Move to folder">
          {folders.map((folder) => (
            <option key={folder} value={folder}>
              {folder}
            </option>
          ))}
        </select>
      </label>

      <div className="organize-tags">
        <button type="button" className="text-btn" onClick={() => setEditingTags((value) => !value)}>
          Edit tags
        </button>
        {editingTags ? (
          <div className="tag-editor">
            <div className="tag-editor-current">
              {bookmark.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="tag-pill is-active"
                  onClick={() => onTags(bookmark.tags.filter((item) => item !== tag))}
                  aria-label={`Remove tag ${tag}`}
                >
                  {tag} ×
                </button>
              ))}
            </div>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addTag(draft)
                }
              }}
              placeholder="Add a lowercase tag"
              aria-label="Add tag"
            />
            {suggestions.length ? (
              <div className="tag-suggest">
                {suggestions.map((tag) => (
                  <button key={tag} type="button" className="tag-pill" onClick={() => addTag(tag)}>
                    {tag}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <label className="organize-note">
        Personal note
        <textarea
          value={noteDraft}
          onChange={(event) => setNoteDraft(event.target.value)}
          onBlur={() => onNote(noteDraft)}
          rows={2}
          placeholder="Add a personal note"
        />
      </label>
    </div>
  )
}

import { useState } from 'react'
import { initials, largerAvatar, safeHttpUrl } from '../lib/format'

type AvatarProps = {
  src: string | null | undefined
  name: string
  handle: string
  size?: number
}

export function Avatar({ src, name, handle, size = 40 }: AvatarProps) {
  const preferred = safeHttpUrl(largerAvatar(src) || src)
  const original = safeHttpUrl(src)
  const [current, setCurrent] = useState(preferred || original)
  const [failed, setFailed] = useState(!preferred && !original)

  if (failed || !current) {
    return (
      <span className="avatar avatar-fallback" style={{ width: size, height: size, fontSize: size * 0.34 }} aria-hidden="true">
        {initials(name, handle)}
      </span>
    )
  }

  return (
    <img
      className="avatar"
      src={current}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => {
        if (original && current !== original) {
          setCurrent(original)
          return
        }
        setFailed(true)
      }}
    />
  )
}

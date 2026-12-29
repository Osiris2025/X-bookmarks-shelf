import { safeHttpUrl, splitTextLinks } from '../lib/format'

export function RichText({ text }: { text: string }) {
  const parts = splitTextLinks(text)
  return (
    <>
      {parts.map((part, index) => {
        if (part.type === 'text') return <span key={index}>{part.value}</span>
        const href = safeHttpUrl(part.value)
        if (!href) return <span key={index}>{part.value}</span>
        return (
          <a key={index} href={href} target="_blank" rel="noreferrer noopener">
            {part.value.replace(/^https?:\/\//, '')}
          </a>
        )
      })}
    </>
  )
}

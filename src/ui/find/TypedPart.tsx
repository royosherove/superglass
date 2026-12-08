import type { ReactNode } from 'react'
import type { Run } from '../../find/find'
import './find.css'

/** A name with the parts of it that were typed marked, in the colour of what is on the drawing. */
export function TypedPart({ text, runs }: { text: string; runs: readonly Run[] }) {
  const parts: ReactNode[] = []
  let at = 0
  for (const [from, to] of runs) {
    if (from > at) parts.push(text.slice(at, from))
    parts.push(
      <mark key={from} className="typed-part">
        {text.slice(from, to)}
      </mark>,
    )
    at = to
  }
  parts.push(text.slice(at))
  return <>{parts}</>
}

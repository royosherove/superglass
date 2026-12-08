import { useLayoutEffect, useRef, useState } from 'react'
import { Tooltip } from '../kit'

/**
 * The line under the panel's header in AI factory, for one shape made from a concept: what that concept is
 * (docs/design/ai-factory-spec.md, 8.4). Muted, two lines at most. When the panel is too narrow for all of it
 * the line is cut, and then it is whole in a tooltip: the pointer's by hovering, the keyboard's by Tab, which
 * stops at the line only while it is cut. The line of the pack a shape comes from stands under it and is drawn
 * the same way: `testId` tells the two apart.
 */
export function HeaderHint({ text, testId = 'inspector-hint' }: { text: string; testId?: string }) {
  const line = useRef<HTMLParagraphElement>(null)
  const [cut, setCut] = useState(false)

  // The two lines hold more or less with the panel's width: asked again whenever the line's box changes.
  useLayoutEffect(() => {
    const el = line.current
    if (!el) return
    // A hair of rounding is not a third line.
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [text])

  return (
    <Tooltip content={cut ? text : ''}>
      <p ref={line} className="insp-note insp__hint" tabIndex={cut ? 0 : undefined} data-cut={cut ? '' : undefined} data-testid={testId}>
        {text}
      </p>
    </Tooltip>
  )
}

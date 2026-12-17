import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * The names of the files Export makes, on the one line of the dialog's foot. Names that have room are drawn
 * whole, and so is a name alone, which is cut at its end. Several names that have no room are told apart by
 * their endings: each is drawn as its beginning, which is cut, and its ending, which never is.
 *
 * Other names are another line: give it their `key`.
 */
export function FileNames({ names }: { names: string[] }) {
  const line = useRef<HTMLSpanElement>(null)
  /** Whether the names, drawn whole, had no room on the line. */
  const [tight, setTight] = useState(false)
  const several = names.length > 1
  useLayoutEffect(() => {
    const el = line.current
    if (several && !tight && el && el.scrollWidth > el.clientWidth) setTight(true)
  }, [several, tight])
  // A line that changes its width is asked anew. A page with no layout (a test's) has no observer.
  useEffect(() => {
    const el = line.current
    if (!several || !el || typeof ResizeObserver === 'undefined') return
    let width = el.clientWidth
    const sizes = new ResizeObserver(() => {
      // Only its width asks: drawn in parts, the line may differ in height.
      if (el.clientWidth === width) return
      width = el.clientWidth
      // Names drawn whole are measured as they stand; names drawn in parts are drawn whole first, and measured then.
      setTight(el.childElementCount === 0 && el.scrollWidth > el.clientWidth)
    })
    sizes.observe(el)
    return () => sizes.disconnect()
  }, [several])
  return (
    <span className="xd__file-name" ref={line}>
      {tight
        ? names.map((name, at) => {
            const dot = name.lastIndexOf('.')
            return (
              <Fragment key={name}>
                {at > 0 && ', '}
                <span className="xd__file-stem">{name.slice(0, dot)}</span>
                <span data-ending>{name.slice(dot)}</span>
              </Fragment>
            )
          })
        : names.join(', ')}
    </span>
  )
}

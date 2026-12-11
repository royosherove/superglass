import { ChevronDown, ChevronUp } from 'lucide-react'
import { Children, useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { IconButton, ToolbarGroup } from '../kit'
import { familiesFit, pageStep } from './families'
import type { FamiliesFit } from './families'

export interface FamilyStripProps {
  /** What a screen reader calls the strip. */
  label: string
  /** The family buttons. */
  children: ReactNode
}

const FITS: FamiliesFit = { cut: false, above: false, below: false }

/**
 * The factory families' part of the rail. It takes the height the window leaves it: when the buttons do not
 * all fit, the list scrolls (wheel, finger, or the arrow keys, which bring the focused button into view) and
 * a pair of arrows under it says which way there is more; a click on an arrow shows the next few.
 *
 * The arrows have a strip of their own under the list and never lie over a button: whatever part of a button
 * shows takes the pointer. The strip is there for as long as the list is cut, so nothing moves while it scrolls.
 */
export function FamilyStrip({ label, children }: FamilyStripProps) {
  const group = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(FITS)

  const measure = useCallback(() => {
    const el = list.current
    const frame = group.current
    if (!el || !frame) return
    const next = familiesFit({
      content: el.scrollHeight,
      shown: el.clientHeight,
      // What the arrows' strip takes of the families' room, when it is there (and the gap above it).
      under: Math.max(0, frame.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom),
      scrolled: el.scrollTop,
    })
    setFit((was) => (was.cut === next.cut && was.above === next.above && was.below === next.below ? was : next))
  }, [])

  // Before the first paint, so a short window never shows a cut-off list without its arrows; and again when
  // buttons come or go, which changes the length of the list and not its box.
  const count = Children.count(children)
  useLayoutEffect(() => {
    measure()
    const el = list.current
    const frame = group.current
    if (!el || !frame || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [measure, count])

  const page = (direction: 1 | -1) => {
    const el = list.current
    if (!el) return
    const [first, second] = el.children
    const row = first instanceof HTMLElement && second instanceof HTMLElement ? second.offsetTop - first.offsetTop : 0
    el.scrollBy({ top: direction * pageStep(el.clientHeight, row), behavior: 'smooth' })
  }

  return (
    <ToolbarGroup ref={group} className="rail__families" aria-label={label}>
      <div className="rail__family-window" data-more-above={fit.above || undefined} data-more-below={fit.below || undefined}>
        <div ref={list} className="rail__family-list" onScroll={measure}>
          {children}
        </div>
      </div>
      {/* For the pointer only: the keyboard walks the buttons themselves, which scrolls them into view. */}
      {fit.cut && (
        <div className="rail__pager">
          {fit.above ? (
            <IconButton
              size="sm"
              className="rail__more"
              icon={<ChevronUp />}
              label="More shapes above"
              tooltipSide="right"
              tabIndex={-1}
              data-rail="more-above"
              onClick={() => page(-1)}
            />
          ) : (
            <span className="rail__more-rest" aria-hidden="true">
              <ChevronUp />
            </span>
          )}
          {fit.below ? (
            <IconButton
              size="sm"
              className="rail__more"
              icon={<ChevronDown />}
              label="More shapes below"
              tooltipSide="right"
              tabIndex={-1}
              data-rail="more-below"
              onClick={() => page(1)}
            />
          ) : (
            <span className="rail__more-rest" aria-hidden="true">
              <ChevronDown />
            </span>
          )}
        </div>
      )}
    </ToolbarGroup>
  )
}

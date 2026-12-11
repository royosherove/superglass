import { useCallback, useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import { familiesFit } from '../rail/families'

/*
 * WHICH EDGES OF A LIST THAT ROLLS CUT ROWS OFF: what the names' column of the list of shapes shows as a soft
 * edge (./ShapeList.tsx, lean.css). The Library's index measures in the same way, in lines of its own
 * (../rail/ConceptLibrary.tsx); when an edge counts as cut is the rail's one rule for both (`familiesFit`).
 */

const NO_EDGE = { above: false, below: false }

/**
 * The edges past which the list `listRef` goes on, for as long as it is `watched`: measured before the first
 * paint and again when the list rolls (its `onScroll` is the answer's `measure`), changes its size or its count
 * of rows.
 */
export function useCutEdges(listRef: RefObject<HTMLElement | null>, watched: boolean, rows: number) {
  const [edges, setEdges] = useState(NO_EDGE)
  const measure = useCallback(() => {
    const el = listRef.current
    if (!el) return
    const { above, below } = familiesFit({ content: el.scrollHeight, shown: el.clientHeight, under: 0, scrolled: el.scrollTop })
    setEdges((was) => (was.above === above && was.below === below ? was : { above, below }))
  }, [listRef])
  useLayoutEffect(() => {
    const el = listRef.current
    if (!watched || !el) return
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [listRef, measure, watched, rows])
  return watched ? { ...edges, measure } : { ...NO_EDGE, measure: undefined }
}

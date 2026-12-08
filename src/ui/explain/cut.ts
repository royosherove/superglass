import { useCallback, useState } from 'react'
import type { RefCallback } from 'react'

/** The box an explanation is cut in (`.explain-cut`), and whether it holds more words than it shows. */
export interface Cut {
  box: RefCallback<HTMLDivElement>
  cut: boolean
}

/**
 * Says whether the words in a box of `.explain-cut` are cut. Measured as the box comes and whenever the box or
 * what it holds changes size: the words, their size and the width of what holds them are all the caller's to
 * change. With no box on the page nothing is cut.
 */
export function useCut(): Cut {
  const [cut, setCut] = useState(false)
  const box = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    const measure = (): void => setCut(el.scrollHeight > el.clientHeight + 1)
    // A page with no layout (a test's) has none of these: the box is measured once.
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    for (const watched of [el, ...el.children]) sizes?.observe(watched)
    measure()
    return () => {
      sizes?.disconnect()
      setCut(false)
    }
  }, [])
  return { box, cut }
}

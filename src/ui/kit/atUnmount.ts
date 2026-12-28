import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * Runs `end` once when the control goes, as it was at the last render. A control that is taken away in the middle of
 * a drag, as Esc takes a popover away, hears no release: it ends here what it began, so that the undo step closes.
 */
export function useAtUnmount(end: () => void): void {
  const latest = useRef(end)
  useLayoutEffect(() => {
    latest.current = end
  })
  useEffect(() => () => latest.current(), [])
}

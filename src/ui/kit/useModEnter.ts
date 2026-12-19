import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { isImeKey } from './chord'

/**
 * Mod+Enter (Ctrl or Cmd with Enter) runs `run` from anywhere in the dialog that `inside` stands in, before the
 * control it was pressed on hears it. Once a press: a key that is held runs nothing more, and neither does a
 * key that belongs to an input method composing a word. `run` is the one of the latest render.
 */
export function useModEnter(inside: RefObject<Element | null>, run: () => void): void {
  const latest = useRef(run)
  useEffect(() => {
    latest.current = run
  })
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || isImeKey(e) || e.repeat) return
      const surface = inside.current?.closest('[role="dialog"]')
      if (!surface || !(e.target instanceof Node) || !surface.contains(e.target)) return
      e.preventDefault()
      e.stopPropagation()
      latest.current()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [inside])
}

import { useSyncExternalStore } from 'react'

/** The question a person's machine answers when they asked it for less motion. */
const QUERY = '(prefers-reduced-motion: reduce)'

function asked(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null
}

function onChange(listener: () => void): () => void {
  const query = asked()
  query?.addEventListener('change', listener)
  return () => query?.removeEventListener('change', listener)
}

/** Whether the person asked for less motion: it follows the setting while the page is open. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    onChange,
    () => asked()?.matches === true,
    () => false,
  )
}

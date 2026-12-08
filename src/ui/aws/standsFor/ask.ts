import { useSyncExternalStore } from 'react'
import type { ID } from '../../../model/types'

/**
 * The row "Stands for" is asked to take the keyboard for one shape (a press on the shape's sign): the row may
 * not be on the page yet, so the ask waits here until the row of that shape answers it.
 */
let asked: ID | null = null
const listeners = new Set<() => void>()

function tell(shape: ID | null): void {
  asked = shape
  for (const listener of [...listeners]) listener()
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** An ask that no row answers (the view in hand shows no row) is dropped after this long, in milliseconds: a row that comes later must not take the keyboard for it. */
const WAITS_MS = 1000

export function askForRow(shape: ID): void {
  tell(shape)
  setTimeout(() => {
    if (asked === shape) tell(null)
  }, WAITS_MS)
}
export const rowAnswered = (): void => tell(null)

/** The shape whose row is asked to take the keyboard, or null. */
export function useRowAsked(): ID | null {
  return useSyncExternalStore(
    subscribe,
    () => asked,
    () => null,
  )
}

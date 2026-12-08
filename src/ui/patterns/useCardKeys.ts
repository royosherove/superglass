import { useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { moveFocus } from '../../samples/browser/gridNav'

const MOVE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])
const NO_PLACE = { left: 0, top: 0, width: 0, height: 0 }

/**
 * The keyboard of a grid of cards, by the examples' own rule (`moveFocus`): the arrow keys, Home and End move
 * between the cards, and one card at a time is the grid's Tab stop. `first` is the card it starts on.
 */
export function useCardKeys(count: number, first: number) {
  const [current, setCurrent] = useState(first)
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  // Fewer cards than before (a chip narrowed them): the stop is the last one that is left.
  const tabStop = Math.max(0, Math.min(current, count - 1))

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (!MOVE_KEYS.has(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    // Measured at the moment of the key press: how many cards fit in a row depends on the window.
    const places = Array.from({ length: count }, (_, index) => buttons.current[index]?.getBoundingClientRect() ?? NO_PLACE)
    const next = moveFocus(places, tabStop, event.key)
    const button = buttons.current[next]
    if (next === tabStop || !button) return
    setCurrent(next)
    button.focus()
    button.scrollIntoView({ block: 'nearest' })
  }

  return { tabStop, setCurrent, buttons, onKeyDown }
}

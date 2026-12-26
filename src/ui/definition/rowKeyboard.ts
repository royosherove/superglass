import type { ClipboardEvent, FocusEvent, KeyboardEvent } from 'react'
import { useRef } from 'react'
import { countPasted } from './needs'

/**
 * WHAT THE ROWS OF THE PART "What it needs" SHARE OF THE KEYBOARD (./NeedsPart.tsx, ./Conditions.tsx): when it
 * leaves a group of controls, and what a count's field takes.
 */

/**
 * Whether a place on the page is inside a list that a control of the group has open. An open menu of the kit
 * takes the keyboard off the button that opened it, and a control names its list while that is open.
 */
export function inOpenListOf(group: Element, place: EventTarget | null): boolean {
  if (!(place instanceof Element)) return false
  const open = [...group.querySelectorAll('[aria-controls]')].map((control) => control.getAttribute('aria-controls'))
  for (let at: Element | null = place; at !== null; at = at.parentElement) if (at.id !== '' && open.includes(at.id)) return true
  return false
}

/**
 * Tells when the keyboard leaves a group of controls: not when it goes from one of them to another or into a
 * list that one of them has open, and not for a press inside the group (some browsers leave the keyboard where
 * it was when a button is pressed, and say only that the field lost it).
 */
export function useLeft(onLeft: () => void) {
  const pressed = useRef(false)
  return {
    onPointerDownCapture: () => {
      pressed.current = true
    },
    onPointerUpCapture: () => {
      pressed.current = false
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (!pressed.current && !event.currentTarget.contains(event.relatedTarget) && !inOpenListOf(event.currentTarget, event.relatedTarget)) onLeft()
    },
  }
}

/** A count has no fraction: the comma and the point, which the kit's number field reads as one, are not typed into it. */
export const noFraction = (event: KeyboardEvent<HTMLElement>) => {
  if (event.key === ',' || event.key === '.') event.preventDefault()
}

/**
 * What is pasted into a count's field is taken here, never by the kit's reading (a comma is a decimal point to
 * it, so 10,000 would come out as 10): a pasted count goes in as its digits, where the cursor is; any other text
 * is not taken, and the field shows what stood.
 */
export const pasteCount = (event: ClipboardEvent<HTMLElement>) => {
  const field = event.target
  if (!(field instanceof HTMLInputElement)) return
  event.preventDefault()
  const digits = countPasted(event.clipboardData.getData('text'))
  if (digits === undefined) return
  field.setRangeText(digits, field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length, 'end')
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

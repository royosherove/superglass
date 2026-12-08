import { useCallback, useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { isTextInput, runCommand } from '../../commands/registry'
import { isImeKey } from '../kit/chord'
import { fieldInHand } from './leave'
import type { TypedAtEsc } from './leave'

/** The two commands the dialog runs by their chords, which the kit stops in every dialog. */
export const UNDO = 'edit.undo'
const REDO = 'edit.redo'

/**
 * THE KEYS THE DIALOG HEARS BEFORE THE KIT AND BEFORE ITS FIELDS. Mod+Z and Shift+Mod+Z outside a text field take
 * a change back and bring it again without leaving (in a text field the chord is the field's own). And an Esc
 * pressed in a text field is noted with what the field held then, for `leaveByEsc` (./leave.ts): the function
 * this returns hands the note over once, and it is forgotten once the key has been answered by whoever answered it.
 */
export function useKeysInside(surface: RefObject<HTMLElement | null>): () => TypedAtEsc | null {
  const typedAtEsc = useRef<TypedAtEsc | null>(null)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const within = surface.current
      if (!within || !(e.target instanceof Node) || !within.contains(e.target) || isImeKey(e)) return
      if (e.key === 'Escape') {
        const field = fieldInHand(within)
        typedAtEsc.current = field ? { field, held: field.value } : null
        setTimeout(() => (typedAtEsc.current = null))
        return
      }
      const z = (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z'
      if (!z || isTextInput(e.target)) return
      e.preventDefault()
      e.stopPropagation()
      runCommand(e.shiftKey ? REDO : UNDO)
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [surface])
  return useCallback(() => {
    const typed = typedAtEsc.current
    typedAtEsc.current = null
    return typed
  }, [])
}

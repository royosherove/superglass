import { Suspense, useLayoutEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { isImeKey } from './chord'

/** What was typed while a dialog's body was on its way. */
export interface TypedAhead {
  /** The letters: the body's field begins with them. */
  text: string
  /** True where Enter followed the letters in a field of one line: the body presses it once its list is made. */
  enter: boolean
}

/** True for a key a field would act on: a character, a correction, or Enter. */
const isTyped = (key: string): boolean => key.length === 1 || key === 'Backspace' || key === 'Enter'

/** What a key makes of what was typed ahead. Enter ends it in a field of one line: a key that comes after it is not the field's. */
function typedOn(ahead: TypedAhead, key: string, lines: boolean): TypedAhead {
  if (ahead.enter) return ahead
  if (key === 'Backspace') return { ...ahead, text: ahead.text.slice(0, -1) }
  if (key !== 'Enter') return { ...ahead, text: ahead.text + key }
  if (lines) return { ...ahead, text: `${ahead.text}\n` }
  // An Enter after no letters names nothing. It is the press that asked for the dialog, held or made again
  // because nothing has come yet: the dialog is what it asks for.
  return { ...ahead, enter: ahead.text.trim() !== '' }
}

interface KeysKeptProps {
  lines: boolean
  onType: (change: (ahead: TypedAhead) => TypedAhead) => void
  onClose: () => void
}

/** Stands in for the body until it has come: keeps what is typed meanwhile, and closes on Esc as the dialog will. */
function KeysKept({ lines, onType, onClose }: KeysKeptProps) {
  // It listens from the drawing that shows it to the drawing that shows the body, whose field takes the keyboard
  // in that same drawing: no key falls between the two.
  useLayoutEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.metaKey || e.ctrlKey || e.altKey || isImeKey(e)) return
      if (e.key === 'Escape') onClose()
      else if (isTyped(e.key)) onType((ahead) => typedOn(ahead, e.key, lines))
      else return
      // The key is taken here: the body may arrive within this very key press, and must not get it a second time.
      e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [lines, onType, onClose])
  return null
}

export interface TypingAheadProps {
  /** Draws the dialog's body, handed what was typed before it came: its field begins with the letters. */
  children: (typedAhead: TypedAhead) => ReactNode
  /** What Esc does while the body is on its way: what the dialog's own Esc will do. */
  onClose: () => void
  /** The body's field has several lines: Enter begins a line there. Left out, Enter ends what is typed (`enter`). */
  lines?: boolean
  /** What was typed for the dialog before it was asked for (a name after a command's words in the list of commands): what is typed ahead begins with it. */
  begins?: string
}

/**
 * Round the body of a dialog that is fetched at its first opening (./fetchedBody.tsx). A person who knows the way
 * types at once after the key that asks for the dialog: while the body is on its way those keys would be lost,
 * or would reach the stage. They are kept here, in the order they came, and the body is drawn with them. What
 * was typed for the dialog before it was asked for (`begins`) stands first: the keys follow it.
 */
export function TypingAhead({ children, onClose, lines = false, begins = '' }: TypingAheadProps) {
  const [typedAhead, setTypedAhead] = useState<TypedAhead>({ text: begins, enter: false })
  return <Suspense fallback={<KeysKept lines={lines} onType={setTypedAhead} onClose={onClose} />}>{children(typedAhead)}</Suspense>
}

import { useEffect, useRef, useState } from 'react'
import { useLeaveAsking } from '../deliver/leaveAsking'
import { fieldName, refusedField, refusedInHand } from '../shapeOptions/leave'
import type { TextBox } from '../shapeOptions/leave'
import { notKept } from '../shapeOptions/words'
import { READING_STYLE } from './AgentStylePart'
import { partsKeepTyped } from './parts'
import { useStyleHeld } from './styleDraftHeld'
import { tabOf } from './tabs'
import type { SettingsTabId } from './tabs'
import { KEEPING, SAYS_KEEPING_AFTER_MS } from './words'

/** The dialog on the page. */
const surface = (): HTMLElement | null => document.querySelector<HTMLElement>('.settings')

/** Where the foot draws the question and its answers. */
export const ASKS_CLASS = 'settings__asks'

export interface ClosingKept {
  /** THE ONE WAY OUT of Settings by a door of the dialog: Esc, the "x", "Done", a press beside it. */
  leave: () => void
  /** What a second closing over a field that does not take its words asks; null while nothing is asked. */
  question: string | null
  /**
   * What Settings has waited for longer than a blink before it closes: the server is asked what the style guide
   * is and nothing is sent yet (./styleDraftHeld.ts), or the parts keep what was typed. Null while it waits for nothing.
   */
  waitsFor: string | null
  /** The answer that goes on writing: the keyboard is in the field again. */
  goBack: () => void
}

/**
 * SETTINGS DOES NOT CLOSE OVER A TEXT THAT IS NOT KEPT. Every door of the dialog comes to `leave`: the parts
 * keep what was typed into them first (./part.ts), and Settings closes once all of it is kept. Where a field
 * then refuses its words, by the kit's mark as in every dialog, Settings stays: the field's tab shows and the
 * keyboard is in the field. Closed again over the same words it asks once, by the rule of every form, and the
 * next closing closes.
 */
export function useClosingKept(close: () => void, showTab: (tab: SettingsTabId) => void): ClosingKept {
  const { asked, leave: askOnce, answered } = useLeaveAsking(true, close)
  /** The field that a closing found refusing its words, and the words: the person was brought to them. */
  const [refused, setRefused] = useState<{ field: TextBox; words: string } | null>(null)
  const [keeping, setKeeping] = useState(false)
  const styleOnlyAsked = useStyleHeld((held) => held.askingOut)
  const leaving = useRef(false)
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => void (here.current = false)
  }, [])

  // Once the field's tab and the rows behind its heading are drawn, and when the question is answered.
  useEffect(() => {
    if (!refused || asked) return
    refused.field.scrollIntoView({ block: 'nearest' })
    refused.field.focus({ preventScroll: true })
  }, [refused, asked])

  useEffect(() => {
    if (!asked) return
    // Going on writing answers the question.
    const typedOn = (): void => answered()
    document.addEventListener('input', typedOn)
    // The question is handed to the keyboard at its first answer, unless the keyboard is with the refused words.
    const within = surface()
    const soon = setTimeout(() => {
      if (within && !refusedInHand(within)) within.querySelector<HTMLElement>(`.${ASKS_CLASS} button`)?.focus()
    })
    return () => {
      document.removeEventListener('input', typedOn)
      clearTimeout(soon)
    }
    // `answered` is made anew at each drawing and does the same.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [asked])

  const leave = (): void => {
    if (leaving.current) return
    const keeps = partsKeepTyped()
    if (!keeps) return close()
    leaving.current = true
    const slow = setTimeout(() => setKeeping(true), SAYS_KEEPING_AFTER_MS)
    void keeps.then((kept) => {
      clearTimeout(slow)
      leaving.current = false
      // Settings went meanwhile by a way that asks no door: the part that holds the text sees to it.
      if (!here.current) return
      setKeeping(false)
      const within = surface()
      const field = kept || !within ? null : refusedField(within)
      if (!field) return close()
      if (refused?.field === field && refused.words === field.value) return askOnce()
      const tab = tabOf(field.closest<HTMLElement>('[data-settings-part]')?.dataset.settingsPart ?? '')
      if (tab) showTab(tab)
      setRefused({ field, words: field.value })
    })
  }

  return { leave, question: asked && refused ? notKept(fieldName(refused.field)) : null, waitsFor: keeping ? (styleOnlyAsked ? READING_STYLE : KEEPING) : null, goBack: answered }
}

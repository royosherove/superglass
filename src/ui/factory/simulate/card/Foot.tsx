import { useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { VIEW_CHORDS } from '../../../../commands/defs/factory'
import { canonicalChord, chordsFromEvent, commandsForChord, isEnabled, runCommand } from '../../../../commands/registry'
import { isImeKey } from '../../../kit'
import { useDoc } from '../../../../store/docStore'
import type { Target } from '../model/whatIf'
import { commitTry } from '../session'
import { HereFields } from './HereFields'

/**
 * The foot of the stage card (docs/design/ai-factory-spec.md, 10.3, "The foot"): the numbers of what is
 * selected, where a change is tried, or one line that says how. The zone has one height whatever is in it, so
 * the card does not jump when the selection changes.
 *
 * What the shapes show is the lens's to say and the kinds of work are the legend's (2.7): the foot has neither.
 */
export interface FootProps {
  /** What is selected, as what a change names. Empty: nothing is. */
  targets: readonly Target[]
  /** The keyboard came into the foot (true) or left one of its controls for a place outside it (false). */
  onCursor?: (inside: boolean, foot: HTMLElement) => void
}

/**
 * The chords that switch the interface and the view, and the six that are the open view's own (2.6): they work
 * with the cursor in a number of the foot. None of them types anything a count, a time or a share is written
 * with (Shift+5, which types "%", is not among them).
 */
const VIEW_KEYS: ReadonlySet<string> = new Set(['Shift+0', 'Shift+1', 'Shift+2', 'Shift+3', 'Shift+4', ...VIEW_CHORDS].map(canonicalChord))
/** Undo and redo: the document's, while nothing is being typed in the field. */
const HISTORY_CHORDS: ReadonlySet<string> = new Set(['Mod+Z', 'Shift+Mod+Z', 'Mod+Y'].map(canonicalChord))

/** The first command on a chord that can run now; `bound` says whether any command has the chord at all. */
function commandOn(chord: string): { id: string | null; bound: boolean } {
  const all = commandsForChord(chord)
  return { id: all.find((command) => isEnabled(command))?.id ?? null, bound: all.length > 0 }
}

export function Foot({ targets, onCursor }: FootProps) {
  /** Something has been typed into a field of the foot and neither kept nor taken back yet. */
  const typing = useRef(false)
  /** What the field with the cursor read before anything was typed into it. */
  const rest = useRef<string | null>(null)
  /**
   * The field's text is what it was again (its own undo took the typing back), so nothing is being typed; but
   * Build's field still holds that text as its draft, and would show it over whatever an undo leaves.
   */
  const tookBack = useRef(false)

  /**
   * The registry gives a text field every key that types and every command not marked for fields, so Shift+4
   * would type "$" into "At once", Shift+6 "^", and Mod+Z would undo the typing. The foot hears these keys
   * first and runs their commands: the views' always, undo and redo while nothing is being typed. The cursor
   * stays where it is.
   */
  const keys = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (isImeKey(e.nativeEvent) || !(e.target instanceof HTMLInputElement)) return
    // Before the key types anything: what the field reads at rest.
    if (!typing.current && e.target.type !== 'checkbox') rest.current = e.target.value
    if (e.key === 'Enter' || e.key === 'Escape' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      // Kept, taken back, or replaced by a step: nothing is being typed any more.
      typing.current = false
      tookBack.current = false
      return
    }
    for (const chord of chordsFromEvent(e.nativeEvent)) {
      const view = VIEW_KEYS.has(chord)
      if (!view && !(HISTORY_CHORDS.has(chord) && !typing.current)) continue
      const { id, bound } = commandOn(chord)
      if (!bound) continue
      e.preventDefault()
      e.stopPropagation()
      if (id === null || e.repeat) return
      // A command of the views goes on from what the card holds: what was typed is kept first, as when the field is left (5.6).
      if (view && typing.current) e.target.blur()
      // A step that is still open (an arrow held down) is closed first: undo waits while one is open.
      if (useDoc.getState().inGesture()) commitTry()
      if (!view && tookBack.current) {
        // Build's field lets go of a draft that reads as its value when it is left: it is left and taken again,
        // so that it shows what the undo leaves. The cursor stays in it.
        tookBack.current = false
        const input = e.target
        input.blur()
        input.focus()
      }
      runCommand(id)
      return
    }
  }

  return (
    <div
      className="sim-card-foot"
      data-part="foot"
      data-holds={targets.length > 0 ? 'selection' : 'nothing'}
      onKeyDownCapture={keys}
      onInput={(e) => {
        if (!(e.target instanceof HTMLInputElement) || e.target.type === 'checkbox') return
        // The field's own undo may put its text back as it was: then nothing is being typed any more, and the
        // next Mod+Z is the document's again.
        tookBack.current = rest.current !== null && e.target.value === rest.current
        typing.current = !tookBack.current
      }}
      onFocusCapture={(e) => onCursor?.(true, e.currentTarget)}
      onBlurCapture={(e) => {
        typing.current = false
        tookBack.current = false
        rest.current = null
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) onCursor?.(false, e.currentTarget)
      }}
    >
      {targets.length > 0 ? (
        // New fields for another selection: what is being typed for one shape is never shown, or kept, for the next.
        <HereFields key={JSON.stringify(targets)} targets={targets} />
      ) : (
        <p className="sim-card-nothing" data-part="select">
          Select a shape to try a change on it.
        </p>
      )}
    </div>
  )
}

import { useState } from 'react'
import { IS_MAC } from '../../commands/registry'
import { ACTIONS, offered } from '../../pointer/gestures'
import type { Action, Gesture, Gestures } from '../../pointer/gestures'
import { ACTION_NAMES, alwaysTheSame, choiceInSettings, movedInSettings } from '../../pointer/words'
import { keyNames } from '../chrome/keyNames'
import { Field, Select } from '../kit'
import { chooseGesture, gesturesInUse, useGestures } from './choices'
import { Fold } from './Fold'
import { GesturePicture } from './GesturePicture'
import type { MouseRow } from './gestureSketch'
import { useScroll } from './scrollChoices'
import { ScrollRow } from './ScrollRow'

const KEYS = keyNames(IS_MAC)

/** The row that something on the page lies in, if it lies in one of the three rows of gestures or in the row of scrolling under them. */
function rowOf(on: EventTarget | null): MouseRow | undefined {
  const row = on instanceof Element ? on.closest('.settings__row, .settings__flag-row') : null
  if (row?.matches('.settings__flag-row')) return 'scroll'
  return row?.parentElement ? ACTIONS[[...row.parentElement.children].indexOf(row)] : undefined
}

/**
 * The part "Mouse and track pad" of Settings (its row is in ./parts.ts): which gesture pans the view, rotates
 * the 3D view and selects with a box. Three rows, one for each action of the table
 * (src/pointer/gestures.ts). A choice another row holds says so before it is picked; picked, the two swap, and
 * one line names what moved; at its left a small picture plays the row in hand (./GesturePicture.tsx). Under
 * them, the row of what scrolling does (./ScrollRow.tsx), which the picture plays too, then, behind a fold that
 * is closed at first, what no arrangement and no choice changes.
 */
export function PointerPart() {
  const gestures = useGestures()
  const scroll = useScroll()
  /**
   * What the last choice moved besides the row it was made on, and the table that choice made: said, politely
   * too for who cannot see the rows, for as long as that table stands. A reset says its own line.
   */
  const [last, setLast] = useState<{ moved: readonly Action[]; made: Gestures } | null>(null)
  const choose = (action: Action, gesture: Gesture): void => {
    const moved = chooseGesture(action, gesture)
    setLast({ moved, made: gesturesInUse() })
  }
  /**
   * The row that the picture shows: "Pan the view" as Settings opens, then the row that a person last pointed at
   * or let the key Tab go on. The dialog's own first focus lets no key go, so it is no coming.
   */
  const [inHand, setInHand] = useState<{ row: MouseRow; pointed: boolean; comings: number }>({ row: ACTIONS[0], pointed: false, comings: 0 })
  /** A person comes to a row; a pointer that moves on within the row it is on is no new coming. */
  const comeTo = (row: MouseRow | undefined, pointed: boolean): void => {
    if (row) setInHand((was) => (pointed && was.pointed && was.row === row ? was : { row, pointed, comings: was.comings + 1 }))
  }
  const shown = inHand.row === 'scroll' ? { action: inHand.row, gesture: scroll } : { action: inHand.row, gesture: gestures[inHand.row] }
  return (
    <>
      {/* The rows that the picture plays hear the pointer and the key Tab in one place, which takes no room of its own. */}
      <div
        className="settings__played"
        onPointerOver={(e) => comeTo(rowOf(e.target), true)}
        onPointerOut={(e) => rowOf(e.target) !== rowOf(e.relatedTarget) && setInHand((was) => ({ ...was, pointed: false }))}
        onKeyUp={(e) => e.key === 'Tab' && comeTo(rowOf(e.target), false)}
      >
        <div className="settings__rows">
          {ACTIONS.map((action) => (
            <Field key={action} label={ACTION_NAMES[action]} className="settings__row">
              <Select
                value={gestures[action]}
                options={offered(action).map((gesture) => ({ value: gesture, label: choiceInSettings(gestures, action, gesture, KEYS.mod) }))}
                onChange={(gesture) => choose(action, gesture)}
              />
            </Field>
          ))}
        </div>
        <div className="settings__gesture-strip">
          <GesturePicture {...shown} keyWord={KEYS.mod} pointed={inHand.pointed} comings={inHand.comings} />
          <p className="settings__moved" role="status" aria-live="polite">
            {last?.made === gestures && movedInSettings(gestures, last.moved, KEYS.mod)}
          </p>
        </div>
        <ScrollRow mod={KEYS.mod} />
      </div>
      <Fold says="Always the same">
        <ul className="settings__fixed">
          {alwaysTheSame(KEYS.alt, KEYS.mod).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Fold>
    </>
  )
}

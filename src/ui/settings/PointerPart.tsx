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
import { ScrollRow } from './ScrollRow'

const KEYS = keyNames(IS_MAC)

/** The action whose row something on the page lies in, if it lies in one of the three rows. */
function rowOf(on: EventTarget | null): Action | undefined {
  const row = on instanceof Element ? on.closest('.settings__row') : null
  return row?.parentElement ? ACTIONS[[...row.parentElement.children].indexOf(row)] : undefined
}

/**
 * The part "Mouse and track pad" of Settings (its row is in ./parts.ts): which gesture pans the view, rotates
 * the 3D view and selects with a box. Three rows, one for each action of the table
 * (src/pointer/gestures.ts). A choice another row holds says so before it is picked; picked, the two swap, and
 * one line names what moved; at its left a small picture plays the gesture of the row in hand
 * (./GesturePicture.tsx). Under them, the row of what scrolling does (./ScrollRow.tsx), then, behind a fold
 * that is closed at first, what no arrangement and no choice changes.
 */
export function PointerPart() {
  const gestures = useGestures()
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
  const [inHand, setInHand] = useState({ action: ACTIONS[0], pointed: false, comings: 0 })
  /** A person comes to a row; a pointer that moves on within the row it is on is no new coming. */
  const comeTo = (action: Action | undefined, pointed: boolean): void => {
    if (action) setInHand((was) => (pointed && was.pointed && was.action === action ? was : { action, pointed, comings: was.comings + 1 }))
  }
  return (
    <>
      <div
        className="settings__rows"
        onPointerOver={(e) => comeTo(rowOf(e.target), true)}
        onPointerOut={(e) => rowOf(e.target) !== rowOf(e.relatedTarget) && setInHand((was) => ({ ...was, pointed: false }))}
        onKeyUp={(e) => e.key === 'Tab' && comeTo(rowOf(e.target), false)}
      >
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
        <GesturePicture action={inHand.action} gesture={gestures[inHand.action]} keyWord={KEYS.mod} pointed={inHand.pointed} comings={inHand.comings} />
        <p className="settings__moved" role="status" aria-live="polite">
          {last?.made === gestures && movedInSettings(gestures, last.moved, KEYS.mod)}
        </p>
      </div>
      <ScrollRow mod={KEYS.mod} />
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

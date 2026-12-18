import { useState } from 'react'
import { IS_MAC } from '../../commands/registry'
import { ACTIONS, offered } from '../../pointer/gestures'
import type { Action, Gesture, Gestures } from '../../pointer/gestures'
import { ACTION_NAMES, alwaysTheSame, choiceInSettings, movedInSettings } from '../../pointer/words'
import { keyNames } from '../chrome/keyNames'
import { Field, Select } from '../kit'
import { chooseGesture, gesturesInUse, useGestures } from './choices'
import { GesturePicture } from './GesturePicture'
import type { MouseRow } from './gestureSketch'
import { useRowInHand } from './picturePlay'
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
 * them, the row of what scrolling does (./ScrollRow.tsx), which the picture plays too, then, under a small
 * heading of its own, what no arrangement and no choice changes. The part's own heading folds all of it
 * (./parts.ts), so nothing here folds a second time.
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
  /** The row that the picture shows: "Pan the view" as Settings opens. */
  const { inHand, hears } = useRowInHand<MouseRow>(ACTIONS[0], rowOf)
  const shown = inHand.row === 'scroll' ? { action: inHand.row, gesture: scroll } : { action: inHand.row, gesture: gestures[inHand.row] }
  return (
    <>
      {/* The rows that the picture plays hear the pointer and the key Tab in one place, which takes no room of its own. */}
      <div className="settings__played" {...hears}>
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
      <h4 className="settings__fixed-head">Always the same</h4>
      <ul className="settings__fixed">
        {alwaysTheSame(KEYS.alt, KEYS.mod).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </>
  )
}

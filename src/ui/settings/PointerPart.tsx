import { useState } from 'react'
import { IS_MAC } from '../../commands/registry'
import { ACTIONS, offered } from '../../pointer/gestures'
import type { Action, Gesture, Gestures } from '../../pointer/gestures'
import { ACTION_NAMES, alwaysTheSame, choiceInSettings, movedInSettings } from '../../pointer/words'
import { keyNames } from '../chrome/keyNames'
import { Field, Select } from '../kit'
import { chooseGesture, gesturesInUse, useGestures } from './choices'
import { Fold } from './Fold'
import { ScrollRow } from './ScrollRow'

const KEYS = keyNames(IS_MAC)

/**
 * The part "Mouse and track pad" of Settings (its row is in ./parts.ts): which gesture pans the view, rotates
 * the 3D view and selects with a box. Three rows, one for each action of the table
 * (src/pointer/gestures.ts). A choice another row holds says so before it is picked; picked, the two swap, and
 * one line names what moved. Under them, the row of what scrolling does (./ScrollRow.tsx), then, behind a
 * fold that is closed at first, what no arrangement and no choice changes.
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
  return (
    <>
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
      <p className="settings__moved" role="status" aria-live="polite">
        {last?.made === gestures && movedInSettings(gestures, last.moved, KEYS.mod)}
      </p>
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

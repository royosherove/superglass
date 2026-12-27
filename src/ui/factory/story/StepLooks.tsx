import { useEffect, useRef } from 'react'
import { PALETTE } from '../../../model/defaults'
import { STATE_MAX_LENGTH } from '../../../model/shapeState'
import type { ID } from '../../../model/types'
import { LIMITS } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { ReadyStates } from '../../inspector/ReadyStates'
import { NO_STATE, stateFull } from '../../inspector/stateWords'
import { Button, Checkbox, ColorField, Field } from '../../kit'
import { editLook, lookAtStep, lookForThisStep, selectedShape, setLook } from './actions'
import type { LookChange } from './actions'
import { LOOK_TITLE } from './commands'
import { onStage } from './store'
import { WordsField } from './StoryHeader'
import { LOOK_FILL, LOOK_FILL_ONCE, LOOK_NAME, LOOK_NAME_ONCE, LOOK_NOT_KEPT, LOOK_ONCE, LOOK_STATE, LOOK_STATE_ONCE, LOOK_STAYS, LOOKS_AT_STEP } from './storyWords'
import { CommandButton } from './TellingOptions'
import { useTyped } from './useTyped'

/**
 * How shapes look at the step in hand (`ScenarioStep.looks`): one line that names the shapes that look
 * different there, under it, where one of them wears a look that stays (`stays`), one sentence that says how
 * long a look stays, and, while one shape is selected, the hand that gives that shape another name, state or
 * fill colour from this step on, or puts it back as drawn. Once the step itself gives the shape a look, a tick
 * in the hand holds that look at this step alone, and the three fields then say "at this step". With no shape
 * or several selected: one button with the title of the command, off, with why. Every act is `setLook`: the
 * step changes, the drawing never does.
 */
export function StepLooks({ stepId, line, stays }: { stepId: ID; line: string; stays: boolean }) {
  // The hand is of the selected shape: asked again when the selection changes.
  useUI((state) => state.selection)
  const node = selectedShape()
  const look = node === undefined ? undefined : lookAtStep(node)
  return (
    <div className="story-looks" role="group" aria-label={LOOKS_AT_STEP}>
      <span className="story-moves__label">{LOOKS_AT_STEP}</span>
      <span className="story-looks__names">{line}</span>
      {stays && <p className="story-note story-looks__stays">{LOOK_STAYS}</p>}
      {node !== undefined && look !== undefined ? (
        // Another step or another shape is another hand: a name typed for one never reaches the other.
        <LookHand key={`${stepId}/${node}`} stepId={stepId} node={node} look={look} />
      ) : (
        <CommandButton size="sm" command="story.look" otherwise={editLook}>
          {LOOK_TITLE}
        </CommandButton>
      )}
    </div>
  )
}

/** A drag in the colour window of the system is one undo step. */
const ONE_UNDO_STEP = { onChangeStart: () => useDoc.getState().begin(), onChangeEnd: () => useDoc.getState().commit() }

function LookHand({ stepId, node, look }: { stepId: ID; node: ID; look: NonNullable<ReturnType<typeof lookAtStep>> }) {
  // Asked before the fields' own leaving (`useTyped`), which forgets what was typed: a name or a state still
  // being typed when the step or the shape changes under its field is dropped, and one sentence says so.
  const typing = useRef({ name: false, state: false })
  useEffect(
    () => () => {
      if (typing.current.name || typing.current.state) useUI.getState().toast(LOOK_NOT_KEPT)
    },
    [],
  )
  /** What was typed is kept for the step it was typed at alone. */
  const keep = (change: LookChange): void => {
    if (onStage().step?.id === stepId) setLook(node, change)
  }
  const name = useTyped(
    look.name,
    (text) => keep({ name: text }),
    onStage().scenario.id,
    (text) => {
      typing.current.name = text !== null
    },
  )
  const state = useTyped(
    look.state ?? '',
    (text) => keep({ state: text }),
    onStage().scenario.id,
    (text) => {
      typing.current.state = text !== null
    },
  )
  const once = lookForThisStep(node)
  return (
    <div className="story-looks__hand">
      <Field label={once ? LOOK_NAME_ONCE : LOOK_NAME} stack className="story-looks__name">
        <WordsField {...name} maxLength={LIMITS.label} focusName="look" />
      </Field>
      <ColorField label={once ? LOOK_FILL_ONCE : LOOK_FILL} value={look.fill} onChange={(fill) => setLook(node, { fill })} {...ONE_UNDO_STEP} swatches={PALETTE} size="sm" />
      <Field label={once ? LOOK_STATE_ONCE : LOOK_STATE} stack className="story-looks__state" hint={state.value.length >= STATE_MAX_LENGTH ? stateFull(STATE_MAX_LENGTH) : undefined}>
        <WordsField {...state} maxLength={STATE_MAX_LENGTH} placeholder={NO_STATE} />
        {/* The row "None" stands only where it is true: a look cannot take off a state that the shape would wear without this step. */}
        <ReadyStates states={[look.state]} onPick={(word) => setLook(node, { state: word ?? '' })} none={look.stateWithout === undefined} />
      </Field>
      {once !== undefined && <Checkbox checked={once} onChange={(on) => setLook(node, { once: on })} label={LOOK_ONCE} />}
      {look.worn && (
        <Button size="sm" onClick={() => setLook(node, { asDrawn: true })}>
          As drawn
        </Button>
      )}
    </div>
  )
}

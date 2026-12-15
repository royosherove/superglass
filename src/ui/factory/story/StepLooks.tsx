import { useEffect, useRef } from 'react'
import { PALETTE } from '../../../model/defaults'
import type { ID } from '../../../model/types'
import { LIMITS } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { Button, ColorField, Field } from '../../kit'
import { editLook, lookAtStep, selectedShape, setLook } from './actions'
import { LOOK_TITLE } from './commands'
import { onStage } from './store'
import { WordsField } from './StoryHeader'
import { LOOK_FILL, LOOK_NAME, LOOK_NOT_KEPT, LOOKS_AT_STEP } from './storyWords'
import { CommandButton } from './TellingOptions'
import { useTyped } from './useTyped'

/**
 * How shapes look at the step in hand (`ScenarioStep.looks`): one line that names the shapes that look
 * different there, and, while one shape is selected, the hand that gives that shape another name or fill
 * colour from this step on, or puts it back as drawn. With no shape or several selected: one button with the
 * title of the command, off, with why. Every act is `setLook`: the step changes, the drawing never does.
 */
export function StepLooks({ stepId, line }: { stepId: ID; line: string }) {
  // The hand is of the selected shape: asked again when the selection changes.
  useUI((state) => state.selection)
  const node = selectedShape()
  const look = node === undefined ? undefined : lookAtStep(node)
  return (
    <div className="story-looks" role="group" aria-label={LOOKS_AT_STEP}>
      <span className="story-moves__label">{LOOKS_AT_STEP}</span>
      <span className="story-looks__names">{line}</span>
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
  // Asked before the field's own leaving (`useTyped`), which forgets what was typed: a name still being typed
  // when the step or the shape changes under the field is dropped, and one sentence says so.
  const typing = useRef(false)
  useEffect(
    () => () => {
      if (typing.current) useUI.getState().toast(LOOK_NOT_KEPT)
    },
    [],
  )
  const name = useTyped(
    look.name,
    (text) => {
      if (onStage().step?.id === stepId) setLook(node, { name: text })
    },
    onStage().scenario.id,
    (text) => {
      typing.current = text !== null
    },
  )
  return (
    <div className="story-looks__hand">
      <Field label={LOOK_NAME} stack className="story-looks__name">
        <WordsField {...name} maxLength={LIMITS.label} focusName="look" />
      </Field>
      <ColorField label={LOOK_FILL} value={look.fill} onChange={(fill) => setLook(node, { fill })} {...ONE_UNDO_STEP} swatches={PALETTE} size="sm" />
      {look.worn && (
        <Button size="sm" onClick={() => setLook(node, { asDrawn: true })}>
          As drawn
        </Button>
      )}
    </div>
  )
}

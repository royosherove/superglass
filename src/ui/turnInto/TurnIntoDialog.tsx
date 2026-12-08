import { useEffect } from 'react'
import { useUI } from '../../store/uiStore'
import { fetchedBody, TypingAhead } from '../kit'
import { keepSecondPressOut } from './secondPress'

const { Body, fetchBody } = fetchedBody(() => import('./TurnIntoBody'))

const asked = (): boolean => useUI.getState().dialog === 'turnInto'
const close = (): void => useUI.getState().openDialog(null)

/**
 * The dialog of "Change shape…". Mounted only while it is open, so every opening starts afresh, and its body is
 * a chunk of its own: nothing of it is in the first download but this.
 */
export function TurnIntoDialog() {
  const open = useUI((s) => s.dialog === 'turnInto')
  // The body is fetched when a shape is first selected, which is when the doors to it come on screen: it is
  // here by the time one of them is pressed. Where it is not, what a person types at once is kept for its search.
  const shapeInHand = useUI((s) => s.selection.nodeIds.length > 0)
  useEffect(() => {
    if (shapeInHand) fetchBody()
  }, [shapeInHand])
  // While a shape is in hand its doors are on screen: the second press of a hand that double-clicks one of them
  // reaches nothing from the moment the dialog is asked for, the body being here or not (./secondPress.ts).
  useEffect(() => (shapeInHand ? keepSecondPressOut(window, asked) : undefined), [shapeInHand])
  return open ? <TypingAhead onClose={close}>{(typedAhead) => <Body typedAhead={typedAhead} />}</TypingAhead> : null
}

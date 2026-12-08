import { useEffect } from 'react'
import { useUI } from '../../store/uiStore'
import { fetchedBody, TypingAhead } from '../kit'

const { Body, fetchBody } = fetchedBody(() => import('./ExplainBody'))

const close = (): void => useUI.getState().openDialog(null)

/**
 * The dialog of "Add an explanation…". Mounted only while it is open, so every opening starts afresh, and its
 * body (the field, the marks' reader, the look) is a chunk of its own: nothing of it is in the first download
 * but this. The chunk is asked for when something is first selected, which is before the dialog can be asked
 * for; and what a person types before it has come is kept and stands in the field when it does.
 */
export function ExplainDialog() {
  const open = useUI((s) => s.dialog === 'explain')
  const somethingSelected = useUI((s) => s.selection.nodeIds.length + s.selection.edgeIds.length > 0)
  useEffect(() => {
    if (somethingSelected) fetchBody()
  }, [somethingSelected])
  return open ? (
    <TypingAhead lines onClose={close}>
      {(typedAhead) => <Body typedAhead={typedAhead.text} />}
    </TypingAhead>
  ) : null
}

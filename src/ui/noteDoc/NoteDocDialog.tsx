import { useEffect } from 'react'
import { useUI } from '../../store/uiStore'
import { fetchedBody, TypingAhead } from '../kit'
import { NOTE_DOC, noteInHand } from './noteDocCommands'

const { Body, fetchBody } = fetchedBody(() => import('./NoteDocBody'))

const close = (): void => useUI.getState().openDialog(null)

/**
 * The dialog of "Edit with a preview…". Mounted only while it is open, so every opening starts from the note as it is,
 * and its body (the field, the marks' reader, the look) is a chunk of its own, out of the first download. The
 * chunk is asked for when a sticky note is selected, which the first press of a double click does; what a person
 * types before it has come is kept and stands in the field when it does.
 */
export function NoteDocDialog() {
  const open = useUI((s) => s.dialog === NOTE_DOC)
  const selection = useUI((s) => s.selection)
  useEffect(() => {
    if (noteInHand() !== null) fetchBody()
  }, [selection])
  return open ? (
    <TypingAhead lines onClose={close}>
      {(typedAhead) => <Body typedAhead={typedAhead.text} />}
    </TypingAhead>
  ) : null
}

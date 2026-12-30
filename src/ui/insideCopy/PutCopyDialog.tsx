import { useUI } from '../../store/uiStore'
import { fetchedBody, TypingAhead } from '../kit'

const { Body } = fetchedBody(() => import('./PutCopyBody'))

const close = (): void => useUI.getState().openDialog(null)

/** The window of "Put a copy of a diagram here…". Mounted only while it is open; its body is a chunk of its own. */
export function PutCopyDialog() {
  const open = useUI((s) => s.dialog === 'putCopy')
  return open ? <TypingAhead onClose={close}>{(typedAhead) => <Body typedAhead={typedAhead} />}</TypingAhead> : null
}

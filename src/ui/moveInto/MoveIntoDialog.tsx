import { useUI } from '../../store/uiStore'
import { fetchedBody, TypingAhead } from '../kit'

const { Body } = fetchedBody(() => import('./MoveIntoBody'))

const close = (): void => useUI.getState().openDialog(null)

/**
 * The dialog of "Move into the diagram inside…". Mounted only while it is open, so every opening starts afresh,
 * and its body is a chunk of its own that comes at the command's first run: nothing of it is in the first
 * download but this. What is typed while the body is on its way is kept, and the body begins with it.
 */
export function MoveIntoDialog() {
  const open = useUI((s) => s.dialog === 'moveInto')
  return open ? <TypingAhead onClose={close}>{(typedAhead) => <Body typedAhead={typedAhead} />}</TypingAhead> : null
}

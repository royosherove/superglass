import { nameTypedFor } from '../../commands/palette/typedName'
import { useUI } from '../../store/uiStore'
import { fetchedBody, TypingAhead } from '../kit'

const { Body } = fetchedBody(() => import('./ConnectToBody'))

const close = (): void => useUI.getState().openDialog(null)

/**
 * The dialog of "Connect this shape to…", of "Select a shape by its name…" and of "Add a loop" from one shape. Mounted only while it is open, so
 * every opening starts afresh, and its body is a chunk of its own that comes at the first run of any of them:
 * nothing of it is in the first download but this. A person who knows the way types the name and Enter at once:
 * what is typed while the body is on its way is kept, and the body begins with it. A name typed in the list of
 * commands after the command's words (“arrow to the reviewer”) stands first: the shape that is marked when the
 * dialog opens is the one that was named.
 */
export function ConnectToDialog() {
  const ask = useUI((s) => (s.dialog === 'connectTo' || s.dialog === 'shapeByName' || s.dialog === 'loopTo' ? s.dialog : null))
  return ask ? (
    <TypingAhead key={ask} onClose={close} begins={nameTypedFor(ask)}>
      {(typedAhead) => <Body ask={ask} typedAhead={typedAhead} />}
    </TypingAhead>
  ) : null
}

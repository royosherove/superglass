import { accept } from '../../../extend/client'
import type { Extension } from '../../../extend/format'
import type { IconsContent } from '../../../extend/icons/kind'
import { useUI } from '../../../store/uiStore'
import { lookBegan, lookEnded } from '../look'
import { answerNotNow } from '../open'
import { addedToast } from '../words'
import { ownRoot } from './ownRoot'
import { Sheet } from './Sheet'

/**
 * Where the sheet of an offered set stands while it is looked at: a dialog in a small root of its own. The sheet
 * carries the two answers itself, so the card that asks steps back while it is open (`lookBegan`), and a change
 * to the offer is shown in it (../look.ts ends the look and begins it again).
 */

const host = ownRoot('icons-sheet')
/** Counts the looks, so that each is a sheet of its own (a changed offer does not inherit a switch). */
let looks = 0

/** Opens the sheet of an offered set. Answers what closes it; asked of a sheet that is closed, it does nothing. */
export function openSheet(extension: Extension): () => void {
  const { id, name } = extension
  let open = true
  const close = (): void => {
    if (!open) return
    open = false
    host().render(null)
    lookEnded(id)
  }
  const add = async (): Promise<void> => {
    const answer = await accept(id)
    useUI.getState().toast(answer.ok ? addedToast(name) : answer.error, answer.ok ? 'info' : 'error')
    close()
  }
  const notNow = (): void => {
    answerNotNow(id)
    close()
  }
  lookBegan(id)
  host().render(<Sheet key={++looks} name={name} content={extension.content as IconsContent} onClose={close} onNotNow={notNow} onAdd={() => void add()} />)
  return close
}

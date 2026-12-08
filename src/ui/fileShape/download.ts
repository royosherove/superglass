import { saidName } from '../../drop/words'
import { downloadBlob } from '../../export/download'
import { UNKNOWN_TYPE } from '../../files/kinds'
import { entryOf } from '../../files/table'
import { fileWords } from '../../files/words'
import type { ID } from '../../model/types'
import { NAME } from '../../name.mjs'
import { fileBytes } from '../../remote/files'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/** The words on the button that gives a shape's file back, and the title of its command. */
export const DOWNLOAD = 'Download the file'

/** The one selected shape, where it names a file of the drawing; else null. */
export function selectedFileShape(): ID | null {
  const { nodeIds } = useUI.getState().selection
  const { doc } = useDoc.getState()
  return nodeIds.length === 1 && entryOf(doc, doc.nodes[nodeIds[0]]?.file) ? nodeIds[0] : null
}

/** What is said where a shape's file is in no store this page reaches. */
export const notHere = (name: string): string => `${fileWords.notHere}: ${saidName(name, 'This file')} is neither inside this drawing nor on the ${NAME.display} server.`

/**
 * Saves the file a shape names under the file's own name, as it came. It goes through a `blob:` address of a
 * type no browser draws: the app never opens a stored file in a tab. Where its bytes are not here, that is said
 * and nothing is saved. A shape that names no file does nothing.
 */
export async function downloadFileOf(shape: ID): Promise<void> {
  const { doc } = useDoc.getState()
  const id = doc.nodes[shape]?.file
  const file = entryOf(doc, id)
  if (id === undefined || file === undefined) return
  const bytes = await fileBytes(doc, id)
  if (bytes === null) return useUI.getState().toast(notHere(file.name), 'error')
  downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: UNKNOWN_TYPE }), file.name)
}

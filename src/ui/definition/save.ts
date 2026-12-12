import { quoted } from '../../api/labelSaid'
import { counted, leftOutSaid } from '../../definition/said'
import { DEFINITION_FILE_END, writeDefinition } from '../../definition/write'
import { saidAlone } from '../../drop/words'
import { safeFileName } from '../../export/download'
import { inReadingOrder } from '../../factory/engine/readingOrder'
import { flattenToRoot } from '../../model/diagrams'
import { downloadSaid, placeText } from '../../persistence/files'
import type { FileSort } from '../../persistence/files'
import { notify } from '../../persistence/notify'
import { useDoc } from '../../store/docStore'
import { FILE_SORT, MAP_DID_NOT_COME, NOT_READ, downloadedAs, downloadedInstead, notChanged, savedAs } from './saveWords'
import { mapForNow } from './useMap'

/**
 * Saves the drawing as a definition file, `<factory>.definition.yaml`: at the place that the person chooses
 * where the browser has such a dialog, else as a download. One message says whether it was saved or downloaded,
 * under which name and how much it holds, and, where something of the drawing is not in the file, how many
 * things and the first.
 *
 * The file is written from the main diagram, whichever diagram is open. Saving changes nothing of the drawing.
 */

const YAML = 'application/yaml'
const DEFINITION_FILES: FileSort = { id: 'definition', types: [{ description: FILE_SORT, accept: { [YAML]: ['.yaml'] } }], accept: `.yaml,${YAML}` }

/** The name of the file for a factory's id: made safe by the rule that names every file the app saves. */
export const definitionFileName = (factory: string): string => `${safeFileName(factory, 'factory')}${DEFINITION_FILE_END}`

export async function saveDefinition(): Promise<void> {
  const map = await mapForNow()
  if (map === undefined) return notify(MAP_DID_NOT_COME, 'error')
  let written: ReturnType<typeof writeDefinition>
  try {
    written = writeDefinition(flattenToRoot(useDoc.getState().doc), map, { say: quoted, inReadingOrder })
  } catch (error) {
    // The app's doors let no such drawing in; one that came another way is told, and the console says more.
    console.error('Writing the definition failed', error)
    return notify(NOT_READ, 'error')
  }
  if ('refused' in written) return notify(written.refused)

  const fileName = definitionFileName(written.factory)
  const placed = await placeText(fileName, written.text, DEFINITION_FILES, YAML)
  const holds = `${counted(written.slots, 'slot')} and ${counted(written.forms, 'form')}`
  const withLeftOut = (sentence: string): string => [sentence, leftOutSaid(written.leftOut)].filter(Boolean).join(' ')
  switch (placed.end) {
    case 'cancelled':
      return
    case 'written':
      return notify(withLeftOut(savedAs(saidAlone(placed.name, 'a file'), holds)), 'success')
    case 'refused':
      return notify(notChanged(saidAlone(placed.name, 'The file')))
    case 'failed':
      return notify(withLeftOut(downloadedInstead(saidAlone(placed.name, 'The file'), downloadSaid(fileName), holds)))
    case 'downloaded':
      return notify(withLeftOut(downloadedAs(downloadSaid(fileName), holds)), 'success')
  }
}

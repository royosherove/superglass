import { saidAlone } from '../../drop/words'
import type { ExampleFile } from '../../extend/examples'
import { downloadSaid, placeText } from '../../persistence/files'
import type { FileSort } from '../../persistence/files'
import { notify } from '../../persistence/notify'
import { EXTENSION_FILE_SORT, exampleDownloadedAs, exampleDownloadedInstead, exampleNotChanged, exampleSavedAs } from './guideWords'

/**
 * Hands an example to the person as a file of their own: at the place that they choose where the browser has
 * such a dialog, else as a download. One message says under which name, and where a changed file is added;
 * nothing is said where they close the dialog of the browser. Nothing of the app changes: the file is added
 * like any other, in File, Extensions. One save at a time: a press while one is out starts nothing.
 */

const EXTENSION_FILES: FileSort = { id: 'extension', types: [{ description: EXTENSION_FILE_SORT, accept: { 'application/json': ['.json'] } }], accept: '.json,application/json' }

/** True from a press until its save has ended. The browser shows one dialog at a time, so one mark holds for every button. */
let saving = false

export async function saveExample(file: ExampleFile): Promise<void> {
  if (saving) return
  saving = true
  try {
    await placeAndSay(file)
  } finally {
    saving = false
  }
}

async function placeAndSay(file: ExampleFile): Promise<void> {
  const placed = await placeText(file.fileName, file.text, EXTENSION_FILES)
  switch (placed.end) {
    case 'cancelled':
      return
    case 'written':
      return notify(exampleSavedAs(saidAlone(placed.name, 'a file')), 'success')
    case 'refused':
      return notify(exampleNotChanged(saidAlone(placed.name, 'The file')))
    case 'failed':
      return notify(exampleDownloadedInstead(saidAlone(placed.name, 'The file'), downloadSaid(file.fileName)))
    case 'downloaded':
      return notify(exampleDownloadedAs(downloadSaid(file.fileName)), 'success')
  }
}

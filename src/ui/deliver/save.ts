import type { SectionId } from '../../api/document'
import { currentDoc, toast } from '../../commands/context'
import { documentFileName, downloadBlob } from '../../export/download'
import { withPicturesInHand } from '../../remote/files'
import { browserKey, readItem, writeItem } from '../../store/browserMemory'
import { copyText } from '../agent/copy'
import { makeDocument } from './make'
import type { MadeDocument } from './make'
import { printHtml } from './print'
import { toldNow } from './told'
import { COPIED, PRINTING, savedSays } from './words'

/** The two formats a design document is saved in from the page. */
export type SavedFormat = 'html' | 'md'

const MIME: Readonly<Record<SavedFormat, string>> = { html: 'text/html', md: 'text/markdown' }

/** Where this browser remembers the format last saved: the one press saves in it. Not the file's to keep. */
const REMEMBERED = browserKey('deliver.format')

/** The format the one press saves in: the one last saved from the dialog in this browser, else HTML. */
export function formatToSave(): SavedFormat {
  return readItem(REMEMBERED) === 'md' ? 'md' : 'html'
}

/** A browser that keeps nothing saves HTML next time: nothing to say. */
function remember(format: SavedFormat): void {
  writeItem(REMEMBERED, format)
}

/** `<drawing> - design document.html`: the name the file is saved under, which the doors give its text too. */
export { documentFileName }

/** The document of the drawing in hand, as of now, with its stored pictures in hand as an export takes them. */
async function made(sections: readonly SectionId[] | undefined): Promise<MadeDocument> {
  return makeDocument(await withPicturesInHand(currentDoc(), 'svg'), toldNow(sections))
}

/** Saves the design document as one file and says what was saved. */
export async function saveDocument(format: SavedFormat, sections?: readonly SectionId[]): Promise<void> {
  const { document, html, markdown } = await made(sections)
  downloadBlob(new Blob([format === 'html' ? html : markdown], { type: `${MIME[format]};charset=utf-8` }), documentFileName(document.name, format))
  remember(format)
  toast(savedSays(document, format), 'success')
}

/** Opens the browser's print window on the document: "Save as PDF" there. */
export async function printDocument(sections?: readonly SectionId[]): Promise<void> {
  printHtml((await made(sections)).html)
  toast(PRINTING)
}

/** Puts the document's text on the clipboard. */
export async function copyDocument(sections?: readonly SectionId[]): Promise<void> {
  if (await copyText((await made(sections)).markdown)) toast(COPIED, 'success')
}

import { fileTooLong, notWritten, readerRefuses } from '../api/tooLongSaid'
import type { DrawioListener, PictureAdds, Refused as DrawioRefused } from '../drawio'
import { convertingBegins } from '../drawio/firstWords'
import { LISTS, tell, TELL_BYTES } from '../drop/tell'
import type { Lists, Told } from '../drop/tell'
import { saidAlone, whileConverting } from '../drop/words'
import { AS_ARRANGED } from '../import/clearer'
import { convertingBegins as convertingBeginsOf } from '../import/firstWords'
import type { ImportFormat } from '../import/format'
import { FORMATS } from '../import/formats'
import { endsNeverRead } from '../import/neverRead'
import type { Importer, ImportListener, Refused } from '../import/result'
import { convertingSays, keptSays, leftOutSaid, neverReadSays, openedSays, refusedSays, tookTooLongSays } from '../import/words'
import { HEAD } from '../factory/traces'
import { fileEndsRead } from '../model/fileEnds'
import type { ArchDocument, ID } from '../model/types'
import { DocumentError, LIMITS, mostFileBytes, parseDocument, serializeDocument, writtenTooLong } from '../model/validate'
import { NAME } from '../name.mjs'
import { asKept, useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { noteSetAsideDownloaded } from './aside'
import { barGoes, convert, useConverting } from './converting'
import { showMade, showParsed } from './documents'
import { keepOthers, otherReadings } from './drawioAsShapes'
import { FILE_EXTENSION, fileNameFor } from './fileName'
import { isNotADiagram, logRefusal, notify, notOpened, readerNotLoaded, reason, repairList } from './notify'
import { fileOf, forgetFileHandle, rememberFile, rememberFileName } from './openFile'
import { fileNoted } from './opened'
import { fileNotedByOtherWords } from './otherWords'
import { drawingFileOf } from './pictureDrawing'
import { BACKUP_KEY, BACKUP_UNREAD_KEY, readItem, wordInUse } from './storage'
import { useKeeping } from './status'
import { sameContent } from './wholeDocument'

/**
 * Diagrams as files on disk.
 *
 * Where the browser has the File System Access API (Chrome, Edge), Save asks once where the file goes and from
 * then on writes straight back to it, and a file opened through the file dialog is saved back in place.
 * Everywhere else Save is a download and Open is a file input.
 */

interface PickerFileType {
  description: string
  accept: Record<string, string[]>
}

/** The File System Access pickers, which the DOM typings do not cover yet. */
interface PickerHost {
  showSaveFilePicker?: (options: { id?: string; suggestedName?: string; types?: PickerFileType[] }) => Promise<FileSystemFileHandle>
  showOpenFilePicker?: (options: { id?: string; multiple?: boolean; types?: PickerFileType[] }) => Promise<FileSystemFileHandle[]>
}

/** A sort of file the dialogs can be asked for: a diagram, or a run in a file of its own (`runs.ts`). */
export interface FileSort {
  /**
   * The sort's own part of the id that lets the browser reopen the dialogs in the folder used last time for this
   * sort of file: `dialogId` puts the word that the browser is on before it.
   */
  id: string
  // Only the last extension is named: compound ones (".superglass.json") are not accepted by every browser version.
  types: PickerFileType[]
  /** What a plain file input takes. */
  accept: string
}

const DIAGRAM_FILES: FileSort = {
  id: 'diagram',
  types: [{ description: `${NAME.display} diagram`, accept: { 'application/json': ['.json'] } }],
  accept: ['.json', ...fileEndsRead('drawing'), 'application/json'].join(','),
}

/** Whether the system's dialog is handed an ending: one with a second dot is not taken by every version of a browser, and a dialog that refuses one ending is gone for every format. */
const dialogTakes = (ending: string): boolean => !ending.includes('.', 1)

/**
 * What Open asks for where these are the formats of other diagram tools that open as a new diagram: a diagram's
 * file, or a file of one of them. The row of kinds names each; the endings of each, and those that it offers
 * besides, stand under its type: the dialog is handed those of one dot alone, the plain file input each whole.
 * What a file is, its bytes tell, and its name where they do not.
 */
export function openedFilesOf(formats: readonly ImportFormat[]): FileSort {
  const accept = new Map(Object.entries(DIAGRAM_FILES.types[0].accept))
  const offered = formats.map(({ type, endings, alsoOffered = [] }) => ({ type, endings: [...endings, ...alsoOffered] }))
  for (const { type, endings } of offered) {
    const taken = Array.from(new Set([...(accept.get(type) ?? []), ...endings.filter(dialogTakes)]))
    if (taken.length > 0) accept.set(type, taken)
  }
  return {
    id: DIAGRAM_FILES.id,
    types: [{ description: `Diagrams (${[NAME.display, ...formats.map(({ name }) => name)].join(', ')})`, accept: Object.fromEntries(accept) }],
    accept: [DIAGRAM_FILES.accept, ...offered.flatMap(({ endings }) => endings)].join(','),
  }
}

/** What Open asks for. Save asks for `DIAGRAM_FILES`: nothing writes a file of another diagram tool. */
const OPENED_FILES: FileSort = openedFilesOf(FORMATS)

function pickers(): PickerHost | null {
  // A scripted browser cannot show the system's file dialog: the pickers reject at once, exactly as if the
  // person had pressed Cancel. Scripted sessions get the download and the file input instead, which can be driven.
  if (typeof window === 'undefined' || navigator.webdriver) return null
  return window as unknown as PickerHost
}

/** The id that a dialog is handed: the technical word that the browser is on, a dash and the sort's own part. Asked at every dialog. */
const dialogId = (sort: FileSort): string => `${wordInUse()}-${sort.id}`

function errorName(error: unknown): string {
  return typeof error === 'object' && error !== null ? String((error as { name?: unknown }).name) : ''
}

/* --------------------------------------------------------------------- save */

export type SaveOutcome = 'saved' | 'downloaded' | 'cancelled'

/** A file that was handed to the browser as a download, as its sentence names it: its name is made of a drawing's or a scenario's name, which may be a stranger's words. */
export const downloadSaid = (fileName: string): string => saidAlone(fileName, 'a file')

export function download(fileName: string, text: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  // Firefox only follows a click on a link that is part of the page.
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Not straight away: some browsers have not started reading the blob yet when click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** A file handle to write to, 'cancelled' when the dialog was dismissed, or null when there is no dialog to show. */
export async function pickSaveLocation(suggestedName: string, sort: FileSort = DIAGRAM_FILES): Promise<FileSystemFileHandle | 'cancelled' | null> {
  const host = pickers()
  if (!host?.showSaveFilePicker) return null
  try {
    return await host.showSaveFilePicker({ id: dialogId(sort), suggestedName, types: sort.types })
  } catch (error) {
    // Dismissing the dialog is a decision. Anything else (the page may not show dialogs right now, or runs
    // inside a frame that may not) means there is no dialog to be had: download instead.
    return errorName(error) === 'AbortError' ? 'cancelled' : null
  }
}

export async function writeFile(handle: FileSystemFileHandle, text: string): Promise<'ok' | 'refused' | 'failed'> {
  try {
    const stream = await handle.createWritable()
    try {
      await stream.write(text)
      await stream.close()
    } catch (error) {
      // The file on disk is only replaced when the stream closes, so abandoning it leaves the old contents.
      await stream.abort().catch(() => undefined)
      throw error
    }
    return 'ok'
  } catch (error) {
    // The browser asks before a page may change a file it has only opened; this is the person answering no.
    const name = errorName(error)
    if (name === 'NotAllowedError' || name === 'AbortError') return 'refused'
    console.error(`Could not write to ${handle.name}`, error)
    return 'failed'
  }
}

/** Where a text went: into the file that the person chose, nowhere, or to the browser as a download. */
export type Placed =
  | { readonly end: 'written'; readonly name: string }
  | { readonly end: 'cancelled' }
  /** The person did not let the page change the file: nothing was written and nothing downloaded. */
  | { readonly end: 'refused'; readonly name: string }
  /** The chosen file could not be written, so the text was downloaded. */
  | { readonly end: 'failed'; readonly name: string }
  | { readonly end: 'downloaded' }

/**
 * A text as a file that the person places: where the browser has the dialog, at the place chosen there, and
 * nothing at all where they close it; else as a download under `fileName`. A text that the chosen file did not
 * take is downloaded: it must end up somewhere. The caller says what happened.
 */
export async function placeText(fileName: string, text: string, sort: FileSort, type?: string): Promise<Placed> {
  const picked = await pickSaveLocation(fileName, sort)
  if (picked === 'cancelled') return { end: 'cancelled' }
  if (picked) {
    const written = await writeFile(picked, text)
    if (written === 'ok') return { end: 'written', name: picked.name }
    if (written === 'refused') return { end: 'refused', name: picked.name }
    download(fileName, text, type)
    return { end: 'failed', name: picked.name }
  }
  download(fileName, text, type)
  return { end: 'downloaded' }
}

function finishSave(doc: ArchDocument, message: string, tone: 'success' | 'info' = 'success'): void {
  // Writing takes a moment. If the diagram changed meanwhile, those changes are not in the file. (Opening or
  // closing the diagram inside a shape meanwhile changes nothing that was written.)
  if (sameContent(asKept(useDoc.getState().doc), doc)) useDoc.getState().markSaved()
  notify(message, tone)
}

/**
 * Saves the document as a file named after it: back to its file when it has one, else to a place the person
 * picks, else as a download. The name that is proposed, and that a download gets, has the ending of the file
 * that the document is known to live in (by the tab's memory, then by the list of opened files, then by that
 * list under the keys of a word that is not in use), so that one file is kept for it; a document that is known
 * to live in no file gets the ending of a newly saved diagram. The file holds the whole document, whichever of
 * its diagrams is open on the stage.
 *
 * @param options.as Save as: always ask where the file goes, even when the diagram has a file already. The new
 *   file becomes the diagram's file, as in any editor, and is proposed with the ending of a newly saved diagram.
 */
export async function saveDocumentToFile(options: { as?: boolean } = {}): Promise<SaveOutcome> {
  // Save works while a film is made too: the file gets the drawing without the page of the film.
  const doc = asKept(useDoc.getState().doc)
  // Asked before the text is made and before anything is asked of the browser: a file longer than this is not opened again.
  const tooLong = writtenTooLong(doc)
  if (tooLong) {
    notify(fileTooLong(tooLong, 'saved'), 'error')
    return 'cancelled'
  }
  const text = serializeDocument(doc)
  // And read as its file will be, before anything is asked of the browser: a file that the reader refuses is not opened again.
  const refused = readerRefuses(text)
  if (refused) {
    notify(notWritten(refused, 'saved'), 'error')
    return 'cancelled'
  }
  const fileName = fileNameFor(doc.name, options.as ? null : (useKeeping.getState().fileName ?? fileNoted(doc.id) ?? fileNotedByOtherWords(doc.id)))

  let handle = options.as ? null : fileOf(doc.id)
  if (!handle) {
    const picked = await pickSaveLocation(fileName)
    if (picked === 'cancelled') return 'cancelled'
    handle = picked
  }
  if (!handle) {
    download(fileName, text)
    // The browser decides where a download lands and what it is finally called; this is the name it was given.
    if (sameContent(asKept(useDoc.getState().doc), doc)) rememberFileName(fileName)
    finishSave(doc, `Downloaded ${downloadSaid(fileName)}.`)
    return 'downloaded'
  }

  const written = await writeFile(handle, text)
  if (written === 'ok') {
    if (useDoc.getState().doc.id === doc.id) rememberFile(handle, doc.id)
    finishSave(doc, `Saved ${saidAlone(handle.name, 'the file')}.`)
    return 'saved'
  }
  // Whatever went wrong with this file, the next Save starts by asking where to put the diagram.
  forgetFileHandle()
  if (written === 'refused') {
    notify(`${saidAlone(handle.name, 'The file')} was not changed. Save again to choose where the diagram goes.`)
    return 'cancelled'
  }
  // The work must end up somewhere.
  download(fileName, text)
  finishSave(doc, `${saidAlone(handle.name, 'The file')} could not be written, so the diagram was downloaded as ${downloadSaid(fileName)} instead.`, 'info')
  return 'downloaded'
}

/* --------------------------------------------------------------------- open */

export interface PickedFile {
  file: File
  /** Present when the file came from the system dialog of a browser that lets the page write back to it. */
  handle: FileSystemFileHandle | null
}

let fileInput: HTMLInputElement | null = null

function pickWithInput(accept: string): Promise<File | null> {
  // An input left over from a dialog that was dismissed without telling us (older browsers have no cancel event).
  fileInput?.remove()
  fileInput = null
  // A browser only opens a file dialog in answer to a click or a key press. Asked at any other moment it does
  // nothing and says nothing, and the promise below would wait for ever.
  if (navigator.userActivation?.isActive === false) return Promise.resolve(null)
  return new Promise((resolve) => {
    const input = document.createElement('input')
    fileInput = input
    input.type = 'file'
    input.accept = accept
    input.style.display = 'none'
    const finish = (file: File | null) => {
      input.remove()
      if (fileInput === input) fileInput = null
      resolve(file)
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => finish(null))
    // Safari only reports the choice when the input is part of the page.
    document.body.appendChild(input)
    input.click()
  })
}

/** The file a person picks in the system's dialog (or through a file input where there is none); null when they pick none. */
export async function pickFile(sort: FileSort = OPENED_FILES): Promise<PickedFile | null> {
  const host = pickers()
  if (host?.showOpenFilePicker) {
    try {
      const [handle] = await host.showOpenFilePicker({ id: dialogId(sort), multiple: false, types: sort.types })
      return handle ? { file: await handle.getFile(), handle } : null
    } catch (error) {
      if (errorName(error) === 'AbortError') return null
      // No dialog to be had from here (see pickSaveLocation): the file input is the way.
    }
  }
  const file = await pickWithInput(sort.accept)
  return file ? { file, handle: null } : null
}

/**
 * Opens a diagram from a file: the given one, or one the person picks.
 * Never rejects. A file that cannot be opened is reported in a toast and the open diagram stays as it is.
 *
 * @returns true when a diagram was opened
 */
export async function openDocumentFromFile(file?: File): Promise<boolean> {
  let picked: PickedFile | null
  try {
    picked = file ? { file, handle: null } : await pickFile()
  } catch (error) {
    notify(`The file could not be opened. ${reason(error)}`, 'error')
    return false
  }
  return picked ? showPicked(picked) : false
}

/** What a file is: told by its first bytes, and by its name where they do not tell. */
async function toldOf(file: File, lists: Lists): Promise<Told> {
  return tell(new Uint8Array(await file.slice(0, TELL_BYTES).arrayBuffer()), file.size, file.name, lists)
}

/** Who has a file opened, as the door that opens it asks them and tells them. */
export interface Opener {
  /** Asked the moment before the diagram with this id is put on the stage. Where it answers false the diagram is not put there, and nothing is said of it. */
  lands: (diagram: ID) => boolean
  /** Is told each sentence of the opening. */
  says: typeof notify
  /** Is told of a plain-text file that its reader does not open, before its refusal is said: the sentence about "it" where it is kept as a file instead, where there is one. */
  keepsAs?: (sentence: string | undefined) => void
}

/** A file that is opened by itself: its diagram lands by the rule of the tabs, and the app says each sentence as a message. */
const BY_ITSELF: Opener = { lands: () => true, says: notify }

/** Whether a file is being read into a diagram, so that nothing else is opened: one sentence says which file. */
function refusedWhileReading({ says }: Opener): boolean {
  const reading = useConverting.getState().busy
  if (reading === null) return false
  says(whileConverting(reading))
  return true
}

/**
 * What a drop says of a picture whose drawing the reader refused: `it`, the sentence about "it" that follows the
 * sentence of the picture's shape; `named`, the same by the picture's name, where no sentence of the shape is said.
 */
export interface InsideRefused {
  it: string
  named: string
}

/**
 * How the opening of a draw.io file ended. `true`: a diagram was opened. `false`: none was, and a sentence has
 * said why. `busy`: another file was being read into a diagram, and one sentence has said that nothing else is
 * opened or added. null: the reader finds that the file is no draw.io file after all. `InsideRefused`: the
 * reader refused the drawing that a dropped picture carries and nothing was said: the picture is still added,
 * and these are the sentences for it.
 */
export type DrawioEnded = boolean | 'busy' | InsideRefused | null

/**
 * Opens a draw.io file as a new diagram with unsaved changes, and each further page of it as a diagram in a tab
 * of its own, the first in front. Nothing of the file is remembered, so such a diagram lives in no file and the
 * first Save asks where. The reader is loaded when the first such file is opened: where
 * it cannot be loaded, or has not come in time, one sentence says so, and nothing more of the file is read. From
 * here to the end of the reading no other file is opened, and a bar says so from the same moment: the file, then
 * how far the reading is.
 *
 * @param picture where the file is the drawing that an SVG picture carried: the name of the picture, which the
 *   bar and every sentence say, since it is the file that the person knows, while the reader names the diagram by
 *   `file`; and with `adds`, after a drop, how the sentence of the opened file says that the picture itself is added
 * @returns how the opening ended
 */
async function showDrawio(file: File, picture?: { name: string; adds?: PictureAdds }, opener = BY_ITSELF): Promise<DrawioEnded> {
  // Two files that came in one moment: the second is told what any file is told that comes while one is read.
  if (refusedWhileReading(opener)) return 'busy'
  const name = picture?.name ?? file.name
  const bar = convert(name, convertingBegins(name))
  let opened = false
  try {
    const reader = await bar.loaded(import('../drawio')).catch((error: unknown) => {
      logRefusal(name, error)
      return null
    })
    if (!reader) {
      opener.says(readerNotLoaded(name), 'error')
      return false
    }
    const { carriedSays, convertingSays, insideRefusedSays, leftOutInAll, openedSays, readDrawio, refusedSays, sankeysAmong, tooLargeFor } = reader
    // A dropped picture is still added as the picture it is: nothing is said here, and the sentence of its shape says why the drawing inside was not opened.
    const refuses = (refused: DrawioRefused): false | InsideRefused => {
      if (picture?.adds) return { it: insideRefusedSays(refused), named: insideRefusedSays(refused, name) }
      opener.says(refusedSays(name, refused, 'opened'), 'error')
      return false
    }
    // Asked before the file is read: of a larger one no byte more is read, and the bar goes with no report.
    const tooLarge = tooLargeFor(file.size)
    if (tooLarge) return refuses(tooLarge)
    // The last report comes when the file is read: what is left is the stage's, which says nothing of how far it is.
    const progress: DrawioListener = ({ read, of, ...counts }) => bar.tell(read < of ? { label: convertingSays(name, counts), value: read / of } : { label: convertingSays(name, 'drawing'), value: null })
    const bytes = new Uint8Array(await file.arrayBuffer())
    const read = await readDrawio(bytes, file.name, { progress })
    if (!('refused' in read)) {
      const { pages, inFile, notOpened } = read
      const docs = pages.map((page) => parseDocument(page.doc).doc)
      // Whether wide connectors are a flow is not in a file: a page that opened as a Sankey can be had as shapes, and one that was turned down as a Sankey, by the one command of the message.
      const others = await otherReadings(
        reader,
        bytes,
        name,
        pages,
        docs.map(({ id }) => id),
      )
      if (!opener.lands(docs[0].id)) return false
      const said = (opened: number): ReturnType<Parameters<typeof showMade>[1]> => {
        const shown = pages.slice(0, opened)
        const leftOut = leftOutInAll(shown)
        const ofFile = openedSays(name, { inFile, opened, notOpened, asSankey: sankeysAmong(shown) }, leftOut)
        const message = picture ? `${ofFile} ${carriedSays(picture.adds)}` : ofFile
        const action = keepOthers(others, docs.slice(0, opened).map(({ id }) => id))
        return { message, tone: leftOut.length === 0 && opened === inFile ? 'success' : 'info', ...(action !== undefined && { action }) }
      }
      showMade(docs, said, opener.says)
      opened = true
      return true
    }
    return read.refused.kind === 'notDrawio' ? null : refuses(read.refused)
  } finally {
    void bar.ends(opened)
  }
}

/**
 * Opens the draw.io drawing that an SVG picture carries, of which the teller said `svg-drawio`, as a draw.io file
 * is opened. One level: what is taken out of the picture goes straight to the reader of draw.io files, never to a
 * door that tells a file. Where nothing is taken out nothing is said, and the picture is the picture it was.
 *
 * @param adds after a drop: how the picture itself is added, which the sentence of the opened drawing then says
 * @returns how the opening of a draw.io file ended; null also where nothing was taken out
 */
export async function showCarriedDrawing(picture: File, lists: Lists = LISTS, adds?: PictureAdds, opener?: Opener): Promise<DrawioEnded> {
  const drawing = await drawingFileOf(picture, lists)
  return drawing ? showDrawio(drawing, { name: picture.name, adds }, opener) : null
}

/**
 * How the reading of a file of another diagram tool ended. `opened`: its diagram stands. `refused`: it was not
 * opened, and a sentence has said why. `busy`: another file was being converted, and one sentence has said that
 * nothing else is opened or added. `tooLong`: its reading did not end in time, and a sentence has said so. On
 * either of the two the drop that brought it ends. `kept`: it was not opened and the drop that brought it keeps it as the
 * file it is: the sentence about "it" that follows the sentence of its file shape, where there is one. `unkept`:
 * the sentence of its refusal, which is said instead where the store then does not take the file.
 */
export type ImportEnded = 'opened' | 'refused' | 'busy' | 'tooLong' | { kept: string | undefined; unkept?: string }

/** What the door shows of a file that its reader read: why it is not opened, or its diagram with the sentence of the opened file. */
type Read = { refused: Refused } | { doc: ArchDocument; says: { message: string; tone: 'success' | 'info' }; layerInHand?: ID }

/** How far a reading is, from 0 to 1, whatever numbers its reader reports. */
const share = (read: number, of: number): number => Math.min(1, Math.max(0, read / of)) || 0

/**
 * What the reader makes of a file's bytes. A file that grew past the bound of its format since its size was asked
 * is refused before the reader sees a byte. A reader that fails, whose diagram is none, or whose answer is not what
 * an answer holds, so that its sentence cannot be made, is said as a damaged file.
 */
async function readBy(importer: Importer, format: ImportFormat, bytes: Uint8Array, fileName: string, progress: ImportListener): Promise<Read> {
  if (bytes.length > format.fileBytes) return { refused: { kind: 'tooLarge' } }
  try {
    const read = await importer.read(bytes, fileName, { progress, ...AS_ARRANGED })
    if ('refused' in read) {
      if (typeof read.refused.kind !== 'string') throw new TypeError('A refusal names no kind.')
      return read
    }
    const whole = leftOutSaid(read.leftOut).length === 0 && !(read.counts.parts > 1)
    return { doc: parseDocument(read.doc).doc, says: { message: openedSays(format, fileName, read, importer), tone: whole ? 'success' : 'info' }, layerInHand: read.layerInHand }
  } catch (error) {
    logRefusal(fileName, error)
    return { refused: { kind: 'damaged' } }
  }
}

/**
 * Opens a file of another diagram tool as a new diagram with unsaved changes, by the reader of its format: the
 * reader is loaded when the first such file comes, and the same bar says the file and how far the reading is.
 * From here to the end of the reading no other file is opened, and the reading is waited for no longer than its
 * bound: past it one sentence says so, and what the reader answers later opens nothing. A file over the bound of
 * its format is refused before the reader is loaded and before a byte of it is read. `keeps`: a drop brought the file and keeps it as
 * the file it is where it is not opened: its sentence is handed back and nothing is said here, but that the
 * reader could not be loaded.
 */
export async function showImported(file: File, format: ImportFormat & Required<Pick<ImportFormat, 'load'>>, keeps = false, opener = BY_ITSELF): Promise<ImportEnded> {
  if (refusedWhileReading(opener)) return 'busy'
  const notOpened = (refused: Refused, importer?: Importer): ImportEnded => {
    const unkept = refusedSays(format, { name: file.name, bytes: file.size }, refused, 'opened', importer)
    const kept = format.quietWhenKept ? undefined : keptSays(format, file.size, refused, importer)
    if (keeps) return format.quietWhenKept ? { kept } : { kept, unkept }
    if (format.plainText) opener.keepsAs?.(kept)
    opener.says(unkept, 'error')
    return 'refused'
  }
  if (file.size > format.fileBytes) return notOpened({ kind: 'tooLarge' })
  const bar = convert(file.name, convertingBeginsOf(format, file.name))
  let opened = false
  try {
    const part = await bar.loaded(format.load()).catch((error: unknown) => {
      logRefusal(file.name, error)
      return null
    })
    if (!part) {
      opener.says(readerNotLoaded(file.name, format.name), 'error')
      return keeps ? { kept: undefined } : 'refused'
    }
    const { importer } = part
    // The last report comes when the file is read: what is left is the stage's, which says nothing of how far it is.
    const progress: ImportListener = ({ read, of, ...counts }) =>
      bar.tell(read < of ? { label: convertingSays(format, file.name, counts), value: share(read, of) } : { label: convertingSays(format, file.name, 'drawing'), value: null })
    const read = await bar.read(file.arrayBuffer().then((bytes) => readBy(importer, format, new Uint8Array(bytes), file.name, progress)))
    if (!read) {
      opener.says(tookTooLongSays(file.name, 'opened'), 'error')
      return 'tooLong'
    }
    if ('refused' in read) return notOpened(read.refused, importer)
    if (!opener.lands(read.doc.id)) return 'refused'
    showMade([read.doc], () => read.says, opener.says)
    // The layer that the reader names is in hand from the first moment, where the diagram holds it.
    if (read.doc.layers.some((layer) => layer.id === read.layerInHand)) useUI.setState({ activeLayerId: read.layerInHand })
    opened = true
    return 'opened'
  } finally {
    void bar.ends(opened)
  }
}

/**
 * Puts the diagram of a picked file on the stage, and makes that file the diagram's own. A file of another
 * diagram tool, told by its first bytes and by its name where they do not tell, opens as a new diagram instead:
 * by the reader of its format, and a format that names none by the road of a draw.io file. A file that is told
 * and never read is said what it is. While such a file is read no other file is opened.
 * Never rejects. A file that cannot be opened is reported in a toast and the open diagram stays as it is.
 *
 * @param lists the formats of other diagram tools and the files that are never read
 * @param opener who has it opened, where it is one of several files that are opened together
 * @returns true when a diagram was opened
 */
export async function showPicked(picked: PickedFile, lists: Lists = LISTS, opener = BY_ITSELF): Promise<boolean> {
  const { name } = picked.file
  if (refusedWhileReading(opener)) return false
  barGoes()
  // The first characters of the file's text: what tells the toast of a file that is no diagram that it is a trace.
  let head = ''
  try {
    const told = await toldOf(picked.file, lists)
    const format = lists.formats.find((row) => row.word === told)
    const { load } = format ?? {}
    // A file that its reader does not open is said so by the reader's door: it is never handed on to the parser of diagrams.
    if (format && load) return (await showImported(picked.file, { ...format, load }, false, opener)) === 'opened'
    const never = lists.neverRead.find((row) => row.word === told)
    if (never) {
      opener.says(neverReadSays(name, never, 'opened'), 'error')
      return false
    }
    // A name that ends as such a file ends opens nothing, whatever the file holds: it is said as a file that is no diagram, and no byte past its head is read.
    if (told !== 'empty' && endsNeverRead(name, lists.neverRead)) throw new DocumentError('A file whose name ends so is not opened.', 'not-a-diagram')
    // An SVG picture that carries a draw.io drawing opens as that drawing; where none is taken out, it is the file that it is.
    const drawn = format ? await showDrawio(picked.file, undefined, opener) : told === 'svg-drawio' ? await showCarriedDrawing(picked.file, lists, undefined, opener) : null
    if (drawn !== null) return drawn === true
    // Asked before the file is read. A drawing is held to its characters, and Save writes three bytes a character at the
    // most: every file that Save wrote is read, and one of more bytes holds more characters than a drawing may.
    if (picked.file.size > mostFileBytes(LIMITS.text)) throw new DocumentError(`This is too large to be ${NAME.withArticle} diagram.`, 'too-large')
    const text = await picked.file.text()
    head = text.slice(0, HEAD)
    const parsed = parseDocument(text)
    if (!opener.lands(parsed.doc.id)) return false
    showParsed(parsed, saidAlone(name, 'the file'), opener.says)
    // A diagram that needed repairs is no longer what the file holds: Save must not write the repaired version
    // straight over the original, so the link to the file is not made and the first Save asks where to write.
    if (picked.handle && parsed.repairs === 0) rememberFile(picked.handle, parsed.doc.id)
    else rememberFileName(name)
    return true
  } catch (error) {
    // The toast says what the file is and what to do instead; the parser's own reason is kept for the console.
    if (isNotADiagram(error)) logRefusal(name, error)
    opener.says(notOpened(picked.file, error, head), 'error')
    return false
  }
}

/* ------------------------------------------------- what the browser set aside */

/**
 * Which copy waits in this browser to be downloaded (see `downloadSetAside`): `unread`, one that could not be
 * opened at all; `asFound`, the copy of the diagram on the stage as it was before it was repaired, on hand for
 * as long as that diagram is on the stage; null when there is none.
 */
export function setAsideKind(): 'unread' | 'asFound' | null {
  if (readItem(BACKUP_KEY) === null) return null
  if (readItem(BACKUP_UNREAD_KEY) !== null) return 'unread'
  return useKeeping.getState().repairs?.asFound === true ? 'asFound' : null
}

/** Whether a copy is waiting in this browser to be downloaded (see `setAsideKind`, `downloadSetAside`). */
export function hasSetAside(): boolean {
  return setAsideKind() !== null
}

/**
 * Downloads, exactly as it was found, the copy of a diagram that this browser kept and could not open, or the
 * copy of a restored diagram as it was before it was repaired. It is the only way out for that copy: nothing
 * else reads it, and it is the first thing to go when storage runs short.
 *
 * @returns false when there is nothing to download
 */
export function downloadSetAside(): boolean {
  const text = readItem(BACKUP_KEY)
  if (text === null) {
    useKeeping.setState({ setAside: false })
    notify('There is no set-aside diagram in this browser.')
    return false
  }
  if (setAsideKind() === 'asFound') {
    const fileName = `Diagram before repairs${FILE_EXTENSION}`
    download(fileName, text)
    notify(`Downloaded ${downloadSaid(fileName)}: the diagram as this browser kept it, before it was repaired.`)
    return true
  }
  const fileName = `Set-aside diagram${FILE_EXTENSION}`
  download(fileName, text)
  // The person has it now: another copy that cannot be opened may take its place.
  noteSetAsideDownloaded(text)
  notify(`Downloaded ${downloadSaid(fileName)}, exactly as it was kept.`)
  return true
}

/** Whether the diagram on the stage was repaired when it was opened (see `downloadRepairs`). */
export function hasRepairs(): boolean {
  return useKeeping.getState().repairs !== null
}

/** Downloads the list of what was repaired in the diagram on the stage, as a text file. */
export function downloadRepairs(): boolean {
  const list = repairList()
  if (list === '') {
    notify('Nothing was repaired in this diagram.')
    return false
  }
  download(`${NAME.display} repairs.txt`, list, 'text/plain')
  notify('Downloaded the list of what was repaired.')
  return true
}

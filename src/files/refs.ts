/**
 * THE ONE WAY TO NAME A STORED FILE: an id of the document's table, on a shape (`NodeItem.file`) and, for a
 * picture that fills a shape or lies on the canvas, in the word of its style or of the settings
 * (src/model/pictureFill.ts). `readFileRef` keeps a reference only where its id is in the table; `usedFiles` finds
 * every reference of a document, so that packing, the autosave, the exports and "unused" all see the same files;
 * the room alone (`withRoom`) asks it of the drawing as it is now, without the kept copies of entered diagrams.
 */

import { canvasPictureId, shapePictureId } from '../model/pictureFill'
import type { ArchDocument, DiagramContent } from '../model/types'
import { isPicture } from './kinds'
import { entryOf, isFull, type FileTable } from './table'
import { fileWords } from './words'

/**
 * A drawing's table with room made, for a door whose new file the table is too full to take: without the
 * entries that nothing of the drawing names any more (`usedFiles`), which are the files of shapes that were
 * deleted. The drawing's own table where every entry is named: nothing is let go then. A door asks this only
 * where the table as it is cannot take its file (`tableThatTakes`, `landCarried`): a table with room lets
 * nothing go. It hands `addEntry` the table as it was, so the new file's id is above every id that was let go
 * and none is given a second time. What is let go still stands in every step of Undo, each a whole drawing with
 * its own table, and the door lays this table in the very step that adds the new file: one Undo takes the file
 * out and lays the entries back. What is named is read of the drawing as it is now (`diagramsNow`): a card that
 * was deleted inside the open diagram frees its file while that diagram is still open.
 */
export function withRoom(doc: ArchDocument): FileTable | undefined {
  const { files } = doc
  if (files === undefined) return files
  const used = usedFiles(doc, diagramsNow(doc))
  const kept = Object.entries(files).filter(([id]) => used.has(id))
  return kept.length === Object.keys(files).length ? files : Object.fromEntries(kept)
}

/** What `withRoom` answered for a drawing of the page's store, which is never changed in place. */
const reckoned = new WeakMap<ArchDocument, FileTable | undefined>()

/**
 * `withRoom` of a drawing of the page's store, reckoned once for the drawing as it stands: a drop of many files
 * into a table that stays full asks it for each. Never asked of a drawing that is changed in place, as the one
 * that a batch of operations works on: what it kept would be of the drawing as it was (src/api/files.ts asks
 * `withRoom` for each card).
 */
export function roomOf(doc: ArchDocument): FileTable | undefined {
  if (!reckoned.has(doc)) reckoned.set(doc, withRoom(doc))
  return reckoned.get(doc)
}

/** Whether a drawing of the page's store takes no file more: its table is full, and stays full with room made. */
export function hasNoRoom(doc: ArchDocument): boolean {
  return isFull(doc.files) && isFull(roomOf(doc), doc.files)
}

/** What the place that names a file can show: any file, a picture alone, or a 3D model alone. */
export type FileWanted = 'any' | 'picture' | 'model'

const NOT_WANTED: Record<Exclude<FileWanted, 'any'>, (id: string, word: string) => string> = {
  picture: fileWords.noPicture,
  model: fileWords.noModel,
}

/**
 * The id a reference names, where the table has it and it is what the place can show; else a warning and nothing.
 * `word`: the word of the file that names it, as the warning says it.
 */
export function readFileRef(value: unknown, files: FileTable | undefined, wanted: FileWanted, warn: (note: string) => void, word = 'file'): string | undefined {
  if (value === undefined) return undefined
  const id = typeof value === 'string' ? value : JSON.stringify(value)
  const found = entryOf({ files }, id)
  if (!found) {
    warn(fileWords.noSuchEntry(id, word))
    return undefined
  }
  const fits = wanted === 'any' || (wanted === 'picture' ? isPicture(found.type) : found.solid !== undefined)
  if (!fits) warn(NOT_WANTED[wanted as Exclude<FileWanted, 'any'>](id, word))
  return fits ? id : undefined
}

/** What the entry that a shape's `file` names must be, by the kind of the shape: the one list of the kinds that keep a file. */
export const SHAPE_WANTS: Record<string, FileWanted> = { image: 'any', art: 'model' }

/**
 * A shape's `file`: kept on a picture shape (any entry: a picture is shown, any other file is a file shape) and
 * on an artwork shape (only a 3D model, which stands), and on no other kind.
 */
export function readShapeFile(value: unknown, files: FileTable | undefined, kind: string, warn: (note: string) => void): string | undefined {
  if (value === undefined) return undefined
  if (Object.hasOwn(SHAPE_WANTS, kind)) return readFileRef(value, files, SHAPE_WANTS[kind], warn)
  warn(fileWords.wrongKindForFile)
  return undefined
}

/** Every diagram of a document: the one on the stage, those inside shapes, and those under an open one. */
export function everyDiagram(doc: ArchDocument): DiagramContent[] {
  return [doc, ...Object.values(doc.diagrams ?? {}), ...(doc.trail ?? [])]
}

/**
 * The diagrams that hold what a document holds now: `everyDiagram` without the entries of the open diagram and
 * of those under it. The document keeps those entries as they were entered until they are left; what they hold
 * now is on the stage and in the trail (src/model/types.ts `ArchDocument`), which are read whatever the entries say.
 */
function diagramsNow(doc: ArchDocument): DiagramContent[] {
  const trail = doc.trail ?? []
  const entered = new Set([doc.openDiagramId, ...trail.map((frame) => frame.diagramId)])
  const others = Object.entries(doc.diagrams ?? {}).filter(([id]) => !entered.has(id))
  return [doc, ...others.map(([, diagram]) => diagram), ...trail]
}

/**
 * The ids of the table that something of the document names: a shape, the picture that fills a shape, the picture
 * of the canvas. `diagrams`: the diagrams that are read for it: every one that the document holds, as an export
 * asks, unless the asker names its own.
 */
export function usedFiles(doc: ArchDocument, diagrams: readonly DiagramContent[] = everyDiagram(doc)): Set<string> {
  const used = new Set<string>()
  const take = (id: unknown): void => {
    if (typeof id === 'string' && entryOf(doc, id)) used.add(id)
  }
  take(canvasPictureId(doc.settings))
  for (const diagram of diagrams) {
    for (const node of Object.values(diagram.nodes)) {
      take(node.file)
      take(shapePictureId(node))
    }
  }
  return used
}

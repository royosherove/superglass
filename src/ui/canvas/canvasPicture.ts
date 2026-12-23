import { notAddedSays, pickFiles } from '../../commands/images'
import { saidName } from '../../drop/words'
import { roomOf } from '../../files/refs'
import { addEntry, cleanName, pastInside, tableThatTakes } from '../../files/table'
import type { DocFile } from '../../files/table'
import { canvasPictureWords, fileWords } from '../../files/words'
import { canvasPictureId, withCanvasPicture } from '../../model/pictureFill'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * The picture of the canvas as a person's hand writes it: a file chosen from their computer, the width of its
 * tiles, and the picture taken off. The two words of the settings are laid and taken off by `withCanvasPicture`
 * (src/model/pictureFill.ts) alone, each time in one step of history, and a write that would leave the settings
 * as they say already makes no step. The way of a chosen file into the drawing (`storedForDrawing`, then
 * `layPicture`) is written here once: a picture on the top of shapes goes it too (./shapePictureHand.ts).
 */

/** The door of a picture that a person gives, asked for when the first one is chosen: with it comes the app's whole talk with its server (src/remote). */
const door = () => import('../../scene/overlay/storedDrop')

const say = (sentence: string): void => useUI.getState().toast(sentence, 'error')

/**
 * THE ONE LAYING OF A PICTURE THAT A PERSON GAVE, for the canvas and for shapes alike. Lays a stored picture's
 * entry in the table of the open drawing and, in the same step, what `beside` writes of its id: one undo step.
 * The same bytes are never a second entry. False where the table takes no file more, or the entry's bytes
 * inside would be more than the drawing keeps inside itself, which is said here by the name of the file that
 * was chosen (`fileName`).
 */
export function layPicture(stored: DocFile, fileName: string, beside: (draft: ArchDocument, id: ID) => void): boolean {
  const { doc, apply } = useDoc.getState()
  const files = tableThatTakes(doc.files, stored, stored.data !== undefined, () => roomOf(doc))
  const laid = addEntry(files, stored, doc.files)
  if (laid === null || (stored.data !== undefined && pastInside(files, stored))) {
    const named = cleanName(fileName)
    say(laid === null ? fileWords.tableFullNamed(named) : fileWords.insideFullKept(named))
    return false
  }
  apply((draft) => {
    draft.files = laid.files
    beside(draft, laid.id)
  })
  return true
}

/**
 * A picture file on its way into the open drawing. The file goes through the door of a picture that a person
 * gives (`storePicture` and no other way: the page's own drawing of it, never the file). Its entry as the store
 * took it; or null after the reason was said: by the door of pictures where the page draws none of the file, by
 * the store, or here, in the sentence `otherDrawing` by the name of the file, where the drawing that asked
 * (`asked`, its id) no longer has the stage: a picture is laid in no drawing that did not ask for it.
 */
export async function storedForDrawing(file: File, asked: ID, otherDrawing: (name: string) => string): Promise<DocFile | null> {
  const { storePicture } = await door()
  const stored = await storePicture(file, false).catch((error: unknown) => {
    say(notAddedSays(saidName(file.name, 'That picture'), error))
    return null
  })
  if (stored === null) return null
  if (useDoc.getState().doc.id !== asked) {
    say(otherDrawing(file.name))
    return null
  }
  return stored.entry
}

/**
 * Makes a picture file the picture of the canvas of the open drawing: its entry and the two words are laid in
 * one undo step (`layPicture`), and the width of a tile that stood stays. False where nothing was laid, after
 * the reason was said (`storedForDrawing`, `layPicture`).
 */
export async function canvasPictureFromFile(file: File): Promise<boolean> {
  const stored = await storedForDrawing(file, useDoc.getState().doc.id, canvasPictureWords.otherDrawing)
  if (stored === null) return false
  return layPicture(stored, file.name, (draft, id) => {
    draft.settings = withCanvasPicture(draft.settings, id)
  })
}

/** Opens the file chooser of the system for one picture, and makes the file that is chosen the picture of the canvas. */
export async function chooseCanvasPicture(): Promise<void> {
  const [file] = await pickFiles('image/*', false)
  if (file !== undefined) await canvasPictureFromFile(file)
}

/** Writes the settings of the open drawing as they are with this picture and this width of a tile, or with no picture. */
function write(id: ID | undefined, tile?: number): void {
  useDoc.getState().apply((draft) => {
    draft.settings = withCanvasPicture(draft.settings, id, tile)
  })
}

/** Sets the width of one tile of the canvas picture, in the units of the drawing. Nothing where the drawing names no picture, or for a width out of its bounds. */
export function setCanvasPictureTile(tile: number): void {
  const id = canvasPictureId(useDoc.getState().doc.settings)
  if (id !== undefined) write(id, tile)
}

/** Takes the canvas picture off the drawing: the canvas shows its colour again. Its file stays in the table of the drawing until room is made there. */
export function removeCanvasPicture(): void {
  write(undefined)
}

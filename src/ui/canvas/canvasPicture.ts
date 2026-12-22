import { notAddedSays, pickFiles } from '../../commands/images'
import { saidName } from '../../drop/words'
import { roomOf } from '../../files/refs'
import { addEntry, cleanName, pastInside, tableThatTakes } from '../../files/table'
import type { DocFile } from '../../files/table'
import { canvasPictureWords, fileWords } from '../../files/words'
import { canvasPictureId, withCanvasPicture } from '../../model/pictureFill'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * The picture of the canvas as a person's hand writes it: a file chosen from their computer, the width of its
 * tiles, and the picture taken off. The two words of the settings are laid and taken off by `withCanvasPicture`
 * (src/model/pictureFill.ts) alone, each time in one step of history, and a write that would leave the settings
 * as they say already makes no step.
 */

/** The door of a picture that a person gives, asked for when the first one is chosen: with it comes the app's whole talk with its server (src/remote). */
const door = () => import('../../scene/overlay/storedDrop')

const say = (sentence: string): void => useUI.getState().toast(sentence, 'error')

/**
 * Lays a stored picture's entry in the table of the open drawing and names it for the canvas: one undo step.
 * The same bytes are never a second entry. False where the table takes no file more, or the entry's bytes
 * inside would be more than the drawing keeps inside itself, which is said here by the name of the file that
 * was chosen (`named`).
 */
function lay(stored: DocFile, named: string): boolean {
  const { doc, apply } = useDoc.getState()
  const files = tableThatTakes(doc.files, stored, stored.data !== undefined, () => roomOf(doc))
  const laid = addEntry(files, stored, doc.files)
  if (laid === null || (stored.data !== undefined && pastInside(files, stored))) {
    say(laid === null ? fileWords.tableFullNamed(named) : fileWords.insideFullKept(named))
    return false
  }
  apply((draft) => {
    draft.files = laid.files
    draft.settings = withCanvasPicture(draft.settings, laid.id)
  })
  return true
}

/**
 * Makes a picture file the picture of the canvas of the open drawing. The file goes through the door of a
 * picture that a person gives (`storePicture`: the page's own drawing of it, never the file), and its entry and
 * the two words are laid in one undo step; the width of a tile that stood stays. False where nothing was laid,
 * after the reason was said: by the door of pictures where the page draws none of the file, by the store, by the
 * table, or here where another drawing took the stage while the picture was on its way (a picture is laid in no
 * drawing that did not ask for it).
 */
export async function canvasPictureFromFile(file: File): Promise<boolean> {
  const asked = useDoc.getState().doc.id
  const { storePicture } = await door()
  const stored = await storePicture(file, false).catch((error: unknown) => {
    say(notAddedSays(saidName(file.name, 'That picture'), error))
    return null
  })
  if (stored === null) return false
  if (useDoc.getState().doc.id !== asked) {
    say(canvasPictureWords.otherDrawing(file.name))
    return false
  }
  return lay(stored.entry, cleanName(file.name))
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

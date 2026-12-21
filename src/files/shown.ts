/**
 * What a picture shape shows of the file it names, and the words that stand on it where that is not its whole
 * picture: a file on its way from the store, one that is not here, one that is no picture. And what the canvas
 * shows of the picture that a drawing names for it: the whole picture, or its colour.
 */

import { isPicture } from './kinds'
import type { DocFile } from './table'
import { fileWords } from './words'

export interface PictureShown {
  /** The picture to draw (a data URL or a `blob:` address); nothing where there is none. */
  src: string | undefined
  /** What the shape says of its file, on its picture or in the place of one. */
  says?: string
}

export interface PictureAsked {
  /** The shape's own picture (`imageSrc`), which goes before any file. */
  own: string | undefined
  /** The entry the shape names, where it names one of the table. */
  file: DocFile | undefined
  /** What the store answered for the entry's bytes: where they are, null where it holds none, undefined while it has not answered. */
  loaded: string | null | undefined
  /** Whether there is a store to ask: this tab has a server. */
  connected: boolean
}

export function pictureShown({ own, file, loaded, connected }: PictureAsked): PictureShown {
  if (own !== undefined || file === undefined) return { src: own }
  if (!isPicture(file.type)) return { src: file.preview, says: fileWords.shownAsFile(file.name, file.type) }
  const whole = file.data ?? loaded ?? undefined
  if (whole !== undefined) return { src: whole }
  // On its way, the small picture stands in without a word: it turns sharp when the bytes are here.
  if (connected && loaded === undefined) return file.preview === undefined ? { src: undefined, says: fileWords.loading } : { src: file.preview }
  return { src: file.preview, says: fileWords.notHere }
}

/** What the canvas shows of the picture that a drawing names for it: the whole picture, or nothing, and whether a person is told that its file is not here. */
export interface CanvasShown {
  src: string | undefined
  notHere: boolean
}

/**
 * The canvas shows the whole picture or its colour: a small picture never stands in for it, on its way neither.
 * Its file is not here where no bytes are inside the entry and there is no store to ask, or the store holds none.
 */
export function canvasShown({ file, loaded, connected }: Omit<PictureAsked, 'own'>): CanvasShown {
  const whole = file?.data ?? loaded ?? undefined
  return { src: whole, notHere: file !== undefined && whole === undefined && !(connected && loaded === undefined) }
}

import { isPictureKind, PICTURE_BYTES, PICTURE_FILE_BYTES, PICTURE_PIXELS } from '../../api/chatPictures.mjs'
import type { PictureKind } from '../../api/chatPictures.mjs'
import { MAX_IMAGE_SIDE, refusedForItsPixels, storedSize } from '../../commands/images'
import type { PixelSize } from '../../commands/images'
import { bytesIn, bytesOfPayload, payloadOf } from '../../files/base64'
import { HEAD_BYTES, typeOfBytes } from '../../files/kinds'
import { pictureSize } from '../../files/pictureSize'
import { pastedWithWords } from '../explain/pictures'
import type { Arrived } from '../explain/pictures'
import { PICTURE_TROUBLE } from '../explain/words'
import type { FileToFind } from '../../remote/agent'
import { NOTHING_TO_PASTE } from './words'

/**
 * A picture pasted into the chat, on its way to the strip above the message box (docs/agent.md, "A picture in a
 * message"): what a paste in the chat's foot brings, and what the app's one door for pictures makes of a file.
 */

/** The longest side a picture leaves the page with: the longest any model's own page says it reads. */
export const PICTURE_SIDE = 2576

/** The app's one door for pictures (`encode` of src/commands/images.ts), as it is asked here: handed in, so that nothing here needs a canvas. */
export type Door = (file: Blob, light: boolean, maxSide: number, onWhite: boolean) => Promise<{ dataUrl: string; natural: PixelSize }>

/** A picture as the door made it for a message: its data address, its kind, its bytes, its px as drawn, and the px it came with where it was made smaller. */
export interface MadePicture {
  data: string
  type: PictureKind
  bytes: number
  width: number
  height: number
  from?: PixelSize
}

/** What came of a file: the picture, or why there is none (the Explain dialog's two reasons, and one of the chat's own: a file the door is not asked for). */
export type Taken = MadePicture | Extract<Arrived, { trouble: unknown }> | { trouble: 'too heavy' }

/** As much of a file's beginning as holds the size a picture says of itself: a JPEG's stands after what the camera wrote, a GIF's first frame after its colours. */
const SIZE_HEAD_BYTES = 1024 * 1024

/**
 * True for a file the door is not asked for: one over the bound of bytes, or one whose own first bytes say more
 * pixels than a message's picture may have, which is what the server tells a picture by.
 */
async function tooHeavy(file: Blob): Promise<boolean> {
  if (file.size > PICTURE_FILE_BYTES) return true
  const size = pictureSize(new Uint8Array(await file.slice(0, SIZE_HEAD_BYTES).arrayBuffer()))
  return size !== null && size.width * size.height > PICTURE_PIXELS
}

/**
 * A picture that waits above the message box, under a name of the page's own. One that came from a file (let go
 * on the tab, or chosen) knows what the search asks of that file; a pasted one knows no file. It stays in the page.
 */
export interface WaitingPicture extends MadePicture {
  key: string
  file?: FileToFind
}

/** As much of a data address's base64 as holds the bytes that tell a file's kind. */
const HEAD_AS_BASE64 = Math.ceil(HEAD_BYTES / 3) * 4

/** What the door wrote at one side, as the strip says it; 'too large' where it is over the bound, null where it is no picture. */
function madeAt(dataUrl: string, natural: PixelSize, side: number): MadePicture | 'too large' | null {
  const payload = payloadOf(dataUrl)
  if (payload === null) return null
  const bytes = bytesIn(payload)
  if (bytes > PICTURE_BYTES) return 'too large'
  // Told by its first bytes, as the server tells it.
  const type = typeOfBytes(bytesOfPayload(payload.slice(0, HEAD_AS_BASE64)))
  if (!isPictureKind(type)) return null
  const drawn = storedSize(natural, side)
  return { data: dataUrl, type, bytes, ...drawn, ...(drawn.width < natural.width || drawn.height < natural.height ? { from: natural } : {}) }
}

/**
 * Brings a file in through the door for a message: drawn anew on white (so that no pixel is see-through and it
 * leaves as a JPEG, camera data gone), at 2,576 px on its longest side, and at 1,600 px where that is over the
 * bound of bytes. Over the bound there too it is too large; where the door throws it could not be read. A file
 * that is too heavy is not handed to the door at all: the tab would stand still while it is read; one whose head
 * says no size, and that the door itself then refuses for its pixels, is too heavy as well. Never throws.
 */
export async function takePicture(file: Blob, door: Door): Promise<Taken> {
  try {
    if (await tooHeavy(file)) return { trouble: 'too heavy' }
    for (const side of [PICTURE_SIDE, MAX_IMAGE_SIDE]) {
      const { dataUrl, natural } = await door(file, false, side, true)
      const made = madeAt(dataUrl, natural, side)
      if (made === null) return { trouble: 'unreadable' }
      if (made !== 'too large') return made
    }
    return { trouble: 'too large' }
  } catch (error) {
    return { trouble: refusedForItsPixels(error) ? 'too heavy' : 'unreadable' }
  }
}

/** What the composer hands over of a paste it heard. */
export interface Pasted {
  clipboardData: DataTransfer | null
  target: EventTarget | null
  preventDefault: () => void
}

/**
 * A paste heard in the chat's panel: with the keyboard in the message box (`box`) or on a button of the panel.
 *
 * Pictures among it go to the chat, always. The paste is prevented unless words of the person's own came with
 * them AND the keyboard is in the box: there the browser types the words as it always did, and where nothing can
 * be typed (the keyboard on a button) the drawing never takes the same paste as well. Files that are no pictures,
 * with no words of the person's own, are prevented (their names are not typed) and said. A paste that carries
 * nothing a page can read is said too. Words of the person's own that were heard on a button of the panel, alone
 * or beside a picture, are the message's: `intoBox` lays them in the message box (the panel's root hands it only
 * there), and the drawing takes nothing. Anything else, words alone in the box above all, is not touched.
 */
export function takePaste(
  event: Pasted,
  box: Element | null,
  chat: { addPictures: (files: File[]) => Promise<void>; refusePaste: (why: string) => void },
  intoBox: ((words: string) => void) | null = null,
): void {
  const data = event.clipboardData
  if (data === null) return
  const { pictures, others, ownWords } = pastedWithWords(data)
  const words = data.getData('text/plain')
  if (pictures.length > 0) {
    if (!(ownWords && event.target === box)) event.preventDefault()
    void chat.addPictures(pictures)
    if (ownWords && intoBox !== null) intoBox(words)
  } else if (others.length > 0 && !ownWords) {
    event.preventDefault()
    chat.refusePaste(PICTURE_TROUBLE.unreadable)
  } else if (others.length === 0 && words.trim() === '') {
    chat.refusePaste(NOTHING_TO_PASTE)
  } else if (others.length === 0 && intoBox !== null) {
    event.preventDefault()
    intoBox(words)
  }
}

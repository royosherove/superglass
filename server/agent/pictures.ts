import { constants } from 'node:fs'
import { open, rm, writeFile } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { CHAT_PICTURES_BYTES, isPictureKind, PICTURE_BYTES, PICTURE_ENDINGS, PICTURE_KINDS_SAID, PICTURE_PIXELS, PICTURES_A_MESSAGE } from '../../src/api/chatPictures.mjs'
import type { PictureCard, PictureKind } from '../../src/api/chatPictures.mjs'
import { bytesIn, bytesOfPayload, payloadOf } from '../../src/files/base64'
import { typeOfBytes } from '../../src/files/kinds'
import { pictureSize } from '../../src/files/pictureSize'

/**
 * The pictures of a message of the chat, on the server (docs/agent.md, "A picture in a message"): what a turn's
 * request may carry of them and how each is checked, their working copies in the chat's folder, which copies go
 * when a chat holds too many, and what the address that gives a message's pictures back was asked.
 *
 * A picture comes as a data address in the message's own request and is believed by nothing its sender said:
 * its size is read before a byte of it is made, and its kind is told by its first bytes. The server draws
 * nothing anew: a script's picture is kept as it was sent. Of a picture a chat's record holds a card, its kind
 * and its size (`PictureCard`), and never a path or a name.
 */

/** A picture as a turn's request brought it: its card and its bytes. */
export interface TakenPicture extends PictureCard {
  data: Uint8Array
}

/** Why the pictures of a turn's request are refused: nothing is started, and the sentence says what to send. */
export interface PicturesRefusal {
  status: 400 | 413 | 415
  code: 'bad-pictures' | 'too-many-pictures' | 'picture-too-large' | 'not-a-picture' | 'pictures-in-tutorial'
  error: string
}

const refusal = (status: PicturesRefusal['status'], code: PicturesRefusal['code'], error: string): PicturesRefusal => ({ status, code, error })

const NOT_A_LIST = '"pictures" must be a list of pictures, each a data address of its bytes: "data:image/png;base64,…".'
const NOT_FOR_A_TUTORIAL = 'A chat about a tutorial takes no pictures: its agent answers in words.'

/**
 * The pictures a turn's request carries, checked whole before anything is started; left out, null or an empty
 * list is no picture. `said` says a number of bytes the way the agent service says every one.
 */
export function readPictures(value: unknown, ask: { tutorial: boolean; said: (bytes: number) => string }): { pictures: TakenPicture[] } | PicturesRefusal {
  if (value === undefined || value === null) return { pictures: [] }
  if (!Array.isArray(value)) return refusal(400, 'bad-pictures', NOT_A_LIST)
  if (value.length === 0) return { pictures: [] }
  if (ask.tutorial) return refusal(400, 'pictures-in-tutorial', NOT_FOR_A_TUTORIAL)
  if (value.length > PICTURES_A_MESSAGE) return refusal(400, 'too-many-pictures', `A message takes ${PICTURES_A_MESSAGE} pictures at most, and this one has ${value.length}. Send the others with a second message.`)
  const pictures: TakenPicture[] = []
  for (const [at, sent] of value.entries()) {
    const payload = payloadOf(sent)
    if (payload === null) return refusal(400, 'bad-pictures', NOT_A_LIST)
    // Read from the text's length: a picture that is too large is refused before a byte of it is made, and its
    // bytes are said to the unit, so that one byte over the bound does not read "is 2 MB … at most 2 MB".
    const bytes = bytesIn(payload)
    if (bytes > PICTURE_BYTES) {
      return refusal(413, 'picture-too-large', `Picture ${at + 1} is ${bytes} bytes. A picture in a message is at most ${PICTURE_BYTES} bytes (${ask.said(PICTURE_BYTES)}): make it smaller, or crop it to the part the agent should see.`)
    }
    const data = bytesOfPayload(payload)
    const type = typeOfBytes(data)
    if (!isPictureKind(type)) return refusal(415, 'not-a-picture', `Picture ${at + 1} is no ${PICTURE_KINDS_SAID} by its first bytes, so nothing was sent to the agent.`)
    // By what the picture's own head says, of each of the four kinds: the page draws every picture of a chat it shows.
    // One that says no size there is no picture a program could be held to a bound for.
    const size = pictureSize(data)
    if (size === null) return refusal(415, 'not-a-picture', `Picture ${at + 1} says no size of itself by its first bytes, so nothing was sent to the agent.`)
    if (size.width * size.height > PICTURE_PIXELS) {
      return refusal(413, 'picture-too-large', `Picture ${at + 1} is ${size.width} x ${size.height} px. A picture in a message has at most ${PICTURE_PIXELS / 1_000_000} million px: make it smaller, or crop it to the part the agent should see.`)
    }
    pictures.push({ type, bytes, data })
  }
  return { pictures }
}

/** The name of a picture's working copy: the turn's number, the picture's place in its message and the kind's own ending. Nothing a request chose. */
export function pictureFile(turn: number, n: number, type: PictureKind): string {
  return `picture-${turn}-${n}.${PICTURE_ENDINGS[type]}`
}

/**
 * Writes a turn's pictures into its chat's working folder and answers where each lies. A copy is a new file that
 * this user alone can read: what stood at its name is taken away first, a link for itself, so that nothing is
 * written through a link or into a file somebody else laid there. Where one of them cannot be written none stays.
 */
export async function writeCopies(workdir: string, turn: number, pictures: readonly TakenPicture[]): Promise<string[]> {
  const files = pictures.map((picture, at) => path.join(workdir, pictureFile(turn, at + 1, picture.type)))
  const written = await Promise.allSettled(
    files.map(async (file, at) => {
      await rm(file, { force: true })
      await writeFile(file, pictures[at].data, { mode: 0o600, flag: 'wx' })
    }),
  )
  const failed = written.find((one): one is PromiseRejectedResult => one.status === 'rejected')
  if (failed === undefined) return files
  // Every one of them: a write that failed may have made its file first, as on a disk that is full.
  await removeCopies(files)
  throw failed.reason
}

/**
 * The bytes of a working copy, or null where what lies at its name is not the copy its card says. Read as the
 * keeper reads a chat's file (kept.ts, `beginningOf`): never through a link (what lies outside the folder is not
 * handed on), never waiting for what is no file (a pipe laid there would hold the server), and only a plain file
 * of exactly the card's bytes that still begins as a picture of the card's kind.
 */
export async function readCopy(file: string, card: PictureCard): Promise<Uint8Array | null> {
  let handle: FileHandle | null = null
  try {
    handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size !== card.bytes) return null
    const data = new Uint8Array(card.bytes)
    const { bytesRead } = await handle.read(data, 0, card.bytes, 0)
    return bytesRead === card.bytes && typeOfBytes(data) === card.type ? data : null
  } catch {
    return null
  } finally {
    await handle?.close().catch(() => undefined)
  }
}

/** Removes working copies; one that went already is left at that. */
export async function removeCopies(files: readonly string[]): Promise<void> {
  await Promise.all(files.map((file) => rm(file, { force: true }).catch(() => undefined)))
}

/** How many bytes the cards of one message's pictures say together. */
export function bytesOf(pictures: readonly PictureCard[]): number {
  return pictures.reduce((sum, picture) => sum + picture.bytes, 0)
}

/** How many characters pictures take as the base64 a tool's answer hands them over in. */
export function weightAsBase64(pictures: readonly PictureCard[]): number {
  return pictures.reduce((sum, picture) => sum + Math.ceil(picture.bytes / 3) * 4, 0)
}

/**
 * Which turns' working copies go so that a chat's copies are within their bound: the oldest turns' first, and
 * never those of the last turn named, which is the one just written. `held`: the turns that have copies, oldest
 * first, each with the bytes of its copies. A chat within the bound loses none.
 */
export function copiesToGo(held: ReadonlyArray<{ turn: number; bytes: number }>, most = CHAT_PICTURES_BYTES): number[] {
  let all = held.reduce((sum, one) => sum + one.bytes, 0)
  const going: number[] = []
  for (const one of held.slice(0, -1)) {
    if (all <= most) break
    going.push(one.turn)
    all -= one.bytes
  }
  return going
}

/** A whole number from 1 as an address writes it, as far as a kept chat counts its turns (kept.ts); or null. */
function placeRead(written: string | null): number | null {
  return written !== null && /^[1-9]\d{0,9}$/.test(written) ? Number(written) : null
}

/**
 * What the address that gives a message's pictures back was asked: the turn, and the place of one picture where
 * one alone is wanted; or the sentence of what cannot be read.
 */
export function askedPictures(query: URLSearchParams): { turn: number; picture?: number } | { error: string } {
  const turn = placeRead(query.get('turn'))
  if (turn === null) return { error: '"turn" must be the number of a turn of this chat: …/pictures?turn=3.' }
  if (!query.has('picture')) return { turn }
  const picture = placeRead(query.get('picture'))
  if (picture === null) return { error: '"picture" must be the place of a picture in that message, from 1: …/pictures?turn=3&picture=1.' }
  return { turn, picture }
}

/** The places, from 1, of the pictures such an ask means in a turn that has `count` of them; or the sentence of what the turn does not have. */
export function placesAsked(asked: { turn: number; picture?: number }, count: number): number[] | { error: string } {
  if (count === 0) return { error: `This chat has no pictures with its turn ${asked.turn}.` }
  if (asked.picture === undefined) return Array.from({ length: count }, (_, at) => at + 1)
  if (asked.picture > count) return { error: `Turn ${asked.turn} of this chat has ${count} ${count === 1 ? 'picture' : 'pictures'}, and no picture ${asked.picture}.` }
  return [asked.picture]
}

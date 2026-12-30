import { ServerError } from '../cli/client'
import type { AppliedOps, ArchClient } from '../cli/client'
import { pictureHeld } from '../cli/commands/files'
import { isPictureKind, PICTURE_ENDINGS, PICTURES_A_MESSAGE } from '../src/api/chatPictures.mjs'
import type { ServedPictures } from '../src/api/chatPictures.mjs'
import { isRecord } from '../src/api/fields'
import type { FileCard } from '../src/files/card'
import { HEAD_BYTES, typeOfBytes } from '../src/files/kinds'
import { pictureFootprint } from '../src/files/pictureSize'
import type { PictureSize } from '../src/files/pictureSize'
import { sha256 } from '../src/files/sha256'
import { fileWords, overWords, sizeWords } from '../src/files/words'
import { EXPLAIN_LIMITS } from '../src/model/explanationRead'
import { count, LIMITS } from '../src/model/validate'
import { NAME } from '../src/name.mjs'

/**
 * A PICTURE OF THE CHAT IN A DRAWING. The operations take a picture as an id of the drawing's files or as the
 * card that an upload answered. The agent of a chat has neither for a picture that a person pasted: it has the
 * picture's place in the chat, the number of the message and the place in it, which get_message_pictures says
 * beside the picture. The tools of a chat take that place where an operation takes a picture: the picture is
 * asked of the server again, the operations are tried with its card, and the store keeps it when they are taken.
 * A sticky note keeps its pictures itself: its card carries the bytes, and the store gets none for it.
 *
 * The chat is the one that the process was started for, never a word of the call.
 */

/** The place of a picture in the chat: the number of its message, and its place in that message, both from 1. */
interface PictureAt {
  turn: number
  picture: number
}

/** A picture as the operations take it, with the bytes that the store is sent. */
interface PastedPicture extends PictureAt {
  card: Omit<FileCard, 'known'>
  bytes: Uint8Array
  /** The bytes as text, as a sticky note keeps them. */
  data: string
  /** Its size in pixels, where its head says one. */
  pixels: PictureSize | null
}

/** How many different pictures of the chat one call takes. */
const PICTURES_A_CALL = 3

const dataUrl = (type: string, base64: string): string => `data:${type};base64,${base64}`

/** The most bytes of a picture of this kind whose text a sticky note takes: four letters for every three bytes, behind the head. */
const noteBytes = (type: string): number => Math.floor((EXPLAIN_LIMITS.picture - dataUrl(type, '').length) / 4) * 3

export const PASTED = Object.freeze({
  /** The sentence of the description of get_message_pictures. */
  tool: 'Where the message asks for a picture in a diagram, the line beside it says how the operations take that picture.',
  /** What the line beside a picture says of the way into a diagram. */
  beside: ({ turn, picture }: PictureAt): string =>
    `Where the message asks for it in a diagram, operations take { "turn": ${turn}, "picture": ${picture} } for it: as "picture" in the style of a shape or zone, "backgroundPicture" of setSettings, "file" of a new shape of kind "image", or in "addPictures" of a sticky note.`,
  tooMany: `One call takes ${PICTURES_A_CALL} different pictures of the chat at the most: send the others in a second call.`,
  /** A picture that is larger than a sticky note takes, in words for the person. */
  tooLargeForNote: ({ turn, picture }: PictureAt, bytes: number, most: number): string =>
    `Picture ${picture} of message ${turn} is ${overWords(bytes, most)}, and a sticky note takes a picture of ${sizeWords(most)} at the most: ask the person to paste a smaller one.`,
  /** Notes that would take more than a drawing holds: each carries its bytes, so one picture in many notes is written out as often. */
  pastRoom: `The pictures that this call puts into sticky notes take more than the ${count(LIMITS.explanationPictures)} characters that the pictures of a drawing may take: put them into fewer notes.`,
  /** A call of add_shapes that has a picture of the chat beside a 3D model. */
  besideModel: 'One call adds a 3D model or a picture of the chat, not both: send the two in two calls.',
  /** Operations of create_diagram that name a picture of the chat: a new diagram has nothing to try them on. */
  inNewDiagram: 'create_diagram takes no picture of the chat: make the diagram first, then send the operation with apply_ops.',
})

const isPlace = (value: unknown, most: number): value is number => Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= most

/** Whether a value is the place of a picture: exactly the two keys, each a whole number. */
function isPictureAt(value: unknown): value is Record<string, unknown> & PictureAt {
  return isRecord(value) && Object.keys(value).length === 2 && Object.hasOwn(value, 'turn') && Object.hasOwn(value, 'picture') && isPlace(value.turn, Number.MAX_SAFE_INTEGER) && isPlace(value.picture, PICTURES_A_MESSAGE)
}

/** The keys that lead to a picture, and the place in the list where it stands in one. */
type Way = ReadonlyArray<string | number>

/** The field of a sticky note's pictures: the one list of them. */
const NOTE_LIST = 'addPictures'

const isInNote = (way: Way): boolean => way[0] === NOTE_LIST

/** The ways to the pictures of a sticky note. A list that is longer than a note has places has none: the operation refuses it by its length. */
function waysIntoNote(op: Record<string, unknown>): Way[] {
  const list = standsAt(op, [NOTE_LIST])
  return Array.isArray(list) && list.length <= EXPLAIN_LIMITS.pictures ? list.map((_, at) => [NOTE_LIST, at]) : []
}

/** The ways to each picture that an operation takes. */
function waysToPictures(op: Record<string, unknown>): readonly Way[] {
  switch (op.op) {
    case 'addShape':
      return [['style', 'picture'], ...(op.kind === 'image' ? [['file']] : []), ...waysIntoNote(op)]
    case 'updateShape':
      return [['style', 'picture'], ...waysIntoNote(op)]
    case 'updateWhere':
      return [['set', 'style', 'picture']]
    case 'setSettings':
      return [['backgroundPicture']]
    default:
      return []
  }
}

/** What stands under a key of a record, by own keys alone, or at a place of a list. */
function under(from: unknown, key: string | number): unknown {
  if (typeof key === 'number') return Array.isArray(from) ? from[key] : undefined
  return isRecord(from) && Object.hasOwn(from, key) ? from[key] : undefined
}

/** What stands at the end of a way. */
const standsAt = (from: unknown, way: Way): unknown => way.reduce(under, from)

/** What was sent with `value` at the end of a way that leads through it: each record and list on the way is a copy with everything of its own, and nothing is written into what was sent. */
function putAt(from: unknown, [key, ...rest]: Way, value: unknown): unknown {
  const put = rest.length === 0 ? value : putAt(under(from, key), rest, value)
  return typeof key === 'number' ? (from as readonly unknown[]).with(key, put) : { ...(from as Record<string, unknown>), [key]: put }
}

const samePlace = (one: PictureAt, other: PictureAt): boolean => one.turn === other.turn && one.picture === other.picture

/** A picture of the chat where an operation names it. */
interface Named {
  at: PictureAt
  inNote: boolean
}

/** Every place of operations that names a picture of the chat, in their order. */
const placesNamed = (ops: readonly unknown[]): Named[] =>
  ops.filter(isRecord).flatMap((op) =>
    waysToPictures(op).flatMap((way) => {
      const at = standsAt(op, way)
      return isPictureAt(at) ? [{ at, inNote: isInNote(way) }] : []
    }),
  )

/** The different pictures among them: one more than a call takes at the most, since each place is compared with every one before it. */
function different(named: readonly Named[]): PictureAt[] {
  const pictures: PictureAt[] = []
  for (const { at } of named) {
    if (pictures.length > PICTURES_A_CALL) break
    if (!pictures.some((one) => samePlace(one, at))) pictures.push(at)
  }
  return pictures
}

/** Refuses, in the one sentence given, operations of a chat's agent that name a picture of the chat, for a call that takes none. */
export function refusePictures(chat: string | undefined, ops: readonly unknown[], sentence: string): void {
  if (chat !== undefined && placesNamed(ops).length > 0) throw new Error(sentence)
}

/**
 * An operation with the card of each picture of the chat that it names. One that names none is handed on as it
 * was sent. A new picture shape that was sent no size stands in the proportions of its picture, as a file that is
 * added at the command line does; of a size that was sent nothing is changed, where it says one side alone too.
 * A sticky note is sent the bytes in its card.
 */
function withCards(op: unknown, pictures: readonly PastedPicture[]): unknown {
  if (!isRecord(op)) return op
  return waysToPictures(op).reduce<unknown>((laid, way) => {
    const at = standsAt(op, way)
    const picture = isPictureAt(at) ? pictures.find((one) => samePlace(one, at)) : undefined
    if (picture === undefined) return laid
    const size = way[0] === 'file' && !Object.hasOwn(op, 'size') && picture.pixels !== null ? { size: pictureFootprint(picture.pixels) } : {}
    const { card, data } = picture
    return { ...(putAt(laid, way, isInNote(way) ? { name: card.name, data } : card) as Record<string, unknown>), ...size }
  }, op)
}

/**
 * The pictures of a message of a chat, or one of them, as the server hands them to the chat's agent.
 *
 * @throws Error what the server refuses, in the server's own sentence
 */
export async function askedPictures(client: ArchClient, chat: string, turn: number, picture?: number): Promise<ServedPictures> {
  const asked = await client.request('GET', `/api/agent/chats/${encodeURIComponent(chat)}/pictures?turn=${turn}${picture === undefined ? '' : `&picture=${picture}`}`)
  if (asked.status !== 200) throw new Error(isRecord(asked.body) && typeof asked.body.error === 'string' ? asked.body.error : `The ${NAME.display} server answered ${asked.status} where a message's pictures were asked for.`)
  return asked.body as ServedPictures
}

/** Why a picture is not shown and not laid: the server has it no more, or the person sent it to another agent than the one that asks. */
export function whyNotShown(n: number, { count, wentTo }: Pick<ServedPictures, 'count' | 'wentTo'>): string {
  const why = wentTo === undefined ? 'is no longer kept' : `went to ${wentTo} and is shown by this tool to no other agent`
  return `Picture ${n} of ${count} ${why}: ask the person to paste it again.`
}

/** One picture of the chat with its card, held to the bounds of a picture that comes as a file. Its kind is what its first bytes say. */
async function pastedPicture(client: ArchClient, chat: string, { turn, picture }: PictureAt): Promise<PastedPicture> {
  const served = await askedPictures(client, chat, turn, picture)
  const [one] = served.pictures
  const bytes = one === undefined || 'gone' in one ? Buffer.alloc(0) : Buffer.from(one.data, 'base64')
  const type = typeOfBytes(bytes.subarray(0, HEAD_BYTES))
  if (!isPictureKind(type)) throw new Error(whyNotShown(picture, served))
  const name = `message-${turn}-picture-${picture}.${PICTURE_ENDINGS[type]}`
  const pixels = pictureHeld(bytes, name)
  return { turn, picture, card: { hash: sha256(bytes), bytes: bytes.length, type, name }, bytes, data: dataUrl(type, bytes.toString('base64')), pixels }
}

/**
 * Refuses a picture that is too large for the sticky note it is named in, and notes that together take more than a
 * drawing holds. Asked before the operations are written out: each place in a note is the whole picture once more.
 */
function heldForNotes(named: readonly Named[], pictures: readonly PastedPicture[]): void {
  const inNotes = named.filter(({ inNote }) => inNote).flatMap(({ at }) => pictures.filter((one) => samePlace(one, at)))
  for (const { card, data, ...at } of inNotes) if (data.length > EXPLAIN_LIMITS.picture) throw new Error(PASTED.tooLargeForNote(at, card.bytes, noteBytes(card.type)))
  if (inNotes.reduce((sum, { data }) => sum + data.length, 0) > LIMITS.explanationPictures) throw new Error(PASTED.pastRoom)
}

/** The status with which the store answers bytes that it has no room for. */
const STORE_FULL = 507

/**
 * Keeps bytes in the store of the workspace and answers their card: the small form of a model, never the file of
 * the model as it came, or a picture of the chat, which is kept as it is.
 *
 * @throws Error the sentence of a full store, with the bound that the server says
 */
export async function keptInStore(client: ArchClient, bytes: Uint8Array, name: string): Promise<FileCard> {
  try {
    return await client.sendBytes<FileCard>(`/api/files?name=${encodeURIComponent(name)}`, bytes)
  } catch (failure) {
    if (!(failure instanceof ServerError) || failure.status !== STORE_FULL) throw failure
    const { limit } = (await client.request('GET', '/api/files')).body as { limit: number }
    throw new Error(fileWords.storeFull(limit, 'page'))
  }
}

/**
 * Keeps the pictures that a call lays anywhere but in a sticky note. The room for several is asked before the first is sent, so a store that would
 * take one and refuse the next is sent none.
 */
async function picturesKept(client: ArchClient, pictures: readonly PastedPicture[]): Promise<void> {
  if (pictures.length > 1) {
    const { files, bytes, limit } = (await client.request('GET', '/api/files')).body as { files: ReadonlyArray<{ hash: string }>; bytes: number; limit: number }
    const sizes = new Map(pictures.map(({ card }) => [card.hash, card.bytes]))
    for (const { hash } of files) sizes.delete(hash)
    if ([...sizes.values()].reduce((sum, size) => sum + size, bytes) > limit) throw new Error(fileWords.storeFull(limit, 'page'))
  }
  for (const { bytes, card } of pictures) await keptInStore(client, bytes, card.name)
}

/**
 * Applies operations for the agent of a chat, with the pictures of that chat that they name. Operations that name
 * none, and every call of a process that was told no chat, are sent as they came, once. Else the pictures are
 * asked of the server, each once, and the operations are tried with their cards; only when the trial is taken
 * are the pictures kept, but for one that sticky notes alone take, and the operations applied. A call that is refused at its trial, and a dry run, keep nothing.
 *
 * @throws Error `PASTED.tooMany`, `PASTED.tooLargeForNote`, `PASTED.pastRoom`, as `askedPictures`, `whyNotShown`, `pictureHeld` and `keptInStore`, and what the operations refuse
 */
export async function appliedWithPictures(client: ArchClient, chat: string | undefined, id: string, ops: readonly unknown[], ifRevision?: number, dryRun = false, strict = false, notedCopies = false): Promise<AppliedOps> {
  const named = chat === undefined ? [] : placesNamed(ops)
  if (chat === undefined || named.length === 0) return client.applyOps(id, ops, ifRevision, dryRun, strict, notedCopies)
  const asked = different(named)
  if (asked.length > PICTURES_A_CALL) throw new Error(PASTED.tooMany)
  // Asked before a picture is: a diagram that is not there is refused as ever, and its name is tried as an id with no picture asked twice.
  await client.get(id)
  const pictures: PastedPicture[] = []
  for (const at of asked) pictures.push(await pastedPicture(client, chat, at))
  heldForNotes(named, pictures)
  const laid = ops.map((op) => withCards(op, pictures))
  const tried = await client.applyOps(id, laid, ifRevision, true, strict, notedCopies)
  if (dryRun) return tried
  await picturesKept(client, pictures.filter((one) => named.some(({ at, inNote }) => !inNote && samePlace(one, at))))
  return client.applyOps(id, laid, ifRevision, false, strict, notedCopies)
}

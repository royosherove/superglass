import { brokenAddress, notRead } from '../art/imageText'
import { isPicture } from '../files/kinds'
import { everyDiagram } from '../files/refs'
import { entryOf, idOfHash, readFiles } from '../files/table'
import type { DocFile } from '../files/table'
import { canvasPictureSent } from '../files/words'
import { charactersOf, pictureRoomLeft } from '../model/drawingPictureRoom'
import { pictureMark } from '../model/explanationMarks'
import { EXPLAIN_LIMITS, pictureOf } from '../model/explanationRead'
import { isStickyNote, readsAsMarkdown } from '../model/noteDoc'
import { picturesNotNamed } from '../model/noteDocBlocks'
import { PICTURE_SHOWS } from '../model/noteDocPictures'
import type { ArchDocument, NodeItem } from '../model/types'
import { count, LIMITS } from '../model/validate'
import { CARD_HELD_ENTRY_WORK } from './batchKindsTell'
import { isRecord, show, showSome } from './fields'
import type { Fail, Fields } from './fields'
import type { BatchCount } from './files'

/**
 * PICTURES FOR A STICKY NOTE BY AN OPERATION: "addPictures" of addShape and updateShape. Each is sent as the
 * picture of the canvas is, as an id of the drawing's files or as a card, and lands behind those that the note has:
 * no operation takes a picture off a note or puts one in the place of another. A note keeps its pictures itself, so
 * the bytes of each have to be in the card or in the drawing. A picture that no line of the label names gets a line
 * of its own at the end, as the note's editor writes one.
 */

const FIELD = 'addPictures'

/** So many characters of a card that brings its picture are one unit of the work of a batch: by measure of the reader of a card, which reckons the hash of the bytes. */
export const CARD_LETTERS_A_UNIT = 20
/** And so many of a picture that is asked whether a note may keep it. */
export const PICTURE_LETTERS_A_UNIT = 200
/** What each shape of every diagram and each block of an explanation tells where the room of the drawing is counted, by measure. */
export const ROOM_THING_WORK = 5

/** What an operation hands this file. */
type Hands = { doc: ArchDocument; fail: Fail } & BatchCount

const PLACES = EXPLAIN_LIMITS.pictures

const lineOf = (n: number): string => pictureMark(PICTURE_SHOWS, n)

/** "picture 2", "pictures 2 and 3", "pictures 1, 2 and 3". */
const numbered = (numbers: readonly number[]): string =>
  numbers.length === 1 ? `picture ${numbers[0]}` : `pictures ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`

/** What was sent under the field, a list of something; undefined where the operation says nothing. */
export function readAddPictures(c: Pick<Hands, 'fail'>, f: Fields): readonly unknown[] | undefined {
  const sent = f.peek(FIELD)
  if (sent === undefined) return undefined
  if (Array.isArray(sent) && sent.length > 0) return sent
  return c.fail(`"${FIELD}" must be a list of 1 to ${PLACES} pictures, each the id of a file of this drawing or a card with the picture as "data".`)
}

/** Tells the batch so much work, and refuses the operation in hand where that is past the bound. */
function tell(c: Hands, units: number): void {
  c.walking.work += Math.ceil(units)
  c.askTheCount()
}

/** An id that the drawing's files have not. A card that an upload answered brings no bytes, so a note asks for one with "data". */
const noSuchFile = (field: string, id: string, ids: readonly string[]): string =>
  `"${field}" names ${show(id)}, which is not among this document's files${ids.length > 0 ? ` (${showSome(ids)})` : ' (it has none)'}. Send the id of a picture among them, or a card with the picture as "data".`

/** The file that was sent, by the readers of the drawing's files: the entry of an id, or a card on its own. */
function fileSent(c: Hands, sent: unknown, field: string): DocFile {
  if (typeof sent === 'string') return entryOf(c.doc, sent) ?? c.fail(noSuchFile(field, sent, Object.keys(c.doc.files ?? {})))
  if (isRecord(sent) && typeof sent.data === 'string') tell(c, sent.data.length / CARD_LETTERS_A_UNIT)
  const card = isRecord(sent) ? readFiles({ card: sent }, () => undefined)?.card : undefined
  return card ?? c.fail(`"${field}" must be the id of a file of this drawing or a card with the picture as "data", not ${isRecord(sent) ? 'an object that is no such card' : show(sent)}.`)
}

/** The picture of a sent file as a note keeps it: its bytes as text, one of the four kinds told by the first bytes. */
function pictureSent(c: Hands, sent: unknown, field: string): string {
  const file = fileSent(c, sent, field)
  const noPicture = typeof sent === 'string' ? canvasPictureSent.noPictureId(field, sent, file.name) : canvasPictureSent.noPictureCard(field, file.name)
  if (!isPicture(file.type)) c.fail(noPicture)
  if (file.data === undefined) tell(c, CARD_HELD_ENTRY_WORK * Object.keys(c.doc.files ?? {}).length)
  const data = file.data ?? entryOf(c.doc, idOfHash(c.doc.files, file.hash))?.data
  if (data === undefined) {
    return c.fail(`"${field}" names ${show(file.name)}, whose bytes are not in the drawing: a sticky note keeps its pictures itself, so send the card with "data", the picture as a base64 data URL.`)
  }
  if (data.length > EXPLAIN_LIMITS.picture) c.fail(`"${field}" is ${show(file.name)}, a picture of ${count(data.length)} characters as text: a sticky note takes one of ${count(EXPLAIN_LIMITS.picture)} at the most. Send a smaller copy.`)
  tell(c, data.length / PICTURE_LETTERS_A_UNIT)
  const broken = brokenAddress(data)
  if (broken) c.fail(notRead(`"${field}"`, broken))
  return pictureOf(data) ?? c.fail(noPicture)
}

/** Refuses more pictures than the note has places for: a picture that is gone keeps its place. */
function placesFor(c: Hands, node: NodeItem, sent: number): void {
  const left = Math.max(0, PLACES - (node.pictures ?? []).length)
  if (sent <= left) return
  const has = `a sticky note has ${PLACES} places for pictures, and this one has`
  c.fail(left === 0 ? `${has} none left: a person takes a picture out in the app.` : `${has} ${left} left: send ${left === 1 ? '1 picture' : `${left} pictures`} at the most.`)
}

/** Refuses pictures that the drawing has no room for, beside those of its other notes and its explanations. */
function roomFor(c: Hands, pictures: readonly string[]): void {
  const blocks = Object.values(c.doc.explanations ?? {}).reduce((sum, explanation) => sum + explanation.blocks.length, 0)
  tell(c, ROOM_THING_WORK * everyDiagram(c.doc).reduce((things, diagram) => things + Object.keys(diagram.nodes).length, blocks))
  const [takes, left] = [charactersOf(pictures), Math.max(0, pictureRoomLeft(c.doc))]
  if (takes > left) c.fail(`the pictures of a drawing take ${count(LIMITS.explanationPictures)} characters at the most, so there is room for ${count(left)} more, and these take ${count(takes)}: send smaller pictures or fewer.`)
}

/**
 * Gives each of the note's pictures behind the first `had` that its label does not name a line at the end, and answers
 * their numbers. The label is read whole each time: each of its letters is one unit of work, by measure.
 */
function nameTheNew(c: Hands, node: NodeItem, had: number): number[] {
  const newNotNamed = (): number[] => {
    tell(c, node.label.length)
    return picturesNotNamed(node.label, node.pictures ?? []).filter((n) => n > had)
  }
  const without = newNotNamed()
  if (without.length === 0) return without
  const lines = without.map(lineOf).join('\n')
  const label = node.label.trim() === '' ? lines : `${node.label}${node.label.endsWith('\n') ? '' : '\n'}${lines}`
  if (label.length > LIMITS.label) c.fail(`the label is too long with a line for ${numbered(without)} (${count(label.length)} characters; the limit is ${count(LIMITS.label)}). Send a shorter "label".`)
  node.label = label
  const [hidden] = newNotNamed()
  if (hidden !== undefined) c.fail(`the label ends where a line for picture ${hidden} is read as words, as inside a block of code: send a "label" with a line of its own that reads ${lineOf(hidden)}.`)
  return without
}

/**
 * Lays the sent pictures on a shape as the operation leaves it, and answers what became of them: the number of
 * each, whether the note reads as Markdown from now on, and which have a new line. `isNot`: why the shape takes
 * none, where it is no sticky note. `plain`: the operation asks for a plain note, which keeps no pictures.
 */
export function layAddedPictures(c: Hands, node: NodeItem, sent: readonly unknown[] | undefined, isNot: string, plain: boolean): string | undefined {
  if (sent === undefined) return undefined
  if (!isStickyNote(node)) c.fail(`"${FIELD}" adds pictures to a sticky note ("kind": "note" and no concept), which ${isNot}.`)
  if (plain) c.fail(`"${FIELD}" needs a sticky note that reads as Markdown: leave "labelAs" out.`)
  placesFor(c, node, sent.length)
  const pictures = sent.map((picture, at) => pictureSent(c, picture, `${FIELD}[${at}]`))
  roomFor(c, pictures)
  const had = (node.pictures ?? []).length
  const turned = !readsAsMarkdown(node)
  node.pictures = [...(node.pictures ?? []), ...pictures]
  node.labelAs = 'markdown'
  const lines = nameTheNew(c, node, had)
  return [
    `Added ${numbered(pictures.map((_, at) => had + at + 1))}.`,
    ...(turned ? ['The note reads as Markdown now.'] : []),
    ...(lines.length > 0 ? [`The label has a new line at its end for ${numbered(lines)}.`] : []),
  ].join(' ')
}

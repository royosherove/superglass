/**
 * A pack's icons in "My shapes…": each a shape of one's own that HOLDS its picture, so the drawing it is placed
 * in needs the pack no more.
 *
 * THE ONE PLACE WHERE A PACK'S SVG MEETS THE PAGE. Its text goes into the importer (`importSvgArtwork`: read in a
 * detached document and drawn again from numbers and colours) and only the artwork the importer wrote is ever
 * drawn or placed. Nothing of a pack is given to the browser as a picture's address or as markup.
 */
import { importSvgArtwork } from '../../art/importSvg'
import { shapeNameOf } from '../../drop/words'
import { EXTENSION_LIMITS } from '../../extend/format'
import { askIcons, ICONS_A_REQUEST } from '../../extend/packs/client'
import type { Pack } from '../../extend/packs/client'
import { AN_ICON_SET, seenLine } from '../../extend/packs/manifest'
import { boundedTo } from '../../extend/packs/sentence'
import { cutTo } from '../../factory/traces/names'
import { withoutLoneHalves } from '../../model/line'
import type { OwnShape } from './bodies'

/** How many characters of a pack's own name, and of its folder's, are shown. */
const NAME_MOST = 40

/** How many of them are the end of a folder's name that is longer: the others are its beginning and the mark of the cut. */
const FOLDER_END = 20

/**
 * The signs that draw nothing, as the inside of a character class: each is one that Unicode says is ignored where
 * it stands (the signs that join signs, the fillers of Hangul, the selectors of variation, the tags), the Braille
 * pattern with no dot (U+2800), which is a sign and no blank and draws nothing, or one of the three signs of an
 * annotation between lines (U+FFF9 to U+FFFB), which only say where such a note begins, turns and ends.
 */
const DRAWS_NOTHING = String.raw`\p{Default_Ignorable_Code_Point}\u2800\ufff9-\ufffb`

/** A text of which nothing shows: each of its signs draws nothing or is a blank. */
const SHOWS_NOTHING = new RegExp(String.raw`^[${DRAWS_NOTHING}\p{White_Space}]*$`, 'u')

/** A text as it is, or none where nothing of it shows. */
const shown = (text: string): string => (SHOWS_NOTHING.test(text) ? '' : text)

/** A letter that shows, an accent that shows, and a picture mark. */
const LETTER = String.raw`(?![${DRAWS_NOTHING}])\p{L}`
const LETTER_OR_ACCENT = String.raw`(?![${DRAWS_NOTHING}])[\p{L}\p{M}]`
const PICTURE = String.raw`\p{Extended_Pictographic}`

/**
 * Where a sign that draws nothing changes how the signs beside it are drawn, and so stays: what an honest pack
 * writes draws as it is written. Each line is one such sign, by what stands before it and after it.
 */
const STAYS = [
  // A joiner between two letters (Persian and Hindi write one) and between the pictures of one emoji.
  String.raw`(?<=${LETTER_OR_ACCENT})[\u200c\u200d](?=${LETTER})`,
  String.raw`(?<=[${PICTURE}\p{Emoji_Modifier}]\ufe0f?)\u200d(?=${PICTURE})`,
  // The selector that draws a mark as a picture or as a letter, after a picture mark and in a key cap.
  String.raw`(?<=${PICTURE})[\ufe0e\ufe0f]`,
  String.raw`(?<=[0-9#*])\ufe0f(?=\u20e3)`,
  // A selector of a variant after an ideograph; one after a Mongolian letter, and the vowel separator there.
  String.raw`(?<=\p{Ideographic})\p{Variation_Selector}`,
  String.raw`(?<=(?=\p{L})\p{Script=Mongolian})[\p{Variation_Selector}\u180e]`,
  // The tag letters of a flag, after its black flag: a line keeps those of the three flags alone.
  String.raw`(?<=\u{1f3f4}[\u{e0020}-\u{e007e}]{0,5})[\u{e0020}-\u{e007f}]`,
  // The Braille pattern with no dot between two signs of braille: the blank between two words.
  String.raw`(?<=[\u2801-\u28ff])\u2800(?=[\u2801-\u28ff])`,
].join('|')

const GOES = String.raw`(?!${STAYS})[${DRAWS_NOTHING}]`
const BLANK = /\p{White_Space}/u

/** A run of signs that go, with the blanks between them and after them. */
const RUN_THAT_GOES = new RegExp(String.raw`(?:${GOES})+(?:\p{White_Space}*(?:${GOES})+)*\p{White_Space}*`, 'gu')

/**
 * A line without the signs that draw nothing, wherever they stand. Where blanks stood in a run of them one blank
 * is left, and none after a blank or at an end of the line.
 */
function withoutWhatDrawsNothing(line: string): string {
  return line.replace(RUN_THAT_GOES, (run, at: number) => (BLANK.test(line[at - 1] ?? ' ') ? '' : (BLANK.exec(run)?.[0] ?? ''))).trim()
}

/**
 * A text of a pack as one line of what a person sees, `most` characters at the most: half of a pair of
 * surrogates and the signs that draw nothing are out before it is measured. A longer one is cut and says so by
 * its last character; a sign that stayed for the sake of what was cut after it goes too.
 */
function lineShown(text: string, most: number): string {
  const line = withoutWhatDrawsNothing(seenLine(withoutLoneHalves(text)))
  const within = boundedTo(line, most)
  return within === line ? line : withoutWhatDrawsNothing(within)
}

/** A pack's own name as it is shown: one line of `NAME_MOST` characters at the most. */
export function ownNameShown(name: string): string {
  return lineShown(name, NAME_MOST)
}

/**
 * A pack's own sentence as it is shown: one line, as long as the server takes a sentence at the most, whatever
 * a server sends. None where what came is no text.
 */
export function ownSentenceShown(about: unknown): string {
  return typeof about === 'string' ? lineShown(about, EXTENSION_LIMITS.about) : ''
}

/**
 * What a pack is called: its own name, 40 characters at the most. A name of which nothing shows is no name: the
 * pack then goes by its folder's name, as the server says a pack that gives none, and is "Unnamed pack" only
 * where nothing of the folder's name shows either.
 */
export const packNameOf = (pack: Pick<Pack, 'id' | 'name'>): string => ownNameShown(pack.name) || folderShown(shown(seenLine(pack.id))) || 'Unnamed pack'

/**
 * A folder's name as it is shown: whole where it has `NAME_MOST` characters or fewer; a longer one by its
 * beginning and its end with the mark of a cut between them, `NAME_MOST` characters in all, so that two folders
 * that begin alike show the ends in which they differ.
 */
function folderShown(folder: string): string {
  if (folder.length <= NAME_MOST) return folder
  const end = folder.slice(-FOLDER_END)
  // A sign of two units that the cut parts is left out whole: its second half is not shown alone.
  return `${cutTo(folder, NAME_MOST - FOLDER_END - 1)}…${/^[\udc00-\udfff]/.test(end) ? end.slice(1) : end}`
}

const EACH_THAT_DRAWS_NOTHING = new RegExp(`[${DRAWS_NOTHING}]`, 'gu')

/**
 * A pack's name as it is held against another's: without the signs that draw nothing, also those that stay in
 * the name as it is shown, and in lower case. Two names that a person cannot tell apart are one name here.
 */
const nameCompared = (pack: Pick<Pack, 'id' | 'name'>): string => packNameOf(pack).replace(EACH_THAT_DRAWS_NOTHING, '').toLowerCase()

/**
 * What a pack is called among the packs listed with it: its name, and its folder's name after it where another
 * of them shows the same name, capitals and the signs that draw nothing aside ("Twin pack (twin-a)"). A folder's
 * name is a stranger's text as a pack's name is, and is read as one line of what a person sees. A pack whose name
 * is its folder's own, whole, says it once.
 */
export function packNameAmong(pack: Pack, listed: readonly Pack[]): string {
  const name = packNameOf(pack)
  const folder = seenLine(pack.id)
  const compared = nameCompared(pack)
  const hasTwin = listed.some((other) => other.id !== pack.id && nameCompared(other) === compared)
  return hasTwin && folder !== '' && folder !== name ? `${name} (${folderShown(folder)})` : name
}

/**
 * What a pack's group is called: its name among the listed packs, and no more. Where a pack is from is no part
 * of its title: the open group says it in a line of its own (PackFromLine.tsx).
 */
export function packTitle(pack: Pack, listed: readonly Pack[]): string {
  return packNameAmong(pack, listed)
}

/** "1 picture", "2,000 shapes". */
const counted = (count: number, one: string): string => `${count.toLocaleString('en-US')} ${one}${count === 1 ? '' : 's'}`

export const pictureCount = (count: number): string => counted(count, 'picture')

/**
 * What a pack brings, by its counts: "3 pictures", "2 shapes", "3 pictures, 2 shapes", and last its icon set where
 * one was taken: "3 pictures, 2 shapes, an icon set". A pack that brings no shape says its pictures alone; one of
 * which the icon set alone was taken says the set alone.
 */
export function bringsOf(icons: number, shapes: number, iconSet = false): string {
  const pictures = icons > 0 || (shapes === 0 && !iconSet) ? [pictureCount(icons)] : []
  return [...pictures, ...(shapes > 0 ? [counted(shapes, 'shape')] : []), ...(iconSet ? [AN_ICON_SET] : [])].join(', ')
}

/** How many characters of a reason a pack's row shows. */
const WHY_MOST = 80

/** A sentence's first clause: up to the first comma, semicolon, colon or full stop that ends a word. What stands in quotation marks is one word. */
const FIRST_CLAUSE = /^(?:"[^"]*"|[^",;:.]|[,;:.](?=\S))+/

/** The head of one of the server's sentences, short enough for a row: one that is cut says so. */
const clauseOf = (sentence: string): string => boundedTo(FIRST_CLAUSE.exec(sentence)?.[0] ?? sentence, WHY_MOST)

/**
 * What a pack's row says after its name, open or closed: how many pictures and shapes it brings and whether an icon set, or in one short
 * clause why nothing of it is read, or why it brings nothing where the server left something of it. The clause
 * is the head of the server's own first sentence, which the open group says whole.
 */
export function packBrings(pack: Pack): string {
  const [fault] = pack.faults
  if (fault !== undefined) return `not read: ${clauseOf(fault)}`
  const icons = pack.icons.length
  const shapes = pack.shapes.length
  const iconSet = pack.iconSet !== undefined
  if (shapes > 0) return bringsOf(icons, shapes, iconSet)
  const [left] = pack.left
  return icons === 0 && !iconSet && left !== undefined ? `nothing taken: ${clauseOf(left)}` : bringsOf(icons, 0, iconSet)
}

/** Said in place of the packs where a server that reads packs did not answer the list, or refused it. */
export const PACKS_NOT_ANSWERED = 'The packs of this workspace could not be read: the server did not answer. Close this list and open it again.'

/** Said in place of the packs while the workspace has none: `folder` is where the server reads them. */
export const noPackYet = (folder: string): string => `No pack here yet. Copy a folder of SVG pictures into ${folder} and open this list again: its pictures stand here.`

/** Said under the packs while the workspace has some, so that where the next one goes stays in sight. */
export const packsAreReadFrom = (folder: string): string => `Packs are read from ${folder}: copy a folder of SVG pictures there and open this list again.`

/** Said in an open group of a pack that brings no picture, where the server says no reason of its own. */
const NO_PICTURES = 'This pack has no pictures to place.'

/** Said in an open group of a pack that brings shapes: where they are found, by the key that adds a shape by its name. */
const shapesAreListed = (count: number): string =>
  count === 1
    ? 'The shape of this pack is in the list of commands: press / and type its name.'
    : `The ${count.toLocaleString('en-US')} shapes of this pack are in the list of commands: press / and type a shape's name.`

/**
 * What an open group says of the pack itself, a sentence each: why nothing of it is read; else where its shapes
 * are found, and what of it the server left; else that it has no pictures. Nothing where it brings pictures alone and
 * all of it was taken.
 */
export function packSays(pack: Pack): string[] {
  if (pack.faults.length > 0) return pack.faults.slice(0, 1)
  if (pack.shapes.length > 0) return [shapesAreListed(pack.shapes.length), ...pack.left]
  if (pack.left.length > 0) return pack.left
  return pack.icons.length === 0 ? [NO_PICTURES] : []
}

/** What a pack's open group has read so far. */
export interface PackTiles {
  shapes: OwnShape[]
  /** How many of the pack's names were asked for. */
  asked: number
  /** How many of those are no tile: the server had no file for the name, or the importer made no shape of it. */
  unread: number
  /** The last request brought no answer. */
  failed: boolean
}

export const NO_TILES: PackTiles = { shapes: [], asked: 0, unread: 0, failed: false }

/** What an open group says under its tiles: nothing where every picture asked for stands as one. */
export function tilesSay(tiles: PackTiles, reading: boolean): string {
  if (reading) return 'Reading the pictures…'
  if (tiles.failed) return 'The pictures of this pack could not be read: the server did not answer.'
  if (tiles.unread === 0) return ''
  return tiles.unread === 1 ? '1 picture of this pack is left out: no shape could be made of it.' : `${tiles.unread} pictures of this pack are left out: no shape could be made of them.`
}

/** The two roads an icon takes from the server to a tile, and the clock that a reading's pictures are timed by, in ms. */
export interface IconRoads {
  ask: typeof askIcons
  read: typeof importSvgArtwork
  now: () => number
}

const ROADS: IconRoads = { ask: askIcons, read: importSvgArtwork, now: () => performance.now() }

/**
 * How long the pictures of one reading may take together, in ms. Reading a picture holds the page, so what is not
 * reached by then waits for "Show more", or for the next opening of the list.
 */
const READING_TAKES_MOST = 2_000

/** Gives the page a turn: a key, a press or a frame that waits is served before the next picture is read. */
const aTurn = (): Promise<void> => new Promise((done) => setTimeout(done))

/** What the shape of an icon is called: as a dropped file's shape is, by its file's name (the server hands it without its ".svg"). */
const shapeName = (icon: string): string => shapeNameOf(`${icon}.svg`)

/** The artwork the importer makes of a stranger's text, or null: nothing a shape could be made of, or a text it broke on. */
export async function artworkOf(text: string, read: IconRoads['read']): Promise<string | null> {
  try {
    return (await read(text))?.svg ?? null
  } catch {
    return null
  }
}

/**
 * `tiles` with the pack's next icons: one request for `ICONS_A_REQUEST` names at the most, then one import after
 * another (an import holds the page's one thread, so two at once would be no sooner done and the page would
 * stand still for both), the page given a turn before each. Once the imports of this reading took
 * `READING_TAKES_MOST` together, the pictures it did not reach are left as not asked for: the next reading begins
 * with them.
 */
export async function withMoreIcons(pack: Pack, tiles: PackTiles, roads: IconRoads = ROADS): Promise<PackTiles> {
  const names = pack.icons.slice(tiles.asked, tiles.asked + ICONS_A_REQUEST)
  const icons = await roads.ask(pack.id, names)
  if (!icons) return { ...tiles, failed: true }
  const shapes: OwnShape[] = []
  let reached = 0
  let took = 0
  for (const icon of icons) {
    await aTurn()
    const from = roads.now()
    const artSvg = await artworkOf(icon.svg, roads.read)
    took += roads.now() - from
    if (artSvg !== null) shapes.push({ name: shapeName(icon.name), body: { artSvg } })
    reached += 1
    if (took > READING_TAKES_MOST) break
  }
  // The names this reading is done with: all of them, or those before the first picture it did not reach; never
  // fewer than the pictures it read, so that the next reading always begins further on.
  const done = reached === icons.length ? names.length : Math.max(reached, names.indexOf(icons[reached].name))
  return { shapes: [...tiles.shapes, ...shapes], asked: tiles.asked + done, unread: tiles.unread + done - shapes.length, failed: false }
}

/**
 * Reads the pictures that wait, as `withMoreIcons` reads those of a pack: one import after another, the page
 * given a turn before each, and each artwork that the importer wrote handed to `lay` with what it is the picture
 * of. A text leaves `waiting` when its turn comes, so no further picture is read once that list is emptied. The
 * reading also ends once its imports took `READING_TAKES_MOST` together: what it did not reach is let go.
 */
export async function readWaiting<Of>(waiting: { of: Of; text: string }[], lay: (of: Of, artSvg: string) => void, roads: Pick<IconRoads, 'read' | 'now'> = ROADS): Promise<void> {
  let took = 0
  while (took <= READING_TAKES_MOST) {
    await aTurn()
    const next = waiting.shift()
    if (next === undefined) return
    const from = roads.now()
    const artSvg = await artworkOf(next.text, roads.read)
    took += roads.now() - from
    if (artSvg !== null) lay(next.of, artSvg)
  }
  waiting.length = 0
}

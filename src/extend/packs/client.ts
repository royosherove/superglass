/**
 * The tab's side of the workspace's packs: folders of icons and of shapes that a person copied into the
 * workspace's `packs/` and that the server reads (server/packs.ts).
 *
 * The server MARKS the page it hands out (./marked.ts). Only where the mark is does the tab ask, so no request
 * fails in a console where the app is newer than its server, or has none.
 *
 * Everything a pack says is a stranger's. Each field is read for what it must be, and an icon or a shape's file
 * is handed on AS TEXT: nothing here draws it, parses it or gives it to the browser. The one road from a
 * picture's text to a picture is the importer, which the list of My shapes takes (src/ui/myShapes/packs.ts);
 * the one road from a shape's text to a shape is the app's reader of a copied shape
 * (src/ui/myShapes/copiedShapes.ts); the one road from the text of an icon set to a set is the check of an icon
 * set, which the taker of the packs' sets asks (src/ui/myShapes/setsOfPacks.ts).
 */
import { PACK_LIMITS, PACK_ROWS_MOST } from './manifest'
import type { PackSetFiles } from './manifest'
import { packsAreMarked } from './marked'
import { boundedTo } from './sentence'

export const PACKS_ADDRESS = '/api/packs'

/**
 * How long the list of packs is waited for, and each request for the shapes of a pack that is laid, in ms. What
 * has not come by then is given up, so that whoever asks next is answered.
 */
export const PACKS_WITHIN = 15_000

/** How many icons one request names at the most: the server reads no more. */
export const ICONS_A_REQUEST = 24
/** And how many shapes. */
export const SHAPES_A_REQUEST = 24

/** A pack, as much as the tab shows of it. */
export interface Pack {
  /** Its folder's name: what its icons are asked by. */
  id: string
  name: string
  /** Its own sentence, as it came; left out where the server says none. */
  about?: string
  /** The server says nothing of where the pack came from (`from: null`): a person copied its folder in, it was installed from a folder of this computer, or its files are no longer the ones that were installed. */
  byHand: boolean
  /** What the server said as `from`, as it came and UNREAD: only its one reader (`readPackFrom` of origin.ts) says whether it is where a pack came from. Left out where the server says null or anything that is no object. */
  fromSaid?: unknown
  /** Its icons' names, each its file's. */
  icons: string[]
  /** The ids of the shapes it brings, each its file's name: the server read each one's file and took it. */
  shapes: string[]
  /** What its icon set holds, in the server's sentence; left out where the pack brings no set, or its set was left. Only where it is there does the server hand a set (`askIconSet`). */
  iconSet?: string
  /** What became of the words in the pictures of its icon set, in the server's sentence; left out where they hold none. */
  iconSetWords?: string
  /** Moves when a file of the pack changes: what was read of a pack holds while its mark does. */
  mark: string
  /** What of it the server left, and why, in the server's sentences. */
  left: string[]
  /** Why nothing of it is read, in the server's sentences. */
  faults: string[]
}

export interface PackList {
  /** The full path of the folder a pack is copied into. */
  folder: string
  /** The full path of the folder that holds what comes with the app; left out where the server says none: an older server, or an installation without that folder. */
  shipped?: string
  /** The full path of the folder that the workspace keeps extensions in; left out where the server says none: an older server. */
  extensions?: string
  packs: Pack[]
  /** What of that folder itself is no pack, in the server's sentences: pictures that lie loose in it. */
  left: string[]
  /** Why no pack is read, in the server's sentence, which ends with what to do: the folder is a link or a file, or cannot be listed. Null where it is read. */
  unread: string | null
}

/** An icon's file as it came: text. */
export interface PackIcon {
  name: string
  svg: string
}

/** A shape's file as it came: text. Whether the shape has a picture of its own, and that picture's text where it was asked for and came. */
export interface PackShape {
  id: string
  text: string
  picture: boolean
  svg: string | null
}

export type Raw = Record<string, unknown>
export const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
export const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((one) => typeof one === 'string') : [])

/**
 * How many of the server's sentences the tab takes of one list, and how many characters of each: what it shows has
 * an end, whatever a server sends. The rows, and the shapes and icons of each, have the server's own bounds
 * (`PACK_ROWS_MOST`, `PACK_LIMITS`). A sentence that is cut ends with the mark of a cut, the sentence of a pack
 * too: the page cleans it and may show fewer characters of it, and the mark tells there that words were left out.
 */
const SENTENCES_MOST = 4
const SENTENCE_MOST = 200

export const sentences = (value: unknown): string[] => texts(value).slice(0, SENTENCES_MOST).map((sentence) => boundedTo(sentence, SENTENCE_MOST))

function readPack(value: unknown): Pack | null {
  if (!isRaw(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null
  const mark = typeof value.mark === 'string' ? value.mark : ''
  const about = typeof value.about === 'string' && value.about !== '' ? { about: boundedTo(value.about, SENTENCE_MOST) } : {}
  const iconSet = typeof value.iconSet === 'string' && value.iconSet !== '' ? { iconSet: boundedTo(value.iconSet, SENTENCE_MOST) } : {}
  const iconSetWords = typeof value.iconSetWords === 'string' && value.iconSetWords !== '' ? { iconSetWords: boundedTo(value.iconSetWords, SENTENCE_MOST) } : {}
  const fromSaid = isRaw(value.from) ? { fromSaid: value.from } : {}
  return { id: value.id, name: value.name, ...about, ...iconSet, ...iconSetWords, byHand: value.from === null, ...fromSaid, icons: texts(value.icons).slice(0, PACK_LIMITS.icons), shapes: texts(value.shapes).slice(0, PACK_LIMITS.shapes), mark, left: sentences(value.left), faults: sentences(value.faults) }
}

/** A folder's path where the server says one; nothing for anything else. */
const pathSaid = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined)

function readPackList(answer: unknown): PackList | null {
  if (!isRaw(answer) || typeof answer.folder !== 'string' || !Array.isArray(answer.packs)) return null
  const packs = answer.packs.slice(0, PACK_ROWS_MOST).map(readPack).filter((pack) => pack !== null)
  return { folder: answer.folder, shipped: pathSaid(answer.shipped), extensions: pathSaid(answer.extensions), packs, left: sentences(answer.left), unread: sentences([answer.unread])[0] || null }
}

function readIcon(value: unknown): PackIcon | null {
  return isRaw(value) && typeof value.name === 'string' && typeof value.svg === 'string' ? { name: value.name, svg: value.svg } : null
}

function readShapeFile(value: unknown): PackShape | null {
  if (!isRaw(value) || typeof value.id !== 'string' || typeof value.text !== 'string') return null
  const svg = typeof value.svg === 'string' ? value.svg : null
  // A server from before it said `picture` hands every picture's text every time: there a shape has a picture where it has that text.
  return { id: value.id, text: value.text, picture: typeof value.picture === 'boolean' ? value.picture : svg !== null, svg }
}

/**
 * What the server answers at an address, as it parsed; null where it refuses or does not answer. A request that
 * says how long it waits (`within`, in ms) is given up once that long has passed, and answers null as well.
 */
async function answerAt(address: string, within?: number): Promise<unknown> {
  try {
    const response = await fetch(address, { cache: 'no-store', ...(within !== undefined && { signal: AbortSignal.timeout(within) }) })
    return response.ok ? await response.json() : null
  } catch {
    return null
  }
}

/**
 * The workspace's packs as they are now. Null on a page without the mark, where nothing is asked, and where no
 * list came, or none within `PACKS_WITHIN`. What in the list is no pack is left out.
 */
export async function askPacks(): Promise<PackList | null> {
  return packsAreMarked() ? readPackList(await answerAt(PACKS_ADDRESS, PACKS_WITHIN)) : null
}

/** What the server lists under `kind` for the names asked of a pack, as it parsed; null where no such list came. `pictures` asks for the shapes' own pictures too. */
async function askKind(id: string, kind: 'icons' | 'shapes', asked: readonly string[], within?: number, pictures = false): Promise<unknown[] | null> {
  const query = new URLSearchParams(asked.map((name) => ['name', name]))
  if (pictures) query.set('svg', '1')
  const answer = await answerAt(`${PACKS_ADDRESS}/${encodeURIComponent(id)}/${kind}?${query}`, within)
  const list = isRaw(answer) ? answer[kind] : null
  return Array.isArray(list) ? list : null
}

/**
 * The text of some of a pack's icons, `ICONS_A_REQUEST` at the most in one request. Of what the server answers,
 * the names that were asked for and no other, in the order asked, each once. Null where no answer came.
 */
export async function askIcons(id: string, names: readonly string[]): Promise<PackIcon[] | null> {
  const asked = names.slice(0, ICONS_A_REQUEST)
  const icons = (await askKind(id, 'icons', asked))?.map(readIcon).filter((icon) => icon !== null)
  return icons ? asked.flatMap((name) => icons.find((icon) => icon.name === name) ?? []) : null
}

/**
 * The text of some of a pack's shapes' files, as its icons are asked: `SHAPES_A_REQUEST` at the most, the ids asked
 * for and no other, each once. Null too where the request says how long it waits (`within`, in ms) and waited that long.
 * Each says whether its shape has a picture of its own; the picture's text comes only where `pictures` asks for it.
 */
export async function askShapes(id: string, ids: readonly string[], within?: number, pictures = false): Promise<PackShape[] | null> {
  const asked = ids.slice(0, SHAPES_A_REQUEST)
  const shapes = (await askKind(id, 'shapes', asked, within, pictures))?.map(readShapeFile).filter((shape) => shape !== null)
  return shapes ? asked.flatMap((one) => shapes.find((shape) => shape.id === one) ?? []) : null
}

/** A picture of a set as it came: the name of its concept and its text. */
function readSetPicture(value: unknown): PackSetFiles['pictures'][number] | null {
  return isRaw(value) && typeof value.name === 'string' && typeof value.svg === 'string' ? { name: value.name, svg: value.svg } : null
}

/**
 * The icon set of a pack as the server hands it: its grammar and its pictures, as text, `most` pictures at the
 * most. 'none' where the server says that the pack has no set: it brings none, or its set was left since the
 * list was answered. Null where no answer came, or none within `within` ms, and for an answer of another form.
 */
export async function askIconSet(id: string, most: number, within?: number): Promise<PackSetFiles | 'none' | null> {
  const answer = await answerAt(`${PACKS_ADDRESS}/${encodeURIComponent(id)}/iconSet`, within)
  if (!isRaw(answer) || !Object.hasOwn(answer, 'iconSet')) return null
  const set = answer.iconSet
  if (set === null) return 'none'
  if (!isRaw(set) || !Array.isArray(set.pictures)) return null
  const pictures = set.pictures.slice(0, most).map(readSetPicture).filter((picture) => picture !== null)
  return { grammar: typeof set.grammar === 'string' ? set.grammar : null, pictures }
}

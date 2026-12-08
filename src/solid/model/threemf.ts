/**
 * A 3MF FILE: a zip whose model is XML. Every object that its build places becomes part of ONE model, each copy
 * where the file puts it, each triangle in its colour where the file has colours.
 *
 * The XML is walked once, while it is unpacked, and never held. What is kept of it is small and counted: the
 * corners and the triangles of each object, the places where objects are put (an object's components, the build's
 * items) and the colours. How the triangles of everything the build places are reckoned before one copy is made,
 * and how the model is then stood, is the one way of every file of objects and their copies: placed.ts.
 *
 * A MODEL IN SEVERAL ENTRIES OF ITS ZIP, as a slicer saves a project: the entry that the zip's relations name is
 * the root, and an object or a build item of the root may name another entry, a part, by a path. A path is held
 * against the names of this zip's own entries, byte for byte, and against nothing else. Each part that is named
 * is unpacked once, after the root, and walked as the root is, into the same model: every bound here is of the
 * whole file, the bytes that are unpacked among them. An object is known by its part and its id. A part names
 * no part, and only the root's build places anything.
 *
 * NOT READ: the file's unit (every model is fitted to one size); textures and mixed materials (their triangles
 * are bare); a colour group that is written after the object that uses it; whatever a slicer keeps beside the
 * model (its settings, where the colours of its filaments are, its pictures, its instructions for a printer).
 */
import { isBlank, isLineEnd, small } from './bytes'
import { Decimal } from './decimal'
import type { ModelRefusal } from './index'
import { BARE, Names, Placed, PLACED_LIMITS, TRANSFORM, whyOfZip } from './placed'
import type { Triple } from './stand'
import { packedColour } from './stored'
import type { FileRead, Reading } from './stored'
import { byPlace, endsWith, is, wholeOf, XmlWalk } from './xml'
import type { Held, XmlListener } from './xml'
import { directoryOf, EntriesByName, entryNamed, unpack, ZIP_LIMITS } from './zip'
import type { ZipEntry } from './zip'

export const THREEMF_LIMITS = {
  ...PLACED_LIMITS,
  /** Colours named, and the groups that name them. */
  colours: 4096,
  /** Entries that hold objects, beside the root: a slicer writes one for each object, and a file has no more objects than `objects`. */
  parts: 1024,
  /** Bytes unpacked of the entry that says which entry is the model. */
  relationsBytes: 1_048_576,
} as const

const NOUGHT = 0x30
const HASH = 0x23
const SLASH = 0x2f
const LETTER_X = 0x78

/** The bytes of a word that Superglass writes itself. */
const bytesOfWord = (word: string): Uint8Array => Uint8Array.from(word, (letter) => letter.charCodeAt(0))

const RELATIONS = bytesOfWord('_rels/.rels')
const MODEL_PART = bytesOfWord('3D/3dmodel.model')
/** How the kind of a relation ends where it names the model. */
const NAMES_MODEL = '/3dmodel'
/** How the name of an attribute ends where it names another entry of the zip. */
const NAMES_ENTRY = ':path'
/** The part that the zip's relations name: its build is the file's, and it alone names other parts. */
const ROOT = 0
/** The ids one part may use: an id has ten digits at the most, so a thing of any part is known by its part's number of these, and its id. */
const IDS = 1e10

/** Where the walk is in the file: inside which of the elements that hold what is read. */
const OUTSIDE = 0
const MODEL = 1
const RESOURCES = 2
const MATERIALS = 3
const COLOURS = 4
const OBJECT = 5
const MESH = 6
const VERTICES = 7
const TRIANGLES = 8
const COMPONENTS = 9
const BUILD = 10
/** The elements that hold nothing that is read, each one thing of the model. */
const VERTEX = 11
const TRIANGLE = 12
const COLOUR = 13
const COMPONENT = 14
const ITEM = 15
const NOTHING = -1

/** Each element that is read: inside which it lies, its name, and what it is. Those met a million times come first. */
const ELEMENTS: ReadonlyArray<readonly [inside: number, name: string, what: number]> = [
  [TRIANGLES, 'triangle', TRIANGLE],
  [VERTICES, 'vertex', VERTEX],
  [MESH, 'vertices', VERTICES],
  [MESH, 'triangles', TRIANGLES],
  [OBJECT, 'mesh', MESH],
  [OBJECT, 'components', COMPONENTS],
  [COMPONENTS, 'component', COMPONENT],
  [RESOURCES, 'object', OBJECT],
  [RESOURCES, 'basematerials', MATERIALS],
  [RESOURCES, 'colorgroup', COLOURS],
  [MATERIALS, 'base', COLOUR],
  [COLOURS, 'color', COLOUR],
  [MODEL, 'resources', RESOURCES],
  [MODEL, 'build', BUILD],
  [BUILD, 'item', ITEM],
  [OUTSIDE, 'model', MODEL],
]
/** The elements that are read inside each place that holds any: a name is looked for among these alone. */
const INSIDE = byPlace(ELEMENTS, VERTEX)
/** The place an element lies in, by the place it is. */
const AROUND = [OUTSIDE, OUTSIDE, MODEL, RESOURCES, RESOURCES, RESOURCES, OBJECT, MESH, MESH, OBJECT, MODEL]

/** The whole numbers an element may say, each kept under one of these while the element is in hand. */
const ID = 0
const GROUP = 1
const FIRST = 2
const SECOND = 3
const THIRD = 4
const CORNER = 5
const WHOLE_NUMBERS: ReadonlyArray<readonly [name: string, kept: number]> = [
  ['v1', CORNER],
  ['v2', CORNER + 1],
  ['v3', CORNER + 2],
  ['pid', GROUP],
  ['p1', FIRST],
  ['p2', SECOND],
  ['p3', THIRD],
  ['pindex', FIRST],
  ['id', ID],
  ['objectid', ID],
]

/** One digit of sixteen, in either case of its letter; -1 where the byte is none. */
function sixteenth(byte: number): number {
  if (byte >= NOUGHT && byte <= NOUGHT + 9) return byte - NOUGHT
  const letter = small(byte) - 0x61
  return letter >= 0 && letter < 6 ? 10 + letter : -1
}

/** A colour written `#RRGGBB`, with or without two more digits that say how see-through it is, as one number; -1 where the value is none. */
function colourOf(value: Held): number {
  if (!value.whole || value.bytes[0] !== HASH || (value.length !== 7 && value.length !== 9)) return -1
  let colour = 0
  for (let at = 1; at < 7; at++) {
    const digit = sixteenth(value.bytes[at])
    if (digit < 0) return -1
    colour = 16 * colour + digit
  }
  return colour
}

/** The model of a 3MF, gathered while its XML is walked, and then stood. */
class Gathered extends Placed implements XmlListener {
  private place = OUTSIDE
  /** The elements that are open inside one that is not read. */
  private unread = 0
  /** The element whose attributes are being told, and what they said. */
  private now = NOTHING
  private readonly said = new Float64Array(CORNER + 3)
  private readonly point: Triple = [0, 0, 0]
  private readonly transform = new Float64Array(TRANSFORM)
  private turned = false
  private colour = -1
  /** The part in which the object lies that the element in hand names: the one being walked, unless a path names another. */
  private inPart = ROOT
  /** Whether the element in hand has said a path already: XML lets it say one. */
  private pathed = false
  /** What an attribute said that cannot be read: the file is refused when its element is whole. */
  private flaw: ModelRefusal | null = null

  private readonly decimal = new Decimal()
  private readonly numbers = new Float64Array(TRANSFORM)

  /** The entries that hold the model: the root, then each part that a path names, once, in the order they are named. */
  readonly parts: ZipEntry[]
  private readonly partOf: Map<ZipEntry, number>
  private readonly entries: EntriesByName
  /** The part that is being walked. */
  private part = ROOT

  /** The colour of each object's bare triangles: the group it names, and the place in it. */
  private readonly objectGroup: number[] = []
  private readonly objectIndex: number[] = []

  /** Each group of colours: where its colours begin in `colours` and how many there are. */
  private readonly groups = new Names()
  private readonly firstColour: number[] = []
  private readonly colourCount: number[] = []
  private readonly colours = new Int32Array(THREEMF_LIMITS.colours)
  private coloursNamed = 0

  constructor(entries: readonly ZipEntry[], root: ZipEntry) {
    super('not-3mf')
    this.entries = new EntriesByName(entries)
    this.parts = [root]
    this.partOf = new Map([[root, ROOT]])
  }

  /** The XML that is told from here on is of this part. */
  walks(part: number): void {
    this.part = part
  }

  begins(name: Held): boolean {
    this.now = NOTHING
    if (this.unread > 0) {
      this.unread++
      return true
    }
    const element = INSIDE[this.place].find(([, word]) => is(name, word))
    if (!element || element[2] >= VERTEX) this.unread = 1
    else this.place = element[2]
    // Only the root's build places anything: the items of another part are passed over, as the form asks.
    if (!element || (element[2] === ITEM && this.part !== ROOT)) return true
    this.now = element[2]
    this.said.fill(-1)
    this.point.fill(Number.NaN)
    this.turned = false
    this.colour = -1
    this.inPart = this.part
    this.pathed = false
    this.flaw = null
    return true
  }

  attribute(name: Held, value: Held): boolean {
    if (this.now === NOTHING) return true
    if (this.now === VERTEX) {
      const axis = name.length === 1 ? name.bytes[0] - LETTER_X : -1
      if (axis >= 0 && axis < 3) this.point[axis] = this.numbersOf(value) === 1 ? this.numbers[0] : Number.NaN
      return true
    }
    const whole = WHOLE_NUMBERS.find(([word]) => is(name, word))
    if (whole) {
      this.said[whole[1]] = wholeOf(value)
      if (this.said[whole[1]] < 0) this.flaw = 'not-3mf'
    } else if (is(name, 'transform')) {
      this.turned = true
      if (this.numbersOf(value) === TRANSFORM) this.transform.set(this.numbers)
      else this.flaw = 'not-finite'
    } else if (is(name, 'displaycolor') || is(name, 'color')) this.colour = colourOf(value)
    else if (this.now === COMPONENT || this.now === ITEM) {
      // A name too long to be kept may be a path under a long prefix: the file is refused, never read without its path.
      if (!name.whole) this.flaw = 'not-3mf'
      else if (endsWith(name, NAMES_ENTRY)) this.pathSaid(value)
    }
    return true
  }

  begun(): boolean {
    const now = this.now
    this.now = NOTHING
    if (this.flaw) return this.refuse(this.flaw)
    if (now === VERTEX) return this.addCorner(this.point)
    if (now === TRIANGLE) return this.triangle()
    if (now === OBJECT) return this.objectBegun()
    if (now === MATERIALS || now === COLOURS) return this.groupBegun()
    if (now === COLOUR) return this.colourNamed()
    return now === COMPONENT || now === ITEM ? this.placing(now === ITEM) : true
  }

  ends(): boolean {
    if (this.unread > 0) this.unread--
    else this.place = AROUND[this.place]
    return true
  }

  /** The number by which an object or a group of colours of the part being walked is known among those of all parts. */
  private known(id: number): number {
    return IDS * this.part + id
  }

  /**
   * The element in hand names its object in another part, by a path from the zip's root. There is an entry of
   * exactly the path's bytes in this zip, or the file is refused: a path reaches nothing else. Only the root may
   * say one, so parts never lie inside each other; a part that was named before is that part again.
   */
  private pathSaid(path: Held): void {
    // A second path of one element is refused before it is looked for: so a file pays one look-up a placing, however often it says a path.
    if (this.pathed) {
      this.flaw = 'not-3mf'
      return
    }
    this.pathed = true
    const from = path.length > 0 && path.bytes[0] === SLASH ? 1 : 0
    const entry = this.part === ROOT && path.whole ? this.entries.named(path.bytes.subarray(from, path.length)) : undefined
    let part = entry && this.partOf.get(entry)
    if (entry && part === undefined) {
      if (this.parts.length > THREEMF_LIMITS.parts) this.flaw = 'too-large'
      else this.partOf.set(entry, (part = this.parts.push(entry) - 1))
    }
    if (part === undefined) this.flaw ??= 'not-3mf'
    else this.inPart = part
  }

  /** The numbers of a value, parted by blanks, written into `numbers`: how many there are, or -1 where one of them is no number or they are more than a transform has. */
  private numbersOf(value: Held): number {
    if (!value.whole) return -1
    let count = 0
    let inNumber = false
    for (let at = 0; at <= value.length; at++) {
      const parts = at === value.length || isBlank(value.bytes[at]) || isLineEnd(value.bytes[at])
      if (!parts) {
        if (!inNumber) this.decimal.begin()
        inNumber = true
        if (!this.decimal.take(value.bytes[at])) return -1
      } else if (inNumber) {
        const number = this.decimal.value()
        if (!Number.isFinite(number) || count === TRANSFORM) return -1
        this.numbers[count++] = number
        inNumber = false
      }
    }
    return count
  }

  /** A triangle of the object in hand, in the colour it says, or else its object's. */
  private triangle(): boolean {
    return this.addTriangle(this.said[CORNER], this.said[CORNER + 1], this.said[CORNER + 2], this.colourSaid(this.objectGroup[this.object], this.objectIndex[this.object]))
  }

  /**
   * The colour of the element in hand: of the group and the place in it that it says, or else of those that
   * stand for it. Where its three corners have three colours it is their mean. Bare where the group is no group
   * of colours that is known, or has no such place.
   */
  private colourSaid(elseGroup: number, elseFirst: number): number {
    const named = this.said[GROUP] >= 0 ? this.said[GROUP] : elseGroup
    // A group is its part's own: one of the same id in another part is another group.
    const group = named < 0 ? -1 : this.groups.rowOf(this.known(named))
    if (group < 0) return BARE
    const first = this.said[FIRST] >= 0 ? this.said[FIRST] : elseFirst
    const colour = (place: number): number => (place < this.colourCount[group] ? this.colours[this.firstColour[group] + place] : -1)
    const [a, b, c] = [colour(first), colour(this.said[SECOND] >= 0 ? this.said[SECOND] : first), colour(this.said[THIRD] >= 0 ? this.said[THIRD] : first)]
    if (a < 0 || b < 0 || c < 0) return BARE
    const mean = (shift: number): number => Math.round((((a >> shift) & 255) + ((b >> shift) & 255) + ((c >> shift) & 255)) / 3)
    return packedColour(mean(16), mean(8), mean(0))
  }

  private objectBegun(): boolean {
    if (this.said[ID] < 0) return this.refuse('not-3mf')
    if (!this.addObject(this.known(this.said[ID]))) return false
    this.objectGroup.push(this.said[GROUP])
    this.objectIndex.push(Math.max(0, this.said[FIRST]))
    return true
  }

  private groupBegun(): boolean {
    if (this.said[ID] < 0) return this.refuse('not-3mf')
    if (this.firstColour.length === THREEMF_LIMITS.colours) return this.refuse('too-large')
    if (!this.groups.add(this.known(this.said[ID]), this.firstColour.length)) return this.refuse('not-3mf')
    this.firstColour.push(this.coloursNamed)
    this.colourCount.push(0)
    return true
  }

  private colourNamed(): boolean {
    if (this.coloursNamed === THREEMF_LIMITS.colours) return this.refuse('too-large')
    this.colours[this.coloursNamed++] = this.colour
    this.colourCount[this.colourCount.length - 1]++
    return true
  }

  /** An object is put somewhere: by a build item, or inside the object in hand. */
  private placing(item: boolean): boolean {
    if (this.said[ID] < 0) return this.refuse('not-3mf')
    return this.addPlacing(IDS * this.inPart + this.said[ID], this.turned ? this.transform : null, item)
  }

}

/** Which entry a zip's relations name as the model. */
class Relations implements XmlListener {
  /** The name of the model's entry, once a relation has named it. */
  model: Uint8Array | null = null
  private namesModel = false
  private target: Uint8Array | null = null

  begins(): boolean {
    this.namesModel = false
    this.target = null
    return true
  }

  attribute(name: Held, value: Held): boolean {
    if (is(name, 'Type')) this.namesModel = endsWith(value, NAMES_MODEL)
    // A relation names an entry from the zip's root, with a slash that the zip's own names do not have.
    else if (is(name, 'Target') && value.whole) this.target = value.bytes.slice(value.bytes[0] === SLASH ? 1 : 0, value.length)
    return true
  }

  begun(): boolean {
    if (this.namesModel && this.target) this.model ??= this.target
    return true
  }

  ends(): boolean {
    return true
  }
}

/** The entry that holds the model: the one the zip's relations name, else the one of the usual name. */
async function modelEntry(file: Blob, entries: readonly ZipEntry[], directory: number): Promise<ZipEntry | undefined> {
  const relations = entryNamed(entries, RELATIONS)
  if (relations) {
    const named = new Relations()
    const walk = new XmlWalk(named)
    let taken = 0
    await unpack(file, directory, relations, (bytes) => (taken += bytes.length) <= THREEMF_LIMITS.relationsBytes && walk.take(bytes))
    const entry = named.model && entryNamed(entries, named.model)
    if (entry) return entry
  }
  return entryNamed(entries, MODEL_PART)
}

/** Reads a 3MF; a file that gives no model says why. `reading`: where it says that it is past the file's head; a caller that asks this reader alone hands it none. */
export async function readThreeMf(file: Blob, reading: Reading = { pastHead: false }): Promise<FileRead> {
  const zip = await directoryOf(file)
  if (!zip.ok) return { ok: false, why: whyOfZip(zip.why, 'not-3mf') }
  // A file whose end record and directory are read is a zip, and a zip that is no AMF's is a 3MF's.
  reading.pastHead = true
  const root = await modelEntry(file, zip.entries, zip.at)
  if (!root) return { ok: false, why: 'not-3mf' }
  const model = new Gathered(zip.entries, root)
  // The bytes that may still be unpacked: one bound for the root and every part.
  let left = ZIP_LIMITS.unpackedBytes
  // The root is walked first and names the parts, which name none: the list is whole once the root is.
  for (let part = ROOT; part < model.parts.length; part++) {
    const walk = new XmlWalk(model)
    model.walks(part)
    const walked = (bytes: Uint8Array): boolean => {
      left -= bytes.length
      return walk.take(bytes)
    }
    const ended = await unpack(file, zip.at, model.parts[part], walked, left)
    // The walk stops where the model refuses what it is told, or where the bytes are not XML that is read.
    if (ended === 'stopped') return { ok: false, why: model.why ?? 'not-3mf' }
    if (ended !== 'whole') return { ok: false, why: whyOfZip(ended, 'not-3mf') }
    // XML that ends before its outermost element does is no model: its zip was whole, so nothing was cut short.
    if (!walk.whole()) return { ok: false, why: 'not-3mf' }
  }
  return model.stood()
}

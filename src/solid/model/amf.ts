/**
 * AN AMF FILE: XML, as it is or as the one entry of a zip. Every object becomes part of ONE model, each where the
 * file's constellations put it, each triangle in its colour where the file has colours.
 *
 * The XML is walked once and never held. What it says is gathered into the model that every file of objects and
 * their copies makes (placed.ts): a constellation is an object that holds others, and what no constellation holds
 * is what the file places. So the triangles are reckoned before one copy is made, as a 3MF's are.
 *
 * A COLOUR is three numbers from 0 to 1. A triangle takes its own; else the mean of its three corners' where each
 * of them has one; else its volume's; else its object's; else that of the material its volume names, which may be
 * written after the object.
 *
 * NOT READ: the file's unit (every model is fitted to one size); curved triangles (a corner's normal and an
 * edge's tangents: every triangle is read flat); textures; a colour that is a formula; how see-through a colour
 * is; a material that is made of others.
 */
import { holdsWord, isBlank, isLineEnd, small } from './bytes'
import { Decimal } from './decimal'
import { MODEL_LIMITS, SLICE_BYTES } from './limits'
import { BARE, Names, Placed, Rows, TRANSFORM, whyOfZip } from './placed'
import type { Triple } from './stand'
import { HEAD as STL_HEAD } from './stl'
import { packedColour } from './stored'
import type { FileRead, Reading } from './stored'
import { byPlace, is, wholeOf, XML_LIMITS, XmlWalk } from './xml'
import type { Held, XmlListener } from './xml'
import { directoryOf, firstNameOf, unpack } from './zip'
import type { Unpacked } from './zip'

export const AMF_LIMITS = {
  /** Materials named, and materials that volumes name before the file has said them. */
  materials: 4096,
  /** Bytes of a file's beginning in which its outermost element begins, where it is told as an AMF. */
  headBytes: 4096,
} as const

/** Where the walk is in the file: inside which of the elements that hold what is read. */
const OUTSIDE = 0
const AMF = 1
const OBJECT = 2
const MESH = 3
const VERTICES = 4
const VERTEX = 5
const COORDINATES = 6
const VOLUME = 7
const TRIANGLE = 8
const COLOUR = 9
const MATERIAL = 10
const CONSTELLATION = 11
const INSTANCE = 12
/** From here on: an element that holds one number, and which of the numbers below it is. */
const NUMBER = 16
const UNREAD = -1

/** The numbers a file says in an element of their own, each kept under one of these while what it belongs to is open. */
const X = 0
const Z = 2
const RED = 3
const BLUE = 5
const FIRST = 6
const THIRD = 8
const MOVE = 9
const TURN = 12
const NUMBERS = 15

/** Each element that is read: inside which it lies, its name, and what it is. Those met a million times come first. */
const ELEMENTS: ReadonlyArray<readonly [inside: number, name: string, what: number]> = [
  [TRIANGLE, 'v1', NUMBER + FIRST],
  [TRIANGLE, 'v2', NUMBER + FIRST + 1],
  [TRIANGLE, 'v3', NUMBER + THIRD],
  [VOLUME, 'triangle', TRIANGLE],
  [COORDINATES, 'x', NUMBER + X],
  [COORDINATES, 'y', NUMBER + X + 1],
  [COORDINATES, 'z', NUMBER + Z],
  [VERTEX, 'coordinates', COORDINATES],
  [VERTICES, 'vertex', VERTEX],
  [COLOUR, 'r', NUMBER + RED],
  [COLOUR, 'g', NUMBER + RED + 1],
  [COLOUR, 'b', NUMBER + BLUE],
  [TRIANGLE, 'color', COLOUR],
  [VERTEX, 'color', COLOUR],
  [VOLUME, 'color', COLOUR],
  [OBJECT, 'color', COLOUR],
  [MATERIAL, 'color', COLOUR],
  [MESH, 'vertices', VERTICES],
  [MESH, 'volume', VOLUME],
  [OBJECT, 'mesh', MESH],
  [INSTANCE, 'deltax', NUMBER + MOVE],
  [INSTANCE, 'deltay', NUMBER + MOVE + 1],
  [INSTANCE, 'deltaz', NUMBER + MOVE + 2],
  [INSTANCE, 'rx', NUMBER + TURN],
  [INSTANCE, 'ry', NUMBER + TURN + 1],
  [INSTANCE, 'rz', NUMBER + TURN + 2],
  [CONSTELLATION, 'instance', INSTANCE],
  [AMF, 'object', OBJECT],
  [AMF, 'material', MATERIAL],
  [AMF, 'constellation', CONSTELLATION],
  [OUTSIDE, 'amf', AMF],
]

/** The elements that are read inside each place: a name is looked for among these alone. An element that holds one number holds none. */
const INSIDE = byPlace(ELEMENTS, NUMBER)

/** How XML begins, after the mark of its bytes' order and blanks at the most. */
const BYTE_ORDER_MARK = [0xef, 0xbb, 0xbf]
const LESS = 0x3c

/** No colour: of a corner, a volume, an object or a material that the file gave none. */
const NONE = -1
/** A corner with no colour, among the colours of corners. */
const NO_COLOUR = 0xffffffff
/** From here on a triangle's colour is not one yet: the place, among the materials that are wanted, of the one that will give it. */
const WANTED = 0x20000
/** An object that says no id is known by a number that no id can be: an id has ten digits at the most. */
const UNNAMED = 1e10
const RADIANS = Math.PI / 180

/** How the name of a zip's entry ends where the entry is an AMF, in small letters. */
const ENDING = [0x2e, 0x61, 0x6d, 0x66]
const namesAmf = (name: Uint8Array): boolean => name.length >= ENDING.length && ENDING.every((byte, at) => small(name[name.length - ENDING.length + at]) === byte)

/** A colour of 24 bits as a triangle keeps it. */
const kept = (colour: number): number => packedColour((colour >> 16) & 255, (colour >> 8) & 255, colour & 255)

/** The model of an AMF, gathered while its XML is walked, and then stood. */
class Gathered extends Placed implements XmlListener {
  /** The elements that are open, the outermost first: what each is, or that it is not read. */
  private readonly open = new Int8Array(XML_LIMITS.depth)
  private depth = 0
  private readonly numbers = new Float64Array(NUMBERS)
  private readonly decimal = new Decimal()
  private readonly point: Triple = [0, 0, 0]
  private readonly transform = new Float64Array(TRANSFORM)
  /** What the element that began last says of itself: its id, the object it puts, or the material it is of; -1 where it says none. */
  private id = -1
  private unnamed = 0

  /** The colour of the triangle, the corner, the volume and the object that are open, as 24 bits. */
  private triangleColour = NONE
  private cornerColour = NONE
  private volumeColour = NONE
  private objectColour = NONE
  /** The colour of each corner that has one, by the corner's place among all corners: kept from the first corner that is coloured. */
  private readonly cornerColours = new Rows(1, (length) => new Uint32Array(length))

  /** The triangles told before the volume and before the object that are open, and the material and the object that the open volume and instance name. */
  private volumeFrom = 0
  private objectFrom = 0
  private volumeMaterial = -1
  private instanced = -1
  /** An element of an AMF has begun inside the outermost one: an object, a material or a constellation. */
  holdsElement = false

  /** Each material: its colour, and which one is open. */
  private readonly materials = new Names()
  private readonly materialColours: number[] = []
  private material = -1
  /** The materials that volumes wait for, each once: their ids, and at the end the colour each gave. */
  private readonly wanted = new Names()
  private readonly wantedIds: number[] = []
  private readonly learnt: number[] = []

  constructor() {
    super('not-amf')
  }

  begins(name: Held): boolean {
    const inside = this.place()
    // What holds a number holds no element: one in it leaves it no number, whatever stands before or after.
    if (inside >= NUMBER) this.numbers[inside - NUMBER] = Number.NaN
    const element = inside === UNREAD || inside >= NUMBER ? undefined : INSIDE[inside].find(([, word]) => is(name, word))
    // XML of another kind is no AMF, whatever lies inside it.
    if (inside === OUTSIDE && !element) return this.refuse('not-amf')
    if (element && inside !== OUTSIDE) this.holdsElement = true
    this.open[this.depth++] = element ? element[2] : UNREAD
    this.id = -1
    return true
  }

  attribute(name: Held, value: Held): boolean {
    const place = this.place()
    const says = place === VOLUME ? 'materialid' : place === INSTANCE ? 'objectid' : place === OBJECT || place === MATERIAL || place === CONSTELLATION ? 'id' : null
    if (says !== null && is(name, says)) this.id = wholeOf(value)
    return true
  }

  begun(): boolean {
    const place = this.place()
    if (place === OBJECT || place === CONSTELLATION) {
      this.objectColour = NONE
      this.objectFrom = this.trianglesTold
      return this.addObject(this.id >= 0 ? this.id : UNNAMED + this.unnamed++)
    }
    if (place === MATERIAL) return this.materialBegun()
    if (place === VOLUME) {
      this.volumeColour = NONE
      this.volumeFrom = this.trianglesTold
      this.volumeMaterial = this.id
    } else if (place === VERTEX) {
      this.numbers.fill(Number.NaN, X, Z + 1)
      this.cornerColour = NONE
    } else if (place === TRIANGLE) {
      this.numbers.fill(-1, FIRST, THIRD + 1)
      this.triangleColour = NONE
    } else if (place === COLOUR) this.numbers.fill(Number.NaN, RED, BLUE + 1)
    else if (place === INSTANCE) {
      this.numbers.fill(0, MOVE, NUMBERS)
      this.instanced = this.id
    }
    return true
  }

  holds(words: Held): boolean {
    const which = this.place() - NUMBER
    if (which >= 0) this.numbers[which] = which >= FIRST && which <= THIRD ? wholeOf(words) : this.numberOf(words)
    return true
  }

  ends(): boolean {
    const ended = this.open[--this.depth]
    if (ended === VERTEX) return this.cornerTold()
    if (ended === TRIANGLE) return this.addTriangle(this.numbers[FIRST], this.numbers[FIRST + 1], this.numbers[THIRD], this.triangleSaid())
    if (ended === VOLUME) return this.volumeEnded()
    if (ended === INSTANCE) return this.instanced >= 0 ? this.addPlacing(this.instanced, this.turnSaid(), false) : this.refuse('not-amf')
    if (ended === COLOUR) this.colourTold()
    else if (ended === OBJECT) this.objectEnded()
    return true
  }

  /** The model that the file places, standing on the lattice; or why there is none. */
  override stood(): FileRead {
    for (const id of this.wantedIds) {
      const material = this.materials.rowOf(id)
      this.learnt.push(material < 0 || this.materialColours[material] === NONE ? BARE : kept(this.materialColours[material]))
    }
    // An AMF has no build: it places every object and every constellation that no constellation holds.
    return this.placeUnheld() ? super.stood() : { ok: false, why: this.why ?? 'not-amf' }
  }

  /** A triangle that waited for its volume's material is in the colour that material gave, or bare. */
  protected override shade(colour: number): number {
    return colour >= WANTED ? this.learnt[colour - WANTED] : colour
  }

  /** What the innermost open element is; `OUTSIDE` where none is open. */
  private place(): number {
    return this.depth === 0 ? OUTSIDE : this.open[this.depth - 1]
  }

  /** The number that an element's words write; not a number where they are none. */
  private numberOf(words: Held): number {
    if (!words.whole) return Number.NaN
    this.decimal.begin()
    for (let at = 0; at < words.length; at++) if (!this.decimal.take(words.bytes[at])) return Number.NaN
    return this.decimal.value()
  }

  private cornerTold(): boolean {
    this.point[0] = this.numbers[X]
    this.point[1] = this.numbers[X + 1]
    this.point[2] = this.numbers[Z]
    if (!this.addCorner(this.point)) return false
    if (this.cornerColour === NONE) return true
    // The corners before the first coloured one have no colour: their places are filled once, when it comes.
    while (this.cornerColours.count < this.cornersTold - 1) this.cornerColoured(NO_COLOUR)
    this.cornerColoured(this.cornerColour)
    return true
  }

  private cornerColoured(colour: number): void {
    const at = this.cornerColours.add()
    this.cornerColours.block(this.cornerColours.count - 1)[at] = colour
  }

  /** The colour of the triangle that ends: its own, or else the mean of its three corners' where each has one; bare where it has neither. */
  private triangleSaid(): number {
    if (this.triangleColour !== NONE) return kept(this.triangleColour)
    const from = this.cornersTold - this.cornersOfObject
    const [a, b, c] = [FIRST, FIRST + 1, THIRD].map((which) => {
      const corner = from + this.numbers[which]
      return corner >= from && corner < this.cornerColours.count ? this.cornerColours.block(corner)[this.cornerColours.at(corner)] : NO_COLOUR
    })
    if (a === NO_COLOUR || b === NO_COLOUR || c === NO_COLOUR) return BARE
    const mean = (shift: number): number => Math.round((((a >> shift) & 255) + ((b >> shift) & 255) + ((c >> shift) & 255)) / 3)
    return packedColour(mean(16), mean(8), mean(0))
  }

  /** The colour that ends belongs to what it lies in. Three numbers from 0 to 1; no colour where one of them is no number. */
  private colourTold(): void {
    const part = (which: number): number => Math.round(255 * Math.min(1, Math.max(0, this.numbers[which])))
    // Each part is asked by itself: one too large to be written and one too far below nought are numbers, and their sum is none.
    const none = Number.isNaN(this.numbers[RED]) || Number.isNaN(this.numbers[RED + 1]) || Number.isNaN(this.numbers[BLUE])
    const colour = none ? NONE : (part(RED) << 16) | (part(RED + 1) << 8) | part(BLUE)
    const owner = this.place()
    if (owner === TRIANGLE) this.triangleColour = colour
    else if (owner === VERTEX) this.cornerColour = colour
    else if (owner === VOLUME) this.volumeColour = colour
    else if (owner === OBJECT) this.objectColour = colour
    else if (owner === MATERIAL && this.material >= 0) this.materialColours[this.material] = colour
  }

  private materialBegun(): boolean {
    this.material = -1
    // A material that says no id can be named by no volume.
    if (this.id < 0) return true
    if (this.materialColours.length === AMF_LIMITS.materials) return this.refuse('too-large')
    if (!this.materials.add(this.id, this.materialColours.length)) return this.refuse('not-amf')
    this.material = this.materialColours.push(NONE) - 1
    return true
  }

  /** The triangles of the volume that ends, where they have no colour yet, take the volume's; or wait for the material it names. A volume of no triangle waits for nothing. */
  private volumeEnded(): boolean {
    let colour = this.volumeColour === NONE ? BARE : kept(this.volumeColour)
    if (colour === BARE && this.volumeMaterial >= 0 && this.trianglesTold > this.volumeFrom) {
      let place = this.wanted.rowOf(this.volumeMaterial)
      if (place < 0) {
        if (this.wantedIds.length === AMF_LIMITS.materials) return this.refuse('too-large')
        place = this.wantedIds.push(this.volumeMaterial) - 1
        this.wanted.add(this.volumeMaterial, place)
      }
      colour = WANTED + place
    }
    if (colour !== BARE) this.repaint(this.volumeFrom, (now) => (now === BARE ? colour : now))
    return true
  }

  /** An object's colour stands before a material's: its triangles that have none of their own, their corners' or their volume's take it. */
  private objectEnded(): void {
    if (this.objectColour === NONE) return
    const colour = kept(this.objectColour)
    this.repaint(this.objectFrom, (now) => (now === BARE || now >= WANTED ? colour : now))
  }

  /** The twelve numbers of the instance that ends: turned about x, then about y, then about z, by degrees, and then moved. */
  private turnSaid(): Float64Array {
    const [sinX, sinY, sinZ] = [0, 1, 2].map((axis) => Math.sin(RADIANS * this.numbers[TURN + axis]))
    const [cosX, cosY, cosZ] = [0, 1, 2].map((axis) => Math.cos(RADIANS * this.numbers[TURN + axis]))
    // Where a step along x, along y and along z goes, a row each; then the move.
    this.transform.set([cosY * cosZ, cosY * sinZ, -sinY, sinX * sinY * cosZ - cosX * sinZ, sinX * sinY * sinZ + cosX * cosZ, sinX * cosY, cosX * sinY * cosZ + sinX * sinZ, cosX * sinY * sinZ - sinX * cosZ, cosX * cosY])
    this.transform.set(this.numbers.subarray(MOVE, MOVE + 3), 9)
    return this.transform
  }
}

/** What XML's outermost element is: an AMF's, or another's. */
class Outermost implements XmlListener {
  amf = false

  begins(name: Held): boolean {
    this.amf = is(name, 'amf')
    return false
  }

  attribute(): boolean {
    return true
  }

  begun(): boolean {
    return true
  }

  ends(): boolean {
    return true
  }
}

/**
 * Whether a file begins as an AMF does: XML whose outermost element is `amf`, or a zip whose first entry is named
 * as an AMF is. A zip is told by that entry alone, before its directory is asked for: one that holds more is this
 * reader's to refuse, because a zipped AMF is one file, and no other form's writer puts such a name first.
 */
export async function beginsAmf(file: Blob): Promise<boolean> {
  const first = await firstNameOf(file)
  if (first) return namesAmf(first)
  const head = new Uint8Array(await file.slice(0, AMF_LIMITS.headBytes).arrayBuffer())
  // XML begins with `<`: a file of another form that says `<amf` somewhere in its first bytes is not an AMF.
  let at = holdsWord(head, 0, BYTE_ORDER_MARK) ? BYTE_ORDER_MARK.length : 0
  while (at < head.length && (isBlank(head[at]) || isLineEnd(head[at]))) at++
  if (head[at] !== LESS) return false
  const outermost = new Outermost()
  new XmlWalk(outermost).take(head.subarray(at))
  return outermost.amf
}

/** Walks the one entry of a zip, which must be named as an AMF is. */
async function zipped(file: Blob, walk: XmlWalk): Promise<Unpacked> {
  const zip = await directoryOf(file)
  if (!zip.ok) return zip.why
  if (zip.entries.length !== 1 || !namesAmf(zip.entries[0].name)) return 'not-read'
  return unpack(file, zip.at, zip.entries[0], (bytes) => walk.take(bytes))
}

/** Walks a file that is the XML itself, a slice at a time: no more of it than is read of any model. */
async function plain(file: Blob, walk: XmlWalk): Promise<Unpacked> {
  if (file.size > MODEL_LIMITS.bytesRead) return 'too-large'
  for (let at = 0; at < file.size; at += SLICE_BYTES) {
    if (!walk.take(new Uint8Array(await file.slice(at, at + SLICE_BYTES).arrayBuffer()))) return 'stopped'
  }
  return 'whole'
}

/** Reads an AMF, plain or in a zip; a file that gives no model says why. `reading`: where it says that it is past the file's head; a caller that asks this reader alone hands it none. */
export async function readAmf(file: Blob, reading: Reading = { pastHead: false }): Promise<FileRead> {
  const model = new Gathered()
  const walk = new XmlWalk(model)
  const ended = (await firstNameOf(file)) ? await zipped(file, walk) : await plain(file, walk)
  const whole = ended === 'whole' && walk.whole()
  // An element of an AMF inside the outermost one makes the file an AMF, and so does XML that is whole, where its
  // outermost element ends past as many bytes as a binary STL begins with. In those a program may write anything,
  // `<amf` and a whole small AMF too, and a `<` before a letter may stand anywhere among an STL's numbers.
  reading.pastHead = model.holdsElement || (whole && walk.rootedBy() > STL_HEAD)
  // The walk stops where the model refuses what it is told, or where the bytes are not XML that is read.
  if (ended === 'stopped') return { ok: false, why: model.why ?? 'not-amf' }
  if (ended !== 'whole') return { ok: false, why: whyOfZip(ended, 'not-amf') }
  return whole ? model.stood() : { ok: false, why: 'not-amf' }
}

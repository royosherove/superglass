/**
 * THE MODEL THAT A FILE OF OBJECTS AND THEIR COPIES PLACES: what the readers of 3MF and of AMF gather while their
 * XML is walked, and how it is stood. Kept are the corners and the triangles of each object, the places where
 * objects are put (inside another object, or by the file's build) and a colour for each triangle: no more of them
 * than the bounds here and the bound of what a reader walks let a file say.
 *
 * THE TRIANGLES OF EVERYTHING THE BUILD PLACES ARE RECKONED BEFORE ONE COPY IS MADE: an object's own with those of
 * the objects it holds, each object once, so ten copies of ten copies are a multiplication and not a hundred
 * meshes. In the same reckoning every copy that places no triangle is dropped from the object that holds it, so
 * the laying meets none; and the objects that the laying would enter are reckoned as the triangles are, so its
 * work is counted before it is done. Only a count inside the bound of reading, entered through no more than twice
 * as many objects, is laid out, in two walks over what is kept: the box of every placed corner first, then every
 * corner onto the lattice of the stored form. Z is up.
 */
import { BARE as BARE_GREY } from './colour'
import type { ModelRefusal } from './index'
import { MODEL_LIMITS } from './limits'
import { standOf } from './stand'
import type { Triple } from './stand'
import type { FileRead } from './stored'
import type { ZipRefusal } from './zip'

export const PLACED_LIMITS = {
  /** Objects defined in one file. */
  objects: 1024,
  /** Objects that lie inside each other. */
  depth: 16,
  /** Places where an object is put, all counted together: each copy inside another object, and each thing the file places. So one thing that is placed holds 65,535 copies at the most. */
  placings: 65_536,
  /** Corners that are kept: an honest file of the most triangles that are read has fewer. */
  vertices: 3_000_000,
} as const

/** Rows a block: a list that grows is kept in blocks and never copied to make room. */
const BLOCK = 4096
/** A triangle that no colour was given: where the file is painted it has the one grey of a bare triangle (`BARE_GREY`). */
export const BARE = 0x10000
/** A placing that turns nothing and moves nothing. */
const AS_IT_IS = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
/** The numbers of a placing: three rows of three that turn, and the move. */
export const TRANSFORM = AS_IT_IS.length

/** Why a model has none where the zip it lies in gave nothing: `notRead` is the reader's own word for a file that is none it reads. */
export function whyOfZip(why: ZipRefusal, notRead: ModelRefusal): ModelRefusal {
  if (why === 'not-read') return notRead
  if (why === 'no-unpacker') return 'no-worker'
  return why === 'broken' ? 'failed' : why
}

/** Rows of numbers that only grow. */
export class Rows<Block extends Float32Array | Float64Array | Uint32Array> {
  count = 0
  private readonly blocks: Block[] = []
  private readonly wide: number
  private readonly make: (length: number) => Block

  constructor(wide: number, make: (length: number) => Block) {
    this.wide = wide
    this.make = make
  }

  /** Makes room for one more row and says where it begins in the block that `block` then gives for it. */
  add(): number {
    const at = this.at(this.count)
    if (at === 0) this.blocks.push(this.make(BLOCK * this.wide))
    return this.at(this.count++)
  }

  /** The block that holds a row, and where the row begins in it. */
  block(row: number): Block {
    return this.blocks[Math.floor(row / BLOCK)]
  }

  at(row: number): number {
    return (row % BLOCK) * this.wide
  }

  /** Writes one row over another. */
  move(from: number, to: number): void {
    const [source, target] = [this.block(from), this.block(to)]
    for (let n = 0; n < this.wide; n++) target[this.at(to) + n] = source[this.at(from) + n]
  }
}

/**
 * The whole numbers by which a file names its things, each with the row it names. They are kept in order, so one
 * is found in a few steps however many there are and however a file chose them.
 */
export class Names {
  private readonly ids: number[] = []
  private readonly rows: number[] = []

  /** Names a row; false where the name is taken. */
  add(id: number, row: number): boolean {
    const place = this.placeOf(id)
    if (this.ids[place] === id) return false
    this.ids.splice(place, 0, id)
    this.rows.splice(place, 0, row)
    return true
  }

  /** The row of a name; -1 where nothing bears it. */
  rowOf(id: number): number {
    const place = this.placeOf(id)
    return this.ids[place] === id ? this.rows[place] : -1
  }

  /** The first place whose name is not below this one. */
  private placeOf(id: number): number {
    let [low, high] = [0, this.ids.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (this.ids[middle] < id) low = middle + 1
      else high = middle
    }
    return low
  }
}

/** What a triangle of the build is laid by: a corner where the file puts it, and its triangle's colour. */
type Lay = (x: number, y: number, z: number, colour: number) => void

/** The model of a file, gathered while the file is walked, and then stood. A reader tells it what its file says. */
export class Placed {
  /** Why the file is refused, once it is. */
  why: ModelRefusal | null = null
  /** The object in hand: the one that was begun last. */
  protected object = -1
  /** What the reader says of a file that is none it reads. */
  private readonly notRead: ModelRefusal

  /** x, y and z of every corner, of all objects. */
  private readonly vertices = new Rows(3, (length) => new Float32Array(length))
  /** The three corners of every triangle, as rows of `vertices`, and its colour. */
  private readonly triangles = new Rows(4, (length) => new Uint32Array(length))
  /** Every placing: the number by which the object put there is known, then its twelve numbers. */
  private readonly placings = new Rows(1 + TRANSFORM, (length) => new Float64Array(length))
  /** The rows of `placings` that are the build's items. */
  private readonly items: number[] = []

  /** Each object: the number it is known by, and where its corners, triangles and components begin and how many there are. */
  private readonly objects = new Names()
  private readonly knownAs: number[] = []
  private readonly firstVertex: number[] = []
  private readonly vertexCount: number[] = []
  private readonly firstTriangle: number[] = []
  private readonly triangleCount: number[] = []
  private readonly firstComponent: number[] = []
  private readonly componentCount: number[] = []

  /** The triangles an object places, its components' with its own, and how deep objects lie under it; -1 until it is reckoned. */
  private readonly placed: number[] = []
  /** The objects the laying enters for an object: itself, and those of every copy it holds. */
  private readonly entered: number[] = []
  private readonly below: number[] = []
  /** The turn of each object on the way from a build item to the one being laid: twelve numbers a level. */
  private readonly turns = new Float64Array(TRANSFORM * (PLACED_LIMITS.depth + 1))

  constructor(notRead: ModelRefusal) {
    this.notRead = notRead
  }

  /** The model that the build places, standing on the lattice; or why there is none. */
  stood(): FileRead {
    let [total, entered] = [0, 0]
    for (const item of this.items) {
      const object = this.objectOf(item)
      if (object < 0 || !this.reckon(object, 1)) return { ok: false, why: this.notRead }
      total += this.placed[object]
      if (this.placed[object] > 0) entered += this.entered[object]
    }
    if (total === 0) return { ok: false, why: 'empty' }
    if (total > MODEL_LIMITS.trianglesRead) return Number.isSafeInteger(total) ? { ok: false, why: 'too-many', had: total } : { ok: false, why: 'too-many' }
    // Copies that each lead to a triangle enter fewer objects than twice their triangles, unless objects that hold one copy and no triangle lie in a chain: a file that buries its triangles so is not laid.
    if (entered > 2 * MODEL_LIMITS.trianglesRead) return { ok: false, why: 'too-many' }

    const low: Triple = [Infinity, Infinity, Infinity]
    const high: Triple = [-Infinity, -Infinity, -Infinity]
    let finite = true
    let painted = false
    this.eachPlaced((x, y, z, colour) => {
      if (x < low[0]) low[0] = x
      if (x > high[0]) high[0] = x
      if (y < low[1]) low[1] = y
      if (y > high[1]) high[1] = y
      if (z < low[2]) low[2] = z
      if (z > high[2]) high[2] = z
      if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) finite = false
      if (colour !== BARE) painted = true
    })
    if (!finite) return { ok: false, why: 'not-finite' }
    const stand = standOf(low, high, 'z')
    if (!stand) return { ok: false, why: 'empty' }

    const corners = new Uint16Array(9 * total)
    const colours = painted ? new Uint16Array(total) : undefined
    let at = 0
    this.eachPlaced((x, y, z, colour) => {
      stand.lay(x, y, z, corners, at)
      // A triangle that a painted file leaves bare is one grey.
      if (colours && at % 9 === 0) colours[at / 9] = colour === BARE ? BARE_GREY : colour
      at += 3
    })
    return { ok: true, model: colours ? { corners, box: stand.box, had: total, colours } : { corners, box: stand.box, had: total } }
  }

  protected refuse(why: ModelRefusal): boolean {
    this.why = why
    return false
  }

  /** How many corners and how many triangles have been told so far, of all objects. */
  protected get cornersTold(): number {
    return this.vertices.count
  }

  protected get trianglesTold(): number {
    return this.triangles.count
  }

  /** The corners of the object in hand that have been told. */
  protected get cornersOfObject(): number {
    return this.vertexCount[this.object]
  }

  /** A new object, known among all that the file has by this number: it is the object in hand from here on. */
  protected addObject(name: number): boolean {
    if (this.placed.length === PLACED_LIMITS.objects) return this.refuse('too-large')
    this.object = this.placed.length
    if (!this.objects.add(name, this.object)) return this.refuse(this.notRead)
    this.knownAs.push(name)
    this.firstVertex.push(this.vertices.count)
    this.vertexCount.push(0)
    this.firstTriangle.push(this.triangles.count)
    this.triangleCount.push(0)
    this.firstComponent.push(this.placings.count)
    this.componentCount.push(0)
    this.placed.push(-1)
    this.entered.push(1)
    this.below.push(0)
    return true
  }

  /** A corner of the object in hand. */
  protected addCorner(point: Triple): boolean {
    const [x, y, z] = point
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) return this.refuse('not-finite')
    if (this.vertices.count === PLACED_LIMITS.vertices) return this.refuse('too-large')
    const at = this.vertices.add()
    this.vertices.block(this.vertices.count - 1).set(point, at)
    this.vertexCount[this.object]++
    return true
  }

  /** A triangle of the object in hand, in this colour: each of its corners must be one of the object's own, told before it. A corner the file did not say is below nought. */
  protected addTriangle(first: number, second: number, third: number, colour: number): boolean {
    const corners = this.vertexCount[this.object]
    for (const corner of [first, second, third]) if (!(corner >= 0 && corner < corners)) return this.refuse(this.notRead)
    if (this.triangles.count === MODEL_LIMITS.trianglesRead) return this.refuse('too-many')
    const at = this.triangles.add()
    const block = this.triangles.block(this.triangles.count - 1)
    const from = this.firstVertex[this.object]
    block[at] = from + first
    block[at + 1] = from + second
    block[at + 2] = from + third
    block[at + 3] = colour
    this.triangleCount[this.object]++
    return true
  }

  /** An object is put somewhere: by the file's build, or inside the object in hand. `transform`: its twelve numbers; null where it is put as it is. */
  protected addPlacing(name: number, transform: ArrayLike<number> | null, item: boolean): boolean {
    if (this.placings.count === PLACED_LIMITS.placings) return this.refuse('too-large')
    const at = this.placings.add()
    const block = this.placings.block(this.placings.count - 1)
    block[at] = name
    block.set(transform ?? AS_IT_IS, at + 1)
    if (item) this.items.push(this.placings.count - 1)
    else this.componentCount[this.object]++
    return true
  }

  /** For a file that has no build of its own: every object that no other holds is put as it is, each a placing more. */
  protected placeUnheld(): boolean {
    const held = new Uint8Array(this.placed.length)
    for (let placing = 0; placing < this.placings.count; placing++) {
      const object = this.objectOf(placing)
      if (object >= 0) held[object] = 1
    }
    for (let object = 0; object < held.length; object++) if (held[object] === 0 && !this.addPlacing(this.knownAs[object], null, true)) return false
    return true
  }

  /** Gives every triangle told since `from` the colour that `change` makes of its own. */
  protected repaint(from: number, change: (colour: number) => number): void {
    for (let triangle = from; triangle < this.triangles.count; triangle++) {
      const block = this.triangles.block(triangle)
      const at = this.triangles.at(triangle) + 3
      block[at] = change(block[at])
    }
  }

  /** The colour a triangle is laid in, of the one it was told with: a reader that learns a colour after its triangle says here what it has learnt. */
  protected shade(colour: number): number {
    return colour
  }

  /** The object that a placing puts; -1 where the file has none of that id. */
  private objectOf(placing: number): number {
    return this.objects.rowOf(this.placings.block(placing)[this.placings.at(placing)])
  }

  /**
   * Reckons the triangles an object places, once an object, by arithmetic alone. False where an object it holds
   * is not there, or where objects lie deeper in each other than is read: an object that holds itself ends so.
   *
   * The components that place no triangle are dropped from the object here, this once: what is left of its
   * components each leads to a triangle, so however often the object is laid, no step of the laying is for nothing.
   */
  private reckon(object: number, depth: number): boolean {
    if (depth > PLACED_LIMITS.depth) return false
    if (this.placed[object] >= 0) return depth + this.below[object] <= PLACED_LIMITS.depth
    let [sum, below, kept, entered] = [this.triangleCount[object], 0, 0, 1]
    const first = this.firstComponent[object]
    for (let placing = first; placing < first + this.componentCount[object]; placing++) {
      const held = this.objectOf(placing)
      if (held < 0 || !this.reckon(held, depth + 1)) return false
      if (this.placed[held] === 0) continue
      sum += this.placed[held]
      entered += this.entered[held]
      below = Math.max(below, 1 + this.below[held])
      this.placings.move(placing, first + kept++)
    }
    this.placed[object] = sum
    this.entered[object] = entered
    this.below[object] = below
    this.componentCount[object] = kept
    return true
  }

  /** Every triangle the build places, in the build's order: three corners each, where the file puts them. An item that places no triangle is passed by. */
  private eachPlaced(lay: Lay): void {
    for (const item of this.items) {
      const object = this.objectOf(item)
      if (this.placed[object] === 0) continue
      this.turns.set(this.placings.block(item).subarray(this.placings.at(item) + 1, this.placings.at(item) + 1 + TRANSFORM))
      this.layObject(object, 0, lay)
    }
  }

  /** Lays an object's own triangles by the turn of its level, then the objects it holds, each by its own turn after this one. Every object that comes here places a triangle: the reckoning dropped the others. */
  private layObject(object: number, level: number, lay: Lay): void {
    const turn = this.turns.subarray(TRANSFORM * level, TRANSFORM * level + TRANSFORM)
    const first = this.firstTriangle[object]
    for (let triangle = first; triangle < first + this.triangleCount[object]; triangle++) {
      const corners = this.triangles.block(triangle)
      const at = this.triangles.at(triangle)
      const colour = this.shade(corners[at + 3])
      for (let corner = 0; corner < 3; corner++) {
        const vertex = corners[at + corner]
        const from = this.vertices.block(vertex)
        const [x, y, z] = [from[this.vertices.at(vertex)], from[this.vertices.at(vertex) + 1], from[this.vertices.at(vertex) + 2]]
        // Rounded to 32 bits, as a corner of any file is: one that a turn has made too large is then not finite.
        lay(Math.fround(x * turn[0] + y * turn[3] + z * turn[6] + turn[9]), Math.fround(x * turn[1] + y * turn[4] + z * turn[7] + turn[10]), Math.fround(x * turn[2] + y * turn[5] + z * turn[8] + turn[11]), colour)
      }
    }
    const next = this.turns.subarray(TRANSFORM * (level + 1), TRANSFORM * (level + 2))
    const firstHeld = this.firstComponent[object]
    for (let placing = firstHeld; placing < firstHeld + this.componentCount[object]; placing++) {
      const own = this.placings.block(placing)
      const at = this.placings.at(placing) + 1
      // The held object's turn first, then this one's: four rows of three, the last of them the move.
      for (let row = 0; row < 4; row++) {
        for (let column = 0; column < 3; column++) {
          next[3 * row + column] = own[at + 3 * row] * turn[column] + own[at + 3 * row + 1] * turn[3 + column] + own[at + 3 * row + 2] * turn[6 + column] + (row === 3 ? turn[9 + column] : 0)
        }
      }
      this.layObject(this.objectOf(placing), level + 1, lay)
    }
  }
}


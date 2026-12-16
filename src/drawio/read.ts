import { is, XML_LIMITS } from '../solid/model/xml'
import type { Held, XmlListener } from '../solid/model/xml'
import { FIRST_ELEMENT } from './firstElement'
import { emptyTally } from './kinds'
import { DRAWIO_LIMITS } from './limits'
import { numberOf } from './number'
import { NO_STYLE, styleOf } from './style'
import type { Style } from './style'

/** A cell of the file as it was read. */
export interface Cell {
  /** The id that other cells name it by: empty where the file gives none that is kept. */
  id: string
  /** The id of its parent: null where the cell names none, empty where what it names is not kept. */
  parent: string | null
  source: string
  target: string
  vertex: boolean
  edge: boolean
  hidden: boolean
  /** The label as it is written. */
  value: string
  style: Style
  /** The numbers of its geometry: NaN where one is no number. A place that is not written is 0. */
  x: number
  y: number
  width: number
  height: number
  /** Its geometry holds a list of points. */
  bends: boolean
}

const newCell = (): Cell => ({
  id: '',
  parent: null,
  source: '',
  target: '',
  vertex: false,
  edge: false,
  hidden: false,
  value: '',
  style: NO_STYLE,
  x: 0,
  y: 0,
  width: Number.NaN,
  height: Number.NaN,
  bends: false,
})

/** Where an open element lies: what its attributes and the elements in it are read as. */
const OUTSIDE = 0
const FILE = 1
const PAGE = 2
const MODEL = 3
const ROOT = 4
const CELL = 5
const GEOMETRY = 6
const NOT_READ = 7

const UTF8 = new TextDecoder('utf-8', { fatal: true })

/** How many bytes of a value that was cut are whole characters: a character that the cut parted is left off. */
function wholeCharacters({ bytes, length }: Held): number {
  let first = length - 1
  while (first > 0 && length - first < 4 && (bytes[first] & 0xc0) === 0x80) first--
  const lead = bytes[first]
  const needs = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1
  return length - first < needs ? first : length
}

/** The text of a value in hand, up to its last whole character where it was cut; null where its bytes are no UTF-8. */
function textOf(value: Held): string | null {
  try {
    return UTF8.decode(value.bytes.subarray(0, value.whole || value.length === 0 ? value.length : wholeCharacters(value)))
  } catch {
    return null
  }
}

/**
 * WHO LISTENS TO THE WALK OF A draw.io FILE. Of the file's first page it keeps the cells, so many of each kind
 * at the most, and counts the rest, so that what it holds is bounded by those figures and not by the file. What it
 * does not read is counted. The ids of the file live in `byId` and nowhere else.
 */
export class Reading implements XmlListener {
  /** The cells that are kept, in the order of the file. */
  readonly cells: Cell[] = []
  readonly byId = new Map<string, Cell>()
  readonly tally = emptyTally()
  /** The cell that has no parent, which the layers lie under. */
  first: Cell | null = null
  /** The pages of the file. */
  pages = 0
  /** The cells that are connectors, and the cells that are none and have a parent, the first layer aside: all of them, kept or not. */
  connectors = 0
  others = 0
  /** The first element is one that a draw.io file begins with. */
  began = false
  /** The first page holds words and no cells: it is in the compressed form. */
  compressed = false

  private readonly places = new Uint8Array(XML_LIMITS.depth)
  private depth = 0
  private cell = newCell()
  private paged = false
  private layered = false

  begins(name: Held): boolean {
    const place = this.placeOf(name, this.depth === 0 ? OUTSIDE : this.places[this.depth - 1])
    if (place === OUTSIDE) return false
    this.places[this.depth++] = place
    return true
  }

  attribute(name: Held, value: Held): boolean {
    const place = this.places[this.depth - 1]
    if (place === CELL) this.ofCell(name, value)
    else if (place === GEOMETRY) this.ofGeometry(name, value)
    return true
  }

  begun(): boolean {
    return true
  }

  ends(): boolean {
    if (this.places[--this.depth] === CELL) this.keep(this.cell)
    return true
  }

  /** Words stand in an element that ends: in the first page where no cells came, they are the page in its compressed form. */
  holds(): boolean {
    this.compressed = this.places[this.depth - 1] === PAGE && !this.paged
    return !this.compressed
  }

  /** What an element that begins is read as, by where it lies; OUTSIDE where the file is no draw.io file. */
  private placeOf(name: Held, inside: number): number {
    switch (inside) {
      case OUTSIDE:
        this.began = is(name, FIRST_ELEMENT.file) || is(name, FIRST_ELEMENT.page)
        if (!this.began) return OUTSIDE
        return is(name, FIRST_ELEMENT.file) ? FILE : this.page()
      case FILE:
        if (!is(name, 'diagram')) return this.notRead()
        // The first page is read; the others are counted as pages and looked at no further.
        return ++this.pages === 1 ? PAGE : NOT_READ
      case PAGE:
        return is(name, FIRST_ELEMENT.page) && !this.paged ? this.page() : this.notRead()
      case MODEL:
        return is(name, 'root') ? ROOT : this.notRead()
      case ROOT:
        if (!is(name, 'mxCell')) return this.notRead()
        this.cell = newCell()
        return CELL
      case CELL:
        return is(name, 'mxGeometry') ? GEOMETRY : this.notRead()
      case GEOMETRY:
        if (is(name, 'Array')) this.cell.bends = true
        return NOT_READ
      default:
        return NOT_READ
    }
  }

  /** The cells of the one page that is read begin. A page that is the whole file is the file's one page. */
  private page(): number {
    this.paged = true
    this.pages ||= 1
    return MODEL
  }

  /** An element that is not read, with all that it holds: counted once. */
  private notRead(): number {
    this.tally.notRead++
    return NOT_READ
  }

  private ofCell(name: Held, value: Held): void {
    const cell = this.cell
    if (is(name, 'id')) cell.id = this.named(value, true)
    else if (is(name, 'parent')) cell.parent = this.named(value, false)
    else if (is(name, 'source')) cell.source = this.named(value, false)
    else if (is(name, 'target')) cell.target = this.named(value, false)
    else if (is(name, 'value')) cell.value = this.read(value)
    else if (is(name, 'style')) cell.style = styleOf(this.read(value), value.whole)
    else if (is(name, 'vertex')) cell.vertex = is(value, '1')
    else if (is(name, 'edge')) cell.edge = is(value, '1')
    else if (is(name, 'visible')) cell.hidden = is(value, '0')
  }

  private ofGeometry(name: Held, value: Held): void {
    const cell = this.cell
    if (is(name, 'x')) cell.x = numberOf(value)
    else if (is(name, 'y')) cell.y = numberOf(value)
    else if (is(name, 'width')) cell.width = numberOf(value)
    else if (is(name, 'height')) cell.height = numberOf(value)
  }

  /** A label or a style: what was handed of it. One that is not whole is counted; one whose bytes are no UTF-8 is not read, and counted. */
  private read(value: Held): string {
    const text = textOf(value)
    if (text === null || !value.whole) this.tally.notRead++
    return text ?? ''
  }

  /** An id as a cell is named by it: nothing where it is not whole, longer than an id is kept, or no UTF-8. `own`: the cell's own id, which is then counted. */
  private named(value: Held, own: boolean): string {
    const id = value.whole && value.length <= DRAWIO_LIMITS.idBytes ? textOf(value) : null
    if (id === null && own) this.tally.notRead++
    return id ?? ''
  }

  /** A cell has ended: it is kept while there is room for its kind, and counted either way. A second cell with one id, or with no parent, is not read. */
  private keep(cell: Cell): void {
    if (cell.edge) {
      if (++this.connectors > DRAWIO_LIMITS.ofEach) return
    } else if (cell.parent === null) {
      if (this.first) {
        this.tally.notRead++
        return
      }
      this.first = cell
    } else if (!this.isTheFirstLayer(cell) && ++this.others > DRAWIO_LIMITS.ofEach) return
    if (cell.id !== '') {
      if (this.byId.has(cell.id)) {
        this.tally.notRead++
        return
      }
      this.byId.set(cell.id, cell)
    }
    this.cells.push(cell)
  }

  /** The first cell under the first cell that is no shape: the one layer that every file has, which does not count against the bound. */
  private isTheFirstLayer(cell: Cell): boolean {
    if (this.layered || cell.vertex || !this.first || this.first.id === '' || cell.parent !== this.first.id) return false
    this.layered = true
    return true
  }
}

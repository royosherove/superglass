import { is, XML_LIMITS } from '../solid/model/xml'
import type { Held, XmlListener } from '../solid/model/xml'
import { FIRST_ELEMENT } from './firstElement'
import { cutTo } from '../model/line'
import { emptyTally } from './kinds'
import type { Tally } from './kinds'
import { labelOf, newTable } from './label'
import type { TableRead } from './label'
import { DRAWIO_LIMITS } from './limits'
import { numberOf } from './number'
import { holdsAPlaceholder, withValues } from './placeholders'
import { NO_STYLE, styleOf } from './style'
import type { Style } from './style'

/** A point of a geometry by the numbers of the file: NaN where one is no number. A number that is not written is 0. */
export interface Point {
  x: number
  y: number
}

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
  /** The label as a diagram keeps it, once the cell has ended. */
  value: string
  /** What the reading of its label says of its table rows, not yet cut: of a text whose label is whole and holds a cell of a table. */
  table?: TableRead
  style: Style
  /** The numbers of its geometry: NaN where one is no number. A place that is not written is 0. */
  x: number
  y: number
  width: number
  height: number
  /** Its geometry holds a list of points. */
  bends: boolean
  /** The points that its geometry names as where its start and its end lie, which a connector has for an end that is tied to no shape: null where it names none. */
  sourceAt: Point | null
  targetAt: Point | null
}

/** A stretch of the bytes of a file: from one byte up to another, which is not of it. */
export interface Span {
  from: number
  to: number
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
  sourceAt: null,
  targetAt: null,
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
const WRAPPER = 8
const POINT = 9

/** What a geometry names a point of its own as, where the point is an end of a connector, by the end of the cell that it is. */
const ENDS = [
  ['sourcePoint', 'sourceAt'],
  ['targetPoint', 'targetAt'],
] as const

const CELL_ELEMENT = 'mxCell'

/** The elements that hold one cell which carries a link or details: the id and the label of that cell are theirs. */
const WRAPPERS = ['UserObject', 'object']

const UTF8 = new TextDecoder('utf-8', { fatal: true })

/** How many of the first `length` bytes of a value that was cut there are whole characters: a character that the cut parted is left off. */
function wholeCharacters(bytes: Uint8Array, length: number): number {
  let first = length - 1
  while (first > 0 && length - first < 4 && (bytes[first] & 0xc0) === 0x80) first--
  const lead = bytes[first]
  const needs = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1
  return length - first < needs ? first : length
}

/** The text of a value in hand, of its first `most` bytes where it has more, up to the last whole character where it goes on or was cut; null where its bytes are no UTF-8. */
function textOf({ bytes, length, whole }: Held, most = length): string | null {
  const kept = Math.min(length, most)
  try {
    return UTF8.decode(bytes.subarray(0, (whole && kept === length) || kept === 0 ? kept : wholeCharacters(bytes, kept)))
  } catch {
    return null
  }
}

/** A label, a style or a value as far as it is read. `whole`: all of it was read, and nothing of it was cut or lost. */
export interface Read {
  text: string
  whole: boolean
}

/** The name under which draw.io keeps, on the wrapper of a picture, the Mermaid text that it drew the picture of. */
const MERMAID = 'mermaidData'

/**
 * The Mermaid text that a value keeps: the value is JSON, and the text stands under `data`. Nothing where the
 * walk did not hand the value whole, which is asked before a byte of it is read; where its bytes are no UTF-8
 * or no JSON; and where no text stands there. What is read is data: nothing of it is run or looked up.
 */
function mermaidOf(value: Held): string | null {
  const written = value.whole ? textOf(value) : null
  if (written === null) return null
  try {
    const kept: unknown = JSON.parse(written)
    const text = typeof kept === 'object' && kept !== null && Object.hasOwn(kept, 'data') ? (kept as { data: unknown }).data : undefined
    return typeof text === 'string' ? text : null
  } catch {
    return null
  }
}

/** A Mermaid text that a cell of a page carries, and that cell. */
export interface MermaidKept {
  cell: Cell
  text: string
}

const NOTHING_READ: Read = { text: '', whole: true }

/** What is read of a label or a style: its first `most` bytes at the most, back to a whole character; nothing where its bytes are no UTF-8. */
function readOf(value: Held, most: number): Read {
  const text = textOf(value, most)
  return { text: text ?? '', whole: value.whole && value.length <= most && text !== null }
}

/** A value of a wrapper as it was handed, kept for the labels that name it. `shown`: the label of its own cell does. */
interface Value extends Held {
  shown: boolean
}

/** The values of one wrapper by their names. */
type Values = Map<string, Value>

/** A page in the compressed form that waits to be unpacked: its number, its name as written, where its words stand, and what was counted of it. */
export interface Waiting {
  number: number
  name: string
  packed: Span | 'parted'
  tally: Tally
}

/**
 * WHO LISTENS TO THE WALK OF A draw.io FILE. It keeps the cells of ONE page at a time, and says `ended` when that
 * page is whole: whoever hears it takes what it needs of the page before the next begins. Of the pages of a file
 * together it keeps so many cells of each kind at the most, and counts the rest, so that what it holds is bounded
 * by those figures and not by the file; the pages after the most that are read are counted and looked at no
 * further. What it does not read is counted. The ids of a page live in `byId` and nowhere else. The values of
 * the wrappers of a page are held as bytes, and read only where a label names one between percent signs.
 */
export class Reading implements XmlListener {
  /** The cells of the page in hand that are kept, in the order of the file. */
  cells: Cell[] = []
  byId = new Map<string, Cell>()
  tally = emptyTally()
  /** The cell that has no parent, which the layers lie under. */
  first: Cell | null = null
  /** The pages of the file. */
  pages = 0
  /** The number of the page in hand, from 1, and its name as the file writes it. */
  number = 0
  name = ''
  /**
   * The cells that are connectors, and the cells that are none and have a parent, the first layer of each page
   * aside: all of them, kept or not, of the page in hand and of every page before it that was taken.
   */
  connectors = 0
  others = 0
  /** The first element is one that a draw.io file begins with. */
  began = false
  /**
   * The page in hand holds words and no cells: it is in the compressed form, and its words stand in these bytes
   * of the file. `'parted'`: something stands between its words, and they are not read.
   */
  packed: Span | 'parted' | null = null

  private readonly places = new Uint8Array(XML_LIMITS.depth)
  private depth = 0
  private cell = newCell()
  /** The point in hand of the geometry of that cell, and which end of the cell it is: null where it is none. */
  private point: Point = { x: 0, y: 0 }
  private end: (typeof ENDS)[number][1] | null = null
  /** The label of the cell in hand as it was read. */
  private label = NOTHING_READ
  /** The characters that the labels of the cells to come may still keep: none once a label was cut to them. */
  private room: number = DRAWIO_LIMITS.labelCharactersInAll
  private paged = false
  /** Where the text of the page in hand stands in the file, while the page has no cells, and whether something parts it. */
  private text: Span | null = null
  private parted = false
  /** What a page unpacks to is being read. */
  private unpacking = false
  private layered = false
  /** A page is in hand that `ended` was not said of. */
  private inHand = false
  /** What was counted of each kind of cell when the page in hand began. */
  private connectorsBefore = 0
  private othersBefore = 0
  /** Of the wrapper in hand: its cell has begun, it has an attribute beside its id and its label, and what was counted as not read when it began. */
  private celled = false
  private readonly ended: () => void
  private detailed = false
  private countedBefore = 0
  /** Of the wrapper in hand: it says that its label is written with placeholders, and the values that it holds. */
  private replaces = false
  private own: Values | null = null
  /** The values of the cells of the page in hand that are kept, and the bytes that may still be held of the page. */
  private values = new Map<Cell, Values>()
  private valueRoom: number = DRAWIO_LIMITS.valueBytesOfAPage
  /** The placeholders of the labels to come that a value may still be looked up for. */
  private lookUps: number = DRAWIO_LIMITS.placeholders
  /** The bytes of values that the labels to come may still be filled with. */
  private shownRoom: number = DRAWIO_LIMITS.valueBytesShown

  /** @param ended said of each page of the file as it is whole, while it is in hand: of a page in the compressed form too, whose cells are not read yet. */
  constructor(ended: () => void) {
    this.ended = ended
  }

  /**
   * The Mermaid texts that the cells of the page in hand carry, each with its cell, in the order of the file. They
   * are read here, of the values that the page holds as bytes: so of the cells that are kept, and within what a
   * page may hold.
   */
  mermaidTexts(): MermaidKept[] {
    const texts: MermaidKept[] = []
    for (const [cell, values] of this.values) {
      const kept = values.get(MERMAID)
      const text = kept ? mermaidOf(kept) : null
      if (text !== null) texts.push({ cell, text })
    }
    return texts
  }

  begins(name: Held): boolean {
    const place = this.placeOf(name, this.depth === 0 ? OUTSIDE : this.places[this.depth - 1])
    if (place === OUTSIDE) return false
    this.places[this.depth++] = place
    return true
  }

  attribute(name: Held, value: Held): boolean {
    const place = this.places[this.depth - 1]
    if (place === CELL) this.ofCell(name, value)
    else if (place === WRAPPER) this.ofWrapper(name, value)
    else if (place === GEOMETRY) this.ofGeometry(name, value)
    else if (place === POINT) this.ofPoint(name, value)
    else if (place === PAGE && is(name, 'name')) this.name = readOf(value, DRAWIO_LIMITS.labelBytes).text
    return true
  }

  begun(): boolean {
    return true
  }

  /** A cell that ends is kept; the link and the details of its wrapper that its label does not show are counted once where it is. A wrapper that ends with no cell is counted, unless something of it was. */
  ends(): boolean {
    const place = this.places[--this.depth]
    if (place === CELL) {
      if (this.keep(this.cell) && (this.detailed || this.holdsMoreThanShown())) this.tally.links++
    } else if (place === WRAPPER && !this.celled && this.tally.notRead === this.countedBefore) this.tally.notRead++
    // A point that is an end of its cell is kept: of two for one end the last holds, so a cell holds two at the most.
    else if (place === POINT && this.end) this.cell[this.end] = this.point
    return true
  }

  /** Words stand in an element that ends: in a page where no cells came, they are the page in its compressed form; in a cell they are not read, and counted. */
  holds(): boolean {
    const place = this.places[this.depth - 1]
    if (place === PAGE && !this.paged) this.packed = this.parted ? 'parted' : this.text
    if (place === CELL) this.tally.notRead++
    return true
  }

  /** Text of the page in hand, while it has no cells: where it stands is kept as one stretch of the file. */
  stands(from: number, to: number): void {
    if (this.depth === 0 || this.places[this.depth - 1] !== PAGE || this.paged) return
    if (this.text === null) this.text = { from, to }
    else if (this.text.to === from) this.text.to = to
    else this.parted = true
  }

  /** The file has ended: its last page is whole. */
  fileEnds(): void {
    this.pageEnds()
  }

  /** The page in hand as one that waits to be unpacked. */
  waits(packed: Span | 'parted'): Waiting {
    return { number: this.number, name: this.name, packed, tally: this.tally }
  }

  /** What a page that waited unpacks to is read next, by a walk of its own: it is that page, in hand again, and never a file with pages of its own. */
  unpacks({ number, name, tally }: Waiting): void {
    this.unpacking = true
    // The walk of a page that ended in its middle left its elements open: this page begins outside them all.
    this.depth = 0
    this.begin(number)
    this.name = name
    this.tally = tally
  }

  /**
   * The page in hand is not taken: its cells do not count against what the pages of the file may hold together.
   * The placeholders that were looked up for it and the values that its labels were filled with still count: both
   * bound the work of the reading, which a page that is not taken has had like any other.
   */
  givesBack(): void {
    this.connectors = this.connectorsBefore
    this.others = this.othersBefore
  }

  /**
   * The page in hand is taken as so many shapes and connectors in place of its cells, as a page is whose table
   * makes it: whether the pages of the file may hold them together. Where they may, they are what the page counts.
   */
  takenAs(shapes: number, connectors: number): boolean {
    if (this.othersBefore + shapes > DRAWIO_LIMITS.ofEach || this.connectorsBefore + connectors > DRAWIO_LIMITS.ofEach) return false
    this.others = this.othersBefore + shapes
    this.connectors = this.connectorsBefore + connectors
    return true
  }

  /** A page begins: nothing is in hand of the one before it. */
  private begin(number: number): void {
    this.cells = []
    this.byId = new Map()
    this.values = new Map()
    this.valueRoom = DRAWIO_LIMITS.valueBytesOfAPage
    this.first = null
    this.number = number
    this.name = ''
    this.packed = null
    this.paged = false
    this.text = null
    this.parted = false
    this.layered = false
    this.inHand = true
    this.connectorsBefore = this.connectors
    this.othersBefore = this.others
  }

  /** The page in hand, where there is one, is whole: said once, and what was counted of it is no longer in hand. */
  private pageEnds(): void {
    if (!this.inHand) return
    this.inHand = false
    this.ended()
    this.tally = emptyTally()
  }

  /** What an element that begins is read as, by where it lies; OUTSIDE where the file is no draw.io file. */
  private placeOf(name: Held, inside: number): number {
    switch (inside) {
      case OUTSIDE: {
        const file = !this.unpacking && is(name, FIRST_ELEMENT.file)
        const began = file || is(name, FIRST_ELEMENT.page)
        if (!this.unpacking) this.began = began
        if (!began) return OUTSIDE
        return file ? FILE : this.page()
      }
      case FILE:
        if (!is(name, 'diagram')) return this.notRead()
        this.pageEnds()
        // The pages after the most that are read are counted as pages and looked at no further.
        if (++this.pages > DRAWIO_LIMITS.pages) return NOT_READ
        this.begin(this.pages)
        return PAGE
      case PAGE:
        return is(name, FIRST_ELEMENT.page) && !this.paged ? this.page() : this.notRead()
      case MODEL:
        return is(name, 'root') ? ROOT : this.notRead()
      case ROOT: {
        const wrapper = WRAPPERS.some((one) => is(name, one))
        if (!wrapper && !is(name, CELL_ELEMENT)) return this.notRead()
        this.cell = newCell()
        this.label = NOTHING_READ
        this.celled = false
        this.detailed = false
        this.replaces = false
        this.own = null
        this.countedBefore = this.tally.notRead
        return wrapper ? WRAPPER : CELL
      }
      case WRAPPER:
        // A wrapper holds one cell: a second one, and any other element, is not read.
        if (this.celled || !is(name, CELL_ELEMENT)) return this.notRead()
        this.celled = true
        return CELL
      case CELL:
        return is(name, 'mxGeometry') ? GEOMETRY : this.notRead()
      case GEOMETRY:
        if (is(name, 'Array')) this.cell.bends = true
        if (!is(name, 'mxPoint')) return NOT_READ
        this.point = { x: 0, y: 0 }
        this.end = null
        return POINT
      default:
        return NOT_READ
    }
  }

  /** The cells of the page in hand begin. A page that is the whole file is the file's one page. */
  private page(): number {
    if (this.pages === 0) this.begin(++this.pages)
    this.paged = true
    return MODEL
  }

  /** An element that is not read, with all that it holds: counted once. */
  private notRead(): number {
    this.tally.notRead++
    return NOT_READ
  }

  /** The id of the cell in hand, or its label where the attribute has the name that says a label there; false where the attribute is neither. */
  private says(name: Held, value: Held, label: string): boolean {
    if (is(name, 'id')) this.cell.id = this.named(value, true)
    else if (is(name, label)) this.label = readOf(value, DRAWIO_LIMITS.labelBytes)
    else return false
    return true
  }

  /** An attribute of a wrapper: its id and its label are those of its cell, and one says whether the label is written with placeholders. Any other is a link or a detail: its value is held, and never read unless a label names it. */
  private ofWrapper(name: Held, value: Held): void {
    if (this.says(name, value, 'label')) return
    if (is(name, 'placeholders')) this.replaces = is(value, '1')
    else if (!this.holdsValue(name, value)) this.detailed = true
  }

  /** A value of the wrapper in hand is held under its name while a shape and the page have room for it. Whether it is. */
  private holdsValue(name: Held, value: Held): boolean {
    const key = name.whole ? textOf(name) : null
    const bytes = name.length + value.length
    const own: Values = this.own ?? new Map()
    if (key === null || bytes > this.valueRoom || (own.size === DRAWIO_LIMITS.valuesOfAShape && !own.has(key))) return false
    this.valueRoom -= bytes
    own.set(key, { bytes: value.bytes.slice(0, value.length), length: value.length, whole: value.whole, shown: false })
    this.own = own
    return true
  }

  /** The wrapper in hand holds a value that the label of its cell does not show. */
  private holdsMoreThanShown(): boolean {
    if (this.own) for (const value of this.own.values()) if (!value.shown) return true
    return false
  }

  /**
   * The value that a placeholder of the label of a cell names, read: of its own wrapper, or else of the nearest cell
   * above it; null where none holds one, for every placeholder after the most that a file is looked up for, and
   * for a value of more bytes than the labels of the file may still be filled with.
   */
  private valueNamed(name: string, cell: Cell): Read | null {
    if (this.lookUps === 0) return null
    this.lookUps--
    const own = this.own?.get(name)
    const value = own ?? this.valueAbove(name, cell)
    if (!value || value.length > this.shownRoom) return null
    this.shownRoom -= value.length
    if (own) own.shown = true
    return readOf(value, DRAWIO_LIMITS.labelBytes)
  }

  /** The value of that name of the nearest cell above a cell that was read before it and holds one. */
  private valueAbove(name: string, cell: Cell): Value | undefined {
    let above = cell
    for (let steps = 0; steps < DRAWIO_LIMITS.parents; steps++) {
      const parent = above.parent ? this.byId.get(above.parent) : undefined
      if (!parent) return undefined
      const value = this.values.get(parent)?.get(name)
      if (value) return value
      above = parent
    }
    return undefined
  }

  /** An id or a value that the cell inside a wrapper writes of its own: not read, and counted where it is not empty. */
  private notItsOwn(name: Held, value: Held): boolean {
    if (!is(name, 'id') && !is(name, 'value')) return false
    if (value.length > 0) this.tally.notRead++
    return true
  }

  private ofCell(name: Held, value: Held): void {
    const cell = this.cell
    if (this.places[this.depth - 2] === WRAPPER ? this.notItsOwn(name, value) : this.says(name, value, 'value')) return
    if (is(name, 'parent')) cell.parent = this.named(value, false)
    else if (is(name, 'source')) cell.source = this.named(value, false)
    else if (is(name, 'target')) cell.target = this.named(value, false)
    else if (is(name, 'style')) cell.style = this.styled(readOf(value, DRAWIO_LIMITS.styleBytes))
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

  /** An attribute of a point of a geometry: its numbers, and which end of its connector it is. A point of the list of bends is not read. */
  private ofPoint(name: Held, value: Held): void {
    if (is(name, 'x')) this.point.x = numberOf(value)
    else if (is(name, 'y')) this.point.y = numberOf(value)
    else if (is(name, 'as')) this.end = ENDS.find(([said]) => is(value, said))?.[1] ?? null
  }

  /** A style as far as it was read: one that is not whole is read up to its last whole key, and counted. */
  private styled({ text, whole }: Read): Style {
    if (!whole) this.tally.notRead++
    return styleOf(text, whole)
  }

  /**
   * The label in hand as it is written once its values stand in it, where its wrapper says that it is written
   * with placeholders. Once a file has no placeholder left to look up, such a label stays as it is, and is not
   * whole where it holds one.
   */
  private written(cell: Cell): Read {
    if (!this.replaces) return this.label
    if (this.lookUps === 0) return { text: this.label.text, whole: this.label.whole && !holdsAPlaceholder(this.label.text) }
    const filled = withValues(this.label.text, (name) => this.valueNamed(name, cell), DRAWIO_LIMITS.labelBytes)
    return { text: filled.text, whole: filled.whole && this.label.whole }
  }

  /**
   * The label of a cell that has ended, as a diagram keeps it: with its values where its wrapper says that it is
   * written with placeholders, its words where the style says that it is HTML, cleaned, as many characters as a
   * label may have and as the labels of the file before it leave room for. Where the cells of the table of a text
   * begin is kept beside it where the label is whole: who makes a legend of it cuts them. One that was not whole as it was read
   * or with its values, or is cut here, is counted once. The label that is cut to the room is the
   * last that keeps a character: the labels after it are empty, also where the cut left room for a short one.
   */
  private labelled(cell: Cell): void {
    const written = this.written(cell)
    const table = cell.style.outline === 'text' ? newTable() : undefined
    const label = labelOf(written.text, cell.style.html, table)
    const most = Math.min(DRAWIO_LIMITS.labelCharacters, this.room)
    cell.value = cutTo(label, most)
    const cut = cell.value.length < label.length
    if (table && table.starts.length > 0 && written.whole && !cut) cell.table = table
    this.room = cut && most === this.room ? 0 : this.room - cell.value.length
    if (!written.whole || cut) this.tally.notRead++
  }

  /** An id as a cell is named by it: nothing where it is not whole, longer than an id is kept, or no UTF-8. `own`: the cell's own id, which is then counted. */
  private named(value: Held, own: boolean): string {
    const id = value.whole && value.length <= DRAWIO_LIMITS.idBytes ? textOf(value) : null
    if (id === null && own) this.tally.notRead++
    return id ?? ''
  }

  /** A cell has ended: it is kept while there is room for its kind, and counted either way. A second cell with one id, or with no parent, is not read. Whether it is kept. */
  private keep(cell: Cell): boolean {
    this.labelled(cell)
    if (cell.edge) {
      if (++this.connectors > DRAWIO_LIMITS.ofEach) return false
    } else if (cell.parent === null) {
      if (this.first) {
        this.tally.notRead++
        return false
      }
      this.first = cell
      // The first cell is what the layers lie under: one that is itself a shape is not drawn, and counted.
      if (cell.vertex) this.tally.notRead++
    } else if (!this.isTheFirstLayer(cell) && ++this.others > DRAWIO_LIMITS.ofEach) return false
    if (cell.id !== '') {
      if (this.byId.has(cell.id)) {
        this.tally.notRead++
        return false
      }
      this.byId.set(cell.id, cell)
    }
    this.cells.push(cell)
    if (this.own) this.values.set(cell, this.own)
    return true
  }

  /** The first cell under the first cell that is no shape: the one layer that every file has, which does not count against the bound. */
  private isTheFirstLayer(cell: Cell): boolean {
    if (this.layered || cell.vertex || !this.first || this.first.id === '' || cell.parent !== this.first.id) return false
    this.layered = true
    return true
  }
}

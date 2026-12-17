import { is, XML_LIMITS } from '../solid/model/xml'
import type { Held, XmlListener } from '../solid/model/xml'
import { FIRST_ELEMENT } from './firstElement'
import { cutTo } from '../model/line'
import { emptyTally } from './kinds'
import type { Tally } from './kinds'
import { labelOf } from './label'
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
  /** The label as a diagram keeps it, once the cell has ended. */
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

/** A label or a style as far as it is read. `whole`: all of it was read, and nothing of it was cut or lost. */
interface Read {
  text: string
  whole: boolean
}

const NOTHING_READ: Read = { text: '', whole: true }

/** What is read of a label or a style: its first `most` bytes at the most, back to a whole character; nothing where its bytes are no UTF-8. */
function readOf(value: Held, most: number): Read {
  const text = textOf(value, most)
  return { text: text ?? '', whole: value.whole && value.length <= most && text !== null }
}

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
 * further. What it does not read is counted. The ids of a page live in `byId` and nowhere else.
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

  /** @param ended said of each page of the file as it is whole, while it is in hand: of a page in the compressed form too, whose cells are not read yet. */
  constructor(ended: () => void) {
    this.ended = ended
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
    else if (place === PAGE && is(name, 'name')) this.name = readOf(value, DRAWIO_LIMITS.labelBytes).text
    return true
  }

  begun(): boolean {
    return true
  }

  /** A cell that ends is kept; the link and the details of its wrapper are counted once where it is. A wrapper that ends with no cell is counted, unless something of it was. */
  ends(): boolean {
    const place = this.places[--this.depth]
    if (place === CELL) {
      if (this.keep(this.cell) && this.detailed) this.tally.links++
    } else if (place === WRAPPER && !this.celled && this.tally.notRead === this.countedBefore) this.tally.notRead++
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

  /** The page in hand is not taken: its cells do not count against what the pages of the file may hold together. */
  givesBack(): void {
    this.connectors = this.connectorsBefore
    this.others = this.othersBefore
  }

  /** A page begins: nothing is in hand of the one before it. */
  private begin(number: number): void {
    this.cells = []
    this.byId = new Map()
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
        return NOT_READ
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

  /** An attribute of a wrapper: its id and its label are those of its cell. Any other is a link or a detail, told by its name alone: its value is never read. */
  private ofWrapper(name: Held, value: Held): void {
    if (!this.says(name, value, 'label')) this.detailed = true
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

  /** A style as far as it was read: one that is not whole is read up to its last whole key, and counted. */
  private styled({ text, whole }: Read): Style {
    if (!whole) this.tally.notRead++
    return styleOf(text, whole)
  }

  /**
   * The label of a cell that has ended, as a diagram keeps it: its words where the style says that it is HTML,
   * cleaned, as many characters as a label may have and as the labels of the file before it leave room for. One
   * that was not whole as it was read, or is cut here, is counted once. The label that is cut to the room is the
   * last that keeps a character: the labels after it are empty, also where the cut left room for a short one.
   */
  private labelled(cell: Cell): void {
    const label = labelOf(this.label.text, cell.style.html)
    const most = Math.min(DRAWIO_LIMITS.labelCharacters, this.room)
    cell.value = cutTo(label, most)
    const cut = cell.value.length < label.length
    this.room = cut && most === this.room ? 0 : this.room - cell.value.length
    if (!this.label.whole || cut) this.tally.notRead++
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
    return true
  }

  /** The first cell under the first cell that is no shape: the one layer that every file has, which does not count against the bound. */
  private isTheFirstLayer(cell: Cell): boolean {
    if (this.layered || cell.vertex || !this.first || this.first.id === '' || cell.parent !== this.first.id) return false
    this.layered = true
    return true
  }
}

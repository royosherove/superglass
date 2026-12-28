import { documentBackground } from '../model/backgroundOf'
import { DRAWING_LOOKS } from '../model/choices'
import { contrast, labelOnBackground, mix } from '../model/colors'
import { DEFAULT_NODE_STYLE, KINDS, PALETTE } from '../model/defaults'
import { CONNECTOR_DRAWN, drawnOf, NO_MARK_COLOUR, SHAPE_DRAWN, themeDrawn, withoutDrawn } from '../model/drawn'
import type { DrawnNames } from '../model/drawn'
import { liveDiagrams } from '../model/insideEnds'
import { backgroundPatch, textPatch } from '../model/shapeColours'
import type { ArchDocument, AutoColor, Color, DocSettings, DrawingLook, EdgeItem, ID, NodeItem, NodeStyle, ShapeKind } from '../model/types'

/**
 * The look of a whole drawing: dark, neon, or as it was drawn. It is not the list `PALETTE` of stock swatches,
 * not the list of commands in src/commands/palette and none of the other files named palette.ts.
 *
 * `applyLook` writes ordinary colours into every diagram of a drawing: the background, the stock fills of plain
 * shapes, the wash of zones and every stored colour that would not read. So every picture, every saved file and
 * an older copy of the app show the look with no line of their own.
 *
 * The way back is the same tables read the other way, for every value that still equals what a look wrote. So
 * each table is one to one and no colour of a table is a colour of a stock list (`palette.test.ts` holds both).
 *
 * What the tables cannot give back is kept beside the value, in the style of its shape or connector, as it was
 * drawn (src/model/drawn.ts): a line, a colour of words or a connector colour that a person chose and that
 * would not read in the look, a colour typed by hand that a table holds, a stock fill in other letters, the wash
 * of a zone, and that a line was automatic where Neon wrote its own over it (the tables read that line back only
 * beside the fill of the look). `none` gives each back over what the tables say and keeps nothing. A value that
 * anything else changed while the look stood is no longer the look's (./hand.ts): where the tables would read it
 * back, it is kept beside itself, so `none` leaves it as it was written. A shape that becomes another sort of
 * shape while the look stands is taken out of the look for the change and laid into it again (`shapeOutOfLook`,
 * `shapeIntoLook`), so `none` gives the shape that the same change makes with no look.
 */

/** The looks that a drawing can be turned to. */
export const LOOKS = DRAWING_LOOKS
export type Look = DrawingLook
/** What can be asked for: a look, or `none`, the drawing as it was drawn. */
export type LookAsked = Look | 'none'

/**
 * What must be kept between two turns, as two plain values beside the drawing: the look that the drawing is in,
 * and the background that the look replaced (left out where it replaced none). It is never read from the
 * drawing: a drawing that comes with no record is taken as drawn.
 */
export interface LookKept {
  look: Look
  over?: Color
}

/** What a line and a connector, and what words, need against what they are read on; what a wash needs against the ground. */
export const READS = { line: 3, words: 4.5, wash: 1.3 } as const

/** A stock fill in a look, and under Neon the line that keeps its hue. */
interface Partner {
  fill: Color
  line?: Color
}

interface LookTable {
  /** The background of the look. */
  ground: Color
  /** Plain shapes: a stock fill and what it becomes. */
  fills: Readonly<Record<Color, Partner>>
  /** A note in its stock yellow: a note is meant to stand out, so it keeps a hue. */
  note: Partner
  /** What an automatic connector is stored as; left out where it stays automatic and turns over by itself. */
  accent?: Color
}

const TABLES: Readonly<Record<Look, LookTable>> = {
  dark: {
    ground: '#0b0e14',
    fills: {
      '#ffffff': { fill: '#1b212d' },
      '#dfe5ee': { fill: '#252d3b' },
      '#1d1f24': { fill: '#2f3848' },
    },
    note: { fill: '#d4a11e' },
  },
  neon: {
    ground: '#05060a',
    fills: {
      '#ffffff': { fill: '#0b0f17', line: '#e8fbff' },
      '#dfe5ee': { fill: '#0c1018', line: '#b9c9e0' },
      '#8a94a6': { fill: '#0d1119', line: '#9fb0cc' },
      '#1d1f24': { fill: '#0a0d14', line: '#7d8bff' },
      '#ff6b63': { fill: '#14090b', line: '#ff5c7a' },
      '#ff9a3d': { fill: '#140d07', line: '#ffa033' },
      '#2fc55e': { fill: '#07130b', line: '#39ff88' },
      '#1fc8b8': { fill: '#061312', line: '#2bfce4' },
      '#45b6ff': { fill: '#071018', line: '#4cc9ff' },
      '#3d6dff': { fill: '#080c19', line: '#5c86ff' },
      '#8f7df2': { fill: '#0d0b19', line: '#a78bff' },
      '#ff7eb6': { fill: '#150a11', line: '#ff6ec7' },
      '#ffd23f': { fill: '#131006', line: '#ffe14d' },
    },
    note: { fill: '#f0b429', line: '#ffc929' },
    accent: '#3df5ff',
  },
}

/** The whole style that a kind of shape comes in. */
const stockStyle = (kind: ShapeKind): NodeStyle => ({ ...DEFAULT_NODE_STYLE, ...KINDS[kind].style })

const NOTE_FILL = stockStyle('note').fill
const ZONE_WASH = stockStyle('zone').opacity
/** The washes that a look may write in place of the stock one: the first that tells the zone from the ground. */
const LOOK_WASHES = [0.22, 0.3, 0.38, 0.46] as const
/** Every fill that nobody chose: the stock swatches and the fill that each kind comes in. */
const STOCK_FILLS = new Set([...PALETTE.map((swatch) => swatch.color), ...(Object.keys(KINDS) as ShapeKind[]).map((kind) => stockStyle(kind).fill)])

/** How many things a look turned (or `none` gave back), and how many it left to something else. */
export interface LookCount {
  /** Plain shapes whose stock fill went to its partner, or came back from it. */
  fills: number
  /** Shapes whose stored line was turned. */
  lines: number
  /** Connectors whose stored colour was turned. */
  inks: number
  /** Shapes whose stored colour of words was turned: each a colour that a person chose. */
  words: number
  /** Zones whose wash was turned. */
  washes: number
  /** Of `lines`: the lines that a person chose and that would not read. */
  ownLines: number
  /** Of `inks`: the connector colours that a person chose and that would not read. */
  ownInks: number
  /** Shapes that a shape theme draws, left as their theme draws them (their zones are among the washes). */
  themeDrawn: number
  /** Plain shapes in a fill that a person chose (no stock colour), left as they are. */
  own: number
}

export interface LookTurn {
  /** The drawing in the look; the very drawing that was given where nothing turned. */
  doc: ArchDocument
  /** What to keep until the next turn; left out when the drawing is as drawn. */
  kept?: LookKept
  count: LookCount
}

const NOTHING: LookCount = { fills: 0, lines: 0, inks: 0, words: 0, washes: 0, ownLines: 0, ownInks: 0, themeDrawn: 0, own: 0 }

/** How many colours a turn wrote: none says that the drawing was in that look already. */
export function turned(count: LookCount): number {
  return count.fills + count.lines + count.inks + count.words + count.washes
}

/**
 * How many colours that a person chose (of a line, of words, of a connector) a look took as automatic ones:
 * they are among what turned, and `none` gives them back.
 */
export function madeAutomatic(count: LookCount): number {
  return count.ownLines + count.ownInks + count.words
}

export { themeDrawn }

/** The background of a look. */
export function lookGround(look: Look): Color {
  return TABLES[look].ground
}

/**
 * The look whose ground the canvas of these settings has, in capitals or not; nothing where the drawing is as
 * drawn or its canvas has another colour. Settings built in memory may hold anything under the two names.
 */
export function lookOfTheCanvas({ palette, background }: { palette?: unknown; background?: unknown }): Look | undefined {
  const look = LOOKS.find((one) => one === palette)
  return look !== undefined && typeof background === 'string' && background.toLowerCase() === lookGround(look).toLowerCase() ? look : undefined
}

/** Every colour that a look may write. */
export function lookWrites(look: Look): Color[] {
  const table = TABLES[look]
  const partners = [...Object.values(table.fills), table.note]
  return [table.ground, ...partners.flatMap((one) => (one.line ? [one.fill, one.line] : [one.fill])), ...(table.accent ? [table.accent] : [])]
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

/** The lines and the connector colour that a look writes. */
function linesOf(table: LookTable): Color[] {
  const lines = [...Object.values(table.fills), table.note].flatMap((one) => (one.line ? [one.line] : []))
  return table.accent ? [...lines, table.accent] : lines
}

const LOOK_LINES = new Map(Object.values(TABLES).map((table) => [table, new Set(linesOf(table))] as const))

/** For the figures alone: a stored colour that counts as chosen by a person: not automatic, and not a colour that the look writes. */
const chosen = (colour: AutoColor, table: LookTable): boolean => colour !== 'auto' && !LOOK_LINES.get(table)?.has(colour.toLowerCase())

function partnerOf(table: LookTable, node: NodeItem): Partner | undefined {
  if (node.kind === 'note' && same(node.style.fill, NOTE_FILL)) return table.note
  return table.fills[node.style.fill.toLowerCase()]
}

/** The stock fill that the fill of a shape stands for in a look, or undefined for a colour that the look did not write. */
function stockOf(table: LookTable, node: NodeItem): { fill: Color; partner: Partner } | undefined {
  if (node.kind === 'note' && same(node.style.fill, table.note.fill)) return { fill: NOTE_FILL, partner: table.note }
  const found = Object.entries(table.fills).find(([, partner]) => same(partner.fill, node.style.fill))
  return found ? { fill: found[0], partner: found[1] } : undefined
}

/** The least of the washes of a look that tells a zone from the ground (the strongest where none does). */
function washFor(ground: Color, zone: NodeItem): number {
  const tells = (wash: number): boolean => contrast(mix(ground, zone.style.fill, wash), ground) >= READS.wash
  return LOOK_WASHES.find(tells) ?? LOOK_WASHES[LOOK_WASHES.length - 1]
}

const reads = (colour: AutoColor, on: Color, least: number): boolean => colour === 'auto' || contrast(colour, on) >= least

type Styled = { style: object }
type Values = Readonly<Record<string, unknown>>

const valueOf = (item: Styled, field: string): unknown => (item.style as Values)[field]

/** True where two items differ in a value. */
const differ = (a: Styled, b: Styled, field: string): boolean => valueOf(a, field) !== valueOf(b, field)

/** A zone in the stock wash, in the wash of the look. Its tint is kept. */
function washed(zone: NodeItem, ground: Color, count: LookCount): NodeItem {
  if (zone.style.opacity !== ZONE_WASH) return zone
  count.washes += 1
  return { ...zone, style: { ...zone.style, opacity: washFor(ground, zone) } }
}

/** One shape in a look. The same object when nothing of it turns. */
function dressNode(node: NodeItem, table: LookTable, ground: Color, count: LookCount): NodeItem {
  if (themeDrawn(node)) {
    count.themeDrawn += 1
    // A zone that a shape theme draws keeps every colour and still must tell from the ground: its wash alone turns.
    return node.kind === 'zone' ? washed(node, ground, count) : node
  }
  let next = node.kind === 'zone' ? washed(node, ground, count) : node
  let line: Color | undefined
  /** Lays a patch on the shape and says whether it changed a value: one that changes none leaves the shape as it is. */
  const lay = (patch: Partial<NodeStyle> | null): boolean => {
    const was = next
    if (!patch || Object.keys(patch).every((field) => !differ({ style: patch }, was, field))) return false
    next = { ...next, style: { ...next.style, ...patch } }
    return true
  }
  if (node.kind !== 'zone' && node.kind !== 'text') {
    const partner = partnerOf(table, node)
    if (partner) {
      if (lay(backgroundPatch(node, partner.fill))) count.fills += 1
    } else if (!stockOf(table, node) && !STOCK_FILLS.has(node.style.fill.toLowerCase())) count.own += 1
    line = partner?.line
  }
  // A stored line that does not read gives way; Neon then keeps the hue of the old fill as the line of its near black partner.
  const gaveWay = !reads(next.style.stroke, ground, READS.line)
  if (gaveWay || (line && next.style.stroke === 'auto')) {
    const own = gaveWay && chosen(next.style.stroke, table)
    if (lay({ stroke: line ?? 'auto' })) {
      count.lines += 1
      if (own) count.ownLines += 1
    }
  }
  const wordsOn = labelOnBackground(next) ? ground : next.style.fill
  // Only what was written is counted: a name that stands under its shape has no colour here to turn.
  if (!reads(next.style.textColor, wordsOn, READS.words) && lay(textPatch(next, 'auto'))) count.words += 1
  return next
}

/** A connector that names a Sankey is drawn as a band, in the colours of its bars: a colour stored in it would read as one that somebody chose for it. */
const namesSankey = (edge: EdgeItem): boolean => typeof edge.sankey === 'string'

/**
 * One connector in a look: a colour that does not read becomes automatic, and Neon stores its bright colour in
 * place of automatic, but not in a connector that names a Sankey: that one stays automatic.
 */
function dressEdge(edge: EdgeItem, table: LookTable, ground: Color, count: LookCount): EdgeItem {
  const gaveWay = !reads(edge.style.color, ground, READS.line)
  const accent = namesSankey(edge) ? undefined : table.accent
  if (!gaveWay && !(accent && edge.style.color === 'auto')) return edge
  const color = accent ?? 'auto'
  // A connector that stands in that colour already is neither written nor counted.
  if (edge.style.color === color) return edge
  if (gaveWay && chosen(edge.style.color, table)) count.ownInks += 1
  count.inks += 1
  return { ...edge, style: { ...edge.style, color } }
}

/** One shape as the tables read it back from a look: every value that still equals what the look wrote. */
function nodeByTables(node: NodeItem, table: LookTable, ground: Color): NodeItem {
  // Only the wash that the look reckons for this zone on this ground is the look's: any other was set by a person.
  if (node.kind === 'zone') return node.style.opacity === washFor(ground, node) ? { ...node, style: { ...node.style, opacity: ZONE_WASH } } : node
  const stock = themeDrawn(node) || node.kind === 'text' ? undefined : stockOf(table, node)
  if (!stock) return node
  const style = { ...node.style, ...backgroundPatch(node, stock.fill) }
  if (stock.partner.line && same(String(node.style.stroke), stock.partner.line)) style.stroke = 'auto'
  return { ...node, style }
}

function edgeByTables(edge: EdgeItem, table: LookTable): EdgeItem {
  return table.accent && same(String(edge.style.color), table.accent) ? { ...edge, style: { ...edge.style, color: 'auto' } } : edge
}

/**
 * `item`, read back by the tables from `worn`, with every value that the look kept back in its place and nothing
 * kept on it; the same item where nothing was kept. A value of `worn` that is no longer the look's stays: another
 * hand wrote it (an older copy of the app that knows nothing of what is kept, a file edited by hand). So does a
 * value beside which something stands that its kind of item cannot hold: only what `held` names comes back.
 */
function givenBack<T extends Styled>(item: T, worn: T, drawn: DrawnNames, held: DrawnNames = drawn): T {
  let style: Record<string, unknown> | undefined
  for (const [field, name] of Object.entries(drawn)) {
    if (!(name in item.style)) continue
    style ??= { ...item.style }
    const kept = style[name]
    delete style[name]
    if (!(field in held) || !mayBeOfTheLook(field, (worn.style as Values)[field], kept)) continue
    if (kept === NO_MARK_COLOUR) delete style[field]
    else style[field] = kept
  }
  return style ? { ...item, style } : item
}

/** `now`, an item in a look, keeping each value of `was` that `keeps` names. A value that is kept already is the drawing as drawn and stays. */
function keeping<T extends Styled>(was: T, now: T, drawn: DrawnNames, keeps: (field: string) => boolean): T {
  let style: Record<string, unknown> | undefined
  for (const [field, name] of Object.entries(drawn)) {
    if (name in now.style || !keeps(field)) continue
    style ??= { ...now.style }
    style[name] = (was.style as Values)[field] ?? NO_MARK_COLOUR
  }
  return style ? { ...now, style } : now
}

/** Nothing that an earlier look kept stands at the first turn of a look: the drawing is as drawn there. */
function asDrawn<T extends Styled>(item: T, drawn: DrawnNames): T {
  const style = withoutDrawn(item.style, drawn)
  return style === item.style ? item : { ...item, style }
}

/**
 * One shape in a look, with what the look keeps of it. At the first turn every value is as drawn, and whatever
 * the tables would not give back to the letter is kept, with the wash of a zone that turned or that stands at a
 * wash of a look. Where the same look is laid again, a value that the tables read back with nothing kept beside it
 * is the look's own (the look wrote it at an earlier turn); the rest is kept as at the first turn.
 *
 * A value that was automatic and that the look wrote over is kept too, as automatic: the tables read a line back
 * only beside the fill that the look wrote with it, and that fill may be another by then.
 */
function dressedNode(node: NodeItem, table: LookTable, ground: Color, first: boolean, count: LookCount): NodeItem {
  const was = first ? asDrawn(node, SHAPE_DRAWN) : node
  const now = dressNode(was, table, ground, count)
  if (!first && now === was) return node
  const back = nodeByTables(now, table, ground)
  const read = first ? was : nodeByTables(was, table, ground)
  const took = (field: string): boolean => differ(now, was, field) && !differ(read, was, field)
  const wash = (field: string): boolean => field === 'opacity' && was.kind === 'zone' && (took(field) || (first && LOOK_WASHES.some((one) => one === was.style.opacity)))
  const wasAutomatic = (field: string): boolean => valueOf(was, field) === 'auto' && differ(now, was, field)
  return keeping(was, now, drawnOf(was), (field) => wash(field) || wasAutomatic(field) || (differ(back, was, field) && !differ(read, was, field)))
}

function dressedEdge(edge: EdgeItem, table: LookTable, ground: Color, first: boolean, count: LookCount): EdgeItem {
  const was = first ? asDrawn(edge, CONNECTOR_DRAWN) : edge
  const now = dressEdge(was, table, ground, count)
  if (!first && now === was) return edge
  const back = edgeByTables(now, table)
  const read = first ? was : edgeByTables(was, table)
  return keeping(was, now, CONNECTOR_DRAWN, (field) => differ(back, was, field) && !differ(read, was, field))
}

/** One shape read back from a look: by the tables, and over them every value that the look kept. */
function undressNode(node: NodeItem, table: LookTable, ground: Color, count: LookCount): NodeItem {
  if (themeDrawn(node)) count.themeDrawn += 1
  const next = givenBack(nodeByTables(node, table, ground), node, SHAPE_DRAWN, drawnOf(node))
  if (next.style.fill !== node.style.fill) count.fills += 1
  if (next.style.stroke !== node.style.stroke) count.lines += 1
  if (next.style.textColor !== node.style.textColor || next.style.markColor !== node.style.markColor) count.words += 1
  if (next.style.opacity !== node.style.opacity) count.washes += 1
  return next
}

function undressEdge(edge: EdgeItem, table: LookTable, count: LookCount): EdgeItem {
  const next = givenBack(edgeByTables(edge, table), edge, CONNECTOR_DRAWN)
  if (next.style.color !== edge.style.color) count.inks += 1
  return next
}

/** A record with every value turned; the same record when no value changed. */
function each<T>(items: Record<ID, T>, turn: (item: T) => T): Record<ID, T> {
  let changed = false
  const out: Record<ID, T> = {}
  for (const [id, item] of Object.entries(items)) {
    out[id] = turn(item)
    if (out[id] !== item) changed = true
  }
  return changed ? out : items
}

type Content = Pick<ArchDocument, 'nodes' | 'edges'>

/**
 * Every diagram of a drawing turned, each once: the open one, the ones under it and the closed ones inside
 * shapes. While a diagram is open its entry of `diagrams` is out of date and is left as it is (it is written
 * anew when the diagram closes). The same drawing when nothing changed.
 */
function everyDiagram(doc: ArchDocument, node: (node: NodeItem) => NodeItem, edge: (edge: EdgeItem) => EdgeItem): ArchDocument {
  const turnedOf = new Map<Content, Content>()
  for (const { content } of liveDiagrams(doc)) {
    const nodes = each(content.nodes, node)
    const edges = each(content.edges, edge)
    if (nodes !== content.nodes || edges !== content.edges) turnedOf.set(content, { nodes, edges })
  }
  if (turnedOf.size === 0) return doc
  const lay = <T extends Content>(one: T): T => ({ ...one, ...turnedOf.get(one) })
  const next = lay(doc)
  if (doc.diagrams) next.diagrams = Object.fromEntries(Object.entries(doc.diagrams).map(([id, sub]) => [id, lay(sub)]))
  if (doc.trail) next.trail = doc.trail.map(lay)
  return next
}

function withGround(doc: ArchDocument, ground: Color): ArchDocument {
  return same(documentBackground(doc), ground) ? doc : { ...doc, settings: { ...doc.settings, background: ground } }
}

/** The drawing read back from the look that it is in. */
function undress(doc: ArchDocument, kept: LookKept, count: LookCount): ArchDocument {
  const table = TABLES[kept.look]
  const ground = documentBackground(doc)
  const next = everyDiagram(doc, (node) => undressNode(node, table, ground, count), (edge) => undressEdge(edge, table, count))
  // The background comes back only where it still is the ground of the look: one that a person chose since is theirs.
  return kept.over !== undefined && same(ground, table.ground) ? withGround(next, kept.over) : next
}

/**
 * `over`: what this look replaced at an earlier turn, where it is laid again.
 * @param first false where the same look is laid again
 */
function dress(doc: ArchDocument, look: Look, first: boolean, over: Color | undefined, background: Color | undefined, count: LookCount): LookTurn {
  const table = TABLES[look]
  const ground = background ?? table.ground
  const next = everyDiagram(doc, (node) => dressedNode(node, table, ground, first, count), (edge) => dressedEdge(edge, table, ground, first, count))
  // What the ground of the look replaces is kept for the way back; a background given in the same turn is not the look's.
  const was = documentBackground(doc)
  const replaced = background !== undefined ? undefined : same(was, table.ground) ? over : was
  return { doc: withGround(next, ground), kept: replaced === undefined ? { look } : { look, over: replaced }, count }
}

/**
 * The drawing in a look, with a count of what turned. Pure: the drawing that is given is never changed.
 *
 * To lay it: write the answered `doc` in one step (one step of Undo) and keep the answered `kept` beside the
 * drawing; hand that `kept` in again at the next turn. Where the answered `doc` is the drawing that was given,
 * nothing turned and there is no step to write.
 *
 * `none` gives back every colour that still is what the look wrote, and every value that the look kept as it
 * was drawn, and answers no `kept`. The same look laid again turns what was added since and nothing else. A
 * switch to the other look reads the old one back first. `background` is one that the caller sets in the same
 * turn: it stands in place of the ground of the look.
 */
export function applyLook(doc: ArchDocument, look: LookAsked, kept?: LookKept, background?: Color): LookTurn {
  const count = { ...NOTHING }
  if (look === 'none') return { doc: kept ? undress(doc, kept, count) : doc, count }
  const again = kept?.look === look
  const from = kept && !again ? undress(doc, kept, { ...NOTHING }) : doc
  return dress(from, look, !again, again ? kept.over : undefined, background, count)
}

/** The look that a drawing is in and the canvas that it stands on: what one shape needs of the settings to be turned alone. */
export type LookOf = Pick<DocSettings, 'palette' | 'background'>

/**
 * One shape through a turn of the look, as `applyLook` turns each shape of a drawing: read back from the look of
 * `from` where `to` says another or none, then laid into the look of `to` on its canvas.
 */
export function shapeTurned(node: NodeItem, from: LookOf, to: LookOf): NodeItem {
  const count = { ...NOTHING }
  const first = from.palette !== to.palette
  const drawn = from.palette && first ? undressNode(node, TABLES[from.palette], from.background, count) : node
  return to.palette ? dressedNode(drawn, TABLES[to.palette], to.background, first, count) : drawn
}

/** One connector through a turn of the look, as `shapeTurned` takes a shape. */
export function connectorTurned(edge: EdgeItem, from: LookOf, to: LookOf): EdgeItem {
  const count = { ...NOTHING }
  const first = from.palette !== to.palette
  const drawn = from.palette && first ? undressEdge(edge, TABLES[from.palette], count) : edge
  return to.palette ? dressedEdge(drawn, TABLES[to.palette], to.background, first, count) : drawn
}

/** One shape as it was drawn, taken out of the look that its drawing is in: the very shape where the drawing is in none. */
export function shapeOutOfLook(node: NodeItem, look: LookOf): NodeItem {
  return shapeTurned(node, look, { background: look.background })
}

/** One shape that is as it was drawn, laid into the look that its drawing is in: what the look laid on the whole drawing leaves of it. */
export function shapeIntoLook(node: NodeItem, look: LookOf): NodeItem {
  return shapeTurned(node, { background: look.background }, look)
}

const PARTNERS = Object.values(TABLES).flatMap((table) => [...Object.values(table.fills), table.note])
/** The values that a look writes in each place where it keeps what was drawn. */
const LOOK_VALUES: Readonly<Record<string, ReadonlySet<unknown>>> = {
  fill: new Set(PARTNERS.map((one) => one.fill)),
  stroke: new Set(['auto', ...PARTNERS.flatMap((one) => (one.line ? [one.line] : []))]),
  textColor: new Set(['auto']),
  markColor: new Set(['auto']),
  opacity: new Set(LOOK_WASHES),
  color: new Set(['auto', ...Object.values(TABLES).flatMap((table) => (table.accent ? [table.accent] : []))]),
}

/**
 * True where a value beside which a look kept what was drawn may still be the look's: it is what was kept (a
 * value that a look would write and a person had chosen), or a value that a look writes there. Any other is
 * another hand's.
 */
export function mayBeOfTheLook(field: string, value: unknown, kept: unknown): boolean {
  return value === (kept === NO_MARK_COLOUR ? undefined : kept) || (LOOK_VALUES[field]?.has(value) ?? false)
}

/**
 * True for a value that the tables of a look may read back as another: a fill, a line, a connector colour or a
 * wash that a look writes. Written by anything but a look, it is kept beside itself (./hand.ts).
 */
export function tablesMayRead(field: string, value: unknown): boolean {
  return value !== 'auto' && (LOOK_VALUES[field]?.has(typeof value === 'string' ? value.toLowerCase() : value) ?? false)
}

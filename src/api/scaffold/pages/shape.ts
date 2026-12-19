import { listWords } from '../../../factory/findings/sentences'
import { standsForShown } from '../../../aws/said'
import { STANDS_FOR_FACT } from '../../../aws/binding'
import { intendedFact } from '../../../factory/advice/read'
import { TRACE_NAMES_FACT } from '../../../factory/traces/place'
import { doerWords, outcomeName } from '../../../factory/words'
import { decisionsOf, isShape, tagOf } from '../../../model/decisions'
import { conceptById, KINDS } from '../../../model/defaults'
import { factsFor, resolveNodeFactory, zoneOfNode } from '../../../model/factory'
import { phasesOf } from '../../../model/phases'
import type { ConceptGroup } from '../../../model/defaults'
import type { LinkRole, NodeItem } from '../../../model/types'
import { nameByWords } from '../../../model/nameByWords'
import { mdText } from '../../document/markdown'
import { shapeRunNotes } from '../../factoryText'
import { README } from '../reading'
import type { Diagram, Join, Reading, Shape } from '../reading'
import { afterColon, COMES_IN_WITH, ended, GONE_FROM, shapesSaid, SIMULATED } from '../words'
import type { Places } from '../words'
import { linkTo, named } from './link'

/**
 * WHAT A SHAPE'S PAGE SAYS (docs/scaffold.md, "A shape's page"), in its one order: what it is, where it stands,
 * what reaches it and where its work goes, what it calls, the diagram inside, what the drawing says of it, and
 * what a person set for a simulated run. A part with nothing under it is not written. Every word of a person
 * passes `mdText`.
 */

/** What a page is written with: the reading, the file its lines stand in, and that file's count of places. */
export interface Page {
  reading: Reading
  /** The path of the file the lines stand in: links are written from it. */
  from: string
  places: Places
  /** Whether the drawing is marked as not meant to run: then no figure of a run is written. */
  noRun: boolean
}

const heading = (level: number, words: string): string => `${'#'.repeat(level)} ${words}`
const quoted = (words: string): string => `"${mdText(words, 'cell')}"`

/** A part of a page: its heading and its list, or nothing where the list is empty. */
const part = (level: number, title: string, items: readonly string[]): string[] => (items.length === 0 ? [] : [heading(level, title), items.map((item) => `- ${item}`).join('\n')])

/** What a shape is, in the catalogue's words: its concept's name and hint, or with no concept its kind. */
export function whatItIs(node: NodeItem): string {
  const concept = conceptById(node.concept)
  return concept ? `${concept.name}: ${afterColon(concept.hint, concept.name)}` : ended(KINDS[node.kind]?.name ?? 'A shape')
}

/** What a shape says of its phases and of whether it is built yet, each a sentence; none on a shape that is there throughout. */
export function phaseMarks(reading: Reading, node: NodeItem): string[] {
  const phase = (id: string | undefined): string | undefined => phasesOf(reading.doc).find((one) => one.id === id)?.name
  const comes = phase(node.phase)
  const gone = phase(node.until)
  return [
    ...(comes === undefined ? [] : [`${COMES_IN_WITH} ${mdText(comes, 'cell')}.`]),
    ...(gone === undefined ? [] : [`${GONE_FROM} ${mdText(gone, 'cell')}.`]),
    ...(node.factory?.facts?.status === 'planned' ? ['Status: planned.'] : []),
  ]
}

/** Where a shape stands: its layer and its diagram, with the shapes that open a diagram inside. */
function stands({ reading }: Page, { node, diagram }: Shape): string {
  const layer = diagram.content.layers.find((one) => one.id === node.layerId)
  const on = layer ? `on the layer ${quoted(layer.name)} of` : 'in'
  const drawing = `the drawing ${quoted(reading.doc.name)}`
  if (diagram.id === null) return `It stands ${on} ${drawing}.`
  return `It stands ${on} the diagram ${quoted(diagram.name)} inside ${drawing}, which ${listWords(diagram.openedBy.map((shape) => mdText(shape.name, 'cell')))} ${diagram.openedBy.length === 1 ? 'opens' : 'open'}.`
}

/** The lines under a shape's name: what it is, where it stands and who does the work, its zone, its phases. */
function head(page: Page, shape: Shape): string {
  const { node, diagram } = shape
  const zone = zoneOfNode(diagram.content, node)
  return [
    whatItIs(node),
    `${stands(page, shape)} The work here is done by ${doerWords(resolveNodeFactory(diagram.content, node).by)}.`,
    ...(zone ? [`It stands in the zone ${quoted(nameByWords(zone))}.`] : []),
    ...phaseMarks(page.reading, node),
  ].join('\n')
}

/** A hand-off as one line, with the outcome that sends work that way. `there`: the outcome is of the visit at the other shape. */
export function handOff(page: Page, join: Join): string {
  const when = join.on === '' ? '' : `, when its visit ${join.out ? 'here' : 'there'} ends "${mdText(outcomeName(join.on), 'cell')}"`
  return `${join.out ? 'To' : 'From'} ${named(page.from, join.other)}${when}.`
}

const SIDES: ReadonlyArray<{ role: LinkRole; out: boolean; says: string }> = [
  { role: 'call', out: true, says: 'Calls' },
  { role: 'call', out: false, says: 'Called by' },
  { role: 'uses', out: true, says: 'Uses' },
  { role: 'uses', out: false, says: 'Used by' },
  { role: 'link', out: true, says: 'Related to' },
  { role: 'link', out: false, says: 'Related to' },
]

/** What a shape calls and uses, and who calls and uses it; a relation is listed last. */
function callsAndUses(page: Page, joins: readonly Join[]): string[] {
  return SIDES.flatMap(({ role, out, says }) => joins.filter((join) => join.role === role && join.out === out).map((join) => `${says} ${named(page.from, join.other)}.`))
}

/** The diagram a shape opens, named once with its page. */
function inside(page: Page, opened: Diagram): string {
  const openers = opened.openedBy.length
  const once = openers === 1 ? 'the one shape that opens it' : `the ${openers} shapes that open it`
  return `${quoted(opened.name)}, ${shapesSaid(opened.shapes.length)}, written once for ${once}: ${linkTo(page.from, opened.page, opened.page)}.`
}

/** The groups whose shapes, joined to a shape by any connector, answer one of its known facts. */
const DRAWN: Readonly<Record<string, readonly ConceptGroup[]>> = { model: ['Models'], tools: ['Tools', 'Extensions'] }

/** Where the drawing itself answers a known fact: the shapes drawn and joined to this one. */
function drawn(page: Page, key: string, joins: readonly Join[]): string | undefined {
  const groups = DRAWN[key] ?? []
  const shapes = [...new Set(joins.flatMap((join) => (typeof join.other === 'object' && join.other.group !== undefined && groups.includes(join.other.group) ? [join.other] : [])))]
  return shapes.length === 0 ? undefined : `drawn: ${shapes.map((shape) => named(page.from, shape)).join(', ')}.`
}

/** The facts the app keeps for itself: they belong in no file. */
const isBookkeeping = (key: string): boolean => key === TRACE_NAMES_FACT || key.startsWith(intendedFact(''))

/** A typed fact as the pages show it: an AWS account by its last four digits, as the app shows it. */
const typedValue = (key: string, value: string): string => mdText(key === STANDS_FOR_FACT ? standsForShown(value) : value, 'cell')

/** Whether the shape has a file for its instructions: an agent has. */
export const hasInstructions = (shape: Shape): boolean => shape.own !== null && shape.group === 'Agents'

/** The file of an agent's instructions, beside its page. */
export const instructionsPath = (shape: Shape): string => `${shape.home.slice(0, -README.length)}instructions.md`

/**
 * The facts of a shape, a line each: every known fact as typed, else as drawn, else as a place a person writes
 * (`marks` false: an unsaid fact gets no line); the decisions about the shape; then every other typed fact.
 */
export function factLines(page: Page, shape: Shape, marks: boolean): string[] {
  const { node, diagram } = shape
  const typed = Object.entries(node.factory?.facts ?? {}).filter(([key, value]) => !isBookkeeping(key) && value.trim() !== '')
  const said = new Map(typed)
  const specs = factsFor(node)
  const last = new Set(['status', 'notes'])
  const known = specs.filter((spec) => !last.has(spec.key))
  const joins = page.reading.joins(shape)
  const lines = known.flatMap((spec) => {
    const value = said.get(spec.key)
    if (value !== undefined) return [`${spec.label}: ${typedValue(spec.key, value)}`]
    if (!marks) return []
    const answered = drawn(page, spec.key, joins) ?? (spec.key === 'instructions' && hasInstructions(shape) ? `a place for them is made here: ${linkTo(page.from, instructionsPath(shape), 'instructions.md')}.` : undefined)
    return [`${spec.label}: ${answered ?? page.places.toWrite(afterColon(spec.hint))}`]
  })
  const decisions = decisionsOf(page.reading.doc)
    .filter((record) => record.about.some((entry) => isShape(entry) && entry.node === node.id && (entry.diagram ?? null) === diagram.id))
    .map((record) => `Decision ${tagOf(record)}: ${ended(mdText(record.title, 'cell'))}`)
  const others = typed.filter(([key]) => !known.some((spec) => spec.key === key)).map(([key, value]) => `${mdText(specs.find((spec) => spec.key === key)?.label ?? key, 'cell')}: ${typedValue(key, value)}`)
  return [...lines, ...decisions, ...others]
}

/** What a person set on a shape for a simulated run, with the two sentences that say what it is; nothing where nothing was set. */
function simulated(page: Page, { node, diagram }: Shape): string[] {
  if (page.noRun || node.factory === undefined) return []
  // The facts have lines of their own: the notes are asked of the shape without them.
  const set = shapeRunNotes(page.reading.doc, diagram.content, { ...node, factory: { ...node.factory, facts: undefined } })
  return set === '' ? [] : [`${ended(set[0].toUpperCase() + set.slice(1))}\n${SIMULATED}`]
}

/** A shape's page as Markdown blocks, its name a heading of `level` and its parts one level under it. */
export function shapeBlocks(page: Page, shape: Shape, level: number): string[] {
  const joins = page.reading.joins(shape)
  const flows = joins.filter((join) => join.role === 'flow')
  const under = level + 1
  const opened = page.reading.diagrams.find((diagram) => diagram.id !== null && diagram.id === shape.node.explodesTo)
  const set = simulated(page, shape)
  return [
    heading(level, mdText(shape.name, 'cell')),
    head(page, shape),
    ...(shape.own?.asks === undefined ? [] : [page.places.toWrite(shape.own.asks)]),
    ...part(under, 'What reaches it', flows.filter((join) => !join.out).map((join) => handOff(page, join))),
    ...part(under, 'Where its work goes', flows.filter((join) => join.out).map((join) => handOff(page, join))),
    ...part(under, 'What it calls and uses', callsAndUses(page, joins)),
    ...(opened ? [heading(under, 'The steps inside it'), inside(page, opened)] : []),
    ...part(under, 'What the drawing says of it', factLines(page, shape, true)),
    ...(set.length === 0 ? [] : [heading(under, 'Set for a simulated run'), ...set]),
  ]
}

/** Blocks as one file's text: an empty line between two, one line break at the end. */
export const pageText = (blocks: readonly string[]): string => `${blocks.join('\n\n')}\n`

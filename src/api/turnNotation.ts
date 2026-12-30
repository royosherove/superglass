import { KINDS } from '../model/defaults'
import { runsFrom } from '../model/factory'
import { NOTATION_ROLES, NOTATION_SHAPES, notationRole, NOTATIONS, notationTurns } from '../model/notations'
import type { NotationAsk, NotationLeft, NotationRole, NotationTurn, NotationTurns, WhyLeft } from '../model/notations'
import { diagramsById } from '../model/phases'
import type { ArchDocument, DiagramContent, ID, NodeItem } from '../model/types'
import { RULE_THING_WORK, writtenWork } from './batchKindsTell'
import { findConcept } from './conceptNamed'
import { show } from './fields'
import type { Fail, Fields } from './fields'
import { quoted } from './labelSaid'

/**
 * The operation `setNotation`: the drawing, or one diagram of it, written as a C4 model, as a threat model, in
 * plain shapes, with its services of AWS again, or as it was. Which shape becomes what is the table's to say
 * (../model/notations); this file reads what was sent, hands each turn to whoever lays it, and words the answer.
 */

/** Every word of `to`, with what a person calls it. */
export const NOTATION_NAMES: Readonly<Record<NotationAsk['to'], string>> = {
  c4: 'C4 model',
  threat: 'threat model',
  plain: 'plain shapes',
  aws: 'AWS services',
  none: 'as it was',
}
const NOTATION_WORDS = Object.keys(NOTATION_NAMES) as ReadonlyArray<NotationAsk['to']>

/** The most pairs that one `map` holds. */
export const MAP_MOST = 200

/** What a shape that turns tells of the work of its batch, in times of one that is written: it is made over twice, and its later phases with it. */
const TURN_TIMES = 4

/** The most shapes that an answer names of those that stay; the rest are counted. */
export const LEFT_NAMED = 8

/** One shape of a role, and several. */
const ROLE_NOUNS: Readonly<Record<NotationRole, readonly [string, string]>> = {
  person: ['person', 'people'],
  app: ['app', 'apps'],
  store: ['store', 'stores'],
  queue: ['queue', 'queues'],
  outside: ['outside system', 'outside systems'],
  boundary: ['boundary', 'boundaries'],
}

/** A service of AWS for the example of a `map`, where a role has one that comes to mind. */
const AWS_FOR_EXAMPLE: Partial<Record<NotationRole, string>> = { app: 'aws-lambda', store: 'aws-dynamodb', queue: 'aws-simple-queue-service' }

/** What the operation is handed: the drawing, and what the batch alone does or knows. */
export interface NotationDoor {
  doc: ArchDocument
  /** The one diagram that the operation names; null: the main one; undefined: every diagram. */
  diagram: ID | null | undefined
  fail: Fail
  warn: (line: string) => void
  /** Tells the count of the work of the batch, and ends the batch where that is past its bound. */
  tell: (work: number) => void
  /** Lays one turn on its shape. */
  lay: (turn: NotationTurn, to: NotationAsk['to']) => void
}

const several = (count: number, one: string, more = `${one}s`): string => `${count} ${count === 1 ? one : more}`

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The pairs of `map` by the ids of the catalogue; each word of it that is no shape of the catalogue is refused. */
function readMap(f: Fields, to: NotationAsk['to'], fail: Fail): Record<string, string> | undefined {
  const sent = f.peek('map')
  if (sent === undefined) return undefined
  if (to === 'none') fail('"map" says what a shape becomes, and "to" "none" gives each shape back what it was: leave "map" out.')
  if (!isPlainObject(sent)) return fail(`"map" must be an object that says what a shape becomes, like { "schedule": "c4-container" }, not ${show(sent)}.`)
  const pairs = Object.entries(sent)
  if (pairs.length > MAP_MOST) fail(`"map" holds ${pairs.length} pairs, and one operation takes ${MAP_MOST} at the most. Send the rest in an operation of its own.`)
  /** The refusal of a concept in the words of this field. */
  const inMap = (field: string): Fail => (message) => fail(message.replace(/^"concept" /, () => `${field} `))
  return Object.fromEntries(
    pairs.map(([was, becomes]) => {
      if (typeof becomes !== 'string') return fail(`"map" gives ${show(was)} ${show(becomes)}: give the id of a shape of the catalogue.`)
      return [findConcept(inMap('"map" names'), was).id, findConcept(inMap(`"map" gives ${show(was)}`), becomes).id]
    }),
  )
}

const refusedTo = (sent: unknown): string =>
  `"to" ${sent === undefined ? 'is required' : `${show(sent)} is not a notation`}. Notations: ${NOTATION_WORDS.map((word) => `"${word}" (${NOTATION_NAMES[word]})`).join(', ')}.`

/** What a shape was before any turn, as `map` names it: its id in the catalogue, else its outline. */
function wasSaid(node: NodeItem): string {
  const { concept, kind } = runsFrom(node)
  return concept ?? `a plain ${KINDS[kind].name.toLowerCase()}`
}

/** Why shapes stay, in the order an answer says it. What only a later phase draws is said last. */
const WHY: ReadonlyArray<{ why: WhyLeft | 'later'; says: string }> = [
  { why: 'partner', says: 'No counterpart' },
  { why: 'service', says: 'No service of AWS is said for' },
  { why: 'figure', says: 'A figure, a picture or an outline of their own' },
  { why: 'away', says: 'The pack of what they were is not here' },
  { why: 'phases', says: 'Turned, they would lose what they say of a later phase' },
  { why: 'later', says: 'Turned, but for what they become in a later phase' },
]

const whyOf = ({ from, why }: NotationLeft): WhyLeft | 'later' => (from === undefined ? why : 'later')

/** The shapes that stay, by cause: `LEFT_NAMED` of them by name, dealt out among the causes in turn, and the rest of each counted. */
function leftSays(left: readonly NotationLeft[], shapeOf: (at: NotationLeft) => NodeItem): string[] {
  const causes = WHY.map(({ why, says }) => ({ says, all: left.filter((one) => whyOf(one) === why), named: 0 })).filter(({ all }) => all.length > 0)
  for (let free = LEFT_NAMED, dealt = true; free > 0 && dealt; ) {
    dealt = false
    for (const cause of causes) {
      if (free === 0 || cause.named === cause.all.length) continue
      cause.named++
      free--
      dealt = true
    }
  }
  return causes.map(({ says, all, named }) => {
    const names = all.slice(0, named).map((one) => {
      const node = shapeOf(one)
      return `${node.label.trim() ? quoted(node.label) : 'no name'} (${[one.id, wasSaid(node), ...(one.from === undefined ? [] : [`from ${one.from} on`])].join(', ')})`
    })
    const rest = all.length - named
    return `${says}: ${[...names, ...(rest > 0 ? [`${rest} more`] : [])].join(', ')}.`
  })
}

/** What to send for the shapes that stay for want of a counterpart: an example of `map` for one of them, and the way for a plain outline. */
function howToChoose(to: NotationAsk['to'], left: readonly NotationLeft[], shapeOf: (at: NotationLeft) => NodeItem): string[] {
  const open = left.filter((one) => whyOf(one) === 'partner' || whyOf(one) === 'service').map((one) => runsFrom(shapeOf(one)))
  const notation = NOTATIONS.find((one) => one === to)
  const exampleFor = (concept: string): string | undefined => (notation ? NOTATION_SHAPES.app[notation] : AWS_FOR_EXAMPLE[notationRole(concept) ?? 'person'])
  const concept = open.find((sort) => sort.concept !== undefined && exampleFor(sort.concept) !== undefined)?.concept
  return [
    ...(concept === undefined ? [] : [`To choose one: "map": { ${JSON.stringify(concept)}: ${JSON.stringify(exampleFor(concept))} }.`]),
    ...(open.some((sort) => sort.concept === undefined) ? ['A plain outline takes a "concept" with updateShape; then send this again.'] : []),
  ]
}

/** How many of the turned shapes have each role, in the order of the table; the ones with none are counted together. */
function rolesSaid(turns: readonly NotationTurn[]): string {
  const roles = NOTATION_ROLES.map((role) => [turns.filter((turn) => turn.role === role).length, ...ROLE_NOUNS[role]] as const)
  const other = turns.filter((turn) => turn.role === undefined).length
  return [...roles.filter(([count]) => count > 0).map(([count, one, more]) => several(count, one, more)), ...(other > 0 ? [`${other} other`] : [])].join(', ')
}

/** What the operation did, in short sentences: what turned, what stayed and why, and what to send next. */
function saysOf(doc: ArchDocument, ask: NotationAsk, { turns, left, stand }: NotationTurns, resized: boolean): string {
  const diagrams = diagramsById(doc)
  const shapeOf = ({ diagram, id }: NotationLeft): NodeItem => (diagrams.get(diagram) as DiagramContent).nodes[id]
  const whole = left.filter((one) => one.from === undefined).length
  const all = turns.length + whole + stand
  const stays = [...(whole > 0 ? [`${whole} ${whole === 1 ? 'stays as it is' : 'stay as they are'}.`] : []), ...leftSays(left, shapeOf)]
  if (all === 0) return 'There is no shape here to turn: nothing changed.'
  if (ask.to === 'none') {
    if (turns.length === 0 && left.length === 0) return 'No shape has another notation: nothing changed.'
    return [`${several(turns.length, 'shape is what it was', 'shapes are what they were')} again.`, ...stays].join(' ')
  }
  const name = NOTATION_NAMES[ask.to]
  if (turns.length === 0) return [`Notation ${name}: no shape turned.`, ...(stand > 0 ? [`${several(stand, 'is', 'are')} written so already.`] : []), ...stays, ...howToChoose(ask.to, left, shapeOf)].join(' ')
  const inDiagrams = new Set(turns.map((turn) => turn.diagram)).size
  const hasKey = [...diagrams.values()].some(({ nodes }) => Object.values(nodes).some((node) => node.concept === THREAT_KEY))
  return [
    `Notation ${name}: ${turns.length} of ${several(all, 'shape')}${diagrams.size > 1 ? ` in ${several(inDiagrams, 'diagram')}` : ''} turned: ${rolesSaid(turns)}. Names, places and connectors stay.`,
    ...(stand > 0 ? [`${several(stand, 'was', 'were')} written so already.`] : []),
    ...stays,
    ...howToChoose(ask.to, left, shapeOf),
    ...(resized ? ['Some changed size: run check.'] : []),
    ...(ask.to === 'threat' && !hasKey ? [`Its key comes empty: { "op": "addShape", "concept": "${THREAT_KEY}" }, then an addShape "in" it for each row.`] : []),
    'To turn it back: "to": "none".',
  ].join(' ')
}

/** The shape of the pack Threat modelling that holds the key to its marks. The pack C4 model has none. */
const THREAT_KEY = 'threat-legend'

/** The ready-made shapes that a shape becomes in later phases, by what each was before any turn. */
const laterIds = (node: NodeItem): string[] =>
  (node.later ?? []).flatMap((entry) => {
    const was = 'was' in entry && entry.was !== undefined ? entry.was : 'concept' in entry ? entry.concept : undefined
    return typeof was === 'string' ? [was] : []
  })

/** Turns the drawing, or the one diagram that the operation names, and answers which shapes turned and what stayed. */
export function setNotationBy(f: Fields, { doc, diagram, fail, warn, tell, lay }: NotationDoor): { ids: ID[]; say: string } {
  const sent = f.peek('to')
  const to = NOTATION_WORDS.find((word) => word === sent) ?? fail(refusedTo(sent))
  const map = readMap(f, to, fail)
  f.finish()
  const ask: NotationAsk = { to, ...(map && { map }), ...(diagram !== undefined && { diagram }) }
  const asked = [...diagramsById(doc)].flatMap(([id, { nodes }]) => (diagram === undefined || diagram === id ? Object.values(nodes) : []))
  tell(RULE_THING_WORK * asked.length)
  const met = new Set(asked.flatMap((node) => [runsFrom(node).concept, ...laterIds(node)]))
  const unmet = Object.keys(map ?? {}).filter((was) => !met.has(was))
  if (unmet.length > 0) warn(`"map" names what no shape here was: ${unmet.slice(0, LEFT_NAMED).map((was) => show(was)).join(', ')}${unmet.length > LEFT_NAMED ? ` and ${unmet.length - LEFT_NAMED} more` : ''}. The outline says what each shape is, and what it was.`)
  const found = notationTurns(doc, ask)
  const contents = diagramsById(doc)
  const turned = found.turns.map((turn) => (contents.get(turn.diagram) as DiagramContent).nodes[turn.id])
  tell(TURN_TIMES * writtenWork(turned, { remade: true, phased: true }))
  // Worded of the drawing as it was: a shape that stays is not written to, and what turned is counted.
  const sizes = turned.map(({ size }) => ({ ...size }))
  for (const turn of found.turns) lay(turn, to)
  const resized = turned.some(({ size }, at) => size.width !== sizes[at].width || size.depth !== sizes[at].depth)
  return { ids: turned.map(({ id }) => id), say: saysOf(doc, ask, found, resized) }
}

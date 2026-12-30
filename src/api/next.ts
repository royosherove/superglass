import type { ArchDocument, ID } from '../model/types'
import { fixableSaid, operationWritten } from './checkCures'
import type { CheckAnswer, FixOperation } from './checkCures'
import type { LeftToFix } from './fixOperation'

/**
 * What an answer offers beside what was asked: one step that could come next, in one sentence, or none. Every such
 * sentence stands in this table. What an operation did or left wrong is said by its own answer, and a refusal
 * says its own way out: neither is a row here.
 *
 * An agent is likely to send what it reads here, so no row says a word of a drawing, and none names what deletes,
 * sends to others or installs.
 */

/** The doors an answer goes out by. */
export type Door = 'cli' | 'mcp' | 'http'

export const NEXT_IDS = ['layout-fix', 'nested-first', 'same-rule', 'check-fix', 'check-all', 'first-diagram'] as const
export type NextId = (typeof NEXT_IDS)[number]

/** A next step without its words: which row, and what the row speaks of. */
export interface NextFacts {
  id: NextId
  /** The diagram inside a shape that it is about. */
  diagram?: ID
  /** It is about every diagram of the drawing. */
  everywhere?: true
  /** How many things `fix` cures. */
  count?: number
  /** `count` is not all of them. */
  atLeast?: true
  /** With `count`: how many things the check found. */
  of?: number
}

/** A next step as an answer carries it. */
export interface Next extends NextFacts {
  say: string
}

/** What a door puts into a sentence: how it names the diagram, and for the command line the command and the place that were typed. */
export interface NextPlace {
  /** The diagram, as it is to be sent or typed. */
  diagram: string
  /** The command as it is typed on this machine, or a path to it. */
  command?: string
  /** What follows a command line to reach the same workspace: ` --dir "shelf"`. */
  place?: string
}

/** What a row names, as data, so that a test can hold that each of them exists. */
export interface Teaches {
  cli?: { command: string; options: readonly string[] }
  mcp?: { tool: string; fields: readonly string[] }
  op?: { op: string; fields: readonly string[] }
}

interface Row {
  teaches: Teaches
  say: (facts: NextFacts, place: NextPlace) => Record<Door, string>
}

const fixOf = ({ diagram, everywhere }: NextFacts): string => operationWritten({ op: 'fix', ...(everywhere ? { everywhere } : diagram === undefined ? {} : { diagram }) } satisfies FixOperation)

/** An id inside a drawing, where the app made it. Any other is a word of whoever drew. */
const insideSaid = (id: ID | undefined): string => (id !== undefined && /^g\d{1,9}$/.test(id) ? id : '<its id>')
const LOOK_INSIDE = 'Next: look at one level inside before you make more:'
const ONE_RULE = '{ "op": "updateWhere", ..., "everywhere": true }, without "diagram".'
const opsOf = (diagram: string): string => `POST /api/diagrams/${diagram}/ops`

/** Every offer, by its id. */
export const NEXT_ROWS: Readonly<Record<NextId, Row>> = {
  /** The layouts of a batch left something that `fix` cures. */
  'layout-fix': {
    teaches: { mcp: { tool: 'apply_ops', fields: ['ops'] }, op: { op: 'fix', fields: ['everywhere'] } },
    say: (facts) => {
      const said = `${facts.atLeast ? 'At least ' : ''}${facts.count ?? 0} of what is left may go with no shape moved: ${fixOf(facts.diagram === undefined ? facts : { ...facts, diagram: insideSaid(facts.diagram) })}.`
      return { cli: said, mcp: said, http: said }
    },
  },
  /** The first diagram inside a shape has something in it. */
  'nested-first': {
    teaches: { cli: { command: 'screenshot', options: ['in', 'view'] }, mcp: { tool: 'screenshot_diagram', fields: ['id', 'diagram', 'view'] } },
    say: ({ diagram: inside }, { diagram, command, place = '' }) => ({
      cli: `${LOOK_INSIDE} ${command} screenshot ${diagram} --in ${insideSaid(inside)} --view 3d${place}`,
      mcp: `${LOOK_INSIDE} screenshot_diagram {"id": "${diagram}", "diagram": "${insideSaid(inside)}", "view": "3d"}`,
      http: `${LOOK_INSIDE} POST /api/diagrams/${diagram}/export {"format": "png", "options": {"diagram": "${insideSaid(inside)}", "mode": "3d"}}`,
    }),
  },
  /** One rule was sent once for each level. */
  'same-rule': {
    teaches: { mcp: { tool: 'update_where', fields: ['everywhere'] }, op: { op: 'updateWhere', fields: ['everywhere'] } },
    say: () => {
      const said = `Next time one rule reaches every level: ${ONE_RULE}`
      return { cli: said, mcp: 'Next time one rule reaches every level: update_where with "everywhere": true, without "diagram".', http: said }
    },
  },
  /** The check found things that `fix` cures. */
  'check-fix': {
    teaches: { cli: { command: 'check', options: ['fix'] }, mcp: { tool: 'apply_ops', fields: ['ops'] }, op: { op: 'fix', fields: ['everywhere'] } },
    say: (facts, { diagram, command, place = '' }) => {
      const said = fixableSaid({ fixable: facts.count, fixableAtLeast: facts.atLeast }, facts.of ?? 0) ?? ''
      return {
        cli: `${said} (--json: each finding has its "cures"): ${command} check ${diagram} --fix${place}`,
        mcp: `${said}: apply_ops [${fixOf(facts)}]`,
        http: `${said}: ${opsOf(diagram)} [${fixOf(facts)}]`,
      }
    },
  },
  /** A folder of operations made its diagrams. */
  'check-all': {
    teaches: { cli: { command: 'check', options: ['all'] } },
    say: (_facts, { command, place = '' }) => {
      const said = `Next: ${command} check --all${place}`
      return { cli: said, mcp: said, http: said }
    },
  },
  /** The workspace is empty. */
  'first-diagram': {
    teaches: { cli: { command: 'new', options: [] }, mcp: { tool: 'create_diagram', fields: ['name'] } },
    say: (_facts, { command, place = '' }) => ({
      cli: `Create one with: ${command} new "My diagram"${place}`,
      mcp: 'Make one with create_diagram.',
      http: 'Make one with POST /api/diagrams.',
    }),
  },
}

/** A next step in the words of a door. */
export const nextSaid = (facts: NextFacts, door: Door, place: NextPlace): Next => ({ ...facts, say: NEXT_ROWS[facts.id].say(facts, place)[door] })

/** The next step of a check: how much of what it found `fix` cures. */
export function nextOfCheck({ findings, fixable = 0, fixableAtLeast }: Pick<CheckAnswer, 'findings' | 'fixable' | 'fixableAtLeast'>, fix: FixOperation): NextFacts | undefined {
  if (fixable === 0) return undefined
  return { id: 'check-fix', count: fixable, of: findings.length, ...(fixableAtLeast && { atLeast: true }), ...(fix.diagram !== undefined && { diagram: fix.diagram }), ...(fix.everywhere && { everywhere: true }) }
}

/** What a batch did, as its next step is chosen from. */
export interface BatchMoment {
  before: ArchDocument
  after: ArchDocument
  ops: readonly unknown[]
  /** What its layouts left that `fix` cures. */
  left: LeftToFix | null
}

/** The next step of a batch: of the rows that hold, the one that is worth most. */
export function nextOfBatch({ before, after, ops, left }: BatchMoment): NextFacts | undefined {
  if (left) return { id: 'layout-fix', count: left.count, ...(left.atLeast && { atLeast: true }), ...(left.diagram === 'everywhere' ? { everywhere: true } : left.diagram === null ? {} : { diagram: left.diagram }) }
  const inside = firstInside(before) === undefined ? firstInside(after) : undefined
  if (inside !== undefined) return { id: 'nested-first', diagram: inside }
  return sameRuleTwice(ops) ? { id: 'same-rule' } : undefined
}

/** The first inner diagram that holds a shape. */
const firstInside = (doc: ArchDocument): ID | undefined => Object.values(doc.diagrams ?? {}).find(({ nodes }) => Object.keys(nodes).length > 0)?.id

/** The most operations of a batch that are held against one another. */
export const MOST_RULES_COMPARED = 1_000

/** Whether a batch sent one rule to more than one diagram, each time by its name. */
function sameRuleTwice(ops: readonly unknown[]): boolean {
  const diagrams = new Map<string, unknown>()
  for (const op of ops.slice(0, MOST_RULES_COMPARED)) {
    const { op: name, diagram, everywhere, ...rule } = op as Record<string, unknown>
    if (name !== 'updateWhere' || everywhere === true) continue
    const said = JSON.stringify(rule)
    if (diagrams.has(said) && diagrams.get(said) !== diagram) return true
    diagrams.set(said, diagram)
  }
  return false
}

/** The rows that a batch is answered with. */
const OF_A_BATCH: readonly NextId[] = ['layout-fix', 'nested-first', 'same-rule']

/** Whether a value counts things: a whole number above nought. */
export const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0

/** The next step that the answer to a batch carries from elsewhere, where it is one that this build knows for a batch: a server may be of another version, and what answers may be none. */
export function readNext(answered: unknown): NextFacts | undefined {
  if (typeof answered !== 'object' || answered === null) return undefined
  const { id, diagram, everywhere, count, atLeast, of } = answered as Record<string, unknown>
  const known = OF_A_BATCH.find((one) => one === id)
  if (known === undefined) return undefined
  if ([count, of].some((value) => value !== undefined && !isCount(value)) || (diagram !== undefined && (typeof diagram !== 'string' || diagram.length > 64))) return undefined
  return { id: known, ...(typeof diagram === 'string' && { diagram }), ...(everywhere === true && { everywhere }), ...(isCount(count) && { count }), ...(atLeast === true && { atLeast }), ...(isCount(of) && { of }) }
}

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { isRecord, show } from '../../src/api/fields'
import { zoneOfNode } from '../../src/model/factory'
import type { ArchDocument } from '../../src/model/types'
import { UsageError } from '../errors'
import type { Io } from '../io'
import { pathSaid } from '../pathSaid'
import { expandHome } from '../where'
import { EXAMPLE_IDS } from './examples'
import type { ExampleId } from './examples'
import type { Own } from './nothingElse'
import { connectorsAt, connectorsBetween, isOrange, scenariosNamed, shapesNamed, the } from './reading'

/** One thing a person asks the agent, on a fresh copy of an example, with how the bench tells what came of it. */
export interface Ask {
  /** What its row is called. */
  name: string
  /** The example a fresh copy is made of. Null: an empty diagram. */
  example: ExampleId | null
  /** The person's message, word for word. */
  message: string
  /** The names of the example the message and its proof read: each fits exactly one shape, or one story, of it. */
  uses: readonly string[]
  /** Whether the drawing now holds what was asked. Left out where nothing can tell (an ask of a file). */
  proof?: (before: ArchDocument, after: ArchDocument) => boolean
  /** What may change: the ask's own things, or the whole drawing. Left out: what the turn added, and nothing that was there. */
  own?: 'everything' | ((before: ArchDocument, after: ArchDocument) => Own)
}

const shape = (doc: ArchDocument, name: string) => the(shapesNamed(doc, name), name)

const SCAN = 'Security scan'
const PULL_REQUEST = 'Pull request'
const CI = 'CI pipeline'
const between: Ask = {
  name: 'Add a shape after another',
  example: 'ticket-to-pull-request',
  message: `Add a ${SCAN.toLowerCase()} after ${PULL_REQUEST} and connect it.`,
  uses: [PULL_REQUEST, CI],
  // The work passes through the new shape: Pull request hands on to it, it hands on to CI pipeline, and Pull request no longer hands on to CI pipeline itself.
  proof: (before, after) => {
    const from = shape(before, PULL_REQUEST).id
    const to = shape(before, CI).id
    const through = shapesNamed(after, SCAN).some((scan) => connectorsBetween(after, from, scan.id).length > 0 && connectorsBetween(after, scan.id, to).length > 0)
    return through && connectorsBetween(after, from, to).length === 0
  },
  // The new shape, the connectors that touch it, and Pull request's connector to CI pipeline where it is gone.
  own: (before, after) => {
    const scans = shapesNamed(after, SCAN).map((scan) => scan.id)
    const passedBy = connectorsBetween(before, shape(before, PULL_REQUEST).id, shape(before, CI).id).filter((edge) => !(edge.id in after.edges))
    return { shapes: scans, connectors: [...scans.flatMap((scan) => connectorsAt(after, scan)), ...passedBy].map((edge) => edge.id) }
  },
}

const REVIEWERS = 'Reviewers'
const CODE_REVIEWERS = 'Code reviewers'
const rename: Ask = {
  name: 'Rename a shape',
  example: 'review-bottleneck',
  message: `Rename ${REVIEWERS} to ${CODE_REVIEWERS}.`,
  uses: [REVIEWERS],
  proof: (before, after) => after.nodes[shape(before, REVIEWERS).id]?.label === CODE_REVIEWERS,
  own: (before) => ({ shapes: [shape(before, REVIEWERS).id] }),
}

const MOVED = ['RAG DB', 'AWS context', 'LLM gateway'] as const
const ZONE = 'Loaded on demand'
const intoZone: Ask = {
  name: 'Move three shapes into a zone',
  example: 'ai-software-factory',
  message: `Move ${MOVED[0]}, ${MOVED[1]} and ${MOVED[2]} into ${ZONE}.`,
  uses: [...MOVED, ZONE],
  proof: (before, after) => {
    const zone = shape(before, ZONE).id
    return MOVED.every((name) => {
      const moved = after.nodes[shape(before, name).id]
      return moved !== undefined && zoneOfNode(after, moved)?.id === zone
    })
  },
  // The three, and the zone, which may grow to hold them.
  own: (before) => ({ shapes: [...MOVED, ZONE].map((name) => shape(before, name).id) }),
}

const STORY = 'A ticket becomes a merged pull request'
const NEW_TICKET = 'New ticket'
const CODING_AGENT = 'Coding agent'
const oneMoreStep: Ask = {
  name: 'Add a step to a story',
  example: 'ticket-to-pull-request',
  message: `Add one more step at the end of the story "${STORY}": the next ticket goes from ${NEW_TICKET} to ${CODING_AGENT}.`,
  uses: [STORY, NEW_TICKET, CODING_AGENT],
  // One step more, after the steps that were there, with one hop along the connector from New ticket to Coding agent.
  proof: (before, after) => {
    const was = the(scenariosNamed(before, STORY), STORY)
    const is = (after.factory?.scenarios ?? []).find((scenario) => scenario.id === was.id)
    if (is === undefined || is.steps.length !== was.steps.length + 1) return false
    const last = is.steps[is.steps.length - 1]
    const edge = last.hops.length === 1 ? after.edges[last.hops[0].edge] : undefined
    const asBefore = JSON.stringify(is.steps.slice(0, -1)) === JSON.stringify(was.steps)
    return asBefore && edge !== undefined && edge.source.nodeId === shape(before, NEW_TICKET).id && edge.target.nodeId === shape(before, CODING_AGENT).id
  },
  own: (before) => ({ scenarios: [the(scenariosNamed(before, STORY), STORY).id] }),
}

const MERGE_QUEUE = 'Merge queue'
const orange: Ask = {
  name: 'Make a shape orange',
  example: 'review-bottleneck',
  message: `Make ${MERGE_QUEUE} orange.`,
  uses: [MERGE_QUEUE],
  proof: (before, after) => isOrange(after.nodes[shape(before, MERGE_QUEUE).id]?.style.fill ?? ''),
  own: (before) => ({ shapes: [shape(before, MERGE_QUEUE).id] }),
}

/** A whole factory from one sentence, on an empty diagram: what counts is how clean the drawing is left. */
const drawing: Ask = {
  name: 'Draw a whole factory',
  example: null,
  message: "Draw a factory for: a help desk that answers customers' emails.",
  uses: [],
  // At least four shapes, each joined by a connector. A zone holds shapes and is joined by none.
  proof: (_before, after) => {
    const shapes = Object.values(after.nodes).filter((node) => node.kind !== 'zone')
    return shapes.length >= 4 && shapes.every((node) => connectorsAt(after, node.id).length > 0)
  },
  own: 'everything',
}

/** The tables of asks there are, by the name `--asks` takes. The first is the usual one. */
export const ASK_TABLES = {
  everyday: [between, rename, intoZone, oneMoreStep, orange],
  drawing: [drawing],
} as const satisfies Record<string, readonly Ask[]>

export const USUAL_ASKS = 'everyday' satisfies keyof typeof ASK_TABLES

const FILE_SHAPE = `a JSON list of asks, each { "message": "…", "example": "${EXAMPLE_IDS.join('" | "')}" } ("example" left out: an empty diagram)`

/** One ask of a file: a message and the example it is asked on. Nothing tells whether it was done as asked. */
function fileAsk(written: unknown, source: string): Ask {
  if (!isRecord(written) || typeof written.message !== 'string' || written.message.trim() === '') throw new UsageError(`${source} is not ${FILE_SHAPE}.`)
  const { message, example } = written
  if (example !== undefined && !EXAMPLE_IDS.includes(example as ExampleId)) throw new UsageError(`${source} names the example ${show(example)}. The examples there are: ${EXAMPLE_IDS.join(', ')}.`)
  return { name: message.length > 40 ? `${message.slice(0, 39)}…` : message, example: (example as ExampleId | undefined) ?? null, message, uses: [] }
}

/** The asks `--asks` names: one of the tables by its name, else a file of asks. */
export async function readAsks(written: string, io: Io): Promise<{ table: string; asks: readonly Ask[] }> {
  if (Object.hasOwn(ASK_TABLES, written)) return { table: written, asks: ASK_TABLES[written as keyof typeof ASK_TABLES] }
  const file = path.resolve(io.cwd, expandHome(written, io.home))
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch {
    throw new UsageError(`--asks takes ${Object.keys(ASK_TABLES).join(' or ')}, or a file: there is no file ${pathSaid(file)}.`)
  }
  let list: unknown
  try {
    list = JSON.parse(text)
  } catch {
    list = null
  }
  if (!Array.isArray(list) || list.length === 0) throw new UsageError(`${file} is not ${FILE_SHAPE}.`)
  return { table: file, asks: list.map((item) => fileAsk(item, file)) }
}

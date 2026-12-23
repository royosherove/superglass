import { quoted } from '../api/labelSaid'
import type { ArchDocument } from '../model/types'
import { counted, listed, named } from '../threats/text'
import { readResponseOrNot } from './responseRead'
import type { Named, ResponseRead, StepRead } from './responseRead'

/**
 * What a drawing shows as an incident response, as plain lines and as the same lists: the one writer for every
 * place that says it. Pure.
 *
 * - Every name, owner and word of a connector is the drawing's: in quotes that it cannot close, on one line, cut.
 *   The lists hold each as the lines say it.
 * - Every list has a bound, and what is not listed is counted. Where the names are long, fewer are listed: every
 *   count stands.
 * - It says what the drawing says: no line asks for anything, and no line says what a response is without.
 */

/** The most letters of the whole text, its line ends counted: about three screens, which a model reads for little. */
export const RESPONSE_LETTERS_MOST = 12_000

/** How many entries of each list one answer names. */
export interface Listed {
  incidents: number
  phases: number
  /** The shapes of one Response phase, and the Response actions that stand in none. */
  shapes: number
  /** The ways out of one fork. */
  ways: number
  evidence: number
}

/**
 * The first of these with which the text holds its letters. The first is what the help says: more than a
 * response on one sheet holds, and few enough to read. The last names nothing: its text is counts alone.
 */
export const LISTED: readonly Listed[] = [
  { incidents: 20, phases: 12, shapes: 30, ways: 6, evidence: 20 },
  { incidents: 10, phases: 12, shapes: 12, ways: 3, evidence: 10 },
  { incidents: 5, phases: 6, shapes: 6, ways: 2, evidence: 5 },
  { incidents: 3, phases: 3, shapes: 3, ways: 1, evidence: 3 },
  { incidents: 0, phases: 0, shapes: 0, ways: 0, evidence: 0 },
]

const IS = { step: 'step', action: 'Response action', fork: 'fork', evidence: 'Evidence' } as const

const IN_A_LINE = { step: 'a step', 'Response action': 'a Response action', fork: 'a fork', Evidence: 'Evidence' } as const

export interface WaySaid {
  /** The word on the connector, where it has one. */
  word?: string
  to: string
}

export interface ShapeSaid {
  name: string
  is: (typeof IS)[keyof typeof IS]
  /** Who holds it, where the shape says so. */
  owner?: string
  /** A fork's ways out that are listed, and how many more leave it. */
  ways?: WaySaid[]
  waysUnlisted?: number
}

export interface PhaseSaid {
  name: string
  shapes: ShapeSaid[]
  unlisted: number
}

export interface ResponseSaid {
  /** Whether the diagram holds a shape of the pack: where it holds none, nothing is listed. */
  drawn: boolean
  /** What was read, as counts. A Response action counts as a step. */
  read: { incidents: number; responsePhases: number; steps: number; forks: number; evidence: number }
  /** How many steps and forks name who holds them. */
  held: number
  incidents: string[]
  responsePhases: PhaseSaid[]
  /** The Response actions that stand in no Response phase. */
  actionsOutside: ShapeSaid[]
  evidence: Array<{ name: string; responsePhase?: string }>
  /** How many entries each list leaves out. */
  unlisted: { incidents: number; responsePhases: number; actionsOutside: number; evidence: number }
  /** How many diagrams inside shapes hold a shape of the pack: they are not read. */
  inside: number
}

/** What a door answers: the lists and the same as one text, or the one sentence of a drawing that was not read. */
export type ResponseTold = (ResponseSaid & { text: string }) | { notRead: string; text: string }

const LAST = 'Read from the drawing. It says nothing about how a real response goes.'

const NO_PACK = 'No shape of the pack Incident response is drawn in this diagram, so nothing is listed.'

const NAMES_TOO_LONG = 'The names are too long to list in one answer: the counts stand.'

const nameOf = ({ label, id }: Named): string => named(label, id)

const past = (all: number, most: number): number => Math.max(0, all - most)

function saidWith(read: ResponseRead, most: Listed): ResponseSaid {
  const shape = ({ is, owner, ways, ...step }: StepRead): ShapeSaid => ({
    name: nameOf(step),
    is: IS[is],
    ...(owner ? { owner: quoted(owner) } : {}),
    ...(ways ? { ways: ways.slice(0, most.ways).map(({ word, to }) => ({ ...(word ? { word: quoted(word) } : {}), to: nameOf(to) })), waysUnlisted: past(ways.length, most.ways) } : {}),
  })
  const all = [...read.phases.flatMap((phase) => phase.shapes), ...read.apart]
  const count = (...kinds: Array<StepRead['is']>): number => all.filter(({ is }) => kinds.includes(is)).length
  return {
    drawn: read.drawn,
    read: { incidents: read.incidents.length, responsePhases: read.phases.length, steps: count('step', 'action'), forks: count('fork'), evidence: read.evidence.length },
    held: all.filter(({ is, owner }) => is !== 'evidence' && owner).length,
    incidents: read.incidents.slice(0, most.incidents).map(nameOf),
    responsePhases: read.phases.slice(0, most.phases).map((phase) => ({ name: nameOf(phase), shapes: phase.shapes.slice(0, most.shapes).map(shape), unlisted: past(phase.shapes.length, most.shapes) })),
    actionsOutside: read.apart.slice(0, most.shapes).map(shape),
    evidence: read.evidence.slice(0, most.evidence).map(({ phase, ...kept }) => ({ name: nameOf(kept), ...(phase ? { responsePhase: nameOf(phase) } : {}) })),
    unlisted: {
      incidents: past(read.incidents.length, most.incidents),
      responsePhases: past(read.phases.length, most.phases),
      actionsOutside: past(read.apart.length, most.shapes),
      evidence: past(read.evidence.length, most.evidence),
    },
    inside: read.inside,
  }
}

function waysSaid({ ways = [], waysUnlisted = 0 }: ShapeSaid): string {
  if (ways.length + waysUnlisted === 0) return 'no connector leaves it'
  const more = waysUnlisted === 0 ? [] : [ways.length === 0 ? counted(waysUnlisted, 'way out', 'ways out') : `${waysUnlisted} more`]
  return [...ways.map(({ word, to }) => `${word === undefined ? '' : `${word} `}leads to ${to}`), ...more].join('; ')
}

const heldBy = ({ owner }: ShapeSaid): string => (owner === undefined ? '' : `held by ${owner}`)

function phaseLines({ name, shapes, unlisted }: PhaseSaid, at: number): string[] {
  const all = shapes.length + unlisted
  const counts = all === 0 ? 'no shape stands in it' : `${counted(all, 'shape', 'shapes')}${unlisted === 0 ? '' : `, the first ${shapes.length} listed`}`
  const lines = shapes.map((shape) => {
    const said = [`${shape.name}, ${IN_A_LINE[shape.is]}`, ...(shape.owner === undefined ? [] : [heldBy(shape)])].join(', ')
    return `- ${said}${shape.is === 'fork' ? `: ${waysSaid(shape)}` : ''}.`
  })
  return [`Response phase ${at + 1}, ${name}: ${counts}.`, ...lines]
}

/** The one line of the diagrams inside shapes, where one holds a shape of the pack. */
const insideLines = (inside: number): string[] => (inside === 0 ? [] : [`${counted(inside, 'diagram inside a shape holds', 'diagrams inside shapes hold')} shapes of the pack Incident response: not read here.`])

/** The lines of an answer. `names` is whether its lists name anything: where they name nothing, one line says so and the counts stand alone. */
function linesOf(said: ResponseSaid, names: boolean): string[] {
  const { read, unlisted } = said
  if (!said.drawn) return [NO_PACK, ...insideLines(said.inside)]
  const counts = [counted(read.incidents, 'Incident', 'Incidents'), counted(read.responsePhases, 'Response phase', 'Response phases'), counted(read.steps, 'step', 'steps'), counted(read.forks, 'fork', 'forks'), `${read.evidence} Evidence`]
  const nothing = [
    ...(read.incidents === 0 ? ['No Incident is drawn.'] : []),
    ...(read.responsePhases === 0 ? ['No Response phase is drawn.'] : []),
    ...(read.evidence === 0 ? ['No Evidence is drawn.'] : []),
    ...(read.steps + read.forks > 0 && said.held === 0 ? ['No step and no fork names who holds it.'] : []),
  ]
  const outside = said.actionsOutside.map((action) => `${action.name}${action.owner === undefined ? '' : ` (${heldBy(action)})`}`)
  const kept = said.evidence.map(({ name, responsePhase }) => `${name}${responsePhase === undefined ? '' : ` in the Response phase ${responsePhase}`}`)
  const lists = [
    ...(read.incidents === 0 ? [] : [`${read.incidents === 1 ? 'Incident' : 'Incidents'}: ${listed(said.incidents, said.incidents.length, unlisted.incidents)}.`]),
    ...said.responsePhases.flatMap(phaseLines),
    ...(unlisted.responsePhases === 0 ? [] : [`${counted(unlisted.responsePhases, 'more Response phase is', 'more Response phases are')} not listed.`]),
    ...(outside.length + unlisted.actionsOutside === 0 ? [] : [`In no Response phase, as a Response action: ${listed(outside, outside.length, unlisted.actionsOutside)}.`]),
    ...(read.evidence === 0 ? [] : [`Evidence: ${listed(kept, kept.length, unlisted.evidence)}.`]),
  ]
  const anyList = read.incidents + read.responsePhases + read.evidence + outside.length + unlisted.actionsOutside > 0
  return [`Read as an incident response: ${listed(counts, counts.length)}.`, ...nothing, ...(names ? lists : anyList ? [NAMES_TOO_LONG] : []), ...insideLines(said.inside), LAST]
}

/** What the drawing shows as an incident response: `RESPONSE_LETTERS_MOST` letters at the most. */
export function responseTold(doc: ArchDocument): ResponseTold {
  const answer = readResponseOrNot(doc)
  if ('notRead' in answer) return { notRead: answer.notRead, text: `${answer.notRead}\n` }
  const tell = (most: Listed): ResponseSaid & { text: string } => {
    const said = saidWith(answer.read, most)
    return { ...said, text: `${linesOf(said, most.phases > 0).join('\n')}\n` }
  }
  for (const most of LISTED.slice(0, -1)) {
    const told = tell(most)
    if (told.text.length <= RESPONSE_LETTERS_MOST) return told
  }
  return tell(LISTED[LISTED.length - 1])
}

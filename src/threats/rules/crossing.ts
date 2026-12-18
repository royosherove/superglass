import { quoted } from '../../api/labelSaid'
import type { ID } from '../../model/types'
import type { Drawing, ThreatRow } from '../check'
import type { Flow } from '../crossings'
import { travelSaid } from '../protocols'
import { listedBy, named } from '../text'

/**
 * The rule of a flow that crosses a trust boundary: what its words say of how it travels. No words, a protocol
 * that is not encrypted and words that name no protocol are each a row; an encrypted protocol is none. Flows of
 * one diagram that cross the same boundaries with the same fault are one row, and a flow that crosses several
 * boundaries is one row that names them.
 */

/** The most boundaries one sentence names; the row keeps them all. */
export const BOUNDARIES_NAMED = 6

type Fault = { kind: 'unsaid' } | { kind: 'plain'; word: string } | { kind: 'words'; said: string }

const KINDS = {
  unsaid: { code: 'crossing-unsaid', name: 'Protection not said', level: 'warning' },
  plain: { code: 'crossing-plain', name: 'Not encrypted', level: 'warning' },
  words: { code: 'crossing-words', name: 'Protection not said', level: 'hint' },
} as const satisfies Record<Fault['kind'], Pick<ThreatRow, 'code' | 'name' | 'level'>>

/** What is wrong with the words of a flow that crosses a boundary; nothing where they name an encrypted protocol. */
function faultOf(label: string): Fault | undefined {
  const travel = travelSaid(label)
  if (travel.says === 'nothing') return { kind: 'unsaid' }
  if (travel.says === 'plain') return { kind: 'plain', word: travel.word }
  return travel.says === 'words' ? { kind: 'words', said: quoted(label) } : undefined
}

/** How a sentence ends after the boundaries, for one flow and for several. */
function ending(fault: Fault, several: boolean): string {
  if (fault.kind === 'plain') return `as ${fault.word}, which anyone on the way can read and change.`
  if (fault.kind === 'unsaid') return several ? 'and do not say how they travel.' : 'and does not say how it travels.'
  return several ? 'and say what is sent, not how it is kept safe.' : `and says ${fault.said}: that is what is sent, not how it is kept safe.`
}

/** Gives each boundary that it is asked about a number of its own: the first 0, the next 1. */
function numbered(): (boundary: ID) => number {
  const numbers = new Map<ID, number>()
  return (boundary) => {
    const known = numbers.get(boundary)
    if (known !== undefined) return known
    numbers.set(boundary, numbers.size)
    return numbers.size - 1
  }
}

/**
 * Flows are one row where they have one fault (a plain protocol: the same one) and cross the same boundaries,
 * either way. The boundaries are told by their numbers, in the order of the numbers: thousands of numbers are
 * put in order far sooner than as many names.
 */
function rowKey(fault: Fault, flow: Flow, numberOf: (boundary: ID) => number): string {
  const crossed = new Int32Array(flow.crosses.length)
  flow.crosses.forEach(({ boundary }, at) => {
    crossed[at] = numberOf(boundary)
  })
  return `${JSON.stringify([fault.kind, fault.kind === 'plain' ? fault.word : ''])}${crossed.sort().join()}`
}

export function crossingRows({ diagramId, content, reading }: Drawing): ThreatRow[] {
  const name = (shape: ID): string => named(content.nodes[shape].label, shape)
  // In the order of the file: a row stands where its first flow does.
  const joined = new Map<string, { fault: Fault; flows: Flow[] }>()
  const numberOf = numbered()
  for (const flow of reading.flows) {
    if (flow.crosses.length === 0) continue
    const fault = faultOf(content.edges[flow.connector].label)
    if (!fault) continue
    const key = rowKey(fault, flow, numberOf)
    const row = joined.get(key)
    if (row) row.flows.push(flow)
    else joined.set(key, { fault, flows: [flow] })
  }
  return [...joined.values()].map(({ fault, flows }) => {
    const boundaries = flows[0].crosses.map(({ boundary }) => boundary)
    const { source, target } = content.edges[flows[0].connector]
    const subject = flows.length > 1 ? `${flows.length} flows cross` : `${name(source.nodeId)} to ${name(target.nodeId)} crosses`
    return {
      ...KINDS[fault.kind],
      sentence: `${subject} ${listedBy(boundaries, name, BOUNDARIES_NAMED)} ${ending(fault, flows.length > 1)}`,
      diagramId,
      flows: flows.map((flow) => flow.connector),
      boundaries,
    }
  })
}

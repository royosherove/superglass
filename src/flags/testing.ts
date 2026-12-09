import { readFileSync } from 'node:fs'
import { applyOps } from '../api/ops'
import type { Decision } from '../model/decisions'
import { createDocument } from '../model/defaults'
import type { ArchDocument, ScenarioStep } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'

/**
 * For the tests of the flags: a drawing as an agent draws it and changes it. Every version is a file as it is
 * read (fresh objects, nothing shared with the version before), which is what a page gets from the server.
 */

/** A version of a drawing as a page reads it from the server. */
export function asRead(doc: ArchDocument): ArchDocument {
  return parseDocument(JSON.parse(serializeDocument(doc))).doc
}

/** The drawing after a batch of operations, as it is read back. */
export function after(doc: ArchDocument, ops: readonly unknown[]): ArchDocument {
  return asRead(applyOps(doc, ops).doc)
}

const example = (file: string): unknown => JSON.parse(readFileSync(`skills/superglass/examples/${file}`, 'utf8'))

/** The skill's ticket line (Ticket, Coding agent, CI, Reviewer, Merged) with its story of six steps. */
export function ticketLine(): ArchDocument {
  const doc = createDocument('Ticket line')
  doc.id = 'd_ticket'
  const drawn = applyOps(doc, example('ticket-line.ops.json') as unknown[]).doc
  return after(drawn, [{ op: 'setScenario', scenario: 'Ticket to merge', ...(example('ticket-line.scenario.json') as object) }])
}

/** A shape, a connector or a layer of the top diagram by its name. */
export function idOf(doc: ArchDocument, name: string): string {
  const found = [...Object.values(doc.nodes), ...doc.layers].find((item) => ('label' in item ? item.label : item.name) === name) ?? Object.values(doc.edges).find((edge) => edge.label === name)
  if (!found) throw new Error(`Nothing is called "${name}"`)
  return found.id
}

/** The drawing with the records of its decisions changed as a file can write them (another number, another name kept of a shape), as it is read back. */
export function withRecords(doc: ArchDocument, change: (records: Decision[]) => Decision[]): ArchDocument {
  const records = change(structuredClone(doc.decisions!.records))
  return asRead({ ...doc, decisions: { given: Math.max(doc.decisions!.given, ...records.map((record) => record.number)), records } })
}

/** The drawing with the steps of its first scenario changed, as it is read back: what one step added, reworded, moved or removed leaves. */
export function withSteps(doc: ArchDocument, change: (steps: ScenarioStep[]) => ScenarioStep[]): ArchDocument {
  const [story, ...rest] = doc.factory!.scenarios
  return asRead({ ...doc, factory: { ...doc.factory!, scenarios: [{ ...story, steps: change([...story.steps]) }, ...rest] } })
}

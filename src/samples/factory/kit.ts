import { intendedFact } from '../../factory/advice'
import type { FindingCode } from '../../factory/advice'
import { edgeLookForRole } from '../../model/factory'
import type { ArchDocument, LinkRole, NodeFactory, WhatIf } from '../../model/types'
import { linkSpec } from '../builder'
import type { LinkSpec } from '../builder'
import { lineColor } from '../palette'

/**
 * What the AI factory examples are drawn with (docs/design/ai-factory-spec.md, 7.4).
 *
 * Each example is a document with scenarios of its own, built from the catalogue's concepts, so it runs on the
 * concepts' defaults and stores a number only where its story needs one.
 *
 * HOW THEY ARE LAID OUT, like the other examples (softwareFactory.ts): shapes stand on columns 240 apart and rows
 * 240 apart, which is room for the widest artwork, the name under it and a lane between two rows. No connector
 * touches the south side of a shape, where its name may hang: connectors leave by a side, run north-south along
 * the streets half way between two columns and east-west along the lanes half way between two rows, and arrive
 * from the north or from a side. Each layer is a band from north to south, so nothing covers anything else when
 * the 2D view lays the layers over each other.
 *
 * DRAWN AS THE APP DRAWS (7.4's third rule). A connector is drawn as what it is in a run, with the look and the
 * data flow `connectDefaults` gives its role when the connect tool makes it in AI factory: a hand-off solid, a
 * call thinner, a use dashed with a dot at its end, a relation dotted with no arrowhead; and a use and a relation
 * have their data flow off, so that in Basic packets travel the line and its calls and nothing else (the kit
 * stores a relation, so it is off between two shapes that stay out of a run too, where the Connect tool leaves it on).
 */

/** Column pitch and row pitch. */
export const PITCH = 240
/** How far a street is from the column west of it, and a lane from the row north of it. */
export const HALF = PITCH / 2

/** `count` column centres, 240 apart, centred on the origin. */
export function columns(count: number): number[] {
  return Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * PITCH)
}

const drawnAs = (role: LinkRole): LinkSpec => ({ style: edgeLookForRole(role), factory: { role } })

/** A hand-off: the work travels on along it. */
export const handOff: LinkSpec = drawnAs('flow')
/** A call: something goes out and its answer comes back, the work stays where it is. */
export const call: LinkSpec = drawnAs('call')
/**
 * While it works, the shape at the start holds one unit of the shape at the end. Nothing travels along it in
 * Basic's data flow: no packet goes to a computer (7.4's third rule; 16, check 26).
 */
export const uses: LinkSpec = linkSpec(drawnAs('uses'), { flow: { enabled: false } })
/** A relationship only: nothing travels along it, in a run or in Basic's data flow. */
export const relation: LinkSpec = linkSpec(drawnAs('link'), { flow: { enabled: false } })

/**
 * A hand-off taken only by work whose visit ended this way, with the outcome as the connector's label (`label`
 * when the outcome's name is not a word: "gave up" for `gaveUp`). A way back or a way out is drawn in colour.
 */
export function on(outcome: string, look: 'plain' | 'bad' | 'warn' = 'plain', label: string = outcome): LinkSpec {
  const color = look === 'bad' ? lineColor('red') : look === 'warn' ? lineColor('orange') : undefined
  return linkSpec(handOff, { label, factory: { on: outcome }, ...(color ? { style: { color } } : {}) })
}

/**
 * "That is intended", as the Build view writes it at a shape: what its checks of those names would say there
 * is how the factory is meant to be, so it is not listed.
 */
export const intended = (...codes: FindingCode[]): Pick<NodeFactory, 'facts'> => ({ facts: Object.fromEntries(codes.map((code) => [intendedFact(code), 'yes'])) })

/**
 * "Skip it", for a what-if (10.6, rule 9): the shape passes work straight through, at once and for nothing, by
 * the way its first outcome leaves. It is a ready-made set of changes and not a property, so it is written here
 * to the letter, and Simulate reads a change that sets exactly this as "is skipped". The connectors stay as
 * they are: give the shape's first outcome, the one whose hand-off the work is to leave by ("approved" of a
 * reviewer).
 */
export function skipped(firstOutcome: string): Partial<NodeFactory> {
  return {
    by: 'code',
    workers: 0,
    takes: 0,
    varies: 0,
    hours: 'always',
    outcomes: { [firstOutcome]: 1 },
    cost: 0,
    costPerHour: 0,
    tokens: 0,
    fails: 0,
    catches: 0,
  }
}

/**
 * Says which thing to try of the Bottleneck view's playbook each of an example's own what-ifs is
 * (ai-factory-toc.md, T5.3 and T5.4; `WhatIf.play`), by the what-if's key: `{ six_reviewers: 'oneMore' }`. So an
 * example's own what-ifs stand in their places in the playbook, and trying that entry puts the example's what-if
 * on the stage instead of making a second one of the same changes. Every what-if of that key gets it, in
 * whichever scenario it stands; a key that no what-if of the example has is a mistake, and is said so.
 * Nothing else of the document is touched.
 */
export function withPlays(doc: ArchDocument, plays: Readonly<Record<string, string>>): ArchDocument {
  if (!doc.factory) throw new Error('withPlays: the example has no scenarios')
  const found = new Set<string>()
  const scenarios = doc.factory.scenarios.map((scenario) => {
    if (!scenario.whatIfs) return scenario
    const whatIfs = scenario.whatIfs.map((whatIf): WhatIf => {
      const key = whatIf.id.replace(/^w_/, '')
      if (!Object.hasOwn(plays, key)) return whatIf
      found.add(key)
      const { id, name, about, changes, ...rest } = whatIf
      // In the order a file has them: the thing to try after what it is about, before what it changes.
      return { id, name, ...(about !== undefined ? { about } : {}), ...rest, play: plays[key], changes }
    })
    return { ...scenario, whatIfs }
  })
  const missing = Object.keys(plays).filter((key) => !found.has(key))
  if (missing.length > 0) throw new Error(`withPlays: "${doc.name}" has no what-if ${missing.map((key) => `"${key}"`).join(', ')}`)
  return { ...doc, factory: { ...doc.factory, scenarios } }
}

/**
 * How the "about" of a scenario that sends many pieces of work ends, after a colon: stepping shows one piece of
 * work hop by hop, and what such a scenario is about (a line, a pool that runs out, a budget) is only seen in
 * time. It is the end of the second sentence and not a third: an "about" is one or two sentences (2.2).
 */
export const IN_TIME = 'watch it in Simulate'

export const MINUTE = 60
export const HOUR = 3600
export const DAY = 86_400

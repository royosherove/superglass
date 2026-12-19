import { formatCount, openScenario, pickScenario } from '../../factory'
import { factoryOf, hasLoad, isTour, lastsWords, loadWords } from '../../model/factory'
import { nameTyped } from '../../model/line'
import { scenariosListed } from '../../model/scenarioNamed'
import type { ArchDocument, ID, Scenario } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isBuiltInScenario, renameScenarioInHand } from './shell'
import { inSentence, keepsArrivingFor } from './shellWords'

/**
 * The scenarios as the picker lists them, and what its actions do (docs/design/ai-factory-spec.md, 2.4; docs/
 * design/ai-factory-core.md, 1.3). The top half is pure; the bottom half drives the stores. No React here.
 *
 * The picker's rows run the `scenario.*` commands (src/commands/defs/factory.ts), which do the same as the
 * actions below; the actions are what a row does while no such command is registered.
 */

/** One row of the picker's list: three parts, each with a place of its own in the row. */
export interface ScenarioRow {
  id: ID
  name: string
  /** What it holds, in muted ink beside the name: "a story of 12 steps", "40 at once", "work keeps arriving for 5 days". */
  holds: string
  /** Its one-line "about", on a line of its own under the name; '' when it has none. */
  about: string
  inHand: boolean
  builtIn: boolean
}

/**
 * In how many steps a scenario is told, as the playback bar and the Story tab count them ("Step 12 of 12"): a
 * step that has a hop and no caption is told together with the step before it (4.6, "folded steps"; the reader's
 * `toldBeats`), so a path of sixteen connectors may be told in twelve. The first step is never told with
 * another, and a caption with no hop is always a step of its own. Read from the scenario alone: the one thing a
 * run knows better is a silent step that goes into another diagram, which the stage tells by itself.
 */
export function toldSteps(scenario: Pick<Scenario, 'steps'>): number {
  const steps = Array.isArray(scenario.steps) ? scenario.steps : []
  return steps.filter((step, at) => at === 0 || (step.hops?.length ?? 0) === 0 || (step.say ?? '').trim() !== '').length
}

/**
 * What a scenario sends, as the window says it: the picker's line and, with a capital, the line under the
 * scenario's name on Simulate's and Bottleneck's cards. The model's own words ("40 at once", "one piece of work",
 * "a tour") but for a stream, which a person reads as "work keeps arriving for 5 days": the model's length after
 * the window's stem. The model keeps "a stream for 5 days" for a script (`loadWords`).
 */
export function loadSaid(doc: ArchDocument, scenario: Scenario): string {
  const lasts = lastsWords(scenario)
  return lasts === null ? loadWords(doc, scenario) : inSentence(keepsArrivingFor(lasts))
}

/**
 * What a scenario holds, as its row says it (2.4): "a story of 12 steps" when it has steps, and what it sends
 * beside its lead (`loadSaid`: "40 at once", "work keeps arriving for 5 days") when it has a load, or "a tour"
 * when it tells the drawing and sends nothing. With neither steps nor a load: "one piece of work".
 */
export function scenarioHolds(doc: ArchDocument, scenario: Scenario): string {
  const steps = toldSteps(scenario)
  const told = steps > 0 ? `a story of ${formatCount(steps)} ${steps === 1 ? 'step' : 'steps'}` : ''
  const sends = loadSaid(doc, scenario)
  if (hasLoad(scenario) || isTour(scenario)) return told ? `${told}, ${sends}` : sends
  return told || sends
}

/** A name to list a scenario by: its own, or a plain word for one that has none. */
export function scenarioName(scenario: Pick<Scenario, 'name'>): string {
  return scenario.name.trim() || 'Untitled scenario'
}

/** The document's scenarios in their order, then the built-in ones; `inHand` is the id of the one in hand. */
export function scenarioRows(doc: ArchDocument, inHand: ID): { own: ScenarioRow[]; builtIn: ScenarioRow[] } {
  const row = (scenario: Scenario, builtIn: boolean): ScenarioRow => {
    return {
      id: scenario.id,
      name: scenarioName(scenario),
      holds: scenarioHolds(doc, scenario),
      about: typeof scenario.about === 'string' ? scenario.about.trim() : '',
      inHand: scenario.id === inHand,
      builtIn,
    }
  }
  const own = factoryOf(doc).scenarios
  return {
    own: own.map((scenario) => row(scenario, false)),
    // The built-in ones that a list shows stand after the document's own.
    builtIn: scenariosListed(doc, inHand).slice(own.length).map((scenario) => row(scenario, true)),
  }
}

/** "Scenario 1", or the first number no scenario of the list is called by. */
export function freeScenarioName(names: readonly string[]): string {
  const taken = new Set(names.map((name) => name.trim().toLowerCase()))
  for (let n = names.length + 1; ; n++) {
    const name = `Scenario ${n}`
    if (!taken.has(name.toLowerCase())) return name
  }
}

/**
 * The scenario to take in hand when `id` is deleted: the one after it in the document, the one before it when
 * it was the last, null (the first of what is left: a built-in one) when it was the only one.
 */
export function afterDeleting(own: readonly Pick<Scenario, 'id'>[], id: ID): ID | null {
  const at = own.findIndex((scenario) => scenario.id === id)
  if (at < 0) return null
  return own[at + 1]?.id ?? own[at - 1]?.id ?? null
}

/* ------------------------------------------------------------------ the actions */

/** The scenario in hand, resolved, and whether it is one of the built-in ones. */
export function scenarioInHand(): { scenario: Scenario; builtIn: boolean } {
  const scenario = openScenario()
  return { scenario, builtIn: isBuiltInScenario(useDoc.getState().doc, scenario.id) }
}

export { isBuiltInScenario }

/** Takes a scenario in hand, as a person choosing it does: it is remembered for this document. */
export function takeScenario(id: ID): void {
  pickScenario(id)
}

/**
 * A new scenario after the document's last one: one piece of work, no steps, a Monday morning. It is taken in
 * hand and its name is ready to be typed in the strip. One undo step takes it away again.
 */
export function newScenario(): ID {
  const store = useDoc.getState()
  const id = store.addScenario({ name: freeScenarioName(factoryOf(store.doc).scenarios.map((scenario) => scenario.name)) })
  pickScenario(id)
  renameScenarioInHand()
  return id
}

/** A copy of the scenario in hand, taken in hand. A built-in one becomes a scenario of the document that way. */
export function duplicateScenarioInHand(): ID | null {
  const copy = useDoc.getState().duplicateScenario(openScenario().id)
  if (copy !== null) pickScenario(copy)
  return copy
}

/** Deletes the scenario in hand and takes its neighbour in hand. False for a built-in one, which stays. */
export function deleteScenarioInHand(): boolean {
  const store = useDoc.getState()
  const { id } = openScenario()
  if (isBuiltInScenario(store.doc, id)) return false
  const next = afterDeleting(factoryOf(store.doc).scenarios, id)
  store.removeScenario(id)
  pickScenario(next)
  return true
}

/** Renames a scenario of the document: one undo step. A name that is empty or the same changes nothing. */
export function renameScenario(id: ID, name: string): boolean {
  const store = useDoc.getState()
  const scenario = factoryOf(store.doc).scenarios.find((candidate) => candidate.id === id)
  const next = nameTyped(name)
  if (!scenario || !next || next === scenario.name) return false
  store.updateScenario(id, { name: next })
  return true
}

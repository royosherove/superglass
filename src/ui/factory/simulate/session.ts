import { toast } from '../../../commands/context'
import { runCommand } from '../../../commands/registry'
import { editableScenario, engine, factoryGraph, noteTrial, openScenario, pickScenario, runReader, useRun } from '../../../factory'
import type { RunState } from '../../../factory'
import type { Fix } from '../../../factory/advice'
import type { FactoryGraph, RunReader } from '../../../factory/engine/types'
import { servedBy } from '../../../factory/findings'
import { KEEP_ARRIVING_FIRST } from '../../../factory/words/loadTitles'
import { flattenToRoot, subDiagramsOf, trailOf } from '../../../model/diagrams'
import { factoryOf } from '../../../model/factory'
import type { ArchDocument, DiagramContent, EdgeFactory, FactoryRun, ID, NodeFactory, NodeItem, NodeRef, Scenario, ScenarioChange, StationId } from '../../../model/types'
import { FACTORY_LIMITS } from '../../../model/validate'
import { closeTo, openDiagramOf, useDiagramTransition, whenDiagramSteady } from '../../../scene/diagramTransition'
import { historyStep, useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { MenuItem } from '../../kit'
import { openFinding, openView } from '../shell'
import { everyFor, expand, FACTORY_PRESETS, LENGTHS, lengthPatch, offersFor, RATES, SHAPE_PRESETS } from './model/presets'
import type { Offer } from './model/presets'
import { shapeToChange } from './model/verdict'
import {
  addWhatIf,
  adoptPatches,
  deleteWhatIf,
  duplicateWhatIf,
  holdsExactly,
  inForce,
  keepInScenario,
  markWhatIf,
  MOST_LOAD,
  nodeRefOf,
  pushAnswer,
  removeChange,
  renameWhatIf,
  resetTargets,
  stationsOf,
  tryChange,
  WHAT_IF_LIMITS,
  whatIfOf,
  whatIfsOf,
  writePush,
} from './model/whatIf'
import type { PushRefused, Target, WhatIf } from './model/whatIf'
import { useSimulate } from './store'

/**
 * The one code path by which the Simulate view changes anything (docs/design/ai-factory-spec.md, 10; the
 * view's own design, docs/design/ai-factory-simulate.md, 4 to 6): the document through `useDoc`, the run on
 * the stage through `useRun`, the selection through `useUI`. The card, the panel, the dock and the commands
 * all call the functions below, so that a what-if made from the card, from the panel and from a key is made
 * the same way.
 *
 * What a what-if is and how a change goes into one is `model/whatIf.ts`; this file is the only one that hands
 * it a draft of the scenario and the only one that says which what-if is on the stage. Every action that
 * writes the document is one undo step, and one that is turned down writes nothing. The scenario in hand never
 * changes by itself (2.3): nothing here takes another one in hand, and which part of it plays is the runtime's
 * to say (`useRun.wantPart`, 5.3).
 */

/* --------------------------------------------------------------- the runtime's part */

/**
 * The runtime can put a what-if on the stage (the design's 11.1: `useRun.whatIf`, `setWhatIf`, and a run
 * compared with "No what-if" or with another what-if). It can; this stays for the pieces that ask before they
 * offer what needs it.
 */
export function canStage(): boolean {
  return typeof useRun.getState().setWhatIf === 'function'
}

/* ------------------------------------------------------------------ what is held to */

/** Why a press of "Double the work that arrives" changes nothing, as its toast says it (4.6). */
const NOT_DOUBLED: Readonly<Record<PushRefused, string>> = {
  listed: `This scenario sends only the work it lists, so no work arrives by itself to double. ${KEEP_ARRIVING_FIRST}.`,
  silent: 'Nothing sends work here, so there is no work to double.',
  most: `${MOST_LOAD} times the work is as far as doubling goes.`,
}
/** What a press says when twice the work on the stage is what the scenario sends with no what-if: the stage would else seem to have lost its what-if. */
const TWICE_IS_THE_SCENARIO = 'The scenario itself sends twice that work, so “No what-if” is shown now.'
/** How far down the list of where work waits "Go to where work waits most" goes before it starts again. */
const WAITS_RANKED = 5

/** The most a number of a run property may be (`FACTORY_LIMITS`); none is below 0. */
const AT_MOST: Readonly<Record<string, number>> = {
  workers: FACTORY_LIMITS.workers,
  takes: FACTORY_LIMITS.seconds,
  patience: FACTORY_LIMITS.seconds,
  every: FACTORY_LIMITS.seconds,
  holds: FACTORY_LIMITS.work,
  gathers: FACTORY_LIMITS.work,
  laps: FACTORY_LIMITS.times,
  times: FACTORY_LIMITS.times,
  cost: FACTORY_LIMITS.money,
  costPerHour: FACTORY_LIMITS.money,
  budget: FACTORY_LIMITS.money,
  tokens: FACTORY_LIMITS.tokens,
  varies: 1,
  fails: 1,
  share: 1,
}

/** The numbers a file keeps whole (how many at once, wait, gather, come back; how often a call is made): a fraction is rounded as the validator rounds it. */
const WHOLE: ReadonlySet<string> = new Set(['workers', 'holds', 'gathers', 'laps', 'times'])

type FactorySet = Partial<NodeFactory> | Partial<EdgeFactory>

/**
 * A change's numbers as a file keeps them, so that nothing comes back "repaired" after a reload: inside the
 * limits, and whole where a file keeps them whole. What should be a number and is none (a text, nothing that
 * can be counted) is left out.
 */
function withinLimits(set: FactorySet): FactorySet {
  const out: Record<string, unknown> = {}
  for (const [field, value] of Object.entries(set)) {
    if (value === undefined) continue
    if (typeof value === 'number' || Object.hasOwn(AT_MOST, field)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue
      const held = Math.min(AT_MOST[field] ?? Number.MAX_SAFE_INTEGER, Math.max(0, value))
      out[field] = WHOLE.has(field) ? Math.round(held) : held
    } else if (field === 'outcomes' && typeof value === 'object' && value !== null) {
      const shares: Record<string, number> = {}
      for (const [name, share] of Object.entries(value as Record<string, unknown>)) {
        if (typeof share === 'number' && Number.isFinite(share)) shares[name] = Math.min(1, Math.max(0, share))
      }
      out[field] = shares
    } else {
      out[field] = value
    }
  }
  return out as FactorySet
}

/**
 * Why an edit was turned down, in words for a toast; with no words it is turned down without one (there was
 * nothing to do). Thrown inside a change of the scenario, so that nothing of it is written.
 */
class Refusal extends Error {}

/** Runs an edit that may be turned down: says why and returns null when it was. */
function unlessRefused<T>(work: () => T): T | null {
  try {
    return work()
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    if (error.message) toast(error.message)
    return null
  }
}

const TOO_MANY_CHANGES = `A what-if holds ${WHAT_IF_LIMITS.changes} changes at most.`
const TOO_MANY_OWN = `A scenario holds ${FACTORY_LIMITS.changes} changes of its own at most.`

/** Several writes as one undo step. Inside a gesture that is open already (a held arrow) they join it. Nothing is written when it throws. */
function oneStep<T>(work: () => T): T {
  if (useDoc.getState().inGesture()) return work()
  useDoc.getState().begin()
  try {
    const result = work()
    useDoc.getState().commit()
    return result
  } catch (error) {
    useDoc.getState().cancel()
    throw error
  }
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => sameValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
}

function sameTarget(a: ScenarioChange['target'], b: Target): boolean {
  if ('node' in a) return 'node' in b && a.node === b.node && (a.diagram ?? null) === (b.diagram ?? null)
  if ('edge' in a) return 'edge' in b && a.edge === b.edge && (a.diagram ?? null) === (b.diagram ?? null)
  return false
}

/** A label on one line, for a sentence. */
function nameOf(label: string | undefined): string {
  return label?.replace(/\s+/g, ' ').trim() || 'A shape with no name'
}

/* ------------------------------------------------- reading, and the scenario in hand */

/** The what-if on the stage; null is "No what-if". */
export function onStage(): WhatIf | null {
  return whatIfOf(openScenario(), useRun.getState().whatIf)
}

/**
 * What the run on the stage is compared with, as the runtime calls it (`comparing.name`, 5.2): "No what-if", a
 * what-if's or a kept run's name, "As drawn", "Before my last change". Null when it is compared with nothing.
 */
export function comparedName(): string | null {
  return useRun.getState().comparing?.name ?? null
}

/** The selection as what a change names: a shape or connector of the open diagram (`diagram` when that is one inside a shape). */
export function targetsOfSelection(): Target[] {
  const { doc } = useDoc.getState()
  const { selection } = useUI.getState()
  const diagram = doc.openDiagramId ?? null
  const nodes: Target[] = selection.nodeIds.filter((id) => doc.nodes[id]).map((node) => (diagram === null ? { node } : { node, diagram }))
  const edges: Target[] = selection.edgeIds.filter((id) => doc.edges[id]).map((edge) => (diagram === null ? { edge } : { edge, diagram }))
  return [...nodes, ...edges]
}

/**
 * The built-in scenario each copy made here was copied from. An undo that takes the copy back puts the
 * built-in one in hand again, and a redo the copy: without it the stores fall back to the document's first.
 */
const copiedFrom = new Map<ID, ID>()

/**
 * Changes the scenario in hand, in one undo step. A built-in scenario is not in the document: it is copied
 * into it first, the copy becomes the scenario in hand, and the copy and the change are the same step.
 * Returns the id of the scenario that was changed. Nothing is written when `change` throws.
 */
export function editScenario(change: (draft: Scenario) => void): ID {
  const hand = openScenario()
  const mine = !useDoc.getState().inGesture()
  let id = hand.id
  try {
    oneStep(() => {
      id = editableScenario(hand.id)
      if (id !== hand.id) copiedFrom.set(id, hand.id)
      useDoc.getState().updateScenario(id, change)
    })
  } catch (error) {
    if (mine && id !== hand.id) {
      // The copy went with the step that was taken back: the built-in scenario is in hand, as it was.
      copiedFrom.delete(id)
      pickScenario(hand.id, { remember: false })
    }
    throw error
  }
  return id
}

/**
 * "Keep work arriving for the whole run" and "Send only the work this scenario lists" (10.3): the SAME scenario gets the load, so its name, its
 * steps and its lead stay what they were and Build and Story go on telling the same story. A stream needs a
 * length: one that runs "until the work is done" (`clock.lasts` 0) gets a working day, and only a name that
 * was a length's follows the length. Which part plays is not said here: the runtime applies what the open
 * view plays again when the scenario in hand gains or loses its load (`useRun.wantPart`, 5.3).
 */
export function setLoad(load: Scenario['load']): void {
  const scenario = openScenario()
  if ((load !== 'one' && load !== 'stream') || scenario.load === load) return
  const day = load === 'stream' && !(scenario.clock.lasts > 0) ? lengthPatch(scenario, 'day') : null
  editScenario((draft) => {
    draft.load = load
    if (!day) return
    draft.clock = { ...day.clock }
    if (day.name !== undefined) draft.name = day.name
  })
}

/**
 * "Runs for": one of the lengths of 7.4. A scenario that still has the name of a length takes the new length's
 * name. A length that does not go with how the scenario's work arrives is turned down, whoever asks: "Until the
 * work is done" is for "Only what is listed here", because a stream never is done.
 */
export function setLength(id: string): void {
  const length = LENGTHS.find((one) => one.id === id)
  if (!length) return
  const scenario = openScenario()
  if (length.load !== undefined && length.load !== scenario.load) {
    toast(`Work that keeps arriving is never done. "${length.name}" needs a scenario that sends only the work it lists.`)
    return
  }
  const patch = lengthPatch(scenario, id)
  if (sameValue(patch.clock, scenario.clock) && (patch.name === undefined || patch.name === scenario.name)) return
  editScenario((draft) => {
    draft.clock = { ...patch.clock }
    if (patch.name !== undefined) draft.name = patch.name
  })
}

/**
 * The rate of a source in this scenario (a row of `RATES`): a change of `every` among the scenario's own
 * changes, for the whole run. "As drawn", or the rate that is drawn, takes the change out again.
 */
export function setSourceRate(target: NodeRef, rate: string): void {
  if (!RATES.some((row) => row.id === rate)) return
  const [station] = stationsOf(factoryGraph(), target)
  if (!station) return
  const asked = everyFor(rate, station.every)
  // Null: as drawn. Undefined: not a number anyone meant.
  const every = asked === null || asked === station.every ? null : (withinLimits({ every: asked }) as Partial<NodeFactory>).every
  if (every === undefined) return
  const everyOf = (change: ScenarioChange | undefined): number | undefined => (change?.set as Partial<NodeFactory> | undefined)?.every
  const held = (change: ScenarioChange): boolean => sameTarget(change.target, target) && change.from === undefined && change.until === undefined && everyOf(change) !== undefined
  const now = openScenario().changes.find(held)
  if (every === null ? !now : everyOf(now) === every) return
  unlessRefused(() =>
    editScenario((draft) => {
      const at = draft.changes.findIndex(held)
      if (at < 0) {
        if (draft.changes.length >= FACTORY_LIMITS.changes) throw new Refusal(TOO_MANY_OWN)
        if (every !== null) draft.changes.push({ target: { ...target }, set: { every } })
        return
      }
      const set = draft.changes[at].set as Partial<NodeFactory>
      if (every !== null) set.every = every
      else if (Object.keys(set).length > 1) delete set.every
      else draft.changes.splice(at, 1)
    }),
  )
}

/** Takes one of the scenario's own changes out: a row of "In this scenario". */
export function dropOwnChange(index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= openScenario().changes.length) return
  editScenario((draft) => {
    draft.changes.splice(index, 1)
  })
}

/**
 * Takes one expectation of the scenario in hand away, where "What this scenario should reach" lists it: the
 * one at that place in the scenario's order. One undo step; an index that names none does nothing.
 */
export function dropExpectation(index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= openScenario().expects.length) return
  editScenario((draft) => {
    draft.expects.splice(index, 1)
  })
}

/* --------------------------------------------------------------------- what-ifs */

/** What a run is compared with, as `compareWith` is asked for it; null when it is compared with nothing. */
type Compared = 'noWhatIf' | 'asDrawn' | { whatIf: ID } | { kept: ID } | null

function comparedOf(comparing: RunState['comparing']): Compared {
  if (!comparing) return null
  if (comparing.what === 'kept') return { kept: comparing.summary.id }
  if (comparing.what === 'whatIf') return typeof comparing.whatIf === 'string' ? { whatIf: comparing.whatIf } : null
  // A record in hand is not something this view can ask for again by its name: there is nothing to put back.
  if (comparing.what === 'run') return null
  return comparing.what
}

/** The what-if on the stage and the scenario it is of, as the runtime last said; null for "No what-if". */
let there: { scenario: ID; whatIf: ID } | null = null

/**
 * The what-ifs that were on the stage when they went out of the document (written into the drawing, made part of
 * the scenario, deleted, or their making taken back), each with what it was compared with then. What is on the
 * stage and what it is compared with are never undone (the core's 2.5): a step through the history leaves them
 * as the person chose them. But the step that brings such a what-if back puts it where it was, on the stage.
 */
const left = new Map<string, Compared>()
const leftKey = (scenario: ID, whatIf: ID): string => `${scenario}/${whatIf}`

/**
 * Notes which what-if is on the stage for a scenario (null: "No what-if"; a scenario nothing was ever noted for
 * has none).
 */
function remember(scenarioId: ID, id: ID | null): void {
  const { lastWhatIf } = useSimulate.getState()
  if ((lastWhatIf[scenarioId] ?? null) !== id) useSimulate.setState({ lastWhatIf: { ...lastWhatIf, [scenarioId]: id } })
}

/**
 * The scenario for which the person turned comparing off while a what-if was on the stage (Shift+M, or
 * "Compared with: no other run" in the tab); null when they did not. It stays off for that scenario, whichever
 * what-if goes on the stage next, until they turn it on again, another scenario is taken in hand or another
 * document arrives (5.3: a what-if on the stage is compared with "No what-if" at once, "unless the person
 * chose something else or turned comparing off").
 */
let comparingOff: ID | null = null
/** How deep this file itself is in changing what is on the stage: a comparison that ends meanwhile is not the person's doing. */
let staging = 0

/** Runs a change of the stage that is this file's own. */
function ours<T>(work: () => T): T {
  staging++
  try {
    return work()
  } finally {
    staging--
  }
}

/**
 * Puts a what-if of the scenario in hand on the stage (null: "No what-if"). A what-if is compared with "No
 * what-if" at once (5.3), unless something else is beside it already (the person chose that) or the person
 * turned comparing off. The runtime starts that comparison by itself once the run with the what-if stands, a
 * quarter of a second after the last change; asked for here, it is beside the run from the first moment, and
 * a comparison that is there already is never asked for again. "No what-if" is never compared with itself.
 */
function stage(scenarioId: ID, id: ID | null): void {
  ours(() => {
    if (useRun.getState().whatIf !== id) useRun.getState().setWhatIf(id)
    // What the runtime took: it keeps the one it had when the run cannot be worked out with the new one.
    const staged = useRun.getState().whatIf
    remember(scenarioId, staged)
    const compared = useRun.getState().comparing?.what ?? null
    if (staged !== null) {
      if (compared === null && comparingOff !== scenarioId) useRun.getState().compare('noWhatIf')
    } else if (compared === 'noWhatIf') {
      useRun.getState().compare(null)
    }
  })
}

/**
 * What every Try says when the scenario in hand has as many what-ifs as a file may hold, and tries nothing
 * (10.6; ai-factory-toc.md, T5.4): nothing of the person's is ever dropped to make room.
 */
export const TOO_MANY_WHAT_IFS = `A scenario holds ${WHAT_IF_LIMITS.whatIfs} what-ifs at most. Delete one to make another.`

/** True, with a toast, when the scenario in hand has as many what-ifs as a file may hold. */
function isFull(scenario: Scenario): boolean {
  if (whatIfsOf(scenario).length < WHAT_IF_LIMITS.whatIfs) return false
  toast(TOO_MANY_WHAT_IFS)
  return true
}

/** Puts a what-if of the scenario in hand on the stage, compared with "No what-if". Null, or one the scenario does not have, puts "No what-if" there. */
export function putOnStage(id: ID | null): void {
  const scenario = openScenario()
  stage(scenario.id, id === null ? null : (whatIfOf(scenario, id)?.id ?? null))
}

/** Shift+8 and Shift+9: the what-if before or after the one on the stage. Before the first and after the last is "No what-if". */
export function stepWhatIf(by: 1 | -1): void {
  const scenario = openScenario()
  const all = whatIfsOf(scenario)
  if (all.length === 0) {
    toast('This scenario has no what-if yet.')
    return
  }
  // A ring of "No what-if" and then each what-if, in the order of the list.
  const staged = useRun.getState().whatIf
  const at = all.findIndex((whatIf) => whatIf.id === staged) + 1
  const next = (at + (by < 0 ? -1 : 1) + all.length + 1) % (all.length + 1)
  stage(scenario.id, next === 0 ? null : all[next - 1].id)
}

/**
 * What the run on the stage is compared with; null stops comparing. Nothing is ever compared with itself, with
 * a what-if the scenario in hand does not have or with a kept run that is gone: those are left as they are.
 */
export function compareWith(what: 'noWhatIf' | 'asDrawn' | { whatIf: ID } | { kept: ID } | null): void {
  const { compare } = useRun.getState()
  if (what === null || what === 'asDrawn') {
    compare(what)
    return
  }
  if (typeof what === 'object' && 'kept' in what) {
    if (factoryOf(useDoc.getState().doc).kept.some((kept) => kept.id === what.kept)) compare(what)
    return
  }
  const staged = onStage()?.id ?? null
  if (what === 'noWhatIf') {
    if (staged !== null) compare('noWhatIf')
  } else if (what.whatIf !== staged && whatIfOf(openScenario(), what.whatIf)) {
    compare({ whatIf: what.whatIf })
  }
}

/** The two runs can change places: the other one is a what-if or "No what-if". A kept run and the factory as drawn cannot go on the stage. */
export function canSwap(): boolean {
  const what = useRun.getState().comparing?.what
  return what === 'noWhatIf' || what === 'whatIf'
}

/** Shift+Z: the run compared with goes on the stage and the one that was there becomes the "was". */
export function swapRuns(): void {
  const { comparing } = useRun.getState()
  if (!comparing || !canSwap()) return
  const scenario = openScenario()
  const staged = onStage()?.id ?? null
  // "No what-if", or the what-if it is compared with when the scenario still has it.
  const other = comparing.what === 'whatIf' ? (whatIfOf(scenario, comparing.whatIf ?? null)?.id ?? null) : null
  if (other === staged || (comparing.what === 'whatIf' && other === null)) return
  ours(() => {
    useRun.getState().setWhatIf(other)
    // The runtime keeps what it had when the run cannot be worked out with the other: then nothing changes places.
    if (useRun.getState().whatIf !== other) return
    remember(scenario.id, other)
    useRun.getState().compare(staged === null ? 'noWhatIf' : { whatIf: staged })
  })
}

/** Each change as one for a single shape or connector, its numbers inside the limits: a change of a concept becomes one for every shape of it. */
function spread(changes: readonly ScenarioChange[], graph: FactoryGraph): Array<{ target: Target; set: FactorySet }> {
  const out: Array<{ target: Target; set: FactorySet }> = []
  for (const change of changes) {
    const set = withinLimits(change.set)
    if (Object.keys(set).length === 0) continue
    if (!('concept' in change.target)) {
      out.push({ target: change.target, set })
      continue
    }
    const seen = new Set<string>()
    for (const station of stationsOf(graph, change.target)) {
      const key = `${station.diagram ?? ''}/${station.nodeId}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ target: nodeRefOf(station), set })
    }
  }
  return out
}

/**
 * Puts changes into the what-if on the stage by the rules of 10.6, as `tryChanges` says. True when the document
 * was written. What the edit did to the run is the strip's to say ("After your change: …", 5.4): nothing of
 * the run before it is remembered here.
 */
function change(changes: readonly ScenarioChange[], made: { name?: string; play?: string } = {}): boolean {
  const graph = factoryGraph()
  const scenario = openScenario()
  const staged = onStage()
  // The rules are about an edit: what sets nothing to anything but what is in force already, or names something
  // that is gone, is none. It makes no what-if and no undo step.
  const edits = spread(changes, graph).filter(({ target, set }) =>
    Object.entries(set).some(([field, value]) => {
      const now = inForce(graph, scenario, staged, target, field)
      return now !== null && !sameValue(now.value, value)
    }),
  )
  if (edits.length === 0 || (!staged && isFull(scenario))) return false
  // A what-if holds one change for each shape or connector: how many it would hold after this.
  const held = staged?.changes ?? []
  const fresh = edits.filter(({ target }, at) => !held.some((one) => sameTarget(one.target, target)) && edits.findIndex((other) => sameTarget(other.target, target)) === at)
  if (held.length + fresh.length > WHAT_IF_LIMITS.changes) {
    toast(TOO_MANY_CHANGES)
    return false
  }
  const before = useDoc.getState().doc
  let holder: ID | null = staged?.id ?? null
  const id = unlessRefused(() =>
    editScenario((draft) => {
      holder = staged?.id ?? null
      for (const { target, set } of edits) holder = tryChange(draft, holder, target, set, graph) || holder
      // Nothing came of it: no what-if is made of nothing, and no scenario is copied for it.
      if (holder === null) throw new Refusal()
      // A what-if this edit made takes the name and the thing to try it was asked with; one that was on the
      // stage keeps its own (T9.7).
      if (!staged) markWhatIf(draft, holder, made)
    }),
  )
  if (id === null) return false
  // One that was on the stage stays compared with whatever the person chose; one that was just made is compared with "No what-if".
  if (holder !== (staged?.id ?? null)) stage(id, holder)
  return useDoc.getState().doc !== before
}

/**
 * Rules 1 to 4 of 10.6: each change goes into the what-if on the stage, in one undo step. With "No what-if"
 * there, one is made, put on the stage and compared with "No what-if". A change that sets nothing to anything
 * but what is in force already is no edit: nothing is made of it and no undo step.
 *
 * It is the one Try of two views (ai-factory-toc.md, T5.4 and T9.7; `whatIfActions().tryChanges`). `name` and
 * `play`: what a what-if that this Try MAKES is called, and the thing to try that made it (kept in the file as
 * `WhatIf.play`); a what-if that was on the stage and is joined keeps its own. `alone`: the changes do not join
 * what is on the stage; a what-if of their own goes there in its place (`tryAlone`). At 24 what-ifs the
 * session's one sentence is said and nothing is tried (`TOO_MANY_WHAT_IFS`).
 */
export function tryChanges(changes: readonly ScenarioChange[], opts: { name?: string; play?: string; alone?: boolean } = {}): void {
  if (opts.alone) tryAlone(changes, opts)
  else change(changes, opts)
}

/** The changes of a what-if as a file keeps them: one for each shape or connector, for the whole run. */
function asChanges(edits: ReadonlyArray<{ target: Target; set: FactorySet }>): ScenarioChange[] {
  return edits.map(({ target, set }) => ({ target, set }))
}

/**
 * What a Try that stands alone would put into a what-if of its own (T5.4): each change for a single shape or
 * connector, inside the limits, and of those the ones that set something to anything but what holds with "No
 * what-if" on the stage, since the what-if it makes stands there alone. `all`: before that last sieve.
 */
function aloneEdits(changes: readonly ScenarioChange[], graph: FactoryGraph, scenario: Scenario): { all: ScenarioChange[]; edits: ScenarioChange[] } {
  const all = spread(changes, graph)
  const edits = all.filter(({ target, set }) =>
    Object.entries(set).some(([field, value]) => {
      const now = inForce(graph, scenario, null, target, field)
      return now !== null && !sameValue(now.value, value)
    }),
  )
  return { all: asChanges(all), edits: asChanges(edits) }
}

/** The what-if of the scenario that already holds exactly these changes, as asked or as they would be written; null when none does. */
function holderOf(scenario: Scenario, asked: { all: ScenarioChange[]; edits: ScenarioChange[] }, graph: FactoryGraph): WhatIf | null {
  return whatIfsOf(scenario).find((whatIf) => holdsExactly(whatIf, asked.all, graph) || holdsExactly(whatIf, asked.edits, graph)) ?? null
}

/** Puts a what-if on the stage and sets "No what-if" beside it, whatever was compared before: a Try that stands alone is compared with nothing else (T5.4). */
function stageAlone(scenarioId: ID, id: ID): void {
  stage(scenarioId, id)
  ours(() => {
    const { whatIf, comparing, compare } = useRun.getState()
    if (whatIf === id && comparing?.what !== 'noWhatIf') compare('noWhatIf')
  })
}

/**
 * The Try of the Bottleneck view (ai-factory-toc.md, T5.4): a what-if of its own, named as asked and marked with
 * the thing to try that made it, goes on the stage in place of whatever was there and is compared with "No
 * what-if". One undo step. A what-if of the scenario that already holds exactly these changes is used as it is:
 * it goes on the stage and nothing is written (the examples' own stand in their places). Changes that set
 * nothing to anything but what holds without a what-if make none. At 24 what-ifs: the sentence, and nothing.
 */
function tryAlone(changes: readonly ScenarioChange[], made: { name?: string; play?: string }): void {
  const graph = factoryGraph()
  const scenario = openScenario()
  const asked = aloneEdits(changes, graph, scenario)
  if (asked.edits.length === 0) return
  const twin = holderOf(scenario, asked, graph)
  if (twin) {
    stageAlone(scenario.id, twin.id)
    return
  }
  if (isFull(scenario)) return
  if (asked.edits.length > WHAT_IF_LIMITS.changes) {
    toast(TOO_MANY_CHANGES)
    return
  }
  let holder: ID | null = null
  const id = editScenario((draft) => {
    holder = addWhatIf(draft, { name: made.name, play: made.play, changes: asked.edits }, graph) || null
  })
  if (holder !== null) stageAlone(id, holder)
}

/* ----------------------------------------------------------------------- trials */

/** One "Prove it" at a time: asked again while its trials are on their way, it does nothing. */
let proving = false

/**
 * How long a trial stays on the stage after its run stands whole, at the most, for the runtime to write its row
 * into the trail (`useRun.tried`, T9.4: it is written in idle time, with the bottleneck of that run). The trial
 * goes off the stage the moment its row is there.
 */
const TRAIL_WAIT = 1000
/** A trial whose run has not come after this long is given up, so that the one undo step is always closed. */
const TRIAL_WAIT = 120_000

/**
 * Waits for the run of a what-if that was just put on the stage: until the record on the stage is whole and was
 * worked out with it, and then until the trail has its row (`TRAIL_WAIT` at the most). False when the stage let
 * go of the what-if first (the run could not be worked out with it, or the person put something else there),
 * and when no run came.
 */
function runOfTrial(id: ID): Promise<boolean> {
  return new Promise((resolve) => {
    let over = false
    let trail: ReturnType<typeof setTimeout> | null = null
    const end = (stood: boolean): void => {
      if (over) return
      over = true
      unsubscribe()
      clearTimeout(ceiling)
      if (trail !== null) clearTimeout(trail)
      resolve(stood)
    }
    const look = (): void => {
      if (over) return
      const { run, status, whatIf, tried } = useRun.getState()
      if (whatIf !== id) end(false)
      else if (status === 'ready' && run?.whatIf?.id === id) {
        if (tried.some((row) => row.whatIf === id)) end(true)
        else trail ??= setTimeout(() => end(true), TRAIL_WAIT)
      }
    }
    const ceiling = setTimeout(() => end(false), TRIAL_WAIT)
    const unsubscribe = useRun.subscribe(look)
    look()
  })
}

/**
 * Closes the one undo step of "Prove it" (T9.7), which began on `from` with the history `past` and `future`.
 * Trials that all left again leave the document as it was written before them: that is no undo step.
 *
 * The store has one open step, and whoever commits closes it for all. Where somebody closed it while a trial was
 * in the scenario (the person let go of a held key or of a slider, or left a diagram inside a shape), that step
 * and every one since ends or begins with the trial in the file, and an undo would bring it back (T5.5). They
 * are folded into the one step that began with "Prove it", and what was undone meanwhile is not done again.
 */
function closeStep(from: ArchDocument, past: readonly ArchDocument[], future: readonly ArchDocument[]): void {
  const { doc, cancel, commit, inGesture } = useDoc.getState()
  const asItWas = doc !== from && doc.id === from.id && JSON.stringify(doc) === JSON.stringify(from)
  if (inGesture() && useDoc.getState().past === past) {
    if (asItWas) cancel()
    else commit()
    return
  }
  commit()
  const now = useDoc.getState()
  const at = now.past.lastIndexOf(from)
  if (at >= 0) useDoc.setState({ past: now.past.slice(0, asItWas ? at : at + 1), future: [] })
  else if (now.future !== future) useDoc.setState({ future: [] })
}

/**
 * "Prove it" (ai-factory-toc.md, T5.5 and T9.7; `whatIfActions().tryTrials`): each trial goes on the stage as a
 * what-if of its own, compared with "No what-if", its run is worked out and written into the trail, and it goes
 * off again, one after the other. A trial with a `play` IS that thing to try's what-if: it stays in the
 * scenario, named and marked as a Try would leave it. One with no `play` is taken out of the scenario again:
 * nothing named "Trial" stays in the file. What was on the stage before is there again at the end. **One undo
 * step in all**: the step takes back whatever the trials left in the scenario.
 *
 * A trial whose changes a what-if of the scenario already holds exactly uses that what-if, and leaves it where
 * it is. One that would change nothing is passed over. Where the scenario cannot hold what the trials need (the
 * what-ifs that stay, and one place for a trial that is taken out again), the session's sentence is said and
 * nothing is tried. With no run on the stage there is nothing to try on, and nothing happens.
 */
export async function tryTrials(asks: ReadonlyArray<{ name: string; changes: readonly ScenarioChange[]; play: string | null }>): Promise<void> {
  if (proving || useRun.getState().run === null) return
  const graph = factoryGraph()
  const scenario = openScenario()
  const plan: Array<{ name: string; play: string | null; changes: ScenarioChange[]; twin: ID | null }> = []
  for (const ask of asks) {
    const asked = aloneEdits(ask.changes, graph, scenario)
    if (asked.edits.length === 0 || asked.edits.length > WHAT_IF_LIMITS.changes) continue
    plan.push({ name: ask.name, play: ask.play, changes: asked.edits, twin: holderOf(scenario, asked, graph)?.id ?? null })
  }
  if (plan.length === 0) return
  const stay = plan.filter((one) => one.twin === null && one.play !== null).length
  const pass = plan.some((one) => one.twin === null && one.play === null) ? 1 : 0
  if (stay + pass > 0 && whatIfsOf(scenario).length + stay + pass > WHAT_IF_LIMITS.whatIfs) {
    toast(TOO_MANY_WHAT_IFS)
    return
  }

  const before = useRun.getState().whatIf
  const wasCompared = comparedOf(useRun.getState().comparing)
  const wasOff = comparingOff !== null
  const mine = !useDoc.getState().inGesture()
  const { doc: docBefore, past: pastBefore, future: futureBefore } = useDoc.getState()
  proving = true
  if (mine) useDoc.getState().begin()
  /** The trial on the stage; and the one that is to be taken out of the scenario once it is off the stage. */
  let last: ID | null = null
  let passing: ID | null = null
  const takeOut = (): void => {
    const id = passing
    passing = null
    if (id === null) return
    // Out of every scenario of the file that holds it, whichever is in hand by now: the person may have taken another
    // in hand meanwhile, and a copy of the scenario made while the trial was in it carries the trial too (T5.5).
    for (const one of factoryOf(useDoc.getState().doc).scenarios) if (whatIfOf(one, id)) useDoc.getState().updateScenario(one.id, (draft) => deleteWhatIf(draft, id))
  }
  try {
    for (const one of plan) {
      let id: ID | null = one.twin
      if (id === null) {
        editScenario((draft) => {
          id = addWhatIf(draft, { name: one.name, changes: one.changes, ...(one.play === null ? {} : { play: one.play }) }, graph) || null
        })
      }
      if (id === null) break
      // The next trial takes the stage before the last one leaves the scenario: no run is worked out in between.
      stageAlone(openScenario().id, id)
      last = id
      takeOut()
      if (one.twin === null && one.play === null) {
        passing = id
        // Its row of the trail says that it is a trial (`TriedRun.trial`): told by that, never by its name.
        noteTrial(id)
      }
      // The stage let go of it (the run cannot be worked out with it, or the person put something else there): the rest is not tried.
      if (!(await runOfTrial(id))) break
    }
  } finally {
    // Off again: what was on the stage before is there again, beside what it was compared with. A stage the
    // person changed meanwhile is theirs and stays, unless what is on it is about to leave the scenario.
    const hand = openScenario()
    const on = useRun.getState().whatIf
    if (last !== null && (on === last || on === passing)) {
      const back = whatIfOf(hand, before)?.id ?? null
      stage(hand.id, back)
      ours(() => {
        if (wasCompared !== null && wasCompared !== 'noWhatIf') compareWith(wasCompared)
        else if (wasCompared === null && back !== null) useRun.getState().compare(null)
      })
      // Comparing that the person had turned off for this scenario is off again, as they left it.
      if (wasOff && wasCompared === null) comparingOff = hand.id
    }
    takeOut()
    if (mine) closeStep(docBefore, pastBefore, futureBefore)
    proving = false
  }
}

/** A change of what is selected (or of `targets`), by the same rules; with several, one for each in the same undo step. */
export function tryHere(set: Partial<NodeFactory> | Partial<EdgeFactory>, targets: readonly Target[] = targetsOfSelection()): void {
  change(targets.map((target) => ({ target, set })))
}

/** Rule 4: a drag, a held arrow or a held key is one undo step. Every edit until `commitTry()` joins it. */
export function beginTry(): void {
  useDoc.getState().begin()
}

export function commitTry(): void {
  useDoc.getState().commit()
}

/** "Take this shape’s changes out of the what-if": takes the changes of what is selected (or of `targets`) out of the what-if on the stage. */
export function resetHere(targets: readonly Target[] = targetsOfSelection()): void {
  const staged = onStage()
  if (!staged || !staged.changes.some((one) => targets.some((target) => sameTarget(one.target, target)))) return
  const graph = factoryGraph()
  editScenario((draft) => resetTargets(draft, staged.id, targets, graph))
}

/**
 * A ready-made what-if. A row of 7.1 (for a shape or a connector) joins the what-if on the stage as an edit
 * does; a row of 7.2 (for the whole factory) makes a what-if of its own, with its name, and puts it on the
 * stage. One that fits nothing says why.
 */
export function tryPreset(preset: string, targets: readonly Target[] = targetsOfSelection()): void {
  const row = [...SHAPE_PRESETS, ...FACTORY_PRESETS].find((candidate) => candidate.id === preset)
  if (!row) return
  const graph = factoryGraph()
  const scenario = openScenario()
  const whole = row.scope === 'factory'
  const fits = whole ? [] : targets
  // A row is made, and judged, from the number in force: the what-if's on the stage for a row of 7.1.
  const context = { scenario, whatIf: whole ? null : onStage() }
  const changes = expand(row, graph, fits, context)
  if (changes.length === 0) {
    toast(offersFor(graph, fits, context).find((offer) => offer.preset.id === row.id)?.unfit ?? `"${row.name}" fits nothing here.`)
    return
  }
  if (!whole) {
    change(changes)
    return
  }
  // The same ready-made what-if asked for again is the one that is there, not a twin of it.
  const twin = whatIfsOf(scenario).find((whatIf) => whatIf.name === row.name && sameValue(whatIf.changes, changes))
  if (twin) {
    stage(scenario.id, twin.id)
    return
  }
  if (isFull(scenario)) return
  if (changes.length > WHAT_IF_LIMITS.changes) {
    toast(`"${row.name}" would change ${changes.length} shapes and connectors. ${TOO_MANY_CHANGES}`)
    return
  }
  let made: ID | null = null
  const id = editScenario((draft) => {
    made = addWhatIf(draft, { name: row.name, changes }, graph) || null
  })
  if (made !== null) stage(id, made)
}

/** A ready-made what-if as a row of a kit menu: one that fits nothing is greyed, with the reason under its name. */
function offerItem({ preset, unfit }: Offer, targets: readonly Target[]): MenuItem {
  return {
    id: preset.id,
    label: preset.name,
    ...(unfit === undefined ? {} : { disabled: true, description: unfit }),
    onSelect: () => tryPreset(preset.id, targets),
  }
}

/** The ready-made what-ifs for what is selected (or for the whole factory with nothing selected) as a kit menu: one that does not fit is greyed, with the reason. */
export function presetMenuItems(targets: readonly Target[] = targetsOfSelection()): MenuItem[] {
  // Judged by the number in force, as `tryPreset` then makes it: a row greyed here is one that would do nothing.
  const offers = offersFor(factoryGraph(), targets, { scenario: openScenario(), whatIf: targets.length === 0 ? null : onStage() })
  const grouped = new Set(offers.map((offer) => offer.preset.group)).size > 1
  const items: MenuItem[] = []
  let group: string | null = null
  for (const offer of offers) {
    if (grouped && offer.preset.group !== group) {
      if (items.length > 0) items.push({ type: 'separator' })
      if (offer.preset.group) items.push({ type: 'label', label: offer.preset.group })
    }
    group = offer.preset.group
    items.push(offerItem(offer, targets))
  }
  return items
}

/**
 * The one list behind every "What if" and every "+" (10.4, 10.8: the tab's "+", the card's "+", Shift+6, the
 * playback bar's "What if"): "An empty what-if", then the five ready-made ones of 10.6 in its order, one that
 * fits nothing here greyed with its reason ("This diagram has no reviewer."). Then, under a rule, what the
 * first wave offers beyond them and keeps: the other ready-made what-ifs for the whole factory ("More for the
 * whole factory") and, with something selected, the ready-made changes for it ("For what is selected"), as
 * `presetMenuItems` lists them. Which rows are the five, and their order, is the pure half's to say
 * (`model/presets.ts`: it lists them first and marks every other row for the whole factory `more`).
 */
export function whatIfMenuItems(): MenuItem[] {
  const whole = offersFor(factoryGraph(), [], { scenario: openScenario(), whatIf: null })
  const five = whole.filter((offer) => !offer.preset.more)
  const others = whole.filter((offer) => offer.preset.more).map((offer) => offerItem(offer, []))
  const targets = targetsOfSelection()
  const here = targets.length > 0 ? presetMenuItems(targets) : []
  const items: MenuItem[] = [{ id: 'empty', label: 'An empty what-if', onSelect: () => newWhatIf() }, ...five.map((offer) => offerItem(offer, []))]
  const add = (title: string, more: MenuItem[]): void => {
    if (more.length === 0) return
    if (items[items.length - 1].type !== 'separator') items.push({ type: 'separator' })
    // A list that comes in groups names each of them itself.
    if (more[0].type !== 'label') items.push({ type: 'label', label: title })
    items.push(...more)
  }
  add('More for the whole factory', others)
  add('For what is selected', here)
  return items
}

/** "New what-if": an empty one, on the stage, its name ready to type. */
export function newWhatIf(): void {
  if (isFull(openScenario())) return
  const graph = factoryGraph()
  let made: ID | null = null
  const id = editScenario((draft) => {
    made = addWhatIf(draft, {}, graph) || null
  })
  if (made === null) return
  stage(id, made)
  useSimulate.getState().ask('name')
}

/** Renames a what-if of the scenario in hand: one line, as long as a file keeps. A name of nothing but spaces is not a name: the old one stays. */
export function nameWhatIf(id: ID, name: string): void {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, WHAT_IF_LIMITS.name).trim()
  const whatIf = whatIfOf(openScenario(), id)
  if (!whatIf || clean === '' || clean === whatIf.name) return
  editScenario((draft) => renameWhatIf(draft, id, clean))
}

/** Rule 14, "Duplicate": a copy with "copy" after its name, on the stage. */
export function copyWhatIf(id: ID): void {
  const scenario = openScenario()
  if (!whatIfOf(scenario, id) || isFull(scenario)) return
  let made: ID | null = null
  editScenario((draft) => {
    made = duplicateWhatIf(draft, id)
  })
  if (made !== null) stage(scenario.id, made)
}

/** Deletes a what-if. When it was on the stage, "No what-if" is. */
export function dropWhatIf(id: ID): void {
  const scenario = openScenario()
  if (!whatIfOf(scenario, id)) return
  const staged = useRun.getState().whatIf === id
  editScenario((draft) => deleteWhatIf(draft, id))
  if (staged) stage(scenario.id, null)
}

/** Takes one change out of a what-if: a row of its list in the panel. */
export function dropChange(id: ID, index: number): void {
  const whatIf = whatIfOf(openScenario(), id)
  if (!whatIf || !Number.isInteger(index) || index < 0 || index >= whatIf.changes.length) return
  const graph = factoryGraph()
  editScenario((draft) => removeChange(draft, id, index, graph))
}

/**
 * 10.6, rule 8, writing a what-if into the drawing: every change of it is written to the run properties of the
 * shape or connector it names, in whichever diagram of the document that is; the what-if is removed; "No
 * what-if" is on the stage; a toast says what was done. One undo step. The writing is the document store's
 * (`useDoc.adoptWhatIf`, over the model's `adoptChanges`: the one implementation, which the agent's operation
 * calls too, 3.4); what it will write, and the sentence, are the pure half's (`adoptPatches`).
 */
export function adoptWhatIf(id: ID): void {
  const scenario = openScenario()
  const whatIf = whatIfOf(scenario, id)
  if (!whatIf) return
  const { nodes, edges, say } = adoptPatches(whatIf, factoryGraph())
  if (nodes.length + edges.length === 0) {
    // Nothing in it, or nothing it names is in the diagram any more: it stays, and says so.
    toast(say)
    return
  }
  const before = useDoc.getState().doc
  useDoc.getState().adoptWhatIf(scenario.id, id)
  if (useDoc.getState().doc === before) return
  stage(scenario.id, null)
  // The scenario's own change of a number that was just drawn goes on holding in its runs: the person is told.
  toast(ownStillHolds([...nodes, ...edges]) ? `${say} This scenario still has its own number there, so its runs stay as they were.` : say, 'success')
}

/**
 * True when the scenario in hand has a change of its own on a number that was just drawn otherwise. Rule 12
 * writes the drawing and leaves the scenario's own changes alone, so with "No what-if" on the stage the run
 * goes on with the scenario's number, not with the one that is now drawn.
 */
function ownStillHolds(drawn: ReadonlyArray<{ at: Target; factory: FactorySet }>): boolean {
  const graph = factoryGraph()
  const scenario = openScenario()
  return drawn.some(({ at, factory }) =>
    Object.entries(factory).some(([field, value]) => {
      const now = inForce(graph, scenario, null, at, field)
      return now !== null && now.from === 'scenario' && !sameValue(now.value, value)
    }),
  )
}

/** Rule 13, "Keep its changes in this scenario": the what-if's changes become the scenario's own, the what-if is gone, and "No what-if" is on the stage. */
export function keepWhatIf(id: ID): void {
  const scenario = openScenario()
  if (!whatIfOf(scenario, id)) return
  const kept = unlessRefused(() =>
    editScenario((draft) => {
      keepInScenario(draft, id)
      // It does nothing when the scenario would then hold more changes than a file keeps.
      if (whatIfOf(draft, id)) throw new Refusal(TOO_MANY_OWN)
    }),
  )
  if (kept === null) return
  stage(scenario.id, null)
}

/**
 * 4.6, "Double the work that arrives": twice the work that arrives on the stage. What that is, and whether
 * anything is written for it, is the model's to say (`pushAnswer`): what already sends it goes on the stage as
 * it is, with no undo step; else the what-if on the stage is doubled where it stands, or the doubled work is a
 * what-if of its own. A what-if on the stage is compared with "No what-if".
 */
export function push(): void {
  const graph = factoryGraph()
  const scenario = openScenario()
  const answer = pushAnswer(scenario, graph, useRun.getState().whatIf)
  if ('no' in answer) {
    toast(NOT_DOUBLED[answer.no])
    return
  }
  if ('show' in answer) {
    stage(scenario.id, answer.show)
    if (answer.show === null) toast(TWICE_IS_THE_SCENARIO)
    return
  }
  const { write } = answer
  if (write.into === null && isFull(scenario)) return
  let made: ID = ''
  const id = editScenario((draft) => {
    made = writePush(draft, write, graph)
  })
  stage(id, made)
}

/* ----------------------------------------------------------------- going places */

/** How deep "Go to where work waits most" is in going somewhere: the selection changes it makes on the way are not the person's. */
let going = 0
/** The run and the shape the last "Go to where work waits most" went to: pressed again with that shape still selected, it goes on to the next. */
let lastGo: { run: ID; at: StationId } | null = null

/**
 * Where a shape of the run is in the document: the shapes to open from the main diagram down, the diagram they
 * lead to (null: the main one), what is written on the last of them (null in the main diagram), and the shape.
 */
interface Way {
  doors: ID[]
  diagram: ID | null
  inside: string | null
  nodeId: ID
}

/** The graph of the open inner diagram alone, for the document it was read from. */
let aloneGraph: { doc: ArchDocument; graph: FactoryGraph } | null = null

/**
 * The graph the run on the stage names its shapes in: the whole factory's, or that of the open inner diagram
 * when the run is of that diagram alone (the core's I7: it then names its shapes as if it were the main one).
 */
function graphOfRun(): FactoryGraph {
  const { doc } = useDoc.getState()
  const root = doc.openDiagramId ?? null
  if (!useRun.getState().alone || root === null) return factoryGraph()
  if (aloneGraph?.doc !== doc) {
    try {
      aloneGraph = { doc, graph: engine.readFactory(doc, { root }) }
    } catch {
      return factoryGraph()
    }
  }
  return aloneGraph.graph
}

/**
 * Finds a shape of the run in the document. The doors are the parts of its id but the last (a run names a
 * shape by the shapes that are opened to reach it, I6); a run of the open diagram alone names its shapes from
 * that diagram down. Null when the document has no such shape.
 */
function wayTo(id: StationId): Way | null {
  if (id === '') return null
  const { doc } = useDoc.getState()
  const parts = id.split('/')
  const open = trailOf(doc).map((frame) => frame.viaNodeId)
  const ways = useRun.getState().alone && open.length > 0 ? [[...open, ...parts], parts] : [parts]
  const root = flattenToRoot(doc)
  const diagrams = subDiagramsOf(root)
  for (const way of ways) {
    let content: DiagramContent | null = root
    let diagram: ID | null = null
    let inside: string | null = null
    for (const door of way.slice(0, -1)) {
      const shape: NodeItem | undefined = Object.hasOwn(content.nodes, door) ? content.nodes[door] : undefined
      const opens: ID | undefined = shape?.explodesTo
      content = opens !== undefined && Object.hasOwn(diagrams, opens) ? diagrams[opens] : null
      if (!shape || opens === undefined || content === null) break
      diagram = opens
      inside = nameOf(shape.label)
    }
    const nodeId = way[way.length - 1]
    if (content !== null && Object.hasOwn(content.nodes, nodeId)) return { doors: way.slice(0, -1), diagram, inside, nodeId }
  }
  return null
}

/**
 * The diagram a way leads to is the one on the stage. Where a shape of the document is meant, through whichever
 * of its doors. With `byItsDoors` a station of the run is meant, and a station is one doorway's (4.7: a row of
 * the table names its doorway, and the row that lights is the one of the doorway that is open): the stage has to
 * be there through the very doors of the way.
 */
function isOnStage(way: Way, byItsDoors = false): boolean {
  const { doc } = useDoc.getState()
  if ((doc.openDiagramId ?? null) !== way.diagram) return false
  if (!byItsDoors) return true
  const open = trailOf(doc)
  return open.length === way.doors.length && open.every((frame, at) => frame.viaNodeId === way.doors[at])
}

/** Counts the documents that have arrived: what was asked for in one is not gone to in the next. */
let documents = 0

/**
 * Puts the diagram behind those doors on the stage: back out as far as the way there is shared with the one
 * that is open, then in, a shape at a time. True when it got there. The doors are shapes of the document they
 * were read from: when another document arrives on the way, the way ends where it is.
 */
async function openThrough(doors: readonly ID[]): Promise<boolean> {
  const asked = documents
  const open = trailOf(useDoc.getState().doc).map((frame) => frame.viaNodeId)
  let shared = 0
  while (shared < open.length && shared < doors.length && open[shared] === doors[shared]) shared++
  if (shared < open.length && !(await closeTo(shared))) return false
  for (const door of doors.slice(shared)) {
    if (asked !== documents || !(await openDiagramOf(door, { create: false }))) return false
  }
  return true
}

/**
 * With its diagram on the stage: the shape's layer is shown when it was hidden, "show only" is left when the
 * shape is not among what is shown, and the shape is selected and framed (10.4). Showing a layer is an edit
 * like any other, one undo step, and a toast says so.
 */
function arrive(nodeId: ID): boolean {
  const { doc } = useDoc.getState()
  const node = Object.hasOwn(doc.nodes, nodeId) ? doc.nodes[nodeId] : undefined
  if (!node) return false
  const name = nameOf(node.label)
  const layer = doc.layers.find((one) => one.id === node.layerId)
  if (layer && !layer.visible) {
    useDoc.getState().updateLayer(layer.id, { visible: true })
    toast(`The layer ${layer.name.trim() || 'with no name'} is shown again, to show ${name}.`)
  }
  const { shownNodeIds } = useUI.getState()
  if (shownNodeIds !== null && !shownNodeIds.includes(nodeId)) {
    useUI.getState().showOnly(null)
    toast(`Every shape is shown again, to show ${name}.`)
  }
  useUI.getState().select({ nodeIds: [nodeId] })
  runCommand('view.fitSelection')
  return true
}

/** The ways into another diagram that this file has begun or has waiting: one after another, in the order they were asked for. */
let moving: Promise<unknown> = Promise.resolve()
/** How many of them have not ended yet: while there is one, the stage is on its way somewhere. */
let waiting = 0

/**
 * Brings a shape of the run into view, wherever it is in the document, and then calls `then`, once, with
 * whether it is there. With the stage at rest a shape of the diagram on it is there before this returns; for
 * any other its diagram is opened first, and a toast says where the shape is. False, with `then(false)`, when
 * the document has no such shape.
 *
 * `how.byItsDoors`: the station itself is meant and not only its shape, so a diagram that several shapes share
 * is opened through the doors the station's id names (4.7). `how.oneStep`: what it takes to show the shape (a
 * hidden layer shown) and what `then` writes are one undo step.
 *
 * The app opens or closes one diagram at a time. So whatever is asked for while the stage is on its way
 * somewhere (a second Shift+Y, a row clicked meanwhile) waits its turn, a shape of the diagram that is still
 * on the stage too: selected at once, it would be left behind when the move lands. Each is gone to in the
 * order it was asked for, from wherever the stage is by then, the stage ends at the one asked for last, and
 * none is said to have failed because the stage was busy.
 */
function bring(id: StationId, then?: (there: boolean) => void, how: { byItsDoors?: boolean; oneStep?: boolean } = {}): boolean {
  const way = wayTo(id)
  if (!way) {
    then?.(false)
    return false
  }
  let told = false
  const tell = (there: boolean): void => {
    if (told) return
    told = true
    then?.(there)
  }
  /** With its diagram on the stage: the shape is selected and framed, where it is is said when a diagram was opened for it, and what was to follow is done. */
  const land = (to: Way, opened: boolean): boolean => {
    const work = (): boolean => {
      const there = arrive(to.nodeId)
      if (opened && there) {
        const name = nameOf(useDoc.getState().doc.nodes[to.nodeId]?.label)
        toast(to.inside === null ? `${name} is in the main diagram.` : `${name} is inside ${to.inside}.`)
      } else if (opened) {
        toast('Its diagram could not be opened.', 'error')
      }
      tell(there)
      return there
    }
    return how.oneStep ? oneStep(work) : work()
  }
  if (waiting === 0 && isOnStage(way, how.byItsDoors)) {
    land(way, false)
    return true
  }
  const asked = documents
  const go = async (): Promise<boolean> => {
    // Somebody else's move (the person went into a shape, a step through the history landed) is waited out too.
    while (asked === documents && !useDiagramTransition.getState().steady) await whenDiagramSteady()
    const now = asked === documents ? wayTo(id) : null
    if (now && isOnStage(now, how.byItsDoors)) return land(now, false)
    const opened = now !== null && (await openThrough(now.doors))
    // Another document arrived meanwhile: nothing of the last one is selected, or said, in it.
    if (now && asked === documents) {
      if (opened && isOnStage(now, how.byItsDoors)) return land(now, true)
      toast('Its diagram could not be opened.', 'error')
    }
    tell(false)
    return false
  }
  waiting++
  const went = moving
    .then(go)
    .catch(() => {
      tell(false)
      return false
    })
    .finally(() => {
      if (asked === documents) waiting--
    })
  moving = went
  return true
}

/**
 * Selects a shape of the run and brings it into view (10.4): it opens the diagram the shape is in when that
 * is not the one on the stage, shows its layer when that was hidden, and leaves "show only" when the shape is
 * not among what is shown. A station is one doorway's (4.7): where several shapes share the diagram it is in,
 * that diagram is opened through the doorway the station names, also when it is open through another, so that
 * the row that was asked for is the row that lights. True when the document has the shape: with the stage at
 * rest one in the diagram on it is selected before this returns, any other as soon as its diagram is open, in
 * the order they were asked for. False for a shape that is gone.
 */
export function selectStation(id: StationId): boolean {
  return bring(id, undefined, { byItsDoors: true })
}

/** How a shape of the document is told from the others: its diagram and its id. */
const placeKey = (way: Way): string => `${way.diagram ?? ''}/${way.nodeId}`

/**
 * Where "Go to where work waits most" goes, in order, five at most: first the shape to change (10.3: the
 * shape work waited at longest, and for a line that stands in an inbox or a queue whoever serves it), then
 * the next shapes by how long work waited there, each read the same way. A shape of the document is there
 * once, however many doorways lead to it. The order is the one the table of shapes opens in ("Waited" leads,
 * 10.4), so "again" goes down its rows. Empty when no wait reached a minute.
 */
function placesToGo(run: FactoryRun, graph: FactoryGraph, reader: RunReader | null): StationId[] {
  const first = shapeToChange(run, graph, reader)
  if (first === null) return []
  const places: StationId[] = []
  const seen = new Set<string>()
  const add = (id: StationId): void => {
    const way = wayTo(id)
    if (!way || seen.has(placeKey(way))) return
    seen.add(placeKey(way))
    places.push(id)
  }
  add(first)
  const waited = Object.entries(run.stations)
    .filter(([, totals]) => totals.waited > 0)
    .sort(([, x], [, y]) => y.waited - x.waited)
  for (const [id] of waited) {
    if (places.length >= WAITS_RANKED) break
    add(servedBy(run, graph, id) ?? id)
  }
  return places
}

/**
 * Shift+Y, "Go to where work waits most" (10.8): selects the shape to change and brings it into view, opening
 * the diagram it is in. Again, with that shape still selected: the next, up to the fifth, then the first again.
 */
export function goToWaitsMost(): void {
  const { run } = useRun.getState()
  if (!run) {
    toast('There is no run to read yet.')
    return
  }
  const places = placesToGo(run, graphOfRun(), runReader())
  if (places.length === 0) {
    toast('Nothing waits anywhere in this run.')
    return
  }
  const { selection } = useUI.getState()
  const { waitsMostRank } = useSimulate.getState()
  const last = lastGo !== null && lastGo.run === run.id && waitsMostRank > 0 ? wayTo(lastGo.at) : null
  const again = last !== null && isOnStage(last) && selection.edgeIds.length === 0 && selection.nodeIds.length === 1 && selection.nodeIds[0] === last.nodeId
  const next = again ? waitsMostRank % places.length : 0
  lastGo = { run: run.id, at: places[next] }
  going++
  try {
    bring(places[next], () => {
      going--
    })
  } catch (error) {
    going--
    throw error
  }
  useSimulate.setState({ waitsMostRank: next + 1 })
}

/**
 * A fix of `src/factory/advice` beside a finding of a run (10.3, part 9; 8.5): the shape the finding is at is
 * brought onto the stage first, because a fix changes the diagram that is open; then the fix changes the
 * drawing, what it made is selected (its shapes, else its connectors, as in Build) and a toast says what it
 * did. A fix is one undo step ("a change offered beside a finding, one undo step"), whatever one press of it
 * wrote: at a shape on a hidden layer the layer that is shown for it and the fix are that one step, so one
 * step back takes both. A fix that asks the person to choose first applies its first choice. A fix that is a
 * place to go (`go`) is not a change and is never applied here: the card says "See" for it.
 */
export function applyFix(fix: Fix, at: StationId): void {
  const chosen = fix.choices?.[0] ?? fix
  if (chosen.go !== undefined) return
  const found = bring(
    at,
    (there) => {
      if (!there) return
      let made: { nodes: ID[]; edges: ID[] } = { nodes: [], edges: [] }
      const before = useDoc.getState().doc
      try {
        useDoc.getState().apply((draft) => {
          made = chosen.apply(draft)
        })
      } catch (error) {
        // The document store takes all of a change or none of it.
        console.error('A fix offered in the Simulate view failed', error)
        toast('That fix did not work: nothing was changed.', 'error')
        return
      }
      const { doc } = useDoc.getState()
      const nodeIds = made.nodes.filter((id) => Object.hasOwn(doc.nodes, id))
      const edgeIds = made.edges.filter((id) => Object.hasOwn(doc.edges, id))
      // A fix that changed nothing and has nothing to show did nothing: it is not said to have.
      if (doc === before && nodeIds.length + edgeIds.length === 0) return
      if (nodeIds.length > 0) useUI.getState().select({ nodeIds })
      else if (edgeIds.length > 0) useUI.getState().select({ edgeIds })
      if (chosen.say) toast(chosen.say, 'success')
    },
    { oneStep: true },
  )
  if (!found) toast('That shape is not in the drawing any more, so nothing was changed.')
}

/**
 * "See" and "See them in Build" (10.3; 5.7): Build opens on a finding of the drawing, its dock open on that
 * row. With a shape: the first finding at that shape; with none: the first thing that will not run. Where
 * the drawing has no such finding, the shape is selected and brought into view and Build opens.
 */
export function seeInBuild(at: StationId | null = null): void {
  const { advice } = useRun.getState()
  const way = at === null ? null : wayTo(at)
  const isIt = (ref: object): boolean => way !== null && 'node' in ref && ref.node === way.nodeId && (('diagram' in ref ? ref.diagram : undefined) ?? null) === way.diagram
  const finding = at === null ? advice.find((one) => one.level === 'error') : advice.find((one) => isIt(one.at) || one.all.some(isIt))
  if (finding) {
    openFinding(finding.id)
    return
  }
  if (at !== null) bring(at)
  openView('build')
}

/* ----------------------------------------------------------- following the stores */

/** A mistake made while following the stores is reported, and never stops the edit that was under way. */
function quietly(work: () => void): void {
  try {
    work()
  } catch (error) {
    console.error('Simulate could not follow a change of the stores', error)
  }
}

/**
 * Keeps what is remembered of the stage in step with the document, when its scenarios changed. The runtime has
 * let go by itself of a what-if that is gone from the scenario in hand: "No what-if" is then on the stage, and
 * what is remembered follows it. A step through the history changes nothing else on the stage, with one
 * exception: a what-if the step brings back, which was on the stage when it went, is on the stage again. It is
 * compared with what the person compares with now, else with what it was compared with when it went.
 */
function followStage(step: 'undo' | 'redo' | null, before: readonly Scenario[]): void {
  const scenario = openScenario()
  if (step !== null && left.size > 0) {
    const earlier = before.find((one) => one.id === scenario.id)
    const back = whatIfsOf(scenario).filter((whatIf) => !(earlier && whatIfOf(earlier, whatIf.id)) && left.has(leftKey(scenario.id, whatIf.id)))
    const last = back[back.length - 1]
    if (last) {
      const compared = left.get(leftKey(scenario.id, last.id)) ?? null
      if (useRun.getState().whatIf !== last.id) useRun.getState().setWhatIf(last.id)
      if (useRun.getState().whatIf === last.id && useRun.getState().comparing === null && compared !== null) compareWith(compared)
    }
    // What is in the document again has not left it: what was noted of it is spent.
    const own = factoryOf(useDoc.getState().doc).scenarios
    for (const key of [...left.keys()]) {
      if (own.some((one) => whatIfsOf(one).some((whatIf) => leftKey(one.id, whatIf.id) === key))) left.delete(key)
    }
  }
  remember(scenario.id, useRun.getState().whatIf)
}

/** A scenario that a step through the history took out of the document has nothing on the stage to remember; one that comes back is noted anew. */
function forgetGone(own: readonly Scenario[], before: readonly Scenario[]): void {
  const { lastWhatIf } = useSimulate.getState()
  const gone = before.filter((scenario) => Object.hasOwn(lastWhatIf, scenario.id) && !own.some((one) => one.id === scenario.id))
  if (gone.length === 0) return
  const kept = { ...lastWhatIf }
  for (const scenario of gone) delete kept[scenario.id]
  useSimulate.setState({ lastWhatIf: kept })
}

/** True when what a run was compared with is still there to compare with: a what-if of the scenario in hand, a kept run of the document. */
function stillThere(comparing: NonNullable<RunState['comparing']>): boolean {
  if (comparing.what === 'whatIf') return whatIfOf(openScenario(), comparing.whatIf ?? null) !== null
  if (comparing.what === 'kept') return factoryOf(useDoc.getState().doc).kept.some((kept) => kept.id === comparing.summary.id)
  return true
}

useRun.subscribe((state, prev) => {
  quietly(() => {
    if (state.comparing !== prev.comparing) {
      if (state.comparing !== null) {
        // Something is beside the run again: comparing is on.
        if (prev.comparing === null) comparingOff = null
      } else if (staging === 0 && prev.comparing !== null && state.whatIf !== null && state.whatIf === prev.whatIf) {
        // A comparison ended with the what-if still on the stage, and neither this file nor the runtime ended it
        // (the runtime ends one with a what-if that went onto the stage or out of the scenario, and one with a
        // kept run that is gone): the person turned comparing off.
        const itself = prev.comparing.what === 'whatIf' && prev.comparing.whatIf === state.whatIf
        if (!itself && stillThere(prev.comparing)) comparingOff = openScenario().id
      }
    }
    if (state.whatIf === prev.whatIf) return
    const was = there
    there = state.whatIf === null ? null : { scenario: openScenario().id, whatIf: state.whatIf }
    if (!was || was.whatIf !== prev.whatIf) return
    // Still in the document: another was put on the stage, or another scenario taken in hand.
    const scenario = factoryOf(useDoc.getState().doc).scenarios.find((one) => one.id === was.scenario)
    if (scenario && whatIfOf(scenario, was.whatIf)) return
    // It went out of the document while it was on the stage. The runtime lets go of it before it stops comparing.
    left.set(leftKey(was.scenario, was.whatIf), comparedOf(prev.comparing))
  })
})

useUI.subscribe((state, prev) => {
  quietly(() => {
    if (state.selection !== prev.selection && going === 0 && useSimulate.getState().waitsMostRank !== 0) useSimulate.setState({ waitsMostRank: 0 })
    if (state.scenarioId === prev.scenarioId) return
    // Comparing that was turned off stays off for the scenario it was turned off for, and no other.
    if (comparingOff !== null && comparingOff !== openScenario().id) comparingOff = null
    const origin = prev.scenarioId === null ? undefined : copiedFrom.get(prev.scenarioId)
    const gone = !factoryOf(useDoc.getState().doc).scenarios.some((scenario) => scenario.id === prev.scenarioId)
    // An undo took back the copy an edit here made, and the stores fell back to the document's first scenario.
    if (origin !== undefined && state.scenarioId === null && gone && historyStep() === 'undo') pickScenario(origin, { remember: false })
  })
})

useDoc.subscribe((state, prev) => {
  if (state.doc === prev.doc) return
  quietly(() => {
    if (state.doc.id !== prev.doc.id) {
      // Another document: nothing that was in hand for the last one means anything now.
      copiedFrom.clear()
      left.clear()
      lastGo = null
      comparingOff = null
      // What was asked for and not gone to yet is a shape of the last document: it is not gone to in this one,
      // and a shape of this one does not wait behind it.
      documents++
      moving = Promise.resolve()
      waiting = 0
      if (useSimulate.getState().waitsMostRank !== 0) useSimulate.setState({ waitsMostRank: 0 })
      return
    }
    const step = historyStep()
    const own = factoryOf(state.doc).scenarios
    const before = factoryOf(prev.doc).scenarios
    // What is on the stage is a what-if of a scenario: an edit or a step that leaves the scenarios alone leaves it alone.
    if (own === before) return
    if (step !== null) {
      for (const [copy, origin] of copiedFrom) {
        const was = before.some((scenario) => scenario.id === copy)
        const is = own.some((scenario) => scenario.id === copy)
        if (step === 'undo' && was && !is && useUI.getState().scenarioId === copy) pickScenario(origin, { remember: false })
        else if (step === 'redo' && !was && is && openScenario().id === origin) pickScenario(copy)
      }
      forgetGone(own, before)
    }
    followStage(step, before)
  })
})

// A what-if that is on the stage when this file loads is noted as one, like any that goes there later.
{
  const { whatIf } = useRun.getState()
  if (whatIf !== null) there = { scenario: openScenario().id, whatIf }
}

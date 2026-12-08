import { isHoldingSelection } from '../../../commands/hold'
import { inputHeld, isTextInput } from '../../../commands/registry'
import { engine, factoryGraph, openScenario, playhead, runReader, stageScope, useRun } from '../../../factory'
import type { Callout, RunState } from '../../../factory'
import { holdsExactly, PLATE_TITLES } from '../../../factory/bottleneck'
import type { Offer } from '../../../factory/bottleneck'
import type { FactoryGraph, Station } from '../../../factory/engine'
import { describeChangeHere, headline, scorecard, whatIfPlate } from '../../../factory/simulate'
import { sayKind, waitingAt } from '../../../factory/waits'
import type { Constraint, Waiting } from '../../../factory/waits'
import type { ArchDocument, FactoryRun, ID, ScenarioChange, StationId, WhatIf } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { handNow, onStage, wasRow, whatIfOfPlay } from './session'
import { useBottleneck } from './store'

/**
 * What the Bottleneck view puts on the stage (ai-factory-toc.md, T3.6): its plates, its spotlight, and its
 * caption in an export (T8.2). No React, and nothing is drawn here: the scene draws the callouts, the spotlight
 * and the caption this file hands to `useRun`. The signs and the ties are the stage's own looks, in every view,
 * and are not set here.
 *
 * **Plates**, under the owner 'bottleneck', three at most. Each says its title and what nothing else on the stage
 * says: the count, the line and "closed until Mon 09:00" are the lens's line's, the sign's and the hover's.
 * "The bottleneck" on the shape, with its kind in three words (on the doorway of a closed shape: "The bottleneck,
 * inside: {name}"; where the run keeps up: "Most of the waiting"); "To try here" on the shape or connector the
 * thing in hand would change, when that is another one, with its change in `describeChangeHere`'s words; once a
 * what-if is on the stage, Simulate's own plate "What if" in its place (the same function, `whatIfPlate` of
 * Simulate's face, under this view's owner); "Was the bottleneck" on the shape it moved from, a title alone. The
 * titles are the pure half's one table (`PLATE_TITLES`).
 *
 * **The spotlight**: the bottleneck, every shape whose chain ends there with the connectors between, and what
 * has room after it. It is set when the view opens and put back by `lightChain()` (Shift+Y); Esc clears it
 * (`followEscape`); a person who cleared it keeps the stage as they left it, and it follows a new record only
 * while it is still the one this file set.
 *
 * When it stops (the view's `leave`) nothing of this view stays on the stage.
 */

/** The owner of this view's callouts. */
export const OWNER = 'bottleneck'
/** A view sets three plates at the most. */
const MOST_PLATES = 3

/* ------------------------------------------------------- the run as this view reads it */

let aloneFor: { doc: ArchDocument; root: ID; graph: FactoryGraph } | null = null

/**
 * The graph the run on the stage names its shapes in, and the diagram on the stage as that run names it ('' the
 * main one). A run of the open inner diagram alone names its shapes as if that diagram were the main one.
 */
export function stageOfRun(): { graph: FactoryGraph; scope: StationId } {
  const { doc } = useDoc.getState()
  const root = doc.openDiagramId ?? null
  if (!useRun.getState().alone || root === null) return { graph: factoryGraph(), scope: stageScope() }
  if (!aloneFor || aloneFor.doc !== doc || aloneFor.root !== root) {
    let graph: FactoryGraph
    try {
      graph = engine.readFactory(doc, { root })
    } catch {
      graph = factoryGraph()
    }
    aloneFor = { doc, root, graph }
  }
  return { graph: aloneFor.graph, scope: '' }
}

function labelOf(station: Station | undefined): string {
  return station?.label.replace(/\s+/g, ' ').trim() || 'A shape with no name'
}

/**
 * Where something about a shape of the run stands: on the shape itself when it is in the diagram on the stage,
 * else on the shape of that diagram it is inside, its doorway (`inner` then names the one that was asked for).
 * Null when nothing on the stage leads to it.
 */
export function standsOn(graph: FactoryGraph, id: StationId, scope: StationId): { node: ID; inner: string | null } | null {
  const asked = graph.stations.get(id)
  let station = asked
  for (let depth = 0; station && depth < 16; depth++) {
    if ((station.parent ?? '') === scope) return { node: station.nodeId, inner: station === asked ? null : labelOf(asked) }
    station = station.parent === null ? undefined : graph.stations.get(station.parent)
  }
  return null
}

/** The shape of the run a shape of the drawing is. */
function stationOfNode(graph: FactoryGraph, node: ID, diagram: ID | null): Station | undefined {
  for (const station of graph.stations.values()) if (station.nodeId === node && (station.diagram ?? null) === diagram) return station
  return undefined
}

/* ------------------------------------------------------------------------ the plates */

export interface NotesInput {
  run: FactoryRun
  graph: FactoryGraph
  /** The diagram on the stage, as the run names it. */
  scope: StationId
  /** The bottleneck of the record on the stage, as the runtime read it; null while it has not. */
  constraint: Constraint | null
  /** The bottleneck of the ground the what-if on the stage is compared with; null with none there, or while it is not known. */
  was: Constraint | null
  /** The what-if on the stage. */
  whatIf: WhatIf | null
  /** What the run it is compared with came to, for where the plate "What if" stands; null when nothing is compared. */
  compared?: Pick<FactoryRun, 'totals' | 'stations'> | null
  /** The offer of the thing to try in hand; null when nothing is in hand, or it does not fit. */
  offer: Offer | null
  /**
   * The what-if a press of the thing in hand's button puts on the stage as it is, where the scenario has one of
   * that thing's (the session's `whatIfOfPlay`: an example's own stands in the thing's place, T5.4). Absent or
   * null: the press makes the offer's own change.
   */
  own?: Pick<WhatIf, 'changes'> | null
}

/** Where the place an offer names stands on the stage: its connector when that is drawn in the open diagram, else its shape or the doorway to it. */
function placeOf(at: Offer['at'], graph: FactoryGraph, scope: StationId): { at: Callout['at']; node: ID | null } | null {
  const diagram = at.diagram ?? null
  if ('edge' in at) {
    for (const link of graph.links.values()) {
      if (link.edgeId !== at.edge || (link.diagram ?? null) !== diagram) continue
      const from = graph.stations.get(link.from)
      if (from && (from.parent ?? '') === scope) return { at: { edge: link.edgeId }, node: null }
      const place = standsOn(graph, link.from, scope)
      return place ? { at: { node: place.node }, node: place.node } : null
    }
    return null
  }
  const station = stationOfNode(graph, at.node, diagram)
  const place = station ? standsOn(graph, station.id, scope) : null
  return place ? { at: { node: place.node }, node: place.node } : null
}

/** True for a change that names this shape or connector. */
function isAt(change: ScenarioChange, at: Offer['at']): boolean {
  if ('concept' in change.target) return false
  return 'edge' in at ? 'edge' in change.target && change.target.edge === at.edge : 'node' in change.target && change.target.node === at.node
}

/** The change of an offer that is about the place the offer names; the first one when none names it. */
function changeAt(offer: Offer): ScenarioChange | undefined {
  const changes = offer.changes ?? []
  return changes.find((change) => isAt(change, offer.at)) ?? changes[0]
}

/**
 * What the plate "To try here" says, and where (T3.6): what a press of the thing in hand's button would change.
 * Where the press puts a what-if of the scenario on the stage as it is and that one holds another change than
 * the thing offers now (`own`; the test is the button's own, `tryButton` of the tab's model),
 * the plate names that what-if's change, never one the press does not make: everything it sets at the
 * place the offer names, a later change of a property over an earlier, as the plate "What if" says it there once
 * it is on the stage; and where it changes that place not at all, what it sets at the first shape or connector
 * it does change, at that one. Else the offer's own change, at the offer's place. Null: no change to show.
 */
function toTryOf(offer: Offer, own: Pick<WhatIf, 'changes'> | null): { at: Offer['at']; change: ScenarioChange } | null {
  const offered = offer.changes ?? []
  if (own === null || offer.makes !== 'whatIf' || offered.length === 0 || holdsExactly(own.changes, offered)) {
    const change = changeAt(offer)
    return change ? { at: offer.at, change } : null
  }
  const first = own.changes.find((change) => isAt(change, offer.at)) ?? own.changes.find((change) => !('concept' in change.target))
  if (!first || 'concept' in first.target) return null
  const at = first.target
  const set: ScenarioChange['set'] = {}
  for (const change of own.changes) if (isAt(change, at)) Object.assign(set, change.set)
  return { at, change: { target: at, set } }
}

/**
 * The view's plates for what is on the stage, three at most (T3.6). Pure: the same list for the same input.
 * With a what-if on the stage the plate of what it changes is Simulate's own "What if", made by Simulate's own
 * function, where that function stands it.
 */
export function platesOf(input: NotesInput): Callout[] {
  const { run, graph, scope, constraint, was, whatIf, offer } = input
  const out: Callout[] = []
  let named: ID | null = null
  if (constraint && constraint.at !== null && (constraint.none === null || constraint.none === 'keepsUp')) {
    const place = standsOn(graph, constraint.at, scope)
    if (place) {
      named = place.node
      const title = constraint.none === 'keepsUp' ? PLATE_TITLES.waiting : place.inner !== null ? PLATE_TITLES.inside.replace('{name}', place.inner) : PLATE_TITLES.bottleneck
      out.push({ id: 'bottleneck', at: { node: place.node }, title, text: sayKind(constraint, run, graph, 'short') })
    }
  }
  if (whatIf === null && offer !== null) {
    const toTry = toTryOf(offer, input.own ?? null)
    const place = toTry ? placeOf(toTry.at, graph, scope) : null
    // Only on another shape than the one the first plate stands on: the card says the thing in hand for that one.
    if (toTry && place && (place.node === null || place.node !== named)) {
      out.push({ id: 'toTry', at: place.at, title: PLATE_TITLES.toTry, text: describeChangeHere(toTry.change, graph) })
    }
  }
  if (whatIf !== null) {
    const plate = whatIfPlate({ run, graph, whatIf, compared: input.compared ?? null, scope, waitsMost: null })
    if (plate) out.push({ ...plate, id: 'whatIf' })
  }
  if (whatIf !== null && was && was.none === null && was.at !== null && constraint && (constraint.none !== null || constraint.at !== was.at)) {
    const place = standsOn(graph, was.at, scope)
    if (place && place.node !== named) out.push({ id: 'was', at: { node: place.node }, title: PLATE_TITLES.was, text: '' })
  }
  return out.slice(0, MOST_PLATES)
}

/* --------------------------------------------------------------------- the spotlight */

/**
 * What the view lights (T3.6): the bottleneck, every shape whose chain ends there at this moment with the
 * connectors on the way, and what has room after it, each where it stands in the diagram on the stage. Null
 * where no shape is named: nothing is singled out.
 */
export function chainOf(input: { graph: FactoryGraph; scope: StationId; constraint: Constraint | null; waiting: Waiting | null }): NonNullable<RunState['spotlight']> | null {
  const { graph, scope, constraint, waiting } = input
  if (!constraint || constraint.at === null) return null
  const nodes = new Set<ID>()
  const edges = new Set<ID>()
  const light = (id: StationId): void => {
    const place = standsOn(graph, id, scope)
    if (place) nodes.add(place.node)
  }
  light(constraint.at)
  if (constraint.seenAt !== null) light(constraint.seenAt)
  for (const wait of waiting?.waits ?? []) {
    if (wait.end !== constraint.at) continue
    light(wait.at)
    for (const id of wait.through) light(id)
    for (const id of wait.via) {
      const link = graph.links.get(id)
      const from = link ? graph.stations.get(link.from) : undefined
      if (link && from && (from.parent ?? '') === scope) edges.add(link.edgeId)
    }
  }
  for (const id of constraint.room) light(id)
  if (nodes.size === 0) return null
  return { nodes: [...nodes], edges: [...edges] }
}

/** What this file last set as the spotlight: it is replaced or taken off only while it is still this one. */
let lit: RunState['spotlight'] = null

function chainNow(): NonNullable<RunState['spotlight']> | null {
  const { run, status, part, constraint } = useRun.getState()
  const reader = runReader()
  if (!run || !reader || status !== 'ready' || part !== 'load' || constraint === null) return null
  const { graph, scope } = stageOfRun()
  let waiting: Waiting | null = null
  try {
    waiting = waitingAt(run, graph, reader, playhead().time, { scope })
  } catch (error) {
    console.error('Bottleneck could not read what waits', error)
  }
  return chainOf({ graph, scope, constraint, waiting })
}

/** Lights the bottleneck's chain (the view opens; Shift+Y puts it back). False where no shape is named for the run on the stage. */
export function lightChain(): boolean {
  const chain = chainNow()
  if (chain === null) return false
  lit = chain
  useRun.getState().setSpotlight(chain)
  return true
}

/** Takes this view's spotlight off, when it is still the one on the stage. */
function unlight(): void {
  if (lit !== null && useRun.getState().spotlight === lit) useRun.getState().setSpotlight(null)
  lit = null
}

/**
 * Esc clears the spotlight (T3.6): the drawing is whole again, and stays so until Shift+Y puts the light back.
 * It takes its place in the order of the stage's own Esc (commands/defs/tools.ts): a drag, an armed tool, adding
 * to the selection and the selection itself come first, each with a press of its own; with none of those in the
 * way this press takes the light off and does nothing else: it does not go on to "show everything" or out of the
 * open diagram. Heard on `document`, so after the control that has the keyboard (a menu, the side tab, a field
 * take their own Esc first) and before the app's own keys on `window`; never while a dialog is open, a field is
 * typed in or someone is presenting, whose Esc ends that.
 */
function onEscape(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
  if (useRun.getState().spotlight === null) return
  const ui = useUI.getState()
  if (ui.presenting || ui.dialog !== null || ui.gesture !== null || ui.tool !== 'select' || inputHeld()) return
  if (ui.selection.nodeIds.length > 0 || ui.selection.edgeIds.length > 0) return
  if (isHoldingSelection() || isTextInput(e.target)) return
  e.preventDefault()
  e.stopPropagation()
  // `lit` stays what it was: the light on the stage is no longer this file's, so a new record does not put it back.
  useRun.getState().setSpotlight(null)
}

/** Listens for Esc while the view is open. Returns what stops it. */
function followEscape(): () => void {
  if (typeof document === 'undefined') return () => {}
  const page = document
  page.addEventListener('keydown', onEscape)
  return () => page.removeEventListener('keydown', onEscape)
}

/* ----------------------------------------------------------------------- the caption */

/** The headline of the run, as Simulate's card has it, for a picture and for a video from this view (T8.2): "… Simulated." */
function captionText(): string | null {
  const { run, status, comparing, advice: problems } = useRun.getState()
  if (!run || status === 'none') return null
  const { graph } = stageOfRun()
  const facts = comparing ? (comparing.run ? { totals: comparing.run.totals, stations: comparing.run.stations } : { totals: comparing.summary.totals, stations: comparing.summary.stations }) : null
  return headline(scorecard({ run: status === 'working' ? null : run, graph, scenario: openScenario(), whatIf: onStage(), compared: facts && comparing ? { ...facts, name: comparing.name } : null, problems }))
}

/* ------------------------------------------------------------------------- following */

/** What the stage was last told, as text: it is told again only when this changes. */
let told = '[]'

function tell(callouts: readonly Callout[]): void {
  const text = JSON.stringify(callouts)
  if (text === told) return
  told = text
  useRun.getState().setCallouts(OWNER, callouts)
}

function setPlates(): void {
  const { run, status, part, constraint } = useRun.getState()
  if (!run || status === 'none' || part !== 'load') {
    tell([])
    return
  }
  // A record that is still being worked out has no bottleneck yet: the plates of the run before it stand.
  if (status !== 'ready') return
  try {
    const { graph, scope } = stageOfRun()
    const whatIf = onStage()
    const { comparing } = useRun.getState()
    const compared = !comparing ? null : comparing.run ? { totals: comparing.run.totals, stations: comparing.run.stations } : { totals: comparing.summary.totals, stations: comparing.summary.stations }
    const hand = handNow()
    // The what-if a press of the thing in hand's button puts on the stage as it is: the plate names its change, as the card's button names it.
    const own = hand.play !== null && hand.offer !== null ? whatIfOfPlay(openScenario(), hand.play.id, hand.offer.changes) : null
    tell(platesOf({ run, graph, scope, constraint, was: whatIf ? (wasRow()?.constraint ?? null) : null, whatIf, compared, offer: hand.offer, own }))
  } catch (error) {
    // A record that cannot be read has no plates; the run and the stage go on.
    console.error('Bottleneck could not set its plates', error)
    tell([])
  }
}

/**
 * Starts setting this view's plates, its spotlight and its caption in an export, and listening for the Esc that
 * clears the spotlight. Returns the function that stops it: that takes the plates off, the spotlight when it is
 * still this view's, and the caption if it is.
 */
export function startStageNotes(): () => void {
  let stopped = false
  let after: ReturnType<typeof setTimeout> | null = null
  /** The record the spotlight was last set for: a new one is lit by itself only once. */
  let litFor: FactoryRun | null = null
  /** The caption this view set for an export, and what was there before it. */
  let caption: { set: RunState['caption']; before: RunState['caption'] } | null = null

  /** The chain is lit once for each record that comes with its bottleneck, unless a person took the light away meanwhile. */
  const light = (): void => {
    const { run, status, constraint, spotlight } = useRun.getState()
    if (!run || status !== 'ready' || constraint === null || litFor === run) return
    const first = litFor === null
    // After the first record only while the light on the stage is still this view's: a person who cleared it, or lit something else, keeps that.
    if (!first && (lit === null || spotlight !== lit)) {
      litFor = run
      return
    }
    litFor = run
    if (!lightChain()) unlight()
  }
  const look = (): void => {
    if (stopped) return
    setPlates()
    light()
  }
  /** Looks now, and once more when whoever changed the stores has finished. */
  const lookNow = (): void => {
    look()
    if (stopped || after !== null) return
    after = setTimeout(() => {
      after = null
      look()
    }, 0)
  }

  const exportChanged = (on: boolean): void => {
    if (on && caption === null) {
      let text: string | null = null
      try {
        text = captionText()
      } catch (error) {
        console.error('Bottleneck could not write its caption', error)
      }
      if (text === null) return
      const set = { text }
      caption = { set, before: useRun.getState().caption }
      useRun.getState().setCaption(set)
    } else if (!on && caption !== null) {
      // Taken off only if it is still the one set here.
      if (useRun.getState().caption === caption.set) useRun.getState().setCaption(caption.before)
      caption = null
    }
  }

  const stopRun = useRun.subscribe((state, before) => {
    if (
      state.run !== before.run ||
      state.status !== before.status ||
      state.part !== before.part ||
      state.constraint !== before.constraint ||
      state.tried !== before.tried ||
      state.comparing !== before.comparing ||
      state.alone !== before.alone ||
      state.whatIf !== before.whatIf
    )
      lookNow()
  })
  const stopUI = useUI.subscribe((state, before) => {
    if (state.exporting !== before.exporting) exportChanged(state.exporting)
    if (state.scenarioId !== before.scenarioId) lookNow()
  })
  // The diagram that is open, and a what-if that was renamed, edited or deleted: both are in the document.
  const stopDoc = useDoc.subscribe((state, before) => {
    if (state.doc.openDiagramId !== before.doc.openDiagramId || state.doc.factory !== before.doc.factory) lookNow()
  })
  // The thing in hand: the cursor, what was put aside, what was kept and what was made the drawing's own.
  const stopOwn = useBottleneck.subscribe((state, before) => {
    if (state.cursor !== before.cursor || state.aside !== before.aside || state.kept !== before.kept || state.adopted !== before.adopted) lookNow()
  })

  const stopKeys = followEscape()

  lookNow()
  if (useUI.getState().exporting) exportChanged(true)

  return () => {
    if (stopped) return
    stopped = true
    if (after !== null) clearTimeout(after)
    after = null
    stopKeys()
    stopRun()
    stopUI()
    stopDoc()
    stopOwn()
    if (caption !== null && useRun.getState().caption === caption.set) useRun.getState().setCaption(caption.before)
    caption = null
    unlight()
    told = '[]'
    useRun.getState().setCallouts(OWNER, [])
  }
}

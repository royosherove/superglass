import { useSyncExternalStore } from 'react'
import { addressesBroken } from '../../../api/webStands'
import { toast } from '../../../commands/context'
import { cutShort } from '../../../api/runCut'
import { editableScenario, factoryGraph, openScenario, runReader, useRun } from '../../../factory'
import { fixesFor } from '../../../factory/advice'
import { gained, inHand, playsFor, proofAsks, triedRows } from '../../../factory/bottleneck'
import type { Kept, Offer, Play, PlayContext, Tried } from '../../../factory/bottleneck'
import { PUT_IN_THE_CHAT } from '../../../factory/bottleneck/plays/most'
import type { FactoryGraph, RunReader } from '../../../factory/engine'
import { findingsOf, sayExpectation } from '../../../factory/findings'
import type { RunFinding } from '../../../factory/findings'
import { verdict, whatIfOf, whatIfsOf } from '../../../factory/simulate'
import type { Verdict } from '../../../factory/simulate'
import { groundOf } from '../../../factory/waits'
import type { Constraint, TriedRun } from '../../../factory/waits'
import { hasLoad } from '../../../model/factory'
import type { ArchDocument, FactoryRun, ID, RunTotals, Scenario, ScenarioChange, StationId, WhatIf } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { graphAsDrawn } from '../../lineCard/graphAsDrawn'
import { agentCanBeAsked as chatCanBeAsked, onCanBeAskedChanged, QUESTION_NOT_COPIED } from '../../agent/asking'
import { copyText } from '../../agent/copy'
import { putInMessageBox } from '../../agent/suggestions'
import { besideOnStage } from '../besideOnStage'
import { whatIfActions } from '../whatIfActions'
import { KEEP_TITLE } from './bottleneckWords'
import { markOf } from './panel/model'
import { asideFor, keptFor, useBottleneck } from './store'
import type { Heading, KeptNote } from './store'

/**
 * What a person does in the Bottleneck view (ai-factory-toc.md, T5.4 to T5.6 and T3.3): the one code path by
 * which the view changes anything. The card, the bar's buttons, the tab and the view's commands all call these;
 * none of them writes the document, the run or the view's store itself.
 *
 * A Try writes the scenario and never the drawing, through the one action two views call (`whatIfActions`,
 * T9.7): this view imports nothing of Simulate's folder. What a thing to try is, whether it fits and what it
 * makes is the view's pure half's to say (`playsFor`, `inHand`, `proofAsks`, `gained` of src/factory/bottleneck):
 * nothing here decides what "more" is or which thing comes first. The view works no run out and keeps no
 * result: what was tried is read from the runtime's trail (`useRun.tried`).
 */

/* ------------------------------------------------------------------ what it says */

/** With no run of a load to read: what a press that needs one says. */
export const NO_LOAD_RUN = 'Nothing to try yet: this view reads a run of all the work.'
/** What is said where nothing fits (T5.3). */
export const NOTHING_TO_TRY = 'Nothing to try here.'
export const NOTHING_TO_TRY_KEEPS_UP = 'Nothing to try: the run keeps up with room to spare.'
/**
 * Nothing is in hand, and yet something fits or was tried (the card is at "5 Look again" once a try gained, or
 * everything under 2 to 4 was tried or put aside): "nothing to try" would not be true there, so
 * the press says where the next move is. The first where what is on the stage gained and can be kept.
 */
export const NOTHING_IN_HAND_KEEP = `Nothing is picked now: “${KEEP_TITLE}” keeps what gained, and Shift+9 goes to the next thing to try.`
export const NOTHING_IN_HAND_NEXT = 'Nothing is picked now: Shift+9 goes to the next thing to try.'
/** "Keep this change and look for the next bottleneck", writing the what-if into the drawing and "Take back" with nothing to do them to. */
export const NO_WHAT_IF_SHOWN = 'No what-if is shown: try something first.'
export const NOT_A_GAIN = 'This what-if gets no more done: there is nothing to keep.'
export const LESS_DONE = 'This what-if gets less done: there is nothing to keep.'
/** The same two where nothing limits what gets done: there a gain is a shorter typical lead time, and Done is never the test (T5.4). */
export const LEAD_TIME_NO_SHORTER = 'This what-if makes the lead time no shorter: there is nothing to keep.'
export const LEAD_TIME_LONGER = 'This what-if makes the lead time longer: there is nothing to keep.'
/** Worse where the scenario kept up, with a lead time that is no longer: it finished a smaller share of its work, or it does not keep up any more. */
export const LESS_OF_THE_WORK = 'This what-if gets less of the work done: there is nothing to keep.'
export const KEEPS_UP_NO_MORE = 'This what-if does not keep up where the scenario did: there is nothing to keep.'
export const NOTHING_KEPT = 'Nothing was kept in this scenario.'
/** "Prove it" where no bottleneck is named for the run on the stage. */
export const NOTHING_TO_PROVE = 'No bottleneck is named for this run: there is nothing to prove.'
/** "Go to the worst moment" with no bottleneck read yet. */
export const NO_WORST_MOMENT = 'The worst moment is not known yet.'
/** What the button that hands a question to the agent says with nobody signed in (T3.3, part 7; T5.2); with somebody it is the pure half's `PUT_IN_THE_CHAT`. */
export const COPY_THE_QUESTION = 'Copy the question'
/** Said when the question was copied. */
export const QUESTION_COPIED = 'Copied the question.'

/* ------------------------------------------------------------------- the reading */

/** A row of the playbook as the pure half gives it: the thing to try, its offer or why it does not fit, and what was tried of it. */
export type PlayRow = ReturnType<typeof playsFor>[number]

/** The verdict and the findings of the record last asked about: read once for each record, not with every look. */
let read: { run: FactoryRun; graph: FactoryGraph; constraint: Constraint | null; verdict: Verdict; findings: readonly RunFinding[] } | null = null

function readingOf(run: FactoryRun, graph: FactoryGraph, reader: RunReader, constraint: Constraint | null): { verdict: Verdict; findings: readonly RunFinding[] } {
  if (read && read.run === run && read.graph === graph && read.constraint === constraint) return read
  const said = verdict(run, graph, reader)
  let findings: readonly RunFinding[] = []
  try {
    // One call, with the bottleneck handed in: the eight of the run, then the chapter's five (T6.2).
    findings = findingsOf(run, graph, reader, constraint ? { constraint } : undefined)
  } catch (error) {
    console.error('Bottleneck could not read the findings of the run', error)
  }
  read = { run, graph, constraint, verdict: said, findings }
  return read
}

/** The what-if on the stage; null is "No what-if". */
export function onStage(): WhatIf | null {
  return whatIfOf(openScenario(), useRun.getState().whatIf)
}

/** The rows of the dock, and what a thing to try is held against: the scenario's what-ifs with the numbers the runtime's trail has for them. */
let rows: { scenario: Scenario; trail: readonly TriedRun[]; kept: readonly Kept[]; tried: Tried[] } | null = null

/** `triedRows` of the scenario in hand, the runtime's trail and what the view's store kept (a round before is named by what was kept): asked once for the same three. */
export function triedNow(): readonly Tried[] {
  const scenario = openScenario()
  const trail = useRun.getState().tried
  const kept = keptFor(useBottleneck.getState(), scenario.id)
  if (!rows || rows.scenario !== scenario || rows.trail !== trail || rows.kept !== kept) rows = { scenario, trail, kept, tried: triedRows(scenario, trail, kept) }
  return rows.tried
}

/** What the context was last made from, and the context: the same object for as long as nothing it holds changed. */
let made: { key: readonly unknown[]; ctx: PlayContext; plays: { said: PlayContext; rows: PlayRow[] } | null; on: string } | null = null

/**
 * What a thing to try is asked with (T9.2): the load's record on the stage with its drawing and its reader, the
 * scenario and the what-if on the stage, Simulate's verdict, the bottleneck as the runtime read it, the findings,
 * what was tried, and from the view's store what was kept and what was made the drawing's own. Null while the
 * view has no whole record of a load to read, or the bottleneck has not been read yet: nothing is in hand then
 * but "1 Find it".
 *
 * While the next record of the same load is being worked out (a what-if was just put on the stage, the drawing
 * changed) and until its bottleneck has been read, what was read of the last one stands, as the card's numbers
 * do: the playbook does not fall back to "1 Find it" for the moment in between.
 */
export function context(): PlayContext | null {
  const { run, status, part, constraint } = useRun.getState()
  const reader = runReader()
  if (!run || !reader || status !== 'ready' || part !== 'load' || constraint === null) {
    const between = part === 'load' && (status === 'old' || status === 'working' || (status === 'ready' && constraint === null))
    return made && between && made.on === loadKey() ? made.ctx : null
  }
  const graph = factoryGraph()
  const scenario = openScenario()
  const { doc } = useDoc.getState()
  const whatIf = onStage()
  const tried = triedNow()
  const store = useBottleneck.getState()
  const kept = keptFor(store, scenario.id)
  const key = [run, graph, reader, doc, scenario, whatIf, constraint, tried, kept, store.adopted]
  if (made && made.key.length === key.length && made.key.every((value, at) => value === key[at])) return made.ctx
  const { verdict: said, findings } = readingOf(run, graph, reader, constraint)
  const ctx: PlayContext = { run, graph, reader, doc, scenario, whatIf, verdict: said, constraint, findings, tried, kept, adopted: store.adopted }
  made = { key, ctx, plays: null, on: loadKey() }
  return ctx
}

/** The last context that was said by other names than the file's, and what it was made from. */
let shown: { of: PlayContext; graph: FactoryGraph; ctx: PlayContext } | null = null

/**
 * A context (`context()`) as the screen says it: every shape by the name that the stage draws, in the verdict and
 * the findings too. The context itself where the names are the file's. What is written into the scenario, copied
 * or handed to the agent is read from the context itself.
 */
export function asDrawn(ctx: PlayContext): PlayContext
export function asDrawn(ctx: PlayContext | null): PlayContext | null
export function asDrawn(ctx: PlayContext | null): PlayContext | null {
  const graph = ctx && graphAsDrawn(ctx.graph)
  if (!ctx || !graph || graph === ctx.graph) return ctx
  if (shown?.of !== ctx || shown.graph !== graph) {
    const { verdict: said, findings } = readingOf(ctx.run, graph, ctx.reader, ctx.constraint)
    shown = { of: ctx, graph, ctx: { ...ctx, graph, verdict: said, findings } }
  }
  return shown.ctx
}

const NO_ROWS: PlayRow[] = []

function playbookOf(ctx: PlayContext): PlayRow[] {
  try {
    return playsFor(ctx)
  } catch (error) {
    console.error('Bottleneck could not read its playbook', error)
    return []
  }
}

/** A row in the words of its twin: what a press does, and the question for the agent, stay the row's own. */
function inWordsOf(row: PlayRow, twin: PlayRow | undefined): PlayRow {
  if (row.offer && twin?.offer) {
    const { why, watch, button } = twin.offer
    return { ...row, offer: { ...row.offer, why, watch, button } }
  }
  return row.not !== null && twin && twin.not !== null ? { ...row, not: twin.not } : row
}

/**
 * Every thing to try with its offer, or why it does not fit, in the playbook's order; none while there is no
 * context. The words name each shape as the stage draws it. Asked once for a context and its names.
 */
export function plays(): readonly PlayRow[] {
  const ctx = context()
  if (!ctx || !made) return NO_ROWS
  const said = asDrawn(ctx)
  if (made.plays?.said !== said) {
    const rows = playbookOf(ctx)
    const twins = said === ctx ? rows : playbookOf(said)
    made.plays = { said, rows: said === ctx ? rows : rows.map((row) => inWordsOf(row, twins.find((twin) => twin.play.id === row.play.id))) }
  }
  return made.plays.rows
}

/** What is in hand: which of the five, and the thing to try under it with its offer; `play` null when nothing is. */
export interface Hand {
  of: Heading
  play: Play | null
  offer: Offer | null
  tried: Tried | null
}

const FIRST: Hand = Object.freeze({ of: 1, play: null, offer: null, tried: null })

/**
 * The thing to try in hand (T3.3, part 6): where a person put the list's cursor, while that one still fits or
 * was tried; else the one the rule names (`inHand`), asked with what was put aside. "1 Find it" and nothing
 * while no record of the load is ready.
 */
export function handNow(): Hand {
  const ctx = context()
  if (!ctx) return FIRST
  const all = plays()
  const store = useBottleneck.getState()
  const cursor = store.cursor[ctx.scenario.id] ?? null
  // One that was tried stays under the cursor while its own what-if is on the stage, where it is offered no more ("This what-if already has this.").
  const picked = cursor === null ? undefined : all.find((row) => row.play.id === cursor && (row.offer !== null || row.tried !== null))
  if (picked) return { of: picked.play.of, play: picked.play, offer: picked.offer, tried: picked.tried }
  let named: { of: Heading; play: string | null }
  try {
    named = inHand(ctx, asideFor(store, ctx.scenario.id))
  } catch (error) {
    console.error('Bottleneck could not say what is in hand', error)
    return FIRST
  }
  const row = named.play === null ? undefined : all.find((one) => one.play.id === named.play)
  return { of: named.of, play: row?.play ?? null, offer: row?.offer ?? null, tried: row?.tried ?? null }
}

/* ------------------------------------------------------------- for a component */

let tick = 0
const listeners = new Set<() => void>()
let detach: (() => void) | null = null

function changed(): void {
  tick += 1
  for (const listener of [...listeners]) listener()
}

/** One set of subscriptions serves every component: to what the session reads (whether an agent can be asked is the chat's own listener), and not to a playhead that only moved. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!detach) {
    const stops = [
      useRun.subscribe((state, before) => {
        if (
          state.run !== before.run ||
          state.status !== before.status ||
          state.part !== before.part ||
          state.constraint !== before.constraint ||
          state.tried !== before.tried ||
          state.whatIf !== before.whatIf ||
          state.comparing !== before.comparing
        )
          changed()
      }),
      useDoc.subscribe((state, before) => {
        if (state.doc !== before.doc) changed()
      }),
      useUI.subscribe((state, before) => {
        if (state.scenarioId !== before.scenarioId || state.phaseHolds?.phase !== before.phaseHolds?.phase) changed()
      }),
      useBottleneck.subscribe(changed),
      // Whether an agent can be asked: what the button for it says.
      onCanBeAskedChanged(changed),
    ]
    detach = () => {
      for (const stop of stops) stop()
    }
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && detach) {
      detach()
      detach = null
    }
  }
}

/**
 * For a component that draws what the session reads (`context()`, `plays()`, `handNow()`, `triedNow()`, what can
 * be kept): it draws again whenever the run, its bottleneck, the trail, the what-if on the stage, the document,
 * the scenario in hand or the view's own store changes. The number only says that something did.
 */
export function useSession(): number {
  return useSyncExternalStore(
    subscribe,
    () => tick,
    () => tick,
  )
}

/* -------------------------------------------------- the run it is compared with */

/**
 * The row of the trail for "No what-if" on the ground the scenario stands on now: what "was" is read from, on
 * the card, in the dock and in `sayAfter` (T9.4: one row). Null while the runtime holds no such record.
 */
export function wasRow(): TriedRun | null {
  const trail = useRun.getState().tried
  const staged = useRun.getState().whatIf
  // The newest row of the what-if on the stage says which ground it was run on; with none, the newest row does.
  const mine = staged === null ? undefined : [...trail].reverse().find((row) => row.whatIf === staged)
  const ground = mine?.ground ?? trail.at(-1)?.ground
  for (let at = trail.length - 1; at >= 0; at--) {
    const row = trail[at]
    if (row.whatIf === null && (ground === undefined || row.ground === ground)) return row
  }
  return null
}

/**
 * `wasRow` where the run on the stage is set beside it. Null also where either of the two ended too big: such a
 * run is no figure to set beside the other (../besideOnStage).
 */
export function wasBeside(): TriedRun | null {
  const { run } = useRun.getState()
  const row = wasRow()
  return row === null || (run !== null && cutShort(run)) || row.summary.outgrew !== undefined ? null : row
}

/**
 * The totals of the run the one on the stage is compared with: the trail's row for "No what-if"; else what the
 * runtime compares with, when that is "No what-if". None where one of the two ended too big.
 */
function wasTotals(): RunTotals | null {
  if (wasRow() !== null) return wasBeside()?.summary.totals ?? null
  const { run, comparing } = useRun.getState()
  if (comparing?.what !== 'noWhatIf' || besideOnStage(run, comparing).apart !== null) return null
  return comparing.run ? comparing.run.totals : comparing.summary.totals
}

/**
 * The run the one on the stage is compared with, for the card's "was" and for `sayAfter`: its totals and where its
 * bottleneck was. Null with no what-if on the stage, and while the runtime holds no "No what-if" for it.
 */
export function wasNow(): { totals: RunTotals; constraint: Constraint | null } | null {
  if (onStage() === null) return null
  const totals = wasTotals()
  return totals ? { totals, constraint: wasBeside()?.constraint ?? null } : null
}

/**
 * Whether the what-if on the stage gained, by the one rule (`gained`, T5.4): 'more', 'same' or 'less'; null
 * with no what-if on the stage, or while either run is not whole. `limits` is the ground's: what the bottleneck
 * limited before the what-if. The rule is handed the bottleneck of the run on the stage, as the runtime read it:
 * a run that falls behind where the ground kept up is less whatever its counts say,
 * and one that stopped moving is never more. Until the runtime has read it, the counts alone say.
 */
export function gainNow(): 'more' | 'same' | 'less' | null {
  const { run, status, part, constraint } = useRun.getState()
  if (!run || status !== 'ready' || part !== 'load' || onStage() === null) return null
  const was = wasTotals()
  if (!was) return null
  return gained(run.totals, was, limitsNow(), constraint)
}

/** What a gain is judged by for the what-if on the stage: what the bottleneck limited on the ground it is compared with; with no such row, in the run on the stage. */
function limitsNow(): Constraint['limits'] {
  return wasRow()?.constraint?.limits ?? useRun.getState().constraint?.limits ?? 'done'
}

/* ------------------------------------------------------------------------ a Try */

/** The target of a change as one text, whichever way round its fields were written. */
function targetKey(target: ScenarioChange['target']): string {
  if ('concept' in target) return `concept:${target.concept}`
  return 'edge' in target ? `edge:${target.diagram ?? ''}/${target.edge}` : `node:${target.diagram ?? ''}/${target.node}`
}

/** A list of changes as one text: the same for two lists that set the same things to the same values, in any order. */
function changesKey(changes: readonly ScenarioChange[]): string {
  const said = changes.map((change) => {
    const set = Object.entries(change.set ?? {})
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return JSON.stringify([targetKey(change.target), set])
  })
  return said.sort().join('\n')
}

/** Of several what-ifs that are a thing's: the one on the stage, else the newest. */
function onStageElseNewest(found: readonly WhatIf[]): WhatIf | null {
  const staged = useRun.getState().whatIf
  return found.find((whatIf) => whatIf.id === staged) ?? found.at(-1) ?? null
}

/** True when a what-if holds exactly these changes: the same shapes and connectors, each with the same numbers, in any order. */
function holdsExactly(whatIf: WhatIf, changes: readonly ScenarioChange[]): boolean {
  return changes.length > 0 && whatIf.changes.length === changes.length && changesKey(whatIf.changes) === changesKey(changes)
}

/**
 * The what-if of a thing to try (T5.4): the one that was made by it (`WhatIf.play`), else one of the scenario
 * that already holds exactly its changes, which is used as it is and is that thing's (the examples' own stand in
 * their places). Where several are the thing's (the example's own "Twice the tickets" and a push made beside
 * it): the one on the stage, else the newest. Null when the scenario has none.
 */
export function whatIfOfPlay(scenario: Scenario, play: string, changes: readonly ScenarioChange[] | undefined): WhatIf | null {
  const all = whatIfsOf(scenario)
  const byPlay = onStageElseNewest(all.filter((whatIf) => whatIf.play === play))
  if (byPlay) return byPlay
  if (!changes || changes.length === 0) return null
  return onStageElseNewest(all.filter((whatIf) => holdsExactly(whatIf, changes)))
}

/**
 * The what-ifs that were put on the stage in this session for a thing to try that did not make them, each with
 * that thing: a what-if of the scenario that holds exactly the thing's changes is used as it is and is that
 * thing's (T5.4), and carries no `play` to say so (the examples' own). By the load and the what-if's id.
 */
const stagedFor = new Map<string, string>()

const stagedKey = (whatIf: ID): string => `${loadKey()}\n${whatIf}`

/**
 * The thing to try the what-if on the stage is of (T5.4): the one that made it (`WhatIf.play`), else the one it
 * was put on the stage for in this session because it holds exactly that thing's changes. Null with "No what-if"
 * on the stage, and for a what-if that is no thing's.
 */
export function playOnStage(): string | null {
  const staged = onStage()
  if (staged === null) return null
  if (staged.play !== undefined) return staged.play
  return stagedFor.get(stagedKey(staged.id)) ?? null
}

/** The row of a thing to try by its id, as the playbook has it now. */
function rowOf(play: string): PlayRow | undefined {
  return plays().find((row) => row.play.id === play)
}

/**
 * Why nothing can be tried with a press, when nothing can: no run of a load; the thing in hand was tried already;
 * nothing is in hand though the list has more (where the next move is); nothing fits (T5.3's two sentences).
 * Undefined when the thing in hand can be tried.
 */
export function nothingInHand(): string | undefined {
  const ctx = context()
  if (!ctx) return NO_LOAD_RUN
  const hand = handNow()
  if (hand.play !== null && hand.offer !== null) return undefined
  // In hand, and tried already: why it is not offered again is the playbook's own sentence.
  if (hand.play !== null) return rowOf(hand.play.id)?.not ?? NOTHING_TO_TRY
  // Nothing in hand, and the list still has somewhere to go (the same list Shift+8 and Shift+9 walk): the next move.
  if (plays().some((row) => row.offer !== null || row.tried !== null)) return cannotKeep() === undefined ? NOTHING_IN_HAND_KEEP : NOTHING_IN_HAND_NEXT
  return ctx.constraint.none === 'keepsUp' ? NOTHING_TO_TRY_KEEPS_UP : NOTHING_TO_TRY
}

/** The dock "Tried" opens by itself with the first try (T3.5); after that it is as the person left it. */
let dockOpened = false

function openDockOnce(): void {
  if (dockOpened) return
  dockOpened = true
  // The dock that `setDock` writes is the open view's: with another view open nothing of this one is opened.
  const ui = useUI.getState()
  if (ui.factoryView === 'bottleneck' && !ui.dock.bottleneck.open) ui.setDock({ open: true })
}

/** The first fix of advice a thing to try names, where advice has it today for that place; null where it has none. */
function fixOf(offer: Offer, doc: ArchDocument, graph: FactoryGraph) {
  if (!offer.fix) return null
  return fixesFor(offer.fix.code, offer.fix.at, doc, graph).find((fix) => fix.go === undefined) ?? null
}

/** The shape of the run a reference names, for the action that brings a fix to it. */
function stationAt(graph: FactoryGraph, at: Offer['at']): StationId | null {
  if ('node' in at) {
    for (const station of graph.stations.values()) if (station.nodeId === at.node && (station.diagram ?? null) === (at.diagram ?? null)) return station.id
    return null
  }
  for (const link of graph.links.values()) if (link.edgeId === at.edge && (link.diagram ?? null) === (at.diagram ?? null)) return link.from
  return null
}

/**
 * Tries a thing of the playbook (T5.4; the button on its row, Enter there, and Shift+Z for the one in hand).
 * What it does is what the thing makes (T5.2):
 *
 * - a what-if: the thing's own what-if goes on the stage ALONE, in place of whatever was there, compared with
 *   "No what-if". One the scenario has already (made by this thing, or holding exactly its changes) is used as
 *   it is; else one is made, named after the thing, with its `play` set: one undo step. Where the thing's own
 *   what-if is on the stage already and the thing is offered again from the numbers in force ("Send more work
 *   until it no longer keeps up" doubles again), the what-if the thing made takes the new numbers, and beside one of the
 *   scenario's own one is made. With 24 what-ifs in the scenario the shared action says the session's sentence
 *   and nothing is tried;
 * - a fix: the fix of advice, one undo step, with its own toast;
 * - an expectation: one check more in what the scenario expects, one undo step, and a toast that says it;
 * - an idea: the thing's question goes into the agent's box and the Agent tab comes forward; nothing is sent.
 *
 * True when something was done. One that does not fit says why and does nothing.
 */
export function tryPlay(play: string, opts: { join?: boolean } = {}): boolean {
  const ctx = context()
  if (!ctx) {
    toast(NO_LOAD_RUN)
    return false
  }
  const row = rowOf(play)
  if (!row || row.offer === null) {
    toast(row?.not ?? NOTHING_TO_TRY)
    return false
  }
  const { offer } = row
  // "Prove it" carries no change of its own: its button makes the trials, one after the other (T5.5).
  if (row.play.id === PROVE) {
    void prove()
    return true
  }
  const actions = whatIfActions()
  if (offer.makes === 'whatIf') {
    const changes = offer.changes ?? []
    if (changes.length === 0) {
      toast(NOTHING_TO_TRY)
      return false
    }
    const before = { doc: useDoc.getState().doc, staged: useRun.getState().whatIf }
    if (opts.join) {
      // The second choice, "Add this to the what-if that is shown": the changes join what is there, as in Simulate.
      actions.tryChanges(changes)
    } else {
      // The scenario as it is now: while the next record is worked out the context is the last one's.
      const own = whatIfOfPlay(openScenario(), row.play.id, changes)
      if (own && own.id === before.staged && !holdsExactly(own, changes)) {
        // The thing's own what-if is on the stage and the thing is offered again, from the numbers in force (a
        // push that doubles again). One the thing made itself takes the new numbers; one of the scenario's own
        // that was used as it is stays what its name says, and one is made beside it, named after the thing.
        if (own.name === row.play.name) actions.tryChanges(changes)
        else actions.tryChanges(changes, { name: row.play.name, play: row.play.id, alone: true })
      } else if (own) {
        // Used as it is: from now on it is this thing's, whether or not it says so itself.
        if (own.play === undefined) stagedFor.set(stagedKey(own.id), row.play.id)
        actions.putOnStage(own.id)
      } else actions.tryChanges(changes, { name: row.play.name, play: row.play.id, alone: true })
    }
    // Nothing was tried when neither the scenario nor the stage changed: the list was full, or nothing was ready.
    const done = useDoc.getState().doc !== before.doc || useRun.getState().whatIf !== before.staged
    if (done) {
      // It was tried: what is in hand next is the rule's to say (T3.3, part 6), not where the cursor stood.
      useBottleneck.getState().setCursor(openScenario().id, null)
      openDockOnce()
    }
    return done
  }
  if (offer.makes === 'fix') {
    const fix = fixOf(offer, ctx.doc, asDrawn(ctx).graph)
    const at = stationAt(ctx.graph, offer.fix?.at ?? offer.at)
    if (!fix || at === null) {
      toast('That fix is not offered for this drawing any more.')
      return false
    }
    const before = useDoc.getState().doc
    actions.applyFix(fix, at)
    return useDoc.getState().doc !== before
  }
  if (offer.makes === 'expectation') {
    const { check } = offer
    if (!check) return false
    const before = useDoc.getState().doc
    // A built-in scenario is copied into the document first; the copy and the check are the store's one step.
    useDoc.getState().updateScenario(editableScenario(openScenario().id), (draft) => {
      draft.expects = [...(draft.expects ?? []), check]
    })
    if (useDoc.getState().doc === before) return false
    // The check in the findings' own words (`sayExpectation`), as Simulate's Expect section then lists it.
    const said = sayExpectation(check, asDrawn(ctx).graph)
    toast(`Expected from now on: ${said.charAt(0).toUpperCase()}${said.slice(1)}.`, 'success')
    return true
  }
  // An idea: the engine cannot try it. Its question is the person's to send.
  return askAgent(offer.ask ?? row.play.name)
}

/** Shift+Z, and the card's one button: tries the thing in hand. One that cannot be tried says why. */
export function tryInHand(): boolean {
  const why = nothingInHand()
  const { play } = handNow()
  if (why !== undefined || play === null) {
    toast(why ?? NOTHING_TO_TRY)
    return false
  }
  return tryPlay(play.id)
}

/** "Add this to the what-if that is shown" (the row's menu): the thing's changes join the what-if that is there. */
export function joinPlay(play: string): boolean {
  return tryPlay(play, { join: true })
}

/* ------------------------------------------------------------------ the cursor */

/**
 * Puts the list's cursor on a thing to try (T5.4). Onto one that was tried: its what-if goes on the stage. Onto
 * one that was not: "No what-if" goes back on the stage, and the plate "To try here" shows what it would change.
 */
export function cursorTo(play: string): void {
  const ctx = context()
  if (!ctx) return
  const row = rowOf(play)
  if (!row) return
  const scenario = openScenario()
  useBottleneck.getState().setCursor(scenario.id, play)
  const own = row.tried?.whatIf ?? null
  const staged = useRun.getState().whatIf
  if (own !== null && whatIfOf(scenario, own)) {
    if (whatIfOf(scenario, own)?.play === undefined) stagedFor.set(stagedKey(own), play)
    if (staged !== own) whatIfActions().putOnStage(own)
  } else if (staged !== null) {
    whatIfActions().putOnStage(null)
  }
}

/** Shift+8 and Shift+9: the thing to try before or after the one in hand, through those that fit, going round. */
export function stepPlay(by: 1 | -1): void {
  const why = context() === null ? NO_LOAD_RUN : undefined
  // Those that fit, and those that were tried: one whose what-if is on the stage is not offered again, and is still in the list.
  const fits = plays().filter((row) => row.offer !== null || row.tried !== null)
  if (why !== undefined || fits.length === 0) {
    toast(why ?? nothingInHand() ?? NOTHING_TO_TRY)
    return
  }
  const here = handNow().play?.id ?? null
  const at = here === null ? -1 : fits.findIndex((row) => row.play.id === here)
  const next = at < 0 ? (by > 0 ? 0 : fits.length - 1) : (at + by + fits.length) % fits.length
  cursorTo(fits[next].play.id)
}

/** "No what-if", from anywhere in the view: nothing but the scenario's own ground is on the stage. */
export function noWhatIf(): void {
  if (useRun.getState().whatIf !== null) whatIfActions().putOnStage(null)
}

/** "Not now": puts a thing to try aside, for this browser and this scenario; the one in hand is asked anew. */
export function putAside(play: string | null = handNow().play?.id ?? null): void {
  if (play === null) {
    toast(nothingInHand() ?? NOTHING_TO_TRY)
    return
  }
  const scenario = openScenario().id
  const store = useBottleneck.getState()
  store.putAside(scenario, play)
  if ((store.cursor[scenario] ?? null) === play) store.setCursor(scenario, null)
}

/* --------------------------------------------------------------------- Prove it */

/** How many of the trials "Prove it" tries on the stage (T5.5): the first three; the server tries the rest. */
const TRIALS_ON_STAGE = 3
/** The id of "Prove it" in the playbook: the one thing to try whose button makes trials and no what-if of its own. */
const PROVE = 'prove'

/** How long "Prove it" waits for the record of the scenario's own ground once "No what-if" was put on the stage for it. */
const GROUND_WAIT = 20_000

/** What a thing to try is asked with on the scenario's own ground: "No what-if" on the stage, its record whole, its bottleneck read. Null while that is not so. */
function groundNow(): PlayContext | null {
  const { run, status, part, constraint, whatIf } = useRun.getState()
  if (whatIf !== null || !run || run.whatIf !== undefined || status !== 'ready' || part !== 'load' || constraint === null) return null
  return context()
}

/** Waits for the ground: answers the moment its record stands whole with its bottleneck read; null when a person put a what-if on the stage meanwhile, or it does not come. */
function whenGround(): Promise<PlayContext | null> {
  const now = groundNow()
  if (now) return Promise.resolve(now)
  return new Promise((resolve) => {
    let over = false
    let stop: () => void = () => {}
    let timer: ReturnType<typeof setTimeout> | null = null
    const end = (ctx: PlayContext | null): void => {
      if (over) return
      over = true
      stop()
      if (timer !== null) clearTimeout(timer)
      resolve(ctx)
    }
    stop = useRun.subscribe(() => {
      if (useRun.getState().whatIf !== null) end(null)
      else {
        const ctx = groundNow()
        if (ctx) end(ctx)
      }
    })
    timer = setTimeout(() => end(null), GROUND_WAIT)
  })
}

/**
 * "Prove it" (T5.5): the first three trials of `proofAsks`, each on top of the number in force, tried on the
 * stage one after the other as ONE undo step, through the shared action (`tryTrials`). The trial of the
 * bottleneck's own lever is that thing's what-if and stays in the scenario; the others are taken out again. At
 * 24 what-ifs the shared action says the session's sentence and tries nothing. It answers when the trials are
 * over; false when none was tried.
 *
 * **It is of the scenario's own ground**. With a what-if on the stage, "No what-if"
 * goes there first and the trials are asked of ITS bottleneck, so that the trials (each compared with "No
 * what-if"), "was" and what is said of them are of one ground. "No what-if" is what stands on the stage when the
 * trials are over.
 */
export async function prove(): Promise<boolean> {
  let ctx = context()
  if (!ctx) {
    toast(NO_LOAD_RUN)
    return false
  }
  if (onStage() !== null) {
    whatIfActions().putOnStage(null)
    // The shared action said why when it could not: nothing is tried on another ground than the one asked about.
    if (useRun.getState().whatIf !== null) return false
    ctx = await whenGround()
    if (!ctx) return false
  }
  let asks: ReturnType<typeof proofAsks> = []
  try {
    // With the run's shapes, so that the other shapes are tried the busiest first.
    asks = proofAsks(ctx.constraint, ctx.graph, openScenario(), onStage(), ctx.run.stations).slice(0, TRIALS_ON_STAGE)
  } catch (error) {
    console.error('Bottleneck could not list its trials', error)
  }
  if (asks.length === 0) {
    toast(rowOf(PROVE)?.not ?? NOTHING_TO_PROVE)
    return false
  }
  const before = useDoc.getState().doc
  const trail = useRun.getState().tried
  await whatIfActions().tryTrials(asks.map(({ name, changes, play }) => ({ name, changes, play })))
  const done = useDoc.getState().doc !== before || useRun.getState().tried !== trail
  if (done) openDockOnce()
  return done
}

/* ------------------------------------------------------------- keep, back, adopt */

/**
 * Why "Keep this change and look for the next bottleneck" is not offered; undefined when it is: something that was tried is on the stage
 * and gained (T5.6). The reason is said in what the gain is judged by (T5.4): in what gets done where a
 * bottleneck limits it, in lead time where the run keeps up, where Done is never the test.
 */
export function cannotKeep(): string | undefined {
  if (onStage() === null) return NO_WHAT_IF_SHOWN
  const gain = gainNow()
  if (gain === 'more') return undefined
  const byLeadTime = limitsNow() === 'leadTime'
  if (gain === 'less') return byLeadTime ? worseWhereItKeptUp() : LESS_DONE
  return byLeadTime ? LEAD_TIME_NO_SHORTER : NOT_A_GAIN
}

/**
 * Why a what-if that is worse where the scenario kept up is not kept, said of the number that says so: the one
 * the mark stands beside on the card, in the tab and in the dock (`markOf`). A lead time that rose; else what the
 * run finished of its work; else that it does not keep up any more. The
 * reason never says "longer" of a lead time that fell.
 */
function worseWhereItKeptUp(): string {
  const { run, constraint } = useRun.getState()
  const was = wasTotals()
  if (!run || !was) return LEAD_TIME_LONGER
  const { on } = markOf(run.totals, was, 'leadTime', constraint)
  return on === 'leadTime' ? LEAD_TIME_LONGER : on === 'done' ? LESS_OF_THE_WORK : KEEPS_UP_NO_MORE
}

/**
 * "Keep this change and look for the next bottleneck" (T5.6): Simulate's "Keep its changes in this scenario", the same action, and one thing
 * more. The what-if's changes become the scenario's own, the ground everything later is tried on; "No what-if"
 * is on the stage; one undo step; the drawing is not touched. The view's store notes what was kept and for which
 * bottleneck, and the one in hand is asked anew on the new ground. True when it was kept.
 */
export function keep(): boolean {
  const staged = onStage()
  const why = cannotKeep()
  if (!staged || why !== undefined) {
    toast(why ?? NO_WHAT_IF_SHOWN)
    return false
  }
  const before = openScenario()
  // The bottleneck it is kept for is the ground's: the one named before the what-if.
  const kind = wasRow()?.constraint ?? null
  const forWhich = kind && kind.none === null ? kind.at : null
  const doc = useDoc.getState().doc
  whatIfActions().keepWhatIf(staged.id)
  if (useDoc.getState().doc === doc) return false
  // A built-in scenario was copied into the document by the edit: what was kept is noted for the copy.
  const now = openScenario()
  const added = Math.max(0, (now.changes?.length ?? 0) - (before.changes?.length ?? 0))
  const note: KeptNote = { play: staged.play ?? null, for: forWhich, ground: groundOf(now), added }
  const store = useBottleneck.getState()
  store.noteKept(now.id, note)
  store.setCursor(now.id, null)
  return true
}

/**
 * "Remove the change that was kept last" (`bottleneck.back`; the × of the last line under "On top of:"): the scenario's
 * own changes that the last keep added are dropped again in ONE undo step, through the shared action
 * (`dropOwnChanges`), and the store forgets the note. With nothing noted, the scenario's
 * last own change is dropped. True when something was.
 */
export function takeBack(): boolean {
  const scenario = openScenario()
  const own = scenario.changes?.length ?? 0
  if (own === 0) {
    toast(NOTHING_KEPT)
    return false
  }
  const store = useBottleneck.getState()
  const last = keptFor(store, scenario.id).at(-1)
  // A note is of this ground only while the scenario's own changes still read as they did after the keep.
  const count = last && last.ground === groundOf(scenario) && typeof last.added === 'number' && last.added > 0 ? Math.min(last.added, own) : 1
  const before = useDoc.getState().doc
  if (!whatIfActions().dropOwnChanges(count) || useDoc.getState().doc === before) return false
  if (last) store.dropKept(scenario.id)
  store.setCursor(openScenario().id, null)
  return true
}

/**
 * Writing the what-if into the drawing (10.6, rule 8; T5.4): the one on the stage is written there by the shared
 * action, one undo step, and the view's store notes which thing to try it was. True when the drawing changed.
 */
export function adopt(): boolean {
  const staged = onStage()
  if (!staged) {
    toast(NO_WHAT_IF_SHOWN)
    return false
  }
  const before = useDoc.getState().doc
  whatIfActions().adoptWhatIf(staged.id)
  if (useDoc.getState().doc === before) return false
  adoptedOf = { on: loadKey(), whatIf: staged.id, play: staged.play ?? null }
  useBottleneck.getState().noteAdopted(adoptedOf.play)
  return true
}

/** The what-if that was last written into the drawing in this session, for which load, and the thing to try it was of. */
let adoptedOf: { on: string; whatIf: ID; play: string | null } | null = null

/*
 * What was made the drawing's own is taken back with Mod+Z: the what-if is in the scenario again. The store's
 * note follows it there and back (undo, redo), so that nothing is offered for an adoption that was undone.
 */
useDoc.subscribe((state, before) => {
  if (state.doc === before.doc || adoptedOf === null || adoptedOf.on !== loadKey()) return
  const undone = whatIfOf(openScenario(), adoptedOf.whatIf) !== null
  const store = useBottleneck.getState()
  const now = undone ? null : adoptedOf.play
  if (store.adopted !== now) store.noteAdopted(now)
})

/* --------------------------------------------------- the agent, and the playhead */

/**
 * False when no agent can be asked as things stand (T5.2: "with nobody signed in"). The reading is the agent
 * chat's own, said once there (`agentCanBeAsked` of src/ui/agent/asking.ts): once its tab
 * has looked for the server, the agent in use must be on this computer and must not say that nobody is signed in
 * to it; a page with no server or no agent service has nobody to ask either. True while the chat has not looked
 * yet: the question then goes into its box, and the tab says what is missing.
 */
export function agentCanBeAsked(): boolean {
  return chatCanBeAsked()
}

/** What a button that hands a question to the agent says now: "Put this question in the chat", or "Copy the question" with nobody signed in (T5.2). */
export function askWords(): string {
  return agentCanBeAsked() ? PUT_IN_THE_CHAT : COPY_THE_QUESTION
}

/**
 * "Put this question in the chat" (T3.3, part 7; T5.2): puts a question in the agent's box and brings the Agent tab forward.
 * Nothing is sent: the person reads it and sends it themselves. With nobody signed in the question is copied
 * instead ("Copy the question"), so that the button works all the same: the tab stays where it is, and a toast
 * says that it was copied. Where the browser lets the page copy nothing the app says so in the sentence the
 * tutorials' card has for it: the question is on no screen, so nobody is sent to select it by hand.
 * A question may quote a shape's name: an address in it is copied broken, as the box holds it broken
 * (`addressesBroken`), so that no name in a drawing gives the agent a site once the question is pasted.
 */
export function askAgent(question: string): boolean {
  const text = question.trim()
  if (text === '') return false
  if (!agentCanBeAsked()) {
    void copyText(addressesBroken(text), QUESTION_NOT_COPIED).then((copied) => {
      if (copied) toast(QUESTION_COPIED, 'success')
    })
    return true
  }
  useUI.getState().setSidePanel('agent')
  putInMessageBox(text)
  return true
}

/** "Go to the worst moment" (T3.6): the playhead goes to the moment the line for the bottleneck was longest, paused. */
export function goToWorst(): boolean {
  const { run, status, part, constraint } = useRun.getState()
  if (!run || status !== 'ready' || part !== 'load' || !constraint || !hasLoad(openScenario())) {
    toast(NO_WORST_MOMENT)
    return false
  }
  const state = useRun.getState()
  state.pause()
  state.seek(Math.min(Math.max(0, constraint.moment), run.ended))
  return true
}

/** The id of the scenario the playhead's rule is kept for: a load's playhead is its scenario's, in its document. */
export function loadKey(): ID {
  return `${useDoc.getState().doc.id}\n${openScenario().id}`
}

/** Forgets what the session read and that the dock was opened once. For tests. */
export function resetSession(): void {
  read = null
  rows = null
  made = null
  shown = null
  dockOpened = false
  stagedFor.clear()
  adoptedOf = null
}

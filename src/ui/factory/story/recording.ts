import { useMemo } from 'react'
import type { KeyboardEvent } from 'react'
import { create } from 'zustand'
import { chordsFromEvent, commandsForChord, getCommand, inputHeld, isEnabled, runCommand } from '../../../commands/registry'
import { BEAT_SECONDS, editableScenario, engine, factoryGraph, openScenario, playhead, runReader, useRun } from '../../../factory'
import type { Beat, FactoryGraph, Station } from '../../../factory/engine/types'
import { sentenceFor } from '../../../factory/story/captions'
import { clickOn, NOTHING_ADDED, setsOutFrom, taking } from '../../../factory/story/clicks'
import type { Click } from '../../../factory/story/clicks'
import { cutAfter, insertSteps, leadCase, noteStep, recordingWays, stepsFor, stepsOf, whereIsTheWork } from '../../../factory/story/path'
import type { RecordingWay } from '../../../factory/story/path'
import { BUILT_IN_SCENARIOS, factoryOf, scenariosOf } from '../../../model/factory'
import type { ArchDocument, EdgeRef, ID, NodeRef, Scenario, ScenarioStep, StationId } from '../../../model/types'
import { FACTORY_LIMITS } from '../../../model/validate'
import { isImeKey } from '../../kit/chord'
import { graphAsDrawn } from '../../lineCard/graphAsDrawn'
import { goInsideByPress } from '../../linked/goInside'
import { onStageClick } from '../../../scene/interaction'
import { connectShapes } from '../../../scene/interaction/create'
import { historyStep, useDoc } from '../../../store/docStore'
import { useDocWithShapesOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import { record, setRecorder, setStart } from './actions'
import { onStage, runBeats, useStory } from './store'

/**
 * Recording a story (docs/design/ai-factory-story.md, 4.4): saying where the work goes next. The specification
 * leaves recording for later (docs/design/ai-factory-spec.md, 15.4) and it is kept because it works, in line
 * with it: Record is a switch a person turns on ("Record steps") and never comes on by itself, and what a
 * recorded step says is the one written sentence of 9.6.
 *
 * Three ways in, one decision (`clickOn`, src/factory/story/clicks.ts): a click on the stage, "Add the next
 * step" on the selected shape or connector while Record is on (`addSelection`), and a choice of the list "Ways
 * on" in the stage card (`take`). What the decision says is applied here, each as one undo step: the start, a
 * step for each hop with the sentence Story writes for it, a caption with nothing moving, a connector drawn
 * where none leads, or a question for the stage card.
 *
 * A click on the stage is heard from the interaction module (`onStageClick`) and from nowhere else: this file
 * never watches the selection and listens to no element but the one it gave the cursor to (below). It listens
 * only while Record is on, and adds nothing while the stage is presented (`useUI.presenting`, 2.8) or exported
 * (the card is not there to say what was added) or while the click is opening the diagram inside a shape (its
 * badge). A click that records clears the selection the stage made for it (rule 2): the
 * toolbar of the shape just clicked would lie over the shapes to click next. A click that adds nothing leaves
 * it: the card is about what was clicked.
 *
 * With "Caption each step as I go" the caption of the new step takes the cursor (rule 13), and what is typed
 * there is the caption's. Mod+Z is not typing: while nothing has been typed it still takes the step back, as
 * the card's "Undo step" shows it (`keyInCaption`), and the card says where the keyboard is meanwhile.
 *
 * What is said here names a shape as the stage draws it at that moment (`Place.graph`); what is written into the
 * story names it as the story does, whatever is on the stage (`sentences`).
 *
 * While Record is on the stage stays on the story: after an undo or a redo that changes the steps it is on the
 * step the person was at, or at the start when no step is left.
 */

/* ------------------------------------------------------------------ where the story is */

/** Where a new step goes: the story, the step it comes after and where the work is then. */
export interface Place {
  /** The graph with its shapes named as the stage draws them: for what is decided and said, never for what is written. */
  graph: FactoryGraph
  scenario: Scenario
  /** The place in the story of the step on the stage; -1 before the first. */
  after: number
  /** The shapes the work is at once that step has happened. */
  at: StationId[]
}

function say(message: string, tone: 'info' | 'error' = 'info'): void {
  useUI.getState().toast(message, tone)
}

/**
 * What the last click that added nothing said, for the recording part of the stage card (rule 8: "the card says
 * where the work is"). It is about the step the stage is on: the next click, another step, a question of the
 * card and the end of recording take it away.
 */
const cardNote = create<{ said: string | null }>()(() => ({ said: null }))

/** Why the last click added nothing, while the recording part of the stage card shows it; null otherwise. */
export function recordingNote(): string | null {
  return cardNote.getState().said
}

/** `recordingNote()` for a component. */
export function useRecordingNote(): string | null {
  return cardNote((state) => state.said)
}

function forget(): void {
  if (cardNote.getState().said !== null) cardNote.setState({ said: null })
}

/** Says why a click added nothing: in the recording part of the stage card while that is on the screen, else in a toast. */
function tell(text: string): void {
  const ui = useUI.getState()
  if (useStory.getState().recording && !ui.presenting && !ui.exporting && ui.showUI) cardNote.setState({ said: text })
  else say(text)
}

/** A shape of the diagram on the stage, as a scenario names it. */
function shapeOnStage(node: ID): NodeRef {
  const diagram = useDoc.getState().doc.openDiagramId
  return diagram ? { node, diagram } : { node }
}

function connectorOnStage(edge: ID): EdgeRef {
  const diagram = useDoc.getState().doc.openDiagramId
  return diagram ? { edge, diagram } : { edge }
}

function shapeNamed(graph: FactoryGraph, ref: NodeRef): Station | undefined {
  const diagram = ref.diagram ?? null
  for (const station of graph.stations.values()) {
    if (station.nodeId === ref.node && station.diagram === diagram) return station
  }
  return undefined
}

/** Where the work is before the first step: where the scenario starts it, else where its first hop sets out, else where work starts in the diagram. */
function startOf(graph: FactoryGraph, scenario: Scenario): StationId[] {
  const first = scenario.starts[0]
  if (first) {
    const station = shapeNamed(graph, first.at)
    return station ? [station.id] : []
  }
  for (const step of scenario.steps) {
    const hop = step.hops[0]
    if (!hop) continue
    for (const link of graph.links.values()) {
      if (link.edgeId === hop.edge && link.diagram === (hop.diagram ?? null)) return [hop.back && link.role === 'flow' ? link.to : link.from]
    }
  }
  return graph.entries.length > 0 ? [graph.entries[0]] : []
}

/**
 * Several steps added at once are seen arriving one after the other (walk 2, step 4: "the tile glides through
 * both"): the stage steps on to the last of them, each step when the one before has arrived. Until it is there
 * the story is read at the step the stage is going to (`stageNow`), so the card and the next click are about
 * the end of what was added, not about a step the work is passing.
 */
let gliding: { to: number; since: number; caption: boolean; timer: ReturnType<typeof setTimeout> } | null = null
/** Set while this file steps the stage along such a glide: that step is not somebody going elsewhere. */
let stepping = false
/** How often it looks whether a step has arrived, in ms. */
const GLIDE_LOOK = 50

/** The step on the stage, or the step the stage is on its way to. */
function stageNow(): { scenario: Scenario; steps: ScenarioStep[]; beat: Beat | null } {
  const stage = onStage()
  const beat = gliding ? stage.beats[gliding.to] : undefined
  return beat ? { scenario: stage.scenario, steps: stepsOf(stage.scenario, beat), beat } : stage
}

/** The story in hand, the step on the stage and where the work is once it has happened, read from the run that is on the stage now. */
function read(): Place {
  const graph = graphAsDrawn(factoryGraph())
  const { scenario, steps, beat } = stageNow()
  const last = steps[steps.length - 1]
  const after = last ? scenario.steps.findIndex((step) => step.id === last.id) : -1
  if (after < 0 || !beat) return { graph, scenario, after: -1, at: startOf(graph, scenario) }
  const { run } = useRun.getState()
  const reader = runReader()
  if (!run || !reader) return { graph, scenario, after, at: [] }
  // The beat, not its moment: a hop takes no time, so only the beat says which of two steps on one moment has
  // happened. Work that ran the inside of a shape by itself, while the story stayed outside (4.6, T7), is where
  // it came in (`whereIsTheWork` says so): the story goes on from that shape, or inside it from the way in.
  const at = whereIsTheWork(run, reader, leadCase(run), beat, graph)
  return { graph, scenario, after, at }
}

/**
 * Where a new step goes, for an edit: as `read()`, once the run is up to date (one that is out of date is worked
 * out again first) and the stops of the stage are the story's own steps (a told story is its own follow).
 */
export function place(): Place {
  // An edit is made where the stage is: what is still arriving has arrived.
  endGlide(true)
  const playback = useRun.getState()
  if (playback.status !== 'ready' && playback.status !== 'working') playback.rerun()
  if (openScenario().steps.length > 0 && useRun.getState().followCase !== null) useRun.getState().follow(null)
  return read()
}

/* --------------------------------------------------------------------------- an edit */

/** A gesture of the document store that this file opened: closed by `commit` or taken back by `cancel`. */
function gesture(): { commit(): void; cancel(): void } {
  const store = useDoc.getState()
  if (store.inGesture()) return { commit: () => undefined, cancel: () => undefined }
  store.begin()
  return { commit: () => useDoc.getState().commit(), cancel: () => useDoc.getState().cancel() }
}

/** Set while this file changes the scenario in hand, so that a built-in scenario becoming the document's own is not read as another scenario. */
let editing = false

/** Writes the steps of the scenario in hand: the document's own copy first, one undo step. False when nothing was written. */
function write(scenario: Scenario, steps: readonly ScenarioStep[]): boolean {
  if (steps.length > FACTORY_LIMITS.steps) {
    say(`A story holds ${FACTORY_LIMITS.steps} steps at most.`)
    return false
  }
  const own = factoryOf(useDoc.getState().doc).scenarios
  if (!own.some((one) => one.id === scenario.id) && own.length >= FACTORY_LIMITS.scenarios) {
    say(`A diagram holds ${FACTORY_LIMITS.scenarios} scenarios at most. Delete one first.`)
    return false
  }
  const open = gesture()
  editing = true
  try {
    useDoc.getState().updateScenario(editableScenario(scenario.id), { steps: [...steps] })
  } finally {
    editing = false
    open.commit()
  }
  return true
}

/** The beat that shows a step of the scenario in hand; -1 when none does. */
function beatOf(stepId: ID): number {
  const scenario = openScenario()
  const beats = runBeats()
  for (let i = 0; i < beats.length; i++) {
    if (stepsOf(scenario, beats[i]).some((step) => step.id === stepId)) return i
  }
  return -1
}

/** After an edit: the run again, and the stage on a step, at rest. */
function land(stepId: ID): void {
  endGlide(false)
  const playback = useRun.getState()
  playback.pause()
  playback.rerun()
  const index = beatOf(stepId)
  if (index >= 0) useRun.getState().seekBeat(index)
}

/** With "Caption each step as I go" and the Story tab showing, the caption of the step on the stage takes the cursor. */
function captionNext(): void {
  const ui = useUI.getState()
  if (!useStory.getState().settings.captionAsIGo || !ui.showUI || ui.sidePanel !== 'view') return
  wished = true
  useStory.setState({ focus: 'caption' })
}

/* ----------------------------------------- the keyboard after a click that records */

/** Recording has asked for the cursor in the caption (`captionNext`) and the Story tab has not answered yet. */
let wished = false
/** The field that took the cursor at recording's wish, for as long as it has it. */
let captionField: HTMLTextAreaElement | null = null
/** Whether there is such a field, for the stage card. */
const keyboard = create<{ inCaption: boolean }>()(() => ({ inCaption: false }))

/**
 * True while the keyboard is in the caption of the step just recorded because recording put it there (rule 13):
 * what is typed replaces the caption, so Space, Shift+5 and the step keys are characters there, not commands, until
 * Enter, Escape or a click gives the keyboard back to the stage.
 */
export function keysInCaption(): boolean {
  return keyboard.getState().inCaption
}

/** `keysInCaption()` for a component. */
export function useKeysInCaption(): boolean {
  return keyboard((state) => state.inCaption)
}

/** The caption no longer has the cursor recording gave it: it was left, the stage went to another step, or Record went off. */
function leftCaption(): void {
  if (captionField) {
    captionField.removeEventListener('keydown', keyInCaption)
    captionField.removeEventListener('blur', leftCaption)
    captionField = null
  }
  if (keyboard.getState().inCaption) keyboard.setState({ inCaption: false })
}

/** The Story tab has answered recording's wish: the field that has the cursor now is the caption of the new step. */
function tookCaption(): void {
  leftCaption()
  if (typeof document === 'undefined' || typeof HTMLTextAreaElement === 'undefined' || !useStory.getState().recording) return
  const field = document.activeElement
  if (!(field instanceof HTMLTextAreaElement)) return
  captionField = field
  field.addEventListener('keydown', keyInCaption)
  field.addEventListener('blur', leftCaption)
  keyboard.setState({ inCaption: true })
}

/**
 * A key pressed in the caption that has the cursor recording gave it. Every key is the field's but one: the
 * chord of "Undo" while nothing has been typed (the field shows what the document holds, so it has nothing of
 * its own to take back, and the last thing the person did was the click that recorded the step). That one is
 * the stage's, as the card's "Undo step" shows it and as every recorded step is one undo step (9.3): the field
 * lets go of the cursor, so that the keyboard is the stage's from then on (Mod+Z again takes the step before,
 * Space plays), and the step is taken back. Once something is typed the chord takes the typing back, as in any field.
 */
function keyInCaption(e: globalThis.KeyboardEvent): void {
  const field = captionField
  if (!field || e.defaultPrevented || isImeKey(e) || document.activeElement !== field) return
  if (useStory.getState().draft !== null) return
  if (!chordsFromEvent(e).some((chord) => commandsForChord(chord).some((command) => command.id === 'edit.undo'))) return
  const undo = getCommand('edit.undo')
  // As for a key pressed on the stage: not while a dialog is open or one diagram is swapped for another.
  if (!undo || !isEnabled(undo) || inputHeld() || useUI.getState().dialog !== null) return
  e.preventDefault()
  e.stopPropagation()
  field.blur()
  leftCaption()
  if (!e.repeat) runCommand(undo.id)
}

/**
 * After steps were added: the run again, and the stage goes to them so that the work is seen arriving (rule
 * 13). It rests on the step before the first of them and takes that one as a step forward; the rest follow, each
 * when the one before has arrived (`glideOn`). `caption`: the caption of the last of them then takes the cursor.
 */
function arrive(ids: readonly ID[], caption: boolean): void {
  endGlide(false)
  const playback = useRun.getState()
  playback.pause()
  playback.rerun()
  const to = beatOf(ids[ids.length - 1])
  if (to < 0) return
  const first = beatOf(ids[0])
  const from = first >= 0 && first <= to ? first : to
  useRun.getState().seekBeat(from - 1)
  useRun.getState().stepForward()
  if (useRun.getState().beat < to) gliding = { to, since: Date.now(), caption, timer: setTimeout(glideOn, GLIDE_LOOK) }
  else if (caption) captionNext()
}

/** The next step of a glide, once the step on the stage has arrived (or has had the time a step takes, and a little more). */
function glideOn(): void {
  const glide = gliding
  if (!glide) return
  const playback = useRun.getState()
  const { cursor } = playhead()
  const atMost = (BEAT_SECONDS / Math.max(playback.speed, 0.25)) * 1000 + 400
  if (cursor.at === 'beat' && cursor.progress < 1 && Date.now() - glide.since < atMost) {
    glide.timer = setTimeout(glideOn, GLIDE_LOOK)
    return
  }
  const was = playback.beat
  stepping = true
  try {
    playback.stepForward()
  } finally {
    stepping = false
  }
  const now = useRun.getState().beat
  if (now >= glide.to || now === was) {
    gliding = null
    if (glide.caption) captionNext()
    return
  }
  glide.since = Date.now()
  glide.timer = setTimeout(glideOn, GLIDE_LOOK)
}

/** Ends a glide. `arrived`: the stage goes to the last of the new steps at once; else it stays where it is. */
function endGlide(arrived: boolean): void {
  const glide = gliding
  if (!glide) return
  clearTimeout(glide.timer)
  gliding = null
  if (!arrived) return
  useRun.getState().seekBeat(glide.to)
  if (glide.caption) captionNext()
}

/**
 * The sentence Story writes for each of these new steps (docs/design/ai-factory-spec.md, 9.6), read from a
 * trial run of the story as it will be, the lead alone: what `describeStep` says with the kinds, the laps and
 * the outcomes that run has. A step it has no sentence for is left out.
 *
 * Each step is asked for by itself (`sentenceFor`), not by the beat that tells it: a new step has no caption
 * yet, a step with no caption is told in the beat of the step before it (4.6), and by its beat it would be
 * given that step's words. With its own sentence written into it, a recorded step is a stop of its own.
 */
function sentences(scenario: Scenario, ids: readonly ID[]): Map<ID, string> {
  const written = new Map<ID, string>()
  try {
    const { doc } = useDoc.getState()
    const graph = factoryGraph()
    const run = engine.simulate(graph, scenario, { part: 'lead' })
    const reader = engine.readRun(run, graph)
    for (const id of ids) {
      const text = sentenceFor(doc, graph, run, reader, scenario, id).trim()
      if (text !== '') written.set(id, text)
    }
  } catch {
    /* A story the engine cannot run has no sentences to give: the steps are added with empty captions. */
  }
  return written
}

/* ------------------------------------------------------------------ applying a click */

/**
 * Adds the steps of a way after the step on the stage. True when they were added. `caption`: the caption of the
 * new step may take the cursor ("Caption each step as I go").
 */
function addWay(here: Place, way: RecordingWay, other?: RecordingWay, caption = true): boolean {
  const fresh = stepsFor(way)
  if (fresh.length === 0) return false
  const ids = fresh.map((step) => step.id)
  // Each step says the sentence Story writes for it, so that it is a stop of its own whatever is folded later.
  const written = sentences(insertSteps(here.scenario, here.after, fresh), ids)
  const steps = fresh.map((step) => ({ ...step, say: written.get(step.id) ?? '' }))
  if (!write(here.scenario, insertSteps(here.scenario, here.after, steps).steps)) return false
  arrive(ids, caption)
  if (steps.length > 1) {
    const also = other ? ` Another way, just as short, goes ${other.label}.` : ''
    say(`Added ${steps.length} steps, ${way.label}.${also}`)
  }
  return true
}

/** Adds a caption with nothing moving after the step on the stage, pointing at a shape. */
function addNote(here: Place, at: NodeRef): boolean {
  const note = noteStep(at)
  if (!write(here.scenario, insertSteps(here.scenario, here.after, [note]).steps)) return false
  land(note.id)
  captionNext()
  return true
}

/** Says where the work starts: the first click of a story (rule 3). */
function start(at: NodeRef): void {
  editing = true
  try {
    setStart(at)
  } finally {
    editing = false
  }
  useRun.getState().seekBeat(-1)
}

function nameOf(graph: FactoryGraph, ref: NodeRef): string {
  return shapeNamed(graph, ref)?.label || 'that shape'
}

/**
 * Draws a connector from one shape of the diagram on the stage to another and adds the step along it, as one
 * undo step (rule 7). A connector nothing would travel along is not drawn. In the middle of a story, where the
 * step would leave later ones behind, the connector is drawn and the stage card asks before anything is replaced.
 */
function connect(from: NodeRef, to: NodeRef): void {
  const { doc } = useDoc.getState()
  const open = doc.openDiagramId ?? null
  if ((from.diagram ?? null) !== open || (to.diagram ?? null) !== open || !doc.nodes[from.node] || !doc.nodes[to.node]) {
    say('Those two shapes are not both in the diagram on the stage, so no connector can be drawn between them here.')
    return
  }
  const drawn = graphAsDrawn(factoryGraph())
  const names = `${nameOf(drawn, from)} to ${nameOf(drawn, to)}`
  const drawing = gesture()
  let keep = false
  try {
    const edge = connectShapes(from.node, to.node, 'auto', false)
    if (!edge) {
      say(`A connector from ${names} cannot be drawn.`)
      return
    }
    const here = place()
    const click = clickOn(here.graph, here.scenario, here.after, here.at, connectorOnStage(edge))
    // "Connect them" is a button of the card: the keyboard stays where the answer left it (see `answer`).
    if (click.do === 'add') keep = addWay(here, click.way, undefined, false)
    else if (click.do === 'ask' && click.asking.kind === 'replace') {
      keep = true
      useStory.setState({ asking: click.asking })
    } else say(`Nothing would travel along a connector from ${names}, so it was not drawn.`)
  } finally {
    if (keep) drawing.commit()
    else drawing.cancel()
  }
}

/** Does what a click said. `caption`: the caption of a step it adds may take the cursor. */
function apply(click: Click, here: Place, caption = true): void {
  switch (click.do) {
    case 'start':
      start(click.at)
      return
    case 'add':
      addWay(here, click.way, click.other, caption)
      return
    case 'note':
      addNote(here, click.at)
      return
    case 'ask':
      useStory.setState({ asking: click.asking })
      return
    case 'say':
      tell(click.text)
  }
}

/**
 * What a click can record of the story in hand: where it starts and its steps. Two readings that differ say
 * that something was recorded between them.
 */
function recorded(): string {
  const { starts, steps } = openScenario()
  return `${starts.map((start) => `${start.at.diagram ?? ''}/${start.at.node}`).join()}|${steps.map((step) => step.id).join()}`
}

/**
 * The card's question came from a click on the stage: what was clicked is still selected, and is let go once
 * an answer has recorded the step (rule 2).
 */
let askedByClick = false

/** What was clicked last, while the card may still say or ask something about it. */
let clickedLast: NodeRef | EdgeRef | null = null

/**
 * The stage draws the shapes of another phase: what the card says or asks about the last click is said again, by
 * the names that are drawn now. Only words turn: where the same click would now do something else they stay.
 */
function sayAgain(): void {
  const { asking } = useStory.getState()
  const said = recordingNote()
  if (clickedLast === null || (asking === null && said === null)) return
  const here = read()
  // The run is being worked out again for the phase: where the work is is not known at this moment.
  if (here.at.length === 0) return
  const click = clickOn(here.graph, here.scenario, here.after, here.at, clickedLast)
  if (click.do === 'say' && said !== null) cardNote.setState({ said: click.text })
  else if (click.do === 'ask' && click.asking.kind === asking?.kind) useStory.setState({ asking: click.asking })
}

/** The decision for a shape or a connector of the diagram on the stage, applied. */
export function clicked(target: NodeRef | EdgeRef): void {
  askedByClick = false
  clickedLast = target
  forget()
  if (useStory.getState().asking) useStory.setState({ asking: null })
  const here = place()
  apply(clickOn(here.graph, here.scenario, here.after, here.at, target), here)
}

/** A choice of the list "Ways on": applied as a click on what it leads to is. */
export function take(way: RecordingWay): void {
  askedByClick = false
  clickedLast = null
  forget()
  if (useStory.getState().asking) useStory.setState({ asking: null })
  const here = place()
  apply(taking(here.graph, here.scenario, here.after, way), here)
}

/** The shape of the diagram on the stage that work at a shape is seen at: the shape itself, or the one whose diagram it is inside. */
function seenAt(graph: FactoryGraph, station: Station, open: ID | null): Station {
  for (let one: Station | undefined = station; one; one = one.parent === null ? undefined : graph.stations.get(one.parent)) {
    if (one.diagram === open) return one
  }
  return station
}

/** The diagram inside a shape: the one its way in stands in. Null when it has none that work can go into. */
function within(graph: FactoryGraph, door: Station): ID | null {
  const entry = door.inner ? graph.stations.get(door.inner.entries[0]) : undefined
  return entry?.diagram ?? null
}

/** "Say something here": a caption with nothing moving, pointing at the shape the work is seen at on the stage. */
export function sayHere(): void {
  clickedLast = null
  forget()
  const here = place()
  const station = here.at.length > 0 ? here.graph.stations.get(here.at[0]) : undefined
  if (!station) {
    tell('The work is nowhere at this point of the story, so there is nothing to point at.')
    return
  }
  const shown = seenAt(here.graph, station, useDoc.getState().doc.openDiagramId ?? null)
  addNote(here, shown.diagram ? { node: shown.nodeId, diagram: shown.diagram } : { node: shown.nodeId })
}

/** "Start at": where the work starts, chosen from the list instead of by a click. */
export function startAt(at: NodeRef): void {
  clicked(at)
}

/** "Go inside": opens the diagram inside a shape of the diagram on the stage. */
export function goInside(node: ID): void {
  void goInsideByPress(node, { create: false })
}

/**
 * What "Add the next step" (`story.addStep`) does through the recorder (rule 14): with exactly one shape or
 * connector selected, what a click on it does. With nothing selected the keyboard goes to a list "Ways on": the
 * stage card's while Record is on, the Story tab's otherwise. It never turns Record on: only a person does
 * (docs/design/ai-factory-spec.md, 9.7; check 13 selects and deletes a connector right after a new story).
 */
export function addSelection(): void {
  const { nodeIds, edgeIds } = useUI.getState().selection
  const picked = nodeIds.length + edgeIds.length
  if (picked === 0) {
    // While Record is on the stage stays at the step it is at, and the list is the card's. With Record off the
    // list is the tab's, which is brought in front.
    if (!useStory.getState().recording) {
      const ui = useUI.getState()
      if (!ui.showUI) ui.setShowUI(true)
      if (ui.sidePanel !== 'view') ui.setSidePanel('view')
    }
    useStory.setState({ focus: 'waysOn' })
    return
  }
  if (picked > 1) {
    say('Select one shape or one connector: the step goes there.')
    return
  }
  clicked(nodeIds.length === 1 ? shapeOnStage(nodeIds[0]) : connectorOnStage(edgeIds[0]))
  // What the card now asks is answered from the keyboard that asked for the step.
  if (useStory.getState().asking && useStory.getState().focus === null) useStory.setState({ focus: 'waysOn' })
}

/**
 * Settles what the stage card asks: the number of a way for "Which way?", or one of its buttons.
 *
 * A way chosen of "Which way?" is a row of a list, as a row of "Ways on" is: the caption of the new step may take
 * the cursor. An answer given with a button ("Add them", "Connect them", "Replace them") leaves the keyboard
 * where the answer left it, with the stage after a click on the button, so that the next key is the stage's:
 * Mod+Z takes the connector and the step back (walk 2, step 6), Space plays the story and ends recording.
 */
export function answer(choice: number | 'connect' | 'add' | 'replace' | 'cancel'): void {
  const { asking } = useStory.getState()
  if (!asking) return
  const byClick = askedByClick
  askedByClick = false
  clickedLast = null
  forget()
  useStory.setState({ asking: null })
  if (choice === 'cancel') return
  const before = recorded()
  const here = place()
  if (asking.kind === 'which') {
    const way = typeof choice === 'number' ? asking.ways[choice] : undefined
    if (way) apply(taking(here.graph, here.scenario, here.after, way), here)
  } else if (asking.kind === 'far') {
    if (choice === 'add') apply(taking(here.graph, here.scenario, here.after, asking.way), here, false)
    else if (choice === 'connect') {
      const from = setsOutFrom(here.graph, asking.way)
      if (from) connect(from, asking.way.to)
    }
  } else if (asking.kind === 'connect') {
    if (choice === 'connect') connect(asking.from, asking.to)
  } else if (choice === 'replace') {
    // The steps after the one on the stage go, and the way is taken at what is then the end of the story.
    const cut: Place = { ...here, scenario: cutAfter(here.scenario, here.after) }
    apply(taking(cut.graph, cut.scenario, cut.after, asking.way), cut, false)
  }
  if (!byClick) return
  // The answer to a click on the stage: once it has recorded the step, what was clicked is let go, as after a
  // click that records at once. An answer that asks on ("Connect them", then "Replace them?") is still that click's.
  if (recorded() !== before) useUI.getState().clearSelection()
  else askedByClick = useStory.getState().asking !== null
}

/* ------------------------------------------------------- Escape in the stage card */

/**
 * Escape with the keyboard in the stage card (rule 1): what the card asks is taken back first, then recording
 * ends. The key is the card's: it goes no further, so the same press does not also close the diagram on the
 * stage (rule 11 is the next press). Does nothing while nothing is recorded or asked. For the whole card: the
 * recording part has it, and "One piece of work" above it can be given it too.
 */
export function recordingKeys(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Escape' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
  const story = useStory.getState()
  // While presenting Escape is the shared command's: it ends presenting before it does anything else (2.8).
  if (useUI.getState().presenting || (!story.recording && !story.asking)) return
  e.preventDefault()
  e.stopPropagation()
  if (story.asking) {
    // What is asked is taken back first, and the keyboard stays with the card.
    answer('cancel')
    if (useStory.getState().recording) useStory.setState({ focus: 'waysOn' })
    return
  }
  record(false)
  // The keyboard is the stage's again, also where the control that had it stays on the screen.
  const active = document.activeElement
  if (active instanceof HTMLElement && e.currentTarget.contains(active)) active.blur()
}

/* --------------------------------------------------------- what the stage card lists */

/** What the recording part of the stage card shows. */
export interface WaysNow {
  /** The story has a start or a step. Until then the first choice says where the work starts. */
  begun: boolean
  /** No step yet: the shape the work starts at, by name. */
  startsAt: string | null
  /** The shapes the work is at, by name: "Infra agent", "Correctness and Security". Empty when it is nowhere. */
  from: string
  /** The ways on that lead to a shape of the diagram on the stage. */
  ways: RecordingWay[]
  /** How many more lead to a shape of another diagram. */
  elsewhere: number
  /** A shape of the diagram on the stage the work is at that has a diagram inside. */
  inside: { node: ID; label: string } | null
  /** Before anything is begun: where work can start, the diagram's sources first. */
  starts: Array<{ at: NodeRef; label: string }>
  /** There is a shape to point a caption at. */
  canSay: boolean
  /** Why a connector that leads on from here is not in the list: the story could not be told with a step along it. */
  cannot: string | null
}

/**
 * What taking each way would do, kept for as long as the story and the factory are what they were: finding out
 * means telling the story with the step in it.
 */
const verdicts = new WeakMap<Scenario, Map<string, Click>>()

function verdict(here: Place, way: RecordingWay): Click {
  let known = verdicts.get(here.scenario)
  if (!known) {
    known = new Map()
    verdicts.set(here.scenario, known)
  }
  const hops = way.hops.map((step) => step.map((hop) => `${hop.back ? '<' : ''}${hop.diagram ?? ''}:${hop.edge}`).join('+')).join('>')
  const key = `${here.graph.basis}|${here.after}|${way.kind}|${hops}`
  let click = known.get(key)
  if (!click) {
    click = taking(here.graph, here.scenario, here.after, way)
    known.set(key, click)
  }
  return click
}

function listed(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** Why nothing was added, without the words that say so. */
function reasonOf(text: string): string {
  return text.endsWith(NOTHING_ADDED) ? text.slice(0, -NOTHING_ADDED.length) : text
}

/**
 * Connectors lead on from where the work is to shapes of the diagram on the stage, and the story can take none
 * of them: why, as a click on the first of those shapes says it. Null when no connector leads on at all.
 */
function whyNothingLeadsOn(here: Place, open: ID | null): string | null {
  const { graph } = here
  for (const id of here.at) {
    const station = graph.stations.get(id)
    if (!station) continue
    for (const linkId of [...station.flows, ...station.calls]) {
      const to = graph.stations.get(graph.links.get(linkId)?.to ?? '')
      if (!to || to.diagram !== open) continue
      const click = clickOn(graph, here.scenario, here.after, here.at, to.diagram ? { node: to.nodeId, diagram: to.diagram } : { node: to.nodeId })
      if (click.do === 'say') return reasonOf(click.text)
    }
  }
  return null
}

/** What leads on from where the work is, for the list in the stage card. Reads only: safe while a component draws. */
export function waysNow(): WaysNow {
  const here = read()
  const { graph, scenario } = here
  const open = useDoc.getState().doc.openDiagramId ?? null
  const begun = scenario.steps.length > 0 || scenario.starts.length > 0
  if (!begun) {
    const starts: WaysNow['starts'] = []
    if (open === null) {
      for (const id of graph.entries) {
        const station = graph.stations.get(id)
        if (station) starts.push({ at: { node: station.nodeId }, label: station.label || 'A shape with no name' })
      }
    }
    return { begun, startsAt: null, from: '', ways: [], elsewhere: 0, inside: null, starts, canSay: false, cannot: null }
  }
  const shapes: Station[] = []
  let door: Station | undefined
  for (const id of here.at) {
    const station = graph.stations.get(id)
    if (!station) continue
    // Work inside a shape of this diagram is seen at that shape, and its diagram can be gone into.
    const shown = seenAt(graph, station, open)
    if (!shapes.includes(shown)) shapes.push(shown)
    if ((shown !== station || shown.inner) && shown.diagram === open && useDoc.getState().doc.nodes[shown.nodeId]?.explodesTo) door ??= shown
  }
  // What leads on from where the work is. A way against an arrow and new work from another source are not
  // that: they are a click (or "Add the next step") on the shape or the connector itself. A way the story
  // cannot be told with is not offered: the list says why instead.
  let cannot: string | null = null
  const all = recordingWays(graph, scenario, here.after, here.at).filter((way) => {
    if (way.kind === 'back' || way.kind === 'newWork') return false
    const click = verdict(here, way)
    if (click.do !== 'say') return true
    if ((way.to.diagram ?? null) === open) cannot ??= reasonOf(click.text)
    return false
  })
  const ways = all.filter((way) => (way.to.diagram ?? null) === open)
  if (ways.length === 0 && cannot === null) cannot = whyNothingLeadsOn(here, open)
  // The ways on inside a shape of this diagram are what "Go inside" is for: they are not counted as elsewhere.
  const behindDoor = door?.inner ? within(graph, door) : undefined
  return {
    begun,
    startsAt: scenario.steps.length === 0 && shapes[0] ? shapes[0].label : null,
    from: listed(shapes.map((station) => station.label || 'a shape with no name')),
    ways,
    elsewhere: all.filter((way) => (way.to.diagram ?? null) !== open && (behindDoor === undefined || (way.to.diagram ?? null) !== behindDoor)).length,
    inside: door ? { node: door.nodeId, label: door.label } : null,
    starts: [],
    canSay: shapes.length > 0,
    cannot,
  }
}

/** `waysNow()` for a component: read again when the document, a name on the stage, the scenario in hand, the run or the step changes. */
export function useWaysNow(): WaysNow {
  const drawn = useDocWithShapesOnStage()
  const scenarioId = useUI((state) => state.scenarioId)
  const run = useRun((state) => state.run)
  const status = useRun((state) => state.status)
  const beat = useRun((state) => state.beat)
  const beats = useRun((state) => state.beats)
  const followCase = useRun((state) => state.followCase)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the stores are read inside: these are what they change with
  return useMemo(() => waysNow(), [drawn, scenarioId, run, status, beat, beats, followCase])
}

/** What a way on is, in the words of the core: a connector is a hand-off or a call. */
export function wayNote(way: RecordingWay): string {
  if (way.kind === 'back') return 'against its arrow'
  if (way.kind === 'newWork') return 'new work'
  return way.role === 'call' ? 'call' : 'hand-off'
}

/* -------------------------------------------------------------- clicks on the stage */

/**
 * A click on a shape or a connector of the stage while a story is recorded (rule 2): the decision for it,
 * applied. A click that records (the start, a step or several, a caption) clears the selection the stage made
 * for it; one that adds nothing, or that the card asks about first, leaves what was clicked selected. The
 * interaction module tells of a click only with the Select tool and when nothing was dragged, once the stage
 * has selected what was clicked, and not of the second click of a double-click.
 */
function heard(click: { node?: ID; edge?: ID; shift: boolean }): void {
  const ui = useUI.getState()
  const story = useStory.getState()
  if (!story.recording || ui.appMode !== 'factory' || ui.factoryView !== 'story') return
  // While the stage is presented (the shared presenting, 2.8) or exported the recording part of the card is
  // not shown (3.7), and a click selects a shape (4.9): nothing is added to a story behind the back of who
  // presents it.
  if (ui.presenting || ui.exporting) return
  // The click opened the diagram inside the shape (its badge, rule 11: "open its diagram as always"), or
  // landed while a diagram was opening or closing: opening adds nothing.
  if (ui.diagramTransition !== null) return
  // Shift adds to the selection on the stage; a split by Shift+click (rule 10) is not in this version.
  if (click.shift) return
  const target = click.node !== undefined ? shapeOnStage(click.node) : click.edge !== undefined ? connectorOnStage(click.edge) : null
  if (!target) return
  const before = recorded()
  clicked(target)
  if (recorded() !== before) useUI.getState().clearSelection()
  else askedByClick = useStory.getState().asking !== null
}

/* ------------------------------------------------------- when Record goes off by itself */

/** The scenario a story is being recorded in, or that the stage card asks about, and what it is called. */
let storyId: ID | null = null
let storyName = ''
let stopHearing: (() => void) | null = null

/**
 * A built-in scenario that an edit has just copied into the document is still the same story, and so is the
 * built-in one that is back in hand when an undo has taken that copy away again.
 */
function sameStory(before: ID, now: Scenario): boolean {
  if (before === now.id) return true
  const own = factoryOf(useDoc.getState().doc).scenarios
  const builtIn = BUILT_IN_SCENARIOS.find((scenario) => scenario.id === before)
  if (builtIn) return (editing || now.name === builtIn.name) && own.some((one) => one.id === now.id)
  return BUILT_IN_SCENARIOS.some((scenario) => scenario.id === now.id) && now.name === storyName && !own.some((one) => one.id === before)
}

/** Another scenario is in hand: Record goes off (rule 1), and what the card asked was about the other one. */
function scenarioChanged(): void {
  if (storyId === null) return
  const now = openScenario()
  if (sameStory(storyId, now)) {
    storyId = now.id
    storyName = now.name
    return
  }
  if (useStory.getState().recording) record(false)
  else useStory.setState({ asking: null })
}

/**
 * The scenario in hand may be another one. During an undo or a redo the stores are still putting the scenario
 * in hand right (a copy of a built-in scenario that an undo took back gives way to the built-in one), so the
 * question is asked once they have.
 */
function scenarioMayHaveChanged(): void {
  if (storyId === null) return
  if (historyStep() === null) scenarioChanged()
  else queueMicrotask(scenarioChanged)
}

/* ----------------------------------------------- the stage after an undo or a redo */

function stepIds(doc: ArchDocument, scenarioId: ID): ID[] | null {
  const scenario = scenariosOf(doc).find((one) => one.id === scenarioId)
  return scenario ? scenario.steps.map((step) => step.id) : null
}

/**
 * An undo or a redo has changed the steps of the story that is being recorded: the run again, at once, and the
 * stage where the person was. Steps that went (an added step undone): on the step before the first of them,
 * where they stood when they added it, or at the start when none is left, as Record begins a story with no
 * steps (the design's `story.record`). Steps that came (a step redone, a deleted one back): on the last of them,
 * as after the click that added it (rule 13). Left alone, the playhead keeps its number while the list under it
 * becomes another, and with no step left that list is the path the work finds by itself.
 */
function afterHistory(step: 'undo' | 'redo', was: readonly ID[]): void {
  const now = openScenario().steps.map((one) => one.id)
  const came = now.filter((id) => !was.includes(id))
  const went = was.filter((id) => !now.includes(id))
  if (came.length === 0 && went.length === 0) return
  forget()
  if (came.length > 0 && (step === 'redo' || went.length === 0)) {
    land(came[came.length - 1])
    return
  }
  let same = 0
  while (same < was.length && same < now.length && was[same] === now[same]) same++
  if (same > 0) {
    land(now[same - 1])
    return
  }
  endGlide(false)
  const playback = useRun.getState()
  playback.pause()
  playback.rerun()
  useRun.getState().seekBeat(-1)
}

useStory.subscribe((state, before) => {
  // The Story tab has answered recording's wish for the caption (the field that took the cursor clears it), or
  // the wish was dropped or became another.
  if (wished && state.focus !== 'caption') {
    wished = false
    if (before.focus === 'caption' && state.focus === null) tookCaption()
  }
  // Record is off: a key in the caption is the field's again, as in any field.
  if (!state.recording && before.recording) {
    wished = false
    leftCaption()
  }
  const active = state.recording || state.asking !== null
  if (!state.recording || state.asking !== null) forget()
  // Recording has ended while new steps were still arriving: the stage is on the last of them, and no field takes the cursor.
  if (!state.recording && before.recording && gliding) {
    gliding.caption = false
    endGlide(true)
  }
  if (!active) storyId = null
  else if (!(before.recording || before.asking !== null)) {
    const now = openScenario()
    storyId = now.id
    storyName = now.name
  }
  if (state.recording === before.recording) return
  if (state.recording) {
    if (!stopHearing) stopHearing = onStageClick(heard)
  } else {
    stopHearing?.()
    stopHearing = null
  }
})

useRun.subscribe((state, before) => {
  // Play ends recording (rule 1).
  if (state.playing && !before.playing && useStory.getState().recording) record(false)
  // The stage went to another step: what the card asked, and what it said, was about the step it left.
  if (state.beat !== before.beat) {
    if (useStory.getState().asking) useStory.setState({ asking: null })
    forget()
    // The cursor recording gave the caption was for the step the stage has left.
    leftCaption()
    // Somebody took the stage elsewhere while new steps were arriving: it stays where they took it.
    if (!stepping) endGlide(false)
  }
})

useUI.subscribe((state, before) => {
  if (state.scenarioId !== before.scenarioId) scenarioMayHaveChanged()
  if (state.phaseHolds?.phase !== before.phaseHolds?.phase) sayAgain()
})

useDoc.subscribe((state, before) => {
  if (state.doc === before.doc) return
  if (state.doc.id !== before.doc.id || factoryOf(state.doc).scenarios !== factoryOf(before.doc).scenarios) {
    const step = historyStep()
    const was = step !== null && storyId !== null && useStory.getState().recording && state.doc.id === before.doc.id ? stepIds(before.doc, storyId) : null
    if (step !== null && was !== null) {
      // As `scenarioMayHaveChanged`: once the stores have put the scenario in hand right. A story that is still
      // being recorded then has the stage put where the person was.
      queueMicrotask(() => {
        scenarioChanged()
        if (useStory.getState().recording) afterHistory(step, was)
      })
    } else scenarioMayHaveChanged()
  }
  // Another diagram is on the stage: a question about two shapes of the one before is dropped.
  if ((state.doc.openDiagramId ?? null) !== (before.doc.openDiagramId ?? null) && useStory.getState().asking) useStory.setState({ asking: null })
})

setRecorder({ addSelection })

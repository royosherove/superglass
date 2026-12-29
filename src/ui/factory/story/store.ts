import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import { engine, factoryGraph, openScenario, runBeats as playbackBeats, useRun } from '../../../factory'
import type { Beat, FactoryGraph, WayOn } from '../../../factory/engine/types'
import { shapeName } from '../../../factory/story/captions'
import { stepsOf } from '../../../factory/story/path'
import type { RecordingWay } from '../../../factory/story/path'
import { factoryOf } from '../../../model/factory'
import type { ID, NodeRef, Scenario, ScenarioStep } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import { poseToView } from '../../../scene/stage/math'
import { browserKey, saveJson, savedFields } from '../../../store/browserMemory'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { graphAsDrawn } from '../../lineCard/graphAsDrawn'
import type { NextStep } from './nextStep'

/**
 * What the Story view keeps for itself (docs/design/ai-factory-spec.md, 9.10; the core's 4.4): how a story is
 * told (remembered in this browser), and what is in hand for the session: recording, what the stage card asks,
 * the route, the angle the directed camera keeps while it holds the camera, the step a person picked among
 * those a stop tells, the field that takes the cursor next, the question a press left in the status bar and
 * what is being typed.
 *
 * Also the one reading of "the step on the stage" (`onStage`, `useOnStage`) and of the ways on from where the
 * lead is (`waysOnNow`, `useWaysOnNow`) that the telling, the tab, the dock and the recording all use, so that
 * they cannot disagree about which step that is, or about where the story can go next.
 *
 * Nothing about a story lives here: a story is a scenario of the document.
 */

/** How a story is told. Remembered in this browser (`superglass.story`). */
export interface StorySettings {
  /**
   * Zoom in on each step: the directed camera. Off at first: the camera that follows the work is the
   * core's (9.8, 6.7), and this one is a switch a person turns on. It was `camera`, on at first: the old name is
   * not read, so a browser that remembers it does not get the directed camera without asking.
   */
  closeIn: boolean
  /** Dim what the step does not touch. */
  dim: boolean
  /** Show the name tag on the work. */
  nameTag: boolean
  /** Caption each step as I go: while recording, the caption of a new step takes the cursor. */
  captionAsIGo: boolean
  /** The card on the stage is folded to one line. */
  cardFolded: boolean
}

export const STORY_DEFAULTS: Readonly<StorySettings> = Object.freeze({
  closeIn: false,
  dim: true,
  nameTag: true,
  captionAsIGo: true,
  cardFolded: false,
})

/** What the stage card asks while recording. The ways are recording's own (`RecordingWay`): a chain, against an arrow, into a diagram. */
export type Asking =
  /** Several connectors lead there, or chains of the same length. */
  | { kind: 'which'; ways: RecordingWay[] }
  /** A chain of more than six hops. */
  | { kind: 'far'; way: RecordingWay }
  /** No connector leads there. */
  | { kind: 'connect'; from: NodeRef; to: NodeRef }
  /** A hand-off in the middle of a story: the steps after it no longer follow. */
  | { kind: 'replace'; way: RecordingWay; lost: number }

export interface StoryState {
  settings: StorySettings
  /** A click on a shape adds a step. */
  recording: boolean
  asking: Asking | null
  /** Everything told so far is lit, not only the step. */
  route: boolean
  /** Not null: the directed camera holds the camera, from this angle (the person's when it was turned on). */
  angle: { azimuth: number; polar: number } | null
  /**
   * The step a person chose among those the stop on the stage tells (a step told together with the one before
   * it, picked in the tab's list). Null: the first step the stop tells is the one in hand. Null again when the
   * stop changes.
   */
  picked: ID | null
  /** The field that takes the cursor at the next render; the field clears it. `'start'`: the head unfolds and the keyboard goes to "Starts at". `'problems'`: the tab unfolds "Problems" and brings it into view. */
  focus: 'name' | 'work' | 'start' | 'title' | 'caption' | 'notes' | 'look' | 'waysOn' | 'steps' | 'problems' | null
  /**
   * The answer `story.addStep` got when it added nothing because several ways lead on: the status bar says its
   * question (./hint.ts) for as long as a press would still get that answer and the tab's rows hold the keyboard.
   * Null: no press asked, or the keyboard has left the rows.
   */
  asked: NextStep | null
  /** The way the ring of the tab's rows stands on, which Return takes: the question names it (./question.ts). Null: the first row. */
  ringed: WayOn | null
  /** A caption, a title or notes being typed: shown at once, written to the document once (`commitDraft`). */
  draft: { step: ID; say?: string; title?: string; notes?: string } | null
  /**
   * The opening words of the scenario in hand as they are being typed, for the stage to show before the first
   * step in place of the document's. Their box sets it at each key; it is null again once the words are kept
   * or dropped, or the box is left. Null: the document's words. Nothing saves it.
   */
  opening: string | null
  set(patch: Partial<StorySettings>): void
}

const KEY = browserKey('story')

const SETTINGS = Object.keys(STORY_DEFAULTS) as ReadonlyArray<keyof StorySettings>

/** What this browser remembers, each switch by itself: one that is missing or is not a switch is the default. */
function remembered(): StorySettings {
  const kept: StorySettings = { ...STORY_DEFAULTS }
  const saved = savedFields(KEY)
  if (saved === null || Array.isArray(saved)) return kept
  for (const name of SETTINGS) {
    const value = saved[name]
    if (typeof value === 'boolean') kept[name] = value
  }
  return kept
}

export const useStory: UseBoundStore<StoreApi<StoryState>> = create<StoryState>()((set, get) => ({
  settings: remembered(),
  recording: false,
  asking: null,
  route: false,
  angle: null,
  picked: null,
  focus: null,
  asked: null,
  ringed: null,
  draft: null,
  opening: null,
  set: (patch) => {
    const settings = { ...get().settings }
    let changed = false
    for (const name of SETTINGS) {
      const value = patch[name]
      if (typeof value !== 'boolean' || value === settings[name]) continue
      settings[name] = value
      changed = true
    }
    if (changed) set({ settings })
  },
}))

/* Whoever changes a switch, and however, it is kept: the store is the one place that knows. */
useStory.subscribe((state, before) => {
  if (state.settings !== before.settings) saveJson(KEY, state.settings)
})

/* A step is picked among those one stop tells: at another stop nothing is picked. */
useRun.subscribe((state, before) => {
  if (state.beat !== before.beat && useStory.getState().picked !== null) useStory.setState({ picked: null })
})

/* ------------------------------------------------------------ the step on the stage */

/**
 * The beats the playhead counts: the list `useRun.beat` is a place in and `useRun.beats` is the length of. The
 * steps of a told scenario (else the hops of the first piece of work) while nothing is followed, the hops of the
 * followed piece of work otherwise. Empty while there is no run.
 *
 * It is the runtime's own list (the design's K2), so the cards and the step on the stage cannot count
 * otherwise than the playback bar does.
 */
export function runBeats(): readonly Beat[] {
  return playbackBeats()
}

/** What is on the stage, as the Story view reads it. */
export interface OnStage {
  /** The scenario in hand. */
  scenario: Scenario
  /** It is the document's own, not a built-in one. */
  own: boolean
  /** It has steps: it is a story. */
  told: boolean
  /** The beats the playhead counts. */
  beats: readonly Beat[]
  /** The beat the playhead is in; -1 at the start, before the first. */
  index: number
  /** That beat; null at the start. */
  beat: Beat | null
  /** The document's steps that beat shows: none at the start and for a path the work finds by itself. */
  steps: ScenarioStep[]
  /**
   * The step in hand: the one `useStory.picked` names when that beat tells it, else the FIRST step the beat
   * tells (the one whose title and caption the stop shows). Null where `steps` is empty. What the tab's editor
   * edits and what the actions on "this step" act on.
   */
  step: ScenarioStep | null
}

/** What `onStage()` last read, and what it read it from: the same answer for as long as none of that changed. */
let read: { from: readonly unknown[]; value: OnStage } | null = null

/**
 * The scenario in hand, the beat the playhead is in, the steps of the document that beat shows and the step in
 * hand, read now. The same object for as long as the document, the scenario in hand, the list of beats, the
 * beat and what is picked are the same: it is not to be changed by who reads it.
 */
export function onStage(): OnStage {
  const { doc } = useDoc.getState()
  const beats = runBeats()
  const at = useRun.getState().beat
  const { picked } = useStory.getState()
  const from = [doc, useUI.getState().scenarioId, beats, at, picked]
  if (read && read.from.every((value, i) => value === from[i])) return read.value
  const scenario = openScenario()
  const index = Number.isInteger(at) && at >= 0 && at < beats.length ? at : -1
  const beat = index >= 0 ? beats[index] : null
  const steps = beat ? stepsOf(scenario, beat) : []
  const value: OnStage = {
    scenario,
    own: factoryOf(doc).scenarios.some((own) => own.id === scenario.id),
    told: scenario.steps.length > 0,
    beats,
    index,
    beat,
    steps,
    step: (picked === null ? undefined : steps.find((step) => step.id === picked)) ?? steps[0] ?? null,
  }
  read = { from, value }
  return value
}

/** Tells a component when one of the stores a reading of the stage is made from has changed. */
export function watchStores(listener: () => void): () => void {
  const stops = [useDoc.subscribe(listener), useUI.subscribe(listener), useRun.subscribe(listener), useStory.subscribe(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/** `onStage()` for a component: it draws again when the document, the scenario in hand, the run or the beat changes. */
export function useOnStage(): OnStage {
  return useSyncExternalStore(watchStores, onStage, onStage)
}

/* ----------------------------------------------------------------------- ways on */

/** Where the story can go next: the shape the lead is at once every step is told, by its name, and the connectors that lead on. */
export interface WaysOnNow {
  /** The name of the shape the lead is at, as the stage draws it; '' when it is nowhere (a tour, a diagram where nothing starts). */
  from: string
  /** The engine's ways on after the last step, main way first. */
  ways: readonly WayOn[]
}

let waysRead: { graph: FactoryGraph; named: FactoryGraph; scenario: Scenario; value: WaysOnNow } | null = null

/**
 * The ways on from where the lead is after the last step of the scenario in hand (9.4, "Ways on from {shape}"):
 * the engine's `waysOn`, and the name of the first shape `toldAt` says the lead stands at, as the stage draws
 * it. The same object for as long as the graph, its names and the scenario are the same, so the tab can ask at
 * every render; the same ways where only a name is another.
 */
export function waysOnNow(): WaysOnNow {
  const graph = factoryGraph()
  const named = graphAsDrawn(graph)
  const scenario = openScenario()
  const last = waysRead?.graph === graph && waysRead.scenario === scenario ? waysRead : null
  if (last?.named === named) return last.value
  const [first] = engine.toldAt(graph, scenario)
  const station = first === undefined ? undefined : named.stations.get(first)
  const value: WaysOnNow = { from: station ? shapeName(station) : '', ways: last?.value.ways ?? engine.waysOn(graph, scenario) }
  waysRead = { graph, named, scenario, value }
  return value
}

/** `waysOnNow()` for a component: it draws again when the drawing or the scenario in hand changes. */
export function useWaysOnNow(): WaysOnNow {
  return useSyncExternalStore(watchStores, waysOnNow, waysOnNow)
}

/* ----------------------------------------------------------------------- the camera */

/** The camera's angle now: around the vertical axis, and from straight above. Straight down when there is no camera. */
export function cameraAngle(): { azimuth: number; polar: number } {
  const pose = bridge.camera?.getPose()
  if (!pose) return { azimuth: 0, polar: 0 }
  const { azimuth, polar } = poseToView(pose, bridge.root?.size.height ?? 1)
  return { azimuth, polar }
}

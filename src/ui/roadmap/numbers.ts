import { create } from 'zustand'
import { planRoadmap, roadmapOf, runsAsked } from '../../api/roadmap'
import type { PhaseAsk, PhaseRun, Roadmap, RoadmapPlan } from '../../api/roadmap'
import { startSimulation } from '../../factory/engine'
import { scenariosOf } from '../../model/factory'
import { phasesOf } from '../../model/phases'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'

/**
 * THE ROADMAP'S NUMBERS IN THE WINDOW, worked out off the frame and held: the rows of ALL phases, so that a
 * press on the next phase shows its number at once. One subscriber (`holdRoadmapNumbers`, started with the
 * commands) keeps them right while the drawing has phases and AI factory is on, which is while
 * the bar, the chip or the plate before a room can ask. A run is worked out in slices, giving way between two
 * (`ranInSlices`), and a phase whose run is the same as the one held is not run again.
 *
 * `working` is true from the moment a phase's run is known to be out of date until its new number stands, so
 * that nobody says an old number as if it were new.
 */

interface Numbers {
  /** The roadmap as last worked out; null before the first. */
  roadmap: Roadmap | null
  working: boolean
  /** The plan whose runs are being worked out, while `working`: what the numbers to come are of. */
  asked: RoadmapPlan | null
}

export const useRoadmapNumbers = create<Numbers>(() => ({ roadmap: null, working: false, asked: null }))

/** The roadmap when its numbers stand; null while they are being worked out. */
export function roadmapStanding(numbers: Numbers = useRoadmapNumbers.getState()): Roadmap | null {
  return numbers.working ? null : numbers.roadmap
}

/** After the last change of the drawing or of the scenario, this long passes before the rows are read again. */
export const SETTLE_MS = 400
/** One slice of a run, in events of the engine: an eighth of the lucks' slice, about 2 ms of the heaviest shipped load. */
const SLICE = 250

/** The scenario in hand in the window when it is one of this drawing's; else the roadmap's own order. */
function scenarioAsked(doc: ArchDocument): ID | undefined {
  const id = useUI.getState().scenarioId
  return id !== null && scenariosOf(doc).some((scenario) => scenario.id === id) ? id : undefined
}

const giveWay = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** What each run came to, by its key: the runs of the roadmap that stands, and no older ones. */
let held = new Map<string, PhaseRun | null>()
/** Goes up with every reading: a reading that is no longer the newest lets its run go. */
let reading = 0

/**
 * One phase's run, worked out in slices that give way between two, the first before any event is worked out
 * (beginning a run of a thousand agents is a slice of its own). Its totals and its length are read from the
 * record itself: the lucks' loop (`countRuns`) also sums every run up into a verdict, which the roadmap never
 * says and which held a frame for 20 ms and more on the heaviest shipped load. Null: the engine cannot work
 * the run out; undefined: a newer reading began and this one was let go.
 */
async function ranInSlices(ask: PhaseAsk, dropped: () => boolean): Promise<PhaseRun | null | undefined> {
  try {
    const simulation = startSimulation(ask.graph, ask.scenario, ask.options)
    while (!simulation.done) {
      await giveWay()
      if (dropped()) return undefined
      simulation.advance(Infinity, SLICE)
    }
    return { totals: simulation.run.totals, ended: simulation.run.ended }
  } catch {
    return null
  }
}

async function workOut(plan: RoadmapPlan): Promise<void> {
  const mine = ++reading
  const ran = new Map<string, PhaseRun | null>()
  const missing = runsAsked(plan) ? plan.phases.filter((ask) => !held.has(ask.key)) : []
  for (const ask of plan.phases) if (held.has(ask.key)) ran.set(ask.key, held.get(ask.key) ?? null)
  if (missing.length > 0) useRoadmapNumbers.setState({ working: true, asked: plan })
  for (const ask of missing) {
    const came = await ranInSlices(ask, () => mine !== reading)
    if (came === undefined) return
    ran.set(ask.key, came)
    await giveWay()
  }
  if (mine !== reading) return
  held = ran
  useRoadmapNumbers.setState({ roadmap: roadmapOf(plan, plan.phases.map((ask) => ran.get(ask.key) ?? null)), working: false, asked: null })
}

/** Where the roadmap is at work: in AI factory. In Basic it rests: no number is worked out, and its parts of the phases' window draw nothing. The one reader of that. */
export function roadmapAtWork(ui: Pick<UIState, 'appMode'>): boolean {
  return ui.appMode === 'factory'
}

/** True while somebody can ask for a phase's number: the drawing has phases and the roadmap is at work (the bar, the chip, the sheet and the plate are its own). */
function wanted(): boolean {
  return phasesOf(useDoc.getState().doc).length > 0 && roadmapAtWork(useUI.getState())
}

/** Reads the rows again now: at once for whoever cannot wait (a test, the sheet as it opens on a drawing nobody watched). */
export function readNumbersNow(): Promise<void> {
  const doc = useDoc.getState().doc
  return workOut(planRoadmap(doc, { scenario: scenarioAsked(doc) }))
}

/**
 * Keeps the numbers right from now on; answers the function that stops it. Started once, with the commands.
 */
export function holdRoadmapNumbers(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const settle = (): void => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    if (!wanted()) return
    timer = setTimeout(() => {
      timer = null
      if (wanted()) void readNumbersNow()
    }, SETTLE_MS)
  }
  const stops = [
    useDoc.subscribe((now, before) => {
      if (now.doc !== before.doc) settle()
    }),
    useUI.subscribe((now, before) => {
      if (now.scenarioId !== before.scenarioId || now.appMode !== before.appMode) settle()
    }),
  ]
  settle()
  return () => {
    if (timer !== null) clearTimeout(timer)
    for (const stop of stops) stop()
  }
}

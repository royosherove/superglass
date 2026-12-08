import { windowIsNarrow } from '../app/narrowWindow'
import { scenariosOf } from '../model/factory'
import { inPractice } from '../persistence/practice'
import { useDoc } from '../store/docStore'
import { FACTORY_VIEWS, freshSession, useUI } from '../store/uiStore'
import type { DockState, FactoryView, UIState } from '../store/uiStore'
import { dockStart } from '../ui/factory/dockSize'
import { factoryViewParts } from '../ui/factory/slots'
import { viewsWithTab } from '../ui/factory/views'
import { useTutorial } from './store'
import type { Tutorial } from './types'
import { until } from './waiting'

/**
 * The stage as a page starts it in a browser that remembers nothing, for a practice session: what the engine
 * (./engine.ts) sets before a tutorial's first task and at every rebuild, and what a practice session whose
 * address names no tutorial is given. Always with `useUI.setState`, never with a remembering setter: the store
 * reads what this browser remembers as its module loads, before any session starts.
 */

/**
 * Whether the side panel starts open in this window, in a browser that remembers nothing: not in a narrow one,
 * where the app starts it closed and, opened, it floats over the stage, the tutorial's card and the ringed button.
 */
function sidePanelStartsOpen(): boolean {
  return !windowIsNarrow()
}

/**
 * The window as it opens in a browser that remembers nothing: the store's own start (`freshSession`) with the
 * side panel as this window starts it, and every dock as its view starts it where nobody has chosen. One
 * answer, and nothing is written: a practice session lays it with `useUI.setState` (`setStage`, `setDocks`),
 * and "Put the window back as it opens" lays what it puts back through the setters the browser keeps
 * (src/commands/windowBack.ts). The docks are read of the views: they are right once every view has said what
 * it puts in its places (`viewsHaveSaid`).
 */
export function windowAsItOpens(): { session: Omit<ReturnType<typeof freshSession>, 'panels'> & Pick<UIState, 'panels'>; dock: Record<FactoryView, DockState> } {
  const side = sidePanelStartsOpen()
  const height = typeof window === 'undefined' ? 720 : window.innerHeight
  return {
    session: { ...freshSession(), panels: { layers: side, inspector: side } },
    dock: Object.fromEntries(FACTORY_VIEWS.map((view) => [view, dockStart(factoryViewParts(view).dock, height)])) as Record<FactoryView, DockState>,
  }
}

/**
 * The stage as a browser that remembers nothing would start it (`windowAsItOpens`), and over it what is the
 * tutorial's: its interface, the view it opens in and that view's lens, its scenario, the signs and the view
 * mode where it says them. Never a remembering setter. In a narrow window that browser starts with the side
 * panel closed: open, it would lie over the card's buttons and over the control a task points at, and a press
 * on them would land in the panel.
 */
export function setStage(tutorial: Pick<Tutorial, 'app' | 'opens'>): void {
  const opens = tutorial.opens ?? {}
  const view = opens.view ?? 'build'
  const fresh = windowAsItOpens().session
  const wanted = opens.scenario?.trim().toLowerCase()
  const scenario = wanted === undefined ? undefined : scenariosOf(useDoc.getState().doc).find((one) => one.id === opens.scenario || one.name.trim().toLowerCase() === wanted)
  useUI.setState({
    ...fresh,
    appMode: tutorial.app,
    factoryView: view,
    scenarioId: scenario?.id ?? fresh.scenarioId,
    lens: opens.lens ? { ...fresh.lens, [view]: opens.lens } : fresh.lens,
    waits: opens.waits ?? fresh.waits,
    viewMode: opens.mode ?? fresh.viewMode,
  })
}

/** Every dock as its view starts it where nobody has chosen; the opening view's as the tutorial says. */
export function setDocks(tutorial: Pick<Tutorial, 'opens'>): void {
  const { dock } = windowAsItOpens()
  const view = tutorial.opens?.view ?? 'build'
  if (tutorial.opens?.dock !== undefined) dock[view] = { ...dock[view], open: tutorial.opens.dock }
  useUI.setState({ dock })
}

/**
 * The docks after a rebuild: a dock that stood open when the task first began is open again, as tall as it was.
 * A view opens its dock by itself only the first time something happens in a page, so the keys of the tasks
 * before, carried out again, leave it closed. Nothing is ever closed by this (a dock those keys opened is one a
 * later key may need), and nothing is opened where that alone would do the task (`doesTask`): a task is in hand,
 * and not done, as it begins. Answers `now` itself where nothing is to change. Pure.
 */
export function docksAfterRebuild(
  now: Record<FactoryView, DockState>,
  first: Record<FactoryView, DockState>,
  doesTask: (docks: Record<FactoryView, DockState>) => boolean,
): Record<FactoryView, DockState> {
  const again = FACTORY_VIEWS.filter((view) => first[view]?.open === true && now[view]?.open !== true)
  if (again.length === 0) return now
  const opened = { ...now }
  for (const view of again) opened[view] = { ...now[view], open: true, height: first[view].height }
  return doesTask(opened) ? now : opened
}

/** Every view on the strip has said what it puts in its places (how its dock starts is among it). */
export function viewsHaveSaid(): boolean {
  return viewsWithTab().every((view) => Object.keys(factoryViewParts(view)).length > 0)
}

/**
 * A practice session whose address names no tutorial: its stage is set as a browser that remembers nothing would
 * start it (AI factory, Build, flat, every dock as its view starts it, the signs on), as a tutorial's is, before
 * the list is shown over it. Nothing, and false, where the tab is no practice session or a tutorial is in hand.
 */
export async function openFresh(): Promise<boolean> {
  if (!inPractice() || useTutorial.getState().phase !== 'none') return false
  const fresh: Pick<Tutorial, 'app' | 'opens'> = { app: 'factory' }
  setStage(fresh)
  await until(viewsHaveSaid)
  if (!inPractice() || useTutorial.getState().phase !== 'none') return false
  setDocks(fresh)
  return true
}

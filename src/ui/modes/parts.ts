import { create } from 'zustand'
import { shortcutLabel } from '../../commands/registry'
import { leanInUse, useLeanInUse } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { classicBarsHere, placeOf, useClassicBarsHere } from '../chrome/leanPlace'
import { BRING_WINDOWS_BACK, leaveBuildOnlyFirst, MODES } from './words'

/**
 * Which parts of the window are on screen: the ONE answer, `partShown`. The app reads it for what it mounts
 * (src/App.tsx), and a command whose control stands in a part reads it to be greyed while the part is away.
 * WHO took a part is the second answer, `takenByMode`: the app lays the class that gives the top bar's room to
 * the stage by it, and what the top bar holds that must stay on screen stands on the stage by it (./ModeStage.tsx).
 *
 * Two things take parts off the screen. The hidden interface ("Hide or show the panels and bars", presenting)
 * takes every part and leaves the stage alone. The distraction-free build takes what `IN_BUILD_ONLY` says and
 * leaves the rest, and what is no row there with it: the shapes on the left, the status bar, the selection's
 * toolbar, the open view's card, a tutorial's card, every dialog and every message. The side
 * panel is no row either: that mode CLOSES it, and the dock, in the store (./buildOnly.ts), so every command
 * that brings one of them works in it as it always does.
 *
 * A third hand is the simple UI (UI-v2), and it is no mode: it takes the view bar and the legend off the drawing,
 * and Build's run bar while “Play” of its tool line stands in for it (`leanTakes`), which `partShown` answers
 * for and `takenByMode` never does. It does without the shapes on the left too, and that is no row and no answer of this file:
 * `railAway` of src/ui/chrome/leanStands.ts.
 */

/** The parts a mode decides about, each by whether the distraction-free build keeps it on screen. */
const IN_BUILD_ONLY = {
  // Gone, and the stage has the room of the two (src/styles/shell.css).
  topBar: false,
  strip: false,
  // Gone from the stage: not mounted.
  playbackBar: false,
  legend: false,
  // The key to the marks of the states (src/ui/states): the marks stay on the shapes.
  states: false,
  welcome: false,
  // The button at the window's right edge that brings the side panel back (src/ui/sidePanel): the mode's promise
  // is a bare stage, and Shift+Q and the right-click menu's "Properties" bring the properties there.
  sideDoor: false,
  // Kept: closed as the mode begins, and there the moment it is asked for.
  dock: true,
  // Kept: the stage's own controls, in its corner (src/ui/ViewBar.tsx).
  viewBar: true,
} as const satisfies Record<string, boolean>

export type Part = keyof typeof IN_BUILD_ONLY

/** What `partShown` asks of the store: the two flags that take parts off the screen. */
interface Flags {
  showUI: boolean
  buildOnly: boolean
}

/** What `leanTakes` asks of the store: where a person is, and what the shapes show there. */
type Where = Pick<UIState, 'appMode' | 'factoryView' | 'lens'>

/** True while the interface is shown and the mode in force, if any, keeps the part. */
function modeLeaves(part: Part, flags: Flags): boolean {
  return flags.showUI && (!flags.buildOnly || IN_BUILD_ONLY[part])
}

/**
 * Whether “Play” of the simple UI's tool line stands in for the run bar: that button is in the page, and no run
 * is on the stage or none is in hand. The button hands the fact in (src/ui/lean/ToolLine.tsx): this file is one
 * that every part of the window imports, and it loads nothing that listens as it loads, which the run's store
 * does. No until it is handed in: the bar stands while the simple UI's folder is on its way, and wherever its tool line
 * is not in the page.
 */
const usePlayStandsIn = create<{ standsIn: boolean }>()(() => ({ standsIn: false }))

/** Says whether “Play” stands in for the run bar: told by that button as it comes, as a run is taken in hand, goes back to its start or leaves the stage, and as the button leaves the page. */
export function notePlayStandsIn(standsIn: boolean): void {
  if (usePlayStandsIn.getState().standsIn !== standsIn) usePlayStandsIn.setState({ standsIn })
}

/**
 * True while it is the simple UI (UI-v2) that has the part off the drawing. It takes three, and none where the
 * open place has its classic bars: the view bar, whose deeds stand in the foot line and on their keys; the
 * legend while the open view's shapes show nothing; and Build's run bar while “Play” of the line of tools stands
 * in for it, which is while no run is on the stage or none is in hand: the bar comes as a run is played or
 * stepped, and leaves again at “Back to the start”. In a classic page the answer is no before a store is read.
 */
export function leanTakes(part: Part, where: Where = useUI.getState()): boolean {
  if (!leanInUse() || (part !== 'viewBar' && part !== 'legend' && part !== 'playbackBar') || classicBarsHere(placeOf(where))) return false
  if (part === 'viewBar') return true
  if (part === 'legend') return where.lens[where.factoryView] === 'none'
  return placeOf(where) === 'build' && usePlayStandsIn.getState().standsIn
}

/**
 * `leanTakes` for a component: asked again when the choice of interface, the place, its classic bars or WHETHER
 * its shapes show something changes. In the classic UI the answer never changes: a step from one lens to the
 * next draws nothing again.
 */
function useLeanTakes(part: Part): boolean {
  useLeanInUse()
  useClassicBarsHere()
  return useUI((s) => leanTakes(part, s))
}

/** `leanTakes` of the run bar for a component: asked again, beside what `useLeanTakes` hears, when “Play” comes to stand in for the bar and when it no longer does. */
function useLeanTakesRunBar(): boolean {
  usePlayStandsIn((s) => s.standsIn)
  return useLeanTakes('playbackBar')
}

/** True while the part is on screen: the interface is shown, the mode in force, if any, keeps the part, and the simple UI does not take it. */
export function partShown(part: Part, flags: Flags = useUI.getState()): boolean {
  return modeLeaves(part, flags) && !leanTakes(part)
}

/** `partShown` for a component that mounts several parts: asked again whenever a flag changes, or what the simple UI takes. */
export function usePartsShown(): (part: Part) => boolean {
  const showUI = useUI((s) => s.showUI)
  const buildOnly = useUI((s) => s.buildOnly)
  const taken: Partial<Record<Part, boolean>> = { viewBar: useLeanTakes('viewBar'), legend: useLeanTakes('legend'), playbackBar: useLeanTakesRunBar() }
  return (part) => modeLeaves(part, { showUI, buildOnly }) && !taken[part]
}

/**
 * True while it is the distraction-free build that has the part off the screen: the interface is shown, the
 * mode is on and does not keep the part. The hidden interface takes every part and answers for none of them
 * here, and what the simple UI takes off the drawing is not the mode's either.
 */
export function takenByMode(part: Part, flags: Flags = useUI.getState()): boolean {
  return flags.showUI && flags.buildOnly && !IN_BUILD_ONLY[part]
}

/** `takenByMode` for a component: asked again whenever a flag changes. */
export function useTakenByMode(part: Part): boolean {
  return useUI((s) => takenByMode(part, s))
}

/**
 * Why a command cannot run whose control stands in `part`, where it is the distraction-free build that has the
 * part off the screen: the mode's one sentence, with its key (without a key: with the button the status bar has
 * for it). Undefined where the part is there, and where the whole interface is hidden: a command says for itself
 * what it says then.
 */
export function partAwayBecause(part: Part): string | undefined {
  if (!takenByMode(part)) return undefined
  return leaveBuildOnlyFirst(shortcutLabel(MODES.buildOnly.command) ?? `“${BRING_WINDOWS_BACK}”`)
}

import { openScenario, useRun } from '../../factory'
import { runHasNoPlace } from '../../factory/picture'
import { takeRunOff } from '../../factory/runStore'
import type { ArchDocument } from '../../model/types'
import { browserKey, readItem } from '../../store/browserMemory'
import { useDoc } from '../../store/docStore'
import { leanInUse } from '../../store/shellChoice'
import { FACTORY_VIEWS, isBuiltInView, useUI } from '../../store/uiStore'
import type { AddedView, AnyView, DockState, FactoryView } from '../../store/uiStore'
import { dockStart, viewsWithKeptDock } from './dockSize'
import { factoryViewParts, onFactoryViewsChanged } from './slots'
import type { FactoryViewParts } from './slots'
import { allViews, holdViewRows, onViewRowsChanged, viewRow, viewRowsHeld } from './viewList'
import { viewHasTab, viewMotion } from './views'

/**
 * Entering and leaving a view (docs/design/ai-factory-core.md, 4.3 and 8.1). A view is open while the interface
 * is AI factory and it is the view in `useUI.factoryView`, whether or not the interface is hidden: a story is
 * presented with the chrome put away. When it opens, the motion it opens with is set and its `enter` is called;
 * when another view opens, or the interface is left, its `leave` is called. Each is called once, and the `leave`
 * of the view that closes has returned before the `enter` of the next one is called.
 *
 * A view also says which part of the scenario it plays and whether it shows a run the moment it opens
 * (`FactoryViewParts.part` and `.needsRun`; docs/design/ai-factory-spec.md, 2.3 and 5.3). The store is told the
 * part before `enter` (`useRun.wantPart`), so that the view opens on its own part, and is asked for a run after
 * it (`useRun.ensure`). The scenario in hand never changes here.
 *
 * It lives here and not in a component because none of the shell's components is mounted while the interface
 * is hidden. A view that registers its parts (or takes them back) while it is the open one is entered (left)
 * as soon as the code that did so has finished, hidden interface or not: the slots say when they change
 * (`onFactoryViewsChanged`).
 *
 * How a view's dock starts is here too (docs/design/ai-factory-spec.md, 2.9 and 5.7): for a view this browser
 * keeps no dock for, the dock is what the view registered (`FactoryViewParts.dock`), until the person changes
 * it. See `startDocks`.
 *
 * A view may be one that was added while the app runs (./viewList.ts): it is opened and left like the five. One
 * with no row on the list of views is never the open one: Build opens in its place, at once, unless somebody
 * said that rows may still come (`holdAddedViews`). A row that comes for the view that is open, or takes the
 * place of its row, sets the motion when it names another one than the view was opened with.
 */
let open: { view: AnyView; parts: FactoryViewParts } | null = null
/** The motion the open view was last given here: from its row when it opened, or from a row that came since. */
let motionGiven: 'beats' | 'time' | null = null

/**
 * The views whose folder has ended loading (src/app/factoryViews.ts): its module was evaluated, or it failed to
 * load. Such a view has said all it will say, also when that is nothing. See `viewLoadEnded`.
 */
const loadEnded = new Set<AnyView>()

/**
 * Where the store keeps the docks of this browser (src/store/uiStore.ts, `DOCK_KEY`: the two are one key). Only
 * read here. It is this build's own: what the first wave's app wrote under a key of its own, for all four views
 * and by itself, is no person's choice and is never read, so a browser that ran that app starts every dock as
 * its view says, like one that ran nothing.
 */
const DOCK_KEY = browserKey('dock.2')

/**
 * The views whose dock nobody has chosen: this browser kept nothing for them when the page loaded, and the
 * person has not changed them since. Their docks follow what the views register.
 */
let unchosen = new Set<AnyView>()
/**
 * The views that were added while the app runs and whose dock has had its start: once for each in a page. The
 * browser keeps no dock for such a view, so nobody has chosen for it until the person changes it.
 */
const addedStarted = new Set<AnyView>()
/** True while this file writes a dock's start: that is no choice of the person's. */
let startingDocks = false

function viewsNobodyChoseFor(): Set<FactoryView> {
  const chosen = viewsWithKeptDock(readItem(DOCK_KEY), FACTORY_VIEWS)
  return new Set(FACTORY_VIEWS.filter((view) => !chosen.has(view)))
}

/**
 * Gives every dock nobody has chosen for the start its view registered: open or not, and how tall, 200 px at
 * the most in a window under 800 px high (`dockStart`). Asked at start-up, whenever a view registers, and again
 * when the window changes its size, since a view may work its height out from the window as it is read. It is
 * written past `setDock`, so nothing is kept in the browser: what is kept is what a person chose. A view that
 * has registered nothing yet has said nothing; its turn comes when it registers.
 */
function startDocks(): void {
  // A view that was added joins the views nobody has chosen for the first time its row and its parts are there.
  for (const { view } of allViews()) {
    if (isBuiltInView(view) || addedStarted.has(view) || Object.keys(factoryViewParts(view)).length === 0) continue
    addedStarted.add(view)
    unchosen.add(view)
  }
  if (unchosen.size === 0) return
  const all: Partial<Record<AnyView, DockState>> = useUI.getState().dock
  const windowHeight = typeof window === 'undefined' ? Number.POSITIVE_INFINITY : window.innerHeight
  let next: Record<AnyView, DockState> | null = null
  for (const view of unchosen) {
    const parts = factoryViewParts(view)
    if (Object.keys(parts).length === 0) continue
    const own = dockStart(parts.dock, windowHeight)
    // In the simple UI a dock nobody chose starts closed, at the height its view starts it with: it comes when it is asked for.
    const start = leanInUse() ? { ...own, open: false } : own
    // An added view the store has not been told to open yet has no dock there: it gets its start as its entry.
    const now = all[view]
    if (now && now.open === start.open && now.height === start.height) continue
    next = { ...(next ?? useUI.getState().dock), [view]: start }
  }
  if (!next) return
  startingDocks = true
  try {
    useUI.setState({ dock: next })
  } finally {
    startingDocks = false
  }
}

/** A dock that changes by any other hand than `startDocks` was chosen: from then on it is the person's. */
function noteChosenDocks(now: Partial<Record<AnyView, DockState>>, before: Partial<Record<AnyView, DockState>>): void {
  if (startingDocks || now === before) return
  for (const view of [...unchosen]) {
    const is = now[view]
    const was = before[view]
    // A dock that is laid for the first time (the store admits an added view) is no choice.
    if (is && was && (is.open !== was.open || is.height !== was.height)) unchosen.delete(view)
  }
}

/** The views whose dock nobody has chosen, for who holds the docks while the simple UI is in use (./leanDocks.ts). */
export function docksNobodyChose(): AnyView[] {
  return [...unchosen]
}

/**
 * Lays docks that are no person's choice, for the same holder: `views` join the views nobody has chosen for;
 * `docks` are written as a start is, so none of it is taken for a choice; and every dock nobody chose then gets
 * its start again, as its view starts it in the interface that is in use now.
 */
export function layDocksAsNobodys(docks: Record<AnyView, DockState>, views: readonly AnyView[]): void {
  for (const view of views) unchosen.add(view)
  startingDocks = true
  try {
    useUI.setState({ dock: docks })
  } finally {
    startingDocks = false
  }
  startDocks()
}

function call(what: 'enter' | 'leave', on: { view: AnyView; parts: FactoryViewParts }): void {
  try {
    on.parts[what]?.()
  } catch (error) {
    // One view's mistake must not keep the others from opening.
    console.error(`The ${on.view} view failed to ${what}`, error)
  }
}

/**
 * What a view that was added put on the stage goes when it is left, also where its own `leave` forgot it or
 * threw: the plates it gave under its id, the spotlight and the caption. Each of the five clears its own.
 */
function clearStageOf(view: AddedView): void {
  const run = useRun.getState()
  run.setCallouts(view, [])
  run.setSpotlight(null)
  run.setCaption(null)
}

/** A view is left: its own `leave`, and for one that was added the stage as it found it. */
function leave(was: { view: AnyView; parts: FactoryViewParts }): void {
  call('leave', was)
  if (!isBuiltInView(was.view)) clearStageOf(was.view)
}

/**
 * What a view plays when it opens (docs/design/ai-factory-spec.md, 2.3 and 5.3): the part it registered, and
 * the lead when it registered none. A view that has registered nothing at all has not said yet (when the app
 * starts, its module is still loading): what is on the stage stays until it has, and the lifecycle looks again
 * when it registers.
 */
function partOf(parts: FactoryViewParts): NonNullable<FactoryViewParts['part']> {
  if (parts.part !== undefined) return parts.part
  return Object.keys(parts).length === 0 ? 'keep' : 'lead'
}

/** The stop at which a story stood when its run left the stage of a picture, for the way back to a view that shows a run. */
let placeLeft: { doc: ArchDocument; scenario: string; beat: number } | null = null

/**
 * On a drawing marked as a picture a run has no place under a view that waits for the first press of Play
 * (../../factory/picture.ts): one that stands there leaves the stage and nothing is followed, so nothing of a run
 * shows and Play starts none. The stop it stood at is kept for the way back. A run that was handed in stays, and
 * so does whatever is on the stage under a view that has not said yet.
 */
function takeRunOffAPicture(parts: FactoryViewParts): void {
  const { run, handed, beat } = useRun.getState()
  const { doc } = useDoc.getState()
  if (run === null || handed || Object.keys(parts).length === 0 || !runHasNoPlace(doc, !parts.needsRun)) return
  placeLeft = { doc, scenario: openScenario().id, beat }
  takeRunOff()
  useRun.getState().follow(null)
}

/** Asks for the run of a view that shows one as it opens, at the stop a story of this drawing was left at. */
function ensureRunWhereItWasLeft(): void {
  useRun.getState().ensure()
  const left = placeLeft
  placeLeft = null
  if (left && left.beat >= 0 && left.doc === useDoc.getState().doc && left.scenario === openScenario().id) useRun.getState().seekBeat(left.beat)
}

/** Looks at which view is open now and calls `leave` and `enter` for what changed since the last look. */
export function syncViewLifecycle(): void {
  const { appMode, factoryView } = useUI.getState()
  // A view that waits for its card (views.ts, `viewHasTab`) is never the open one once it has registered
  // without one, has taken back the card it was opened with, or its folder has ended loading with nothing
  // registered (it failed to load: `viewLoadEnded`): whoever asked for it (the address, the agent, what this
  // browser kept), Build opens instead. While its folder is still loading it has not said yet, like any view.
  // A view with no row on the list of views (one that was taken out, or an added view this browser kept and
  // nobody registered) has said all there is, unless somebody holds: then its row may still come.
  const said = viewRow(factoryView) === undefined ? !viewRowsHeld() : Object.keys(factoryViewParts(factoryView)).length > 0 || loadEnded.has(factoryView)
  const hadCard = open !== null && open.view === factoryView && open.parts.Card !== undefined
  if (appMode === 'factory' && !viewHasTab(factoryView) && (said || hadCard)) {
    useUI.getState().setFactoryView('build')
    // The store's listener has looked already where the lifecycle is started; looking again changes nothing then.
    syncViewLifecycle()
    return
  }
  const now = appMode === 'factory' ? { view: factoryView, parts: factoryViewParts(factoryView) } : null
  if (open && now && open.view === now.view && open.parts === now.parts) {
    // The same view with the same parts: only its row can be another one.
    followRowMotion(now.view)
    return
  }
  if (!open && !now) return
  const was = open
  open = now
  if (was) leave(was)
  if (now) {
    // Only when the view itself changes or comes back: parts registered anew keep the motion the person has,
    // unless the view's row names another motion than the view was given (a row that came late, or was replaced).
    if (!was || was.view !== now.view) {
      motionGiven = viewMotion(now.view)
      useRun.getState().setMotion(motionGiven)
    } else followRowMotion(now.view)
    // What the view plays. The store keeps the wish and applies it again when another scenario is taken in
    // hand and when the scenario in hand gains or loses its load, so no view has to watch for either.
    useRun.getState().wantPart(partOf(now.parts))
    call('enter', now)
    // A view that shows a run the moment it opens gets one now, when there is none. The others wait for the
    // first press of Play, and on a picture a run that stands leaves the stage.
    if (now.parts.needsRun) ensureRunWhereItWasLeft()
    else takeRunOffAPicture(now.parts)
  }
}

/**
 * Says that a view's folder has ended loading: its module was evaluated, or it failed to load
 * (src/app/factoryViews.ts tells, once a view). From then on the view has said, whatever it registered: one that
 * waits for its card and has none is not kept open for a card that will not come, and Build opens. The four
 * views that are always on the strip are not moved by it.
 */
export function viewLoadEnded(view: FactoryView): void {
  if (loadEnded.has(view)) return
  loadEnded.add(view)
  if (stop) syncViewLifecycle()
}

/**
 * The motion of the open view follows its row: a row that arrives for the view that is already the open one (a
 * kept view whose row came after the first look), or one that takes its row's place and names another motion,
 * sets the run's motion. A row that names the motion the view was given changes nothing: the motion is the
 * person's by then.
 */
function followRowMotion(view: AnyView): void {
  const motion = viewMotion(view)
  if (motion === motionGiven) return
  motionGiven = motion
  useRun.getState().setMotion(motion)
}

/**
 * Says that rows of added views may still come (the app's start reads the views a person added from where they
 * are kept): until the promise settles, either way, an added view with no row has not said yet, as a view whose
 * folder is still loading has not, and stays the open one. When it settles the lifecycle looks again: a view
 * whose row came is open and Build never was; one whose row did not come gives way to Build, and what this
 * browser keeps says Build. Call it before the lifecycle's first look (while the app starts: src/app/boot.ts).
 * With nobody holding, a view with no row gives way at once.
 */
export function holdAddedViews(until: Promise<unknown>): void {
  holdViewRows(until)
}

/** The view whose `enter` was called last and whose `leave` was not yet; null in Basic. For tests. */
export function enteredView(): AnyView | null {
  return open?.view ?? null
}

let stop: (() => void) | null = null

/** Follows the interface and the view from now on. Call once; returns a function that stops it (for tests). */
export function startViewLifecycle(): () => void {
  if (stop) return stop
  // What this browser kept of the docks when the page loaded: read before anyone can change a dock.
  unchosen = viewsNobodyChoseFor()
  const unsubscribe = useUI.subscribe((state, prev) => {
    noteChosenDocks(state.dock, prev.dock)
    if (state.appMode !== prev.appMode || state.factoryView !== prev.factoryView) syncViewLifecycle()
  })
  // A view that registers its parts, or takes them back, while it is the open one. Not in the middle of the
  // registering: a view registers while its own module is still being evaluated, and its `enter` may need
  // the rest of that module. Its dock gets its start first, so that its `enter` finds the dock as it starts.
  const unlisten = onFactoryViewsChanged(() =>
    queueMicrotask(() => {
      if (!stop) return
      startDocks()
      syncViewLifecycle()
    }),
  )
  // A row of the list of views that comes, is replaced or goes, and a hold on added views that ends: the open
  // view may have lost its row (Build opens), or gained the one it was held for.
  const unrow = onViewRowsChanged(() =>
    queueMicrotask(() => {
      if (!stop) return
      startDocks()
      syncViewLifecycle()
    }),
  )
  // A view may work the height its dock starts with out from the window: asked again when the window changes.
  const onResize = (): void => startDocks()
  if (typeof window !== 'undefined') window.addEventListener('resize', onResize)
  // After every module of the app has been evaluated, so that the views have registered their parts, and after
  // the URL's options have chosen the interface and the view for this load.
  queueMicrotask(() => {
    if (!stop) return
    startDocks()
    syncViewLifecycle()
  })
  stop = () => {
    unsubscribe()
    unlisten()
    unrow()
    if (typeof window !== 'undefined') window.removeEventListener('resize', onResize)
    if (open) leave(open)
    open = null
    motionGiven = null
    // Stopped, it is as it was before it started: what the folders said of their loading is forgotten too.
    loadEnded.clear()
    addedStarted.clear()
    stop = null
  }
  return stop
}

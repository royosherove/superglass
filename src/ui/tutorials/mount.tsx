import { lazy, Suspense, useSyncExternalStore } from 'react'
import { practiceAsked } from '../../persistence/practice'
import { useKeeping } from '../../persistence/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { doors, whyNotListed } from '../../tutorials/doors'
import { noteOffered, offerDue, readProgress } from '../../tutorials/progress'
import type { OfferKind } from '../../tutorials/progress'
import { startUnderWay, useRunning } from '../../tutorials/running'
import { Boundary } from '../Boundary'
import { factoryViewParts, onFactoryViewsChanged } from '../factory/slots'
import { welcomeDue } from '../factory/welcomeOnce'

/**
 * What the app mounts of the tutorials, and what it loads of them at the start: next to nothing. The card, the
 * ring, the list, the offer, the engine and the lessons are chunks of their own, loaded when a tutorial is first
 * asked for: by the address (`?tutorial=<id>`), by the first press of one of its doors, or where the offer of a
 * first run is due.
 */

const Layer = lazy(() => import('./TutorialLayer'))
const List = lazy(() => import('./TutorialsList'))
const Offer = lazy(() => import('./Offer'))

/* ------------------------------------------------------------------ the offer of a first run, once a page load */

/** Which offer is due in this page load; null before it is decided, with none, and once it has gone for good. */
let offer: OfferKind | null = null
/** The offer has been on the page in this page load. */
let offerShown = false
let stopWatchingEdits: (() => void) | null = null
const offerListeners = new Set<() => void>()

function offerNow(): OfferKind | null {
  return offer
}

function onOfferChanged(listener: () => void): () => void {
  offerListeners.add(listener)
  return () => offerListeners.delete(listener)
}

function setOffer(next: OfferKind | null): void {
  if (offer === next) return
  offer = next
  for (const listener of [...offerListeners]) listener()
}

/** The offer goes for good: one of its buttons, an edit of the drawing, or another diagram on the stage. */
function dismissOffer(): void {
  stopWatchingEdits?.()
  stopWatchingEdits = null
  setOffer(null)
}

/**
 * The offer is on the page: called by the card each time it is. The first time in a page load the browser
 * remembers that it was offered, `?tutorial=offer` leaves the address (a reload, and the way back from a
 * tutorial, do not bring the offer again), and from then on an edit of the drawing or another diagram on the
 * stage takes the offer away, whether or not the card is on the page at that moment. An edit is a change that
 * undo takes back.
 */
function offerAppeared(): void {
  if (offerShown || offer === null) return
  offerShown = true
  noteOffered()
  try {
    const url = new URL(window.location.href)
    if (url.searchParams.get('tutorial')?.trim() === 'offer') {
      url.searchParams.delete('tutorial')
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    }
  } catch {
    // The address is a convenience: the offer is remembered all the same.
  }
  stopWatchingEdits = useDoc.subscribe((state, prev) => {
    if (state.doc.id !== prev.doc.id || (state.past !== prev.past && state.past.length > 0)) dismissOffer()
  })
}

/**
 * Shows the offer that is due once the open view has said what it puts in its places. The app's start then
 * tells the run's store what that view plays (src/ui/factory/lifecycle.ts), and a run that is on the stage by
 * then is made anew, still: a key of Play pressed the moment the card is placed would start a run that the
 * start stops again. The card comes after the start's last step, beside the view's own card.
 */
function showOnceViewHasSaid(due: OfferKind): void {
  const said = (): boolean => Object.keys(factoryViewParts(useUI.getState().factoryView)).length > 0
  if (said()) {
    setOffer(due)
    return
  }
  const stop = onFactoryViewsChanged(() => {
    if (!said()) return
    stop()
    setOffer(due)
  })
}

/** Decides, once for this page load, whether the offer of a first run is due (`offerDue`, pure). */
function decideOffer(): void {
  const params = new URLSearchParams(window.location.search)
  const keeping = useKeeping.getState()
  const due = offerDue({
    asked: params.get('tutorial')?.trim() === 'offer',
    factory: useUI.getState().appMode === 'factory',
    start: keeping.restored ? 'own' : keeping.firstRunSample !== null ? 'firstRun' : 'other',
    // Asked only on a person's own drawing in AI factory with the interface shown, where the welcome card
    // itself asks in this same load: nothing is decided for it earlier or otherwise than it would be.
    welcome: welcomeDue,
    offered: readProgress().offered,
    quiet: params.has('sample') || params.has('doc') || params.get('ui') === '0' || params.get('present') === '1',
    scripted: navigator.webdriver === true,
  })
  if (due !== null) showOnceViewHasSaid(due)
}

/**
 * The card and the ring of the tutorial in hand, or the offer of a first run where that is due: nothing until
 * there is one. First inside the stage's overlay. The offer is AI factory's: nothing of it shows in Basic.
 */
export function TutorialLayer() {
  const on = useRunning()
  const offered = useSyncExternalStore(onOfferChanged, offerNow, () => null)
  const factory = useUI((s) => s.appMode === 'factory')
  if (on) {
    return (
      <Suspense fallback={null}>
        <Layer />
      </Suspense>
    )
  }
  if (offered === null || !factory) return null
  return (
    <Suspense fallback={null}>
      <Offer kind={offered} onAppear={offerAppeared} onGone={dismissOffer} />
    </Suspense>
  )
}

/** The list of tutorials, among the app's dialogs: loaded the first time it is opened. */
export function TutorialsDialog() {
  const open = useUI((s) => s.dialog === 'tutorials')
  if (!open) return null
  // A boundary of its own: a list that cannot be loaded must not take the app's other dialogs down with it.
  return (
    <Boundary name="Tutorials">
      <Suspense fallback={null}>
        <List />
      </Suspense>
    </Boundary>
  )
}

/** The handle for the console, the browser tests and the walk: small until `ready()` has loaded the engine. */
export interface TutorialsHandle {
  /** Every row of the table: whether it is offered, and why not. */
  doors: () => Array<{ id: string; title: string; listed: boolean; why: 'view' | 'no file' | null }>
  /** Loads the engine and every listed lesson; resolves with the whole handle, which is this same object. */
  ready: () => Promise<TutorialsHandle>
  /** The offer of a first run that is due in this page load: to a newcomer or on a person's own drawing; null with none, and once it has gone. */
  offer: () => OfferKind | null
  [more: string]: unknown
}

const handle: TutorialsHandle = {
  doors: () =>
    doors().map((door) => {
      const why = whyNotListed(door)
      return { id: door.id, title: door.title, listed: why === null, why }
    }),
  ready: async () => {
    const { wholeHandle } = await import('../../tutorials/handle')
    Object.assign(handle, await wholeHandle())
    return handle
  },
  offer: offerNow,
}

/** The task the address asks for (`&task=<n>`, 1 is the first); undefined with none, or with what is no number of a task. */
function taskAsked(): number | undefined {
  const asked = new URLSearchParams(window.location.search).get('task')
  const task = asked === null ? Number.NaN : Number(asked.trim())
  return Number.isInteger(task) && task >= 1 ? task : undefined
}

/**
 * The address asks for a tutorial: it starts. Where it names none, the stage is first set as a browser that
 * remembers nothing would start it (as a tutorial's is: the page is a practice session all the same), then one
 * sentence says so and the list opens.
 */
async function startAsked(id: string): Promise<void> {
  const { start } = await import('../../tutorials/engine')
  if (await start(id, taskAsked())) return
  if (doors().some((door) => door.id === id && whyNotListed(door) === null)) return
  const { openFresh } = await import('../../tutorials/freshStage')
  await openFresh()
  const ui = useUI.getState()
  ui.toast(`There is no tutorial called “${id}”. Choose one from the list.`, 'info')
  ui.openDialog('tutorials')
}

/*
 * After the modules of the app have been evaluated and its start-up has run (src/app/boot.ts): persistence knows
 * by then whether this page is a practice session, and the app's handle is there. Not in the gallery of the UI
 * kit, which starts no app.
 */
if (typeof window !== 'undefined' && !new URLSearchParams(window.location.search).has('kit')) {
  queueMicrotask(() => {
    const app = (window as unknown as { __arch3d?: Record<string, unknown> }).__arch3d
    if (app) app.tutorials = handle
    const asked = practiceAsked()
    // Said before a key can come: until the tutorial's first task is in hand the list stays shut (the tutorial
    // would wait behind it: no stage is set under what a person opened meanwhile), though the engine that knows
    // of an opening has not loaded yet.
    if (asked !== null) startUnderWay(startAsked(asked))
    // A practice session is offered nothing: a tutorial was asked for there.
    else decideOffer()
  })
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { onScreen, onScreenChanged } from '../../commands/screen'
import { rowName } from '../../drop/words'
import type { CameraPose, ID, SavedView } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { whenDiagramSteady } from '../../scene/diagramTransition'
import { stageView } from '../../scene/stage/viewState'
import { useDoc } from '../../store/docStore'
import { goToView } from '../../ui/inspector/views'
import { hearTheFrame } from './frameHearing'
import { HEARD_ONLY, listUnder, nameInARow, ROW_LOOK } from './listOfTheBar'
import { stageWasSent } from './openingView'
import { keyOfTheScreen, moveTheDrawing } from './readerBarActs'
import type { Walk } from './readerBarActs'
import { VIEW_WORDS } from './readerBarWords'

/**
 * The saved views of an embedded diagram for its reader, while the diagram has the whole screen: a word of the
 * bar (./readerBar.tsx) and under it a list of the saved views of the open diagram by name, in the order of the
 * drawing. A press on a name goes to that view as the app does (`goToView`), and the list marks the view that
 * was last gone to. The word is there only where the open diagram has two saved views or more, and the list is
 * read again when the reader goes inside a shape or comes out; the mark is forgotten then.
 *
 * The keys walk the views too while the frame has the whole screen (`keyOfTheScreen`, ./readerBarActs.ts), and
 * stop at the first and at the last. Where the open diagram has fewer than two saved views the arrows move the
 * drawing instead.
 *
 * Going to a view moves the camera and nothing of the drawing. Leaving the whole screen gives the small frame
 * the view that it showed before it was given the screen (`layBack`).
 */

/** A saved view as the list offers it. */
export interface ViewRow {
  view: SavedView
  name: string
}

/** The saved views in the order of the drawing. A name that shows nothing is said as the view by its number in that order. */
export const viewsToList = (views: readonly SavedView[]): ViewRow[] => views.map((view, at) => ({ view, name: rowName(view.name, `${VIEW_WORDS.unnamed} ${at + 1}`) }))

/** Whether the bar has the word: the frame has the whole screen and the open diagram has two saved views or more. */
export const viewsOffered = (hasScreen: boolean, views: readonly unknown[]): boolean => hasScreen && views.length > 1

/**
 * The place in a list of `count` views where a walk from the place `from` ends, or nothing where the walk goes
 * nowhere: past the first or the last view. Before any view was gone to, `from` is -1: one on is the first view.
 */
export function walkedTo(from: number, walk: Walk, count: number): number | undefined {
  const to = walk === 'first' ? 0 : from + walk
  return to < 0 || to >= count || (to === from && walk !== 'first') ? undefined : to
}

/** What a frame showed of a diagram. */
interface Shown {
  pose: CameraPose
  /** The stage had framed the drawing by itself, and nobody had moved it since. */
  framed: boolean
  /** The reader has gone to a saved view of the diagram since. */
  gone?: true
}

/**
 * What is kept while the frame has the whole screen: for the diagram that was open when the frame was given
 * the screen, what the small frame showed of it; for a diagram that the reader went into on the screen, where
 * it stood before they first went to a saved view of it. The first diagram has no id. Once the screen is left
 * inside a shape, what is kept of a diagram around it, where the reader went to a view, waits until they come out.
 */
interface Kept {
  /** The frame has the screen, and what the small frame showed was read. */
  begun: boolean
  /** The diagram that the small frame showed; nothing while the frame has not the screen. */
  small?: ID | null
  views: Map<ID | null, Shown>
}

/** How many pictures a view that is to be laid back waits for the stage to take the size of its frame. */
const PICTURES_TO_WAIT = 30

const openDiagram = (): ID | null => useDoc.getState().doc.openDiagramId ?? null

const showsNow = (camera: NonNullable<typeof bridge.camera>): Shown => ({ pose: camera.getPose(), framed: camera.framingIsAutomatic?.() ?? false })

/**
 * Keeps what the small frame shows of the open diagram, once for each time that the frame is given the whole
 * screen. Called when the window of the frame takes the size of the screen, which a stage hears of later:
 * the stage still shows what the small frame showed. A stage that has heard has moved a view through the lens.
 */
function keepTheSmallFrame(kept: Kept): void {
  if (kept.begun || !onScreen()) return
  const open = openDiagram()
  Object.assign(kept, { begun: true, small: open })
  if (bridge.camera) kept.views.set(open, showsNow(bridge.camera))
}

/**
 * Keeps, before a word of the bar sends the camera somewhere in the open diagram, that the reader went there.
 * Answers whether there is a stage to move. A view of the diagram that the small frame showed is laid back
 * later: the opening view of the drawing is told that the view on the stage is not of the reader's placing.
 */
function keepBeforeGoing({ views, small }: Kept): boolean {
  const [camera, open] = [bridge.camera, openDiagram()]
  if (!camera) return false
  views.set(open, { ...(views.get(open) ?? showsNow(camera)), gone: true })
  if (open === small) stageWasSent(window, true)
  return true
}

/** Goes to a saved view of the open diagram as the app does, and keeps that the reader went to one. Answers whether there was a stage to move. */
function goTo(view: SavedView, kept: Kept): boolean {
  if (!keepBeforeGoing(kept)) return false
  void goToView(view)
  return true
}

/** Whether the stage has taken the size of its frame, whose whole window is the stage. */
const stageFills = ({ innerWidth, innerHeight }: Window): boolean => stageView.width === innerWidth && stageView.height === innerHeight

/**
 * Lays a kept view back as it was shown, without a flight, once the frame has left the whole screen and its
 * stage has taken the size of the frame again: a stage that hears of a new size moves a view through the lens,
 * so a view that was laid before would not stay. The stage is looked at for `PICTURES_TO_WAIT` pictures and
 * the view is laid then at the latest. A drawing that the stage had framed by itself is framed by the stage
 * again, which then frames it for every size as before. A frame that has the screen again keeps what it shows.
 */
function layBack(shown: Shown, frame: Window, pictures = PICTURES_TO_WAIT): void {
  if (onScreen()) return
  if (pictures > 0 && !stageFills(frame)) return void frame.requestAnimationFrame(() => layBack(shown, frame, pictures - 1))
  void goToView({ id: '', name: '', pose: shown.pose }, { animate: false }).then(() => shown.framed && bridge.camera?.fit('all', { animate: false }))
}

/** The word of the bar and its list, as the bar draws them. */
interface ViewsOfTheBar {
  /** Whether the bar has the word (`viewsOffered`). */
  offered: boolean
  /** The open list, to be drawn right after the word; null while it is closed. */
  list: ReactElement | null
  /** The line that says the view gone to, for a reader who hears the page: to be drawn beside the word. */
  said: ReactElement
  /** Opens the list, or closes it. */
  turn: () => void
  /** Closes the list. */
  close: () => void
  /** For another word of the bar that sends the camera (./nameFinder.tsx), before it does: `keepBeforeGoing`. */
  keep: () => boolean
}

/**
 * The saved views for the bar of a reader whose frame has the whole screen or has not. When the reader goes
 * into a diagram or out of one, the view that they went to is no longer marked. When the frame leaves the
 * whole screen, by whoever's doing, the list closes, the mark goes, and where the reader went to a view of the
 * open diagram the small frame shows what it showed before.
 */
export function useViewsOfTheBar(hasScreen: boolean): ViewsOfTheBar {
  const views = useDoc((held) => held.doc.views)
  const rows = useMemo(() => viewsToList(views), [views])
  const open = useDoc((held) => held.doc.openDiagramId ?? null)
  const [asked, ask] = useState(false)
  /** The view that was last gone to in the open diagram: forgotten at the next picture of another diagram. */
  const [gone, goneTo] = useState<ID | null>(null)
  const [marked, markIn] = useState(open)
  if (marked !== open) {
    markIn(open)
    goneTo(null)
  }
  const [kept] = useState<Kept>(() => ({ begun: false, views: new Map() }))
  const go = useCallback(({ view }: ViewRow): void => void (goTo(view, kept) && goneTo(view.id)), [kept])
  const keep = useCallback((): boolean => keepBeforeGoing(kept), [kept])
  useEffect(() => {
    const keep = (): void => keepTheSmallFrame(kept)
    // The window has the size of the screen before the stage hears of it, and before the page is told of the screen.
    window.addEventListener('resize', keep, true)
    const unchanged = onScreenChanged(() => {
      if (onScreen()) return keep()
      ask(false)
      goneTo(null)
      const open = openDiagram()
      const held = kept.views.get(open)
      const around = [...kept.views].filter(([of, shown]) => of !== open && shown.gone)
      Object.assign(kept, { begun: false, small: undefined, views: new Map(around) })
      stageWasSent(window, false)
      if (held?.gone) layBack(held, window)
    })
    return () => {
      window.removeEventListener('resize', keep, true)
      unchanged()
    }
  }, [kept])
  // Inside a shape or outside again, the stage shows a view of another diagram: one that the app laid. A reader
  // who comes out in the small frame meets the diagram as the small frame showed it, once the stage is at rest.
  useEffect(() => {
    stageWasSent(window, false)
    const held = kept.views.get(open)
    if (onScreen() || !held) return
    kept.views.delete(open)
    void whenDiagramSteady().then(() => layBack(held, window))
  }, [open, kept])
  const at = rows.findIndex(({ view }) => view.id === gone)
  useLayoutEffect(() => {
    if (!hasScreen) return
    return hearTheFrame(window, {
      key: (pressed) => {
        const asks = keyOfTheScreen(pressed, rows.length)
        if (!asks) return
        pressed.preventDefault()
        if ('move' in asks) return moveTheDrawing(asks.move)
        const to = walkedTo(at, asks.walk, rows.length)
        if (to !== undefined) go(rows[to])
      },
    })
  }, [hasScreen, rows, at, go])
  const offered = viewsOffered(hasScreen, rows)
  return {
    offered,
    list: offered && asked ? listOf(rows, at, go) : null,
    said: (
      <span aria-live="polite" style={HEARD_ONLY}>
        {rows[at]?.name}
      </span>
    ),
    turn: () => ask((was) => !was),
    close: () => ask(false),
    keep,
  }
}

/** A row of the list holds its view from side to side. */
const ITEM: CSSProperties = { flex: 'none', display: 'flex', flexDirection: 'column' }
/** The view that was last gone to. */
const GONE_TO: CSSProperties = { color: 'HighlightText', background: 'Highlight' }

/** The open list, with the view at the place `at` marked; the marked view is kept in sight. */
function listOf(rows: readonly ViewRow[], at: number, go: (row: ViewRow) => void): ReactElement {
  return listUnder(
    'views',
    rows.map((row, place) => (
      <div key={place} role="listitem" style={ITEM}>
        <button
          type="button"
          aria-current={place === at || undefined}
          title={row.name}
          style={place === at ? { ...ROW_LOOK, ...GONE_TO } : ROW_LOOK}
          ref={place === at ? (marked) => marked?.scrollIntoView?.({ block: 'nearest' }) : undefined}
          onClick={() => go(row)}
        >
          {nameInARow(row.name)}
        </button>
      </div>
    )),
    undefined,
    'list',
  )
}

import { useRun } from '../factory'
import { ensureForAWhile, runInternals } from '../factory/runStore'
import { storyHoldsStage } from '../factory/playback'
import { laySlideLight } from '../factory/slideLight'
import type { SlideLight } from '../factory/slideLight'
import type { RoutedEdge } from '../geometry/routeTypes'
import { diagramDepth, isInsideSubDiagram, openDiagramName } from '../model/diagrams'
import { zoneOfNode } from '../model/factory'
import { startViewOf } from '../model/startView'
import type { ArchDocument, CameraPose, ID, SavedView } from '../model/types'
import { bridge, stageOnPage, worldToScreen } from '../scene/bridge'
import { useSim } from '../sim/simStore'
import { useDoc } from '../store/docStore'
import { shapesShownIn } from '../store/selectors'
import { useUI } from '../store/uiStore'
import { screenBounds, selectionWorldPoints } from '../ui/inspector/anchor'
import { goToView } from '../ui/inspector/views'
import { inFactory } from './interface'
import { OUT_OF_DIAGRAM, savedViewPlace } from './presentIds'
import { onCommandRan, runCommand } from './registry'
import { wholeOnSlide } from './slideWhole'
import type { ShapeOnSlide } from './slideWhole'
import { sameSize, stageAtItsSize, stageBackAt } from './stageSize'
import type { StageSize } from './stageSize'

/**
 * What a slide is while presenting, where the right button of the pointer goes on to the next
 * slide: ONE rule, with one maker for each interface. The clicker's keys, the right click and the
 * line that comes with the pointer (./present.ts, src/ui/modes/ModeNote.tsx) all ask `slidesNow()` and know
 * nothing of a run or of a saved view.
 *
 * AI FACTORY: a slide is a STEP of the run on the stage. Where a run goes in time (Simulate, Observe,
 * Bottleneck) nothing is counted and "next" is the next thing that happens. The drawing's saved views are not
 * slides there.
 *
 * BASIC: a slide is a SAVED VIEW of the diagram on the stage, in the list's order, the start view first. The
 * view in hand is kept here, one for each diagram that was presented, so that out of a shape's diagram the
 * slide is the one it was. "Go to saved view 3" (Alt+3) takes that view in hand: the slide in hand is the view on
 * the stage. With the spotlight on, the shapes that the view in hand shows whole stand out and the rest steps
 * back a little (`readSlide`): read once, when the camera has arrived on the view.
 *
 * WHAT PRESENTING TAKES IT GIVES BACK when it ends: in AI factory the camera's hold, and a stage with no run where
 * presenting made the first one; in Basic the data flow,
 * which plays again if it played and the presenter left it alone, and the view the stage showed before the first
 * slide, where the diagram it was read on is still the one on the stage.
 *
 * THE LAST SLIDE HOLDS in both: "next" goes nowhere there and says so (`onLastSlideHeld`).
 *
 * "BACK" GOES OUT FIRST in both: out of a diagram a person went into by a shape's chip, before the slide before.
 * In AI factory the step in hand stays; in Basic the views of the diagram inside are walked back first.
 */
export interface Slides {
  /** What a slide is called in this interface, or by the maker a seat registered (`registerSlides`: a phase of the drawing). */
  word: 'step' | 'view' | 'phase'
  /** How many there are; 0 where nothing is counted (a run that goes in time, a diagram with no saved view). */
  count: number
  /** The one in hand, counted from 1; 0 where none is (before the first step, a diagram as it opens). */
  at: number
  /** What the one in hand is called, where slides have names of their own (a saved view's). */
  name?: string
  /** One short fact of the one in hand, said after its name (a phase's number). */
  fact?: string
  /** The diagram inside a shape that is on the stage, by the name the breadcrumbs give it. */
  inside?: string
  /** False where "back" has nowhere to go. */
  canGoBack: boolean
  /** True where there is no slide at all: a run that is worked out and has no step, a diagram with no saved view. */
  empty: boolean
  /** False on the last slide, and where there is none. */
  canGoOn: boolean
  /** Goes to the next slide. False where it is the last: nothing moved. */
  next: () => boolean
  back: () => void
  first: () => void
  /** Goes to the slide of that number, counted from 1. False where there is none, and where nothing is counted: nothing moved. */
  to: (place: number) => boolean
}

/** What makes the slides of one interface, and what presenting asks of it when it starts. */
export interface Maker {
  /** What plays by itself pauses: the first thing presenting does, where the interface has such a thing. */
  rest?: () => void
  /**
   * The last thing presenting does as it starts: the first slide is made ready. `screenAnswered` resolves once
   * the browser has given or refused the whole screen: until then the stage may still change its size.
   */
  begin: (screenAnswered: Promise<unknown>) => void
  /** Presenting is over: what `begin` took is given back, where the interface has such a thing. */
  end?: () => void
  now: () => Slides
}

function insideOf(doc: ArchDocument): string | undefined {
  return isInsideSubDiagram(doc) ? openDiagramName(doc) : undefined
}

/** The diagram on the stage, by its id ('' for the top one). */
export const diagramOf = (doc: ArchDocument): ID => doc.openDiagramId ?? ''

/* -------------------------------------------------------------------- who listens */

type Listener = () => void

function teller(): { tell: Listener; listen: (listener: Listener) => () => void } {
  const listeners = new Set<Listener>()
  return {
    tell: () => listeners.forEach((listener) => listener()),
    listen: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

const inHandChanged = teller()
const lastHeld = teller()

/** Tells when the slide in hand changed where no store says so: Basic's view in hand is kept in this file. */
export const onSlideInHandChanged = inHandChanged.listen

/** For a registered maker whose slide in hand is kept where the listeners do not hear it (the phases' closing slide: src/ui/phases/walk.ts). */
export const slideInHandChanged = inHandChanged.tell

/** Tells when "next" was asked on the last slide: it went nowhere, and whoever shows the slides says so. */
export const onLastSlideHeld = lastHeld.listen

/* ---------------------------------------------------------- AI factory: the steps */

/** The diagrams a person went into while presenting (a shape's chip), by id: what the story opened is not among them. */
const wentInto = new Set<ID>()

/*
 * Tells a person's way into a diagram from the story's own: the stage changes diagram while presenting, and the
 * playback says whether that is its doing.
 */
useDoc.subscribe(({ doc }, { doc: before }) => {
  if (diagramOf(doc) === diagramOf(before) || !useUI.getState().presenting || !inFactory()) return
  if (storyHoldsStage()) wentInto.delete(diagramOf(doc))
  else if (doc.id === before.id && diagramDepth(doc) > diagramDepth(before)) wentInto.add(diagramOf(doc))
})

/**
 * True while the stage is inside a diagram a person went into while presenting, which the story does not hold:
 * "back" leaves it before it steps back, and the shape that way out leaves selected is
 * not a story's doing (./presentPointer.ts).
 */
export function insideByAPerson(): boolean {
  return wentInto.has(diagramOf(useDoc.getState().doc)) && !storyHoldsStage()
}

/** Whether the camera was held on the step before presenting took its hold; null while nobody presents steps. */
let heldBefore: boolean | null = null
/** Puts the stage's run back as presenting found it (the run store's own deed, `ensureForAWhile`); null while nobody presents steps. */
let giveRunBack: (() => void) | null = null

const steps: Maker = {
  rest: () => useRun.getState().pause(),
  /** Where no run has been made yet (Build, before the first Play) the first one is made, and the camera is held on the step (6.7). */
  begin: () => {
    wentInto.clear()
    heldBefore = useRun.getState().cameraHeld
    giveRunBack = ensureForAWhile()
    useRun.getState().holdCamera(true)
  },
  /**
   * The hold is given back as it was: whoever never held the camera does not find the view following the step
   * afterwards. And a stage that had no run has none again and asks for none, where its view is still the one on
   * the stage (the run store says where): Build is as it was found, for the drawing on it and for the one that is
   * opened next, its short bar and the stage's "Full screen" and "Present" beside it (src/ui/modes).
   */
  end: () => {
    if (heldBefore !== null) useRun.getState().holdCamera(heldBefore)
    heldBefore = null
    giveRunBack?.()
    giveRunBack = null
  },
  now: () => {
    const run = useRun.getState()
    const counted = run.motion === 'beats'
    const count = counted ? run.beats : 0
    const at = counted ? run.beat + 1 : 0
    const last = count > 0 && at >= count
    const empty = counted && run.status === 'ready' && count === 0
    const goesOn = !last && !empty
    /** Whoever panned is back on the story with the next slide: every move takes the camera's hold again. */
    const move = (step: () => void) => {
      step()
      useRun.getState().holdCamera(true)
    }
    const { doc } = useDoc.getState()
    /** A diagram a person went into is left before a step back, and the step in hand stays. */
    const outFirst = insideByAPerson()
    return {
      word: 'step',
      count,
      at,
      inside: insideOf(doc),
      canGoBack: outFirst || (counted ? at > 0 : run.time > 0),
      empty,
      canGoOn: goesOn,
      // The store's own step turns from the last to the first with no word: asked before it is called.
      next: () => {
        if (goesOn) move(run.stepForward)
        return goesOn
      },
      back: () => {
        if (outFirst) void runCommand(OUT_OF_DIAGRAM)
        else move(run.stepBack)
      },
      first: () => move(run.restart),
      to: (place) => {
        const there = counted && Number.isInteger(place) && place >= 1 && place <= count
        if (there) move(() => run.seekBeat(place - 1))
        return there
      },
    }
  },
}

/* --------------------------------------------------------- Basic: the saved views */

/** The view in hand of each diagram presented so far, by the diagram's id. */
const inHand = new Map<ID, ID>()

/**
 * True while presenting owes Basic's data flow a "play": it played when presenting paused it, and nobody has
 * played or paused it since. The presenter's own key of Play (./presentKeys.ts) ends the debt: what they started or stopped
 * before the room is left as they left it.
 */
let flowOwed = false
/** Ends the watch on the flow that tells a play or a pause made while presenting. */
let stopWatchingFlow = () => {}

/**
 * What the stage showed at one moment: the camera and where it stood, how large the stage was (null where its
 * size is not known), and the drawing and the diagram of it that the camera stood on.
 */
interface Showing {
  camera: NonNullable<typeof bridge.camera>
  pose: CameraPose
  size: StageSize | null
  drawing: ID
  diagram: ID
}

/** What the stage showed when presenting began, until presenting ends; null where no camera is up. */
let cameFrom: Showing | null = null
/** What presenting that has ended still owes the stage: its camera is waiting to go there. */
let owed: Showing | null = null

/** The saved views in the order they are shown: the list's own, the start view first wherever it stands. */
function inOrder(views: readonly SavedView[]): SavedView[] {
  const start = startViewOf(views)
  return start ? [start, ...views.filter((view) => view !== start)] : [...views]
}

function viewInHand(): SavedView | undefined {
  const { doc } = useDoc.getState()
  return doc.views.find((view) => view.id === inHand.get(diagramOf(doc)))
}

function takeInHand(doc: ArchDocument, view: SavedView): void {
  inHand.set(diagramOf(doc), view.id)
  // What stood out was the slide before's: the whole drawing stands until this one is read.
  lightSlide(null)
  inHandChanged.tell()
}

/**
 * Lays what stands out on the slide in hand, or takes it off (null), and asks the scene for the one frame that
 * draws the change, as a turn of the spotlight does (the run store's touch, which a scene that is not up bears):
 * the stage may be at rest.
 */
function lightSlide(light: SlideLight | null): void {
  if (laySlideLight(light)) runInternals.touch()
}

/** A shape alone is asked about: no route of a connector is needed. */
const NO_ROUTES: ReadonlyMap<ID, RoutedEdge> = new Map()

/**
 * The shapes on the stage (on a shown layer that is not set aside, among what "Show only" shows), each as the
 * camera shows it at this moment: the box of its corners and of the name under it on the page, and how many of
 * those corners the camera answered. One behind the camera is not answered and is left out of the box.
 */
function shapesAsShown(doc: ArchDocument): ShapeOnSlide[] {
  const { asideLayerIds, shownNodeIds } = useUI.getState()
  const shapes: ShapeOnSlide[] = []
  for (const id of shapesShownIn(doc, shownNodeIds)) {
    const node = doc.nodes[id]
    if (asideLayerIds.includes(node.layerId)) continue
    const corners = selectionWorldPoints(doc, [id], [], NO_ROUTES)
    let answered = 0
    const box = screenBounds(corners, (corner) => {
      const at = worldToScreen(corner)
      if (at && !at.behind && Number.isFinite(at.x) && Number.isFinite(at.y)) answered++
      return at
    })
    shapes.push({ id, box, asked: corners.length, answered, zone: zoneOfNode(doc, node)?.id ?? null })
  }
  return shapes
}

/**
 * Reads what the slide in hand is about (./slideWhole.ts) off the camera as it stands, and lays it: ONCE a
 * slide, when the camera has arrived on the view, or at once where the camera stands on it already (a view saved
 * before the room). The set is the slide's, not the camera's: whoever pans afterwards keeps it until the next
 * slide. Nothing is laid for slides that are not saved views (a walk of phases), nor while a trip is under way.
 */
function readSlide(): void {
  // Asked last: a scene that is not up yet, or a stand-in of one with no canvas, has no stage to read a slide off.
  const stage = began === views && trip === null && viewInHand() && bridge.root?.gl ? stageOnPage() : null
  const { doc } = useDoc.getState()
  if (!stage) {
    lightSlide(null)
    return
  }
  const corner = stage.toPage(0, 0)
  const frame = { left: corner.x, top: corner.y, right: corner.x + stage.width, bottom: corner.y + stage.height }
  const connectors = Object.values(doc.edges).map((edge) => ({ id: edge.id, from: edge.source.nodeId, to: edge.target.nodeId }))
  lightSlide(wholeOnSlide(shapesAsShown(doc), frame, connectors))
}

/** The camera's one trip that is under way: a trip to a saved view cannot be called off (`goToView`). */
let trip: Promise<unknown> | null = null
/** False from the start of presenting until the stage has the size it presents at: no trip is made before. */
let stageHasItsSize = true
/** The camera was asked for while it could not go (a trip under way, a stage still coming to its size): it goes when it can. */
let askedMeanwhile = false
/** Which start of presenting is the last one: an earlier one's wait for the stage opens nothing. */
let starts = 0

/**
 * Sends the camera to the view in hand, for as long as presenting lasts. While a trip is under way nothing is
 * asked: when it ends the camera goes to the view that is in hand THEN, so a later "next" is never overtaken
 * by an earlier one. Nothing is asked either while the stage is still coming to its size as presenting starts:
 * the view that is in hand once it has is laid then, in ONE trip. While the camera is on its way nothing stands
 * out; when it has arrived, with no later slide asked meanwhile, the scene draws it there and the slide is read
 * in the frame after, off the camera that was drawn.
 */
function travel(): void {
  const to = viewInHand()
  if (!to || !useUI.getState().presenting) return
  if (trip !== null || !stageHasItsSize) {
    askedMeanwhile = true
    return
  }
  askedMeanwhile = false
  lightSlide(null)
  const arrived = (went: boolean) => {
    trip = null
    if (askedMeanwhile) travel()
    else if (went) {
      runInternals.touch()
      requestAnimationFrame(readSlide)
    }
  }
  trip = goToView(to).then(arrived, () => arrived(false))
}

/** How far the camera may be off a saved view, in the drawing's units and in zoom, and still stand on it. */
const ON_VIEW = { distance: 0.5, zoom: 0.01 }

function apart(a: CameraPose['position'], b: CameraPose['position']): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

/**
 * True while the camera is the slides' own: on its way to the view in hand, or at rest on it. A camera that a
 * person placed since (a drag, the wheel, Alt+1 to Alt+9) is theirs until the next slide.
 */
function cameraOnSlide(): boolean {
  if (trip !== null) return true
  const to = viewInHand()?.pose
  const now = bridge.camera?.getPose()
  if (!to || !now || now.projection !== to.projection) return false
  return apart(now.position, to.position) < ON_VIEW.distance && apart(now.target, to.target) < ON_VIEW.distance && Math.abs(now.zoom - to.zoom) < ON_VIEW.zoom
}

function showingNow(): Showing | null {
  const camera = bridge.camera
  const { doc } = useDoc.getState()
  return camera ? { camera, pose: camera.getPose(), size: bridge.store?.getState().size ?? null, drawing: doc.id, diagram: diagramOf(doc) } : null
}

/**
 * Whether what was shown then can be shown again: the same scene has the same diagram of the same drawing on the
 * stage. A pose is read on one diagram and means nothing on another, which may lie elsewhere altogether.
 */
function stillOnStage(then: Showing): boolean {
  const { doc } = useDoc.getState()
  return bridge.camera === then.camera && doc.id === then.drawing && diagramOf(doc) === then.diagram
}

/**
 * A saved view is laid for the stage as large as it is when the camera is asked (the rig reads a pose against
 * the stage's height), and the stage may change size while presenting lasts (a window is resized, the whole
 * screen is left for the window). So the camera is sent to the view in hand again when the stage has changed
 * size, a frame later, once the rig has measured it: a slide is the same picture at every size. Only a camera
 * that is still the slides' own is sent: where a person placed it, it stays until the next slide (asked as
 * the size changes, before the rig answers the new size with a move of its own).
 */
function followStageSize(): void {
  /** A frame is asked for already in which the view is laid again: a second change of size asks for no second trip. */
  let layAgain = false
  const stopSize = bridge.store?.subscribe((stage, before) => {
    if (sameSize(stage.size, before.size) || layAgain || !cameraOnSlide()) return
    layAgain = true
    requestAnimationFrame(() => {
      layAgain = false
      travel()
    })
  })
  if (!stopSize) return
  const stopUI = useUI.subscribe((ui) => {
    if (ui.presenting) return
    stopSize()
    stopUI()
  })
}

/**
 * Presenting is over: the stage shows again what it showed when presenting began, flat or 3D as it was, so that
 * a camera a person placed and never saved is not lost to the first slide. That view is kept as a saved view
 * keeps one (the camera's pose) and the camera goes there as it goes to a slide: after the trip that is under
 * way, and once the stage is as large again as it was then (the interface is back, the whole screen is left),
 * since a pose is laid for the stage as large as it is when the camera is asked. Where presenting ends on another
 * diagram (a person went inside a shape by its chip and ended there) nothing is given back: the camera stays
 * where the person is.
 */
async function giveViewBack(before: Showing): Promise<void> {
  owed = before
  const mine = starts
  await Promise.all([trip, stageBackAt(before.size)])
  // Presenting began again meanwhile: that time took what is owed, and gives it back at its own end.
  if (mine !== starts) return
  if (stillOnStage(before)) await goToView({ id: '', name: '', pose: before.pose })
  // Owed until the camera has arrived: presenting that begins while it is on its way takes the view, not a camera in flight.
  if (mine === starts) owed = null
}

const views: Maker = {
  /** Basic's data flow pauses where it plays, as a run does in AI factory; from then on it is watched for the presenter's own play or pause. */
  rest: () => {
    const flow = useSim.getState()
    stopWatchingFlow()
    flowOwed = flow.playing
    if (!flowOwed) return
    flow.pause()
    stopWatchingFlow = useSim.subscribe((now, before) => {
      if (now.playing !== before.playing) flowOwed = false
    })
  },
  /** The first view is in hand at once; the camera makes its ONE trip there when the stage has its size. */
  begin: (screenAnswered) => {
    const mine = ++starts
    cameFrom = owed ?? showingNow()
    owed = null
    stageHasItsSize = false
    askedMeanwhile = false
    inHand.clear()
    views.now().first()
    followStageSize()
    void stageAtItsSize(screenAnswered).then(() => {
      if (mine !== starts) return
      stageHasItsSize = true
      if (askedMeanwhile) travel()
    })
  },
  /** The flow plays again where that is owed (not in the other interface, which has none), and the view that was there comes back. */
  end: () => {
    stopWatchingFlow()
    if (flowOwed && !inFactory()) useSim.getState().play()
    flowOwed = false
    if (cameFrom) void giveViewBack(cameFrom)
    cameFrom = null
    lightSlide(null)
  },
  now: () => {
    const { doc } = useDoc.getState()
    const shown = inOrder(doc.views)
    const at = shown.findIndex((view) => view.id === inHand.get(diagramOf(doc))) + 1
    const held: SavedView | undefined = shown[at - 1]
    const inside = insideOf(doc)
    /** Takes the view in hand at once, so that what is said of it is true at once; the camera follows. */
    const goTo = (place: number): boolean => {
      const view: SavedView | undefined = shown[place - 1]
      if (!view) return false
      takeInHand(doc, view)
      travel()
      return true
    }
    return {
      word: 'view',
      count: shown.length,
      at,
      name: held?.name,
      inside,
      canGoBack: at > 1 || inside !== undefined,
      empty: shown.length === 0,
      canGoOn: at < shown.length,
      next: () => goTo(at + 1),
      // Inside a shape's diagram, with no view before the one in hand: out, to the slide it was there.
      back: () => void (goTo(at - 1) || (inside !== undefined && runCommand(OUT_OF_DIAGRAM))),
      first: () => void goTo(1),
      to: goTo,
    }
  },
}

/**
 * Lays a view that was just saved after the slide in hand, in the drawing's own list, whose order the slides
 * and Alt+1 to Alt+9 go by: "back" is then where the person was and "next" where they were going. With no
 * slide in hand, and on the last one, the end of the list is its place already. No step of its own to undo:
 * undoing the save takes the view away from wherever it stands.
 */
function layAfterSlideInHand(made: SavedView, before: readonly SavedView[]): void {
  const shown = inOrder(before)
  const held = shown.findIndex((view) => view.id === inHand.get(diagramOf(useDoc.getState().doc)))
  const next: SavedView | undefined = held < 0 ? undefined : shown[held + 1]
  if (!next) return
  useDoc.getState().apply(
    (draft) => {
      const [view] = draft.views.splice(draft.views.findIndex((other) => other.id === made.id), 1)
      draft.views.splice(draft.views.findIndex((other) => other.id === next.id), 0, view)
    },
    { history: false },
  )
}

/**
 * The view in hand is in the drawing no more (Undo took back a view that was saved before the room): the slide
 * before it is in hand again, the one it was made from, and the camera goes back there, so that the line never
 * names a view that is gone. With none before it, the one that followed.
 */
function backFromLostView(doc: ArchDocument, before: readonly SavedView[]): void {
  const lost = inHand.get(diagramOf(doc))
  if (lost === undefined || doc.views.some((view) => view.id === lost)) return
  const shown = inOrder(before)
  const at = shown.findIndex((view) => view.id === lost)
  const nearest = [...shown.slice(0, at).reverse(), ...shown.slice(at + 1)]
  const still = nearest.find((view) => doc.views.some((left) => left.id === view.id))
  if (still) {
    takeInHand(doc, still)
    travel()
  } else {
    inHand.delete(diagramOf(doc))
    lightSlide(null)
    inHandChanged.tell()
  }
}

/*
 * The views of the diagram on the stage changed while Basic presents. A view saved then is a slide at once, the
 * one after the slide that was in hand, and the one in hand from then on: the camera stands on it (told by the
 * one view the diagram has more than a moment ago), so it is read at once. And a view in hand that is gone hands
 * on to its neighbour.
 */
useDoc.subscribe(({ doc }, { doc: before }) => {
  if (doc.views === before.views || !useUI.getState().presenting || inFactory()) return
  if (doc.id !== before.id || diagramOf(doc) !== diagramOf(before)) return
  const made = doc.views.filter((view) => !before.views.some((was) => was.id === view.id))
  if (made.length === 1 && doc.views.length === before.views.length + 1) {
    layAfterSlideInHand(made[0], before.views)
    takeInHand(doc, made[0])
    readSlide()
  } else backFromLostView(doc, before.views)
})

/* Another diagram or another drawing came onto the stage: what stood out was of the one that left. */
useDoc.subscribe(({ doc }, { doc: before }) => {
  if (doc.id !== before.id || diagramOf(doc) !== diagramOf(before)) lightSlide(null)
})

/*
 * The camera was sent to a saved view by that view's own command while Basic presents (Alt+1 to Alt+9, the key
 * "Save this view" teaches): that view is the slide in hand from then on. So the line names the view that is
 * on the stage, and "next" goes on from it, as in every slide viewer.
 */
onCommandRan((id) => {
  const place = savedViewPlace(id)
  if (place === undefined || !useUI.getState().presenting || inFactory()) return
  const { doc } = useDoc.getState()
  const view: SavedView | undefined = doc.views[place - 1]
  if (view) takeInHand(doc, view)
})

/* ------------------------------------------------------------------- the one rule */

/** The maker a seat registered for a stage of its own, and when it makes the slides (the phases' walk before a room: src/ui/phases/walk.ts). */
let registered: { when: () => boolean; maker: Maker } | null = null

/** Registers one maker that is asked before the interface's own: it makes the slides while `when` says so. */
export function registerSlides(when: () => boolean, maker: Maker): void {
  registered = { when, maker }
}

function maker(): Maker {
  if (registered?.when()) return registered.maker
  return inFactory() ? steps : views
}

/** The maker of this time of presenting, from `beginSlides` until `endSlides`. */
let began: Maker | null = null

/** The slides of the interface and the diagram that are on the stage at this moment. */
export function slidesNow(): Slides {
  return maker().now()
}

/** What plays by itself pauses before presenting takes the stage. */
export function restBeforeSlides(): void {
  maker().rest?.()
}

/**
 * Presenting has started: the first slide is made ready (AI factory's first run and its hold; Basic's first view,
 * laid once the stage has the size it presents at). `screenAnswered` resolves when the browser has given or
 * refused the whole screen.
 */
export function beginSlides(screenAnswered: Promise<unknown>): void {
  began = maker()
  began.begin(screenAnswered)
}

/** Presenting is over: the maker that began gives back what it took, whichever interface is on the stage by now. */
export function endSlides(): void {
  began?.end?.()
  began = null
}

/** The next slide; on the last it goes nowhere, and whoever shows the slides is told (`onLastSlideHeld`). */
export function nextSlide(): void {
  if (!slidesNow().next()) lastHeld.tell()
}

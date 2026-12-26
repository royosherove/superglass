import type * as THREE from 'three'
import { Vector3 } from 'three'
import { useRun } from '../../factory/runStore'
import { rightDragDoes } from '../../pointer/gestures'
import type { CameraPose, ID, Projection, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { diagramAsDrawn } from './drawn'
import { useUI } from '../../store/uiStore'
import type { ViewMode, ViewPreset } from '../../store/uiStore'
import { useTutorial } from '../../tutorials/store'
import { gesturesInUse } from '../../ui/settings/choices'
import { onLayerNamesChange } from '../../ui/settings/layerNameChoices'
import { onSheetFitChange } from '../../ui/settings/sheetFitChoices'
import { bridge, stageOnPage } from '../bridge'
import type { CameraApi, FitOptions } from '../bridge'
import { groundLevel } from './bounds'
import { BAR_ROOM, DURATION, FOV_DEG, FREE_SETTLE, FREE_SETTLE_RESIZED, FREE_STEP, FREE_WATCH, FULL_TAN, ISO_AZIMUTH, ISO_POLAR, MAX_POLAR } from './constants'
import { noteFraming, noteWheelTurn } from './framings'
import { fitInRoom } from './fitNow'
import { cardOnBasic, cubeCornerOf, freeOf, legendCornerOf, legendNowOf } from './freeNow'
import { samePart } from './freePart'
import { attachInput } from './input'
import type { InputHost } from './input'
import { clamp, cloneView, easeOut, fitRoom, isTopDown, poseToView, scaleNoCloser, viewBasis, viewProjector, viewToPose, wrapAngle } from './math'
import type { Framing, Placement, StagePart, View, Viewport } from './math'
import { viewDrawn } from '../interaction/viewAtHand'
import { withoutCut } from '../layerDive'
import type { ZoomDirection } from '../layerDive'
import { ARRIVE_MS } from '../liveChanges'
import { cleanStart, driveDive, exportBegan, exportEnded, forgetDive, keptViewBegan, keptViewHome, keptViewLetGo, noteZoom } from './rig/dive'
import { focusUnderPointer, keepFocusOnContent } from './rig/focus'
import { arrivedNodes, frameContent, shapesOnStage, sizeOnWholeStage, stackChanged, viewHoldsNodes } from './rig/framing'
import type { FitSubject, FramingOptions } from './rig/framing'
import { cameraHand, closestByItself, firstOnStage, followFor, framesForCapture, framingByItself, framingUnasked, holdsPose, leftByHandHere, looksAs, sizeOnItsWay } from './rig/hand'
import type { CameraHand, Follow, LeftAsk, Unasked } from './rig/hand'
import { InputGate } from './rig/InputGate'
import { Motion } from './rig/Motion'
import { inSight, leastMove, leastMoveForArrivals, leastMoveInto, roomToKeepIn, sameEye, scaleOnGround, shapesToKeep, takenCorners } from './rig/keep'
import { kindFor, RigCamera } from './rig/RigCamera'
import type { RigParts } from './rig/RigCamera'
import { homeIsAPlace, mayKeepView, owedAtHome, readoutAtGoal, standsAt, wayHome } from './rig/viewKept'
import type { BesideLegend, FramingMemory, Keeper, WayHome } from './rig/viewKept'
import { limitScale, WheelGlide } from './rig/zoom'
import { ZoomReadout } from './rig/ZoomReadout'
import { configureControls } from './StageControls'
import type { DragKind, StageControls } from './StageControls'
import { stageView } from './viewState'

/**
 * The camera rig: decides where the camera should be, and when.
 *
 * It behaves like a whiteboard in the 2D view (straight down, parallel, pan and zoom only) and like a 3D viewport
 * in the 3D view (orbit, a lens or a parallel projection). It owns the mode and projection, answers `bridge.camera`,
 * reacts to the stores, and turns pointer input into camera moves.
 *
 * The pieces it directs:
 *   rig/RigCamera   the two cameras + camera-controls, read and written as a `View`
 *   rig/Motion      blends from one view to another (every programmatic move)
 *   rig/zoom        zoom about the pointer, and the glide that smooths the wheel
 *   rig/focus       keeps the orbit point on the diagram
 *   rig/dive        fades the layers the user zooms down through (the rules live in scene/layerDive.ts)
 *   rig/aim         what a zoom-in is aimed at
 *   rig/framing     what "fit" means
 *   rig/keep        the least move that keeps shapes in view, and how close a framing of the rig's own may come
 *   freePart.ts     the part of the stage a fit goes into: what the cards of the AI factory interface leave free
 *   rig/hand        whose the camera is while the playback holds it, and what the automatic framing does then
 *   rig/InputGate   whether the user may move the camera right now
 *   rig/ZoomReadout the zoom percentage shown in the UI
 *   input.ts        the DOM side: wheel, modifier keys, the dead zone before a press becomes a drag
 */

const DEG = Math.PI / 180
/** Within this of straight down, an orientation is not one to come back to: the 3D view opens tilted. */
const FLAT_POLAR = 10 * DEG
/**
 * For this many looks at the stage in a row, at the most, the automatic framing waits for a change of the
 * stage's size that the page has made and the camera has not been told of yet (`sizeOnItsWay`): two seconds.
 * The size arrives within a frame or two; should it never, the cards are followed all the same.
 */
const SIZE_WAITS = 8
/** Two views have the same look (how much lens, how flat) when they are no further apart than this. */
const SAME_LOOK = 1e-6

/** Whether a view is where a framing puts it, to the eye: within two pixels of its middle and a hundredth of its size. */
const framedAs = (framing: Framing | null, view: Pick<View, 'target' | 'scale'>): boolean =>
  !!framing && framing.target.distanceTo(view.target) * view.scale < 2 && Math.abs(framing.scale / view.scale - 1) < 0.01

const PRESETS: Record<ViewPreset, { azimuth: number; polar: number }> = {
  top: { azimuth: 0, polar: 0 },
  front: { azimuth: 0, polar: Math.PI / 2 },
  side: { azimuth: Math.PI / 2, polar: Math.PI / 2 },
  iso: { azimuth: ISO_AZIMUTH, polar: ISO_POLAR },
}

/**
 * Why the rig frames by itself: shapes arrived (their ids), the stack changed, or the free part of the stage
 * did (a card came, went or grew; a framing the playback's hold left owed).
 */
type Cause = readonly ID[] | 'stack' | 'card'

let activeRig: Rig | null = null

/** The rig of the mounted stage, for the parts of the stage that steer it directly (the view cube). */
export function getRig(): Rig | null {
  return activeRig
}

/**
 * Whether the framing on the stage is the automatic one: nobody has placed the camera since everything was
 * last framed. The person has not moved it, and no hold of the playback's has taken it; the rig's own least
 * move for a shape that arrived leaves it so (`keepInView`). In a capture: as it was when the capture began. A capture that wants its picture framed without the interface's cards asks this
 * first, and then for a fit of everything, which is the whole stage's while it renders.
 */
export function framingIsAutomatic(): boolean {
  return activeRig?.automatic() ?? false
}

/**
 * What hung over the stage has gone (the dialog whose highlighted row marked a shape, scene/stage/marked.ts):
 * where the automatic framing made room beside it, everything is framed again, as after a card that went.
 */
export function roomBesideOver(): void {
  activeRig?.besideOver()
}

/**
 * Whether a framing is still on its way: a move of the camera that a framing began has not landed. The rig's
 * own framing (for shapes that arrived, a stack that changed, a card that came or went), the least move that
 * keeps shapes in view, and a fit that was asked for. Not a zoom, a pan or an orbit of the person's, which
 * takes the camera from a framing under way; nor a change of view, of lens or of pose. False where no stage is
 * mounted, and for a framing that is made at once.
 *
 * What an act begins on the stage beside the framing it asked for waits until this is over: a layer that is
 * made forms once the view has stepped back for it, so that a room follows one thing that moves.
 */
export function framingOnItsWay(): boolean {
  return activeRig?.framingMoves() ?? false
}

/**
 * The per cent the page would say were the drawing itself fitted into this part of the stage now: every shape of
 * the layers in sight with the connectors between them, whatever is shown alone just now and without the layers'
 * sheets (what a fit of everything frames where a view frames the drawing itself: ./fitNow.ts), from the angle
 * the camera is going to. Nothing is moved and nothing is remembered. Null where no stage is mounted or no shape
 * is in sight.
 *
 * For a view that judges, before it says anything to the stage's room, how large the drawing would stand in the
 * room it means to ask for (the view "Phases").
 */
export function fitPercentOfDrawing(into: StagePart): number | null {
  return activeRig?.percentOfDrawingIn(into) ?? null
}

/**
 * Whether the stage is between two sizes: the page has given it another than the camera draws for yet. The rig's
 * one answer, for whoever places a thing by the drawing (a tutorial's card waits for the size to come).
 */
export function stageBetweenSizes(): boolean {
  return activeRig?.betweenSizes() ?? false
}

/** Where a point of the diagram is on the page: client pixels, as `worldToScreen` of the bridge answers. */
type OnPage = (point: Vec3) => { x: number; y: number; behind: boolean }

/** Where a point of the diagram is on the stage, in pixels from its top left-hand corner; null behind the lens. */
type OnStage = (point: Vec3) => { x: number; y: number } | null

/**
 * How the stage will draw the diagram once the camera's move under way is over: where each point of it will
 * be on the page; null while the camera rests, where the stage draws every point where it stays. The field of
 * a name opens the moment its shape lands, while the camera is still bringing the shape into view: it stands
 * where the shape will rest, and does not ride there under a bar. In the AI factory
 * interface alone (`Rig.atRest`).
 */
export function drawnAtRest(): OnPage | null {
  const onStage = activeRig?.atRest()
  // On the page, as `worldToScreen` answers: the rig itself works in the stage's own pixels.
  const stage = onStage && stageOnPage()
  if (!onStage || !stage) return null
  return (point) => {
    const drawn = onStage(point)
    return { ...stage.toPage(drawn?.x ?? 0, drawn?.y ?? 0), behind: drawn === null }
  }
}

/** Makes a started rig the one `getRig()` returns; call the returned function when it is disposed. */
export function registerRig(rig: Rig): () => void {
  activeRig = rig
  return () => {
    if (activeRig === rig) activeRig = null
  }
}

export class Rig implements InputHost {
  readonly api: CameraApi

  private readonly camera: RigCamera
  private readonly motion: Motion
  private readonly gate: InputGate
  private readonly glide = new WheelGlide()
  private readonly readout = new ZoomReadout()

  /** The mode and projection the rig is in, or on its way to. */
  private mode: ViewMode = '2d'
  private projection: Projection = 'perspective'
  /** Orientation to return to when the 3D view is entered again. */
  private remembered = { azimuth: ISO_AZIMUTH, polar: ISO_POLAR }
  /**
   * Where the 3D view stood when it gave way to the flat one while it followed the drawing, and what a framing
   * of everything gave from its angle at that moment. A raised layer frames nothing, so the two may differ.
   */
  private left3d: { stood: Pick<View, 'target' | 'scale'>; framed: Framing } | null = null
  /**
   * True while the framing is the automatic one (the user has not moved the camera since the last fit of
   * everything): it then follows mode and size changes, shapes that arrive and a stack that grows.
   */
  private autoFit = true
  /**
   * The part of the stage the last framing was made for (null: the whole stage). While the framing is still the
   * automatic one, a card of the interface that comes, goes or grows makes it another, and the view follows.
   */
  private framedInto: StagePart | null = null
  /**
   * The legend, with its air, that the last framing was made with, and whether it framed the drawing beside it
   * for the names of the layers (`besideLegendFor` of rig/framing.ts). The legend is in no picture, so a
   * capture frames such a drawing into the whole stage (`frameForCapture`); and a pose that was this framing
   * is the automatic one still after the legend changed (`setPose`).
   */
  private framedBeside: BesideLegend = { legend: null, strip: false }
  /**
   * The size the drawing comes back to by itself, as how large the ground is drawn (`scaleOnGround`): what the
   * last fit of everything that was asked for gives it on the whole stage, whatever card the fit was made
   * beside (key 1, a document that opens: `asked`); for a line begun on an empty stage, where the camera stood
   * when its first shapes arrived (`followArrival`). A framing the rig makes by itself may come as close as
   * that and no closer: the drawing gets its size back when a view's card goes.
   */
  private askedOnGround = 0
  /**
   * Where the hand's work last left the camera on a line begun on an empty stage (`leftByHandHere` is the rule:
   * a shape or a layer more, a least move for a shape it sent out of the window; `leftByHand` the place); null
   * where the size the drawing comes back to is what a fit that was asked for gave. Such a line keeps its size
   * through a stage of another size and another angle (`framingUnasked`), and its place: a framing the rig
   * makes by itself gives this view back for as long as it shows every shape (`FramingOptions.back`).
   */
  private built: View | null = null
  /**
   * A hand is at work on the drawing: shapes have arrived since everything was last framed, by asking or for a
   * card. A card that comes or goes then frames nothing while everything is in view (after an edit the view is
   * left where it is), and a stack that changes brings the view no closer.
   */
  private atWork = false
  /**
   * A framing is owed: the framing is still the automatic one, but the camera is not where it puts it. The
   * playback's hold took the camera to a step or to a piece of work (6.7), which is no move of the person's, or
   * shapes arrived while the camera was the hold's. It is made when the hold is over (`watchFree`).
   */
  private owed = false
  /** The automatic framing has made room beside something that hangs over the stage (`fit` with `least` into a named part), until that thing has gone (`besideOver`). */
  private madeRoom = false
  /** The move that the last framing began, by its number (`Motion.inProgress`); null where it was made at once. */
  private framingMove: number | null = null
  /**
   * Until when a change of the free part is followed at once (a time of `performance.now()`): a stage that has
   * just opened, or taken another document, is still being laid out, and its first picture should not slide.
   */
  private settlingUntil = 0
  /** The user zoomed since the last frame, and which way: the one thing that fades layers or brings them back. */
  private zoomed: ZoomDirection | null = null
  /** The move in progress carries the user's own zoom from the keyboard or a button, this way. */
  private keyZoom: ZoomDirection | null = null
  /** A pan or an orbit took that move over and carries the zoom to its end: the read-out follows it still, and the fade is told of a move. */
  private zoomRides = false
  /** How far the lens was from its focus in the last frame of a two-finger pinch on a touch screen, else 0. */
  private pinchDistance = 0
  /**
   * The zoom the read-out shows, as a scale. With the lens there is no one zoom: how large a thing is drawn
   * depends on how far it is, and the point the camera looks at slides along the line of sight to stay on the
   * diagram (rig/focus) without the picture changing at all. So the read-out is kept like the fade: it is set
   * where the camera is sent (a fit, a saved view, a preset…), it moves by exactly the factor the user zooms by,
   * and a pan, an orbit or the focus sliding leave it alone.
   */
  private shownScale = 1
  /** The camera's own scale that `shownScale` has taken into account. */
  private scaleSeen = 0
  /** The camera is being sent somewhere: the read-out says what it finds there. */
  private placing = true
  /** The diagram on the stage, as the dive last knew it. */
  private shownDiagram: ID | null = null
  /**
   * Whether the framing was the automatic one, what it was made for, the size the drawing comes back to (with
   * where the hand left a line begun there, and whether a hand was at work) and what the read-out said, when the capture in
   * progress began; the size the stage had then; and where the camera stood, when the capture's picture was
   * framed into the whole stage (`frameForCapture`), else null.
   */
  private beforeExport: {
    autoFit: boolean
    owed: boolean
    shownScale: number
    framedInto: StagePart | null
    framedBeside: BesideLegend
    askedOnGround: number
    built: View | null
    atWork: boolean
    stage: Viewport
    view: View | null
  } | null = null
  /**
   * The view that is kept for whoever took the camera out to show something (`keepView`; the rules are
   * rig/viewKept.ts's), until it is home again or the person's; null where none is.
   */
  private keptView: Keeper | null = null
  /** How many looks at the stage in a row have found it between two sizes (`SIZE_WAITS`). */
  private sizeWaits = 0

  private dragHeld = false
  private alt = false
  private shift = false
  /** What the left press that is down does to the view, once the stage has handed it over (`leftDragMoves`). */
  private leftDrag: DragKind | null = null
  private gesture: DragKind | null = null
  /** camera-controls is still easing toward where the last drag left it. */
  private awake = false
  private refocusPending = false
  private cleanups: Array<() => void> = []

  constructor(parts: RigParts) {
    this.camera = new RigCamera(parts)
    this.camera.onSwap = () => this.configure()
    this.gate = new InputGate(parts.controls)
    this.motion = new Motion(this.camera, {
      lock: (locked) => this.gate.setLocked(locked),
      arrived: () => this.arrived(),
    })
    this.api = {
      setView: (preset, opts) => this.setView(preset, opts?.animate !== false),
      fit: (what = 'all', opts = {}) => this.fit(what, opts),
      framingIsAutomatic: () => this.automatic(),
      zoomBy: (factor, opts) => this.zoomBy(factor, opts?.animate !== false),
      zoomTo: (percent, opts) => this.zoomTo(percent, opts?.animate !== false),
      panBy: (dx, dy, opts) => this.panBy(dx, dy, opts?.animate !== false),
      orbitBy: (azimuth, polar, opts) => this.orbitBy(azimuth, polar, opts?.animate !== false),
      getPose: () => this.getPose(),
      setPose: (pose, opts) => this.setPose(pose, opts?.animate !== false),
      setInputEnabled: (enabled) => this.gate.setWanted(enabled),
      leftDragMoves: (kind) => this.leftDragMoves(kind),
      keepView: (taken) => this.keepView(taken),
      giveViewBack: (opts) => this.giveViewBack(opts?.animate !== false),
      forgetKeptView: () => this.forgetKeptView(),
      getZoomPercent: () => this.shownScale * 100,
    }
  }

  get controls(): StageControls {
    return this.camera.controls
  }

  /* ------------------------------------------------------------ lifecycle */

  start(): void {
    const ui = useUI.getState()
    this.mode = ui.viewMode
    this.projection = ui.projection
    this.camera.measure()
    this.configure()

    // Any view of the right kind will do to begin with: the document is framed straight away.
    const look = this.look()
    const angles = this.mode === '2d' ? PRESETS.top : this.remembered
    this.camera.write({ target: new Vector3(), ...angles, scale: 1, ...look }, look.perspective ? 'perspective' : 'orthographic')
    this.settle()
    this.frameAll()
    this.shownDiagram = diagramAsDrawn().openDiagramId ?? null
    forgetDive()
    cleanStart()

    const c = this.controls
    const onWake = () => {
      this.awake = true
    }
    const onSleep = () => {
      this.awake = false
    }
    c.addEventListener('wake', onWake)
    c.addEventListener('sleep', onSleep)
    // The cards of the interface come, go and grow without the scene or the document changing: looked at now and then.
    const watch = setInterval(() => this.watchFree(), FREE_WATCH)
    this.cleanups.push(
      () => clearInterval(watch),
      () => c.removeEventListener('wake', onWake),
      () => c.removeEventListener('sleep', onSleep),
      attachInput(this, this.camera.canvas),
      useUI.subscribe((s, prev) => {
        if (s.viewMode !== prev.viewMode) this.setMode(s.viewMode, true)
        if (s.projection !== prev.projection) this.setProjection(s.projection, true)
        if (s.tool !== prev.tool) this.configure()
        // Nothing in the scene re-renders for these switches, and the layers have to fade back in (or out):
        // a layer that was pinned, picked or put in focus comes back, and stays while it is worked on.
        if (
          s.dive !== prev.dive ||
          s.reveal !== prev.reveal ||
          s.selection !== prev.selection ||
          s.editing !== prev.editing ||
          s.focusLayerIds !== prev.focusLayerIds ||
          s.pinnedLayerId !== prev.pinnedLayerId ||
          s.activeLayerId !== prev.activeLayerId ||
          s.tool !== prev.tool ||
          s.placing !== prev.placing ||
          s.gesture !== prev.gesture ||
          s.diagramTransition !== prev.diagramTransition
        ) {
          this.camera.invalidate()
        }
        if (s.exporting !== prev.exporting) this.exportChanged(s.exporting)
      }),
      useDoc.subscribe((s, prev) => {
        if (s.doc === prev.doc) return
        if (s.doc.id !== prev.doc.id) {
          // Another document came onto the stage: its layers start out solid, and it is framed.
          this.shownDiagram = s.doc.openDiagramId ?? null
          forgetDive()
          this.documentReplaced()
          return
        }
        if ((s.doc.openDiagramId ?? null) !== (prev.doc.openDiagramId ?? null)) {
          // Another diagram of this document, perhaps. A copy from the server is put on the stage by going
          // back to the root and in again, all in one go, and that is the same diagram as before: look once
          // whatever is happening has finished.
          queueMicrotask(() => this.diagramChanged())
          return
        }
        // While a view is kept nothing is followed: what arrived is owed once the view is home (`owedAtHome`).
        if (this.keptView) return void (this.keptView.arrived ||= stackChanged(s.doc, prev.doc) || arrivedNodes(s.doc, prev.doc).length > 0)
        if (!this.autoFit) return
        // The stack itself changed: framed afresh. Shapes arrived: followed when they landed out of frame.
        if (stackChanged(s.doc, prev.doc)) this.followArrival(null)
        else {
          const arrived = arrivedNodes(s.doc, prev.doc)
          if (arrived.length > 0) this.followArrival(arrived)
        }
      }),
      // A person switched the names of the layers on or off (Settings). With the sheets hidden in the 3D view that
      // changes what a fit holds, as a switch of the sheets does: a kept view is owed it, a framing of the rig's is made afresh.
      onLayerNamesChange(() => {
        if (this.mode !== '3d' || diagramAsDrawn().settings.showLayerPlanes) return
        this.fitHoldsAnother()
      }),
      // A person chose what a layer sheet fits (Settings): in the 3D view the stack of sheets is another box.
      onSheetFitChange(() => {
        if (this.mode === '3d') this.fitHoldsAnother()
      }),
    )

    bridge.camera = this.api
    this.publish(true)
  }

  dispose(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    // A view that is kept does not outlive its stage: whoever waits for its way home is answered, and the next stage's fade starts clean.
    this.forgetKeptView()
    this.gate.dispose()
    this.readout.dispose()
    this.motion.stop()
    this.glide.cancel()
    this.announce(null)
    if (bridge.camera === this.api) bridge.camera = null
    // Leave the scene as the camera components made it: the lens, wide open, is the default camera.
    this.camera.lens.fov = FOV_DEG
    this.camera.lens.updateProjectionMatrix()
    this.camera.use('perspective')
  }

  /** Called every frame, after camera-controls has applied the user's drags and before anything else runs. */
  frame(delta: number): void {
    this.motion.step(delta)
    if (this.glide.pending) {
      this.zoomed = this.glide.direction
      this.glide.step(this.camera, delta)
      if (!this.glide.pending) this.refocusPending = true
    }
    this.watchPinch()
    const carried = this.motion.moving ? this.keyZoom : null
    const zoom = this.zoomed ?? (this.zoomRides ? null : carried)
    this.zoomed = null
    this.followZoom(zoom !== null || carried !== null)
    const slides = this.refocusPending && this.isIdle()
    if (slides) {
      this.refocusPending = false
      if (this.mode === '3d') keepFocusOnContent(this.camera)
    }
    this.camera.tidy()
    // The focus slides back along the line of sight a few frames after a move has ended: nothing on the screen moves by it.
    viewDrawn(zoom !== null || slides)
    // Last, with the camera where this frame will draw it: everything that fades reads the result in its own
    // frame callback, and those all run after the rig's. Layers only fade in the 3D view, through the lens (a
    // parallel camera has no position to dive from), and only because the user zoomed in this frame.
    const lens = this.lensView()
    const ui = useUI.getState()
    driveDive(this.camera, { dive: lens && ui.dive, reveal: lens && ui.reveal, zoom, travelling: this.motion.moving && zoom === null }, delta)
    this.publish(false)
  }

  /** Brings the zoom the read-out shows up to date with what this frame did to the camera (see `shownScale`). */
  private followZoom(zoomed: boolean): void {
    const scale = this.camera.scale
    // A parallel camera has one zoom, and nothing moves it but zooming.
    if (this.placing || this.camera.kind === 'orthographic' || !(this.scaleSeen > 0)) this.shownScale = scale
    else if (zoomed) this.shownScale *= scale / this.scaleSeen
    if (!this.motion.moving) this.placing = false
    this.scaleSeen = scale
  }

  /** Two fingers on a touch screen zoom through camera-controls itself: that is the user zooming too. */
  private watchPinch(): void {
    const fingers = this.controls.pointerCount >= 2 && this.camera.kind === 'perspective'
    const distance = this.controls.distance
    if (fingers && this.pinchDistance > 0 && Math.abs(distance / this.pinchDistance - 1) > 1e-4) {
      const direction: ZoomDirection = distance < this.pinchDistance ? 'in' : 'out'
      noteZoom(this.camera, direction, bridge.pointer.clientX, bridge.pointer.clientY)
      this.zoomed = direction
    }
    this.pinchDistance = fingers ? distance : 0
  }

  /** The camera is being sent somewhere, not zoomed by the user: the fade starts clean there (§4.9, rule 2). */
  private sent(): void {
    this.keyZoom = null
    this.zoomed = null
    this.placing = true
    this.glide.cancel()
    cleanStart()
  }

  /** Another diagram of the document came onto the stage (a shape exploded, or its diagram closed). */
  private diagramChanged(): void {
    const open = diagramAsDrawn().openDiagramId ?? null
    if (open === this.shownDiagram) return
    this.viewTaken()
    this.shownDiagram = open
    forgetDive()
    this.camera.invalidate()
  }

  /**
   * A capture began or ended. Its own camera moves are not the user's: the stage's fade, its automatic framing
   * (with the size the drawing comes back to, and a hand at work) and its zoom read-out are put back as they
   * were once it is over; and so is the camera, where the picture was framed into the whole stage for the
   * capture (`frameForCapture`).
   */
  private exportChanged(exporting: boolean): void {
    if (exporting) {
      // First: no picture shows a view that went out from a kept one, and none comes back to it.
      void this.giveViewBack(false)
      const { width, height } = this.camera.viewport
      const { autoFit, owed, shownScale, framedInto, framedBeside, askedOnGround, built, atWork } = this
      this.beforeExport = { autoFit, owed, shownScale, framedInto, framedBeside, askedOnGround, built, atWork, stage: { width, height }, view: null }
      exportBegan(this.camera)
      this.beforeExport.view = this.frameForCapture()
    } else {
      exportEnded()
      const before = this.beforeExport
      this.beforeExport = null
      if (before) {
        this.autoFit = before.autoFit
        this.owed = before.owed
        this.framedInto = before.framedInto
        this.framedBeside = before.framedBeside
        this.shownScale = before.shownScale
        // Before the way back, which frames the stage anew where it is another size: a line begun by keys keeps its size there too.
        this.askedOnGround = before.askedOnGround
        this.built = before.built
        this.atWork = before.atWork
        if (before.view) this.backFromCapture(before.view, before.stage)
        this.scaleSeen = this.camera.scale
        this.placing = false
        this.publish(true)
      }
    }
    this.camera.invalidate()
  }

  /**
   * A capture begins while the framing is the automatic one, made for the part of the stage that the open view's
   * card leaves free, or beside the legend. Neither is in the picture, so for as long as the capture lasts everything is framed
   * into the whole stage (`framesForCapture`): a single picture, a clip of the diagram
   * and the results show the drawing in the middle, exactly as the stage shows it where no card stands (the
   * room for the bars is kept as the stage keeps it, so the picture from Simulate is the picture from Build).
   * At once: a capture draws its own frames, and the first of them has this framing.
   *
   * Returns where the camera stood, or was on its way to, for `backFromCapture`; null when the camera stays
   * where it is: the person placed it, the playback's hold did, the framing is the whole stage's already, or
   * this is Basic, where nothing floats and a picture is what it always was.
   */
  private frameForCapture(): View | null {
    const ui = useUI.getState()
    const stage = this.camera.viewport
    const ask = { factory: ui.appMode === 'factory', autoFit: this.autoFit, owed: this.owed, framedInto: this.framedInto, besideLegend: this.framedBeside.strip, stage, reserve: ui.showUI ? BAR_ROOM : 0 }
    if (!framesForCapture(ask)) return null
    const found = this.motion.goal()
    const spatial = this.mode === '3d'
    // Not `this.framing`: what the stage's own framing was made for is not this capture's to change.
    const framing = frameContent('all', found.azimuth, found.polar, stage, { spatial, lens: spatial && this.projection === 'perspective', asShown: true })
    if (!framing) return null
    const to = this.motion.goal()
    to.target = framing.target
    to.scale = framing.scale
    this.keyZoom = null
    this.glide.cancel()
    void this.motion.go(to, 0)
    return found
  }

  /**
   * The capture whose picture was framed into the whole stage is over: the camera is back where it stood, at
   * once, clear of the card again. On a stage that is another size or in another view mode than when the
   * capture began there is no such place: the framing, which is the automatic one, is made anew.
   */
  private backFromCapture(found: View, stage: Viewport): void {
    const { width, height } = this.camera.viewport
    const look = this.look()
    const sameLook = Math.abs(found.perspective - look.perspective) <= SAME_LOOK && Math.abs(found.flat - look.flat) <= SAME_LOOK
    this.motion.stop()
    this.keyZoom = null
    this.glide.cancel()
    if (width === stage.width && height === stage.height && sameLook) this.camera.write(found, kindFor(found))
    else this.frameAll(true)
  }

  /**
   * Keeps the view the person has (`CameraApi.keepView`): where the camera is going, the stage's size, the
   * rig's memory of that framing, what the read-out says there, and the stage's fade. Once: while a view is
   * kept, also on its way home, home stays that first view; it is out again (a `fit` is the keeper's going
   * once more), and whoever waited for the way home is answered.
   */
  private keepView(taken: () => void): boolean {
    const keeper = this.keptView
    if (keeper) {
      keeper.taken = taken
      keeper.home?.resolve()
      keeper.home = null
      return true
    }
    const ui = useUI.getState()
    // The controls say they are awake while a move of the rig's writes the camera too, which is no easing after a
    // drag; and until their next frame after such a move has landed: the caller asks again.
    const moves = { gliding: this.glide.pending, easing: this.awake && !this.motion.moving, fingers: this.controls.pointerCount }
    if (!mayKeepView({ hand: this.hand(), exporting: ui.exporting, arriving: ui.diagramTransition !== null, dragging: ui.gesture !== null, ...moves })) return false
    const view = this.motion.goal()
    const { width, height } = this.camera.viewport
    const { autoFit, owed, framedInto, framedBeside, askedOnGround, built, atWork, madeRoom } = this
    const zooming = this.motion.moving && this.keyZoom !== null
    const readout = readoutAtGoal({ placing: this.placing, parallel: kindFor(view) === 'orthographic', zooming, shown: this.shownScale, scaleNow: this.camera.scale, scaleGoal: view.scale })
    const memory = { autoFit, owed, framedInto, framedBeside, askedOnGround, built, atWork, madeRoom }
    this.keptView = { kept: { view, stage: { width, height }, memory, readout }, taken, home: null, arrived: false }
    keptViewBegan()
    return true
  }

  /**
   * Gives the kept view back (`CameraApi.giveViewBack`). The rig's memory is the person's again from this call;
   * the camera goes home by the fit's own move, said as a framing so that nobody takes it for a move of the
   * person's, and the read-out and the fade are put back as it lands (`cameHome`). At once where `animate` is
   * false, also for a way home that is in the air already. Where home is no place any more (`homeIsAPlace`)
   * the camera does not go there: the framing is made anew where it was the automatic one, as after a capture.
   */
  private giveViewBack(animate: boolean): Promise<void> {
    const keeper = this.keptView
    if (!keeper) return Promise.resolve()
    if (keeper.home && animate) return keeper.home.landed
    const home = keeper.home ?? this.homeBegins(keeper)
    const { view } = keeper.kept
    if (!homeIsAPlace(keeper.kept, this.camera.viewport, this.look())) {
      // At once is at once here too: a move in the air (the going, or a way home that a change of size turned) lands first.
      if (!animate && this.motion.moving) void this.motion.go(this.motion.goal(), 0)
      if (this.autoFit && !this.owed) this.frameAll(true)
      this.cameHome(keeper, home, false)
      return home.landed
    }
    this.keyZoom = null
    this.placing = true
    noteFraming()
    // A camera that never went out stands there already: no frames are drawn for a way of no length.
    const there = !this.motion.moving && standsAt(this.camera.read(), view)
    const landing = this.motion.go(cloneView(view), animate && !there ? DURATION.fit : 0)
    this.framingMove = this.motion.inProgress
    if (this.motion.moving) void landing.then(() => this.cameHome(keeper, home, true))
    else this.cameHome(keeper, home, true)
    return home.landed
  }

  /** The way home begins: from here the view is the person's again, and so is the rig's memory of it, as it was kept. */
  private homeBegins(keeper: Keeper): WayHome {
    const home = wayHome()
    keeper.home = home
    this.remember(keeper.kept.memory)
    return home
  }

  /** Puts the rig's memory of a framing back as it was kept. */
  private remember(memory: FramingMemory): void {
    this.autoFit = memory.autoFit
    this.owed = memory.owed
    this.framedInto = memory.framedInto
    this.framedBeside = memory.framedBeside
    this.askedOnGround = memory.askedOnGround
    this.built = memory.built
    this.atWork = memory.atWork
    this.madeRoom = memory.madeRoom
  }

  /**
   * This way home has landed, unless the view was taken, forgotten or kept again meanwhile: the view is kept no
   * longer, the layers are as the person left them, and what arrived meanwhile is owed. `placed`: the camera
   * went to the kept view, where the read-out says what it said; else home was no place, and the camera
   * stayed or everything was framed anew.
   */
  private cameHome(keeper: Keeper, home: WayHome, placed: boolean): void {
    if (this.keptView !== keeper || keeper.home !== home) return
    this.keptView = null
    keptViewHome()
    this.owed = owedAtHome({ owed: this.owed, autoFit: this.autoFit, arrived: keeper.arrived })
    // A stage that took another size while the way home was in the air has no such place: where the framing is
    // the automatic one, `resize` turned the move to the new stage's framing and the camera stands there. A view
    // the person placed lands as it was kept, which is where a change of size alone leaves it.
    const anew = this.autoFit && !this.owed && !homeIsAPlace(keeper.kept, this.camera.viewport, this.look())
    if (placed && !anew) {
      // The controls reckon a move from where the camera stands (a + (b - a)): from far off the last digit of
      // the place is not the view's. Said once more from a hair away, it is; the angle as the camera has it.
      const { view } = keeper.kept
      this.camera.write({ ...view, azimuth: this.camera.read().azimuth, target: view.target.clone() }, kindFor(view))
      this.shownScale = keeper.kept.readout ?? this.camera.scale
      this.scaleSeen = this.camera.scale
      this.placing = false
      this.publish(true)
    }
    this.camera.invalidate()
    home.resolve()
  }

  /**
   * Drops the kept view where the camera is, or is going (`CameraApi.forgetKeptView`): that view is the
   * person's, with the memory the going left. Nothing moves, nobody is told; whoever waits for a way home is
   * answered.
   */
  private forgetKeptView(): void {
    const keeper = this.keptView
    if (!keeper) return
    this.keptView = null
    keptViewLetGo()
    keeper.home?.resolve()
  }

  /**
   * The person takes the camera (a wheel, a drag, a key, a change of view, a pose from anyone, another document
   * or diagram): said before the move. The kept view is dropped, and what the move leaves is the rig's memory,
   * as ever. Whoever kept the view is told, once, where it was out; on its way home it was the person's already.
   */
  private viewTaken(): void {
    const keeper = this.keptView
    const out = this.viewIsOut()
    this.forgetKeptView()
    if (keeper && out) keeper.taken()
  }

  /** A kept view is out: from `keepView` until `giveViewBack` is called. */
  private viewIsOut(): boolean {
    return this.keptView !== null && this.keptView.home === null
  }

  /**
   * Shapes arrived (`arrived`), or layers were added or the stack was spread (null), while the framing is still
   * the automatic one: the view eases to keep everything in frame (docs/ARCHITECTURE.md §4.15), and stays
   * automatic.
   *
   * A shape that arrives inside the frame is in frame already, so the view stays where it is: a shape the user
   * has just dropped must stay under the pointer for the next click, drag or double-click, as in Miro. What
   * lands outside (an agent drawing, a paste), or under a card of the interface, is followed, and only ever by
   * backing off: an arrival never zooms the view in.
   *
   * `duration`: how long the move takes, in seconds. True when the view was sent somewhere.
   */
  private followContent(arrived: readonly ID[] | null, duration: number): boolean {
    const to = this.motion.goal()
    const lens = this.mode === '3d' && this.projection === 'perspective'
    if (arrived && viewHoldsNodes(arrived, to, this.camera.viewport, lens, this.free())) return false
    const framing = this.framing('all', to.azimuth, to.polar)
    if (!framing) return false
    if (arrived) framing.scale = scaleNoCloser(framing, to, this.camera.viewport.height, lens ? FULL_TAN : null)
    return this.easeTo(framing, to, duration)
  }

  /**
   * Rule C, the AI factory interface's: by itself the rig never closes in on a hand at work. The framing of
   * everything for a stack that changed or a card that came or went is put off or left unmade where the view
   * may stay as it is (`framingByItself`), and comes no closer than `closestByItself` allows.
   */
  private frameByItself(cause: 'stack' | 'card', duration: number): void {
    const to = this.motion.goal()
    const typing = useUI.getState().editing !== null
    const atWork = cause === 'card' && this.atWork
    const unseen = cause === 'stack' && this.mode === '2d'
    const how = framingByItself({ typing, atWork, unseen, held: (typing || atWork || unseen) && this.leastMoveFor('all', to) === null })
    if (how === 'leave') {
      this.framedInto = this.free()
      this.owed = false
    }
    if (how !== 'frame') return
    // Where the playback's hold put the camera (`owed`) is no measure of how close the drawing was.
    const closest = closestByItself({ stands: this.owed ? 0 : this.onGround(to), scale: to.scale, asked: this.askedOnGround, building: cause === 'stack' && this.atWork })
    // A card that came or went leaves a line begun on an empty stage where the hand left it, or gives it back there; a stack that changed is framed anew.
    const framing = this.framing('all', to.azimuth, to.polar, { closest, back: cause === 'card' ? this.builtFrom(to) : undefined })
    if (!framing) return
    // Framed for a card, everything is framed anew: no hand is at work on it. A layer more is still the hand's work.
    if (cause === 'card') this.atWork = false
    this.easeTo(framing, to, duration)
  }

  /** Sends the camera from where it is going (`to`) to a framing of the rig's own, unless it is there: true when it was sent. */
  private easeTo(framing: Framing, to: View, duration: number): boolean {
    const shift = framing.target.distanceTo(to.target) * to.scale
    if (shift < 0.5 && Math.abs(framing.scale / to.scale - 1) < 1e-3) return false
    to.target = framing.target
    to.scale = framing.scale
    this.keyZoom = null
    this.placing = true
    this.glide.cancel()
    // Said before the camera moves: whoever watches it for a move of the person's knows this one is the rig's.
    noteFraming()
    this.framingGoes(to, duration)
    return true
  }

  /** Sends the camera to a framing, and keeps which move that is: a framing is on its way until it lands or another move takes the camera (`framingOnItsWay`). */
  private framingGoes(to: View, duration: number, ease?: (t: number) => number): void {
    void this.motion.go(to, duration, ease)
    this.framingMove = this.motion.inProgress
  }

  /** Whether the move under way is one that a framing began (`framingOnItsWay`). */
  framingMoves(): boolean {
    return this.framingMove !== null && this.framingMove === this.motion.inProgress
  }

  /** Whose the camera is right now: nobody's, or the playback's, on the step in hand or on a piece of work (6.7). */
  private hand(): CameraHand {
    const ui = useUI.getState()
    return cameraHand(useRun.getState(), ui.appMode === 'factory', ui.exporting)
  }

  /**
   * Makes a framing the rig follows with, the way `followFor` says: at once, or with the fit's own gentle move.
   * Under the playback's hold on the step in hand the hold goes on from where the framing puts the camera: the
   * count of the rig's framings tells it that the move is not the person's (`noteFraming`; `keepInView` of
   * factory/stage.ts). In the AI factory interface a stack or a card is framed for under rule C; shapes that
   * arrived there are kept in view by the least move and never come here (`followArrival`).
   */
  private follow(cause: Cause, how: Follow): void {
    if (how === 'stay' || !this.autoFit || !this.mayFrame()) return
    const duration = how === 'cut' ? 0 : DURATION.fit
    if (typeof cause !== 'string') this.followContent(cause, duration)
    else if (useUI.getState().appMode === 'factory') this.frameByItself(cause, duration)
    else this.followContent(null, duration)
  }

  /** Whether the rig may frame by itself right now: not while a capture renders, a diagram is on its way onto the stage, or a drag is in hand; nor while a view is kept, out or on its way home. */
  private mayFrame(): boolean {
    const ui = useUI.getState()
    return !ui.exporting && ui.diagramTransition === null && ui.gesture === null && this.keptView === null
  }

  /**
   * Keeps shapes in view by the least move (rig/keep.ts): nothing moves where the view holds them; else a pan,
   * or through the lens a slide over the ground, at the zoom in hand; and only where they cannot be held at
   * that zoom the camera backs off, just far enough. Measured against where the camera is going, so that one
   * arrival is answered by one move: the rig's own watch asks first, and the command that made the shape then
   * finds it held.
   *
   * While the framing is the automatic one every shape on the stage is kept, and the framing stays automatic:
   * the move is the rig's own. For a camera a person placed only the shapes asked for are, and nothing else is
   * fitted. While the playback follows a piece of work nothing moves; on the step in hand the move is made at
   * once and the hold goes on from where it ends (6.7). `into`: the part of the stage to keep them in, where
   * the caller names one (`leastMoveFor`). `arriving`: the shapes are being drawn in (`FitOptions.arriving`): the
   * move is fast at first and lasts as long as a shape takes to arrive. True when the view was sent somewhere.
   */
  private keepInView(what: 'all' | readonly ID[], animate: boolean, into?: StagePart, arriving = false): boolean {
    const hand = this.hand()
    if (hand === 'work') return false
    const to = this.motion.goal()
    const framing = this.leastMoveFor(what, to, into, arriving)
    if (!framing) return false
    if (into && this.autoFit) this.madeRoom = true
    // The read-out moves by exactly the factor the camera backs off by; a slide leaves it alone (`shownScale`).
    this.shownScale *= framing.scale / to.scale
    to.target = framing.target
    to.scale = framing.scale
    this.keyZoom = null
    this.glide.cancel()
    // Said before the camera moves: whoever watches it for a move of the person's knows this one is the rig's.
    noteFraming()
    const lasts = arriving ? ARRIVE_MS / 1000 : DURATION.fit
    this.framingGoes(to, animate && hand !== 'step' ? lasts : 0, arriving ? easeOut : undefined)
    return true
  }

  /**
   * The least move from a view that keeps shapes in view, or null when nothing has to move. The room is the
   * part of the stage a fit goes into: what nothing of the interface floats over, less the bars' strip, and in
   * the 3D view clear of the view buttons' corner. `into`: the part of the stage the caller names in the free
   * part's place (what a dialog that hangs over the stage leaves of it): there nothing moves while the view
   * holds the shapes named (`leastMoveInto`). `arriving`: the shapes named are being drawn in, and what stood in
   * sight is kept after them (`leastMoveForArrivals`).
   *
   * For a view a person placed, where the shapes named are kept and no other, they are kept out of the legend's
   * corner and of the view cube's too (`legendCornerOf`, `cubeCornerOf`). While the framing is the automatic
   * one neither counts for a shape, as in the fit of everything that such a framing is (it keeps the names of
   * the layers clear of the legend, and only when it is made): a drawing that moved for the legend
   * would move at a press of 9 or of Play, and one that moved off the cube would be fitted back under it.
   */
  private leastMoveFor(what: 'all' | readonly ID[], view: Placement, into?: StagePart, arriving = false): Framing | null {
    const ui = useUI.getState()
    const doc = withoutCut(diagramAsDrawn())
    const onStage = shapesOnStage(doc)
    const named = what === 'all' ? onStage : what
    const spatial = this.mode === '3d'
    const bars = ui.showUI && !ui.exporting
    const { viewport } = this.camera
    const part = into ?? this.free()
    const strip = bars ? BAR_ROOM : 0
    const ask = {
      doc,
      ids: shapesToKeep(named, onStage, this.autoFit),
      view,
      viewport,
      tanHalf: spatial && this.projection === 'perspective' ? FULL_TAN : null,
      room: roomToKeepIn(viewport, part, strip),
      takenCorners: takenCorners(viewport, bars && spatial, this.autoFit ? [] : [legendCornerOf(viewport), cubeCornerOf(viewport)]),
    }
    if (arriving) {
      // What stood in sight is asked of the whole part that a fit may fill: a shape in the air at its side was seen.
      const stood = inSight({ ...ask, ids: onStage, room: fitRoom(viewport, part, strip) })
      return leastMoveForArrivals(ask, shapesToKeep(named, onStage, false), stood)
    }
    return into ? leastMoveInto(ask, named) : leastMove(ask)
  }

  /** How large a view draws the ground where the camera looks: the measure of how close a framing comes (`scaleOnGround`). */
  private onGround(view: Placement): number {
    const lens = this.mode === '3d' && this.projection === 'perspective'
    return scaleOnGround(view, this.camera.viewport.height, lens ? FULL_TAN : null, groundLevel(withoutCut(diagramAsDrawn())))
  }

  /** What a fit holds is another box though no edit made it so: a kept view is owed it once it is home, a framing of the rig's is made afresh. */
  private fitHoldsAnother(): void {
    if (this.keptView) this.keptView.arrived = true
    else if (this.autoFit) this.followArrival(null)
  }

  /**
   * Shapes arrived, or the stack changed, while the framing is the automatic one. With the camera on a piece of
   * work nothing of the rig's moves it (6.7): the framing is owed until the hold is over. On the step in hand it
   * is made at once, and the hold goes on from there. In the AI factory interface shapes that arrived are kept
   * in view by the least move, with everything else on the stage, and a hand is at work from here (rule C); in
   * Basic everything is framed, as it was.
   */
  private followArrival(arrived: readonly ID[] | null): void {
    const hand = this.hand()
    if (hand === 'work') {
      this.owed = true
      return
    }
    const factory = useUI.getState().appMode === 'factory'
    // On an empty stage the last fit framed nothing: the line that begins comes back to the size the camera stands at.
    const begins = factory && arrived !== null && firstOnStage(arrived, shapesOnStage(withoutCut(diagramAsDrawn())))
    if (begins) this.askedOnGround = this.onGround(this.motion.goal())
    if (arrived && factory) {
      this.atWork = true
      if (this.mayFrame()) this.keepInView(arrived, true)
    } else this.follow(arrived ?? 'stack', hand === 'step' ? 'cut' : 'glide')
    // And to the place where the hand's work leaves the camera: this arrival's, and every later one's and every layer's more.
    this.keepLeftByHand({ begins })
  }

  /**
   * Keeps where the hand's work leaves the camera, or is sending it, wherever the rule says that it does
   * (`leftByHandHere`): the place a line begun on an empty stage comes back to.
   */
  private keepLeftByHand(ask: Pick<LeftAsk, 'begins' | 'into'>): void {
    const factory = useUI.getState().appMode === 'factory'
    if (leftByHandHere({ factory, automatic: this.autoFit, begun: this.built !== null, ...ask })) this.built = this.leftByHand()
  }

  /**
   * Where the hand's work has left the camera, or is sending it. Through the lens: looked at the depth at which
   * the view's own scale is what the read-out says (`sameEye`: the picture is the same), so that the read-out
   * says that number again when the view is given back. A camera that is being sent somewhere says its own
   * scale when it arrives (`placing`), and a parallel one always does.
   */
  private leftByHand(): View {
    const to = this.motion.goal()
    const lens = this.mode === '3d' && this.projection === 'perspective'
    return this.placing ? to : sameEye(to, this.shownScale, this.camera.viewport.height, lens ? FULL_TAN : null)
  }

  /**
   * Where the move under way will leave every point of the diagram on the stage (`drawnAtRest`). Null at rest
   * and on the way to another lens; and in Basic, where the field of a name rides in with its shape, as it
   * always did.
   */
  atRest(): OnStage | null {
    if (!this.motion.moving || useUI.getState().appMode !== 'factory') return null
    const to = this.motion.goal()
    const lens = this.camera.kind === 'perspective'
    if (to.perspective > 0.5 !== lens) return null
    const project = viewProjector(to, this.camera.viewport, lens ? FULL_TAN : null)
    const at = new Vector3()
    return (point) => project(at.set(point.x, point.y, point.z))
  }

  /** Whether the framing is the automatic one: nobody has placed the camera since everything was last framed (`framingIsAutomatic`). */
  automatic(): boolean {
    return this.beforeExport ? this.beforeExport.autoFit && !this.beforeExport.owed : this.autoFit && !this.owed
  }

  /**
   * What the automatic framing made room beside has gone (`roomBesideOver`): the framing of everything is owed,
   * and the next look at the stage makes it (`watchFree`). A view a person placed stays where it is.
   */
  besideOver(): void {
    if (this.madeRoom && this.autoFit) this.owed = true
    this.madeRoom = false
  }

  /**
   * The part of the stage a framing goes into: what the bars and cards of the interface leave free, or null
   * for the whole stage (`freeOf`, the one rule of where nothing floats). Basic's framing is what it always
   * was, into the whole stage, but while a tutorial is in hand or a card of a first run stands (`cardOnBasic`):
   * such a card stands on Basic's stage too, and the drawing is framed clear of it there as here.
   * Where a view frames the drawing itself (a thing declared to the stage's room says that a fit keeps out of
   * it: the phases' bar in the view "Phases"), it is the room's sum of that part (`fitInRoom`).
   * `fresh`: the boxes are read from the page now: a stage that has just changed size has moved every one of them.
   */
  free(fresh = false): StagePart | null {
    return fitInRoom(this.camera.viewport, freeOf(this.camera.viewport, fresh, cardOnBasic(useTutorial.getState().phase !== 'none')))
  }

  /** What the read-out would say with the drawing itself fitted into this part (`fitPercentOfDrawing`): asked of the framing alone, so no part is remembered and nothing is owed. */
  percentOfDrawingIn(part: StagePart): number | null {
    if (shapesOnStage(withoutCut(diagramAsDrawn())).length === 0) return null
    const spatial = this.mode === '3d'
    const { azimuth, polar } = this.motion.goal()
    const framing = frameContent('all', azimuth, polar, this.camera.viewport, { spatial, lens: spatial && this.projection === 'perspective', free: part, itself: true })
    return framing && framing.scale * 100
  }

  /**
   * A change of the free part is followed at once for a moment from now (`ms`): the stage is still being laid
   * out. After a stage opens or takes another document; and, for a shorter moment, after it changes size: the
   * dock that makes it lower, or the interface coming back after presenting, brings its cards a moment later,
   * and the framing for them belongs to the same change, not a second move after it.
   */
  private settle(ms: number = FREE_SETTLE): void {
    const until = (typeof performance === 'undefined' ? 0 : performance.now()) + ms
    this.settlingUntil = Math.max(this.settlingUntil, until)
  }

  /** Whether the stage is still being laid out: it has just opened, taken another document or changed size (`settle`). */
  private settling(): boolean {
    return typeof performance !== 'undefined' && performance.now() < this.settlingUntil
  }

  /**
   * While the framing is still the automatic one, a change of the free part of the stage (the open view's card
   * comes, goes or grows; another view has another card) frames everything again, with the fit's own gentle
   * move. Once the user has moved the camera nothing follows, and nothing is read from the page.
   *
   * The playback's hold on the camera (`useRun.cameraHeld`, 6.7) is not the person's hand, and what it does to
   * the camera leaves the framing automatic (`setPose`). What the rig does under it is `followFor`'s to say:
   * nothing while a piece of work is followed or the run plays; on the step in hand, which Story holds from the
   * moment it opens, a card that comes is framed for at once, and where the hold took
   * the camera to a step it stays. Once the hold is over, the framing it left owed is made: after a telling
   * that panned, the next view's card is kept clear of like any other.
   *
   * Not while a drag is in hand, a diagram is on its way onto the stage, or a capture renders. Nor while
   * presenting, which changes the stage's size: that frames by itself. Nor on a stage between two sizes (the
   * interface back after presenting, a dock that opens): its cards stand where the new stage has them while
   * the camera still draws the old one, and the resize that is on its way frames, once (`sizeOnItsWay`). What
   * is passed over is looked at again at the next turn.
   */
  private watchFree(): void {
    if (!this.autoFit) return
    const ui = useUI.getState()
    // Before a room nothing floats but a slide's title (`standsBeforeARoom`): one that grows is framed for.
    if (ui.exporting || (ui.presenting && this.free() === null)) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    // A card that is a hair wider for the words it holds just now has not come, gone or grown.
    const changed = !samePart(this.free(), this.framedInto, FREE_STEP)
    if (!changed && !this.owed) return
    if (ui.gesture !== null || ui.diagramTransition !== null) return
    const resizing = this.betweenSizes() && ++this.sizeWaits <= SIZE_WAITS
    if (!resizing) this.sizeWaits = 0
    this.follow('card', followFor({ changed, owed: this.owed, hand: this.hand(), settling: this.settling(), resizing }))
  }

  /**
   * Whether the page has given the stage another size than the camera was last measured for (`sizeOnItsWay`).
   * The box asked is the one react-three-fiber measures for the stage's size, the canvas's parent: the canvas
   * itself keeps the old size until that measure has arrived, and `resize` with it.
   */
  betweenSizes(): boolean {
    return sizeOnItsWay(this.camera.canvas.parentElement?.getBoundingClientRect(), this.camera.viewport)
  }

  /** The 3D view through the lens: the only view in which layers fade or are revealed as the camera moves. */
  private lensView(): boolean {
    return this.mode === '3d' && this.projection === 'perspective' && this.camera.kind === 'perspective'
  }

  /** The stage changed size. */
  resize(): void {
    const previous = this.camera.measure()
    const { width, height } = this.camera.viewport
    if (previous === null || width < 1 || height < 1) return
    this.configure()
    const exporting = useUI.getState().exporting
    // Where the playback's hold has taken the camera (`owed`) it stays through a change of size, like a camera
    // the person placed: the hold is still following, and the framing is made when it is over. So does a kept
    // view that is out, whatever fit took it there: home is framed for this stage when it is given back.
    if (this.autoFit && !this.owed && !exporting && !this.viewIsOut()) {
      this.frameAll(true)
      this.settle(FREE_SETTLE_RESIZED)
    } else if (!this.motion.moving && previous > 0 && previous !== height) {
      // A whiteboard keeps its size on screen when its window is resized, so the lens backs off or closes in to
      // match. While an export renders it is the other way round: the picture must stay the same at any size.
      const c = this.controls
      if (this.camera.kind === 'perspective' && !exporting) c.setDistance((c.distance * height) / previous)
      else if (this.camera.kind === 'orthographic' && exporting) void c.zoomTo((this.camera.parallel.zoom * height) / previous, false)
    }
    this.camera.settle()
    this.publish(true)
    this.camera.invalidate()
  }

  /* ------------------------------------------------------------ the look */

  /** The look that goes with a mode and projection: how much lens, and how flat. */
  private look(): { perspective: number; flat: number } {
    return { perspective: this.mode === '3d' && this.projection === 'perspective' ? 1 : 0, flat: this.mode === '2d' ? 1 : 0 }
  }

  private framing(what: FitSubject, azimuth: number, polar: number, opts: Pick<FramingOptions, 'padding' | 'free' | 'into' | 'closest' | 'back' | 'legend'> = {}): Framing | null {
    const spatial = this.mode === '3d'
    const { padding, into, closest, back } = opts
    const free = opts.free === undefined ? this.free() : opts.free
    // After the free part, of the same reading of the page: on a stage of another size the legend is where the new stage has it.
    const legend = opts.legend === undefined ? legendNowOf(this.camera.viewport) : opts.legend
    // Whatever is framed goes into the part of the stage that nothing floats over, and that part is remembered:
    // a framing that stays the automatic one is looked at again when the part changes (`watchFree`). Whoever
    // asks is about to put the camera there, or to compare it with where it is: nothing is owed from here.
    this.framedInto = into ?? free
    this.owed = false
    const framed = frameContent(what, azimuth, polar, this.camera.viewport, {
      spatial,
      lens: spatial && this.projection === 'perspective',
      padding,
      free,
      into,
      closest,
      back,
      legend,
    })
    this.framedBeside = { legend, strip: framed?.strip !== undefined }
    return framed
  }

  /**
   * A fit of everything was asked for, from this angle. The size it gives the drawing on the whole stage is how
   * close the rig may come back by itself, whatever card the fit was made beside; and no hand is at work on
   * what it framed.
   */
  private asked(from: Pick<Placement, 'azimuth' | 'polar'>): void {
    const spatial = this.mode === '3d'
    this.askedOnGround = sizeOnWholeStage(from.azimuth, from.polar, this.camera.viewport, { spatial, lens: spatial && this.projection === 'perspective' })
    this.built = null
    this.atWork = false
  }

  /**
   * What a framing of everything is that nobody asked for as a fit, because the stage changed size or is seen
   * from another angle (`framingUnasked`): a line begun on an empty stage keeps the size it was begun at.
   */
  private unasked(): Unasked {
    const ui = useUI.getState()
    return framingUnasked({ factory: ui.appMode === 'factory', begun: this.built !== null, presenting: ui.presenting })
  }

  /**
   * What such a framing is held by: a line begun on an empty stage stands where the hand left the camera for as
   * long as that view shows every shape, and else comes no closer than it was begun at. Where the camera stood
   * on another stage, or at another angle, is no measure of how close this one may come.
   */
  private heldBy(how: Unasked, to: View): Pick<FramingOptions, 'closest' | 'back'> {
    if (how !== 'keep') return {}
    return { closest: closestByItself({ stands: 0, scale: Infinity, asked: this.askedOnGround, building: false }), back: this.builtFrom(to) }
  }

  /** Where the hand left the camera, for a camera that is going to look the same way: seen from another angle, or through another lens, it is no place of that view's. */
  private builtFrom(to: View): View | undefined {
    return this.built && looksAs(this.built, to) ? this.built : undefined
  }

  /** Everything was framed anew, from this angle: no hand is at work on it, and a fit that was asked for is the size the drawing comes back to. */
  private framedAll(how: Unasked, from: Pick<Placement, 'azimuth' | 'polar'>): void {
    if (how === 'asked') this.asked(from)
    else this.atWork = false
  }

  /**
   * While the framing is still the automatic one, a change of angle re-frames instead of keeping the old target.
   * `how`: left out, what a framing nobody asked for is (`unasked`); a document that opens asks for its fit.
   */
  private reframe(to: View, how: Unasked = this.unasked()): void {
    // Not where the playback's hold has taken the camera: the step or the work it follows stays in view from the new angle.
    if (!this.autoFit || this.owed) return
    const framing = this.framing('all', to.azimuth, to.polar, this.heldBy(how, to))
    if (!framing) return
    to.target = framing.target
    to.scale = framing.scale
    this.framedAll(how, to)
  }

  /**
   * Frames everything, at once, keeping the viewing angle; keeps doing so until the camera is placed by hand.
   * `resized`: the stage has just changed size, so what floats over it is measured afresh (the boxes read a
   * moment ago stand where the bars and cards stood on the stage as it was), and nobody asked for this fit
   * (`unasked`).
   */
  private frameAll(resized = false): void {
    this.autoFit = true
    const to = this.motion.goal()
    const how = resized ? this.unasked() : 'asked'
    const framing = this.framing('all', to.azimuth, to.polar, { free: this.free(resized), ...this.heldBy(how, to) })
    if (!framing) return
    to.target = framing.target
    to.scale = framing.scale
    this.framedAll(how, to)
    if (this.motion.retarget(framing)) return
    this.camera.write(to, this.camera.kind)
    this.shownScale = framing.scale
    this.publish(true)
    this.camera.invalidate()
  }

  private arrived(): void {
    // The last frame of a keyboard zoom is still the user zooming, and the read-out takes its step before it is told.
    if (this.keyZoom) {
      if (!this.zoomRides) this.zoomed = this.keyZoom
      this.followZoom(true)
    }
    this.keyZoom = null
    // Sent somewhere at once: whoever asks next (a command run straight after) gets the zoom of that place.
    if (this.placing) this.shownScale = this.camera.scale
    // Whole turns picked up while orbiting mean nothing; drop them so angles stay small.
    this.controls.normalizeRotations()
    this.gate.setLocked(false)
    // Where a capture puts the camera is the exporter's business, and the pose it puts back at the end is the
    // stage's own, focus and all: the camera is handed back exactly as it was found.
    this.refocusPending = !useUI.getState().exporting
    this.publish(true)
    this.camera.invalidate()
  }

  /** Tells the sheets, the grid, the lights and the zoom read-out where the camera is. */
  private publish(now: boolean): void {
    const view = this.camera.read()
    stageView.flat = view.flat
    stageView.scale = view.scale
    stageView.targetX = view.target.x
    stageView.targetY = view.target.y
    stageView.targetZ = view.target.z
    stageView.width = this.camera.viewport.width
    stageView.height = this.camera.viewport.height
    // Whatever the focus did since `followZoom` looked (it slides to stay on the diagram) was not a zoom.
    this.scaleSeen = view.scale
    this.readout.report(this.shownScale * 100, now)
  }

  /* ------------------------------------------------ modes and projections */

  /** Leaving the 3D view: where the camera stands is kept for a view that follows the drawing and will come back at this angle. */
  private leave3d(from: View): void {
    const framed = this.autoFit && !this.owed && from.polar > FLAT_POLAR ? this.framing('all', from.azimuth, from.polar, this.heldBy(this.unasked(), from)) : null
    this.left3d = framed && { stood: { target: from.target.clone(), scale: from.scale }, framed }
  }

  /**
   * Back in the 3D view, framed anew (`reframe`). Where that framing is the one the view left on, nothing has
   * changed that the framing follows, and the camera goes back where it stood.
   */
  private return3d(to: View): void {
    const left = this.left3d
    this.left3d = null
    if (!left || !this.autoFit || this.owed || !framedAs(left.framed, to)) return
    to.target = left.stood.target
    to.scale = left.stood.scale
  }

  private setMode(mode: ViewMode, animate: boolean): void {
    if (mode === this.mode) return
    this.viewTaken()
    const to = this.motion.goal()
    if (this.mode === '3d') this.leave3d(to)
    // Not straight down: coming back to that, the 3D view would open looking exactly like the flat one.
    if (this.mode === '3d' && to.polar > FLAT_POLAR) this.remembered = { azimuth: wrapAngle(to.azimuth), polar: to.polar }
    else if (this.mode === '3d') this.remembered = { azimuth: ISO_AZIMUTH, polar: ISO_POLAR }
    this.mode = mode
    this.configure()
    Object.assign(to, mode === '2d' ? PRESETS.top : this.remembered, this.look())
    this.reframe(to)
    if (mode === '3d') this.return3d(to)
    this.sent()
    void this.motion.go(to, animate ? DURATION.mode : 0)
  }

  private setProjection(projection: Projection, animate: boolean): void {
    if (projection === this.projection) return
    this.viewTaken()
    this.projection = projection
    if (this.mode !== '3d') return
    const to = this.motion.goal()
    Object.assign(to, this.look())
    this.sent()
    void this.motion.go(to, animate ? DURATION.projection : 0)
  }

  /** Presets, the view cube and tilted poses only exist in the 3D view: asking for one switches to it. */
  private enter3d(): void {
    if (this.mode === '3d') return
    this.mode = '3d'
    this.configure()
    // The store subscription finds the rig already there and leaves the move to the caller.
    useUI.getState().setViewMode('3d')
  }

  private documentReplaced(): void {
    this.viewTaken()
    this.remembered = { azimuth: ISO_AZIMUTH, polar: ISO_POLAR }
    this.autoFit = true
    this.owed = false
    this.settle()
    const to = this.motion.goal()
    Object.assign(to, this.mode === '2d' ? PRESETS.top : this.remembered, this.look())
    this.reframe(to, 'asked')
    this.sent()
    void this.motion.go(to, 0)
  }

  /** Limits, speeds and bindings of the controls for the state the editor is in right now. */
  private configure(): void {
    const ui = useUI.getState()
    configureControls(this.controls, {
      spatial: this.mode === '3d',
      parallel: this.camera.kind === 'orthographic',
      hand: ui.tool === 'hand',
      alt: this.alt,
      shift: this.shift,
      leftDrag: this.leftDrag,
      rightDrag: rightDragDoes(gesturesInUse()),
      holding: this.dragHeld,
      viewportHeight: this.camera.viewport.height,
    })
  }

  /* -------------------------------------------------------------- CameraApi */

  private setView(preset: ViewPreset, animate: boolean): void {
    this.viewTaken()
    const to = this.motion.goal()
    this.enter3d()
    Object.assign(to, PRESETS[preset], this.look())
    this.reframe(to)
    this.sent()
    void this.motion.go(to, animate ? DURATION.view : 0)
  }

  /** Looks at the target from the given direction (target → camera): the faces, edges and corners of the view cube. */
  lookFrom(direction: THREE.Vector3): void {
    this.viewTaken()
    const to = this.motion.goal()
    this.enter3d()
    const d = direction.clone().normalize()
    // Straight up or down there is no heading: keep the nearest quarter turn so the diagram does not spin.
    const quarter = Math.PI / 2
    const azimuth = Math.hypot(d.x, d.z) < 1e-6 ? Math.round(to.azimuth / quarter) * quarter : Math.atan2(d.x, d.z)
    Object.assign(to, { azimuth, polar: Math.min(Math.acos(clamp(d.y, -1, 1)), MAX_POLAR) }, this.look())
    this.reframe(to)
    this.sent()
    void this.motion.go(to, DURATION.view)
  }

  private fit(what: FitSubject, opts: FitOptions): void {
    // While a view is out a fit is the keeper's going. From the call of `giveViewBack` the view is the person's again: a fit that finds the way home in the air takes the camera from it.
    if (this.keptView?.home) this.forgetKeptView()
    // The least move is no fit: it frames nothing anew, leaves the automatic framing as it is, and the camera
    // is not sent anywhere (the read-out keeps its number through a slide). It is asked for shapes, or for all;
    // the selection is fitted, as the contract says (`FitOptions.least`). Where the caller names a part of the
    // stage, the shapes are kept in that part.
    if (opts.least && what !== 'selection') {
      // Where the view was left for shapes the hand asked for (one it sent to another layer, out of the window)
      // is where the hand's work left the camera.
      if (this.keepInView(what, opts.animate !== false, opts.into, opts.arriving)) this.keepLeftByHand({ into: opts.into !== undefined })
      return
    }
    const to = this.motion.goal()
    // Asked for now, so the bars and cards are read from the page now: framed into a reading a moment old, a
    // card that has come to its place since would be framed for at the next look of the stage, a second move.
    const framing = this.framing(what, to.azimuth, to.polar, { padding: opts.padding, into: opts.into, free: this.free(true) })
    if (!framing) return
    // Everything, framed: that is the automatic framing, and it is automatic again from here (key 1 re-arms it,
    // and so does the fit a diagram gets when it comes onto the stage). Not into a part the caller named: that
    // is a place somebody chose, and the next look at the stage would frame it away.
    const { selection } = useUI.getState()
    this.autoFit = !opts.into && (what === 'all' || (what === 'selection' && selection.nodeIds.length + selection.edgeIds.length === 0))
    to.target = framing.target
    to.scale = framing.scale
    if (this.autoFit) this.asked(to)
    this.sent()
    // A caller may ask for a move that starts fast and settles (the close-in before a shape explodes).
    const ease = (opts as FitOptions & { ease?: 'out' }).ease === 'out' ? easeOut : undefined
    this.framingGoes(to, opts.animate !== false ? DURATION.fit : 0, ease)
  }

  /**
   * What the read-out comes to say where a zoom asked now ends, before that zoom's own factor (see `shownScale`).
   * A parallel camera has one zoom, and a camera that is being sent says what it finds there: both say the scale
   * of where the camera is going. Else the zoom carries the read-out by the factor the camera's scale still
   * changes by.
   */
  private shownWhereZoomEnds(to: View): number {
    if (this.camera.kind === 'orthographic' || this.placing) return to.scale
    return this.motion.moving ? this.shownScale * (to.scale / this.camera.scale) : this.shownScale
  }

  private zoomBy(factor: number, animate: boolean): void {
    if (!(factor > 0) || !Number.isFinite(factor)) return
    const to = this.motion.goal()
    // The limit is on what the read-out says, so the two agree: at 1600 % the keys stop.
    const shown = this.shownWhereZoomEnds(to)
    const applied = limitScale(shown, shown * factor) / shown
    to.scale *= applied
    const direction: ZoomDirection | null = applied > 1 ? 'in' : applied < 1 ? 'out' : null
    if (direction) {
      // The keys and buttons zoom about the middle of the view: that is what such a zoom is aimed at.
      const rect = this.camera.canvas.getBoundingClientRect()
      noteZoom(this.camera, direction, rect.left + rect.width / 2, rect.top + rect.height / 2)
    }
    this.nudge(to, animate)
    // A step that the limit stops leaves a zoom that rides on this move as it is.
    if (direction) {
      this.keyZoom = direction
      this.zoomRides = false
    }
    this.zoomed = direction
    if (!animate && direction) {
      // Applied at once: the read-out is right for whoever asks before the next frame.
      this.shownScale *= applied
      this.scaleSeen = this.camera.scale
    }
  }

  /** Zooms to a per cent of the read-out, reckoned from what it says where the view comes to rest and not on the way there. */
  private zoomTo(percent: number, animate: boolean): void {
    const shown = this.shownWhereZoomEnds(this.motion.goal()) * 100
    if (shown > 0) this.zoomBy(percent / shown, animate)
  }

  /** Scroll semantics: positive dx moves the view right over the diagram, positive dy moves it down. */
  private panBy(dx: number, dy: number, animate: boolean): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
    const to = this.motion.goal()
    const { right, up } = viewBasis(to.azimuth, to.polar)
    to.target.addScaledVector(right, dx / to.scale).addScaledVector(up, -dy / to.scale)
    // Two fingers on a trackpad pan at once, and may do so while they pinch, or straight after: the zoom still in
    // hand from the pinch carries on.
    this.nudge(to, animate, true, !animate)
  }

  /** Positive azimuth carries the camera counter-clockwise seen from above; positive polar lowers it toward the horizon. */
  private orbitBy(azimuthDeg: number, polarDeg: number, animate: boolean): void {
    if (this.mode !== '3d' || !Number.isFinite(azimuthDeg) || !Number.isFinite(polarDeg)) return
    const to = this.motion.goal()
    to.azimuth += azimuthDeg * DEG
    to.polar = clamp(to.polar + polarDeg * DEG, 0, MAX_POLAR)
    // Not the short way round: an orbit of 270° means 270°.
    this.nudge(to, animate, false)
  }

  /**
   * A small step from the keyboard: quick, and easing out so that a held key reads as one continuous motion.
   * It takes over from a wheel zoom that is still gliding, unless `keepGlide` says the two go together.
   */
  private nudge(to: View, animate: boolean, shortestTurn = true, keepGlide = false): void {
    // A key's zoom, pan or orbit (and the zoom buttons, the view cube, two fingers on a trackpad) is the person's
    // move as a turn of the wheel is, and of it too the camera shows nothing before the rig's own turn: said
    // first, so that the playback's hold lets go before it hands a pose that would end the move (6.7;
    // lead-addenda 67).
    this.viewTaken()
    noteWheelTurn()
    this.autoFit = false
    // A key's zoom that still glides ends where it was going, on the move that takes it over.
    this.zoomRides = animate && this.motion.moving && this.keyZoom !== null
    if (!this.zoomRides) this.keyZoom = null
    if (!keepGlide) this.glide.cancel()
    void this.motion.go(to, animate ? DURATION.nudge : 0, easeOut, shortestTurn)
  }

  private getPose(): CameraPose {
    return viewToPose(this.camera.read(), this.mode === '3d' ? this.projection : 'orthographic', this.camera.viewport.height)
  }

  private setPose(pose: CameraPose, animate: boolean): Promise<void> {
    this.viewTaken()
    const placed = poseToView(pose, this.camera.viewport.height)
    const projection: Projection = pose.projection === 'perspective' ? 'perspective' : 'orthographic'
    const to = this.motion.goal()
    const was = { azimuth: to.azimuth, polar: to.polar, perspective: to.perspective, flat: to.flat }
    const hand = this.hand()
    // The 2D view can only show a straight-down, north-up, parallel picture; anything else is a 3D viewpoint.
    if (this.mode === '2d' && (projection === 'perspective' || !isTopDown(placed.azimuth, placed.polar))) this.enter3d()
    if (this.mode === '3d' && projection !== this.projection) {
      this.projection = projection
      useUI.getState().setProjection(projection)
    }
    Object.assign(to, placed, this.look())
    if (this.mode === '2d') Object.assign(to, PRESETS.top)
    // A pose that is the automatic framing (the way back out of an exploded shape, say) keeps it automatic.
    const automatic = (framing: Framing | null) => framedAs(framing, to)
    const before = this.framedInto
    const beside = this.framedBeside
    const kept = this.autoFit
    this.autoFit = automatic(this.framing('all', to.azimuth, to.polar))
    if (this.autoFit) this.asked(to)
    // So does the automatic framing of the stage as it was a moment ago, where a card has come or gone since and
    // the view has not followed yet: it is still to follow (`watchFree`); and the one made beside the legend as
    // it was, which no framing follows.
    const stageBefore = !samePart(before, this.framedInto) || !samePart(beside.legend, this.framedBeside.legend)
    if (!this.autoFit && stageBefore) this.autoFit = automatic(this.framing('all', to.azimuth, to.polar, { free: before, legend: beside.legend }))
    // And a move of the playback's hold (6.7) is not the person's: it takes the camera to a step or to a piece
    // of work, and the framing is as automatic as it was. The camera is no longer where that framing puts it,
    // so the framing is owed, for the part it was last made for, until the hold is over (`watchFree`).
    if (!this.autoFit && kept && holdsPose(hand, animate, was, to)) {
      this.autoFit = true
      this.owed = true
      this.framedInto = before
      this.framedBeside = beside
    }
    this.sent()
    return this.motion.go(to, animate ? DURATION.pose : 0)
  }

  /* ----------------------------------------------------------------- input */

  acceptsInput(): boolean {
    return this.gate.open
  }

  setModifiers(alt: boolean, shift: boolean): void {
    if (alt === this.alt && shift === this.shift) return
    this.alt = alt
    this.shift = shift
    this.configure()
  }

  holdDrag(hold: boolean): void {
    if (this.dragHeld === hold) return
    this.dragHeld = hold
    this.configure()
  }

  dragStarted(kind: DragKind | null, clientX: number, clientY: number): void {
    if (kind) {
      this.viewTaken()
      this.motion.stop()
      this.glide.cancel()
      this.keyZoom = null
      this.autoFit = false
      if (this.mode === '3d') {
        // Pan at the depth of what was grabbed, so it stays under the pointer; orbit about the diagram.
        if (kind === 'pan' && this.camera.kind === 'perspective') focusUnderPointer(this.camera, clientX, clientY)
        else if (kind === 'orbit') keepFocusOnContent(this.camera)
        // Moving the focus is not a pinch, and not a zoom.
        this.pinchDistance = 0
        this.scaleSeen = this.camera.scale
      }
    }
    this.announce(kind)
  }

  dragChanged(kind: DragKind | null): void {
    if (kind) this.autoFit = false
    this.announce(kind)
  }

  dragEnded(): void {
    this.announce(null)
    this.refocusPending = true
    this.camera.invalidate()
  }

  wheel(step: number, clientX: number, clientY: number): void {
    if (!this.acceptsInput()) return
    this.viewTaken()
    noteWheelTurn() // said before any of the zoom is made: the playback's hold lets go, and hands the camera no pose that would end it (6.7)
    this.motion.stop()
    this.keyZoom = null
    this.autoFit = false
    noteZoom(this.camera, step > 0 ? 'in' : 'out', clientX, clientY)
    this.glide.add(this.camera, step, clientX, clientY)
  }

  /** Ignores the press in progress (it landed on the view cube), until the button comes up. */
  blockPress(): void {
    this.gate.blockPress()
  }

  /** The press that is ignored is over though its end was never heard: the next drag is the camera's again. */
  pressIsOver(): void {
    this.gate.pressIsOver()
  }

  /** The left press that is down moves the view (it went down on an empty place), until the button comes up. */
  private leftDragMoves(kind: DragKind): void {
    const handedAlready = this.leftDrag !== null
    this.leftDrag = kind
    this.configure()
    if (handedAlready) return
    const release = (): void => {
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      this.leftDrag = null
      this.configure()
    }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
  }

  /** Publishes "the user is panning / orbiting" for the cursor and the status bar, without stepping on other gestures. */
  private announce(kind: DragKind | null): void {
    const ui = useUI.getState()
    if (kind) {
      if (ui.gesture !== null && ui.gesture !== this.gesture) return
      this.gesture = kind
      ui.setGesture(kind)
    } else if (this.gesture) {
      if (ui.gesture === this.gesture) ui.setGesture(null)
      this.gesture = null
    }
  }

  private isIdle(): boolean {
    return !this.motion.moving && !this.glide.pending && !this.awake && this.controls.pointerCount === 0
  }
}

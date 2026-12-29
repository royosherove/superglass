import { addAfterEffect, addEffect, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { CylinderGeometry } from 'three'
import type { Camera, Group, Mesh, Object3D } from 'three'
import { useRun } from '../../factory'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { dialogStands, inFloatingLayer } from '../../ui/kit/focus'
import { refreshHoverSoon } from '../handles/hover'
import { shapeCorners } from '../hereMarker/corners'
import { isPrimaryPress } from '../interaction/pointer'
import { personZooms, viewMovedSinceHand, viewOnlyZoomedSinceHand } from '../interaction/viewAtHand'
import { handedToTheStage, stageIsAReaders } from '../readersStage'
import { pageIsFilm } from '../stage/cubeShown'
import { diagramAsDrawn } from '../stage/drawn'
import { askHand } from '../stage/handCursor'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { stageView } from '../stage/viewState'
import { graphicsEpoch } from '../stageSurface'
import { createKeep, inKept, keptArea } from './keep'
import type { Point } from './keep'
import { createModelMaker } from './make'
import type { Model } from './make'
import { GO_MS, ROUND_POINTS } from './measures'
import { glideAt, goSize, grownPart, lastStep, nextStepIn, popSize, slowFrame, turnAngle, turnedAfter, turnRests, turns } from './motion'
import { partWay, placeGrown, placeModel, placeStanding, swollen } from './place'
import type { DrawnAt, Placed } from './place'
import { roomOf } from './room'
import { roundOf } from './round'
import type { Round } from './round'
import { createModelPress, rayTaker } from './press'
import type { ModelPress } from './press'
import { sightOf } from './sight'
import { createRest, keptFor, pointerOnModel, saidFor, sayOfModel, viewTakes } from './state'
import { answers } from './when'
import type { Facts } from './when'

/** A model and the shape it is of. */
interface Raised {
  nodeId: ID
  model: Model
}

/** The model that stands over its shape, with the unseen round that takes the pointer for it. */
interface Standing extends Raised {
  press: ModelPress
  raycast: Mesh['raycast']
  /** The round that holds the model at every angle of its turn: the model is placed by it and pressed on it. */
  round: Round
  /** When it began to come, on the clock of `performance.now()`. */
  cameAt: number
  /** It came after a slow frame of the stage: whole at once. */
  cameWhole: boolean
  /** When it began to go; null while it stands. */
  goingAt: number | null
  /** How long it has turned, in milliseconds, and when its last step was drawn; null before its first. */
  turned: number
  steppedAt: number | null
  /** What the frame of its last step took, and whether two slow steps in a row have ended its turn. */
  stepTook: number
  stopped: boolean
  /** In hand: the pointer is on it, or has not yet left the box of the grown model. */
  inHand: boolean
  /**
   * How far it is grown toward its grown place, from 0 to 1: as it was drawn last; as it was when `inHand`
   * last changed, when that was, and whether the frame before was slow.
   */
  grown: number
  grownFrom: number
  grownAt: number
  grownWhole: boolean
  /** Where it stood, small, in the last frame that had a place for it: it keeps that side of its shape (`placeStanding`). Null before its first place. */
  small: Placed | null
  /** How wide it stands against its shape on the screen since a zoom first carried it: as it was before that zoom. Null until then. */
  ofShape: number | null
  /** The side it came on and how wide it was there, as it stood before that zoom: once the zoom has ended it goes back there (`placeStanding`). Null until then. */
  came: Placed | null
  /** Where it was drawn in the frame before; null where that frame had no place for it. */
  at: DrawnAt | null
  /** It glides to another side of its shape: from where it was drawn when it took that side, and when that was. Null while it stands. */
  glide: { from: DrawnAt; since: number } | null
}

/** Where the pointer is in the window. */
type Hand = Pick<PointerEvent, 'clientX' | 'clientY'>

/** Where a model stands in a frame, and where it stands grown under the pointer: null where no larger size has a place, or none was asked for. */
interface Places {
  small: Placed
  grown: Placed | null
}

/** A round of radius one and height one: its corners are where the points of a `Round` stand. */
const UNIT_ROUND = new CylinderGeometry(1, 1, 1, ROUND_POINTS)
/** A key that only goes with another does not take a model away. */
const GOES_WITH_ANOTHER: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'])

/** Where the model of the diagram inside a shape stands in this frame, and grown where `grows` asks for it of the place it has; null where it has no place. What floats on the canvas is read once for both. `rests`: no zoom runs in this frame. */
function placedOver(doc: ArchDocument, node: NodeItem, { model, round, small: stood, ofShape, came, inHand, grown }: Standing, camera: Camera, size: { width: number; height: number }, scene: Object3D, rests: boolean, grows: (small: Placed) => boolean): Places | null {
  const corners = shapeCorners(doc, node)
  const top = { x: node.position.x, y: Math.max(...corners.map((corner) => corner.y)), z: node.position.z }
  const sight = sightOf(camera, top, size)
  if (!sight) return null
  const room = roomOf(size, node.id, scene, sight.draws)
  const small = stood ? placeStanding({ side: stood.side, ofShape, before: stood, inHand: inHand || grown > 0, came, rests }, top, corners, model.corners, sight, room, round.points) : placeModel(top, corners, model.corners, sight, room, round.points)
  return small && { small, grown: grows(small) ? placeGrown(small, top, corners, model.corners, sight, room, round.points) : null }
}

/** What the stage, the hand and the maker of the models say now: every fact of `answers` is read here. */
function factsNow(pointer: string, cameAnew: boolean, makerBroken: boolean): Facts {
  const ui = useUI.getState()
  const { nodeIds, edgeIds } = ui.selection
  const alone = nodeIds.length === 1 && edgeIds.length === 0 ? nodeIds[0] : null
  const focused = document.activeElement
  return {
    doc: diagramAsDrawn(),
    viewMode: ui.viewMode,
    flat: stageView.flat,
    tool: ui.tool,
    selected: nodeIds,
    alone,
    cameAnew,
    film: pageIsFilm(ui),
    pointer,
    presenting: ui.presenting,
    readers: stageIsAReaders(),
    exporting: ui.exporting,
    swapping: ui.diagramTransition !== null,
    gesture: ui.gesture !== null,
    typing: ui.editing !== null,
    // The status bar asks the same of a window over the stage (`windowOpen`, src/ui/chrome/useStatus.ts).
    windowOpen: dialogStands() || (focused !== null && inFloatingLayer(focused)),
    runPlays: useRun.getState().playing,
    makerBroken,
  }
}

/**
 * The small 3D model of the diagram inside a shape, over that shape while the pointer rests on it in the 3D view.
 * It is drawn after everything of the stage and over it. A click on it goes inside the shape. It swells into
 * place about its foot and then turns slowly about its upright axis (./motion.ts); while the pointer is on it,
 * it is grown to double its size where its side of the shape has room for that (`placeGrown`, ./place.ts). It stays while the pointer is on the shape, on the model or on the way between
 * them, and shrinks away when the pointer has left them. It goes at once with a press anywhere else, a key
 * that is no zoom, a gesture or a move of the view that is no zoom of the person (`viewTakes`, ./state.ts), and
 * when something else takes the stage (`answers`, ./when.ts): it is hidden in that very moment, so it is in no
 * picture, and comes back only when the hand has moved and rested anew. Through a zoom of the person it stays
 * beside its shape, as large against it as it was, and turns on; a zoom brings no model.
 * On the stage of a reader (../readersStage.ts) no model is made of a diagram that the stage would not show, and
 * the model goes at once when the pointer leaves the page, as the stage tells it.
 * Nothing of it is on the stage, and none of the 3D export's code is asked for, until a pointer comes onto a shape
 * that may get a model.
 */
export function Miniature() {
  const gl = useThree((three) => three.gl)
  const get = useThree((three) => three.get)
  const invalidate = useThree((three) => three.invalidate)
  const holder = useRef<Group>(null)
  /** What turns in the holder: the model. The round that takes the pointer stands beside it and does not turn. */
  const turning = useRef<Group>(null)
  /** The model turned a step in the frame that is being drawn. */
  const stepped = useRef(false)
  const [standing, setStanding] = useState<Standing | null>(null)
  /** Where the standing model was headed in the last frame: its small place, or its grown one while it is in hand. */
  const drawn = useRef<Placed | null>(null)
  /** The model that is up, as the effect below has it: React may not have rendered it yet, or may still show the one before. */
  const up = useRef<Standing | null>(null)
  /** Takes the standing model away. */
  const away = useRef(() => {})
  /** Takes the standing model away where it may not be there any more, and says whether it did. */
  const wentUnfit = useRef<() => boolean>(() => false)
  /** A key went down under the standing model, and no frame has yet heard from the rig whether it zoomed. */
  const keyed = useRef(false)
  /** Hears in every frame of the standing model whether the person zoomed in it. */
  const zoomHeard = useRef<(zooming: boolean) => void>(() => {})

  useEffect(() => {
    const canvas = gl.domElement
    // The stage of a reader has a question about the diagram inside a shape; on the canvas of the app nobody is asked.
    const maker = createModelMaker(undefined, (doc, holder, waits) => handedToTheStage().showsInside?.(doc, holder, waits) ?? Promise.resolve(true))
    const rest = createRest()
    let keep = createKeep()
    let press: ModelPress | null = null
    let pointer = 'mouse'
    /** Where the hand last moved the pointer to. */
    let hand: Hand | null = null
    /** Takes back the hand cursor that the model asked for; null while the pointer is not on it. */
    let handBack: (() => void) | null = null
    /** A zoom has carried the standing model, and the pointer at rest has not been asked since. */
    let carried = false
    let over: ID | null = null
    /** The shape whose model is shrinking away: it is no longer `over`. */
    let going: ID | null = null
    /** When the last frame of the stage began, and how long it took of the main thread. */
    let frameBegan = 0
    let frameTook = 0
    /** The one timer by which the turn asks its next step. */
    let stepping = 0
    let movedAt = performance.now()
    /** The turn rests under a pointer that has not moved for a long time. */
    let turnRested = false
    let raising: ID | null = null
    /** Which graphics the models' shaders were made ready for (`graphicsEpoch`); none yet. */
    let compiledFor = -1
    let timer = 0
    let leaving = 0
    /** How often the pointer has left the page of the stage. */
    let leaves = 0
    /** How often a press or a key has come: the question that a rest asked before it is waited for no more. */
    let acts = 0
    let alive = true

    /** The model is in hand from the moment the pointer is on it until the pointer is outside the box of the grown model. */
    const hands = (inHand: boolean) => {
      const model = up.current
      if (!model || model.inHand === inHand) return
      model.inHand = inHand
      // It moves on from where it was drawn last: a hand that leaves half-way turns the growth round with no jump.
      model.grownFrom = model.grown
      model.grownAt = performance.now()
      model.grownWhole = slowFrame(frameTook)
      sayOfModel({ inHand })
      invalidate()
    }
    const says = (onModel: boolean) => {
      sayOfModel({ pointerOn: onModel })
      // The hand is asked for while the pointer is on the model, and this asking taken back when it leaves: a
      // name tab that the pointer crossed on its way here lets go of its own a moment later (../stage/handCursor.ts).
      handBack?.()
      handBack = onModel ? askHand(canvas) : null
      if (onModel) hands(true)
    }
    const stand = (next: Raised | null) => {
      window.clearTimeout(leaving)
      window.clearTimeout(stepping)
      turnRested = false
      const before = press
      // What the old model takes back is heard by the stores: by then no model stands.
      over = null
      going = null
      press = null
      before?.letGo()
      keyed.current = false
      carried = false
      sayOfModel({ keeps: [], inHand: false, shape: next?.nodeId ?? null })
      over = next?.nodeId ?? null
      keep = createKeep()
      press = next ? createModelPress(next.nodeId, says) : null
      drawn.current = null
      const now = performance.now()
      // A model that glides to another side of its shape may pass over the shape under the pointer: it takes no ray until it stands.
      const raycast = rayTaker(now, () => going !== null || up.current?.glide != null)
      up.current = next && press ? { ...next, press, raycast, round: roundOf(next.model.corners), cameAt: now, cameWhole: slowFrame(frameTook), goingAt: null, turned: 0, steppedAt: null, stepTook: 0, stopped: false, inHand: false, grown: 0, grownFrom: 0, grownAt: now, grownWhole: false, small: null, ofShape: null, came: null, at: null, glide: null } : null
      // Hidden before React renders: a picture or a frame drawn in this very tick shows no model that has gone.
      // The frame callback shows the holder again for the model that is up.
      if (holder.current) {
        holder.current.visible = false
        holder.current.userData.whole = false
      }
      maker.stands(next?.model ?? null)
      setStanding(up.current)
      invalidate()
    }
    away.current = () => stand(null)
    const mayBe = (nodeId: ID, cameAnew: boolean) => answers(factsNow(pointer, cameAnew, maker.broken()), nodeId)
    const mayCome = (nodeId: ID) => useUI.getState().hoveredNodeId === nodeId && mayBe(nodeId, rest.cameAnew())
    /** A model that stands needs no pointer on its shape: what keeps it is the kept area (./keep.ts). */
    const stays = (nodeId: ID) => mayBe(nodeId, true)
    /** A model that may not be there any more goes at once and does not come back by itself: the hand moves and rests anew. */
    wentUnfit.current = () => {
      const shape = over ?? going
      if (shape === null || stays(shape)) return false
      rest.breaks()
      stand(null)
      return true
    }
    const tellMaker = (doc: ArchDocument) => maker.shows(doc, graphicsEpoch())
    /**
     * The pointer has left the model and its shape: the model shrinks to nothing and is then off the stage. From
     * this moment it takes no ray, says nothing of the pointer and keeps no area, and whatever takes a model away
     * takes it at once.
     */
    const go = () => {
      const model = up.current
      if (!model || prefersReducedMotion() || slowFrame(frameTook)) return stand(null)
      hands(false)
      going = over
      over = null
      press?.letGo()
      press = null
      sayOfModel({ keeps: [], shape: null })
      model.goingAt = performance.now()
      leaving = window.setTimeout(() => stand(null), GO_MS)
      invalidate()
    }
    /** Takes the model away once the pointer has been out of the kept area long enough. */
    const leaveWhenDue = () => {
      window.clearTimeout(leaving)
      const due = keep.due()
      if (due === null) return
      leaving = window.setTimeout(() => {
        if (over !== null && keep.gone(performance.now())) go()
      }, Math.max(0, due - performance.now()) + 1)
    }
    /** Whether the pointer is in the kept area; before the model's first frame, whether it is on the shape. */
    /** Where the pointer is on the canvas, in its pixels. */
    const onCanvas = (pointerAt: Hand): Point => {
      const frame = canvas.getBoundingClientRect()
      return { x: pointerAt.clientX - frame.left, y: pointerAt.clientY - frame.top }
    }
    const kept = (pointerAt: Hand): boolean => {
      const placed = drawn.current
      if (!placed) return useUI.getState().hoveredNodeId === over
      return inKept(keptArea(placed.shape, placed.box), onCanvas(pointerAt))
    }
    /** Whether the pointer is outside the box of the model as it stands in hand. */
    const leftHand = (pointerAt: Hand): boolean => {
      const box = drawn.current?.box
      if (!box) return true
      const at = onCanvas(pointerAt)
      return at.x < box.x || at.x > box.x + box.width || at.y < box.y || at.y > box.y + box.height
    }
    /**
     * The pointer is there under the standing model, by a move of the hand or because a zoom moved the model: a
     * model in hand that it has left is small again, and one whose kept area it has left goes in its own time.
     */
    const pointsAt = (pointerAt: Hand, now: number) => {
      if (over === null) return
      if (up.current?.inHand && leftHand(pointerAt)) hands(false)
      keep.points(kept(pointerAt), now)
      leaveWhenDue()
    }
    zoomHeard.current = (zooming) => {
      if (over === null) return
      if (zooming) {
        // A zoom is a move of the hand for the turn. No model goes while it runs: the pointer is asked once it
        // has ended, in the one frame more that is asked for here, with the view at rest.
        movedAt = performance.now()
        turnRested = false
        carried = true
        window.clearTimeout(leaving)
        return invalidate()
      }
      if (!carried) return
      carried = false
      if (hand) pointsAt(hand, performance.now())
      // What the model says of the pointer comes from the scene's look at it: asked anew where the pointer rests.
      refreshHoverSoon()
    }

    const raise = async (nodeId: ID) => {
      const doc = diagramAsDrawn()
      const diagramId = doc.nodes[nodeId]?.explodesTo
      if (!diagramId) return
      const leavesBefore = leaves
      /** The pointer is still on the page where it rested: a model made for a hand that has left stands nowhere. */
      const here = () => alive && leaves === leavesBefore
      const actsBefore = acts
      /** The rest that asks still stands: the pointer is on the shape, and no press and no key has come since. */
      const rests = () => here() && acts === actsBefore && useUI.getState().hoveredNodeId === nodeId
      tellMaker(doc)
      const model = await maker.make(doc, diagramId, nodeId, rests)
      if (!model || !here()) return
      // The first model's shaders, and the first after the graphics came back, are made ready before it is shown:
      // the frame that shows it does not wait for them.
      const graphics = graphicsEpoch()
      if (compiledFor !== graphics) await gl.compileAsync(model.group, get().camera, get().scene)
      compiledFor = graphics
      // A diagram that changed meanwhile, and a model that was dropped meanwhile, get their model at the next rest.
      if (here() && maker.good(model, diagramAsDrawn(), diagramId) && mayCome(nodeId)) stand({ nodeId, model })
    }
    /**
     * The pointer has left the page of the stage, which hears no move of it from then on: the model goes at once
     * and does not shrink away, the rest is broken and what waited for it is dropped, and a model that is being
     * made does not stand. None comes until the hand has moved on the page and rested anew.
     */
    const leftThePage = () => {
      leaves++
      rest.breaks()
      window.clearTimeout(timer)
      if (over !== null || going !== null) stand(null)
    }

    const look = () => {
      const nodeId = rest.on(performance.now())
      if (nodeId === null) return wait()
      if (nodeId === over || nodeId === raising) return
      if (viewMovedSinceHand()) return rest.breaks()
      if (!mayCome(nodeId)) return
      raising = nodeId
      void raise(nodeId).finally(() => {
        raising = null
      })
    }
    /** Looks again when the pointer will have come to rest. */
    function wait() {
      window.clearTimeout(timer)
      const due = rest.due()
      if (due !== null) timer = window.setTimeout(look, Math.max(0, due - performance.now()) + 1)
    }

    const settle = () => {
      const hovered = useUI.getState().hoveredNodeId
      rest.hovers(hovered, performance.now())
      wentUnfit.current()
      tellMaker(diagramAsDrawn())
      if (hovered !== null && mayBe(hovered, rest.cameAnew())) maker.ask()
      wait()
    }
    const moved = (event: PointerEvent) => {
      pointer = event.pointerType
      const now = performance.now()
      movedAt = now
      if (turnRested) {
        turnRested = false
        invalidate()
      }
      rest.moves(event.clientX, event.clientY, now)
      hand = { clientX: event.clientX, clientY: event.clientY }
      pointsAt(hand, now)
      wait()
    }
    const pressed = (event: PointerEvent) => {
      pointer = event.pointerType
      // Another button on the model is swallowed here, before the stage hears of it: no menu opens, the view
      // does not turn, and the model stays.
      if (over !== null && pointerOnModel() && !isPrimaryPress(event)) return event.stopPropagation()
      acts++
      rest.breaks()
    }
    /** Heard after the scene: the model's own box has said by now whether the press is the model's. */
    const landed = (event: PointerEvent) => {
      if (going !== null) return stand(null)
      if (over === null) return
      if (!press?.owns(event)) return stand(null)
      keep.holds(true, performance.now())
    }
    const released = (event: PointerEvent) => {
      pointer = event.pointerType
      rest.breaks()
      if (over === null) return
      keep.holds(false, performance.now())
      leaveWhenDue()
    }
    /** The browser's event for a menu (a right click, Ctrl-click on a Mac) on the model: swallowed as its press was. */
    const menuAsked = (event: MouseEvent) => {
      if (over === null || !pointerOnModel()) return
      event.preventDefault()
      event.stopPropagation()
    }
    const typed = (event: KeyboardEvent) => {
      if (GOES_WITH_ANOTHER.has(event.key)) return
      acts++
      if (over === null && going === null) return
      // A key is no pointing: the model does not come back before the hand moves.
      rest.breaks()
      if (over === null) return stand(null)
      // Only the rig knows a key that zooms: the next frame of the stage hears its word and takes the model
      // where the key brought no zoom (`viewTakes`).
      keyed.current = true
      invalidate()
    }

    const stopUI = useUI.subscribe(settle)
    const stopDoc = useDoc.subscribe(settle)
    const stopBegin = addEffect(() => {
      frameBegan = performance.now()
    })
    const stopEnd = addAfterEffect(() => {
      const now = performance.now()
      frameTook = now - frameBegan
      // The turn asks its next step by one timer, set anew after every frame of the stage: never while the page
      // is hidden, the pointer has long not moved, or two slow steps in a row have ended this model's turn.
      window.clearTimeout(stepping)
      const model = up.current
      if (!stepped.current || !model) return
      stepped.current = false
      // A frame in which the person zooms is heavy with the zoom's own work: it is no slow step of the turn.
      if (!personZooms()) {
        model.stopped = lastStep(frameTook, model.stepTook)
        model.stepTook = frameTook
      }
      if (model.stopped || document.hidden) return
      turnRested = turnRests(now - movedAt)
      if (!turnRested) stepping = window.setTimeout(invalidate, nextStepIn(frameTook))
    })
    /** The page is shown again: the turn, which asked no step of a hidden page, turns on. */
    const shown = () => {
      if (!document.hidden && over !== null) invalidate()
    }
    document.addEventListener('visibilitychange', shown)
    const stopLeaves = handedToTheStage().pointerLeaves?.(leftThePage)
    const heard = { capture: true, passive: true }
    window.addEventListener('pointermove', moved, heard)
    window.addEventListener('pointerdown', pressed, heard)
    window.addEventListener('pointerdown', landed)
    for (const kind of ['pointerup', 'pointercancel'] as const) window.addEventListener(kind, released, heard)
    window.addEventListener('contextmenu', menuAsked, true)
    window.addEventListener('keydown', typed, heard)
    return () => {
      alive = false
      window.clearTimeout(timer)
      stand(null)
      stopUI()
      stopDoc()
      stopBegin()
      stopEnd()
      document.removeEventListener('visibilitychange', shown)
      stopLeaves?.()
      window.removeEventListener('pointermove', moved, heard)
      window.removeEventListener('pointerdown', pressed, heard)
      window.removeEventListener('pointerdown', landed)
      for (const kind of ['pointerup', 'pointercancel'] as const) window.removeEventListener(kind, released, heard)
      window.removeEventListener('contextmenu', menuAsked, true)
      window.removeEventListener('keydown', typed, heard)
      maker.drop()
    }
  }, [gl, get, invalidate])

  useFrame(({ camera, size, scene }) => {
    const group = holder.current
    // The model that is up is the one React shows: what moves of it is written through `up`, never into what React holds.
    const model = up.current
    if (!group || !standing || model !== standing) return
    // The view moved under a pointer at rest, and not by a zoom alone: the hand does not point at this model's shape any more.
    const zooming = personZooms()
    const moved = viewMovedSinceHand()
    const onlyZoomed = moved && viewOnlyZoomedSinceHand()
    if (viewTakes({ moved, onlyZoomed, zooming, keyed: keyed.current, going: standing.goingAt !== null })) return away.current()
    keyed.current = false
    // A run that begins to play and a menu that takes the keyboard move no store that the model hears.
    if (wentUnfit.current()) return
    const doc = diagramAsDrawn()
    const node = doc.nodes[standing.nodeId]
    const goes = standing.goingAt !== null
    zoomHeard.current(zooming)
    // A zoom carries it as wide against its shape as it stood before the zoom's first frame.
    if (onlyZoomed && model.ofShape === null && model.small) {
      model.ofShape = model.small.width / model.small.shape.width
      model.came = model.small
    }
    // The grown place is reckoned while the model is in hand or on its way back, and once for what the model keeps
    // of the canvas (`keptFor`, ./state.ts): as it gets its place, and anew only where that place has moved, once
    // the view rests. A step of the turn reckons none, and a frame of a zoom none for what is kept.
    const rests = !goes && !zooming
    const keepsDue = (small: Placed | null): boolean => rests && !(small && saidFor(small))
    const places = node ? placedOver(doc, node, standing, camera, size, scene, rests, (small) => model.inHand || model.grown > 0 || keepsDue(small)) : null
    const placed = places?.small ?? null
    const now = performance.now()
    // It stands on another side of its shape than in the frame before: it glides there from where it was drawn.
    // In hand and on its way back it takes another side only where its own is no place at all, and stands there at once.
    if (placed && model.small && model.at && placed.side !== model.small.side && !model.inHand && model.grown === 0) model.glide = { from: model.at, since: now }
    if (placed) model.small = placed
    drawn.current = model.inHand && places?.grown ? places.grown : placed
    const lessMotion = prefersReducedMotion()
    const reach = model.inHand ? 1 : 0
    model.grown = grownPart(model.grownFrom, reach, now - model.grownAt, lessMotion || model.grownWhole)
    const pop = popSize(now - standing.cameAt, lessMotion || standing.cameWhole)
    const left = standing.goingAt === null ? 1 : goSize(now - standing.goingAt, lessMotion)
    if (keepsDue(placed)) sayOfModel({ keeps: places ? keptFor(places.small, places.grown) : [] })
    const stands = places?.grown && placed ? partWay(placed, places.grown, model.grown) : placed
    const glides = stands && model.glide ? glideAt(model.glide.from, stands, now - model.glide.since, lessMotion) : null
    if (model.glide && !glides) {
      model.glide = null
      // It stands: a pointer at rest where it stands now is on it. After a zoom the pointer is asked anyway (`zoomHeard`).
      if (rests) refreshHoverSoon()
    }
    model.at = glides ?? stands
    group.visible = placed !== null && left !== null
    group.userData.whole = group.visible && pop === null && !goes && !glides
    if (!stands || !placed || left === null) return
    const swell = (pop ?? 1) * left
    const { position, scale } = swollen(glides ?? stands, swell)
    group.position.set(position.x, position.y, position.z)
    group.scale.setScalar(scale)
    if (turns(pop, lessMotion) && !goes && !model.stopped) {
      model.turned = turnedAfter(model.turned, model.steppedAt === null ? 0 : now - model.steppedAt)
      model.steppedAt = now
      stepped.current = true
    }
    if (turning.current) turning.current.rotation.y = turnAngle(standing.turned)
    // What a look from outside reads: how large it is drawn against its small size where it is drawn, how far
    // it has turned clockwise, in radians, and whether it is in hand.
    group.userData.size = (stands.scale * swell) / placed.scale
    group.userData.turned = -turnAngle(standing.turned)
    group.userData.inHand = model.inHand
    // A movement asks its next frame; its last frame asks none.
    if (pop !== null || goes || model.grown !== reach || glides) invalidate()
  })

  return (
    <group ref={holder} name="miniature">
      {standing ? (
        <>
          <group ref={turning} position={[standing.round.middle[0], 0, standing.round.middle[2]]}>
            <group position={[-standing.round.middle[0], 0, -standing.round.middle[2]]}>
              <primitive object={standing.model.group} dispose={null} />
            </group>
          </group>
          <mesh
            name="miniature-press"
            geometry={UNIT_ROUND}
            visible={false}
            position={standing.round.middle}
            scale={[standing.round.radius, standing.round.height, standing.round.radius]}
            raycast={standing.raycast}
            {...standing.press.handlers}
          />
        </>
      ) : null}
    </group>
  )
}

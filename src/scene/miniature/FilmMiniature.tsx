import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Camera, Group, Object3D } from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { shownNameBox } from '../breakpoints/nameOf'
import { stageFrame } from '../factory/frame'
import { shapeCorners } from '../hereMarker/corners'
import { cubeCorner } from '../stage/cubeShown'
import { diagramAsDrawn } from '../stage/drawn'
import { stageView } from '../stage/viewState'
import { filmModelLaid, onFilmModel, sayFilmModelKeeps, sayFilmModelMade } from './filmModelLaid'
import type { FilmModelLaid } from './filmModelLaid'
import { createModelMaker } from './make'
import type { Model, ModelMaker } from './make'
import { SETTLED_WITHIN } from './measures'
import { glideAt, turnAngle } from './motion'
import { partWay, placeGrown, placeModel, placeStanding, swollen } from './place'
import type { DrawnAt, Placed, Room, ScreenBox, Sight } from './place'
import { roomOf } from './room'
import { roundOf } from './round'
import type { Round } from './round'
import { sightOf } from './sight'
import { keptFor } from './state'

/** A model that is made, with the round that holds it at every angle of its turn. */
interface Made {
  came: number
  model: Model
  round: Round
}

/** Where a model stood at one millisecond of the recording, and what a zoom has carried it by then. */
interface Stood {
  ms: number
  small: Placed
  /** How wide it is against its shape since a zoom first carried it, and where it stood before that; null until then. */
  ofShape: number | null
  came: Placed | null
  at: DrawnAt
  glide: { from: DrawnAt; since: number } | null
}

/** Where the model of one coming stands: at the millisecond drawn last, null where it had no place, and at the last one before that at which it had one. */
interface Stands {
  came: number
  before: Stood | null
  now: Stood | null
}

/** The readable names say their boxes in the picture; a picture of another shape than the stage has a strip beside the stage, which is taken off here. */
function onStage(box: ScreenBox, stage: { width: number; height: number }): ScreenBox {
  return { ...box, x: box.x - (stageFrame.width - stage.width) / 2, y: box.y - (stageFrame.height - stage.height) / 2 }
}

/**
 * The canvas as the model of a recording finds it. It keeps off the corner of the view cube, which stood there
 * while the recording was made whether or not the picture shows it, and off the name of its shape. Nothing is asked
 * of the bars of the page or of what the person at it has selected.
 */
function filmRoom(stage: { width: number; height: number }, laid: FilmModelLaid, scene: Object3D, draws: Sight['draws']): Room {
  const cube = cubeCorner(stage)
  const readable = shownNameBox(scene, laid.shape)
  return {
    width: stage.width,
    height: stage.height,
    taken: cube ? [cube] : [],
    handles: laid.selected,
    name: readable ? onStage(readable, stage) : roomOf(stage, laid.shape, scene, draws).name,
  }
}

/** Where the model stands at the millisecond that is laid, and grown in hand, after where it stood at the one before; null where it has no place. */
function placed(doc: ArchDocument, node: NodeItem, { model, round }: Made, laid: FilmModelLaid, before: Stood | null, camera: Camera, stage: { width: number; height: number }, scene: Object3D): { now: Stood; grown: Placed | null } | null {
  const corners = shapeCorners(doc, node)
  const top = { x: node.position.x, y: Math.max(...corners.map((corner) => corner.y)), z: node.position.z }
  const sight = sightOf(camera, top, stage)
  if (!sight) return null
  const room = filmRoom(stage, laid, scene, sight.draws)
  const inHand = laid.inHand || laid.grown > 0
  let { ofShape, came } = before ?? { ofShape: null, came: null }
  let small: Placed | null
  if (before) {
    const across = corners.map((corner) => sight.draws(corner).x)
    const zooms = Math.abs(Math.max(...across) - Math.min(...across) - before.small.shape.width) > SETTLED_WITHIN
    // The view under a model that stands moves by a zoom alone: any other move took the model away.
    if (zooms && ofShape === null) {
      ofShape = before.small.width / before.small.shape.width
      came = before.small
    }
    small = placeStanding({ side: before.small.side, ofShape, before: before.small, inHand, came, rests: !zooms }, top, corners, model.corners, sight, room, round.points)
  } else small = placeModel(top, corners, model.corners, sight, room, round.points)
  if (!small) return null
  const grown = placeGrown(small, top, corners, model.corners, sight, room, round.points)
  const stands: DrawnAt = grown ? partWay(small, grown, laid.grown) : small
  const glide = before && before.small.side !== small.side && !inHand ? { from: before.at, since: laid.ms } : (before?.glide ?? null)
  const glides = glide && glideAt(glide.from, stands, laid.ms - glide.since, false)
  return { now: { ms: laid.ms, small, ofShape, came, at: glides ?? stands, glide: glides ? glide : null }, grown }
}

/** Has the lines of a model take their width from the picture that is drawn (`stageFrame`), where three.js would take it from the size of the canvas: as wide beside the drawing as on the screen. */
function linesOf(model: Model): LineSegments2[] {
  const lines: LineSegments2[] = []
  model.group.traverse((part) => {
    if (part instanceof LineSegments2) lines.push(part)
  })
  for (const line of lines) line.onBeforeRender = () => {}
  return lines
}

/**
 * The small 3D model of the diagram inside a shape as a recording shows it: where, how large and turned how far it
 * was at the millisecond that is drawn (`FilmModelLaid`), over its shape as the drawing and the camera of that
 * moment have it. It is made and placed by the parts of the model that a person has (./Miniature.tsx) and shares
 * no state with it. It hears no pointer and no key, and runs by no clock: where it stands follows from the pictures
 * drawn before, in the order of the recording, and begins anew where the recording is drawn from an earlier moment.
 */
export function FilmMiniature() {
  const invalidate = useThree((three) => three.invalidate)
  const holder = useRef<Group>(null)
  const turning = useRef<Group>(null)
  const maker = useRef<ModelMaker | null>(null)
  const lines = useRef<LineSegments2[]>([])
  const stands = useRef<Stands | null>(null)
  const [made, setMade] = useState<Made | null>(null)

  useEffect(() => {
    const makes = createModelMaker()
    maker.current = makes
    let alive = true
    /** The model that is laid is being made, or stands. */
    let asked: number | null = null
    const make = async (shape: ID, came: number): Promise<void> => {
      const doc = diagramAsDrawn()
      const inside = doc.nodes[shape]?.explodesTo
      const model = inside ? await makes.make(doc, inside) : null
      if (!alive || asked !== came) return
      if (!model) return sayFilmModelMade(came)
      lines.current = linesOf(model)
      setMade({ came, model, round: roundOf(model.corners) })
    }
    const look = (): void => {
      const laid = filmModelLaid()
      if (!laid || laid.came === asked) return
      asked = laid.came
      void make(laid.shape, laid.came)
    }
    const stop = onFilmModel(look)
    look()
    return () => {
      alive = false
      stop()
      sayFilmModelKeeps([])
      makes.stands(null)
      makes.drop()
    }
  }, [])

  // The model is on the stage: the picture that waits for it can be drawn.
  useLayoutEffect(() => {
    if (!made) return
    maker.current?.stands(made.model)
    sayFilmModelMade(made.came)
    invalidate()
  }, [made, invalidate])

  useFrame(({ camera, size, scene }) => {
    const group = holder.current
    if (!group) return
    const laid = filmModelLaid()
    const doc = diagramAsDrawn()
    const node = laid && doc.nodes[laid.shape]
    const inThreeD = useUI.getState().viewMode === '3d' && stageView.flat === 0
    group.visible = false
    if (!laid || !node || !made || made.came !== laid.came || !inThreeD) return sayFilmModelKeeps([])

    // One millisecond may be drawn several times: each drawing starts from where the model stood at an earlier one.
    const stood = stands.current?.came === laid.came ? [stands.current.now, stands.current.before] : []
    const before = stood.find((one) => one !== null && one.ms < laid.ms) ?? null
    const place = placed(doc, node, made, laid, before, camera, size, scene)
    stands.current = { came: laid.came, before, now: place?.now ?? null }
    if (!place) return sayFilmModelKeeps([])

    const { position, scale } = swollen(place.now.at, laid.size)
    group.visible = true
    group.position.set(position.x, position.y, position.z)
    group.scale.setScalar(scale)
    if (turning.current) turning.current.rotation.y = turnAngle(laid.turned)
    for (const { material } of lines.current) material.resolution.set(stageFrame.width, stageFrame.height)
    sayFilmModelKeeps(laid.goes ? [] : keptFor(place.now.small, place.grown))
  })

  return (
    <group ref={holder} name="film-miniature" visible={false}>
      {made ? (
        <group ref={turning} position={[made.round.middle[0], 0, made.round.middle[2]]}>
          <group position={[-made.round.middle[0], 0, -made.round.middle[2]]}>
            <primitive object={made.model.group} dispose={null} />
          </group>
        </group>
      ) : null}
    </group>
  )
}

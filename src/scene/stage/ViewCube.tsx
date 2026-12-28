import { GizmoHelper, GizmoViewcube } from '@react-three/drei'
import { useFrame, useStore, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { backgroundOf } from '../../model/backgroundOf'
import { inkFor, isDark, mix, selectionColor } from '../../model/colors'
import { canvasToolsFilmed } from '../../store/canvasToolsHidden'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LABEL_FONT_FAMILY } from '../fonts'
import { interaction } from '../interaction'
import { handedToTheStage, stageIsAReaders } from '../readersStage'
import { useGraphicsEpoch } from '../stageSurface'
import { DRAG_THRESHOLD } from './constants'
import { cubeDrawn, cubePassInFilm, cubeStands } from './cubeShown'
import { getRig } from './Rig'

const FACE_FONT_SIZE = 26
/** drei draws the cube 60 px across; the hover sensor wraps it with a little to spare. */
const SENSOR_SIZE = 60 * 1.05
/** Dragging the cube turns the view by this many degrees for every pixel the pointer travels. */
const TURN_PER_PIXEL = 0.6
/** After the graphics have come back from a crash, the stage is drawn again this long afterwards (milliseconds). */
const SETTLE_FRAMES_MS = [100, 300, 800, 2000]

/** The ray test of a part of the cube while a film draws it: it answers nothing. */
const NO_RAY: THREE.Object3D['raycast'] = () => {}
const cameraTurn = new THREE.Matrix4()

/** The camera of the pass that draws the cube: the helper lays it beside its group, in a scene of its own. */
function passCamera(cube: THREE.Object3D): THREE.OrthographicCamera | undefined {
  return cube.parent?.parent?.children.find((one): one is THREE.OrthographicCamera => (one as THREE.OrthographicCamera).isOrthographicCamera === true)
}

/**
 * Lays the pass that draws the cube for a film of this size on a stage of this size (`cubePassInFilm`), or as the
 * helper laid it where no film is made (`film` null); answers whether the pass is squeezed now. A pass that is
 * not squeezed and need not be is not touched.
 */
function layPass(cube: THREE.Object3D | null, stage: { width: number; height: number }, film: { width: number; height: number } | null, squeezed: boolean): boolean {
  const squeeze = film && cubePassInFilm(stage, film)
  const squeezes = !!squeeze && (squeeze.x !== 1 || squeeze.y !== 1)
  const pass = (squeezes || squeezed) && cube ? passCamera(cube) : undefined
  if (!pass) return squeezed
  pass.updateProjectionMatrix()
  if (squeezes) {
    pass.projectionMatrix.elements[0] *= squeeze.x
    pass.projectionMatrix.elements[5] *= squeeze.y
    pass.projectionMatrixInverse.copy(pass.projectionMatrix).invert()
  }
  return squeezes
}

/**
 * The view cube: a small cube in a corner of the 3D view that shows which way the camera faces, takes it to
 * a face, edge or corner when clicked, and turns the view when dragged.
 *
 * drei's GizmoHelper draws it and keeps it turned with the camera, but its own "fly to this side" animation
 * assumes orbit controls (it rolls the camera's up vector and measures distance from the world origin). The clicks
 * are therefore routed to the rig, which knows how to get there.
 *
 * The film of a recording that asked to show the tools of the canvas draws the cube in its pictures of the 3D
 * view, turned as the camera of each picture. There it is a picture: no ray finds it, so it takes no press, lights
 * no face and sets no cursor. Its faces are painted once a film: it stays mounted from the first picture of the
 * 3D view to the end of the film, and is hidden in the pictures of the flat view. In a film of another shape
 * than the stage it stands in the corner of the stage inside the film (`cubePassInFilm`).
 */
export function ViewCube() {
  // In the 3D view, and in no picture but those of the film that asked for the tools of the canvas (cubeShown.ts, which says its corner too).
  const wanted = useUI(cubeDrawn)
  const filmed = useUI(canvasToolsFilmed)
  // A film keeps the cube that one of its pictures drew, to its end.
  const [kept, setKept] = useState(false)
  const keeps = filmed && (kept || wanted)
  if (keeps !== kept) setKept(keeps)
  const stands = cubeStands(useThree((s) => s.size))
  const shown = (wanted || keeps) && stands !== null
  const background = useDoc((s) => backgroundOf(s.doc))
  const store = useStore()
  const group = useRef<THREE.Group>(null)
  // The press in progress (or the last one) turned the view: it was a drag, whatever the click that follows says.
  const turned = useRef(false)
  // Whether the pass that draws the cube is squeezed now, for the film that is made (`layPass`).
  const squeezed = useRef(false)
  const font = useFaceFont()
  const colors = useMemo(() => cubeColors(background), [background])
  // The faces are painted into canvases once and kept. A crash of the graphics process empties every canvas, so
  // when the graphics have come back the cube is made again (and what the old one left is freed, below).
  const epoch = useGraphicsEpoch()
  // What is painted again is only seen once it is drawn, and the stage draws on demand. The new faces are ready
  // at once; the glyphs of the names on the stage are rebuilt by the text library a moment after the context
  // returns, which can be after the last frame the canvas asked for (seen: every name gone until the camera
  // next moved). So the stage is drawn a few more times while that settles.
  useEffect(() => {
    if (epoch === 0) return
    const timers = SETTLE_FRAMES_MS.map((ms) => window.setTimeout(() => store.getState().invalidate(), ms))
    return () => {
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [epoch, store])

  // A capture may render in the same tick that `exporting` is set, before React gets to unmount the cube.
  useEffect(
    () =>
      useUI.subscribe((s) => {
        if (group.current) group.current.visible = cubeDrawn(s)
        // A film that ended, was stopped or failed leaves the pass as the helper laid it, with no frame drawn in between.
        if (!canvasToolsFilmed(s)) squeezed.current = layPass(group.current, store.getState().size, null, squeezed.current)
      }),
    [store],
  )
  // Before each frame is drawn: whether the cube is in it, and in a film its turn and its place. The helper turns
  // the cube from the matrix of the camera, which is made anew from where the camera stands only when a scene is
  // drawn: for a film, whose camera stands otherwise in every picture, it is brought up to date here, and the cube
  // turned from it. The drawing buffer has the size of the film while one is made: the pass is laid for that size.
  useFrame((root) => {
    const cube = group.current
    if (!cube) return
    const ui = useUI.getState()
    const filming = canvasToolsFilmed(ui)
    cube.visible = cubeDrawn(ui)
    squeezed.current = layPass(cube, root.size, filming ? root.gl.domElement : null, squeezed.current)
    if (!cube.visible || !filming) return
    root.camera.updateMatrixWorld()
    cube.parent?.quaternion.setFromRotationMatrix(cameraTurn.copy(root.camera.matrix).invert())
  })
  // In a film no ray finds the cube; the cube of a person answers again when the film has ended.
  useLayoutEffect(() => {
    group.current?.traverse((part) => {
      if (filmed) part.raycast = NO_RAY
      else delete (part as Partial<THREE.Object3D>).raycast
    })
  }, [filmed, shown, epoch])
  // The cube is clickable; say so. (An empty value hands the cursor back to whatever the stage element asks for.)
  const setCursor = (cursor: string) => {
    store.getState().gl.domElement.style.cursor = cursor
  }
  // A cube that goes from under the pointer hears no leave: the cursor goes with it.
  useEffect(() => () => void (store.getState().gl.domElement.style.cursor = ''), [store, shown, filmed])

  // drei draws each face's label into a canvas texture and never lets go of it. The cube is taken down for every
  // capture and every switch to the flat view, and redrawn for a new font or background: free what it leaves.
  // Collected here rather than in the cleanup, where the group is already gone.
  useEffect(() => {
    const maps = new Set<THREE.Texture>()
    group.current?.traverse((object) => {
      const material = (object as THREE.Mesh).material
      for (const one of Array.isArray(material) ? material : material ? [material] : []) {
        const map = (one as THREE.MeshBasicMaterial).map
        if (map) maps.add(map)
      }
    })
    return () => {
      for (const map of maps) map.dispose()
    }
  }, [shown, font, colors, epoch, filmed])

  if (!shown || !stands) return null

  const press = (e: ThreeEvent<PointerEvent>) => {
    // The press belongs to the cube: no marquee, no camera drag, nothing for the shapes behind it.
    e.stopPropagation()
    interaction.claimPointer(e)
    turned.current = false
    // A finger of a reader is the camera's, on the cube too: one turns the view, and with a second it zooms. A tap is still the cube's (`look`).
    if (stageIsAReaders() && e.nativeEvent.pointerType === 'touch') return
    const rig = getRig()
    // Only the left button is the cube's: the right and the middle stay the camera's, as anywhere on the canvas.
    if (e.nativeEvent.button === 0) rig?.blockPress()
    const down = e.nativeEvent
    if (!rig || down.button !== 0) return
    // A press that travels is a drag: the view turns with the pointer, as the cube does in any 3D tool.
    let last = { x: down.clientX, y: down.clientY }
    const move = (at: PointerEvent) => {
      if (at.pointerId !== down.pointerId) return
      // The end of the press was never heard (a menu of the system took it): the drag is over.
      if (at.buttons === 0) {
        rig.pressIsOver()
        return release(at)
      }
      if (!turned.current && Math.hypot(at.clientX - down.clientX, at.clientY - down.clientY) <= DRAG_THRESHOLD.mouse) return
      turned.current = true
      rig.api.orbitBy((last.x - at.clientX) * TURN_PER_PIXEL, (last.y - at.clientY) * TURN_PER_PIXEL, { animate: false })
      last = { x: at.clientX, y: at.clientY }
      handedToTheStage().cubeTurned?.()
    }
    const release = (at: PointerEvent) => {
      if (at.pointerId !== down.pointerId) return
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
  }
  const swallow = (e: ThreeEvent<MouseEvent>) => e.stopPropagation()
  const look = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    // The scene reports a click however far the pointer travelled since the press: that was a drag, not a click.
    // So was a press that turned the view and came back to where it began.
    if (turned.current || e.delta > DRAG_THRESHOLD.mouse) return null
    // Edge and corner pads sit at the direction they stand for; the faces report the normal that was hit.
    const pad = e.eventObject.position
    const direction = pad.lengthSq() > 1e-6 ? pad : e.face?.normal
    if (direction) {
      getRig()?.lookFrom(direction)
      handedToTheStage().cubeTurned?.()
    }
    return null
  }

  return (
    <GizmoHelper alignment={stands.corner} margin={[stands.margin, stands.margin]}>
      <group ref={group} scale={stands.scale} onPointerDown={press} onDoubleClick={swallow} onContextMenu={swallow}>
        {/* The cube's own meshes stop hover events before they reach this group, so an invisible shell in front
            of them does the listening. It does not stop anything: clicks and hovers carry on to the cube. */}
        <mesh visible={false} scale={SENSOR_SIZE} onPointerOver={() => setCursor('pointer')} onPointerOut={() => setCursor('')}>
          <boxGeometry />
        </mesh>
        {/* Made anew where a film begins and where it ends: a face that the pointer lit before is not in the film, nor left lit after it. */}
        <GizmoViewcube
          key={`${epoch}:${filmed}`}
          font={font}
          color={colors.face}
          textColor={colors.text}
          strokeColor={colors.stroke}
          // A THREE.Color rather than a string: see `cubeColors`.
          hoverColor={colors.hover as unknown as string}
          onClick={look}
        />
      </group>
    </GizmoHelper>
  )
}

/**
 * Quiet colours that follow the scene background (not the UI theme: a dark diagram can sit in a light app).
 *
 * drei multiplies a face's texture by `hoverColor` while it is hovered. On a dark face a multiplier can only
 * brighten if it is above 1, which no CSS colour string can express, so the hover colour is built as the exact
 * factor that turns the face colour into the highlight colour.
 */
function cubeColors(background: string) {
  const ink = inkFor(background)
  const dark = isDark(background)
  const face = mix(background, ink, dark ? 0.13 : 0.07)
  const highlight = mix(face, selectionColor(background), dark ? 0.42 : 0.3)
  const from = new THREE.Color(face)
  const to = new THREE.Color(highlight)
  const ratio = (a: number, b: number) => a / Math.max(b, 1e-4)
  return {
    face,
    text: mix(ink, background, dark ? 0.2 : 0.25),
    stroke: mix(background, ink, dark ? 0.36 : 0.42),
    hover: new THREE.Color().setRGB(ratio(to.r, from.r), ratio(to.g, from.g), ratio(to.b, from.b)),
  }
}

/**
 * The cube's labels are drawn into canvas textures once, with whatever font is available at that moment.
 * Start with a system font and switch to the label font when it has loaded (the changed string redraws them).
 */
function useFaceFont(): string {
  const wanted = `600 ${FACE_FONT_SIZE}px ${LABEL_FONT_FAMILY}`
  const [ready, setReady] = useState(() => document.fonts.check(wanted))
  useEffect(() => {
    if (ready) return
    let alive = true
    document.fonts.load(wanted).then(
      () => alive && setReady(true),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [ready, wanted])
  return ready ? wanted : `600 ${FACE_FONT_SIZE}px system-ui, sans-serif`
}

import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import type { Group } from 'three'
import { backgroundOf } from '../../model/backgroundOf'
import { isDark } from '../../model/colors'
import { layerElevation } from '../../model/layers'
import type { ID } from '../../model/types'
import { isLayerOutOfFocus } from '../../store/selectors'
import { useDocApart } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { sayLanesOnOpen } from '../../ui/lanes/onOpen'
import { invalidate } from '../bridge'
import { stageFrame } from '../factory/frame'
import { createPlate, loadPlateFonts, plateFontsReady, setPlate } from '../factory/plate'
import type { Plate } from '../factory/plate'
import { presenceOpacity } from '../layerDive'
import { legendCornerOf } from '../stage/freeNow'
import type { StagePart } from '../stage/math'
import { GRID_RENDER_ORDER } from '../stage/sheets/GridPlane'
import { noRaycast } from '../stage/sheets/noRaycast'
import { belowTitles, clearOf, TITLE_GROWS, TITLE_UNITS, titleFloor } from './laneRules'
import { lanesOnStage, shownSheets } from './onStage'
import { paintTitle } from './titlePaint'

/** A lane's title is read before a shape's name (45), a badge (61) and a live mark (70); a breakpoint's mark (90) stands over it. */
const TITLE_ORDER = 80
/** The titles stand this far inside the sheets' left edge, in pixels. */
const TITLE_INSET = 8
/** The hair lines lie just over the sheet they are drawn on. */
const LINE_LIFT = 0.5
const LINE_INK = { dark: '#ffffff', light: '#0b1220' } as const
const LINE_OPACITY = 0.6

const point = new Vector3()
const inView = new Vector3()

/** How strongly what stands on a layer's sheet is drawn: it fades with the sheet in the dive and steps back with a layer out of focus. */
function strengthOn(layer: ID): number {
  return presenceOpacity(layer) * (isLayerOutOfFocus(layer) ? 0.22 : 1)
}

/**
 * The lanes on the stage (./laneRules.ts): while the view in front shows the teams AND the strips are apart
 * AND a press of this browser laid them (./onStage.ts), ONE title a lane and a hair line between two lanes, flat and in 3D, in AI factory. A view of the drawing:
 * nothing is written, nothing takes the pointer. They are of the scene (plates and a line), so "Present" and
 * a capture of the stage show them; the flat exports draw no scene and show none. The lines lie on the lowest
 * sheet whose eye is open and each title stands on the sheet of most of its lane's shapes; each fades with its
 * sheet in the dive and steps back with a layer that is out of focus.
 *
 * Each title is a mesh `lane-title:<key>` in the group `lanes`; its `userData` says `title`, `also`, `sheet` (the layer it stands on), `height`
 * (of the plate, in the drawing's units) and `seen` (where its left middle is drawn, legend and other titles gone round, how high, and how high its
 * first line, in pixels of the stage, as the last frame had it). The lines are the object `lane-lines`.
 */
export function Lanes() {
  const group = useRef<Group>(null)
  const plates = useRef(new Map<string, Plate>())
  const doc = useDocApart()
  const on = useUI((s) => s.appMode === 'factory' && s.lens[s.factoryView] === 'teams' && s.diagramTransition === null)
  const shown = useUI((s) => s.shownNodeIds)
  const [fonts, setFonts] = useState(plateFontsReady)
  const lanes = useMemo(() => (on ? lanesOnStage(doc, shown) : []), [doc, on, shown])
  const floor = useMemo(() => shownSheets(doc)[0] ?? null, [doc])
  const onDark = isDark(backgroundOf(doc))
  const opened = doc.id

  // The stage is where a drawing is seen to open: one that opens in lanes says so there.
  useEffect(() => sayLanesOnOpen(), [opened])

  useEffect(() => {
    if (!fonts) void loadPlateFonts().then(() => setFonts(true))
  }, [fonts])

  useEffect(() => {
    const root = group.current
    const made = plates.current
    const wanted = new Set(floor ? lanes.map((lane) => lane.key) : [])
    for (const [key, plate] of made) {
      if (wanted.has(key)) continue
      root?.remove(plate.mesh)
      plate.dispose()
      made.delete(key)
    }
    if (!root || !floor || !fonts) return
    for (const lane of lanes) {
      let plate = made.get(lane.key)
      if (!plate) {
        plate = createPlate({ order: TITLE_ORDER, depthTest: false })
        plate.mesh.name = `lane-title:${lane.key}`
        plate.uniforms.align.value.set(0, 0.5)
        plate.uniforms.shiftPixels.value.set(TITLE_INSET, 0)
        setPlate(plate, { pinned: 1, inWorld: 1, maxGrowth: TITLE_GROWS })
        root.add(plate.mesh)
        made.set(lane.key, plate)
      }
      const height = paintTitle(plate, lane, onDark)
      plate.uniforms.anchor.value.set(lane.at.x, layerElevation(doc, lane.sheet), lane.at.z)
      plate.mesh.userData = { title: lane.title, also: lane.also, sheet: lane.sheet, height }
      plate.show()
    }
    invalidate()
  }, [doc, lanes, floor, onDark, fonts])

  useEffect(() => {
    const made = plates.current
    return () => {
      for (const plate of made.values()) plate.dispose()
      made.clear()
    }
  }, [])

  // How strong the lanes are drawn, the titles' least size and their way round the legend and each other follow the stage as each frame is drawn.
  const lines = useRef<{ opacity: number }>(null)
  useFrame(({ camera }) => {
    const root = group.current
    if (!floor || !root) return
    const least = titleFloor(stageFrame.height)
    const legend = legendCornerOf({ width: stageFrame.width, height: stageFrame.height })
    const drawn: StagePart[] = []
    for (const lane of lanes) {
      const plate = plates.current.get(lane.key)
      if (!plate) continue
      const floorHigh = (least * (plate.mesh.userData.height as number)) / TITLE_UNITS
      setPlate(plate, { minPixels: floorHigh, opacity: strengthOn(plate.mesh.userData.sheet as ID) })
      const world = root.localToWorld(point.copy(plate.uniforms.anchor.value))
      const depth = -inView.copy(world).applyMatrix4(camera.matrixWorldInverse).z
      const unit = (camera.projectionMatrix.elements[5] * stageFrame.height * 0.5) / (camera.projectionMatrix.elements[11] === -1 ? Math.max(1, depth) : 1)
      const high = Math.max(floorHigh, plate.uniforms.size.value.y * unit)
      world.project(camera)
      const at = { x: ((world.x + 1) / 2) * stageFrame.width, y: ((1 - world.y) / 2) * stageFrame.height }
      const aside = clearOf(legend, at, high)
      const box = { x: at.x + TITLE_INSET + aside, y: at.y - high / 2, width: (high * plate.uniforms.size.value.x) / plate.uniforms.size.value.y, height: high }
      const down = belowTitles(box, drawn)
      drawn.push({ ...box, y: box.y + down })
      // The plate's shift counts upwards.
      plate.uniforms.shiftPixels.value.set(TITLE_INSET + aside, -down)
      plate.mesh.userData.seen = { x: box.x, y: at.y + down, high, firstLine: (high * TITLE_UNITS) / (plate.mesh.userData.height as number) }
    }
    if (lines.current) lines.current.opacity = LINE_OPACITY * strengthOn(floor.id)
  })

  const between = useMemo(() => {
    const geometry = new BufferGeometry()
    const y = (floor?.y ?? 0) + LINE_LIFT
    const sheet = lanes.flatMap((lane) => (lane.line === null ? [] : [lane.at.x, y, lane.line, lane.at.x + lane.width, y, lane.line]))
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(sheet), 3))
    return geometry
  }, [lanes, floor])
  useEffect(() => () => between.dispose(), [between])

  return (
    <group ref={group} name="lanes">
      {floor && lanes.length > 1 && (
        <lineSegments name="lane-lines" geometry={between} raycast={noRaycast} renderOrder={GRID_RENDER_ORDER + 1} frustumCulled={false}>
          <lineBasicMaterial ref={lines} color={onDark ? LINE_INK.dark : LINE_INK.light} transparent opacity={LINE_OPACITY} depthWrite={false} toneMapped={false} />
        </lineSegments>
      )}
    </group>
  )
}

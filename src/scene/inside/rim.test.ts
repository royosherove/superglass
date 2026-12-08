import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OrthographicCamera, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three'
import { wholeShot } from '../factory/director'
import { ANGLE, lensesOn } from '../factory/director.testkit'
import { nodeBaseY, nodeStandingHeight } from '../../model/geometry'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { nameOf } from '../../ui/inside/ends'
import { rimRows } from '../../ui/inside/rimMenu'
import { setEndInside } from '../../ui/inside/setEndInside'
import type { Ray3 } from '../handles/axisMath'
import { findLanding, pickDropHit } from '../handles/dropTarget'
import { fitBox } from '../stage/bounds'
import { frameContent } from '../stage/rig/framing'
import type { CameraPose } from '../../model/types'
import { bridge } from '../bridge'
import type { CameraApi } from '../bridge'
import { boxOfRim, rimBox, tellRim, withRim } from './rimBox'
import { captureBegins, captureEnds, frameGrownRim, noteRimFrame, rimGained } from './rimCapture'
import { rimLanding, takers } from './rimDrag'
import { PLATE_AHEAD, plateOnRay, rayOnStage } from './rimHit'
import { clearOfPlates, clearOfShapes, inTheWay, lineUnder, PLATE, PLATE_SQUARE, PLATE_STEP, plateBoxAt, platePart, plateUnder, plateWidth, refusedHint, rimArrows } from './rimLayout'
import type { SeenLine, SeenPlate } from './rimLayout'
import { drawnRim } from './rimSource'

const s = () => useDoc.getState()
const shape = (nodes: Record<string, NodeItem>, label: string): NodeItem => Object.values(nodes).find((node) => nameOf(node) === label)!
function connector(doc: ArchDocument, from: string, to: string): EdgeItem {
  const a = shape(doc.nodes, from).id
  const b = shape(doc.nodes, to).id
  return Object.values(doc.edges).find((edge) => edge.source.nodeId === a && edge.target.nodeId === b)!
}
/** A ray straight down onto a point of the diagram. */
const down = (x: number, z: number): Ray3 => ({ origin: { x, y: 5000, z }, direction: { x: 0, y: -1, z: 0 } })
const onePixel = (): number => 1

describe('the rim of an open diagram: the plate, the drag, the fit', () => {
  let root: ArchDocument
  let into: EdgeItem
  let back: EdgeItem

  beforeEach(() => {
    s().setDocument(loadSample('ai-software-factory')!)
    useUI.setState({ appMode: 'factory', exporting: false, presenting: false })
    tellRim(null)
    root = s().doc
    into = connector(root, 'Source control', 'CI pipeline')
    back = connector(root, 'CI pipeline', 'Coding agent')
  })

  describe('the plate as it is seen', () => {
    it('stands above an arrow that runs across the screen, and beyond the outer end of one that runs up or down', () => {
      // An arrow at the west rim runs to the left as it is seen: the plate is above its line, from the end
      // nearer the drawing outward.
      const west = plateBoxAt({ x: 100, y: 300 }, { x: 180, y: 300 }, 110)
      expect(west).toEqual({ x: 180 - 110, y: 300 - PLATE.above - PLATE.height, width: 110, height: PLATE.height })
      // At the east rim: from the inner end to the right.
      const east = plateBoxAt({ x: 980, y: 300 }, { x: 900, y: 300 }, 90)
      expect(east).toEqual({ x: 900, y: 300 - PLATE.above - PLATE.height, width: 90, height: PLATE.height })
      // At the north rim it runs up: the plate is above its outer end, centred on the arrow.
      const north = plateBoxAt({ x: 400, y: 120 }, { x: 400, y: 200 }, 110)
      expect(north).toEqual({ x: 400 - 55, y: 120 - PLATE.off - PLATE.height, width: 110, height: PLATE.height })
      // Seen end-on, the plate is to the left.
      expect(plateBoxAt({ x: 50, y: 50 }, { x: 50, y: 50 }, 80).x).toBeLessThan(50 - 80)
    })

    it('steps clear of a plate that stands already: further out at the north and the south, downward at the west and the east', () => {
      const first = { x: 300, y: 100, width: 120, height: PLATE.height }
      // Two arrows at the north rim, 40 px apart: the second plate would lie on the first, and stands above it.
      const second = clearOfPlates({ x: 340, y: 100, width: 110, height: PLATE.height }, [first], 'n')
      expect(second).toEqual({ x: 340, y: 100 - PLATE_STEP, width: 110, height: PLATE.height })
      // A third steps over both.
      expect(clearOfPlates({ x: 360, y: 100, width: 90, height: PLATE.height }, [first, second], 'n').y).toBe(100 - 2 * PLATE_STEP)
      // At the south it steps down; at the west and the east too.
      expect(clearOfPlates({ x: 340, y: 100, width: 110, height: PLATE.height }, [first], 's').y).toBe(100 + PLATE_STEP)
      expect(clearOfPlates({ x: 300, y: 110, width: 120, height: PLATE.height }, [first], 'w').y).toBe(110 + PLATE_STEP)
      // A plate that lies on none is the very box it was.
      const free = { x: 500, y: 100, width: 80, height: PLATE.height }
      expect(clearOfPlates(free, [first], 'n')).toBe(free)
    })

    it('a name at its arrow steps off a shape it would lie on: up or down for an arrow that runs across, left or right for one that runs up or down, the shorter way', () => {
      const shape = { x: 100, y: 100, width: 160, height: 80 }
      const name = (x: number, y: number) => ({ x, y, width: 56, height: PLATE.height })
      // On the shape's upper right corner: up, to stand just above it. On its lower part: down.
      expect(clearOfShapes(name(230, 110), [shape], true)).toEqual(name(230, 100 - PLATE.height - 4))
      expect(clearOfShapes(name(230, 150), [shape], true)).toEqual(name(230, 180 + 4))
      // An arrow that runs up or down: to the nearer side of the shape.
      expect(clearOfShapes(name(90, 130), [shape], false)).toEqual(name(100 - 56 - 4, 130))
      expect(clearOfShapes(name(220, 130), [shape], false)).toEqual(name(260 + 4, 130))
      // Where the shorter way ends on another shape, it goes on beyond that one, or takes the other way if that is nearer.
      const above = { x: 200, y: 60, width: 160, height: 30 }
      expect(clearOfShapes(name(230, 105), [shape, above], true)).toEqual(name(230, 60 - PLATE.height - 4))
      expect(clearOfShapes(name(230, 135), [shape, above], true)).toEqual(name(230, 180 + 4))
      // A name that lies on no shape is the very box it was.
      const free = name(300, 60)
      expect(clearOfShapes(free, [shape], true)).toBe(free)
    })

    it('what a name keeps off: each shape of the open diagram that is shown, as the box round it on the stage, and each end of a connector that wears an arrowhead; a zone is a backdrop', () => {
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const lint = shape(s().doc.nodes, 'Lint')
      s().apply((draft) => {
        draft.nodes.zone_test = { ...draft.nodes[lint.id], id: 'zone_test', kind: 'zone', label: 'Checks', size: { width: 900, depth: 500, height: 2 } }
      })
      const doc = s().doc
      // Seen from straight above, a unit a pixel.
      const boxes = inTheWay(doc, (point) => ({ x: point.x, y: point.z }))
      const shapes = Object.values(doc.nodes).filter((node) => node.kind !== 'zone')
      const heads = Object.values(doc.edges).flatMap((edge) => [edge.style.arrowStart, edge.style.arrowEnd]).filter((head) => head !== 'none')
      expect(boxes).toHaveLength(shapes.length + heads.length)
      expect(boxes).toContainEqual({ x: lint.position.x - lint.size.width / 2, y: lint.position.z - lint.size.depth / 2, width: lint.size.width, height: lint.size.depth })
      // The head of the connector that ends at "Lint" stands at its end there, within a few units of the shape.
      const into = Object.values(doc.edges).find((edge) => edge.target.nodeId === lint.id)!
      expect(into.style.arrowEnd).not.toBe('none')
      const near = boxes.filter((box) => box.width < 40 && box.height < 40 && Math.abs(box.x + box.width / 2 - lint.position.x) < lint.size.width / 2 + 24 && Math.abs(box.y + box.height / 2 - lint.position.z) < lint.size.depth / 2 + 24)
      expect(near.length).toBeGreaterThan(0)
    })

    it('is as wide as its ring, its words and the room round them', () => {
      expect(plateWidth(100)).toBe(PLATE.pad + PLATE.ring * 2 + PLATE.gap + 100 + PLATE.pad)
    })

    it('is found under the pointer with two pixels to spare, and a faint line within five', () => {
      const seen: SeenPlate[] = [{ key: 'a.target', x: 100, y: 100, width: 80, height: 20 }]
      expect(plateUnder(seen, 100, 100)?.key).toBe('a.target')
      expect(plateUnder(seen, 98, 122)?.key).toBe('a.target')
      expect(plateUnder(seen, 97, 100)).toBeNull()
      expect(plateUnder(seen, 140, 123)).toBeNull()
      const lines: SeenLine[] = [{ key: 'a.target', part: 'tie', ax: 0, ay: 0, bx: 100, by: 0, words: 'The app chooses' }]
      expect(lineUnder(lines, 50, 4)?.words).toBe('The app chooses')
      expect(lineUnder(lines, 50, 7)).toBeNull()
      expect(lineUnder(lines, 106, 0)).toBeNull()
    })

    it('its first pixels are the ring’s square, the rest its words: told by how far along the plate a point lies', () => {
      const plate = { x: 100, y: 100, width: 80, height: 20 }
      // 7 px of room, a ring of 8, a gap of 5: the words begin 20 px in.
      expect(PLATE_SQUARE).toBe(20)
      expect(platePart(plate, 100)).toBe('square')
      expect(platePart(plate, 119.9)).toBe('square')
      expect(platePart(plate, 120)).toBe('words')
      expect(platePart(plate, 180)).toBe('words')
      // The two pixels to spare before the plate are the square's.
      expect(platePart(plate, 98)).toBe('square')
    })

    it('says why a shape that takes no part in a run takes no arrow, in the field’s own words: "goes in" and "comes out"', () => {
      expect(refusedHint('source', 'Lint')).toBe('Lint takes no part in a run: nothing comes out there. Esc leaves it as it was.')
      expect(refusedHint('target', 'Lint')).toBe('Lint takes no part in a run: nothing goes in there. Esc leaves it as it was.')
    })
  })

  describe('a plate is found before everything real', () => {
    const size = { width: 1280, height: 720 }

    it('a ray from BEHIND the shape a plate is tied to finds the plate, though the shape stands on that ray', () => {
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const lint = shape(s().doc.nodes, 'Lint')
      expect(setEndInside(into.id, 'target', lint.id, 'above')).toBe(true)
      const doc = s().doc
      const arrow = rimArrows(doc, { factory: true }).find((one) => one.edgeId === into.id)!
      expect(arrow.said).toBe(lint.id)
      // The camera stands beyond Lint, level with its middle, and looks back through it at the plate's arrow:
      // from the west rim the plate lies behind the shape.
      const y = nodeBaseY(doc, lint) + nodeStandingHeight(lint) / 2
      const camera = new PerspectiveCamera(35, size.width / size.height, 1, 100000)
      const away = Math.hypot(lint.position.x - arrow.outer.x, lint.position.z - arrow.outer.z)
      camera.position.set(lint.position.x + ((lint.position.x - arrow.outer.x) / away) * 150, y, lint.position.z + ((lint.position.z - arrow.outer.z) / away) * 150)
      camera.lookAt(arrow.outer.x, y, arrow.outer.z)
      camera.updateMatrixWorld(true)
      camera.updateProjectionMatrix()
      // Where the plate is drawn: at the outer end of its arrow as this camera sees it.
      const outerOn = new Vector3(arrow.outer.x, y, arrow.outer.z).project(camera)
      const at = { x: ((outerOn.x + 1) / 2) * size.width, y: ((1 - outerOn.y) / 2) * size.height }
      const seen: SeenPlate[] = [{ key: arrow.key, x: at.x - 60, y: at.y - 10, width: 120, height: 20 }]
      // The pointer on the middle of the plate.
      const raycaster = new Raycaster()
      raycaster.setFromCamera(new Vector2(outerOn.x, outerOn.y), camera)
      const onStage = rayOnStage(raycaster.ray, camera, size)
      expect(onStage.x).toBeCloseTo(at.x, 3)
      expect(onStage.y).toBeCloseTo(at.y, 3)
      const ray: Ray3 = {
        origin: { x: raycaster.ray.origin.x, y: raycaster.ray.origin.y, z: raycaster.ray.origin.z },
        direction: { x: raycaster.ray.direction.x, y: raycaster.ray.direction.y, z: raycaster.ray.direction.z },
      }
      // The shape's body IS on that ray, in front of the plate…
      expect(pickDropHit(doc, ray, () => true)?.node.id).toBe(lint.id)
      // …and the plate is found all the same, nearer than anything real can be (a real hit is never negative).
      expect(plateOnRay(raycaster.ray, camera, size, seen)?.key).toBe(arrow.key)
      expect(PLATE_AHEAD).toBeLessThan(0)
    })

    it('the flat view: a ray of the parallel camera is seen where the pointer is', () => {
      const camera = new OrthographicCamera(-640, 640, 360, -360, 1, 100000)
      camera.position.set(200, 3000, 100)
      camera.lookAt(200, 0, 100)
      camera.zoom = 0.8
      camera.updateMatrixWorld(true)
      camera.updateProjectionMatrix()
      const raycaster = new Raycaster()
      raycaster.setFromCamera(new Vector2(0.25, -0.5), camera)
      const at = rayOnStage(raycaster.ray, camera, size)
      expect(at.x).toBeCloseTo(((0.25 + 1) / 2) * size.width, 3)
      expect(at.y).toBeCloseTo(((1 + 0.5) / 2) * size.height, 3)
    })
  })

  describe('where a carried arrow lands, whichever part of it is in the hand', () => {
    /** The finder of a connector's end, a side's middle holding it. */
    const asAnEnd = { snap: true, find: findLanding }

    it('on the shape under the pointer; a zone takes no drop; over nothing, nothing', () => {
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const doc = s().doc
      const accepted = takers(doc, into.id, 'target', true)
      expect(accepted.size).toBe(9)
      const lint = shape(doc.nodes, 'Lint')
      expect(rimLanding(doc, down(lint.position.x, lint.position.z), accepted, onePixel, asAnEnd)).toEqual({ overId: lint.id, refusedId: null })
      // Far from every shape.
      expect(rimLanding(doc, down(lint.position.x, lint.position.z - 4000), accepted, onePixel, asAnEnd)).toEqual({ overId: null, refusedId: null })
    })

    it('it lands as a connector’s end does: at the place of the outline under the pointer, and on the shape’s middle at none', () => {
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const doc = s().doc
      const accepted = takers(doc, into.id, 'target', true)
      const lint = shape(doc.nodes, 'Lint')
      // The middle of the shape: the shape alone, the app chooses the place.
      expect(rimLanding(doc, down(lint.position.x, lint.position.z), accepted, onePixel, asAnEnd)).toEqual({ overId: lint.id, refusedId: null })
      // On its top edge, a quarter of the way from the middle to the east corner.
      const top = rimLanding(doc, down(lint.position.x + lint.size.width / 8, lint.position.z - lint.size.depth / 2 + 1), accepted, onePixel, asAnEnd)
      expect(top.overId).toBe(lint.id)
      expect(top.at?.side).toBe('n')
      expect(top.at?.offset).toBeGreaterThan(0.1)
      expect(top.at?.offset).toBeLessThan(0.5)
    })

    it('a zone is a backdrop: it takes no drop, and a shape on it is found', () => {
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const lint = shape(s().doc.nodes, 'Lint')
      // A zone under Lint and well beyond it.
      s().apply((draft) => {
        draft.nodes.zone_test = { ...draft.nodes[lint.id], id: 'zone_test', kind: 'zone', label: 'Checks', position: { ...lint.position }, size: { width: 900, depth: 500, height: 2 } }
      })
      const doc = s().doc
      const accepted = takers(doc, into.id, 'target', true)
      expect(accepted.has('zone_test')).toBe(false)
      expect(rimLanding(doc, down(lint.position.x, lint.position.z), accepted, onePixel, asAnEnd).overId).toBe(lint.id)
      // On the zone alone, away from every shape on it.
      expect(rimLanding(doc, down(lint.position.x + 400, lint.position.z - 220), accepted, onePixel, asAnEnd)).toEqual({ overId: null, refusedId: null })
    })

    it('AI factory: a shape that takes no part in a run takes no drop, and is not looked through; Basic takes it', () => {
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const lint = shape(s().doc.nodes, 'Lint')
      s().apply((draft) => {
        draft.nodes[lint.id].factory = { ...draft.nodes[lint.id].factory, role: 'none' }
      })
      const doc = s().doc
      const inFactory = takers(doc, into.id, 'target', true)
      expect(inFactory.has(lint.id)).toBe(false)
      expect(rimLanding(doc, down(lint.position.x, lint.position.z), inFactory, onePixel, asAnEnd)).toEqual({ overId: null, refusedId: lint.id })
      const inBasic = takers(doc, into.id, 'target', false)
      expect(rimLanding(doc, down(lint.position.x, lint.position.z), inBasic, onePixel, asAnEnd)).toEqual({ overId: lint.id, refusedId: null })
    })

    it('what is let go on a shape is written in the diagram above, in one undo step; the list takes it away in one more', () => {
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const before = s().doc
      const steps = s().past.length
      const failed = shape(before.nodes, 'Failed build')
      expect(setEndInside(back.id, 'source', failed.id, 'above')).toBe(true)
      expect(s().past.length).toBe(steps + 1)
      expect(s().doc.trail![0].edges[back.id].source.inside).toBe(failed.id)
      // The open diagram's own shapes and connectors are the very objects they were.
      expect(s().doc.nodes).toBe(before.nodes)
      expect(s().doc.edges).toBe(before.edges)
      // The list on the plate: the way to the shape outside, the row for nothing said, then the nine shapes, the one said ticked.
      const rows = rimRows(back.id, 'source')
      const [outside, ...actions] = rows.filter((row): row is Extract<typeof row, { id: string }> => 'id' in row)
      expect(outside.label).toBe('Go to Coding agent')
      expect(actions[0].label).toBe('When the inside is done')
      expect(actions.find((row) => 'checked' in row && row.checked)?.label).toBe('Failed build')
      // No "Open it and show me": the diagram is open.
      expect(actions.some((row) => row.label === 'Open it and show me')).toBe(false)
      const first = actions[0]
      if ('onSelect' in first) first.onSelect?.()
      expect(s().past.length).toBe(steps + 2)
      expect(Object.prototype.hasOwnProperty.call(s().doc.trail![0].edges[back.id].source, 'inside')).toBe(false)
      s().undo()
      s().undo()
      expect(s().doc.trail![0].edges[back.id]).toEqual(before.trail![0].edges[back.id])
    })
  })

  describe('the fit', () => {
    const { FLAT, LENS } = lensesOn({ width: 1280, height: 720 })

    it('rimBox answers null at the root, in a capture and while presenting; in Basic as in AI factory it holds the rim', () => {
      // At the root: no rim arrow.
      expect(drawnRim(s().doc, true, '')).toEqual([])
      tellRim(null)
      expect(rimBox()).toBeNull()
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const doc = s().doc
      // AI factory: three rim arrows, and a box.
      const arrows = drawnRim(doc, true, '')
      expect(arrows).toHaveLength(3)
      tellRim(doc, arrows)
      expect(rimBox()).not.toBeNull()
      // Basic, nothing said: the same three arrows, and a box.
      const basic = drawnRim(doc, false, '')
      expect(basic).toHaveLength(3)
      tellRim(doc, basic)
      expect(rimBox()).not.toBeNull()
      // No arrow, no box.
      expect(boxOfRim(doc, [])).toBeNull()
      // A capture, an export, presenting: the layer draws nothing and tells nothing.
      tellRim(null)
      expect(rimBox()).toBeNull()
      // A capture frames its picture in the very step that begins it, before the layer has heard: whoever told
      // the rim is asked again at the moment of the fit, and the box is then the very one it was.
      let capturing = false
      tellRim(doc, arrows, undefined, () => !capturing)
      expect(rimBox()).not.toBeNull()
      const box = fitBox(doc, undefined, false)
      expect(withRim(box, true)).not.toBe(box)
      capturing = true
      expect(rimBox()).toBeNull()
      expect(withRim(box, true)).toBe(box)
    })

    it('with no rim the box a fit frames is the very object it was handed; a fit of a selection never takes the rim in', () => {
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const doc = s().doc
      const box = fitBox(doc, undefined, false)
      tellRim(null)
      expect(withRim(box, true)).toBe(box)
      tellRim(doc, drawnRim(doc, true, ''))
      expect(withRim(box, false)).toBe(box)
      const wider = withRim(box, true)
      expect(wider).not.toBe(box)
      expect(wider.min.x).toBeLessThan(box.min.x)
      expect(wider.max.x).toBeGreaterThan(box.max.x)
      expect(wider.min.z).toBeLessThan(box.min.z)
    })

    it('a fit of everything frames the rim arrows that are drawn: a little smaller than before, and at the root to the number what it was', () => {
      const viewport = { width: 1280, height: 720 }
      const opts = { spatial: false, lens: false }
      tellRim(null)
      const rootFit = frameContent('all', 0, 0, viewport, opts)
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const doc = s().doc
      const bare = frameContent('all', 0, 0, viewport, opts)!
      tellRim(doc, drawnRim(doc, true, ''))
      const rimmed = frameContent('all', 0, 0, viewport, opts)!
      expect(rimmed.scale).toBeLessThan(bare.scale)
      // A named shape is framed exactly as it was.
      const lint = shape(doc.nodes, 'Lint')
      tellRim(null)
      const named = frameContent([lint.id], 0, 0, viewport, opts)
      tellRim(doc, drawnRim(doc, true, ''))
      expect(frameContent([lint.id], 0, 0, viewport, opts)).toEqual(named)
      // Back at the root nothing is told: the fit is what it was.
      s().exitDiagram()
      tellRim(null)
      expect(frameContent('all', 0, 0, viewport, opts)).toEqual(rootFit)
    })

    it("a story's sight inside a shape is to the number what it was, rim or no rim", () => {
      const scope = shape(root.nodes, 'CI pipeline').id
      tellRim(null)
      const flat = wholeShot(root, scope, ANGLE, FLAT)
      const deep = wholeShot(root, scope, ANGLE, LENS, { fades: true })
      expect(flat).not.toBeNull()
      s().enterDiagram(scope)
      const doc = s().doc
      tellRim(doc, drawnRim(doc, true, ''))
      expect(rimBox()).not.toBeNull()
      expect(wholeShot(root, scope, ANGLE, FLAT)).toEqual(flat)
      expect(wholeShot(root, scope, ANGLE, LENS, { fades: true })).toEqual(deep)
      // What Story asks is the box of the shapes alone: the very numbers, whatever the rim says.
      const box = fitBox(doc, undefined, false)
      tellRim(null)
      expect(fitBox(doc, undefined, false)).toEqual(box)
    })
  })

  describe('a capture frames the drawing without its rim, and only where the camera stands as the fit left it', () => {
    let pose: CameraPose
    let fits: number
    const camera = (): CameraApi =>
      ({
        getPose: () => pose,
        fit: () => {
          fits += 1
        },
      }) as unknown as CameraApi

    beforeEach(() => {
      pose = { position: [0, 1000, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 0.45 }
      fits = 0
      bridge.camera = camera()
      vi.useFakeTimers()
    })
    afterEach(() => {
      vi.useRealTimers()
      bridge.camera = null
      tellRim(null)
    })

    /** A fit of everything that takes the rim in, and the frame that shows it. */
    function fitWithRim(): void {
      s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      const doc = s().doc
      tellRim(doc, drawnRim(doc, true, ''))
      withRim(fitBox(doc, undefined, false), true)
      noteRimFrame()
    }

    it('frames anew as the capture begins, and with the rim again when it is over', () => {
      fitWithRim()
      captureBegins()
      expect(fits).toBe(1)
      captureEnds()
      expect(fits).toBe(1)
      vi.runAllTimers()
      expect(fits).toBe(2)
      // Over is over: nothing more is framed.
      captureEnds()
      vi.runAllTimers()
      expect(fits).toBe(2)
    })

    it('presenting is framed as a capture is; a camera moved while presenting stays; a capture while presenting frames once', () => {
      fitWithRim()
      // Presenting begins: framed without the rim. A person zooms while presenting: nothing is framed when it ends.
      captureBegins()
      expect(fits).toBe(1)
      pose = { ...pose, zoom: 2 }
      captureEnds()
      vi.runAllTimers()
      expect(fits).toBe(1)
      // Again from a fit with the rim: presenting, then an export while presenting, then both end.
      fits = 0
      withRim(fitBox(s().doc, undefined, false), true)
      noteRimFrame()
      captureBegins()
      captureBegins()
      expect(fits).toBe(1)
      captureEnds()
      vi.runAllTimers()
      expect(fits).toBe(1)
      captureEnds()
      vi.runAllTimers()
      expect(fits).toBe(2)
    })

    it('leaves the camera where a person placed it: the picture shows what they see', () => {
      fitWithRim()
      pose = { ...pose, zoom: 0.9 }
      captureBegins()
      captureEnds()
      vi.runAllTimers()
      expect(fits).toBe(0)
    })

    it('a fit that glides is known by where it comes to rest; what moves the camera after that is a person', () => {
      fitWithRim()
      // The glide: frames within its time show the camera on its way and then at rest.
      vi.advanceTimersByTime(200)
      pose = { ...pose, zoom: 0.5 }
      noteRimFrame()
      vi.advanceTimersByTime(250)
      pose = { ...pose, zoom: 0.56 }
      noteRimFrame()
      // Long after: a person zooms in, and a frame shows it.
      vi.advanceTimersByTime(5000)
      noteRimFrame()
      captureBegins()
      expect(fits).toBe(1)
      captureEnds()
      vi.runAllTimers()
      expect(fits).toBe(2)
      // The same again, but the person has placed the camera since.
      fits = 0
      withRim(fitBox(s().doc, undefined, false), true)
      noteRimFrame()
      vi.advanceTimersByTime(5000)
      pose = { ...pose, zoom: 1.2 }
      noteRimFrame()
      captureBegins()
      captureEnds()
      vi.runAllTimers()
      expect(fits).toBe(0)
    })

    it('does nothing where no rim is drawn (the root)', () => {
      fitWithRim()
      tellRim(null)
      captureBegins()
      captureEnds()
      vi.runAllTimers()
      expect(fits).toBe(0)
    })

    describe('a rim that gains an arrow while its diagram stands open (Basic)', () => {
      const lint = 'n_inside_ci_lint'
      const open = (): string | null => s().doc.openDiagramId ?? null

      beforeEach(() => {
        useUI.setState({ appMode: 'basic', diagramTransition: null })
        // At the root: nothing is known of any rim.
        rimGained(null, [])
        s().enterDiagram(shape(root.nodes, 'CI pipeline').id)
      })

      it('is known as gained: none became some, or one more came; never the rim of a diagram that has only now landed', () => {
        // The diagram came onto the stage in this step: the fit that lands it frames its rim, which comes whole with it.
        const three = drawnRim(s().doc, false, '')
        expect(three.map((arrow) => arrow.words)).toEqual(['from Source control', 'to Coding agent · failed', 'to Unit tests'])
        expect(rimGained(open(), three)).toBe(false)
        // A way is said from the panel's list: the same arrows (another change of the document), nothing gained.
        setEndInside(into.id, 'target', lint, 'above')
        const said = drawnRim(s().doc, false, '')
        expect(said).toHaveLength(3)
        expect(rimGained(open(), said)).toBe(false)
        // One taken away: the drawing stands a little smaller than it need, and nothing is framed for that.
        expect(rimGained(open(), said.slice(0, 2))).toBe(false)
        // One more came.
        expect(rimGained(open(), said)).toBe(true)
        // None became some: the first shape put into an empty diagram brings its whole rim.
        expect(rimGained(open(), [])).toBe(false)
        expect(rimGained(open(), said)).toBe(true)
        // AI factory, where every connector of the shape has its arrow: they all come with the diagram.
        rimGained(null, [])
        expect(rimGained(open(), drawnRim(s().doc, true, ''))).toBe(false)
      })

      it('is framed again where the framing is still the automatic one, once everybody has heard; a camera a person placed stays', async () => {
        setEndInside(into.id, 'target', lint, 'above')
        const doc = s().doc
        tellRim(doc, drawnRim(doc, false, ''))
        frameGrownRim(() => true)
        expect(fits).toBe(0)
        await Promise.resolve()
        expect(fits).toBe(1)
        // The person placed the camera: the rig says so, and nothing moves it.
        frameGrownRim(() => false)
        await Promise.resolve()
        expect(fits).toBe(1)
      })

      it('is not framed while the rim is hidden, while a diagram is on its way, or where no rim is told', async () => {
        setEndInside(into.id, 'target', lint, 'above')
        const doc = s().doc
        tellRim(doc, drawnRim(doc, false, ''))
        // A capture, or presenting: the rim is not drawn, and the framing is the capture's own to make.
        captureBegins()
        const during = fits
        frameGrownRim(() => true)
        await Promise.resolve()
        expect(fits).toBe(during)
        captureEnds()
        vi.runAllTimers()
        fits = 0
        // A diagram on its way onto the stage: the fit that lands it comes.
        useUI.setState({ diagramTransition: { phase: 'in' } as never })
        frameGrownRim(() => true)
        await Promise.resolve()
        useUI.setState({ diagramTransition: null })
        expect(fits).toBe(0)
        // No rim told (it went again before anybody framed it).
        tellRim(null)
        frameGrownRim(() => true)
        await Promise.resolve()
        expect(fits).toBe(0)
      })
    })
  })
})

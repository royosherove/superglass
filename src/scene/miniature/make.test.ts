import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import type { BufferGeometry, Material, Object3D, WebGLRenderer } from 'three'
import type { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as glb from '../../export/glb'
import { getRoutes } from '../../geometry/routing'
import { hoverColor } from '../../model/colors'
import { diagramAsDocument } from '../../model/diagrams'
import { HOME_LOOP_COLORS, homeLoopsOf, putHomeLoop } from '../../model/homeLoop'
import { visibleEdges } from '../../model/layers'
import * as themes from '../../art/registry'
import type { ArchDocument, ID, SubDiagram } from '../../model/types'
import { loadSample } from '../../samples'
import { createModelMaker } from './make'
import type { Model } from './make'
import { LINE_PX, MOST_SHAPES_KEPT, SEE_THROUGH_ORDER, SOLID_ORDER, TRAY_ORDER } from './measures'

const doc = loadSample('ai-software-factory') as ArchDocument
const diagramOf = (name: string): ID => Object.values(doc.diagrams ?? {}).find((diagram) => diagram.name === name)?.id as ID
const AGENT = diagramOf('Inside an agent')
const inside = diagramAsDocument(doc, AGENT) as ArchDocument

/** The real maker of the 3D export. */
const real = () => createModelMaker(async () => glb)
const made = async (): Promise<Model> => (await real().make(doc, AGENT)) as Model

/** Everything of a model that is drawn. */
function drawn(model: Model): Mesh[] {
  const parts: Mesh[] = []
  model.group.traverse((part) => {
    if ((part as Mesh).material) parts.push(part as Mesh)
  })
  return parts
}
const materialsOf = (part: Mesh): Material[] => [part.material].flat()
const trayOf = (model: Model): Mesh => drawn(model).find((part) => part.renderOrder === TRAY_ORDER) as Mesh
const linesOf = (model: Model): LineSegments2 => drawn(model).find((part) => (part as Object3D as LineSegments2).isLineSegments2) as Object3D as LineSegments2

/** The drawing with something of the diagram "Inside an agent" changed. */
const withInside = (change: Partial<SubDiagram>): ArchDocument => ({ ...doc, diagrams: { ...doc.diagrams, [AGENT]: { ...(doc.diagrams ?? {})[AGENT], ...change } } })

/** A maker whose export is a stand-in that comes when `arrives` says: one block for a diagram, which says by the diagram's name when it is freed. */
function makerOfBlocks(arrives: () => Promise<void> = async () => {}) {
  const freed: string[] = []
  const block = (drawing: ArchDocument) => {
    const root = new Group()
    root.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()))
    return { root, lineTriangles: 0, dispose: () => void freed.push(drawing.name) }
  }
  const maker = createModelMaker(async () => {
    await arrives()
    return { buildModel: block, GLB_SCALE: glb.GLB_SCALE }
  })
  return { freed, maker }
}

afterEach(() => vi.restoreAllMocks())

describe('the small model of a diagram inside a shape', () => {
  it('is the diagram’s shapes as the 3D export makes them, in the diagram’s own units, with no connector of the export', async () => {
    const build = vi.spyOn(glb, 'buildModel')
    const model = await made()
    expect(build).toHaveBeenCalledTimes(1)
    expect(build.mock.calls[0][0].edges).toEqual({})
    expect(build.mock.calls[0][1]).toEqual({ labels: false, sheetsOfOneSize: true })
    expect(model.shapes).toBe(Object.keys(inside.nodes).length)
    expect(model.group.getObjectByName('Connectors')).toBeUndefined()
    // The shapes of "Inside an agent" lie hundreds of units apart: the model is as wide as the diagram, not a hundredth of it.
    const xs = model.corners.map((corner) => corner.x)
    const places = Object.values(inside.nodes).map((shape) => shape.position.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(Math.max(...places) - Math.min(...places))
    expect(model.corners).toHaveLength(8)
  })

  it('holds no loop of the diagram: its loops are not handed to the export', async () => {
    const looped = { ...(doc.diagrams ?? {})[AGENT] }
    const [home, end] = Object.values(inside.nodes).filter((shape) => shape.kind !== 'zone')
    putHomeLoop(looped, { id: 'h_small', home: home.id, end: end.id, color: HOME_LOOP_COLORS[0] })
    const withLoop = withInside(looped)
    // The export itself draws that loop.
    expect(glb.buildModel(diagramAsDocument(withLoop, AGENT) as ArchDocument, { labels: false }).root.getObjectByName('Loops')).toBeDefined()
    const build = vi.spyOn(glb, 'buildModel')
    const model = (await real().make(withLoop, AGENT)) as Model
    expect(build).toHaveBeenCalledTimes(1)
    expect(homeLoopsOf(build.mock.calls[0][0])).toEqual([])
    expect(model.group.getObjectByName('Loops')).toBeUndefined()
    // The diagram keeps its loop: a copy went to the export.
    expect(homeLoopsOf(diagramAsDocument(withLoop, AGENT) as ArchDocument)).toHaveLength(1)
  })

  it('is made of a diagram whose lines are more than a 3D model file takes: no line is handed to the export', async () => {
    const diagram = (doc.diagrams ?? {})[AGENT]
    const [edge] = Object.values(diagram.edges)
    const far = diagram.nodes[edge.target.nodeId]
    const withLongLine = withInside({
      nodes: { ...diagram.nodes, [far.id]: { ...far, position: { ...far.position, x: far.position.x + 20_000 } } },
      edges: { ...diagram.edges, [edge.id]: { ...edge, routing: 'straight', style: { ...edge.style, dash: 'dotted', width: 0.1 } } },
    })
    // The export itself refuses that diagram, and says how much the lines of a file may take.
    expect(() => glb.buildModel(diagramAsDocument(withLongLine, AGENT) as ArchDocument, { labels: false })).toThrow(glb.MAX_LINE_TRIANGLES.toLocaleString('en-US'))
    const build = vi.spyOn(glb, 'buildModel')
    expect(await real().make(withLongLine, AGENT)).not.toBeNull()
    expect(build.mock.results[0].value).toMatchObject({ lineTriangles: 0 })
  })

  it('stands on a tray in the colour of the outline round a shape under the pointer, which is drawn first and clears the depth', async () => {
    const model = await made()
    const tray = trayOf(model)
    const others = drawn(model).filter((part) => part !== tray)
    expect(TRAY_ORDER).toBeLessThan(SOLID_ORDER)
    expect(others.every((part) => part.renderOrder > tray.renderOrder)).toBe(true)
    expect((materialsOf(tray)[0] as Material & { color: { getHexString: () => string } }).color.getHexString()).toBe(hoverColor(inside.settings.background).slice(1).toLowerCase())
    const renderer = { clearDepth: vi.fn() }
    tray.onBeforeRender(renderer as unknown as WebGLRenderer, ...([] as unknown as [never, never, never, never, never]))
    expect(renderer.clearDepth).toHaveBeenCalledTimes(1)
    // It is drawn wherever any of the model is: a tray out of the picture would leave the rest cut.
    expect(tray.frustumCulled).toBe(false)
    // The tray lies under everything else.
    expect(Math.min(...model.corners.map((corner) => corner.y))).toBeLessThan(-8)
  })

  it('every mesh is drawn last and takes no ray', async () => {
    const model = await made()
    const parts = drawn(model)
    expect(parts.length).toBeGreaterThan(Object.keys(inside.nodes).length)
    for (const part of parts) {
      expect([TRAY_ORDER, SOLID_ORDER, SEE_THROUGH_ORDER]).toContain(part.renderOrder)
      // Only what is marked see-through is drawn after the solid things of the stage.
      expect(materialsOf(part).every((material) => material.transparent)).toBe(true)
      expect(part.castShadow || part.receiveShadow).toBe(false)
    }
    expect(parts.some((part) => part.renderOrder === SEE_THROUGH_ORDER)).toBe(true)
    model.group.updateMatrixWorld(true)
    const middle = model.corners.reduce<Vector3>((sum, corner) => sum.add(new Vector3(corner.x / 8, corner.y / 8, corner.z / 8)), new Vector3())
    const down = new Raycaster(new Vector3(middle.x, 1e5, middle.z), new Vector3(0, -1, 0))
    expect(down.intersectObject(model.group, true)).toEqual([])
  })

  it('every connector of the diagram inside is a line of 1.5 px in the model', async () => {
    const model = await made()
    const lines = linesOf(model)
    // One piece of line between every two points of every connector's route, and nothing else.
    const routes = getRoutes(inside)
    const pieces = visibleEdges(inside).map((edge) => (routes.get(edge.id)?.samples.length ?? 1) - 1)
    expect(pieces.length).toBeGreaterThan(10)
    expect(pieces.every((count) => count > 0)).toBe(true)
    expect(lines.geometry.getAttribute('instanceStart').count).toBe(pieces.reduce((sum, count) => sum + count, 0))
    expect(LINE_PX).toBe(1.5)
    expect(lines.material.linewidth).toBe(1.5)
    // Pixels of the screen, at every size; one plain line, no dashes.
    expect(lines.material.worldUnits).toBe(false)
    expect(lines.material.dashed).toBe(false)
    expect(lines.material.vertexColors).toBe(true)
    expect(lines.renderOrder).toBe(SOLID_ORDER)
  })

  it('a model that is dropped frees its geometries and materials', async () => {
    const maker = real()
    const model = (await maker.make(doc, AGENT)) as Model
    const owned = new Set<BufferGeometry | Material>()
    for (const part of drawn(model)) for (const resource of [part.geometry, ...materialsOf(part)]) owned.add(resource)
    const freed = [...owned].map((resource) => vi.spyOn(resource, 'dispose'))
    expect(freed.length).toBeGreaterThan(40)
    maker.drop()
    expect(freed.filter((dispose) => dispose.mock.calls.length === 0)).toHaveLength(0)
  })

  it('is kept while the shapes, connectors and layers of its diagram, the settings of the drawing and the shape themes are the same, whatever else of the drawing changed', async () => {
    const maker = real()
    const first = (await maker.make(doc, AGENT)) as Model
    const freed = vi.spyOn(trayOf(first).geometry, 'dispose')
    expect(await maker.make(doc, AGENT)).toBe(first)
    // Another edit of the drawing, a shape moved outside the diagram, another name for the drawing and for the diagram.
    expect(await maker.make({ ...doc }, AGENT)).toBe(first)
    expect(await maker.make({ ...doc, name: 'Named anew', nodes: { ...doc.nodes }, edges: { ...doc.edges } }, AGENT)).toBe(first)
    expect(await maker.make(withInside({ name: 'Named anew' }), AGENT)).toBe(first)
    expect(freed).not.toHaveBeenCalled()
  })

  it('is made anew, the old one freed, when one of them is another', async () => {
    const diagram = (doc.diagrams ?? {})[AGENT]
    const changed: Array<() => ArchDocument> = [
      () => withInside({ nodes: { ...diagram.nodes } }),
      () => withInside({ edges: { ...diagram.edges } }),
      () => withInside({ layers: [...diagram.layers] }),
      () => ({ ...doc, settings: { ...doc.settings } }),
      () => {
        vi.spyOn(themes, 'shapeThemesVersion').mockReturnValue(themes.shapeThemesVersion() + 1)
        return doc
      },
    ]
    for (const change of changed) {
      const maker = real()
      const first = (await maker.make(doc, AGENT)) as Model
      const freed = vi.spyOn(trayOf(first).geometry, 'dispose')
      const second = await maker.make(change(), AGENT)
      expect(second).not.toBeNull()
      expect(second).not.toBe(first)
      expect(freed).toHaveBeenCalledTimes(1)
    }
  })

  it('a model whose making ends after the kept models were dropped is freed and not kept', async () => {
    let arrive = () => {}
    const { maker, freed } = makerOfBlocks(() => new Promise<void>((resolve) => (arrive = resolve)))
    const making = maker.make(doc, AGENT)
    maker.drop()
    arrive()
    expect(await making).toBeNull()
    expect(freed).toEqual(['Inside an agent'])
    // Nothing of it was kept: the next one is made anew, and a second drop frees that one alone.
    expect(await maker.make(doc, AGENT)).not.toBeNull()
    maker.drop()
    expect(freed).toEqual(['Inside an agent', 'Inside an agent'])
  })

  it('every kept model is freed at another drawing, at another open diagram and when the graphics have come back', async () => {
    const { maker, freed } = makerOfBlocks()
    const elsewhere = { ...doc, id: 'another-drawing' }
    const stages: Array<[ArchDocument, number]> = [
      [doc, 0],
      [elsewhere, 0],
      [{ ...elsewhere, openDiagramId: AGENT }, 0],
      [{ ...elsewhere, openDiagramId: AGENT }, 1],
    ]
    for (const [at, stage] of stages.entries()) {
      maker.shows(...stage)
      expect(freed).toHaveLength(at)
      await maker.make(doc, AGENT)
      // The same stage said again frees nothing.
      maker.shows(...stage)
      expect(freed).toHaveLength(at)
    }
  })

  it('a model on the stage is freed only once it is off it, and once', async () => {
    const { maker, freed } = makerOfBlocks()
    const first = await maker.make(doc, AGENT)
    maker.stands(first)
    // Its diagram changed under it, and then the kept models were dropped: it stands as it was made.
    const second = await maker.make(withInside({ nodes: { ...(doc.diagrams ?? {})[AGENT].nodes } }), AGENT)
    expect(second).not.toBe(first)
    maker.drop()
    expect(freed).toEqual(['Inside an agent'])
    maker.stands(null)
    expect(freed).toEqual(['Inside an agent', 'Inside an agent'])
    maker.drop()
    expect(freed).toHaveLength(2)
  })

  it('two rests on shapes of one diagram while it is being made get one model', async () => {
    const maker = real()
    const [one, other] = await Promise.all([maker.make(doc, AGENT), maker.make(doc, AGENT)])
    expect(one).not.toBeNull()
    expect(other).toBe(one)
  })

  it('an unknown diagram and an empty one get no model', async () => {
    const maker = real()
    expect(await maker.make(doc, 'no-such-diagram')).toBeNull()
    const emptied = { ...doc, diagrams: { ...doc.diagrams, [AGENT]: { ...(doc.diagrams ?? {})[AGENT], nodes: {}, edges: {} } } }
    expect(await maker.make(emptied, AGENT)).toBeNull()
  })

  it('a maker that throws leaves no model and says so once', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const build = vi.fn(() => {
      throw new Error('no model today')
    })
    const maker = createModelMaker(async () => ({ buildModel: build, GLB_SCALE: glb.GLB_SCALE }))
    expect(await maker.make(doc, AGENT)).toBeNull()
    expect(await maker.make(doc, diagramOf('Inside CI'))).toBeNull()
    expect(said).toHaveBeenCalledTimes(1)
    expect(build).toHaveBeenCalledTimes(1)
  })

  it('code of the export that does not come leaves no model and says so once', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const maker = createModelMaker(() => Promise.reject(new Error('offline')))
    maker.ask()
    expect(await maker.make(doc, AGENT)).toBeNull()
    expect(await maker.make(doc, AGENT)).toBeNull()
    expect(said).toHaveBeenCalledTimes(1)
  })

  it('asks for the export’s code once, and not before it is asked', async () => {
    const load = vi.fn(async () => glb)
    const maker = createModelMaker(load)
    expect(load).not.toHaveBeenCalled()
    maker.ask()
    maker.ask()
    await maker.make(doc, AGENT)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('keeps the last models whose shapes sum to at most 180, and frees the older ones', async () => {
    expect(MOST_SHAPES_KEPT).toBe(180)
    const { maker, freed } = makerOfBlocks()
    // Eleven diagrams of 17 shapes are 187 shapes.
    const copies = Array.from({ length: 11 }, (_, i) => `copy-${i}`)
    const many = { ...doc, diagrams: Object.fromEntries(copies.map((id) => [id, { ...(doc.diagrams ?? {})[AGENT], id, name: id }])) }
    for (const id of copies.slice(0, 10)) await maker.make(many, id)
    expect(freed).toEqual([])
    await maker.make(many, copies[10])
    expect(freed).toEqual(['copy-0'])
  })
})

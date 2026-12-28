import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import type { BufferGeometry, Material, Object3D, WebGLRenderer } from 'three'
import type { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as glb from '../../export/glb'
import { searchSteps } from '../../geometry/path'
import { getRoutes } from '../../geometry/routing'
import { hoverColor } from '../../model/colors'
import { diagramAsDocument } from '../../model/diagrams'
import { HOME_LOOP_COLORS, homeLoopsOf, putHomeLoop } from '../../model/homeLoop'
import { visibleEdges } from '../../model/layers'
import * as themes from '../../art/registry'
import type { ArchDocument, ID, SubDiagram } from '../../model/types'
import { loadSample } from '../../samples'
import * as readersStage from '../readersStage'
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

  it('stands on a tray for the colour that the diagram says of its own', async () => {
    const model = (await real().make(withInside({ background: '#f4f1e8' }), AGENT)) as Model
    const colour = (materialsOf(trayOf(model))[0] as Material & { color: { getHexString: () => string } }).color.getHexString()
    expect(colour).toBe(hoverColor('#f4f1e8').slice(1).toLowerCase())
    expect(hoverColor('#f4f1e8')).not.toBe(hoverColor(inside.settings.background))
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
      () => withInside({ background: '#14202e' }),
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

describe('the maker of a stage that is asked whether it would show the diagram inside a shape', () => {
  /** The shape of the example that holds the diagram "Inside an agent". */
  const holderIn = (drawing: ArchDocument): ID => Object.values(drawing.nodes).find((shape) => shape.explodesTo === AGENT)?.id as ID
  /** A maker of blocks that asks `answer` first, and counts the models it made and the times the code of the export was asked for. */
  function askingMaker(answer?: (drawing: ArchDocument, holder: ID, waits: () => boolean) => Promise<boolean>) {
    const count = { models: 0, loads: 0 }
    const block = () => {
      count.models++
      const root = new Group()
      root.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()))
      return { root, lineTriangles: 0, dispose: () => {} }
    }
    const maker = createModelMaker(async () => {
      count.loads++
      return { buildModel: block, GLB_SCALE: glb.GLB_SCALE }
    }, answer)
    return { count, maker }
  }

  it('where the answer is no: no model, no code of the export asked for, no route worked out, and nothing said; the next rest asks anew', async () => {
    const fresh = loadSample('ai-software-factory') as ArchDocument
    const answer = vi.fn(async () => false)
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { count, maker } = askingMaker(answer)
    const steps = searchSteps()
    expect(await maker.make(fresh, AGENT, holderIn(fresh))).toBeNull()
    expect(await maker.make(fresh, AGENT, holderIn(fresh))).toBeNull()
    expect([count.models, count.loads, searchSteps() - steps, maker.broken()]).toEqual([0, 0, 0, false])
    expect(answer.mock.calls).toEqual([
      [fresh, holderIn(fresh), expect.any(Function)],
      [fresh, holderIn(fresh), expect.any(Function)],
    ])
    expect(said).not.toHaveBeenCalled()
  })

  it('where the answer is yes: one model, with the routes of the diagram, and a kept model is handed out without a question more', async () => {
    const fresh = loadSample('ai-software-factory') as ArchDocument
    const answer = vi.fn(async () => true)
    const { count, maker } = askingMaker(answer)
    const steps = searchSteps()
    const model = await maker.make(fresh, AGENT, holderIn(fresh))
    expect(model).not.toBeNull()
    expect(searchSteps() - steps).toBeGreaterThan(0)
    expect(await maker.make(fresh, AGENT, holderIn(fresh))).toBe(model)
    expect([count.models, answer.mock.calls.length]).toEqual([1, 1])
  })

  it('a question that fails is a no: no model, nothing said, and the maker makes the next model', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const answer = vi.fn(async () => true).mockRejectedValueOnce(new Error('made up: no answer'))
    const { count, maker } = askingMaker(answer)
    expect(await maker.make(doc, AGENT, holderIn(doc))).toBeNull()
    expect([count.models, maker.broken()]).toEqual([0, false])
    expect(await maker.make(doc, AGENT, holderIn(doc))).not.toBeNull()
    expect(said).not.toHaveBeenCalled()
  })

  it('kept models that are dropped while the question is asked leave no model of the stage that has gone', async () => {
    let answers = (_yes: boolean): void => {}
    const { count, maker } = askingMaker(() => new Promise((answer) => (answers = answer)))
    const asked = maker.make(doc, AGENT, holderIn(doc))
    maker.drop()
    answers(true)
    expect(await asked).toBeNull()
    expect(count.models).toBe(0)
  })

  it('hands the question the word of the rest that asks: a question that fails for a rest that is over leaves no model and says nothing, and the next rest gets its model', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const answer = async (_drawing: ArchDocument, _holder: ID, waits: () => boolean): Promise<boolean> => waits() || Promise.reject(new Error('made up: nobody waits'))
    const { count, maker } = askingMaker(answer)
    expect(await maker.make(doc, AGENT, holderIn(doc), () => false)).toBeNull()
    expect(await maker.make(doc, AGENT, holderIn(doc), () => true)).not.toBeNull()
    expect([count.models, maker.broken(), said.mock.calls.length]).toEqual([1, false, 0])
  })

  /** A maker whose question waits until the row answers it, and the word that the question was handed. */
  function heldQuestion() {
    const question = { waits: (): boolean => false, answers: (_yes: boolean): void => {} }
    const asking = askingMaker((_drawing, _holder, waits) => {
      question.waits = waits
      return new Promise((answer) => (question.answers = answer))
    })
    return { ...asking, question }
  }

  it('a second rest on the diagram while the question is asked: the question goes on by the word of the rest that came last, and both get the one model', async () => {
    const { count, maker, question } = heldQuestion()
    const first = maker.make(doc, AGENT, holderIn(doc), () => false)
    expect(question.waits()).toBe(false)
    const second = maker.make(doc, AGENT, holderIn(doc), () => true)
    expect(question.waits()).toBe(true)
    question.answers(true)
    const [one, other] = await Promise.all([first, second])
    expect([one !== null, other === one, count.models]).toEqual([true, true, 1])
  })

  it('the word says no once the kept models were dropped, and yes for a rest that says nothing of itself', async () => {
    const { maker, question } = heldQuestion()
    const asked = maker.make(doc, AGENT, holderIn(doc))
    expect(question.waits()).toBe(true)
    maker.drop()
    expect(question.waits()).toBe(false)
    question.answers(false)
    expect(await asked).toBeNull()
  })

  it('where nobody is asked, the stage of the app, a model is made as it always was', async () => {
    const { count, maker } = askingMaker()
    expect(await maker.make(doc, AGENT, holderIn(doc))).not.toBeNull()
    expect(await askingMaker(vi.fn(async () => false)).maker.make(doc, AGENT)).not.toBeNull()
    expect(count.models).toBe(1)
  })
})

describe('the small model of a diagram inside that a stranger made', () => {
  const diagrams = doc.diagrams ?? {}
  const agent = diagrams[AGENT]
  const [first] = Object.values(agent.nodes)
  /** A maker with the real export that counts the models it built. */
  function counting() {
    const buildModel = vi.fn(glb.buildModel)
    return { buildModel, maker: createModelMaker(async () => ({ buildModel, GLB_SCALE: glb.GLB_SCALE })) }
  }

  it('a shape of the diagram inside with a name of 10,000 letters gets its model', async () => {
    const long = String.fromCharCode(0x6d).repeat(10_000)
    const { buildModel, maker } = counting()
    const model = await maker.make(withInside({ nodes: { ...agent.nodes, [first.id]: { ...first, label: long } } }), AGENT)
    expect([model?.shapes, buildModel.mock.calls.length, maker.broken()]).toEqual([Object.keys(agent.nodes).length, 1, false])
  })

  it('a diagram inside that holds itself two levels down is made once, with its own shapes alone', async () => {
    const again = 'g_again'
    const loops: ArchDocument = {
      ...doc,
      diagrams: {
        ...diagrams,
        [AGENT]: { ...agent, nodes: { ...agent.nodes, [first.id]: { ...first, explodesTo: again } } },
        [again]: { ...agent, id: again, name: 'Inside again', nodes: { ...agent.nodes, [first.id]: { ...first, explodesTo: AGENT } } },
      },
    }
    const { buildModel, maker } = counting()
    const model = await maker.make(loops, AGENT)
    expect([model?.shapes, buildModel.mock.calls.length, maker.broken()]).toEqual([Object.keys(agent.nodes).length, 1, false])
  })

  it('a diagram inside that is named by a word that every object knows gets no model, and nothing is said', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { buildModel, maker } = counting()
    expect(await maker.make(doc, '__proto__')).toBeNull()
    expect(await maker.make(doc, 'constructor')).toBeNull()
    expect([buildModel.mock.calls.length, maker.broken(), said.mock.calls.length]).toEqual([0, false, 0])
  })

  it('where the export refuses the diagram, the page is told one fixed sentence with the error of the export, and no model comes from then on', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const refusal = new Error('made up: refused')
    const maker = createModelMaker(async () => ({ buildModel: () => { throw refusal }, GLB_SCALE: glb.GLB_SCALE }))
    expect(await maker.make(doc, AGENT)).toBeNull()
    expect(await maker.make(doc, AGENT)).toBeNull()
    expect(said.mock.calls).toEqual([['The small model of the diagram inside a shape could not be made.', refusal]])
    expect(maker.broken()).toBe(true)
  })

  it('on the stage of a reader, where the export refuses a diagram: no model for that shape, nothing is written to the console of the page, and the next diagram gets its model', async () => {
    vi.spyOn(readersStage, 'stageIsAReaders').mockReturnValue(true)
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const buildModel = vi.fn(glb.buildModel).mockImplementationOnce(() => {
      throw new Error('made up: refused')
    })
    const maker = createModelMaker(async () => ({ buildModel, GLB_SCALE: glb.GLB_SCALE }))
    expect(await maker.make(doc, AGENT)).toBeNull()
    expect(await maker.make(doc, diagramOf('Inside CI'))).not.toBeNull()
    expect([said.mock.calls.length, maker.broken()]).toEqual([0, false])
  })
})

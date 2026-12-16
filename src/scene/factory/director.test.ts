import { describe, expect, it } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import type { Box3 } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, CameraPose, ID, SubDiagram } from '../../model/types'
import { aiSoftwareFactory } from '../../samples/softwareFactory'
import { fadeDistances, GHOST_SLACK, GHOST_THRESHOLD, presenceTargets } from '../layerDive'
import { boxCorners, shapesBox } from '../stage/bounds'
import { FULL_TAN, ISO_AZIMUTH } from '../stage/constants'
import { easeInOut, poseToView, viewProjector } from '../stage/math'
import { readFactory, readRun, simulate } from '../../factory/engine'
import type { Beat } from '../../factory/engine/types'
import { diagramOf, planShots, poseAt, routeShot, SHOT, takesIn, wholeShot } from './director'
import type { Lens, Shot, ShotOptions } from './director'
import { ANGLE, FLAT, LENS, PARALLEL } from './director.testkit'

const LENSES: Array<[string, Lens]> = [
  ['the 3D lens', LENS],
  ['the parallel projection', PARALLEL],
  ['the flat view', FLAT],
]

const beat = (index: number, scope: string, nodes: ID[], edges: ID[] = []): Beat => ({
  index,
  steps: [],
  title: '',
  say: '',
  start: index,
  end: index + 1,
  scope,
  nodes,
  edges,
  moves: [],
})

/** What a beat needs in the picture, worked out apart from the director: its shapes with the names under them, and its routes. */
function boxOf(doc: ArchDocument, beats: readonly Beat[], lens: Lens): Box3 | null {
  const scope = beats[0].scope
  const diagram = diagramOf(doc, scope)
  if (!diagram) return null
  const nodes = [...new Set(beats.flatMap((b) => b.nodes))].filter((id) => diagram.nodes[id])
  if (nodes.length === 0) return null
  const box = shapesBox(diagram, nodes, lens.spatial)
  const min = { ...box.min }
  const max = { ...box.max }
  for (const id of new Set(beats.flatMap((b) => b.edges))) {
    for (const p of getRoutes(diagram).get(id)?.points ?? []) {
      min.x = Math.min(min.x, p.x)
      min.y = Math.min(min.y, p.y)
      min.z = Math.min(min.z, p.z)
      max.x = Math.max(max.x, p.x)
      max.y = Math.max(max.y, p.y)
      max.z = Math.max(max.z, p.z)
    }
  }
  return { min, max }
}

const scaleOf = (pose: CameraPose, lens: Lens) => poseToView(pose, lens.viewport.height).scale

/** How far the eye of a pose is from a layer's plane along the line of sight, and the distances at which that layer starts to fade and is a ghost. */
function fadeOf(diagram: ArchDocument, pose: CameraPose, lens: Lens, layerId: ID) {
  const { polar } = poseToView(pose, lens.viewport.height)
  const distance = (pose.position[1] - layerElevation(diagram, layerId)) / Math.cos(polar)
  const band = fadeDistances(diagram, { tanHalfFov: FULL_TAN, aspect: lens.viewport.width / lens.viewport.height }).get(layerId)
  return { distance, band }
}

/** Where in the stack the highest layer a beat touches is, and the visible layers above it. */
function layersOf(diagram: ArchDocument, b: Beat) {
  const top = Math.max(...b.nodes.map((id) => diagram.layers.findIndex((l) => l.id === diagram.nodes[id]?.layerId)))
  return { top: diagram.layers[top], above: diagram.layers.filter((l, i) => i > top && l.visible) }
}

/** The shot a diagram was last seen from before beat `index`. */
function shotBefore(shots: readonly Shot[], index: number): Shot | undefined {
  for (let i = index - 1; i >= 0; i--) if (shots[i].scope === shots[index].scope) return shots[i]
  return undefined
}

/* ---------------------------------------------------------------- a small factory */

/**
 * Three layers and a diagram inside one shape. The story starts on the top layer, comes down a layer at a time,
 * goes inside `m2`, runs along the ground layer and then far to the east, and ends with a long hop east on the
 * middle layer.
 */
function smallFactory(spacing = 240): ArchDocument {
  const doc = createDocument('Small factory')
  doc.settings = { ...doc.settings, layerSpacing: spacing }
  const ground = doc.layers[0].id
  doc.layers.push(createLayer('Middle', 1, 'l_mid'), createLayer('Top', 2, 'l_top'))
  const put = (into: Pick<ArchDocument, 'nodes'>, id: ID, layerId: ID, x: number, z: number) => {
    into.nodes[id] = createNode({ kind: 'roundedBox', layerId, id, label: id, x, z })
  }
  const link = (into: Pick<ArchDocument, 'edges'>, id: ID, from: ID, to: ID) => {
    into.edges[id] = createEdge({ id, source: from, target: to })
  }
  put(doc, 't1', 'l_top', -600, -400)
  put(doc, 't2', 'l_top', -300, -400)
  put(doc, 'm1', 'l_mid', -300, 0)
  put(doc, 'm2', 'l_mid', 0, 0)
  put(doc, 'g0', ground, -600, 400)
  put(doc, 'g1', ground, 0, 400)
  put(doc, 'g2', ground, 300, 400)
  put(doc, 'g3', ground, 600, 400)
  put(doc, 'g9', ground, 2400, 400)
  put(doc, 'm9', 'l_mid', 2200, 0)
  link(doc, 'e1', 't1', 't2')
  link(doc, 'e2', 't2', 'm1')
  link(doc, 'e3', 'm1', 'm2')
  link(doc, 'e4', 'm2', 'g1')
  link(doc, 'e5', 'g1', 'g2')
  link(doc, 'e6', 'g2', 'g3')
  link(doc, 'e7', 'g3', 'g9')
  link(doc, 'e8', 'm2', 'm9')
  link(doc, 'e9', 'g0', 'g9')
  const inner: SubDiagram = { id: 'g_inner', name: 'Inside m2', layers: [createLayer('Layer 1', 0, 'l_inner')], groundLayerId: 'l_inner', nodes: {}, edges: {}, views: [] }
  put(inner, 'i1', 'l_inner', 4000, 4000)
  put(inner, 'i2', 'l_inner', 4300, 4000)
  link(inner, 'ei', 'i1', 'i2')
  doc.nodes.m2.explodesTo = inner.id
  doc.diagrams = { [inner.id]: inner }
  return doc
}

const SMALL_BEATS: Beat[] = [
  beat(0, '', ['t1', 't2'], ['e1']),
  beat(1, '', ['t2', 'm1'], ['e2']),
  beat(2, '', ['m1', 'm2'], ['e3']),
  beat(3, 'm2', ['i1', 'i2'], ['ei']),
  beat(4, '', ['m2', 'g1'], ['e4']),
  beat(5, '', ['g1', 'g2'], ['e5']),
  beat(6, '', ['g2', 'g3'], ['e6']),
  beat(7, '', ['g3', 'g9'], ['e7']),
  beat(8, '', []),
  beat(9, '', ['gone']),
  beat(10, '', ['m2', 'm9'], ['e8']),
]

/**
 * The example, and the beats of the path its work finds by itself: the lead of the one built-in scenario, alone
 * (docs/design/ai-factory-spec.md, 2.3), one piece of work that goes down four layers and into three shapes.
 */
function example() {
  const doc = aiSoftwareFactory()
  const graph = readFactory(doc)
  const run = simulate(graph, BUILT_IN_SCENARIOS[0], { part: 'lead' })
  return { doc, beats: readRun(run, graph).beats() }
}

const CASES: Array<[string, () => { doc: ArchDocument; beats: readonly Beat[] }]> = [
  ['the example', example],
  ['a small factory', () => ({ doc: smallFactory(), beats: SMALL_BEATS })],
]

/* ---------------------------------------------------------------- the rules of 4.6 */

describe.each(CASES)('planShots on %s', (_name, make) => {
  const { doc, beats } = make()

  it('gives one shot for each beat, in the diagram the beat is in', () => {
    const shots = planShots(doc, beats, ANGLE, LENS, { through: true })
    expect(shots).toHaveLength(beats.length)
    expect(shots.map((s) => s.scope)).toEqual(beats.map((b) => b.scope))
    expect(new Set(beats.map((b) => b.scope)).size).toBeGreaterThan(1)
  })

  describe.each(LENSES)('in %s', (_lens, lens) => {
    for (const through of [true, false]) {
      const shots = planShots(doc, beats, ANGLE, lens, { through })
      const said = through ? 'going through the layers' : 'not going through'

      it(`has the box of every step inside its picture, ${said}`, () => {
        beats.forEach((b, i) => {
          const box = boxOf(doc, [b], lens)
          if (box) expect(takesIn(shots[i].pose, lens, box, 0), `beat ${i}`).toBe(true)
        })
      })

      it(`is never closer than 160% nor further than the whole diagram, ${said}`, () => {
        beats.forEach((b, i) => {
          const whole = wholeShot(doc, b.scope, ANGLE, lens, { fades: true })
          const scale = scaleOf(shots[i].pose, lens)
          expect(scale, `beat ${i}`).toBeLessThanOrEqual(SHOT.closest + 1e-9)
          if (whole) expect(scale, `beat ${i}`).toBeGreaterThanOrEqual(scaleOf(whole.pose, lens) * (1 - 1e-9))
        })
      })

      it(`holds when the step is in the picture in hand and moves when it is not, ${said}`, () => {
        let held = 0
        let moved = 0
        beats.forEach((b, i) => {
          const before = shotBefore(shots, i)
          const box = boxOf(doc, [b], lens)
          if (shots[i].held) {
            held++
            expect(before, `beat ${i}`).toBeDefined()
            expect(shots[i].pose, `beat ${i}`).toEqual(before?.pose)
            if (box) expect(takesIn(shots[i].pose, lens, box, SHOT.stillSpare), `beat ${i}`).toBe(true)
          } else if (before && box) {
            moved++
            // Where no layer fades, the only reason to move is a step that has left the frame.
            if (lens !== LENS) expect(takesIn(before.pose, lens, box, SHOT.stillSpare), `beat ${i}`).toBe(false)
          }
        })
        expect(held).toBeGreaterThan(0)
        expect(moved).toBeGreaterThan(0)
      })
    }

    it('sees every step from the angle given: Story never turns the view', () => {
      for (const shot of planShots(doc, beats, ANGLE, lens, { through: true })) {
        const view = poseToView(shot.pose, lens.viewport.height)
        expect(view.azimuth).toBeCloseTo(lens.spatial ? ANGLE.azimuth : 0, 6)
        expect(view.polar).toBeCloseTo(lens.spatial ? ANGLE.polar : 0, 6)
        expect(shot.pose.projection).toBe(lens === LENS ? 'perspective' : 'orthographic')
      }
    })

    it('gives the same shots for the same input', () => {
      const again = make()
      expect(planShots(again.doc, again.beats, ANGLE, lens, { through: true })).toEqual(planShots(doc, beats, ANGLE, lens, { through: true }))
    })
  })

  it('keeps every pose of the flat view straight down, north up and parallel', () => {
    for (const shot of planShots(doc, beats, ANGLE, FLAT, { through: true })) {
      const { position, target, projection, zoom } = shot.pose
      expect(projection).toBe('orthographic')
      expect(position[0]).toBe(target[0])
      expect(position[2]).toBe(target[2])
      expect(position[1]).toBeGreaterThan(target[1])
      expect(zoom).toBeGreaterThan(0)
    }
  })

  it('goes through the layers above a step, and keeps the layer of the step whole', () => {
    const shots = planShots(doc, beats, ANGLE, LENS, { through: true })
    let passed = 0
    beats.forEach((b, i) => {
      const diagram = diagramOf(doc, b.scope)
      if (!diagram || !boxOf(doc, [b], LENS)) return
      const { top, above } = layersOf(diagram, b)
      const own = fadeOf(diagram, shots[i].pose, LENS, top.id)
      if (own.band) expect(own.distance, `beat ${i}: its own layer`).toBeGreaterThanOrEqual(own.band.start)
      // The layers nearer the camera turn first: whatever is passed is passed from the top down.
      const ghosts = above.map((layer) => {
        const { distance, band } = fadeOf(diagram, shots[i].pose, LENS, layer.id)
        return !!band && distance <= band.end
      })
      ghosts.forEach((ghost, at) => {
        if (ghost) passed++
        if (ghost && at + 1 < ghosts.length) expect(ghosts[at + 1], `beat ${i}`).toBe(true)
      })
    })
    expect(passed).toBeGreaterThan(0)
  })

  it('frames the route with everything told so far in the picture', () => {
    for (const [, lens] of LENSES) {
      const told = beats.filter((b) => b.scope === '')
      const route = routeShot(doc, beats, beats.length - 1, '', ANGLE, lens)
      const box = boxOf(doc, told, lens)
      expect(route?.scope).toBe('')
      expect(route?.held).toBe(false)
      expect(box && route && takesIn(route.pose, lens, box, 0)).toBe(true)
      // Up to the first beat it is that beat's box alone.
      const first = boxOf(doc, [beats[0]], lens)
      const start = routeShot(doc, beats, 0, beats[0].scope, ANGLE, lens)
      expect(first && start && takesIn(start.pose, lens, first, SHOT.stillSpare)).toBe(true)
    }
    expect(routeShot(doc, beats, beats.length - 1, 'nowhere', ANGLE, LENS)).toBeNull()
    expect(routeShot(doc, [], 3, '', ANGLE, LENS)).toBeNull()
  })
})

/* ---------------------------------------------------------------- the example, by name */

describe('the camera on the example', () => {
  const { doc, beats } = example()
  const shots = planShots(doc, beats, ANGLE, LENS, { through: true })
  const flat = planShots(doc, beats, ANGLE, LENS, { through: false })
  const at = (title: string, scope = '') => beats.findIndex((b) => b.title === title && b.scope === scope)

  it('has every layer above every step of the main diagram as a ghost', () => {
    const main = diagramOf(doc, '') as ArchDocument
    beats.forEach((b, i) => {
      if (b.scope !== '') return
      for (const layer of layersOf(main, b).above) {
        const { distance, band } = fadeOf(main, shots[i].pose, LENS, layer.id)
        expect(band, `beat ${i}`).toBeDefined()
        expect(distance, `beat ${i}: ${layer.name}`).toBeLessThanOrEqual(band?.end ?? 0)
      }
    })
  })

  it('does not ask that of a story that does not go through the layers', () => {
    const main = diagramOf(doc, '') as ArchDocument
    const solid = beats.filter((b, i) => {
      if (b.scope !== '') return false
      return layersOf(main, b).above.some((layer) => {
        const { distance, band } = fadeOf(main, flat[i].pose, LENS, layer.id)
        return !!band && distance > band.end
      })
    })
    expect(solid.length).toBeGreaterThan(0)
    expect(flat).not.toEqual(shots)
  })

  it('starts on the top layer with every layer whole, and holds for the hand-off down to the agents', () => {
    const main = diagramOf(doc, '') as ArchDocument
    expect(shots[0].held).toBe(false)
    for (const layer of main.layers) {
      const { distance, band } = fadeOf(main, shots[0].pose, LENS, layer.id)
      if (band) expect(distance).toBeGreaterThanOrEqual(band.start)
    }
    expect(shots[1].held).toBe(true)
  })

  it('follows the work down a layer: the layer above is a ghost and the camera is closer', () => {
    const main = diagramOf(doc, '') as ArchDocument
    const down = at('To Orchestrator')
    expect(shots[down].held).toBe(false)
    const people = main.layers[main.layers.length - 1]
    const { distance, band } = fadeOf(main, shots[down].pose, LENS, people.id)
    expect(distance).toBeLessThanOrEqual(band?.end ?? 0)
    expect(shots[down].pose.position[1]).toBeLessThan(shots[0].pose.position[1])
  })

  it('frames a step inside a shape in the diagram inside that shape, and comes out to the pose it left', () => {
    const into = at('To Guardrail', 'n_chief_of_staff')
    const inner = diagramOf(doc, 'n_chief_of_staff') as ArchDocument
    expect(inner.nodes.n_inside_agent_guardrail).toBeDefined()
    expect(shots[into].scope).toBe('n_chief_of_staff')
    expect(shots[into].held).toBe(false)
    const box = boxOf(doc, [beats[into]], LENS) as Box3
    expect(takesIn(shots[into].pose, LENS, box, SHOT.throughSpare)).toBe(true)
    // The same shapes of the same inner diagram, reached through another agent, are framed alike.
    const other = at('To Guardrail', 'n_orchestrator')
    expect(shots[other].scope).toBe('n_orchestrator')
    expect(shots[other].pose).toEqual(shots[into].pose)
    // Out again: a pose of the main diagram.
    const out = at('To Orchestrator')
    expect(shots[out].scope).toBe('')
    expect(takesIn(shots[out].pose, LENS, boxOf(doc, [beats[out]], LENS) as Box3, 0)).toBe(true)
  })
})

/* ---------------------------------------------------------------- the small factory, by name */

describe('the camera on a small factory', () => {
  const doc = smallFactory()
  const main = diagramOf(doc, '') as ArchDocument
  const shots = planShots(doc, SMALL_BEATS, ANGLE, LENS, { through: true })

  /** One step planned by itself, so that the pose is its own and not one that was kept. */
  const alone = (of: ArchDocument, nodes: ID[], edges: ID[], through: boolean) => planShots(of, [beat(0, '', nodes, edges)], ANGLE, LENS, { through })[0].pose

  it('goes closer than the roomy frame to pass a layer, as far as the box keeps its 12%', () => {
    // The long hop east on the middle layer: with 45% to spare the top layer is whole, and in the way.
    const [top, middle] = [main.layers[2], main.layers[1]]
    const roomy = alone(doc, ['m2', 'm9'], ['e8'], false)
    const close = alone(doc, ['m2', 'm9'], ['e8'], true)
    const far = fadeOf(main, roomy, LENS, top.id)
    const near = fadeOf(main, close, LENS, top.id)
    expect(far.distance).toBeGreaterThan(far.band?.start ?? Infinity)
    expect(near.distance).toBeLessThanOrEqual(near.band?.end ?? 0)
    // No closer than the layer asks for: just inside the distance at which it is a ghost.
    expect(near.distance).toBeGreaterThan((near.band?.end ?? 0) * 0.98)
    const box = boxOf(doc, [beat(0, '', ['m2', 'm9'], ['e8'])], LENS) as Box3
    expect(takesIn(roomy, LENS, box, SHOT.spare - 1e-6)).toBe(true)
    expect(takesIn(close, LENS, box, SHOT.throughSpare)).toBe(true)
    expect(takesIn(close, LENS, box, SHOT.spare)).toBe(false)
    expect(scaleOf(close, LENS)).toBeGreaterThan(scaleOf(roomy, LENS))
    // The layer of the step is whole all the same.
    const own = fadeOf(main, close, LENS, middle.id)
    expect(own.distance).toBeGreaterThanOrEqual(own.band?.start ?? Infinity)
  })

  it('passes two layers for a step on the ground', () => {
    const [top, middle] = [main.layers[2], main.layers[1]]
    const roomy = alone(doc, ['g3', 'g9'], ['e7'], false)
    const close = alone(doc, ['g3', 'g9'], ['e7'], true)
    const before = fadeOf(main, roomy, LENS, middle.id)
    expect(before.distance).toBeGreaterThan(before.band?.start ?? Infinity)
    for (const layer of [top, middle]) {
      const { distance, band } = fadeOf(main, close, LENS, layer.id)
      expect(distance, layer.name).toBeLessThanOrEqual(band?.end ?? 0)
    }
    expect(takesIn(close, LENS, boxOf(doc, [beat(0, '', ['g3', 'g9'], ['e7'])], LENS) as Box3, SHOT.throughSpare)).toBe(true)
  })

  it('stays back where the box will not let it pass a layer: the box wins', () => {
    // Layers close together and a hop the whole width of the diagram: with 12% to spare the layers above still fit the stage.
    const tight = smallFactory(40)
    const stack = diagramOf(tight, '') as ArchDocument
    const roomy = alone(tight, ['g0', 'g9'], ['e9'], false)
    const close = alone(tight, ['g0', 'g9'], ['e9'], true)
    for (const layer of [stack.layers[2], stack.layers[1]]) {
      const { distance, band } = fadeOf(stack, close, LENS, layer.id)
      expect(band).toBeDefined()
      expect(distance, layer.name).toBeGreaterThan(band?.end ?? Infinity)
    }
    expect(close).toEqual(roomy)
  })

  it('keeps the pose for a caption with nothing moving and for a step whose shapes are gone', () => {
    expect(shots[7].held).toBe(false)
    expect(shots[8]).toEqual({ pose: shots[7].pose, scope: '', held: true })
    expect(shots[9]).toEqual({ pose: shots[7].pose, scope: '', held: true })
  })

  it('shows the whole diagram for a first beat with nothing to frame', () => {
    const [only] = planShots(doc, [beat(0, '', ['gone'])], ANGLE, LENS, { through: true })
    expect(only).toEqual(wholeShot(doc, '', ANGLE, LENS))
    const [nowhere] = planShots(doc, [beat(0, 'nowhere', ['i1'])], ANGLE, LENS, { through: true })
    expect(nowhere).toEqual({ ...wholeShot(doc, '', ANGLE, LENS), scope: 'nowhere' })
    expect(planShots(doc, [], ANGLE, LENS, { through: true })).toEqual([])
  })

  it('frames the beat inside the shape where the inner shapes are, far from the outer ones', () => {
    expect(shots[3].scope).toBe('m2')
    expect(shots[3].pose.target[0]).toBeGreaterThan(3900)
    expect(shots[3].pose.target[2]).toBeGreaterThan(3900)
    expect(shots[4].scope).toBe('')
    expect(shots[4].pose.target[0]).toBeLessThan(1000)
    expect(wholeShot(doc, 'm2', ANGLE, LENS)?.pose.target[0]).toBeGreaterThan(3900)
    expect(wholeShot(doc, 'nowhere', ANGLE, LENS)).toBeNull()
  })

  it('does not count a hidden layer: its shapes are not there to frame, and it is not in the way', () => {
    const hidden: ArchDocument = { ...doc, layers: doc.layers.map((l) => (l.id === 'l_top' ? { ...l, visible: false } : l)) }
    const plan = planShots(hidden, SMALL_BEATS, ANGLE, LENS, { through: true })
    // The first step is on the hidden layer: nothing to frame, so everything is shown.
    expect(plan[0]).toEqual(wholeShot(hidden, '', ANGLE, LENS))
    // The step from the hidden layer down to the middle one frames the shape that is drawn.
    const drawn = boxOf(hidden, [beat(1, '', ['m1'])], LENS) as Box3
    expect(takesIn(plan[1].pose, LENS, drawn, 0)).toBe(true)
  })

  it('plans the same with and without going through where there is one layer', () => {
    const one = createDocument('One layer')
    for (const [id, x] of [['a', 0], ['b', 300], ['c', 2000]] as const) one.nodes[id] = createNode({ kind: 'roundedBox', layerId: one.layers[0].id, id, label: id, x, z: 0 })
    const steps = [beat(0, '', ['a', 'b']), beat(1, '', ['b', 'c']), beat(2, '', ['c'])]
    const plan = planShots(one, steps, ANGLE, LENS, { through: true })
    expect(plan).toEqual(planShots(one, steps, ANGLE, LENS, { through: false }))
    steps.forEach((b, i) => expect(takesIn(plan[i].pose, LENS, boxOf(one, [b], LENS) as Box3, 0)).toBe(true))
    // A close frame on two shapes: the 160% limit is what stops it.
    expect(scaleOf(plan[0].pose, LENS)).toBeCloseTo(SHOT.closest, 9)
  })

  it.each([
    ['a stage of 400 × 300', { width: 400, height: 300 }],
    ['a stage of 3840 × 2160', { width: 3840, height: 2160 }],
  ])('keeps its rules on %s', (_name, viewport) => {
    for (const [, base] of LENSES) {
      const lens = { ...base, viewport }
      const plan = planShots(doc, SMALL_BEATS, ANGLE, lens, { through: true })
      SMALL_BEATS.forEach((b, i) => {
        const box = boxOf(doc, [b], lens)
        if (box) expect(takesIn(plan[i].pose, lens, box, 0), `beat ${i}`).toBe(true)
        const whole = wholeShot(doc, b.scope, ANGLE, lens) as Shot
        expect(scaleOf(plan[i].pose, lens)).toBeLessThanOrEqual(SHOT.closest + 1e-9)
        expect(scaleOf(plan[i].pose, lens)).toBeGreaterThanOrEqual(scaleOf(whole.pose, lens) * (1 - 1e-9))
      })
    }
  })

  it('stays out of the fade where the fade follows the camera, and ignores it where it is said not to', () => {
    // Two shapes on the top layer, which has layers under it: framed as close as 160%, the layer itself would be a ghost.
    const careful = planShots(doc, SMALL_BEATS.slice(0, 1), ANGLE, LENS, { through: false })
    const careless = planShots(doc, SMALL_BEATS.slice(0, 1), ANGLE, LENS, { through: false, fades: false })
    const top = main.layers[2]
    const kept = fadeOf(main, careful[0].pose, LENS, top.id)
    const lost = fadeOf(main, careless[0].pose, LENS, top.id)
    expect(kept.distance).toBeGreaterThanOrEqual(kept.band?.start ?? Infinity)
    expect(lost.distance).toBeLessThan(lost.band?.end ?? 0)
    expect(scaleOf(careless[0].pose, LENS)).toBeCloseTo(SHOT.closest, 9)
  })
})

/* ---------------------------------------------------------------- the fade as the stage reckons it */

/** How whole each layer is at a pose (1 whole, 0 a ghost) by the fade's own rule: what the stage shows when the fade follows the camera. */
function presenceAt(diagram: ArchDocument, pose: CameraPose, lens: Lens): Map<ID, number> {
  const [x, y, z] = pose.position
  const [tx, ty, tz] = pose.target
  const forwardY = (ty - y) / Math.hypot(tx - x, ty - y, tz - z)
  return presenceTargets(diagram, { y, forwardY, tanHalfFov: FULL_TAN, aspect: lens.viewport.width / lens.viewport.height })
}

const DEG = Math.PI / 180
/** Degrees from straight above. Between 72 and 81 (18 to 9 above level) a layer fades in part and cannot turn to a ghost. */
const TILTS = [40, 55, 65, 70, 71.5, 72, 73, 74, 76, 78, 80, 81, 82, 85]
const WHOLE = 0.999
const GHOST = GHOST_THRESHOLD - GHOST_SLACK

describe.each(CASES)('a pose never stops inside a fade, on %s', (_name, make) => {
  const { doc, beats } = make()

  const WAYS: Array<[string, ShotOptions]> = [
    ['going through the layers', { through: true }],
    ['not going through them', { through: false }],
    ['with the layers of a step held whole by the stage', { through: true, fades: 'above' }],
  ]

  it.each(WAYS)('%s: at every tilt each layer above a step is a ghost or whole, and its own layer is whole', (_how, opts) => {
    let ghosts = 0
    for (const tilt of TILTS) {
      const shots = planShots(doc, beats, { azimuth: ISO_AZIMUTH, polar: tilt * DEG }, LENS, opts)
      beats.forEach((b, i) => {
        const diagram = diagramOf(doc, b.scope)
        if (!diagram || !boxOf(doc, [b], LENS)) return
        const { top, above } = layersOf(diagram, b)
        const presence = presenceAt(diagram, shots[i].pose, LENS)
        // Held whole by the stage, the step's own layer is not the director's to keep.
        if (opts.fades !== 'above') expect(presence.get(top.id), `tilt ${tilt}, beat ${i}: its own layer`).toBeGreaterThan(WHOLE)
        for (const layer of above) {
          const there = presence.get(layer.id) ?? 1
          if (there < GHOST) ghosts++
          expect(there > WHOLE || there < GHOST, `tilt ${tilt}, beat ${i}: ${layer.name} is at ${there}`).toBe(true)
        }
      })
    }
    if (opts.through) expect(ghosts).toBeGreaterThan(0)
  })
})

describe('a step on an upper layer, when the stage holds the layers of a step whole', () => {
  const doc = smallFactory()
  const top = SMALL_BEATS.slice(0, 1)

  it('is framed as close as point 3 says: the box with 45% to spare, no closer than 160%', () => {
    const held = planShots(doc, top, ANGLE, LENS, { through: true, fades: 'above' })
    // Nothing lies above the top layer: the pose is the one of a stage where nothing fades.
    expect(held).toEqual(planShots(doc, top, ANGLE, LENS, { through: false, fades: false }))
    expect(scaleOf(held[0].pose, LENS)).toBeCloseTo(SHOT.closest, 9)
    // By the plain rule the camera has to stay back for the same step.
    const plain = planShots(doc, top, ANGLE, LENS, { through: true })
    expect(scaleOf(plain[0].pose, LENS)).toBeLessThan(SHOT.closest / 2)
  })

  it('still goes through the layers above a step lower down, and is never further than by the plain rule', () => {
    const held = planShots(doc, SMALL_BEATS, ANGLE, LENS, { through: true, fades: 'above' })
    const plain = planShots(doc, SMALL_BEATS, ANGLE, LENS, { through: true })
    const main = diagramOf(doc, '') as ArchDocument
    const ground = SMALL_BEATS.findIndex((b) => b.nodes.includes('g1') && b.nodes.includes('g2'))
    for (const layer of layersOf(main, SMALL_BEATS[ground]).above) {
      const { distance, band } = fadeOf(main, held[ground].pose, LENS, layer.id)
      expect(distance, layer.name).toBeLessThanOrEqual(band?.end ?? 0)
    }
    SMALL_BEATS.forEach((b, i) => {
      if (!held[i].held && !plain[i].held && boxOf(doc, [b], LENS)) expect(scaleOf(held[i].pose, LENS), `beat ${i}`).toBeGreaterThanOrEqual(scaleOf(plain[i].pose, LENS) * (1 - 1e-9))
    })
  })

  it('frames the whole diagram and the route as a stage where nothing fades does', () => {
    expect(wholeShot(doc, '', ANGLE, LENS, { fades: 'above' })).toEqual(wholeShot(doc, '', ANGLE, LENS, { fades: false }))
    expect(routeShot(doc, SMALL_BEATS, 2, '', ANGLE, LENS, { fades: 'above' })).toEqual(routeShot(doc, SMALL_BEATS, 2, '', ANGLE, LENS, { fades: false }))
  })
})

/* ---------------------------------------------------------------- the caption's room */

describe.each(LENSES)("the caption's room in %s", (_name, base) => {
  const STAGES = [
    { width: 1252, height: 894 },
    { width: 1280, height: 720 },
  ]

  it.each(CASES)('keeps the room it is given free under every step, the route and the whole diagram, on %s', (_case, make) => {
    const { doc, beats } = make()
    for (const viewport of STAGES) {
      for (const room of [150, 200, 240]) {
        const lens = { ...base, viewport }
        const shots = planShots(doc, beats, ANGLE, lens, { through: true, captionRoom: room })
        beats.forEach((b, i) => {
          const box = boxOf(doc, [b], lens)
          if (box) expect(takesIn(shots[i].pose, lens, box, 0, room), `${viewport.height} high, ${room} px, beat ${i}`).toBe(true)
        })
        const told = beats.filter((b) => b.scope === '')
        const route = routeShot(doc, beats, beats.length - 1, '', ANGLE, lens, { captionRoom: room }) as Shot
        expect(takesIn(route.pose, lens, boxOf(doc, told, lens) as Box3, 0, room), `${viewport.height} high, ${room} px, the route`).toBe(true)
      }
    }
  })

  it('is kept at the bottom alone: a step stands in the middle of the part of the stage above it, or as high as its spare allows', () => {
    const one = createDocument('One layer')
    for (const [id, x] of [['a', 0], ['b', 300]] as const) one.nodes[id] = createNode({ kind: 'roundedBox', layerId: one.layers[0].id, id, label: id, x, z: 0 })
    const step = [beat(0, '', ['a', 'b'])]
    const box = boxOf(one, step, base) as Box3
    for (const viewport of STAGES) {
      for (const room of [0, 150, 240]) {
        const lens = { ...base, viewport }
        const [shot] = planShots(one, step, ANGLE, lens, { through: false, captionRoom: room })
        // Where the stage draws the box: its outline from the top of the stage.
        const project = viewProjector(poseToView(shot.pose, viewport.height), viewport, shot.pose.projection === 'perspective' ? FULL_TAN : null)
        const rows = boxCorners(box).map((corner) => project(corner)?.y ?? NaN)
        const top = Math.min(...rows)
        const bottom = Math.max(...rows)
        const tall = bottom - top
        // As much of the stage free above the box as between it and the caption's room, and its spare at the least.
        const above = Math.max((viewport.height - room - tall) / 2, SHOT.spare * tall)
        expect(Math.abs(top - above), `${viewport.height} high, ${room} px`).toBeLessThan(1)
        expect(bottom, `${viewport.height} high, ${room} px`).toBeLessThanOrEqual(viewport.height - room + 0.5)
      }
    }
  })

  it('counts the spare round a step toward the room, as the fit of the stage does: a tall step is no smaller for the room its spare already leaves', () => {
    const tall = createDocument('One layer')
    // Two shapes one above the other, in a diagram much larger than the two.
    for (const [id, x, z] of [['a', 0, 0], ['b', 0, 900], ['far', 9000, 6000]] as const) tall.nodes[id] = createNode({ kind: 'roundedBox', layerId: tall.layers[0].id, id, label: id, x, z })
    const step = [beat(0, '', ['a', 'b'])]
    const lens = { ...base, viewport: STAGES[0] }
    const scale = (room: number) => scaleOf(planShots(tall, step, ANGLE, lens, { through: false, captionRoom: room })[0].pose, lens)
    // 45% of a step that fills the height is more than 150 px: the room costs nothing. 240 px cost a little.
    expect(scale(150)).toBeCloseTo(scale(0), 9)
    expect(scale(240)).toBeLessThan(scale(150))
    expect(scale(240)).toBeGreaterThan(scale(150) * 0.9)
  })
})

/* ---------------------------------------------------------------- between two steps */

describe('poseAt', () => {
  const doc = smallFactory()

  it.each(LENSES)('eases from the pose before to the step and has arrived by six tenths, in %s', (_name, lens) => {
    const shots = planShots(doc, SMALL_BEATS, ANGLE, lens, { through: true })
    const index = 7
    const from = shots[index - 1].pose
    const to = shots[index].pose
    expect(shots[index].held).toBe(false)
    expect(to).not.toEqual(from)
    const at = (progress: number) => poseAt(shots, { at: 'beat', beat: SMALL_BEATS[index], progress }) as CameraPose
    expect(at(0)).toEqual(from)
    expect(at(SHOT.arrive)).toEqual(to)
    expect(at(1)).toEqual(to)
    // Half way through the camera's share of the glide, the ease is at its middle: half way there, the zoom geometrically.
    expect(easeInOut(0.5)).toBe(0.5)
    const mid = at(SHOT.arrive / 2)
    for (const axis of [0, 1, 2]) expect(mid.target[axis]).toBeCloseTo((from.target[axis] + to.target[axis]) / 2, 6)
    const scales = [from, mid, to].map((pose) => scaleOf(pose, lens))
    expect(scales[1]).toBeCloseTo(Math.sqrt(scales[0] * scales[2]), 6)
    expect(mid.projection).toBe(to.projection)
    const view = poseToView(mid, lens.viewport.height)
    expect(view.azimuth).toBeCloseTo(lens.spatial ? ANGLE.azimuth : 0, 6)
    expect(view.polar).toBeCloseTo(lens.spatial ? ANGLE.polar : 0, 6)
    // Early in the glide it has left; the same playhead gives the same pose.
    const early = at(0.3)
    expect(early).toEqual(at(0.3))
    expect(early).not.toEqual(from)
    expect(early).not.toEqual(to)
    expect(scaleOf(early, lens)).toBeCloseTo(Math.exp(Math.log(scales[0]) + (Math.log(scales[2]) - Math.log(scales[0])) * easeInOut(0.3 / SHOT.arrive)), 6)
  })

  it('cuts at a change of diagram, stays for a held step, and has nothing to say about a moment', () => {
    const shots = planShots(doc, SMALL_BEATS, ANGLE, LENS, { through: true })
    for (const progress of [0, 0.3, 0.6, 1]) {
      // Into the diagram inside the shape, and out again.
      expect(poseAt(shots, { at: 'beat', beat: SMALL_BEATS[3], progress })).toEqual(shots[3].pose)
      expect(poseAt(shots, { at: 'beat', beat: SMALL_BEATS[4], progress })).toEqual(shots[4].pose)
      // The first beat has no pose before it; a held one keeps the one it has.
      expect(poseAt(shots, { at: 'beat', beat: SMALL_BEATS[0], progress })).toEqual(shots[0].pose)
      expect(poseAt(shots, { at: 'beat', beat: SMALL_BEATS[8], progress })).toEqual(shots[7].pose)
    }
    expect(poseAt(shots, { at: 'time', time: 3, glide: 0 })).toBeNull()
    expect(poseAt(shots, { at: 'beat', beat: beat(99, '', []), progress: 0.5 })).toBeNull()
    expect(poseAt(shots, { at: 'beat', beat: SMALL_BEATS[7], progress: Number.NaN })).toEqual(shots[7].pose)
  })
})

/* ---------------------------------------------------------------- the picture of a pose */

describe('takesIn', () => {
  // The flat view at 100%: a unit is a pixel, north is up, the middle of the stage looks at the origin.
  const lens: Lens = { spatial: false, projection: 'orthographic', viewport: { width: 1000, height: 800 } }
  const pose: CameraPose = { position: [0, 1000, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }
  const box = (x0: number, z0: number, x1: number, z1: number): Box3 => ({ min: { x: x0, y: 0, z: z0 }, max: { x: x1, y: 40, z: z1 } })

  it('takes in a box that lies inside the picture', () => {
    expect(takesIn(pose, lens, box(-100, -100, 100, 100), 0)).toBe(true)
    expect(takesIn(pose, lens, box(-500, -400, 500, 200), 0)).toBe(true)
  })

  it('does not take in a box that crosses an edge', () => {
    expect(takesIn(pose, lens, box(-600, -100, 100, 100), 0)).toBe(false)
    expect(takesIn(pose, lens, box(-100, -500, 100, 100), 0)).toBe(false)
    expect(takesIn(pose, lens, box(400, -100, 600, 100), 0)).toBe(false)
  })

  it('wants the spare on every side, as a share of the size of the box as drawn', () => {
    // 400 wide, 200 from the left edge: half its width is to spare there, no more.
    expect(takesIn(pose, lens, box(-300, -100, 100, 100), 0.5)).toBe(true)
    expect(takesIn(pose, lens, box(-300, -100, 100, 100), 0.51)).toBe(false)
  })

  it('keeps the room for the caption free along the bottom', () => {
    // The bottom 150 px of 800: z from 250 to 400.
    expect(takesIn(pose, lens, box(-100, 100, 100, 250), 0)).toBe(true)
    expect(takesIn(pose, lens, box(-100, 100, 100, 260), 0)).toBe(false)
    // The room is kept whole on a stage that has it to give: the bottom 150 px of 400, z from 50 to 200.
    const short: Lens = { ...lens, viewport: { width: 1000, height: 400 } }
    expect(takesIn(pose, short, box(-100, -50, 100, 50), 0)).toBe(true)
    expect(takesIn(pose, short, box(-100, -50, 100, 60), 0)).toBe(false)
    // A very short stage gives up half of its height at the most: the bottom 100 px of 200, z from 0 to 100.
    const low: Lens = { ...lens, viewport: { width: 1000, height: 200 } }
    expect(takesIn(pose, low, box(-100, -50, 100, 0), 0)).toBe(true)
    expect(takesIn(pose, low, box(-100, -50, 100, 10), 0)).toBe(false)
  })

  it('keeps the room it is told the caption takes', () => {
    // The bottom 240 px of 800: z from 160 to 400.
    expect(takesIn(pose, lens, box(-100, 100, 100, 160), 0, 240)).toBe(true)
    expect(takesIn(pose, lens, box(-100, 100, 100, 170), 0, 240)).toBe(false)
    expect(takesIn(pose, lens, box(-100, 100, 100, 390), 0, 0)).toBe(true)
  })

  it('does not take in what is behind a lens', () => {
    const through: Lens = { spatial: true, projection: 'perspective', viewport: { width: 1000, height: 800 } }
    const down: CameraPose = { position: [0, 500, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
    expect(takesIn(down, through, box(-50, -50, 50, 50), 0)).toBe(true)
    expect(takesIn(down, through, { min: { x: -50, y: 600, z: -50 }, max: { x: 50, y: 700, z: 50 } }, 0)).toBe(false)
  })
})

describe('the camera holds what a step lights beside the work', () => {
  const doc = smallFactory()
  /** A caption that points at a shape. */
  const work = beat(0, '', ['g0'])
  /** The same step with a lit shape and a lit connector away from it: the connector's two ends are not lit. */
  const lit: Beat = { ...beat(0, '', ['g0', 'g1'], ['e6']), lights: { nodes: ['g1'], edges: ['e6'], ends: [['g2', 'g3']] } }
  const withEnds = beat(0, '', ['g0', 'g1', 'g2', 'g3'], ['e6'])
  const withoutEnds = beat(0, '', ['g0', 'g1'], ['e6'])
  const next = beat(1, '', ['g0', 'g1'])

  it('planShots: the shot of a step holds its lit shapes and both ends of a lit connector whole, and stands farther back than the shot of the work alone', () => {
    const shot = (of: Beat): CameraPose => planShots(doc, [of], ANGLE, LENS, { through: false })[0].pose
    expect(shot(lit)).toEqual(shot(withEnds))
    expect(shot(lit)).not.toEqual(shot(withoutEnds))
    expect(scaleOf(shot(lit), LENS)).toBeLessThan(scaleOf(shot(work), LENS))
  })

  it('routeShot: the route so far holds the lights of the steps so far, with the ends of their lit connectors', () => {
    const route = (first: Beat): CameraPose | undefined => routeShot(doc, [first, next], 1, '', ANGLE, LENS)?.pose
    expect(route(lit)).toBeDefined()
    expect(route(lit)).toEqual(route(withEnds))
    expect(route(lit)).not.toEqual(route(withoutEnds))
  })

  it('a shape on a hidden layer is not held for a light, and neither is a connector with an end on one', () => {
    const hidden = smallFactory()
    hidden.layers[1].visible = false
    const shot = (of: Beat): CameraPose => planShots(hidden, [of], ANGLE, LENS, { through: false })[0].pose
    const far: Beat = { ...beat(0, '', ['g1', 'g2', 'm9'], ['e5', 'e8']), lights: { nodes: ['m9'], edges: ['e8'], ends: [['m2', 'm9']] } }
    expect(shot(far)).toEqual(shot(beat(0, '', ['g1', 'g2'], ['e5'])))
    // The lit connector from the hidden layer down to the ground is not drawn: its end on the ground is not held for it.
    const down: Beat = { ...beat(0, '', ['g2', 'g3'], ['e6', 'e4']), lights: { nodes: [], edges: ['e4'], ends: [['m2', 'g1']] } }
    expect(shot(down)).toEqual(shot(beat(0, '', ['g2', 'g3'], ['e6'])))
    expect(shot(down)).not.toEqual(shot(beat(0, '', ['g2', 'g3', 'g1'], ['e6'])))
    const route = (first: Beat): CameraPose | undefined => routeShot(hidden, [first], 0, '', ANGLE, LENS)?.pose
    expect(route(down)).toEqual(route(beat(0, '', ['g2', 'g3'], ['e6'])))
  })
})

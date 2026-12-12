import { OrthographicCamera } from 'three'
import { describe, expect, it } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import type { Flowing } from '../../hoverFlow/flowing'
import { BEAT_MS } from '../../hoverFlow/pace'
import { drawing, wire } from '../../model/testing/drawing'
import { noRaycast } from '../nodes/constants'
import { createFlowMesh, FLOW_NAME } from './dotMesh'
import type { FlowFigures } from './dotMesh'

/*
 * What the dots of the drawing cost, and when their list is made: the mesh with everything handed in and every
 * read counted, under a camera that looks straight down. No WebGL: nothing is drawn, and the time is handed in.
 */

const HEIGHT = 800

/** A camera that looks straight down; a pixel of the stage covers `1 / zoom` units of the drawing. */
function cameraAbove(zoom: number): OrthographicCamera {
  const camera = new OrthographicCamera(-640, 640, HEIGHT / 2, -HEIGHT / 2, 1, 5000)
  camera.position.set(200, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(200, 0, 0)
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return camera
}

/** "hub" between "feeds", which hands off to it, and "takes", which it hands off to; the mesh of its dots, and what the mesh read. */
function stage() {
  const doc = drawing(['feeds', 'hub', 'takes'], [wire('in', 'feeds', 'hub'), wire('out', 'hub', 'takes')])
  const seen = { now: 1000, drawn: true, routes: getRoutes(doc), picture: 1, waits: '' }
  const read = { doc: 0, routes: 0, onStage: 0, picture: 0, clock: 0 }
  const dots = createFlowMesh({
    clock: () => (read.clock++, seen.now),
    drawn: () => seen.drawn,
    doc: () => (read.doc++, doc),
    routes: () => (read.routes++, seen.routes),
    onStage: () => (read.onStage++, () => true),
    wearsWait: (connector) => connector === seen.waits,
    picture: () => (read.picture++, seen.picture),
  })
  const flow = dots.mesh.userData.flow as FlowFigures
  return { doc, seen, read, dots, flow }
}

const hub = (travel = true): Flowing => ({ of: { shape: 'hub' }, since: 1000, travel })

describe('the mesh of the dots', () => {
  it('is one instanced mesh named for the dots that takes no pointer, is never culled and is not visible until a dot is alive', () => {
    const { dots, flow } = stage()

    expect(dots.mesh.isInstancedMesh).toBe(true)
    expect(dots.mesh.name).toBe(FLOW_NAME)
    expect(FLOW_NAME).toBe('hover-flow')
    expect(dots.mesh.raycast).toBe(noRaycast)
    expect(dots.mesh.frustumCulled).toBe(false)
    expect(dots.mesh.visible).toBe(false)
    expect(flow).toEqual({ connectors: 0, dots: 0, phase: 0, asked: 0, lists: 0, ms: 0 })
  })

  it('wears the same object of figures for as long as it lives, written into at every frame', () => {
    const { dots, flow, seen } = stage()
    seen.now = 1000 + BEAT_MS / 2

    dots.frame(hub(), cameraAbove(4), HEIGHT)

    expect(dots.mesh.userData.flow).toBe(flow)
    expect(flow).toMatchObject({ connectors: 2, phase: 0.5, asked: 1, lists: 1 })
    expect(flow.dots).toBeGreaterThan(2)
    expect(dots.mesh.count).toBeGreaterThanOrEqual(flow.dots)
  })
})

describe('what the dots cost', () => {
  it('the place answers nothing through 120 frames: nothing is read, nothing is asked and the mesh is not visible', () => {
    const { dots, flow, read } = stage()
    const camera = cameraAbove(4)

    const asked = Array.from({ length: 120 }, () => dots.frame(null, camera, HEIGHT))

    expect(asked).not.toContain(true)
    expect(read).toEqual({ doc: 0, routes: 0, onStage: 0, picture: 0, clock: 0 })
    expect(flow).toEqual({ connectors: 0, dots: 0, phase: 0, asked: 0, lists: 0, ms: 0 })
    expect(dots.mesh.visible).toBe(false)
  })

  it('one answer through 120 frames: the list is made once, and every frame asks for the next', () => {
    const { dots, flow, read, seen } = stage()
    const camera = cameraAbove(4)
    const flowing = hub()

    const asked = Array.from({ length: 120 }, () => ((seen.now += 16), dots.frame(flowing, camera, HEIGHT)))

    expect(asked).not.toContain(false)
    expect(flow.lists).toBe(1)
    expect(read.onStage).toBe(1)
    expect(flow.asked).toBe(120)
    expect(dots.mesh.visible).toBe(true)
  })

  it('the camera moved: the dots are spaced anew and no list is made', () => {
    const { dots, flow } = stage()
    const flowing = hub()
    dots.frame(flowing, cameraAbove(4), HEIGHT)
    const near = flow.dots

    dots.frame(flowing, cameraAbove(8), HEIGHT)

    expect(flow.dots).toBeGreaterThan(near)
    expect(flow.lists).toBe(1)
  })

  it('another answer of the routes as they are drawn: the list is made anew, once', () => {
    const { dots, flow, seen } = stage()
    const camera = cameraAbove(4)
    const flowing = hub()
    dots.frame(flowing, camera, HEIGHT)

    seen.routes = new Map(seen.routes)
    for (let frame = 0; frame < 10; frame++) dots.frame(flowing, camera, HEIGHT)

    expect(flow.lists).toBe(2)
  })

  it('the picture of a run may have changed: the list is made anew, once, and a connector that now wears the sign of a wait has no dots', () => {
    const { dots, flow, seen } = stage()
    const camera = cameraAbove(4)
    const flowing = hub()
    dots.frame(flowing, camera, HEIGHT)

    seen.picture = 2
    seen.waits = 'out'
    for (let frame = 0; frame < 10; frame++) dots.frame(flowing, camera, HEIGHT)

    expect(flow.lists).toBe(2)
    expect(flow.connectors).toBe(1)
  })

  it('less motion is asked: no dot, no frame asked, nothing read', () => {
    const { dots, flow, read } = stage()

    expect(dots.frame(hub(false), cameraAbove(4), HEIGHT)).toBe(false)
    expect(dots.mesh.visible).toBe(false)
    expect(flow).toMatchObject({ dots: 0, asked: 0, lists: 0 })
    expect(read.doc).toBe(0)
  })

  it('a picture is being taken: nothing is drawn', () => {
    const { dots, flow, seen } = stage()
    const camera = cameraAbove(4)
    dots.frame(hub(), camera, HEIGHT)

    seen.drawn = false

    expect(dots.frame(hub(), camera, HEIGHT)).toBe(false)
    expect(dots.mesh.visible).toBe(false)
    expect(flow.dots).toBe(0)
  })

  it('the frame after the place stops answering hides the mesh and asks for none', () => {
    const { dots, flow } = stage()
    const camera = cameraAbove(4)
    dots.frame(hub(), camera, HEIGHT)
    expect(dots.mesh.visible).toBe(true)

    expect(dots.frame(null, camera, HEIGHT)).toBe(false)
    expect(dots.mesh.visible).toBe(false)
    expect(flow).toMatchObject({ connectors: 0, dots: 0, asked: 1 })
  })

  it('a line too short on the screen for a dot: the mesh is not visible and no frame is asked', () => {
    const { dots, flow } = stage()

    expect(dots.frame(hub(), cameraAbove(0.05), HEIGHT)).toBe(false)
    expect(dots.mesh.visible).toBe(false)
    expect(flow).toMatchObject({ connectors: 0, dots: 0, asked: 0, lists: 1 })
  })
})

describe('how a dot looks', () => {
  it('wears the colour its line is drawn in', () => {
    const { dots, doc } = stage()
    doc.edges.in.style.color = '#ff0000'
    doc.edges.out.style.color = '#0000ff'

    dots.frame(hub(), cameraAbove(4), HEIGHT)
    const colours = dots.mesh.instanceColor!.array
    const last = (dots.mesh.count - 1) * 3

    expect([colours[0], colours[1], colours[2]]).toEqual([1, 0, 0])
    expect([colours[last], colours[last + 1], colours[last + 2]]).toEqual([0, 0, 1])
  })
})

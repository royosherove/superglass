import { describe, expect, it } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import type { Flowing } from '../../hoverFlow/flowing'
import { BEAT_MS } from '../../hoverFlow/pace'
import { noRaycast } from '../nodes/constants'
import { FLOW_NAME } from './dotMesh'
import { HEAD_PER_DOT } from './figures'
import { cameraAbove, HEIGHT, kiln, stage, stageOf } from './testing'

/*
 * What the dots of the drawing cost, and when their list is made: the mesh with everything handed in and every
 * read counted, under a camera that looks straight down. No WebGL: nothing is drawn, and the time is handed in.
 */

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
    expect(flow).toEqual({ connectors: 0, dots: 0, still: false, phase: 0, asked: 0, lists: 0, ms: 0 })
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
    expect(flow).toEqual({ connectors: 0, dots: 0, still: false, phase: 0, asked: 0, lists: 0, ms: 0 })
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

  it('less motion is asked: one still arrowhead a connector, no dot, and no frame asked', () => {
    const { dots, flow } = stage()

    expect(dots.frame(hub(false), cameraAbove(4), HEIGHT)).toBe(false)
    expect(dots.mesh.visible).toBe(true)
    expect(flow).toMatchObject({ still: true, connectors: 2, dots: 2, phase: 0, asked: 0, lists: 1 })
    expect(dots.mesh.material.uniforms.still.value).toBe(1)
  })

  it('motion is allowed: the mesh says that what stands does not stand still', () => {
    const { dots, flow } = stage()

    dots.frame(hub(), cameraAbove(4), HEIGHT)

    expect(flow.still).toBe(false)
    expect(dots.mesh.material.uniforms.still.value).toBe(0)
  })

  it('still arrowheads through 120 frames: the list is made once, they are laid once and no frame is asked', () => {
    const { dots, flow, read } = stage()
    const camera = cameraAbove(4)
    const flowing = hub(false)
    dots.frame(flowing, camera, HEIGHT)
    const laid = dots.mesh.instanceMatrix.version

    const asked = Array.from({ length: 120 }, () => dots.frame(flowing, camera, HEIGHT))

    expect(asked).not.toContain(true)
    expect(dots.mesh.instanceMatrix.version).toBe(laid)
    expect(read.onStage).toBe(1)
    expect(flow).toMatchObject({ still: true, dots: 2, asked: 0, lists: 1 })
    expect(dots.mesh.visible).toBe(true)
  })

  it('the camera moved under still arrowheads: they are laid anew, once, and no list is made', () => {
    const { dots, flow } = stage()
    const flowing = hub(false)
    dots.frame(flowing, cameraAbove(4), HEIGHT)
    const laid = dots.mesh.instanceMatrix.version

    const near = cameraAbove(8)
    for (let frame = 0; frame < 10; frame++) dots.frame(flowing, near, HEIGHT)

    expect(dots.mesh.instanceMatrix.version).toBe(laid + 1)
    expect(flow).toMatchObject({ still: true, dots: 2, asked: 0, lists: 1 })
  })

  it('the place answers that less motion is asked no longer: the arrowheads give way to dots in that frame, and the other way round', () => {
    const { dots, flow } = stage()
    const camera = cameraAbove(4)
    dots.frame(hub(false), camera, HEIGHT)

    expect(dots.frame(hub(), camera, HEIGHT)).toBe(true)
    expect(flow.still).toBe(false)
    expect(flow.dots).toBeGreaterThan(2)

    expect(dots.frame(hub(false), camera, HEIGHT)).toBe(false)
    expect(flow).toMatchObject({ still: true, dots: 2, lists: 3 })
    expect(dots.mesh.visible).toBe(true)
  })

  it('a picture is being taken, or the place stops answering: no arrowhead is left', () => {
    const { dots, flow, seen } = stage()
    const camera = cameraAbove(4)
    dots.frame(hub(false), camera, HEIGHT)

    seen.drawn = false
    expect(dots.frame(hub(false), camera, HEIGHT)).toBe(false)
    expect(dots.mesh.visible).toBe(false)
    expect(flow).toMatchObject({ still: false, dots: 0 })

    seen.drawn = true
    dots.frame(hub(false), camera, HEIGHT)
    expect(dots.mesh.visible).toBe(true)
    expect(dots.frame(null, camera, HEIGHT)).toBe(false)
    expect(dots.mesh.visible).toBe(false)
    expect(flow).toMatchObject({ still: false, connectors: 0, dots: 0 })
  })

  it('a line too short on the screen for dots, where less motion is asked: no arrowhead, and the mesh is not visible', () => {
    const { dots, flow } = stage()

    expect(dots.frame(hub(false), cameraAbove(0.05), HEIGHT)).toBe(false)
    expect(dots.mesh.visible).toBe(false)
    expect(flow).toMatchObject({ still: false, connectors: 0, dots: 0, asked: 0 })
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

  it('the card of a bar of a Sankey whose connectors are all bands, through 120 frames: the mesh is not visible, holds no mark and asked for no frame', () => {
    const doc = kiln()
    const { dots, flow, seen } = stageOf(doc, getRoutes(doc))
    const camera = cameraAbove(4)
    const bar: Flowing = { of: { shape: 'Kiln' }, since: 1000, travel: true }

    const asked = Array.from({ length: 120 }, () => ((seen.now += 16), dots.frame(bar, camera, HEIGHT)))

    expect(asked).not.toContain(true)
    expect(dots.mesh.visible).toBe(false)
    expect(dots.mesh.count).toBe(0)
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

  it('an arrowhead wears the colour its line is drawn in, is as many times as long as a dot of its line is wide as its figure says, and is told what it points along', () => {
    const { dots, doc } = stage()
    doc.edges.in.style.color = '#ff0000'
    const dotted = stage().dots
    dotted.frame(hub(), cameraAbove(4), HEIGHT)

    dots.frame(hub(false), cameraAbove(4), HEIGHT)
    const colours = dots.mesh.instanceColor!.array
    const placed = dots.mesh.instanceMatrix.array

    expect([colours[0], colours[1], colours[2]]).toEqual([1, 0, 0])
    expect(placed[0]).toBe(HEAD_PER_DOT * dotted.mesh.instanceMatrix.array[0])
    expect(Math.hypot(placed[1], placed[2], placed[3])).toBeCloseTo(1, 5)
  })
})

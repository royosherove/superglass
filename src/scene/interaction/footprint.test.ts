import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { artFootprint, artworkFromText, buildRelief, registerShapeTheme } from '../../art'
import type { Artwork } from '../../art'
import { footprintOutline, pointInOutline } from '../../geometry/outline'
import { createNode } from '../../model/defaults'
import { outlineOf, outlineOnStage, standingHeight } from './footprint'

/** The example artwork: a body low in the picture with an antenna standing up from the middle of its top. */
const ROBOT = readFileSync(fileURLToPath(new URL('../../art/testing/robot.svg', import.meta.url)), 'utf8')
const robotArt = artworkFromText(ROBOT) as Artwork

describe('outlineOnStage', () => {
  const xs = (points: readonly number[]) => points.filter((_, at) => at % 3 === 0)

  it('is the outline of the shape where it stands: at its place, turned as the shape is turned, at the height asked', () => {
    const diamond = createNode({ layerId: 'l', kind: 'diamond', x: 300, z: -40, rotation: 90, size: { width: 150, depth: 110 } })
    const own = outlineOf(diamond)
    const onStage = outlineOnStage(diamond, 12)
    expect(onStage).toHaveLength(own.length * 3)
    own.forEach((point, at) => {
      // A quarter turn: what lay east of the middle lies south of it.
      expect(onStage[at * 3]).toBeCloseTo(300 - point.z)
      expect(onStage[at * 3 + 1]).toBe(12)
      expect(onStage[at * 3 + 2]).toBeCloseTo(-40 + point.x)
    })
  })

  it('grown, it lies that far outside the shape on every side', () => {
    const box = createNode({ layerId: 'l', x: 20, z: 0, size: { width: 160, depth: 80 } })
    const [own, grown] = [xs(outlineOnStage(box, 0)), xs(outlineOnStage(box, 0, 5))]
    expect([Math.min(...own), Math.max(...own)]).toEqual([-60, 100])
    expect([Math.min(...grown), Math.max(...grown)]).toEqual([-65, 105])
  })
})

describe('outlineOf', () => {
  it('is the outline of the kind for a basic shape', () => {
    const diamond = createNode({ layerId: 'l', kind: 'diamond', size: { width: 150, depth: 110 } })
    expect(outlineOf(diamond)).toEqual(footprintOutline('diamond', 150, 110))
  })

  it('is the outline around the picture for a shape made of its own artwork, at the shape\'s size', () => {
    const robot = createNode({ layerId: 'l', artSvg: ROBOT, size: { width: 192, depth: 144 } })
    const outline = outlineOf(robot)
    expect(outline).toEqual(artFootprint(robotArt, 192, 144))
    // Empty corners of the picture are outside the shape; the antenna and the body are inside.
    expect(pointInOutline(outline, { x: -80, z: -60 })).toBe(false)
    expect(pointInOutline(outline, { x: 0, z: -60 })).toBe(true)
    expect(pointInOutline(outline, { x: 0, z: 20 })).toBe(true)
  })

  it('is the outline of built-in artwork for a shape that names it', () => {
    registerShapeTheme({ id: 'outline-test', name: 'Outline test', description: '' }, { database: ROBOT })
    const themed = createNode({ layerId: 'l', concept: 'database', theme: 'outline-test' })
    expect(themed).toMatchObject({ kind: 'art', art: 'outline-test/database' })
    expect(outlineOf(themed)).toEqual(artFootprint(robotArt, themed.size.width, themed.size.depth))
  })

  it('falls back to a rectangle while the artwork of a shape cannot be found', () => {
    const lost = { ...createNode({ layerId: 'l', artSvg: ROBOT }), artSvg: undefined, art: 'no-such-theme/thing' }
    expect(outlineOf(lost)).toHaveLength(4)
  })

  it('remembers its answers, per kind, per size and per artwork', () => {
    const robot = createNode({ layerId: 'l', artSvg: ROBOT })
    expect(outlineOf(robot)).toBe(outlineOf({ ...robot }))
    expect(outlineOf({ ...robot, size: { ...robot.size, width: 120 } })).not.toBe(outlineOf(robot))
    const box = createNode({ layerId: 'l', kind: 'box', size: { width: robot.size.width, depth: robot.size.depth } })
    expect(outlineOf(box)).toBe(outlineOf({ ...box }))
    expect(outlineOf(box)).not.toEqual(outlineOf(robot))
    // The same size in another picture is another outline.
    const other = createNode({
      layerId: 'l',
      artSvg: '<svg viewBox="0 0 96 96"><rect x="0" y="40" width="96" height="16" fill="#336699"/></svg>',
    })
    expect(other.size).toMatchObject({ width: robot.size.width, depth: robot.size.depth })
    expect(outlineOf(other)).not.toEqual(outlineOf(robot))
  })
})

describe('standingHeight', () => {
  it('is the height of a basic shape', () => {
    expect(standingHeight(createNode({ layerId: 'l', kind: 'cylinder' }))).toBe(90)
    expect(standingHeight(createNode({ layerId: 'l', kind: 'text' }))).toBe(0)
  })

  it('is the top of the tallest part of a relief, which stands above the height the shape is given', () => {
    const robot = createNode({ layerId: 'l', artSvg: ROBOT })
    expect(standingHeight(robot)).toBe(buildRelief(robotArt, robot.size).height)
    expect(standingHeight(robot)).toBeGreaterThan(robot.size.height)
    const taller = { ...robot, size: { ...robot.size, height: 60 } }
    expect(standingHeight(taller)).toBe(buildRelief(robotArt, taller.size).height)
    expect(standingHeight(taller)).toBeGreaterThan(standingHeight(robot))
  })
})

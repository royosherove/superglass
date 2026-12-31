import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { NodeItem, Vec3 } from '../model/types'
import { bodiesTogether, bodyOnStage, LOOKS_AT_MOST, NAME_HIDDEN, nameBehind } from './behindBodies'
import type { NameLies } from './behindBodies'

/** The bench of a bakery with its name south of it, and an oven before it. The eye is far away in the south, 35 degrees up. */
const shape = (id: string, z: number, over: Partial<NodeItem> = {}, height = 40): NodeItem => ({ ...createNode({ id, kind: 'box', layerId: 'l', x: 0, z, size: { width: 100, depth: 100, height } }), ...over })
const bodies = (...nodes: NodeItem[]) => bodiesTogether(nodes.flatMap((node) => bodyOnStage(node, 0) ?? []))
const bench = shape('bench', 0)
const name: NameLies = { corners: [{ x: -30, z: 58 }, { x: 30, z: 58 }, { x: 30, z: 74 }, { x: -30, z: 74 }], y: 0, lines: ['Bench'] }
const toward = (): Vec3 => ({ x: 0, y: 7002, z: 10000 })
const behind = (oven: NodeItem) => nameBehind(bench, name, bodies(bench, oven), toward)

describe('a name that the body of another shape stands before', () => {
  it('is behind the shape in front, and not behind one further away or a low one', () => {
    expect(behind(shape('oven', 140))).toMatchObject({ by: { id: 'oven' }, share: 1 })
    expect(behind(shape('oven', 260))).toBeNull()
    expect(behind(shape('oven', 140, {}, 6))).toBeNull()
  })

  it('is behind it from a quarter of its letters on', () => {
    const aside = (x: number) => behind(shape('oven', 140, { position: { x, z: 140 } }))
    // The oven is 100 wide and the name 60: from 80 to the west on it leaves the name more and more to the eye.
    expect(aside(-60)!.share).toBeGreaterThan(NAME_HIDDEN)
    expect(aside(-60)!.share).toBeLessThan(1)
    expect(aside(-74)).toBeNull()
    expect(nameBehind(bench, name, bodies(bench, shape('oven', 140, { position: { x: -74, z: 140 } })), toward, 0.1)).not.toBeNull()
  })

  it('is judged line by line: one that lacks a quarter of one line is behind it, though most of its letters are in sight', () => {
    // Three lines under the bench, and a low oven that stands before the lowest alone.
    const long: NameLies = { ...name, corners: [{ x: -40, z: 58 }, { x: 40, z: 58 }, { x: 40, z: 106 }, { x: -40, z: 106 }], lines: ['Bench of', 'the bakery', 'by the door'] }
    const before = (lies: NameLies, x: number) => nameBehind(bench, lies, bodies(bench, shape('oven', 160, { position: { x, z: 160 } }, 13)), toward)
    expect(before(long, 0)).toMatchObject({ by: { id: 'oven' } })
    expect(before(long, 0)!.share).toBeLessThan(0.5)
    expect(before(long, 65)).toMatchObject({ by: { id: 'oven' } })
    expect(before(long, 65)!.share).toBeLessThan(0.1)
    // A short line stands in the middle of the name: what is before the empty ends of its row is before no letter.
    expect(before({ ...long, widths: [80, 70, 20] }, 65)).toBeNull()
  })

  it('is behind its own shape for an eye on the far side of it, and for no other', () => {
    const from = (z: number) => nameBehind(bench, name, bodies(bench), () => ({ x: 0, y: 7002, z }))
    expect(from(-10000)).toMatchObject({ by: { id: 'bench' } })
    expect(from(10000)).toBeNull()
    expect(nameBehind(bench, { ...name, y: 40, corners: [{ x: -30, z: -8 }, { x: 30, z: -8 }, { x: 30, z: 8 }, { x: -30, z: 8 }] }, bodies(bench), () => ({ x: 0, y: 7002, z: -10000 }))).toBeNull()
  })

  it('is behind its own shape where a low one takes the foot of most of its letters, and not where it takes a few', () => {
    const wide: NameLies = { ...name, corners: [{ x: -60, z: 58 }, { x: 60, z: 58 }, { x: 60, z: 74 }, { x: -60, z: 74 }] }
    const low = shape('bench', 0, {}, 10)
    // The eye is in the north-west: the shape lies along the name and leaves its first letters whole.
    const from = (x: number) => nameBehind(low, wide, bodies(low), () => ({ x, y: 7002, z: -10000 }))
    expect(from(-15000)).toMatchObject({ by: { id: 'bench' } })
    expect(from(-15000)!.share).toBeLessThan(NAME_HIDDEN)
    expect(from(-40000)).toBeNull()
  })

  it('is not told of what is flat, of parts or seen through', () => {
    const oven = shape('oven', 140)
    expect(behind({ ...oven, kind: 'zone' })).toBeNull()
    expect(behind({ ...oven, style: { ...oven.style, opacity: 0.4 } })).toBeNull()
  })

  it('is not told of a shape that is mostly behind another itself: nobody sees what it names', () => {
    expect(behind(shape('oven', 110, {}, 400))).toBeNull()
  })
})

describe('the looks that it takes', () => {
  /** Baskets in a grid, each with its name south of it. */
  const baskets = (most: number, over: (at: number) => Partial<NodeItem['position']> = () => ({})) =>
    Array.from({ length: most }, (_, at) => shape(`basket-${at}`, 0, { position: { x: (at % 50) * 160, z: Math.floor(at / 50) * 130, ...over(at) } }))
  const asked = (nodes: NodeItem[], most?: number) => {
    const together = bodiesTogether(nodes.flatMap((node) => bodyOnStage(node, 0) ?? []), most)
    const hidden = nodes.filter((node) => nameBehind(node, { ...name, corners: name.corners.map(({ x, z }) => ({ x: x + node.position.x, z: z + node.position.z })) as unknown as NameLies['corners'] }, together, toward))
    return { hidden: hidden.length, looks: together.looks() }
  }

  it('grow as the shapes near a name, and not as all shapes times all names', () => {
    const [few, many] = [asked(baskets(500)), asked(baskets(3000))]
    expect(few.hidden).toBe(450)
    expect(many.hidden).toBe(2950)
    expect(many.looks / few.looks).toBeLessThan(7)
  })

  it('stay as they are where one shape stands far away', () => {
    const [near, far] = [asked(baskets(3000)), asked(baskets(3000, (at) => (at === 0 ? { x: -1e7, z: -1e7 } : {})))]
    expect(Math.abs(far.looks - near.looks)).toBeLessThan(near.looks / 10)
    expect(far.hidden).toBe(near.hidden - 1)
  })

  it('come to an end: past their bound a name counts as one that nothing hides', () => {
    expect(asked(baskets(500), 100).hidden).toBeLessThan(10)
    expect(asked(baskets(3000)).looks).toBeLessThan(LOOKS_AT_MOST / 2)
  })
})

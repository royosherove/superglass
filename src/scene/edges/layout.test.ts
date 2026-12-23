import { describe, expect, it } from 'vitest'
import { measurePath, pointAtDistance, tangentAtDistance } from '../../geometry/path'
import type { RoutedEdge } from '../../geometry/routeTypes'
import type { ArrowHead, Vec3 } from '../../model/types'
import { aroundLabel, clearOfSheets, headFit, layoutEdge } from './layout'
import type { EdgeGeometryStyle } from './layout'
import { arrowSize, dotRadius } from './look'

/** A route along the given drawn path, labelled at its middle. */
function routeAlong(samples: Vec3[], labelAt?: Vec3): RoutedEdge {
  const path = measurePath(samples)
  return {
    id: 'e',
    points: samples,
    samples,
    length: path.length,
    pointAt: (t) => pointAtDistance(path, t * path.length),
    tangentAt: (t) => tangentAtDistance(path, t * path.length),
    labelAt: labelAt ?? pointAtDistance(path, path.length / 2),
    sourceSide: 'e',
    targetSide: 'w',
  }
}

const STRAIGHT = routeAlong([
  { x: 0, y: 12, z: 0 },
  { x: 200, y: 12, z: 0 },
])

const PLAIN: EdgeGeometryStyle = { width: 2.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'none' }
const NO_EXTRAS = { sheets: [], label: null }

function drawnLength(segments: readonly Vec3[]): number {
  let total = 0
  for (let i = 0; i + 1 < segments.length; i += 2) {
    total += Math.hypot(segments[i + 1].x - segments[i].x, segments[i + 1].y - segments[i].y, segments[i + 1].z - segments[i].z)
  }
  return total
}

describe('layoutEdge', () => {
  it('draws the whole route when nothing sits on it', () => {
    const layout = layoutEdge(STRAIGHT, PLAIN, NO_EXTRAS)
    expect(layout.segments).toEqual([
      { x: 0, y: 12, z: 0 },
      { x: 200, y: 12, z: 0 },
    ])
    expect(layout.heads).toEqual([])
    expect(layout.drawnLength).toBe(200)
    expect(layout.dash).toBeNull()
    expect(layout.labelAt).toEqual({ x: 100, y: 12, z: 0 })
  })

  it('puts the arrowhead tip on the end of the route and stops the line inside the head', () => {
    const layout = layoutEdge(STRAIGHT, { ...PLAIN, arrowEnd: 'arrow' }, NO_EXTRAS)
    const size = arrowSize(2.5)
    expect(layout.heads).toHaveLength(1)
    const [head] = layout.heads
    expect(head.kind).toBe('arrow')
    expect(head.at).toEqual({ x: 200, y: 12, z: 0 })
    expect(head.direction).toEqual({ x: 1, y: 0, z: 0 })
    expect(head.length).toBe(size.length)
    expect(head.width).toBe(size.width)
    const lineEnd = layout.segments[layout.segments.length - 1]
    // Short of the tip (it never pokes through), but past the back of the head (no gap opens between them).
    expect(lineEnd.x).toBeLessThan(200 - size.length * 0.5)
    expect(lineEnd.x).toBeGreaterThan(200 - size.length)
    expect(layout.segments[0]).toEqual({ x: 0, y: 12, z: 0 })
  })

  it('points a start arrowhead back at the source', () => {
    const layout = layoutEdge(STRAIGHT, { ...PLAIN, arrowStart: 'arrow', arrowEnd: 'arrow' }, NO_EXTRAS)
    expect(layout.heads.map((h) => h.at.x)).toEqual([0, 200])
    expect(layout.heads[0].direction).toEqual({ x: -1, y: 0, z: 0 })
    expect(layout.heads[1].direction).toEqual({ x: 1, y: 0, z: 0 })
    expect(layout.segments[0].x).toBeGreaterThan(0)
  })

  it('stands a dot against the shape and ends the line at its centre', () => {
    const layout = layoutEdge(STRAIGHT, { ...PLAIN, arrowEnd: 'dot' }, NO_EXTRAS)
    const radius = dotRadius(2.5)
    const [head] = layout.heads
    expect(head.kind).toBe('dot')
    expect(head.at).toEqual({ x: 200 - radius, y: 12, z: 0 })
    expect(head.width).toBe(radius * 2)
    expect(layout.segments[layout.segments.length - 1]).toEqual(head.at)
  })

  it('aims an arrowhead along the end of a bent path, from where the head begins', () => {
    const bent = routeAlong([
      { x: 0, y: 12, z: 0 },
      { x: 100, y: 12, z: 0 },
      { x: 100, y: 12, z: 60 },
    ])
    const [head] = layoutEdge(bent, { ...PLAIN, arrowEnd: 'arrow' }, NO_EXTRAS).heads
    expect(head.direction).toEqual({ x: 0, y: 0, z: 1 })
    expect(head.at).toEqual({ x: 100, y: 12, z: 60 })
  })

  it('makes an arrowhead that points straight up or down round rather than flat', () => {
    const riser = routeAlong([
      { x: 0, y: 28, z: 0 },
      { x: 0, y: 240, z: 0 },
    ])
    const [head] = layoutEdge(riser, { ...PLAIN, arrowEnd: 'arrow' }, NO_EXTRAS).heads
    expect(head.direction).toEqual({ x: 0, y: 1, z: 0 })
    expect(head.thickness).toBe(head.width)
    const [flat] = layoutEdge(STRAIGHT, { ...PLAIN, arrowEnd: 'arrow' }, NO_EXTRAS).heads
    expect(flat.thickness).toBeLessThan(flat.width / 2)
  })

  it('fits two heads on a very short connector: half of it each at the most, and a line between them', () => {
    const short = routeAlong([
      { x: 0, y: 12, z: 0 },
      { x: 10, y: 12, z: 0 },
    ])
    const layout = layoutEdge(short, { ...PLAIN, arrowStart: 'arrow', arrowEnd: 'arrow' }, NO_EXTRAS)
    for (const head of layout.heads) expect(head.length).toBeLessThanOrEqual(5 + 1e-9)
    expect(layout.segments.length).toBeGreaterThanOrEqual(2)
    expect(layout.segments[0].x).toBeLessThan(layout.segments[layout.segments.length - 1].x)
  })

  it('leaves a gap in the line for the label, sized by the way the line runs under it', () => {
    const label = { halfWidth: 20, halfHeight: 8 }
    const across = layoutEdge(STRAIGHT, PLAIN, { sheets: [], label })
    expect(across.segments).toEqual([
      { x: 0, y: 12, z: 0 },
      { x: 80, y: 12, z: 0 },
      { x: 120, y: 12, z: 0 },
      { x: 200, y: 12, z: 0 },
    ])
    expect(across.drawnLength).toBe(160)

    const down = layoutEdge(
      routeAlong([
        { x: 0, y: 12, z: 0 },
        { x: 0, y: 12, z: 200 },
      ]),
      PLAIN,
      { sheets: [], label },
    )
    // The plate is only 16 tall where a line runs down the page.
    expect(down.segments[1]).toEqual({ x: 0, y: 12, z: 92 })
    expect(down.segments[2]).toEqual({ x: 0, y: 12, z: 108 })
  })

  it('draws nothing of a line that is entirely under its label', () => {
    const tiny = routeAlong([
      { x: 0, y: 12, z: 0 },
      { x: 30, y: 12, z: 0 },
    ])
    const layout = layoutEdge(tiny, PLAIN, { sheets: [], label: { halfWidth: 20, halfHeight: 8 } })
    expect(layout.segments).toEqual([])
    expect(layout.drawnLength).toBe(0)
  })

  it('fits the dash pattern to the line that is actually drawn', () => {
    const layout = layoutEdge(STRAIGHT, { ...PLAIN, dash: 'dashed', arrowEnd: 'arrow' }, NO_EXTRAS)
    expect(layout.dash).not.toBeNull()
    const { dash, gap } = layout.dash!
    const count = (layout.drawnLength + gap) / (dash + gap)
    expect(Math.abs(count - Math.round(count))).toBeLessThan(1e-9)
    expect(layout.drawnLength).toBeCloseTo(drawnLength(layout.segments), 9)
  })

  it('stops a dotted line short of its heads, so the last dot stays whole', () => {
    const layout = layoutEdge(STRAIGHT, { ...PLAIN, dash: 'dotted', arrowStart: 'dot', arrowEnd: 'arrow' }, NO_EXTRAS)
    const first = layout.segments[0]
    const last = layout.segments[layout.segments.length - 1]
    expect(first.x).toBeGreaterThan(dotRadius(2.5) * 2)
    expect(last.x).toBeLessThan(200 - arrowSize(2.5).length)
    expect(last.x).toBeGreaterThan(200 - arrowSize(2.5).length - 2.5)
    expect(layout.dash!.round).toBe(true)
  })

  it('never produces a segment with no length, or NaN', () => {
    const degenerate = routeAlong([
      { x: 5, y: 12, z: 5 },
      { x: 5, y: 12, z: 5 },
    ])
    const layout = layoutEdge(degenerate, { ...PLAIN, arrowEnd: 'arrow', arrowStart: 'dot', dash: 'dotted' }, { sheets: [0], label: { halfWidth: 9, halfHeight: 4 } })
    expect(layout.segments).toEqual([])
    expect(layout.heads).toEqual([])
    expect(Number.isFinite(layout.labelAt.x + layout.labelAt.y + layout.labelAt.z)).toBe(true)
  })
})

describe('clearOfSheets', () => {
  it('leaves a line alone that is already clear of every sheet', () => {
    const samples = STRAIGHT.samples
    expect(clearOfSheets(samples, [0, 240], 3.5)).toBe(samples)
  })

  it('raises a line that lies on a sheet', () => {
    const samples = [
      { x: 0, y: 0, z: 0 },
      { x: 100, y: 0, z: 0 },
    ]
    expect(clearOfSheets(samples, [0], 3.5)).toEqual([
      { x: 0, y: 3.5, z: 0 },
      { x: 100, y: 3.5, z: 0 },
    ])
    expect(samples[0].y).toBe(0)
  })

  it('raises only the low end of a line that climbs away from the sheet', () => {
    const out = clearOfSheets(
      [
        { x: 0, y: 1, z: 0 },
        { x: 100, y: 12, z: 0 },
      ],
      [0],
      3.5,
    )
    expect(out.map((p) => p.y)).toEqual([3.5, 12])
  })

  it('does not bend a riser where it passes through a sheet', () => {
    const riser = [
      { x: 0, y: 12, z: 0 },
      { x: 0, y: 239, z: 0 },
      { x: 0, y: 241, z: 0 },
      { x: 0, y: 252, z: 0 },
    ]
    expect(clearOfSheets(riser, [0, 240], 3.5)).toBe(riser)
  })

  it('is used by the layout, arrowheads included', () => {
    const onSheet = routeAlong([
      { x: 0, y: 0, z: 0 },
      { x: 200, y: 0, z: 0 },
    ])
    const layout = layoutEdge(onSheet, { ...PLAIN, arrowEnd: 'arrow' }, { sheets: [0], label: null })
    const lift = layout.heads[0].at.y
    expect(lift).toBeGreaterThan(arrowSize(2.5).thickness / 2)
    expect(layout.segments.every((p) => p.y === lift)).toBe(true)
    expect(layout.labelAt.y).toBe(lift)
  })
})

describe('a connector that is arriving', () => {
  const ARROWS: EdgeGeometryStyle = { width: 2.5, dash: 'solid', arrowStart: 'dot', arrowEnd: 'arrow' }
  const LABEL = { halfWidth: 20, halfHeight: 8 }
  const farthest = (segments: readonly Vec3[]) => Math.max(0, ...segments.map((p) => p.x))

  it('is drawn from its source as far as it has got, and in full once it is there', () => {
    for (const reveal of [0.1, 0.25, 0.5, 0.8]) {
      const layout = layoutEdge(STRAIGHT, PLAIN, { ...NO_EXTRAS, reveal })
      expect(layout.segments[0], `${reveal}`).toEqual({ x: 0, y: 12, z: 0 })
      expect(farthest(layout.segments), `${reveal}`).toBeCloseTo(200 * reveal, 9)
      expect(layout.drawnLength, `${reveal}`).toBeCloseTo(200 * reveal, 9)
    }
    expect(layoutEdge(STRAIGHT, PLAIN, { ...NO_EXTRAS, reveal: 1 })).toEqual(layoutEdge(STRAIGHT, PLAIN, NO_EXTRAS))
    // The whole path stays what it is: only the drawing is partial.
    expect(layoutEdge(STRAIGHT, PLAIN, { ...NO_EXTRAS, reveal: 0.3 }).path.length).toBe(200)
  })

  it('draws nothing at all before it sets off', () => {
    const layout = layoutEdge(STRAIGHT, ARROWS, { sheets: [], label: LABEL, reveal: 0 })
    expect(layout.segments).toEqual([])
    expect(layout.heads).toEqual([])
    expect(layout.labelShown).toBe(false)
  })

  it('gets its arrowhead as the line gets there: none on the way, growing out of the line at the end', () => {
    const full = layoutEdge(STRAIGHT, ARROWS, NO_EXTRAS)
    const arrow = full.heads.find((head) => head.kind === 'arrow')!
    const half = layoutEdge(STRAIGHT, ARROWS, { ...NO_EXTRAS, reveal: 0.5 })
    // The dot at the source is there from the start; the arrow at the target is not there yet.
    expect(half.heads.map((head) => head.kind)).toEqual(['dot'])
    // The line has reached the middle of where the head will be: the head is half grown, its tip on the shape.
    const nearly = layoutEdge(STRAIGHT, ARROWS, { ...NO_EXTRAS, reveal: 1 - arrow.length / 2 / 200 })
    const growing = nearly.heads.find((head) => head.kind === 'arrow')!
    expect(growing.at).toEqual(arrow.at)
    expect(growing.length).toBeCloseTo(arrow.length / 2, 6)
    expect(growing.width).toBeCloseTo(arrow.width / 2, 6)
    // The line never runs past the place it stops at when the connector is whole.
    expect(farthest(nearly.segments)).toBeLessThanOrEqual(farthest(full.segments) + 1e-9)
    expect(layoutEdge(STRAIGHT, ARROWS, { ...NO_EXTRAS, reveal: 1 }).heads).toEqual(full.heads)
  })

  it('grows the head at its source with the first of the line', () => {
    const dot = layoutEdge(STRAIGHT, ARROWS, NO_EXTRAS).heads.find((head) => head.kind === 'dot')!
    const early = layoutEdge(STRAIGHT, ARROWS, { ...NO_EXTRAS, reveal: dot.length / 4 / 200 })
    expect(early.heads).toHaveLength(1)
    expect(early.heads[0].length).toBeCloseTo(dot.length / 4, 6)
  })

  it('gets its label when the line reaches it', () => {
    const before = layoutEdge(STRAIGHT, PLAIN, { sheets: [], label: LABEL, reveal: 0.45 })
    expect(before.labelShown).toBe(false)
    // The line stops where the label's plate will be, not under it.
    expect(farthest(before.segments)).toBeCloseTo(80, 9)
    const after = layoutEdge(STRAIGHT, PLAIN, { sheets: [], label: LABEL, reveal: 0.55 })
    expect(after.labelShown).toBe(true)
    expect(layoutEdge(STRAIGHT, PLAIN, { sheets: [], label: LABEL }).labelShown).toBe(true)
  })

  it('has the dashes it will end up with from the start, so they stay put as the line grows', () => {
    const dashed: EdgeGeometryStyle = { ...PLAIN, dash: 'dashed' }
    const whole = layoutEdge(STRAIGHT, dashed, NO_EXTRAS)
    for (const reveal of [0.05, 0.4, 0.9]) {
      expect(layoutEdge(STRAIGHT, dashed, { ...NO_EXTRAS, reveal }).dash, `${reveal}`).toEqual(whole.dash)
    }
    const labelled = layoutEdge(STRAIGHT, dashed, { sheets: [], label: LABEL })
    expect(layoutEdge(STRAIGHT, dashed, { sheets: [], label: LABEL, reveal: 0.3 }).dash).toEqual(labelled.dash)
  })

  it('takes a share that is no number for all of it', () => {
    expect(layoutEdge(STRAIGHT, PLAIN, { ...NO_EXTRAS, reveal: Number.NaN }).drawnLength).toBe(200)
    expect(layoutEdge(STRAIGHT, PLAIN, { ...NO_EXTRAS, reveal: 7 }).drawnLength).toBe(200)
    expect(layoutEdge(STRAIGHT, PLAIN, { ...NO_EXTRAS, reveal: -2 }).drawnLength).toBe(0)
  })
})

describe('a connector of which one end is shown', () => {
  /** Level for 100 units on the sheet at 0, up a riser of 240, level for 100 more: 440 units, layers 240 apart. */
  const RISERED = [
    { x: 0, y: 12, z: 0 },
    { x: 100, y: 12, z: 0 },
    { x: 100, y: 252, z: 0 },
    { x: 200, y: 252, z: 0 },
  ]
  const UP = routeAlong(RISERED)
  const FROM_SOURCE = { shown: 'source', flat: false, spread: 240, sheet: 0 } as const
  const FROM_TARGET = { shown: 'target', flat: false, spread: 240, sheet: 240 } as const
  /** A label's plate 20 units wide along a level line. */
  const PLATE = { halfWidth: 10, halfHeight: 4 }

  it('is drawn from the shape that is seen and nothing of it beyond where it is gone, three quarters of the way up', () => {
    const layout = layoutEdge(UP, PLAIN, { ...NO_EXTRAS, half: FROM_SOURCE })
    expect(layout.segments[0]).toEqual({ x: 0, y: 12, z: 0 })
    expect(layout.segments[layout.segments.length - 1]).toEqual({ x: 100, y: 12 + 180, z: 0 })
    expect(Math.max(...layout.segments.map((p) => p.y))).toBe(192)
    expect(layout.drawnLength).toBeCloseTo(280, 9)
    // The centre line stays the whole connector's.
    expect(layout.path.length).toBe(440)
  })

  it('shown at its target, is drawn back from that shape and no further', () => {
    const layout = layoutEdge(UP, PLAIN, { ...NO_EXTRAS, half: FROM_TARGET })
    expect(layout.segments[0]).toEqual({ x: 100, y: 252 - 180, z: 0 })
    expect(layout.segments[layout.segments.length - 1]).toEqual({ x: 200, y: 252, z: 0 })
    expect(Math.min(...layout.segments.map((p) => p.y))).toBe(72)
    expect(layout.drawnLength).toBeCloseTo(280, 9)
  })

  it('in the flat view ends where it leaves its level', () => {
    const layout = layoutEdge(UP, PLAIN, { ...NO_EXTRAS, half: { ...FROM_SOURCE, flat: true } })
    expect(layout.drawnLength).toBeCloseTo(101, 9)
    expect(layout.ramp).toEqual({ full: 28, foot: layout.ramp!.gone, gone: layout.ramp!.gone, atFoot: 0 })
  })

  it('says how the line fades, in the drawn line’s own measure: whole for the lead, 0.45 at the foot, gone at its end', () => {
    const { ramp } = layoutEdge(UP, PLAIN, { ...NO_EXTRAS, half: FROM_SOURCE })
    expect(ramp!.full).toBeCloseTo(28, 9)
    expect(ramp!.foot).toBeCloseTo(101, 9)
    expect(ramp!.gone).toBeCloseTo(280, 9)
    expect(ramp!.atFoot).toBe(0.45)
  })

  it('shown at its target, fades the other way: gone where the line begins, whole toward its head', () => {
    const layout = layoutEdge(UP, { ...PLAIN, arrowEnd: 'arrow' }, { ...NO_EXTRAS, half: FROM_TARGET })
    // The line stops inside the arrowhead at the target, 9 units short of the shape.
    expect(layout.drawnLength).toBeCloseTo(271, 9)
    expect(layout.ramp!.gone).toBe(0)
    expect(layout.ramp!.foot).toBeCloseTo(280 - 101, 9)
    expect(layout.ramp!.full).toBeCloseTo(280 - 28, 9)
  })

  it('skips the gap of a label that is drawn, and leaves no gap for one that is not', () => {
    // On the level run, before the line leaves its sheet: drawn, at the line's strength there.
    const near = layoutEdge(routeAlong(RISERED, { x: 50, y: 12, z: 0 }), PLAIN, { sheets: [], label: PLATE, half: FROM_SOURCE })
    expect(near.labelShown).toBe(true)
    expect(near.labelStrength).toBeCloseTo(1 - 0.55 * ((50 - 28) / (101 - 28)), 9)
    expect(near.drawnLength).toBeCloseTo(260, 9)
    expect(near.ramp).toEqual({ full: 28, foot: expect.closeTo(81, 9), gone: expect.closeTo(260, 9), atFoot: 0.45 })
    // On the riser, where the line is going out: not drawn, and the line runs through its place.
    const far = layoutEdge(routeAlong(RISERED, { x: 100, y: 112, z: 0 }), PLAIN, { sheets: [], label: PLATE, half: FROM_SOURCE })
    expect(far.labelShown).toBe(false)
    expect(far.drawnLength).toBeCloseTo(280, 9)
    expect(far.ramp!.gone).toBeCloseTo(280, 9)
  })

  it('keeps the dashes of the whole connector: the same pattern, begun where the whole line’s stand', () => {
    const dashed: EdgeGeometryStyle = { ...PLAIN, dash: 'dashed', arrowEnd: 'arrow' }
    const whole = layoutEdge(UP, dashed, NO_EXTRAS)
    const fromSource = layoutEdge(UP, dashed, { ...NO_EXTRAS, half: FROM_SOURCE })
    expect(fromSource.dash).toEqual(whole.dash)
    expect(fromSource.dashOffset).toBe(0)
    // Shown at its target the line begins 160 units into the whole line.
    const fromTarget = layoutEdge(UP, dashed, { ...NO_EXTRAS, half: FROM_TARGET })
    expect(fromTarget.dash).toEqual(whole.dash)
    expect(fromTarget.dashOffset).toBeCloseTo(whole.drawnLength - fromTarget.drawnLength, 9)
    expect(fromTarget.dashOffset).toBeCloseTo(160, 9)
  })

  it('says where a pointer can be on it: from the shape that is seen to the head in flight, and the whole way when both ends are shown', () => {
    const fromSource = layoutEdge(UP, PLAIN, { ...NO_EXTRAS, half: FROM_SOURCE }).reach
    expect(fromSource[0]).toEqual({ x: 0, y: 12, z: 0 })
    // The head in flight stands half way from the foot (101) to where the line is gone (280): 90.5 units up the riser.
    expect(fromSource[fromSource.length - 1]).toEqual({ x: 100, y: 12 + 90.5, z: 0 })
    const fromTarget = layoutEdge(UP, PLAIN, { ...NO_EXTRAS, half: FROM_TARGET }).reach
    expect(fromTarget[0]).toEqual({ x: 100, y: 252 - 90.5, z: 0 })
    expect(fromTarget[fromTarget.length - 1]).toEqual({ x: 200, y: 252, z: 0 })
    const whole = layoutEdge(UP, PLAIN, NO_EXTRAS)
    expect(whole.reach).toBe(whole.path.samples)
  })

  it('has no fade and no offset when both ends are shown', () => {
    const whole = layoutEdge(UP, { ...PLAIN, dash: 'dashed' }, NO_EXTRAS)
    expect(whole.ramp).toBeNull()
    expect(whole.dashOffset).toBe(0)
    expect(whole.labelStrength).toBe(1)
  })

  it('keeps the head at the shown end whole, at the shape', () => {
    const style: EdgeGeometryStyle = { ...PLAIN, arrowStart: 'dot', arrowEnd: 'arrow' }
    const whole = layoutEdge(UP, style, NO_EXTRAS)
    const fromSource = layoutEdge(UP, style, { ...NO_EXTRAS, half: FROM_SOURCE })
    expect(fromSource.heads[0]).toEqual(whole.heads[0])
    const fromTarget = layoutEdge(UP, style, { ...NO_EXTRAS, half: FROM_TARGET })
    expect(fromTarget.heads[0]).toEqual(whole.heads[1])
  })

  it('lays the head of the end that is not shown on the line, in flight, pointing at that end', () => {
    const out = layoutEdge(UP, { ...PLAIN, arrowEnd: 'arrow' }, { ...NO_EXTRAS, half: FROM_SOURCE })
    expect(out.heads).toHaveLength(1)
    const [flying] = out.heads
    expect(flying.inFlight).toBe(true)
    // Half way from the foot (101) to where the line is gone (280): 90.5 units up the riser, pointing up.
    expect(flying.at.x).toBeCloseTo(100, 9)
    expect(flying.at.y).toBeCloseTo(12 + 90.5, 9)
    expect(flying.direction).toEqual({ x: 0, y: 1, z: 0 })
    expect(flying.length).toBe(arrowSize(2.5).length)
    // The line runs on through it to where it is gone.
    expect(out.drawnLength).toBeCloseTo(280, 9)
  })

  it('points a head that belongs at the connector’s start against the way the connector runs', () => {
    const back = layoutEdge(UP, { ...PLAIN, arrowStart: 'arrow' }, { ...NO_EXTRAS, half: FROM_TARGET })
    const [flying] = back.heads
    expect(flying.inFlight).toBe(true)
    expect(flying.at.y).toBeCloseTo(252 - 90.5, 9)
    expect(flying.direction.y).toBe(-1)
  })

  it('gives a bar in flight no shape to lie against: nothing of the hidden shape decides what is drawn', () => {
    const whole = layoutEdge(UP, { ...PLAIN, arrowEnd: 'bar' }, NO_EXTRAS)
    expect(whole.heads[0].of).toEqual({ edge: 'e', end: 'target' })
    const [flying] = layoutEdge(UP, { ...PLAIN, arrowEnd: 'bar' }, { ...NO_EXTRAS, half: FROM_SOURCE }).heads
    expect(flying.kind).toBe('bar')
    expect(flying.inFlight).toBe(true)
    expect('of' in flying).toBe(false)
  })

  it('has no head in flight where the connector has none at that end: no direction, as when it is whole', () => {
    expect(layoutEdge(UP, { ...PLAIN, arrowStart: 'arrow' }, { ...NO_EXTRAS, half: FROM_SOURCE }).heads.map((head) => head.inFlight)).toEqual([undefined])
  })

  it('draws nothing at all of a stretch too short to be a line', () => {
    const short = routeAlong([
      { x: 0, y: 12, z: 0 },
      { x: 20, y: 12, z: 0 },
    ])
    const layout = layoutEdge(short, { ...PLAIN, arrowStart: 'arrow', arrowEnd: 'arrow' }, { sheets: [], label: PLATE, half: { ...FROM_SOURCE, spread: 0 } })
    expect(layout.segments).toEqual([])
    expect(layout.heads).toEqual([])
    expect(layout.labelShown).toBe(false)
    expect(layout.ramp).toBeNull()
    expect(layout.reach).toEqual([])
  })
})

describe('aroundLabel', () => {
  const PLATE = { halfWidth: 20, halfHeight: 8 }
  const ACROSS = { x: 1, y: 0, z: 0 }

  it('stops a line that runs across the page half the width of the plate before the middle of its label, and goes on as far after it', () => {
    expect(aroundLabel(0, 200, 100, ACROSS, PLATE)).toEqual([
      [0, 80],
      [120, 200],
    ])
  })

  it('stops a line that runs up the page half the height of the plate either side of the middle', () => {
    expect(aroundLabel(0, 200, 100, { x: 0, y: 0, z: -1 }, PLATE)).toEqual([
      [0, 92],
      [108, 200],
    ])
  })

  it('goes at a corner by the way the line runs at the middle of the label: the lesser of the two reaches', () => {
    // Aslant, three across to four down: the plate ends 10 along the line (8 / 0.8) before it would end sideways (20 / 0.6).
    expect(aroundLabel(0, 200, 100, { x: 0.6, y: 0, z: 0.8 }, PLATE)).toEqual([
      [0, 90],
      [110, 200],
    ])
  })

  it('answers the whole line where no label is drawn, and where the plate does not reach the line', () => {
    expect(aroundLabel(0, 200, 100, ACROSS, null)).toEqual([[0, 200]])
    expect(aroundLabel(0, 200, 300, ACROSS, PLATE)).toEqual([[0, 200]])
  })

  it('keeps the gap between the two ends of the line: one stretch for a label at an end, none for a line wholly under its plate', () => {
    expect(aroundLabel(5, 200, 10, ACROSS, PLATE)).toEqual([[30, 200]])
    expect(aroundLabel(90, 110, 100, ACROSS, PLATE)).toEqual([])
    expect(aroundLabel(100, 100, 100, ACROSS, null)).toEqual([])
  })

  it('answers the whole line or none of it for a number that is none, never a fault', () => {
    const none = Number.NaN
    expect(aroundLabel(0, 200, none, ACROSS, PLATE)).toEqual([[0, 200]])
    expect(aroundLabel(0, 200, 100, ACROSS, { halfWidth: none, halfHeight: none })).toEqual([[0, 200]])
    expect(aroundLabel(0, 200, 100, { x: 0, y: 0, z: 0 }, PLATE)).toEqual([])
    expect(aroundLabel(0, none, 100, ACROSS, PLATE)).toEqual([])
  })
})

describe('the size of a line end on a path', () => {
  const WHOLE = { length: 15, width: 13.2 }

  it('is the whole line end where the path has room, and 0.45 of the path while that is three times its line across', () => {
    expect(headFit('arrow', WHOLE, 2.5, 100, false)).toEqual(WHOLE)
    const shared = headFit('arrow', WHOLE, 2.5, 20, false)
    expect(shared.length).toBeCloseTo(9, 9)
    expect(shared.width).toBeCloseTo(7.92, 9)
  })

  it('keeps an arrowhead three times its line across on a shorter path, by taking more of the path', () => {
    const kept = headFit('arrow', WHOLE, 2.5, 10, false)
    expect(kept.width).toBeCloseTo(7.5, 9)
    expect(kept.length).toBeCloseTo((15 * 7.5) / 13.2, 9)
    // Without room for its proportion it is as long as the path, or as half of it beside another line end.
    const squat = headFit('arrow', WHOLE, 2.5, 3, false)
    expect(squat.length).toBe(3)
    expect(squat.width).toBeCloseTo(7.5, 9)
    expect(headFit('arrow', WHOLE, 2.5, 6, true)).toEqual(squat)
  })

  it('keeps a dot round, and a bar as wide across at every length', () => {
    const round = { length: 8, width: 8 }
    expect(headFit('dot', round, 2.5, 100, false)).toEqual(round)
    expect(headFit('dot', round, 2.5, 10, false)).toEqual({ length: 7.5, width: 7.5 })
    expect(headFit('dot', round, 2.5, 6, false)).toEqual({ length: 6, width: 6 })
    expect(headFit('dot', round, 2.5, 3, false)).toEqual({ length: 3, width: 3 })
    expect(headFit('bar', { length: 2.5, width: 13.2 }, 2.5, 100, false)).toEqual({ length: 2.5, width: 13.2 })
    expect(headFit('bar', { length: 2.5, width: 13.2 }, 2.5, 4, false)).toEqual({ length: 4 * 0.45, width: 13.2 })
  })
})

describe('a line end on a short connector, on the stage', () => {
  const APART = [3, 6, 10, 15, 20]
  const WIDTHS = [1, 2.5, 6]
  const HAIR = 1e-9
  /** An arrowhead and a dot are at least this many widths of their line across. */
  const LEAST = 3

  /** A straight connector of that length as the stage lays it. */
  const laid = (apart: number, width: number, arrowStart: ArrowHead, arrowEnd: ArrowHead, dash: EdgeGeometryStyle['dash'] = 'solid') =>
    layoutEdge(routeAlong([{ x: 0, y: 12, z: 0 }, { x: apart, y: 12, z: 0 }]), { width, dash, arrowStart, arrowEnd }, NO_EXTRAS)

  it('keeps an arrowhead at least three times as wide as its line and no longer than its path, at 3 to 20 apart', () => {
    for (const apart of APART) {
      for (const width of WIDTHS) {
        const [head] = laid(apart, width, 'none', 'arrow').heads
        expect(head.width, `${apart} apart, a line of ${width}`).toBeGreaterThanOrEqual(LEAST * width - HAIR)
        expect(head.length, `${apart} apart, a line of ${width}`).toBeLessThanOrEqual(apart + HAIR)
        expect(head.at.x).toBeCloseTo(apart, 9)
      }
    }
  })

  it('keeps a dot at least three times as wide as its line where its path is that long, and no longer than its path', () => {
    for (const apart of APART) {
      for (const width of WIDTHS) {
        const [head] = laid(apart, width, 'none', 'dot').heads
        expect(head.width, `${apart} apart, a line of ${width}`).toBeGreaterThanOrEqual(Math.min(LEAST * width, apart) - HAIR)
        expect(head.length, `${apart} apart, a line of ${width}`).toBeLessThanOrEqual(apart + HAIR)
        expect(head.length).toBe(head.width)
      }
    }
  })

  it('keeps a bar as wide across as on a long connector, and as thick as 0.45 of its path lets it be', () => {
    for (const apart of APART) {
      for (const width of WIDTHS) {
        const [head] = laid(apart, width, 'none', 'bar').heads
        expect(head.width).toBe(arrowSize(width).width)
        expect(head.width).toBeGreaterThanOrEqual(2 * width)
        expect(head.length).toBe(Math.min(width, apart * 0.45))
      }
    }
  })

  it('gives each of two line ends half the path at the most, so that they never lie over each other', () => {
    for (const apart of APART) {
      for (const width of WIDTHS) {
        for (const sort of ['arrow', 'dot'] as const) {
          const [start, end] = laid(apart, width, sort, sort).heads
          expect(start.length + end.length, `${sort}s ${apart} apart, a line of ${width}`).toBeLessThanOrEqual(apart + HAIR)
          expect(start.width).toBeGreaterThanOrEqual(Math.min(LEAST * width, sort === 'dot' ? apart / 2 : Infinity) - HAIR)
        }
      }
    }
  })

  it('draws a connector with room for its whole line end to the numbers of a long one', () => {
    for (const width of WIDTHS) {
      const whole = arrowSize(width)
      const [arrow] = laid(whole.length / 0.45 + 0.001, width, 'none', 'arrow').heads
      expect([arrow.length, arrow.width]).toEqual([whole.length, whole.width])
      const [dot] = laid((dotRadius(width) * 2) / 0.45 + 0.001, width, 'none', 'dot').heads
      expect([dot.length, dot.width]).toEqual([dotRadius(width) * 2, dotRadius(width) * 2])
    }
    // And a head that 0.45 of the path leaves wider than three times its line is as large as that share.
    const [shared] = laid(20, 2.5, 'none', 'arrow').heads
    expect(shared.length).toBeCloseTo(9, 9)
    expect(shared.width).toBeCloseTo(7.92, 9)
  })

  it('lets the line give way to the arrowhead: a short line behind it, and none where the line is dotted', () => {
    const solid = laid(6, 2.5, 'none', 'arrow')
    expect(solid.heads[0].length).toBe(6)
    expect(solid.heads[0].width).toBeCloseTo(LEAST * 2.5, 9)
    expect(drawnLength(solid.segments)).toBeCloseTo(6 - solid.heads[0].length * 0.6, 9)
    const dotted = laid(6, 2.5, 'none', 'arrow', 'dotted')
    expect(dotted.heads).toHaveLength(1)
    expect(dotted.segments).toEqual([])
  })
})

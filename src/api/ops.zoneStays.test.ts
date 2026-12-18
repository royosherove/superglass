import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { footprintBounds, pointInFootprint } from '../model/geometry'
import type { ArchDocument, NodeItem } from '../model/types'
import { OpError } from './fields'
import { applyOps } from './ops'
import type { OpResult } from './ops'

/**
 * A shape that an operation puts in a zone lies in that zone when the operation is over, whatever gave way to
 * make room: the zone named, the shape and what stood in the zone do not go along with a zone beside it.
 */

function add(doc: ArchDocument, id: string, kind: 'zone' | 'box', x: number, z: number, width: number, depth: number): void {
  doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, kind, x, z, label: id, size: { width, depth } })
}

/** Whether the middle of a shape lies in the frame of a zone that is not turned. */
const liesIn = (shape: NodeItem, zone: NodeItem): boolean => Math.abs(shape.position.x - zone.position.x) <= zone.size.width / 2 && Math.abs(shape.position.z - zone.position.z) <= zone.size.depth / 2

/** A zone on the west rim of a zone, touching the zone that stands inside it with a box. */
function rim(): ArchDocument {
  const doc = createDocument('Rim')
  add(doc, 'outer', 'zone', 0, 0, 1700, 1700)
  add(doc, 'inner', 'zone', 0, 0, 1440, 1440)
  add(doc, 'boxInInner', 'box', 0, 0, 60, 40)
  add(doc, 'small', 'zone', -770, 0, 100, 80)
  add(doc, 'boxInSmall', 'box', -770, 0, 40, 30)
  return doc
}

describe('a shape put in a zone that grows over the edge of a zone beside it', () => {
  it('lies in the zone named, with what stood in it, and the zone beside gives way', () => {
    const start = rim()
    const { doc, results } = applyOps(start, [{ op: 'addShape', concept: 'c4-container', label: 'New', in: 'small' }])
    const made = doc.nodes[results[0].id!]
    expect(liesIn(made, doc.nodes.small), JSON.stringify([made.position, doc.nodes.small.position, doc.nodes.small.size])).toBe(true)
    expect(liesIn(doc.nodes.boxInSmall, doc.nodes.small)).toBe(true)
    expect(doc.nodes.boxInSmall.position).toEqual(start.nodes.boxInSmall.position)
    expect(doc.nodes.inner.position.x).toBeGreaterThan(start.nodes.inner.position.x)
    expect(liesIn(doc.nodes.boxInInner, doc.nodes.inner)).toBe(true)
    expect(results[0].position).toEqual(made.position)
  })

  it('lies there too when it is a shape of the drawing that is moved in', () => {
    const start = rim()
    add(start, 'far', 'box', 3000, 3000, 160, 100)
    const { doc } = applyOps(start, [{ op: 'updateShape', shape: 'far', in: 'small' }])
    expect(liesIn(doc.nodes.far, doc.nodes.small)).toBe(true)
    expect(liesIn(doc.nodes.boxInSmall, doc.nodes.small)).toBe(true)
  })
})

/** Whether the frame of a shape lies in the outline of a zone as it is drawn, turned or not, to a thousandth. */
function frameLiesIn(shape: NodeItem, zone: NodeItem): boolean {
  const frame = footprintBounds(shape)
  const hair = 0.001
  return [frame.minX + hair, frame.maxX - hair].every((x) => [frame.minZ + hair, frame.maxZ - hair].every((z) => pointInFootprint(zone, { x, z })))
}

/** A zone that is turned, alone on its layer. */
function turnedZone(rotation: number): ArchDocument {
  const doc = createDocument('Turned')
  add(doc, 'zone', 'zone', 0, 0, 600, 400)
  doc.nodes.zone.rotation = rotation
  return doc
}

describe('a shape put in a turned zone, which does not grow', () => {
  it('lies in it with its whole frame, and is refused once no free spot of the zone holds it', () => {
    const placed: Record<number, number> = {}
    for (const rotation of [180, 90, 45, 30, -120]) {
      let doc = turnedZone(rotation)
      const zone = JSON.stringify(doc.nodes.zone)
      let refusal = ''
      placed[rotation] = 0
      for (let step = 0; step < 60 && refusal === ''; step++) {
        try {
          const done = applyOps(doc, [{ op: 'addShape', concept: 'c4-container', label: `N${step}`, in: 'zone' }])
          const made = done.doc.nodes[done.results[0].id!]
          expect(frameLiesIn(made, done.doc.nodes.zone), `turned ${rotation}, step ${step}: ${JSON.stringify(made.position)}`).toBe(true)
          doc = done.doc
          placed[rotation] += 1
        } catch (error) {
          if (!(error instanceof OpError)) throw error
          refusal = error.message
        }
      }
      expect(refusal, `turned ${rotation}`).toMatch(/^ops\[0\] \(addShape\): "in" .*: the zone is turned and does not grow, and no free spot of its rows holds the shape whole: .*, so nothing is changed\.$/)
      expect(JSON.stringify(doc.nodes.zone)).toBe(zone)
    }
    expect(placed[180]).toBeGreaterThan(1)
    expect(placed[90]).toBeGreaterThan(1)
  })

  it('is refused at a position where it would not lie in the zone, and stands where a position in the zone says', () => {
    const start = turnedZone(180)
    add(start, 'far', 'box', 3000, 3000, 160, 100)
    const before = JSON.stringify(start)
    expect(() => applyOps(start, [{ op: 'updateShape', shape: 'far', in: 'zone', position: { x: 280, z: 0 } }])).toThrow(/the zone is turned and does not grow, and at that position the shape would not lie in it/)
    expect(() => applyOps(start, [{ op: 'addShape', concept: 'c4-container', in: 'zone', position: { x: 0, z: 900 } }])).toThrow(/would not lie in it/)
    expect(JSON.stringify(start)).toBe(before)
    const { doc } = applyOps(start, [{ op: 'updateShape', shape: 'far', in: 'zone', position: { x: 100, z: 40 } }])
    expect(doc.nodes.far.position).toEqual({ x: 100, z: 40 })
    expect(frameLiesIn(doc.nodes.far, doc.nodes.zone)).toBe(true)
  })
})

/** A zone of this size turned by so much, alone on its layer. */
function turnedBy(rotation: number, width: number, depth: number): ArchDocument {
  const doc = createDocument('Turned')
  add(doc, 'zone', 'zone', 0, 0, width, depth)
  doc.nodes.zone.rotation = rotation
  return doc
}

/** Puts a box of this size in the zone with no position: the box as it stands after, or the sentence of the refusal. */
function boxPut(doc: ArchDocument, width: number, depth: number): NodeItem | string {
  try {
    const done = applyOps(doc, [{ op: 'addShape', kind: 'box', label: 'Put', in: 'zone', size: { width, depth } }])
    return done.doc.nodes[done.results[0].id!]
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
}

describe('a shape with no position put in a turned zone that has room', () => {
  it('lies in an empty zone of 400 by 300 turned by 45', () => {
    const doc = turnedBy(45, 400, 300)
    const put = boxPut(doc, 160, 80)
    expect(typeof put, String(put)).toBe('object')
    expect(frameLiesIn(put as NodeItem, doc.nodes.zone)).toBe(true)
  })

  it('lies at the middle of a zone that only just holds it: 100 by 200 turned by 90 holds a box of 160 by 80', () => {
    const doc = turnedBy(90, 100, 200)
    const put = boxPut(doc, 160, 80)
    expect(typeof put, String(put)).toBe('object')
    expect((put as NodeItem).position).toEqual({ x: 0, z: 0 })
    expect(boxPut(doc, 210, 80)).toMatch(/the zone is turned and does not grow, and no free spot of its rows holds the shape whole/)
  })

  it('is never refused by an empty zone that holds it at its middle, whatever the turn and the sizes: 300 by chance', () => {
    const next = counted(4031)
    const whole = (from: number, to: number): number => from + Math.floor(next() * (to - from + 1))
    const met = { held: 0, refused: [] as string[], outside: [] as string[] }
    for (let at = 0; met.held < 300 && at < 3000; at++) {
      const doc = turnedBy(whole(1, 359), whole(5, 40) * 20, whole(5, 30) * 20)
      const [width, depth] = [whole(2, 12) * 20, whole(2, 8) * 20]
      const zone = doc.nodes.zone
      const said = `turned ${zone.rotation}, ${zone.size.width} by ${zone.size.depth}, a box of ${width} by ${depth}`
      // Held at the middle with a hundredth to spare: a place is written to three decimals.
      const holds = [-1, 1].every((x) => [-1, 1].every((z) => pointInFootprint(zone, { x: (x * (width + 0.02)) / 2, z: (z * (depth + 0.02)) / 2 })))
      if (!holds || zone.rotation % 360 === 0) continue
      met.held += 1
      const put = boxPut(doc, width, depth)
      if (typeof put === 'string') met.refused.push(said)
      else if (!frameLiesIn(put, zone)) met.outside.push(said)
    }
    expect(met.held).toBe(300)
    expect(met.refused).toEqual([])
    expect(met.outside).toEqual([])
  })

  it('lies at a free spot of the rows of the frame around the zone where the rows of its own axes hold none: 300 by 300 turned by -226.7 with a box in its east', () => {
    const doc = turnedBy(-226.7, 300, 300)
    add(doc, 'stands', 'box', 82, 7, 100, 40)
    const put = boxPut(doc, 100, 80)
    expect(typeof put, String(put)).toBe('object')
    expect((put as NodeItem).position).toEqual({ x: 20, z: -100 })
    expect(frameLiesIn(put as NodeItem, doc.nodes.zone)).toBe(true)
  })

  it('fills the zone from the corner under its title, in the axes of the zone, until no spot is free', () => {
    let doc = turnedBy(30, 600, 400)
    const zone = JSON.stringify(doc.nodes.zone)
    let placed = 0
    let refusal = ''
    for (let step = 0; step < 40 && refusal === ''; step++) {
      try {
        const done = applyOps(doc, [{ op: 'addShape', kind: 'box', label: `N${step}`, in: 'zone', size: { width: 60, depth: 40 } }])
        expect(frameLiesIn(done.doc.nodes[done.results[0].id!], done.doc.nodes.zone), `step ${step}`).toBe(true)
        doc = done.doc
        placed += 1
      } catch (error) {
        if (!(error instanceof OpError)) throw error
        refusal = error.message
      }
    }
    expect(placed).toBeGreaterThanOrEqual(12)
    expect(refusal).toMatch(/the zone is turned and does not grow, and no free spot of its rows holds the shape whole/)
    expect(JSON.stringify(doc.nodes.zone)).toBe(zone)
    const boxes = Object.values(doc.nodes).filter((node) => node.kind !== 'zone').map((node) => footprintBounds(node))
    for (const [at, one] of boxes.entries()) for (const other of boxes.slice(at + 1)) expect(one.minX < other.maxX && one.maxX > other.minX && one.minZ < other.maxZ && one.maxZ > other.minZ).toBe(false)
  })
})

describe('a zone turned all the way round', () => {
  it.each([360, -360, 720])('turned by %s takes shapes and grows as a zone that is not turned, to the same places and the same frame', (rotation) => {
    const ops = Array.from({ length: 8 }, (_, at) => ({ op: 'addShape', kind: 'box', label: `N${at}`, in: 'zone', size: { width: 160, depth: 80 } }))
    const upright = applyOps(turnedBy(0, 400, 300), ops).doc
    const round = applyOps(turnedBy(rotation, 400, 300), ops).doc
    expect(round.nodes.zone.rotation).toBe(rotation)
    expect(Object.values(round.nodes).map((node) => [node.label, node.position, node.size])).toEqual(Object.values(upright.nodes).map((node) => [node.label, node.position, node.size]))
    expect(round.nodes.zone.size.depth).toBeGreaterThan(300)
  })
})

/** The same numbers for the same seed, from 0 up to 1. */
function counted(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

describe('300 operations by chance that put a shape in a zone that may be turned', () => {
  it('each leaves the whole shape in a turned zone named, or is refused because that zone does not grow', () => {
    const met = { carriedOut: 0, inTurned: 0, refusedForTurned: 0, outside: [] as string[], grew: [] as string[] }
    for (let seed = 1; met.carriedOut < 300 && seed < 400; seed++) {
      const next = counted(seed * 40503)
      const whole = (from: number, to: number): number => from + Math.floor(next() * (to - from + 1))
      const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
      let doc = createDocument('By chance, turned')
      // Zones side by side, far enough apart that none reaches another, each with up to three boxes near its middle.
      for (let at = 0, zones = whole(2, 4); at < zones; at++) {
        add(doc, `z${at}`, 'zone', at * 1600, 0, whole(20, 40) * 20, whole(15, 30) * 20)
        doc.nodes[`z${at}`].rotation = pick([0, 0, 180, 90, 270, 45, 30, -60])
        for (let box = 0, boxes = whole(0, 3); box < boxes; box++) add(doc, `b${at}x${box}`, 'box', at * 1600 + whole(-4, 4) * 20, whole(-3, 3) * 20, 60, 40)
      }
      for (let step = 0; step < 12 && met.carriedOut < 300; step++) {
        const zones = Object.values(doc.nodes).filter((node) => node.kind === 'zone' && /^z\d+$/.test(node.id))
        const boxes = Object.values(doc.nodes).filter((node) => node.kind !== 'zone')
        const into = pick(zones)
        const place = next() < 0.3 ? { position: { x: into.position.x + whole(-20, 20) * 20, z: into.position.z + whole(-20, 20) * 20 } } : {}
        const how = next()
        const op =
          how < 0.6 || boxes.length === 0
            ? { op: 'addShape', concept: 'c4-container', label: `N${seed}x${step}`, in: into.id, ...place }
            : how < 0.75
              ? { op: 'addShape', kind: 'zone', label: `NZ${seed}x${step}`, in: into.id, size: { width: whole(4, 12) * 20, depth: whole(3, 8) * 20 }, ...place }
              : { op: 'updateShape', shape: pick(boxes).id, in: into.id, ...place }
        const before = JSON.stringify(doc)
        let done: { doc: ArchDocument; results: OpResult[] }
        try {
          done = applyOps(doc, [op])
        } catch (error) {
          if (!(error instanceof OpError)) throw error
          if (error.message.includes('the zone is turned and does not grow')) met.refusedForTurned += 1
          expect(JSON.stringify(doc)).toBe(before)
          continue
        }
        met.carriedOut += 1
        const [placed, zone] = [done.doc.nodes[done.results[0].id!], done.doc.nodes[into.id]]
        if (zone.rotation !== 0) {
          met.inTurned += 1
          if (!frameLiesIn(placed, zone)) met.outside.push(`seed ${seed} step ${step}: ${JSON.stringify(op)}`)
          if (JSON.stringify(zone) !== JSON.stringify(doc.nodes[into.id])) met.grew.push(`seed ${seed} step ${step}`)
        } else if (!liesIn(placed, zone)) met.outside.push(`seed ${seed} step ${step}: ${JSON.stringify(op)}`)
        doc = done.doc
      }
    }
    expect(met.outside).toEqual([])
    expect(met.grew).toEqual([])
    expect(met.carriedOut).toBe(300)
    expect(met.inTurned).toBeGreaterThan(80)
    expect(met.refusedForTurned).toBeGreaterThan(20)
  })
})

describe('200 operations by chance that put a shape in a zone', () => {
  it('each leaves the shape in the zone named', () => {
    const met = { carriedOut: 0, madeRoom: 0, outside: [] as string[] }
    for (let seed = 1; met.carriedOut < 200 && seed < 400; seed++) {
      const next = counted(seed * 65537)
      const whole = (from: number, to: number): number => from + Math.floor(next() * (to - from + 1))
      const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
      let doc = createDocument('By chance')
      // A nest of zones about one middle, a box at the south and the east edge of each, and at the west rim of some a small zone that touches the next zone inside.
      for (let at = 0, deep = whole(2, 7); at < deep; at++) {
        const side = 400 + (deep - at) * 260
        add(doc, `z${at}`, 'zone', 0, 0, side, side)
        add(doc, `s${at}`, 'box', whole(-3, 3) * 20, side / 2 - 60, 60, 40)
        add(doc, `e${at}`, 'box', side / 2 - 60, whole(-3, 3) * 20, 60, 40)
        if (next() < 0.5) {
          add(doc, `q${at}`, 'zone', -side / 2 + 80, whole(-2, 2) * 20, 100, 80)
          add(doc, `qi${at}`, 'box', -side / 2 + 80, doc.nodes[`q${at}`].position.z, 40, 30)
        }
      }
      for (let step = 0; step < 10 && met.carriedOut < 200; step++) {
        const zones = Object.values(doc.nodes).filter((node) => node.kind === 'zone')
        const boxes = Object.values(doc.nodes).filter((node) => node.kind !== 'zone')
        const how = next()
        const into = pick(zones)
        const place = next() < 0.2 ? { position: { x: whole(-60, 60) * 20, z: whole(-60, 60) * 20 } } : {}
        const op =
          how < 0.55
            ? { op: 'addShape', concept: 'c4-container', label: `N${seed}x${step}`, in: into.id, ...place }
            : how < 0.7
              ? { op: 'addShape', kind: 'zone', label: `NZ${seed}x${step}`, in: into.id, size: { width: whole(6, 30) * 20, depth: whole(5, 20) * 20 }, ...place }
              : { op: 'updateShape', shape: pick(boxes).id, in: into.id, ...place }
        let done: { doc: ArchDocument; results: OpResult[] }
        try {
          done = applyOps(doc, [op])
        } catch (error) {
          if (error instanceof OpError) continue
          throw error
        }
        met.carriedOut += 1
        if (done.results[0].say?.includes('Made room')) met.madeRoom += 1
        const placed = done.doc.nodes[done.results[0].id!]
        if (!liesIn(placed, done.doc.nodes[into.id])) met.outside.push(`seed ${seed} step ${step}: ${JSON.stringify(op)}`)
        doc = done.doc
      }
    }
    expect(met.outside).toEqual([])
    expect(met.carriedOut).toBe(200)
    expect(met.madeRoom).toBeGreaterThan(50)
  })
})

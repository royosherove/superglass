import { describe, expect, it } from 'vitest'
import { shapeThemes } from '../../art'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { Rect2 } from '../../model/geometry'
import type { ArchDocument, ID, NodeItem, ShapeKind, Vec2 } from '../../model/types'
import { loadSample } from '../../samples'
import { occupiedRect } from '../../samples/quality'
import { PLACE_BESIDE, PLACE_GAP, PLACE_NORTH, PLACE_STEP, placeBeside, placeBetween, placeSizeOf, roomOf, roomReach } from './place'
import type { PlaceSize } from './place'
import { gapsDoc } from './testkit'
import { itByTheClock } from '../../testing/time'

const SIZE: PlaceSize = { width: 160, depth: 80 }

interface ShapeIn {
  id: ID
  x: number
  z: number
  kind?: ShapeKind
  layer?: ID
  width?: number
  depth?: number
  label?: string
  rotation?: number
}

/** A document of boxes 160 by 80 in the classic shapes, where each says it stands. Snapping is on, the grid is 20. */
function layout(shapes: ShapeIn[], layers: ID[] = ['ground']): ArchDocument {
  const doc = createDocument('Places')
  doc.layers = layers.map((name, index) => createLayer(name, index, name))
  doc.groundLayerId = doc.layers[0].id
  for (const spec of shapes) {
    doc.nodes[spec.id] = createNode({
      id: spec.id,
      kind: spec.kind ?? 'roundedBox',
      layerId: spec.layer ?? doc.groundLayerId,
      x: spec.x,
      z: spec.z,
      label: spec.label ?? spec.id,
      size: { width: spec.width ?? 160, depth: spec.depth ?? 80 },
      ...(spec.rotation === undefined ? {} : { rotation: spec.rotation }),
    })
  }
  return doc
}

function rectAt(spot: Vec2, size: PlaceSize): Rect2 {
  return { minX: spot.x - size.width / 2, maxX: spot.x + size.width / 2, minZ: spot.z - size.depth / 2, maxZ: spot.z + size.depth / 2 }
}

/** How far apart two rectangles are; negative when they overlap, by how deep. */
function clearance(a: Rect2, b: Rect2): number {
  const dx = Math.max(b.minX - a.maxX, a.minX - b.maxX)
  const dz = Math.max(b.minZ - a.maxZ, a.minZ - b.maxZ)
  if (dx < 0 && dz < 0) return Math.max(dx, dz)
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0))
}

/**
 * The shapes of a layer that something placed at a spot would land on or come within `gap` of: their
 * footprints and the names under them exactly as the stage draws them (the samples' own measure), zones apart.
 */
function landsOn(doc: ArchDocument, spot: Vec2, size: PlaceSize, layerId: ID, gap = 0): ID[] {
  const rect = rectAt(spot, size)
  const hit: ID[] = []
  for (const node of Object.values(doc.nodes)) {
    if (node.layerId !== layerId || node.kind === 'zone') continue
    const other = occupiedRect(node)
    if (rect.minX - gap < other.maxX && rect.maxX + gap > other.minX && rect.minZ - gap < other.maxZ && rect.maxZ + gap > other.minZ) hit.push(node.id)
  }
  return hit
}

describe('placeBetween', () => {
  it('is the middle between two shapes when nothing is in the way', () => {
    const doc = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 480, z: 0 },
    ])
    expect(placeBetween(doc, 'a', 'b', SIZE)).toEqual({ x: 240, z: 0 })
    expect(placeBetween(doc, 'b', 'a', SIZE)).toEqual({ x: 240, z: 0 })
    // On a slant too.
    const slant = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 400, z: 400 },
    ])
    expect(placeBetween(slant, 'a', 'b', SIZE)).toEqual({ x: 200, z: 200 })
  })

  it('goes 160 to the north of the middle when the two shapes leave no room there', () => {
    const doc = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 240, z: 0 },
    ])
    expect(placeBetween(doc, 'a', 'b', SIZE)).toEqual({ x: 120, z: -PLACE_NORTH })
    expect(landsOn(doc, { x: 120, z: 0 }, SIZE, 'ground')).toEqual(['a', 'b'])
  })

  it('counts a shape within 24 units of the middle as in the way, and one further off as not', () => {
    // The new shape at (240, 0) reaches z = 40; a shape whose north edge is at 63 is 23 away, at 64 it is 24 away.
    const near = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 480, z: 0 },
      { id: 'c', x: 240, z: 103 },
    ])
    expect(placeBetween(near, 'a', 'b', SIZE)).toEqual({ x: 240, z: -PLACE_NORTH })
    const clear = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 480, z: 0 },
      { id: 'c', x: 240, z: 104 },
    ])
    expect(placeBetween(clear, 'a', 'b', SIZE)).toEqual({ x: 240, z: 0 })
    expect(PLACE_GAP).toBe(24)
  })

  it('steps on by 40 from the spot to the north until it is free', () => {
    const doc = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 240, z: 0 },
      { id: 'north', x: 120, z: -160 },
    ])
    const spot = placeBetween(doc, 'a', 'b', SIZE)
    expect(landsOn(doc, spot, SIZE, 'ground', PLACE_GAP - 0.001)).toEqual([])
    expect(Math.abs((spot.x - 120) % PLACE_STEP)).toBe(0)
    expect(Math.abs((spot.z + 160) % PLACE_STEP)).toBe(0)
    // The nearest free spot to the one asked for: straight north of the shape that is there, clear of the line below.
    expect(spot).toEqual({ x: 120, z: -280 })
  })

  it('snaps to the grid when snapping is on, and not when it is off', () => {
    const doc = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 490, z: 10 },
    ])
    expect(placeBetween(doc, 'a', 'b', SIZE)).toEqual({ x: 240, z: 0 })
    doc.settings.gridSize = 50
    expect(placeBetween(doc, 'a', 'b', SIZE)).toEqual({ x: 250, z: 0 })
    doc.settings.snapToGrid = false
    expect(placeBetween(doc, 'a', 'b', SIZE)).toEqual({ x: 245, z: 5 })
    // Stepping on stays on the grid too, whatever the grid is.
    const tight = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 240, z: 0 },
      { id: 'north', x: 120, z: -160 },
    ])
    tight.settings.gridSize = 25
    const spot = placeBetween(tight, 'a', 'b', SIZE)
    expect(Math.abs(spot.x % 25)).toBe(0)
    expect(Math.abs(spot.z % 25)).toBe(0)
    expect(landsOn(tight, spot, SIZE, 'ground', PLACE_GAP - 0.001)).toEqual([])
  })

  it('takes a zone and the shapes of other layers as not in the way', () => {
    const doc = layout(
      [
        { id: 'a', x: 0, z: 0 },
        { id: 'b', x: 480, z: 0 },
        { id: 'zone', kind: 'zone', x: 240, z: 0, width: 900, depth: 500 },
        { id: 'above', x: 240, z: 0, layer: 'top' },
      ],
      ['ground', 'top'],
    )
    expect(placeBetween(doc, 'a', 'b', SIZE)).toEqual({ x: 240, z: 0 })
    // Placed on the other layer, what stands there is in the way.
    expect(placeBetween(doc, 'a', 'b', SIZE, 'top')).toEqual({ x: 240, z: -PLACE_NORTH })
  })

  it('answers for shapes that are gone', () => {
    const doc = layout([{ id: 'a', x: 100, z: 100 }])
    expect(landsOn(doc, placeBetween(doc, 'a', 'gone', SIZE), SIZE, 'ground')).toEqual([])
    expect(placeBetween(createDocument('Empty'), 'x', 'y', SIZE)).toEqual({ x: 0, z: 0 })
    expect(landsOn(doc, placeBetween(doc, 'constructor', 'toString', SIZE), SIZE, 'ground')).toEqual([])
  })
})

describe('placeBeside', () => {
  it('is 240 away on the named side when that is free: n is up the screen', () => {
    const doc = layout([{ id: 'a', x: 100, z: 60 }])
    expect(PLACE_BESIDE).toBe(240)
    expect(placeBeside(doc, 'a', 'n', SIZE)).toEqual({ x: 100, z: -180 })
    expect(placeBeside(doc, 'a', 's', SIZE)).toEqual({ x: 100, z: 300 })
    expect(placeBeside(doc, 'a', 'e', SIZE)).toEqual({ x: 340, z: 60 })
    expect(placeBeside(doc, 'a', 'w', SIZE)).toEqual({ x: -140, z: 60 })
  })

  it('steps on by 40 to the nearest free spot when that one is taken', () => {
    const doc = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'east', x: 240, z: 0 },
    ])
    const spot = placeBeside(doc, 'a', 'e', SIZE)
    expect(landsOn(doc, spot, SIZE, 'ground', PLACE_GAP - 0.001)).toEqual([])
    // South of the shape that is there: the first free spot going round from the east.
    expect(spot).toEqual({ x: 240, z: 120 })
    // A shape that is large itself: 240 from its centre is still on it, and the search steps off it.
    const wide = layout([{ id: 'a', x: 0, z: 0, width: 600, depth: 300 }])
    for (const side of ['n', 's', 'e', 'w'] as const) {
      expect(landsOn(wide, placeBeside(wide, 'a', side, SIZE), SIZE, 'ground', PLACE_GAP - 0.001), side).toEqual([])
    }
  })

  it('keeps clear of the name under a shape', () => {
    // A person's name hangs under it: four lines of it here.
    const doc = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'person', kind: 'person', x: 0, z: 150, width: 80, depth: 80, label: 'The person who approves every\nsingle release of the product\nbefore anybody sees it' },
    ])
    const person = doc.nodes.person
    const real = occupiedRect(person)
    const guessed = roomOf(person)
    expect(real.maxZ).toBeGreaterThan(person.position.z + 40 + 8)
    // The room kept for it is at least what the stage draws.
    expect(guessed.maxZ).toBeGreaterThanOrEqual(real.maxZ)
    expect(guessed.minX).toBeLessThanOrEqual(real.minX)
    expect(guessed.maxX).toBeGreaterThanOrEqual(real.maxX)
    const spot = placeBeside(doc, 'a', 's', SIZE)
    expect(landsOn(doc, spot, SIZE, 'ground')).toEqual([])
    // Whatever the name is made of: capitals, digits, a word longer than a line, another script, bold or not.
    const labels = ['PRODUCTION ISSUE IN THE WEST REGION', 'MMMMMMMMMMMMMMMMMMMMMMMMMMMMMM', 'Supercalifragilisticexpialidocious reviewer', '承認する人はここにいます、すべてのリリースを確認します', '2026 Q4 RELEASE 12 OF 48', 'il il il il il', 'One\nTwo\n\nFour', 'W'.repeat(60), 'W'.repeat(61), 'a well-' + 'W'.repeat(40) + '-known word', '승인하는사람은여기에있습니다 모든릴리스를확인합니다', 'RATE@99.95%&MORE#TAGS_HERE', '→'.repeat(24), 'Überprüfungsgeschäftsführerin']
    for (const label of labels) {
      for (const bold of [true, false]) {
        const named: typeof person = { ...person, label, style: { ...person.style, bold } }
        const drawn = occupiedRect(named)
        const kept = roomOf(named)
        expect(kept.maxZ, label).toBeGreaterThanOrEqual(drawn.maxZ)
        expect(kept.minX, label).toBeLessThanOrEqual(drawn.minX)
        expect(kept.maxX, label).toBeGreaterThanOrEqual(drawn.maxX)
        // The bound that measures no name reaches as far as the room at the least.
        const across = Math.max(named.position.x - kept.minX, kept.maxX - named.position.x)
        const along = Math.max(named.position.z - kept.minZ, kept.maxZ - named.position.z)
        expect(roomReach(named), label).toBeGreaterThanOrEqual(Math.hypot(across, along))
      }
    }
    // A shape whose name is on its face takes its footprint and no more.
    expect(roomOf(doc.nodes.a)).toEqual({ minX: -80, maxX: 80, minZ: -40, maxZ: 40 })
  })

  it('keeps the name under the NEW shape clear too, when the caller says it has one', () => {
    // A person 80 by 80 with a name of two lines: the name hangs under it. A box's name is on its face.
    const person = createNode({ kind: 'person', layerId: 'ground', label: 'Human in\nthe loop', size: { width: 80, depth: 80 } })
    const size = placeSizeOf(person)
    expect(size.width).toBe(80)
    expect(size.depth).toBe(80)
    const name = size.name
    if (!name) throw new Error('a person has its name under it')
    // What is kept for it is what `roomOf` keeps for a shape that is there, and at least what the stage draws.
    const room = roomOf({ ...person, position: { x: 0, z: 0 } })
    expect(room).toEqual({ minX: -Math.max(80, name.width) / 2, maxX: Math.max(80, name.width) / 2, minZ: -40, maxZ: 40 + name.depth })
    const drawn = occupiedRect({ ...person, position: { x: 0, z: 0 } })
    expect(drawn.maxZ).toBeGreaterThan(40)
    expect(40 + name.depth).toBeGreaterThanOrEqual(drawn.maxZ)
    expect(placeSizeOf(createNode({ kind: 'roundedBox', layerId: 'ground', label: 'Reviewer' }))).toEqual({ width: 160, depth: 80 })
    expect(placeSizeOf(createNode({ kind: 'person', layerId: 'ground', label: '  ' })).name).toBeUndefined()

    // A shape whose north edge is 24 south of the new footprint: clear of the footprint, under the new name.
    const below = (gap: number): ArchDocument => {
      const doc = layout([
        { id: 'a', x: 0, z: 0 },
        { id: 'south', x: 240, z: 40 + gap + 40 },
      ])
      doc.settings.snapToGrid = false
      return doc
    }
    const footprint: PlaceSize = { width: 80, depth: 80 }
    const tight = below(PLACE_GAP)
    // By the footprint alone the spot 240 to the east is free, and the name of the new shape lands on the shape south of it.
    expect(placeBeside(tight, 'a', 'e', footprint)).toEqual({ x: 240, z: 0 })
    const there = occupiedRect({ ...person, position: { x: 240, z: 0 } })
    expect(there.maxZ).toBeGreaterThan(occupiedRect(tight.nodes.south).minZ)
    // With its name it steps on, and neither it nor its name is on anything.
    const spot = placeBeside(tight, 'a', 'e', size)
    expect(spot).not.toEqual({ x: 240, z: 0 })
    const made = occupiedRect({ ...person, position: spot })
    for (const other of Object.values(tight.nodes)) {
      const rect = occupiedRect(other)
      expect(made.minX < rect.maxX && made.maxX > rect.minX && made.minZ < rect.maxZ && made.maxZ > rect.minZ, other.id).toBe(false)
    }
    // The name is kept as clear as the footprint: a shape 24 south of the name is not in the way, one 23 south of it is.
    const exact: PlaceSize = { width: 80, depth: 80, name: { width: 60, depth: 30 } }
    expect(placeBeside(below(30 + PLACE_GAP), 'a', 'e', exact)).toEqual({ x: 240, z: 0 })
    expect(placeBeside(below(30 + PLACE_GAP - 1), 'a', 'e', exact)).not.toEqual({ x: 240, z: 0 })
    // Between two shapes as beside one.
    const wide = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 480, z: 0 },
      { id: 'south', x: 240, z: 40 + PLACE_GAP + 40 },
    ])
    expect(placeBetween(wide, 'a', 'b', footprint)).toEqual({ x: 240, z: 0 })
    expect(placeBetween(wide, 'a', 'b', size)).toEqual({ x: 240, z: -PLACE_NORTH })
    // A name wider than its shape is kept clear to the west and east as well.
    const narrow: PlaceSize = { width: 40, depth: 80, name: { width: 140, depth: 30 } }
    const beside = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'east', x: 240 + 20 + PLACE_GAP + 80 + 10, z: 0 },
    ])
    beside.settings.snapToGrid = false
    expect(placeBeside(beside, 'a', 'e', { width: 40, depth: 80 })).toEqual({ x: 240, z: 0 })
    expect(placeBeside(beside, 'a', 'e', narrow)).not.toEqual({ x: 240, z: 0 })
    // A name block of no depth is no name.
    expect(placeBeside(tight, 'a', 'e', { ...footprint, name: { width: 500, depth: 0 } })).toEqual({ x: 240, z: 0 })
  })

  it('takes the room of a turned shape as the box around it', () => {
    const doc = layout([{ id: 'a', x: 0, z: 0, width: 200, depth: 40, rotation: 90 }])
    const room = roomOf(doc.nodes.a)
    expect(room.minX).toBeCloseTo(-20)
    expect(room.maxX).toBeCloseTo(20)
    expect(room.minZ).toBeCloseTo(-100)
    expect(room.maxZ).toBeCloseTo(100)
  })

  it('lays the name under a turned shape level, under the shape as it stands', () => {
    const upright = layout([{ id: 'a', kind: 'person', label: 'Customer', x: 0, z: 0, width: 200, depth: 40 }]).nodes.a
    const name = roomOf(upright).maxZ - 20
    expect(name).toBeGreaterThan(0)
    const room = roomOf({ ...upright, rotation: 90 })
    // Turned a quarter the shape stands 40 wide and 200 deep, and its name hangs under that.
    expect(room.minZ).toBeCloseTo(-100)
    expect(room.maxZ).toBeCloseTo(100 + name)
    expect(room.minX).toBeLessThanOrEqual(-20)
    expect(room.maxX).toBeCloseTo(-room.minX)
  })

  it('answers for a shape that is gone, and for an empty diagram', () => {
    expect(placeBeside(createDocument('Empty'), 'gone', 'e', SIZE)).toEqual({ x: 240, z: 0 })
  })
})

describe('on a crowded layer', () => {
  /** Shapes 200 apart both ways with a few holes: no spot beside any of them is free where it is asked for. */
  function crowded(): ArchDocument {
    const shapes: ShapeIn[] = []
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        if ((r * 7 + c * 3) % 11 === 0) continue
        shapes.push({ id: `s${r}_${c}`, x: c * 200, z: r * 120, kind: (r + c) % 4 === 0 ? 'person' : 'roundedBox', width: (r + c) % 4 === 0 ? 80 : 160, label: `Shape ${r} ${c}\nwith a long name` })
      }
    }
    return layout(shapes)
  }

  it('never lands on a shape or on its name, beside one or between two', () => {
    const doc = crowded()
    const nodes = Object.values(doc.nodes)
    let placed = 0
    for (const node of nodes) {
      for (const side of ['n', 's', 'e', 'w'] as const) {
        const spot = placeBeside(doc, node.id, side, SIZE)
        expect(landsOn(doc, spot, SIZE, 'ground'), `${side} of ${node.id}`).toEqual([])
        placed += 1
      }
    }
    for (let i = 0; i + 1 < nodes.length; i++) {
      const spot = placeBetween(doc, nodes[i].id, nodes[i + 1].id, SIZE)
      expect(landsOn(doc, spot, SIZE, 'ground'), `between ${nodes[i].id} and ${nodes[i + 1].id}`).toEqual([])
      placed += 1
    }
    expect(placed).toBeGreaterThan(400)
  })

  it('goes east of everything when there is no room within reach', () => {
    const doc = layout([
      { id: 'a', x: 0, z: 0 },
      { id: 'slab', x: 0, z: 0, width: 6000, depth: 6000 },
    ])
    for (const spot of [placeBeside(doc, 'a', 'n', SIZE), placeBetween(doc, 'a', 'slab', SIZE)]) {
      expect(landsOn(doc, spot, SIZE, 'ground', PLACE_GAP - 0.001)).toEqual([])
      expect(spot.x).toBeGreaterThan(3000)
      expect(Math.abs(spot.x % 20)).toBe(0)
    }
  })

  itByTheClock('answers in well under a millisecond among a hundred shapes', () => {
    const doc = crowded()
    const ids = Object.keys(doc.nodes)
    const timed = (run: () => unknown): number => {
      for (let i = 0; i < 20; i++) run()
      const times: number[] = []
      for (let i = 0; i < 60; i++) {
        const before = performance.now()
        run()
        times.push(performance.now() - before)
      }
      return times.sort((a, b) => a - b)[30]
    }
    const beside = timed(() => placeBeside(doc, ids[40], 'e', SIZE))
    const between = timed(() => placeBetween(doc, ids[40], ids[41], SIZE))
    console.info(`placing among ${ids.length} shapes, milliseconds: placeBeside ${beside.toFixed(4)}; placeBetween ${between.toFixed(4)}`)
    expect(beside).toBeLessThan(0.5)
    expect(between).toBeLessThan(0.5)
  })
})

describe('on the examples', () => {
  /** Every spot a fix could ask for: beside each shape on each side, and between the two ends of each connector. */
  function everySpot(doc: ArchDocument, size: PlaceSize): Array<{ what: string; layer: ID; spot: Vec2 }> {
    const out: Array<{ what: string; layer: ID; spot: Vec2 }> = []
    const named = (node: NodeItem): string => node.label.replace(/\s+/g, ' ')
    for (const node of Object.values(doc.nodes)) {
      if (node.kind === 'zone') continue
      for (const side of ['n', 's', 'e', 'w'] as const) out.push({ what: `${side} of ${named(node)}`, layer: node.layerId, spot: placeBeside(doc, node.id, side, size) })
    }
    for (const edge of Object.values(doc.edges)) {
      const a = doc.nodes[edge.source.nodeId]
      const b = doc.nodes[edge.target.nodeId]
      if (a && b) out.push({ what: `between ${named(a)} and ${named(b)}`, layer: a.layerId, spot: placeBetween(doc, a.id, b.id, size) })
    }
    return out
  }

  it('nothing lands on a shape or its name on "AI software factory", in every shape theme', () => {
    const themes = shapeThemes().map((theme) => theme.id)
    expect(themes.length).toBeGreaterThan(1)
    const report: string[] = []
    for (const theme of themes) {
      const doc = loadSample('ai-software-factory', theme)
      if (!doc) throw new Error('the example is gone')
      // A person as the reviewer of the walk, and a wide picture.
      for (const size of [{ width: 90, depth: 90 }, { width: 200, depth: 140 }]) {
        const spots = everySpot(doc, size)
        const bad = spots.filter(({ spot, layer }) => landsOn(doc, spot, size, layer).length > 0).map(({ what, spot, layer }) => `${what}: on ${landsOn(doc, spot, size, layer).join(', ')}`)
        expect(bad, `${theme}, ${size.width} by ${size.depth}`).toEqual([])
        for (const { spot } of spots) {
          expect(Math.abs(spot.x % doc.settings.gridSize)).toBe(0)
          expect(Math.abs(spot.z % doc.settings.gridSize)).toBe(0)
        }
        report.push(`${theme} ${size.width}x${size.depth}: ${spots.length} spots`)
      }
    }
    console.info(`placing on AI software factory: ${report.join('; ')}`)
  })

  it('what a fix adds touches nothing with its own name either, on "AI software factory" in every shape theme', () => {
    const themes = shapeThemes().map((theme) => theme.id)
    expect(themes.length).toBeGreaterThan(1)
    // The shapes the fixes of 7.1 add, as their theme draws them: in the four artwork themes the name hangs under each.
    const adds = ['reviewer', 'reviewer-agent', 'ci-fixer-agent', 'human-in-the-loop', 'chat-message', 'risk-router', 'traces', 'budget', 'llm-gateway', 'join']
    const report: string[] = []
    let named = 0
    for (const theme of themes) {
      const doc = loadSample('ai-software-factory', theme)
      if (!doc) throw new Error('the example is gone')
      let spots = 0
      let moved = 0
      let touching = 0
      let least = Infinity
      for (const concept of adds) {
        const made = createNode({ concept, theme, layerId: doc.groundLayerId })
        const size = placeSizeOf(made)
        if (size.name) named += 1
        const alone = everySpot(doc, { width: size.width, depth: size.depth })
        everySpot(doc, size).forEach(({ what, layer, spot }, place) => {
          spots += 1
          if (spot.x !== alone[place].spot.x || spot.z !== alone[place].spot.z) moved += 1
          expect(Math.abs(spot.x % doc.settings.gridSize)).toBe(0)
          expect(Math.abs(spot.z % doc.settings.gridSize)).toBe(0)
          // The new shape and the one placed by its footprint alone, each as the stage would draw it there.
          const room = occupiedRect({ ...made, position: spot })
          const before = occupiedRect({ ...made, position: alone[place].spot })
          let wasTouching = false
          for (const node of Object.values(doc.nodes)) {
            if (node.layerId !== layer || node.kind === 'zone') continue
            const other = occupiedRect(node)
            const clear = clearance(room, other)
            least = Math.min(least, clear)
            if (clear < PLACE_GAP) expect.soft(clear, `${theme}: a new ${concept} ${what} is too near ${node.label.replace(/\s+/g, ' ')}`).toBeGreaterThanOrEqual(PLACE_GAP)
            if (clearance(before, other) < 0) wasTouching = true
          }
          if (wasTouching) touching += 1
        })
      }
      report.push(`${theme}: ${spots} spots, least clearance ${least.toFixed(1)}; by the footprint alone ${touching} had the new name on a neighbour; ${moved} spots moved`)
    }
    // The artwork themes hang the name under the shape: without that the test would hold nothing.
    expect(named).toBeGreaterThan(adds.length)
    console.info(`placing what a fix adds, with its name: ${report.join(' | ')}`)
  })

  it('nothing lands on a shape or its name on the walk, where the reviewer and the CI fixer go', () => {
    const doc = gapsDoc()
    const person = { width: 90, depth: 90 }
    for (const { what, spot, layer } of everySpot(doc, person)) expect(landsOn(doc, spot, person, layer), what).toEqual([])
    // The reviewer of the walk goes between Evals and Deploy pipeline, which stand too close for it: north of the middle.
    const reviewer = placeBetween(doc, 'evals', 'deploy', person)
    expect(reviewer.x).toBe((doc.nodes.evals.position.x + doc.nodes.deploy.position.x) / 2)
    expect(reviewer.z).toBeLessThan(doc.nodes.evals.position.z)
    // The CI fixer goes south of Unit tests.
    const fixer = placeBeside(doc, 'unit', 's', { width: 160, depth: 100 })
    expect(fixer).toEqual({ x: doc.nodes.unit.position.x, z: doc.nodes.unit.position.z + PLACE_BESIDE })
  })
})

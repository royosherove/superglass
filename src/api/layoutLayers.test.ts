import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { footprintBounds } from '../model/geometry'
import type { ArchDocument, NodeItem } from '../model/types'
import { SAMPLES, loadSample } from '../samples'
import { arrangedLeaves } from './arrangedLeaves'
import { layoutDiagram } from './layout'
import { applyOps, createFromOps } from './ops'
import type { Op } from './ops'

const DRAWINGS = ['five-over-five', 'three-layers', 'eight-over-eight', 'tied-people'] as const
type Drawing = (typeof DRAWINGS)[number]

/** A drawing of several layers as its operations make it, before anyone arranges it. */
function made(name: Drawing, more: Op[] = []): ArchDocument {
  const ops = JSON.parse(readFileSync(new URL(`./testing/layout/${name}.ops.json`, import.meta.url), 'utf8')) as Op[]
  return createFromOps(name, [...ops, ...more]).doc
}

/** The drawing arranged once: every layer, left to right, unless `how` says otherwise. */
/** Arranged with the usual gaps, which are written: a layout leaves more room of its own where these leave a drawing crowded in 3D (./roomIn3d.test.ts). */
function arranged(doc: ArchDocument, how: Partial<Extract<Op, { op: 'layout' }>> = {}): ArchDocument {
  return applyOps(doc, [{ op: 'layout', force: true, spacing: { rank: 120, node: 60 }, ...how }]).doc
}

function shape(doc: ArchDocument, label: string): NodeItem {
  const node = Object.values(doc.nodes).find((n) => n.label === label)
  if (!node) throw new Error(`no shape "${label}"`)
  return node
}

/** Where every shape stands, by its name: [x, z]. */
function places(doc: ArchDocument): Record<string, [number, number]> {
  return Object.fromEntries(Object.values(doc.nodes).map((n) => [n.label, [n.position.x, n.position.z]]))
}

/** How far each shape stands from its partner on the other layer, along the flow (`x` when it runs left to right). */
function off(doc: ArchDocument, pairs: ReadonlyArray<readonly [string, string]>, along: 'x' | 'z' = 'x'): number[] {
  return pairs.map(([label, partner]) => shape(doc, label).position[along] - shape(doc, partner).position[along])
}

/** How many rows (or, with `x`, columns) the named shapes stand in. */
function rows(doc: ArchDocument, labels: readonly string[], across: 'x' | 'z' = 'z'): number {
  return new Set(labels.map((label) => shape(doc, label).position[across])).size
}

/** Pairs of shapes that lie on each other when the flat view lays the layers over each other. */
function onEachOther(doc: ArchDocument): string[] {
  const nodes = Object.values(doc.nodes).filter((n) => n.kind !== 'zone')
  const out: string[] = []
  nodes.forEach((a, i) => {
    for (const b of nodes.slice(i + 1)) {
      const [ra, rb] = [footprintBounds(a), footprintBounds(b)]
      if (ra.minX < rb.maxX && ra.maxX > rb.minX && ra.minZ < rb.maxZ && ra.maxZ > rb.minZ) out.push(`${a.label} / ${b.label}`)
    }
  })
  return out
}

const STEPS = ['1 Intake', '2 Plan', '3 Draft', '4 Review', '5 Test', '6 Stage', '7 Approve', '8 Ship']
const PEOPLE = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hana']
const overSteps = (count: number): Array<[string, string]> => PEOPLE.slice(0, count).map((person, i) => [person, STEPS[i]])

const stepNames = (count: number): string[] => Array.from({ length: count }, (_, i) => `Step ${i + 1}`)

/** A chain of `count` steps on a layer "Steps", under a layer "People" with nobody on it yet. */
function chainUnderPeople(count: number): Op[] {
  const names = stepNames(count)
  return [
    { op: 'addLayer', name: 'People' },
    { op: 'addLayer', name: 'Steps', where: 'below' },
    ...names.map((label): Op => ({ op: 'addShape', kind: 'roundedBox', label, layer: 'Steps' })),
    ...names.slice(1).map((label, i): Op => ({ op: 'connect', from: names[i], to: label })),
  ]
}

/** Such a chain with Ana on the layer over it, connected to its fifth step. */
function chainUnderAna(count: number, ana: { locked?: boolean } = {}): Op[] {
  return [...chainUnderPeople(count), { op: 'addShape', concept: 'person', label: 'Ana', layer: 'People', ...ana }, { op: 'connect', from: 'Ana', to: 'Step 5' }]
}

describe('layout of several layers', () => {
  it('arranges five people over five steps as before, place for place', () => {
    expect(places(arranged(made('five-over-five')))).toEqual({
      '1 Intake': [-40, 120],
      '2 Plan': [200, 120],
      '3 Draft': [440, 120],
      '4 Review': [680, 120],
      '5 Test': [920, 120],
      Ana: [-40, -100],
      Ben: [200, -100],
      Cy: [440, -100],
      Dee: [680, -100],
      Eli: [920, -100],
    })
  })

  it('puts a person or a store with a place to itself straight over or under its service, on three layers', () => {
    const doc = arranged(made('three-layers'))
    expect(places(doc)).toEqual({
      Gateway: [180, 0],
      Orders: [400, 0],
      Payments: [620, -80],
      Notify: [840, -80],
      Stock: [620, 80],
      Ana: [40, -320],
      Ben: [220, -320],
      Cy: [400, -320],
      Dee: [620, -320],
      'Orders DB': [440, 320],
      Ledger: [800, 320],
      'Stock DB': [620, 320],
    })
    // Ana and Ben share the gateway: they stand side by side and move aside together, only as far as Cy needs.
    expect(off(doc, [['Ana', 'Gateway'], ['Ben', 'Gateway'], ['Cy', 'Orders'], ['Dee', 'Payments']])).toEqual([-140, 40, 0, 0])
    // Payments and Stock stand at one place along the flow, so one store alone can stand under them: the store of Stock,
    // which stands nearer, or its connector would cross that of the ledger. The store of two services stands between them.
    expect(off(doc, [['Orders DB', 'Orders'], ['Orders DB', 'Stock'], ['Ledger', 'Payments'], ['Stock DB', 'Stock']])).toEqual([40, -180, 180, 0])
    expect(rows(doc, PEOPLE.slice(0, 4))).toBe(1)
    expect(rows(doc, ['Orders DB', 'Ledger', 'Stock DB'])).toBe(1)
    // People with a service of their own stand level with it when the flow runs down too. The stores there take the order whose
    // connectors cross least, which moves them aside by one place more.
    const down = arranged(made('three-layers'), { direction: 'down' })
    expect(off(down, [['Cy', 'Orders'], ['Dee', 'Payments']], 'z')).toEqual([0, 0])
  })

  it('moves people who share a service aside together for a neighbour with a service of their own', () => {
    const sharing = ['Ana', 'Ben', 'Cy']
    const doc = arranged(
      createFromOps('Shared', [
        { op: 'addLayer', name: 'People' },
        { op: 'addLayer', name: 'Services', where: 'below' },
        { op: 'addShape', concept: 'service', label: 'Gateway', layer: 'Services' },
        { op: 'addShape', concept: 'service', label: 'Orders', layer: 'Services' },
        { op: 'connect', from: 'Gateway', to: 'Orders' },
        ...[...sharing, 'Dee'].map((label): Op => ({ op: 'addShape', concept: 'person', label, layer: 'People' })),
        ...sharing.map((label): Op => ({ op: 'connect', from: label, to: 'Gateway' })),
        { op: 'connect', from: 'Dee', to: 'Orders' },
      ]).doc,
    )
    // Dee stands straight over Orders; the three who share the gateway stand side by side, moved over for Dee.
    expect(off(doc, [['Ana', 'Gateway'], ['Ben', 'Gateway'], ['Cy', 'Gateway'], ['Dee', 'Orders']])).toEqual([-320, -140, 40, 0])
    expect(rows(doc, [...sharing, 'Dee'])).toBe(1)
  })

  it('sets people who all share one step around it as before, with nobody beside them to make room for', () => {
    const around = (count: number): number[] => {
      const people = PEOPLE.slice(0, count)
      const doc = arranged(
        createFromOps('Around', [
          ...chainUnderPeople(2),
          ...people.map((label): Op => ({ op: 'addShape', concept: 'person', label, layer: 'People' })),
          ...people.map((label): Op => ({ op: 'connect', from: label, to: 'Step 1' })),
        ]).doc,
      )
      return off(doc, people.map((label) => [label, 'Step 1']))
    }
    expect(around(4)).toEqual([-280, -100, 80, 260])
    expect(around(5)).toEqual([-360, -180, 0, 180, 360])
  })

  it.each(DRAWINGS)('gives the same places every time, moves nothing when arranged again and lays nothing on anything: %s', (name) => {
    // With the usual gaps written, and with the room that the layout leaves by itself for the 3D view.
    for (const how of [{}, { spacing: undefined }]) {
      const doc = arranged(made(name), how)
      expect(places(arranged(made(name), how))).toEqual(places(doc))
      expect(places(arranged(doc, how))).toEqual(places(doc))
      expect(onEachOther(doc)).toEqual([])
    }
  })
})

describe('a long chain that shapes of another layer connect to', () => {
  it('keeps a chain of eight in one row where the people of another layer connect to its steps', () => {
    const doc = arranged(made('eight-over-eight'))
    expect(rows(doc, STEPS)).toBe(1)
    const along = STEPS.map((label) => shape(doc, label).position.x)
    expect([...along].sort((a, b) => a - b)).toEqual(along)
    // Each person stands straight over their step.
    expect(off(doc, overSteps(8))).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
  })

  it('runs such a chain down one column, each person level with their step', () => {
    const doc = arranged(made('eight-over-eight'), { direction: 'down' })
    expect(rows(doc, STEPS, 'x')).toBe(1)
    expect(off(doc, overSteps(8), 'z')).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
  })

  it('keeps a chain of twelve in one row for one shape of another layer, and folds a chain of thirteen', () => {
    const twelve = arranged(createFromOps('Twelve', chainUnderAna(12)).doc)
    expect(rows(twelve, stepNames(12))).toBe(1)
    expect(off(twelve, [['Ana', 'Step 5']])).toEqual([0])
    // Nobody follows a row of thirteen: it folds into three, whoever is connected to it.
    expect(rows(arranged(createFromOps('Thirteen', chainUnderAna(13)).doc), stepNames(13))).toBe(3)
  })

  it('keeps such a chain in one row when its layer alone is arranged, and moves nobody on the other layer', () => {
    const before = made('eight-over-eight')
    const doc = arranged(before, { layer: 'Steps' })
    expect(rows(doc, STEPS)).toBe(1)
    for (const person of PEOPLE) expect(shape(doc, person).position, person).toEqual(shape(before, person).position)
  })

  it('keeps such a chain in one row for a locked shape of another layer, which stays where it is', () => {
    const before = createFromOps('Locked', chainUnderAna(8, { locked: true })).doc
    const doc = arranged(before)
    expect(rows(doc, stepNames(8))).toBe(1)
    expect(shape(doc, 'Ana').position).toEqual(shape(before, 'Ana').position)
  })

  it('asks the same of a chain inside a zone', () => {
    const zone: Op = { op: 'addShape', kind: 'zone', label: 'Line', layer: 'Steps', position: { x: 440, z: 60 }, size: { width: 1200, depth: 500 } }
    const inZone = (ops: Op[]): ArchDocument => {
      const doc = arranged(createFromOps('Zone', [...ops, zone]).doc)
      const around = footprintBounds(shape(doc, 'Line'))
      for (const label of stepNames(8)) {
        const { x, z } = shape(doc, label).position
        expect(x > around.minX && x < around.maxX && z > around.minZ && z < around.maxZ, label).toBe(true)
      }
      return doc
    }
    expect(rows(inZone(chainUnderAna(8)), stepNames(8))).toBe(1)
    // With no connector from Ana the chain in the zone folds, as a chain by itself does.
    expect(rows(inZone(chainUnderAna(8).slice(0, -1)), stepNames(8))).toBe(2)
  })
})

describe('shapes of a following layer that are also connected to each other', () => {
  it('puts each person over their own step, and a person with no step in a row of their own', () => {
    const doc = arranged(made('tied-people'))
    expect(off(doc, overSteps(5))).toEqual([0, 0, 0, 0, 0])
    expect(rows(doc, PEOPLE.slice(0, 5))).toBe(1)
    // Flo hands to Ana and has no step: they stand between the other people and the steps.
    expect(shape(doc, 'Flo').position.z).toBeGreaterThan(shape(doc, 'Ana').position.z)
    expect(shape(doc, 'Flo').position.z).toBeLessThan(shape(doc, '1 Intake').position.z)
  })

  it('carries two of those people who are a group of shapes as one: they stand to each other as they stood, and stay a group', () => {
    const drawn = made('tied-people')
    for (const label of ['Ana', 'Cy']) shape(drawn, label).groupId = 'g1'
    const apart = (doc: ArchDocument): number[] => [shape(doc, 'Cy').position.x - shape(doc, 'Ana').position.x, shape(doc, 'Cy').position.z - shape(doc, 'Ana').position.z]
    const doc = arranged(drawn)
    expect(apart(doc)).toEqual(apart(drawn))
    expect(shape(doc, 'Ana').position).not.toEqual(shape(drawn, 'Ana').position)
    expect(['Ana', 'Ben', 'Cy'].map((label) => shape(doc, label).groupId)).toEqual(['g1', undefined, 'g1'])
  })

  it('puts each person level with their own step when the flow runs down', () => {
    expect(off(arranged(made('tied-people'), { direction: 'down' }), overSteps(5), 'z')).toEqual([0, 0, 0, 0, 0])
  })

  it('leaves a flow of a following layer whole when one of its shapes alone has a partner', () => {
    const crew = ['Lead', 'Dev', 'Tester', 'Ops']
    const doc = arranged(
      createFromOps('Crew', [
        ...chainUnderPeople(5),
        ...crew.map((label): Op => ({ op: 'addShape', concept: 'person', label, layer: 'People' })),
        ...crew.slice(1).map((label, i): Op => ({ op: 'connect', from: crew[i], to: label })),
        { op: 'connect', from: 'Lead', to: 'Step 3' },
      ]).doc,
    )
    // The crew keep their flow from the lead on, who alone stands over a step.
    expect(places(doc)).toEqual({
      'Step 1': [-160, 120],
      'Step 2': [120, 120],
      'Step 3': [400, 120],
      'Step 4': [680, 120],
      'Step 5': [960, 120],
      Lead: [400, -100],
      Dev: [620, -100],
      Tester: [840, -100],
      Ops: [1060, -100],
    })
  })

  it('moves a zone as one shape to the middle of the partners of its shapes, and the shapes inside keep their flow', () => {
    const person = (label: string, x: number): Op => ({ op: 'addShape', concept: 'person', label, layer: 'People', position: { x, z: -400 } })
    const doc = arranged(
      createFromOps('Team', [
        ...chainUnderPeople(5),
        { op: 'addShape', kind: 'zone', label: 'Team', layer: 'People', position: { x: 0, z: -400 }, size: { width: 500, depth: 300 } },
        person('Ana', -100),
        person('Ben', 100),
        person('Cy', 600),
        { op: 'connect', from: 'Ana', to: 'Ben' },
        { op: 'connect', from: 'Cy', to: 'Ana' },
        { op: 'connect', from: 'Ana', to: 'Step 1' },
        { op: 'connect', from: 'Ben', to: 'Step 3' },
        { op: 'connect', from: 'Cy', to: 'Step 5' },
      ]).doc,
    )
    // Cy, outside the zone, stands over their own step though they hand to Ana inside it.
    expect(off(doc, [['Cy', 'Step 5']])).toEqual([0])
    // Ana and Ben stay in their zone, Ana before Ben, around the middle of their two steps: as near as the
    // grid lets two shapes that stand an odd number of half cells apart.
    const team = footprintBounds(shape(doc, 'Team'))
    const [ana, ben] = [shape(doc, 'Ana').position.x, shape(doc, 'Ben').position.x]
    expect(team.minX < ana && ana < ben && ben < team.maxX).toBe(true)
    expect(Math.abs((ana + ben) / 2 - shape(doc, 'Step 2').position.x)).toBeLessThanOrEqual(10)
  })
})

describe('each shape over its own partner, only where that leaves no more to fix by hand', () => {
  it('keeps the flow of a following layer where nobody counts what the layout leaves', () => {
    const doc = made('tied-people')
    layoutDiagram(doc, { layerIds: doc.layers.map((layer) => layer.id), grid: doc.settings.gridSize })
    expect(off(doc, overSteps(5))).toEqual([540, -100, -160, 0, -420])
  })

  it.each(SAMPLES.map((sample) => sample.id))('leaves no more to fix by hand than keeping the flow of a following layer does: %s', (id) => {
    const doc = loadSample(id) as ArchDocument
    const said = applyOps(doc, [{ op: 'layout', force: true }]).results[0]
    // The same example arranged with no count handed over, so that every layer keeps its flow.
    const whole = structuredClone(doc)
    const { moved } = layoutDiagram(whole, { layerIds: whole.layers.map((layer) => layer.id), grid: whole.settings.gridSize })
    expect(said.op === 'layout' ? said.findings : undefined).toBeLessThanOrEqual(arrangedLeaves(whole, whole, null, moved).findings.length)
  })
})

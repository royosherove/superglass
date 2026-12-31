import { describe, expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import { AWS_CONCEPTS, CONCEPTS, conceptById, createDocument, createNode, SHIPPED_PACKS } from './defaults'
import { newSubDiagram } from './diagrams'
import { layTurn, NOTATION_ROLES, NOTATION_SHAPES, notationRole, NOTATIONS, notationTurns } from './notations'
import type { NotationAsk, NotationTurns } from './notations'
import { diagramsById } from './phases'
import { shapeThemeOf } from './themes'
import type { ArchDocument, ID, NodeItem, ShapeKind } from './types'
import { parseDocument, serializeDocument } from './validate'

/** The table of notations and the turn of a drawing by it (./notations.ts). */

type Made = Partial<Omit<NodeItem, 'id'>>

/** A drawing of these shapes, by their ids; a string is a ready-made shape. */
function drawing(shapes: Record<ID, string | Made>): ArchDocument {
  const doc = createDocument('Bakery')
  addTo(doc, doc.nodes, doc.groundLayerId, shapes)
  return doc
}
function addTo(doc: ArchDocument, nodes: Record<ID, NodeItem>, layerId: ID, shapes: Record<ID, string | Made>): void {
  for (const [id, said] of Object.entries(shapes)) {
    const made = typeof said === 'string' ? { concept: said } : said
    nodes[id] = { ...createNode({ id, layerId, theme: shapeThemeOf(doc), concept: made.concept, ...(made.kind && { kind: made.kind }) }), ...made }
  }
}
/** Lays every turn that the drawing takes, in place, and answers what was asked. */
function turn(doc: ArchDocument, ask: NotationAsk): NotationTurns {
  const found = notationTurns(doc, ask)
  const diagrams = diagramsById(doc)
  for (const one of found.turns) layTurn(shapeThemeOf(doc), diagrams.get(one.diagram)!.nodes[one.id], one)
  return found
}
const turned = (doc: ArchDocument, ...asks: NotationAsk[]): ArchDocument => {
  const copy = structuredClone(doc)
  for (const ask of asks) turn(copy, ask)
  return copy
}
const conceptsOf = (doc: ArchDocument): Record<ID, string | undefined> => Object.fromEntries(Object.values(doc.nodes).map(({ id, concept }) => [id, concept]))

describe('the table', () => {
  it('names a ready-made shape for each role in each notation', () => {
    for (const role of NOTATION_ROLES) for (const notation of NOTATIONS) expect(conceptById(NOTATION_SHAPES[role][notation]), `${role} in ${notation}`).toBeDefined()
  })

  it('gives each role this many of the shapes of the packs that are no notation themselves and of the services of AWS', () => {
    const notations = ['abstract', 'c4', 'incident', 'open-factory', 'threat']
    const own = [...SHIPPED_PACKS.filter((pack) => !notations.includes(pack.id)).flatMap((pack) => pack.shapes), ...AWS_CONCEPTS]
    const counts: Record<string, number> = {}
    for (const { id } of own) {
      const role = notationRole(id) ?? 'none'
      counts[role] = (counts[role] ?? 0) + 1
    }
    expect({ all: own.length, ...counts }).toEqual({ all: 821, app: 461, store: 100, outside: 88, queue: 23, boundary: 22, person: 10, none: 117 })
  })

  it('knows the role of a plain outline that has one, and guesses at no other', () => {
    const roles = (['person', 'actor', 'cylinder', 'pipe', 'zone', 'box', 'roundedBox', 'diamond', 'note'] satisfies ShapeKind[]).map((kind) => notationRole({ kind }))
    expect(roles).toEqual(['person', 'person', 'store', 'queue', 'boundary', undefined, undefined, undefined, undefined])
  })

  it('reads a shape that is drawn by hand as what it is, where two roles share it', () => {
    expect(['threat-external-entity', 'threat-data-store', 'threat-multi-process', 'c4-component', 'user'].map((concept) => notationRole(concept))).toEqual(['outside', 'store', 'app', 'app', 'person'])
  })
})

describe('a drawing in another notation', () => {
  const shop = { baker: 'user', till: 'service', recipes: 'database', orders: 'work-queue', bank: 'external', street: 'boundary', flour: 'storage' }

  it('has the shape of each role', () => {
    expect(conceptsOf(turned(drawing(shop), { to: 'c4' }))).toEqual({ baker: 'c4-person', till: 'c4-container', recipes: 'c4-database', orders: 'c4-queue', bank: 'c4-external-system', street: 'c4-boundary', flour: 'c4-database' })
    expect(conceptsOf(turned(drawing(shop), { to: 'threat' }))).toEqual({ baker: 'threat-external-entity', till: 'threat-process', recipes: 'threat-data-store', orders: 'threat-data-store', bank: 'threat-external-entity', street: 'threat-trust-boundary', flour: 'threat-data-store' })
    expect(conceptsOf(turned(drawing(shop), { to: 'plain' }))).toEqual({ baker: 'user', till: 'service', recipes: 'database', orders: 'queue', bank: 'external', street: 'boundary', flour: 'database' })
  })

  it('answers each turn with its role, and how many shapes are written so already', () => {
    const { turns, left, stand } = notationTurns(drawing({ till: 'service', recipes: 'cache', menu: 'c4-component' }), { to: 'plain' })
    expect(turns.map(({ id, role, concept }) => [id, role, concept])).toEqual([['recipes', 'store', 'database'], ['menu', 'app', 'service']])
    expect(left).toEqual([])
    expect(stand).toBe(1)
  })

  it('writes an app by the level that it stands on, and by whether a diagram opens inside it', () => {
    const doc = drawing({ shop: { concept: 'service', explodesTo: 'g1' }, van: 'service' })
    doc.diagrams = {}
    for (const [id, shapes] of Object.entries({ g1: { oven: { concept: 'service', explodesTo: 'g2' }, till: 'service' }, g2: { dough: { concept: 'service', explodesTo: 'g1' }, heat: 'service' } } as Record<ID, Record<ID, string | Made>>)) {
      const inner = newSubDiagram(id, id)
      addTo(doc, inner.nodes, inner.groundLayerId, shapes)
      doc.diagrams[id] = inner
    }
    const said = (to: 'c4' | 'threat') => Object.fromEntries(notationTurns(doc, { to }).turns.map(({ id, concept }) => [id, concept]))
    expect(said('c4')).toEqual({ shop: 'c4-software-system', van: 'c4-container', oven: 'c4-container', till: 'c4-container', dough: 'c4-container', heat: 'c4-component' })
    expect(said('threat')).toEqual({ shop: 'threat-multi-process', van: 'threat-process', oven: 'threat-multi-process', till: 'threat-process', dough: 'threat-multi-process', heat: 'threat-process' })
    expect(notationTurns(doc, { to: 'c4', diagram: 'g2' }).turns.map(({ diagram, id }) => [diagram, id])).toEqual([['g2', 'dough'], ['g2', 'heat']])
    expect(notationTurns(doc, { to: 'c4', diagram: null }).turns.map(({ id }) => id)).toEqual(['shop', 'van'])
  })

  it('keeps a shape that is of the notation already', () => {
    const doc = drawing({ part: 'c4-component', host: 'c4-deployment-node' })
    expect(notationTurns(doc, { to: 'c4' })).toEqual({ turns: [], left: [], stand: 2 })
    expect(conceptsOf(turned(doc, { to: 'threat' }, { to: 'c4' }))).toEqual({ part: 'c4-component', host: 'c4-deployment-node' })
  })

  it('writes a shape in plain shapes as the one that it is like', () => {
    expect(conceptsOf(turned(drawing({ bake: 'aws-lambda' }), { to: 'plain' }))).toEqual({ bake: conceptById('aws-lambda')!.aws!.like })
  })

  it('changes nothing of the drawing while it is asked', () => {
    const doc = drawing(shop)
    const before = structuredClone(doc)
    notationTurns(doc, { to: 'threat' })
    expect(doc).toEqual(before)
  })
})

describe('what a turned shape keeps', () => {
  it('is its id, label, place, layer, turn, state, facts, data flow, lock and diagram, and each size and colour that somebody set', () => {
    const kept: Made = { label: 'Till', position: { x: 40, z: -60 }, lift: 20, rotation: 15, locked: true, state: 'built', factory: { takes: 9 }, sim: { role: 'source', rate: 3 }, explodesTo: 'g1' }
    const doc = drawing({ till: { concept: 'service', ...kept } })
    doc.nodes.till.size.width = 333
    doc.nodes.till.style.fill = '#123456'
    const till = turned(doc, { to: 'c4' }).nodes.till
    expect(till).toMatchObject({ id: 'till', concept: 'c4-software-system', was: 'service', ...kept, size: { width: 333 }, style: { fill: '#123456' } })
  })

  it('is the usual name of the shape that it was', () => {
    expect(turned(drawing({ till: 'database' }), { to: 'threat' }).nodes.till.label).toBe(conceptById('database')!.label)
  })
})

describe('the shapes that stay', () => {
  const why = (doc: ArchDocument, ask: NotationAsk) => Object.fromEntries(notationTurns(doc, ask).left.map((one) => [one.id, one.why]))

  it('are named with why: no partner, a figure of their own, no service of AWS, a pack that is away', () => {
    const doc = drawing({ nightly: 'schedule', paid: 'decision', box: { kind: 'box' }, till: { concept: 'service', kind: 'diamond' }, recipes: 'database', bake: 'aws-lambda', gone: { concept: 'c4-container', was: 'pack-shape-that-is-away' } })
    expect(why(doc, { to: 'c4' })).toEqual({ nightly: 'partner', paid: 'partner', box: 'partner', till: 'figure', gone: 'away' })
    expect(why(doc, { to: 'aws' })).toEqual({ nightly: 'partner', paid: 'partner', box: 'partner', till: 'figure', recipes: 'service', gone: 'away' })
    const after = turned(doc, { to: 'c4' })
    for (const id of ['nightly', 'paid', 'box', 'till']) expect(after.nodes[id]).toEqual(doc.nodes[id])
  })
})

describe('the words of a map', () => {
  it('go before the table, and are read by what a shape was', () => {
    const doc = drawing({ nightly: 'schedule', recipes: 'database', till: 'service' })
    const map = { schedule: 'c4-container', database: 'c4-external-system' }
    expect(conceptsOf(turned(doc, { to: 'c4', map }))).toEqual({ nightly: 'c4-container', recipes: 'c4-external-system', till: 'c4-container' })
    expect(conceptsOf(turned(doc, { to: 'threat' }, { to: 'c4', map }))).toEqual({ nightly: 'c4-container', recipes: 'c4-external-system', till: 'c4-container' })
  })

  it('say which service of AWS a shape is', () => {
    const doc = turned(drawing({ recipes: 'database', till: 'service' }), { to: 'aws', map: { database: 'aws-dynamodb' } })
    expect(doc.nodes.recipes).toMatchObject({ concept: 'aws-dynamodb', was: 'database' })
    expect(doc.nodes.till.concept).toBe('service')
  })

  it('are read by own keys alone, and one that names no shape is passed over', () => {
    const map = Object.create({ database: 'c4-queue' }) as Record<string, string>
    map.service = 'no-such-shape'
    expect(conceptsOf(turned(drawing({ recipes: 'database', till: 'service' }), { to: 'c4', map }))).toEqual({ recipes: 'c4-database', till: 'c4-container' })
  })
})

describe('the way back', () => {
  it('gives every ready-made shape and every outline back as it was made', () => {
    const made = [...CONCEPTS, ...AWS_CONCEPTS].map(({ id }) => id)
    const doc = drawing({ ...Object.fromEntries(made.map((id) => [id, id])), ...Object.fromEntries((['person', 'actor', 'cylinder', 'pipe', 'zone'] satisfies ShapeKind[]).map((kind) => [`plain ${kind}`, { kind }])) })
    const away = turned(doc, { to: 'c4' }, { to: 'threat' })
    expect(Object.values(away.nodes).filter(({ was }) => was !== undefined).length).toBeGreaterThan(500)
    const back = turned(away, { to: 'none' })
    expect(Object.keys(doc.nodes).filter((id) => JSON.stringify(sorted(back.nodes[id])) !== JSON.stringify(sorted(doc.nodes[id])))).toEqual([])
  })

  it('gives every example back as it was, through its file, and a turn from one notation to another is the turn of the example', () => {
    const others: string[] = []
    for (const { id } of SAMPLES) {
      const doc = loadSample(id) as ArchDocument
      const c4 = throughFile(turned(doc, { to: 'c4' }))
      const threat = throughFile(turned(c4, { to: 'threat' }))
      if (serializeDocument(threat) !== serializeDocument(turned(doc, { to: 'threat' }))) others.push(`${id}: threat`)
      if (serializeDocument(turned(threat, { to: 'none' })) !== serializeDocument(doc)) others.push(id)
    }
    expect(others).toEqual([])
  })

  it('gives a service of AWS back where the drawing is turned to AWS', () => {
    const doc = turned(drawing({ bake: 'aws-lambda' }), { to: 'c4' }, { to: 'aws' })
    expect(doc.nodes.bake.concept).toBe('aws-lambda')
    expect(doc.nodes.bake).not.toHaveProperty('was')
  })

  it('has nothing to do where no shape was turned', () => {
    expect(notationTurns(drawing({ till: 'service' }), { to: 'none' })).toEqual({ turns: [], left: [], stand: 1 })
  })
})

/** The same shape with its keys in one order. */
function sorted(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, one]) => [key, sorted(one)]))
}

/** The drawing as its file gives it back, with nothing to mend. */
function throughFile(doc: ArchDocument): ArchDocument {
  const { doc: back, warnings } = parseDocument(JSON.parse(serializeDocument(doc)))
  expect(warnings).toEqual([])
  return back
}

describe('what a shape becomes from a later phase on', () => {
  const phased = (later: NonNullable<NodeItem['later']>, concept = 'service'): ArchDocument => {
    const doc = drawing({ till: concept })
    doc.phases = [{ id: 'p1', name: 'Now' }, { id: 'p2', name: 'Next' }, { id: 'p3', name: 'Then' }]
    doc.nodes.till.later = later
    return doc
  }

  it('turns by the same table and comes back', () => {
    const doc = phased([{ from: 'p2', concept: 'cache' }, { from: 'p3', kind: 'cylinder', position: { x: 400, z: 0 } }])
    const c4 = turned(doc, { to: 'c4' })
    expect(c4.nodes.till.later).toEqual([
      { from: 'p2', concept: 'c4-database', was: 'cache' },
      { from: 'p3', concept: 'c4-database', was: { kind: 'cylinder' }, position: { x: 400, z: 0 } },
    ])
    expect(throughFile(c4).nodes.till.later).toEqual(c4.nodes.till.later)
    expect(serializeDocument(turned(c4, { to: 'none' }))).toBe(serializeDocument(doc))
  })

  it('stays and is named with its phase where it has no partner', () => {
    const doc = phased([{ from: 'p2', concept: 'decision' }])
    expect(notationTurns(doc, { to: 'c4' }).left).toEqual([{ diagram: null, id: 'till', why: 'partner', from: 'p2' }])
    expect(turned(doc, { to: 'c4' }).nodes.till).toMatchObject({ concept: 'c4-container', later: [{ from: 'p2', concept: 'decision' }] })
  })

  it('stays, and says so, where a turn would make both phases alike', () => {
    for (const [now, next, to] of [['aws-dynamodb', 'database', 'plain'], ['service', 'c4-container', 'c4'], ['external', 'c4-external-system', 'c4']] as const) {
      const doc = phased([{ from: 'p2', concept: next }], now)
      expect(notationTurns(doc, { to }), `${now} and ${next} in ${to}`).toEqual({ turns: [], left: [{ diagram: null, id: 'till', why: 'phases' }], stand: 0 })
    }
    const wide = phased([{ from: 'p2', size: { width: 200 } }])
    expect(notationTurns(wide, { to: 'c4' }).left).toEqual([{ diagram: null, id: 'till', why: 'phases' }])
  })

  it('stays where a map would make a zone of one phase alone', () => {
    const doc = phased([{ from: 'p2', concept: 'database' }])
    for (const was of ['service', 'database']) expect(notationTurns(doc, { to: 'c4', map: { [was]: 'c4-boundary' } }), was).toMatchObject({ turns: [], left: [{ id: 'till', why: 'phases' }] })
  })

  it('is lost by no turn: each pair of shapes comes back as it was, through its file', () => {
    const usual = ['user', 'service', 'database', 'work-queue', 'external', 'storage', 'cache', 'aws-lambda', 'aws-dynamodb', 'c4-container', 'c4-database', 'threat-process', 'decision']
    const left: Record<string, number> = {}
    for (const now of usual) {
      for (const next of usual) {
        if (now === next) continue
        const doc = throughFile(phased([{ from: 'p2', concept: next }], now))
        for (const to of NOTATIONS) {
          const there = structuredClone(doc)
          left[to] = (left[to] ?? 0) + turn(there, { to }).left.filter(({ why }) => why === 'phases').length
          expect(serializeDocument(turned(throughFile(there), { to: 'none' })), `${now} and ${next} in ${to}`).toBe(serializeDocument(doc))
        }
      }
    }
    // Of 156 pairs so many would be one shape in both phases, and stay.
    expect(left).toEqual({ c4: 7, threat: 3, plain: 6 })
  })

  it('stays whole where the shape of the first phase stays', () => {
    const doc = phased([{ from: 'p2', concept: 'database' }], 'schedule')
    expect(turned(doc, { to: 'c4' }).nodes.till).toEqual(doc.nodes.till)
  })
})

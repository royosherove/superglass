import { beforeEach, describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { DocumentError, LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { at, bare, clone, expectSound, full, FULL, handwritten, nested, problems, saved } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * `parseDocument` and `serializeDocument` on the diagrams inside shapes: a shape "explodes" into a diagram of its
 * own (`node.explodesTo`, `doc.diagrams`), and a file holds all of them with the main diagram on top.
 */

/** A shape as terse as a person would write it by hand. */
const shape = (extra: Raw = {}): Raw => ({ kind: 'box', label: '', position: { x: 0, z: 0 }, ...extra })

/** A diagram inside a shape, written by hand: one layer and the given shapes (by id, or as a list). */
const inside = (nodes: Raw | Raw[] = {}, extra: Raw = {}): Raw => ({
  name: 'Inside',
  layers: [{ id: 'l_1', name: 'Layer 1', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_1',
  nodes,
  edges: {},
  views: [],
  ...extra,
})

/* ------------------------------------------------------------------ reading */

describe('parseDocument reads the diagrams inside shapes', () => {
  it('leaves a sound document alone: nested diagrams, a shared one, the lot', () => {
    const doc = nested()
    const result = expectSound(doc)
    expect(result.warnings).toEqual([])
    expect(result.repairs).toBe(0)
    expect(result.doc).toEqual(doc)
    expect(Object.keys(result.doc.diagrams!)).toEqual(['g_api', 'g_router', 'g_store'])
    // Two shapes of the main diagram open the same diagram; a shape inside a diagram opens a third.
    expect(result.doc.nodes.n_orders.explodesTo).toBe('g_store')
    expect(result.doc.nodes.n_billing.explodesTo).toBe('g_store')
    expect(result.doc.diagrams!.g_api.nodes.n_router.explodesTo).toBe('g_router')
  })

  it('returns fresh objects for them and does not touch its input', () => {
    const input = clone(nested())
    const before = clone(input)
    const { doc } = parseDocument(input)
    expect(input).toEqual(before)
    expect(doc.diagrams).not.toBe(input.diagrams)
    expect(doc.diagrams!.g_api).not.toBe(input.diagrams!.g_api)
    expect(doc.diagrams!.g_api.nodes.n_router).not.toBe(input.diagrams!.g_api.nodes.n_router)
    expect(doc.diagrams!.g_api.layers).not.toBe(input.diagrams!.g_api.layers)
  })

  it('holds a diagram inside a shape to everything the main diagram is held to, and says which diagram it means', () => {
    const input = clone(nested()) as unknown as Raw
    const api = at(input, 'diagrams', 'g_api')
    at(api, 'nodes', 'n_router', 'style').opacity = 7
    at(api, 'nodes', 'n_auth').layerId = 'l_gone'
    at(api, 'nodes', 'n_auth').kind = 'trapezoid'
    at(api, 'layers', 0).color = 'red'
    at(api, 'edges').e_loop = { source: { nodeId: 'n_auth', side: 'auto' }, target: { nodeId: 'n_auth', side: 'auto' } }
    at(api, 'edges').e_far = { source: 'n_router', target: 'n_api' }
    api.views = [{ id: 'v_bad', name: 'Nowhere', pose: { position: [1, 2], target: [0, 0, 0] } }]
    api.groundLayerId = 'basement'
    api.name = 'Inside\nAPI'
    const { doc, warnings } = expectSound(input)

    expect(warnings).toEqual([
      'Diagram "g_api": "name" contained control characters, which were removed.',
      'Layer "l_1" in diagram "g_api": "color" was "red", not a colour like "#3d6dff"; used "#5b8cff".',
      'Diagram "g_api": the ground layer "basement" does not exist; used the bottom layer.',
      'Shape "n_router" in diagram "g_api": "style.opacity" was 7, limited to 1.',
      'Shape "n_auth" in diagram "g_api": "kind" was "trapezoid", which is not allowed; used "roundedBox".',
      'Shape "n_auth" in diagram "g_api": the layer "l_gone" does not exist; moved it to the ground layer.',
      'Connector "e_loop" in diagram "g_api": filled in the missing "routing", "label" and "style".',
      // "n_api" is a shape of the main diagram: a connector cannot leave the diagram it is in.
      'Connector "e_far" in diagram "g_api" was removed: its target shape "n_api" does not exist.',
      'Saved view "v_bad" in diagram "g_api" was removed: its camera position is not usable.',
    ])
    const repaired = doc.diagrams!.g_api
    expect(repaired.name).toBe('Inside API')
    expect(repaired.groundLayerId).toBe('l_1')
    expect(repaired.nodes.n_router.style.opacity).toBe(1)
    expect(repaired.nodes.n_auth).toMatchObject({ kind: 'roundedBox', layerId: 'l_1' })
    // A connector from a shape to itself is kept in a diagram inside a shape as in the main one.
    expect(Object.keys(repaired.edges)).toEqual(['e_1', 'e_loop'])
    expect(repaired.edges.e_loop).toMatchObject({ source: { nodeId: 'n_auth' }, target: { nodeId: 'n_auth' } })
    expect(repaired.views).toEqual([])
    // Nothing else in the document was disturbed.
    const { g_api: _api, ...others } = doc.diagrams!
    const { g_api: _was, ...expected } = nested().diagrams!
    expect(others).toEqual(expected)
    expect({ ...doc, diagrams: undefined }).toEqual({ ...nested(), diagrams: undefined })
  })

  it('lets ids repeat from one diagram to the next: they only have to be unique within a diagram', () => {
    // The complete fixture uses "n_a", "e_ab", "l_base" and "v_1" both in the main diagram and inside a shape.
    const { doc, warnings } = expectSound(FULL)
    expect(warnings).toEqual([])
    expect(doc.nodes.n_a.label).toBe('First line\nSecond line')
    expect(doc.diagrams!.g_inside.nodes.n_a.label).toBe('Inner first')
    expect(doc.edges.e_ab.source.nodeId).toBe('n_a')
    expect(doc.diagrams!.g_inside.edges.e_ab.source.nodeId).toBe('n_c')

    // Within one diagram they still may not: the second is renamed, there as anywhere.
    const input = handwritten({
      diagrams: { g_1: inside([shape({ id: 'a', label: 'first' }), shape({ id: 'a', label: 'second' })]) },
    })
    const twice = expectSound(input)
    expect(Object.values(twice.doc.diagrams!.g_1.nodes).map((n) => [n.id, n.label])).toEqual([
      ['a', 'first'],
      ['n_1', 'second'],
    ])
    expect(twice.warnings).toContain('Shapes in diagram "g_1" were stored as a list instead of by id; converted.')
    expect(twice.warnings).toContain('Two shapes in diagram "g_1" shared the id "a"; renamed the second one "n_1".')
    // The main diagram has an "a" of its own, which is no concern of this one.
    expect(twice.doc.nodes.a.label).toBe('A')
  })

  it('completes a diagram written by hand with next to nothing', () => {
    const { doc, warnings } = expectSound(handwritten({ diagrams: { g_bare: {}, g_named: { name: 'Checkout', nodes: { x: shape() } } } }))
    expect(doc.diagrams!.g_bare).toEqual({
      id: 'g_bare',
      name: 'Diagram',
      layers: [{ id: 'l_1', name: 'Layer 1', visible: true, locked: false, color: '#5b8cff' }],
      groundLayerId: 'l_1',
      nodes: {},
      edges: {},
      views: [],
    })
    expect(doc.diagrams!.g_named.name).toBe('Checkout')
    expect(doc.diagrams!.g_named.nodes.x).toEqual(createNode({ id: 'x', layerId: 'l_1', kind: 'box', label: '', x: 0, z: 0 }))
    expect(warnings).toEqual([
      'Shape "a": filled in the missing "lift", "size", "rotation" and "style".',
      'Shape "b": filled in the missing "lift", "size", "rotation" and "style".',
      'Diagram "g_bare": filled in the missing "name", "layers", "groundLayerId", "nodes", "edges" and "views".',
      'Shape "x" in diagram "g_named": filled in the missing "layerId", "lift", "size", "rotation" and "style".',
      'Diagram "g_named": filled in the missing "layers", "groundLayerId", "edges" and "views".',
    ])
  })

  it('guarantees every diagram a layer and a name', () => {
    const { doc, warnings } = expectSound(handwritten({ diagrams: { g_1: inside({}, { layers: [null, 7], name: '  ' }) } }))
    expect(doc.diagrams!.g_1.layers).toHaveLength(1)
    expect(doc.diagrams!.g_1.groundLayerId).toBe(doc.diagrams!.g_1.layers[0].id)
    expect(doc.diagrams!.g_1.name).toBe('Diagram')
    expect(warnings).toContain('Diagram "g_1": "name" was empty; used "Diagram".')
    expect(warnings).toContain('Ignored a layer in diagram "g_1" that was empty, not an object.')
    expect(warnings).toContain('Diagram "g_1" had no usable layers; added one.')
  })

  it('keeps what the app can make: a diagram nothing explodes into, a shape that explodes into its own diagram', () => {
    const doc = nested()
    // The shape that opened it was deleted: the diagram stays in the document until it is pruned.
    delete doc.nodes.n_api
    doc.edges = {}
    // Linked from inside itself, and from the diagram it leads to: opening it there is refused, not forbidden to write.
    doc.diagrams!.g_router.nodes.n_rules.explodesTo = 'g_router'
    doc.diagrams!.g_store.nodes.n_table.explodesTo = 'g_api'
    const result = expectSound(doc)
    expect(result.warnings).toEqual([])
    expect(result.doc).toEqual(doc)
  })

  it('keeps an empty collection of diagrams as it is, and leaves an absent one absent', () => {
    expect(expectSound(handwritten({ diagrams: {} })).doc.diagrams).toEqual({})
    expect(expectSound(handwritten({ diagrams: [] })).doc.diagrams).toEqual({})
    expect(expectSound(handwritten())).not.toHaveProperty('doc.diagrams')
    const absent = expectSound(handwritten({ diagrams: null }))
    expect(absent.doc).not.toHaveProperty('diagrams')
    expect(absent.warnings.filter((w) => /diagram/i.test(w))).toEqual([])
  })

  it('keeps a plain unknown property on every diagram that carries it with nothing said, and reports one that it does not keep once, however many carry it', () => {
    const input = clone(nested()) as unknown as Raw
    for (const diagram of Object.values(at(input, 'diagrams'))) Object.assign(diagram as Raw, { zoomLevel: 3, zoomMemo: { last: 3 } })
    const { doc, warnings, kept } = expectSound(input)
    expect(warnings).toEqual(['Ignored the unknown property "zoomMemo" on a diagram inside a shape.'])
    expect(Object.values(at(doc, 'diagrams')).map((diagram) => (diagram as Raw).zoomLevel)).toEqual([3, 3, 3])
    expect(kept).toEqual(['zoomLevel'])
    expect(JSON.stringify(doc)).not.toContain('zoomMemo')
  })
})

/* -------------------------------------------------------------------- links */

describe('parseDocument checks the diagram a shape explodes into', () => {
  it('removes a link to a diagram that does not exist, in the main diagram and inside a shape alike', () => {
    const input = clone(nested()) as unknown as Raw
    at(input, 'nodes', 'n_orders').explodesTo = 'g_gone'
    at(input, 'diagrams', 'g_api', 'nodes', 'n_auth').explodesTo = 'g_nowhere'
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([
      'Shape "n_orders": the diagram "g_gone" it explodes into does not exist; removed the link.',
      'Shape "n_auth" in diagram "g_api": the diagram "g_nowhere" it explodes into does not exist; removed the link.',
    ])
    expect(doc.nodes.n_orders).not.toHaveProperty('explodesTo')
    expect(doc.diagrams!.g_api.nodes.n_auth).not.toHaveProperty('explodesTo')
    // Apart from the link, the shapes are as they were, and so is every other link.
    expect(doc.nodes.n_orders).toEqual({ ...nested().nodes.n_orders, explodesTo: undefined })
    expect(doc.nodes.n_billing.explodesTo).toBe('g_store')
    expect(doc.nodes.n_api.explodesTo).toBe('g_api')
  })

  it('removes every link when the file has no diagrams at all', () => {
    const input = clone(nested()) as unknown as Raw
    delete input.diagrams
    const { doc, warnings } = expectSound(input)
    expect(Object.values(doc.nodes).filter((n) => n.explodesTo !== undefined)).toEqual([])
    expect(doc).not.toHaveProperty('diagrams')
    expect(warnings).toHaveLength(3)
    expect(warnings[0]).toBe('Shape "n_api": the diagram "g_api" it explodes into does not exist; removed the link.')
  })

  it.each([
    [{ id: 'g_api' }, 'an object'],
    [['g_api'], 'a list'],
    [true, 'true'],
    [Number.NaN, 'NaN'],
  ])('removes a link that is %j, not an id', (link, described) => {
    const input = clone(nested()) as unknown as Raw
    at(input, 'nodes', 'n_api').explodesTo = link
    const { doc, warnings } = expectSound(input)
    expect(doc.nodes.n_api).not.toHaveProperty('explodesTo')
    expect(warnings).toEqual([`Shape "n_api": "explodesTo" was ${described}, not the id of a diagram; ignored.`])
  })

  it('reads JSON null as "explodes into nothing", without complaint', () => {
    const input = clone(nested()) as unknown as Raw
    at(input, 'nodes', 'n_api').explodesTo = null
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([])
    expect(doc.nodes.n_api).not.toHaveProperty('explodesTo')
  })

  it('follows a diagram to its new id when the one it was written with cannot be used', () => {
    const input = handwritten({
      nodes: {
        a: shape({ layerId: 'l_1', explodesTo: 'checkout flow' }),
        b: shape({ layerId: 'l_1', explodesTo: 7 }),
      },
      diagrams: {
        'checkout flow': inside({ step: shape({ layerId: 'l_1', explodesTo: 'checkout flow' }) }),
        7: inside(),
      },
    })
    const { doc, warnings } = expectSound(input)
    // JavaScript lists integer-like keys first, so "7" is read before "checkout flow".
    expect(Object.keys(doc.diagrams!)).toEqual(['7', 'g_1'])
    expect(doc.nodes.a.explodesTo).toBe('g_1')
    expect(doc.nodes.b.explodesTo).toBe('7')
    expect(doc.diagrams!.g_1.nodes.step.explodesTo).toBe('g_1')
    expect(doc.diagrams!.g_1.id).toBe('g_1')
    expect(warnings).toContain('The diagram id "checkout flow" cannot be used; renamed it "g_1".')
  })

  it('does not let a link find a diagram that was merely given that name here', () => {
    // The nameless diagram becomes g_1. The shape points at a "g_1" that was never in the file.
    const input = handwritten({ nodes: { a: shape({ layerId: 'l_1', explodesTo: 'g_1' }) }, diagrams: [inside()] })
    const { doc, warnings } = expectSound(input)
    expect(Object.keys(doc.diagrams!)).toEqual(['g_1'])
    expect(doc.nodes.a).not.toHaveProperty('explodesTo')
    expect(warnings).toContain('A diagram had no id; named it "g_1".')
    expect(warnings).toContain('Shape "a": the diagram "g_1" it explodes into does not exist; removed the link.')
  })

  it('goes by the key when a diagram is stored under one id and claims another', () => {
    const input = handwritten({ nodes: { a: shape({ layerId: 'l_1', explodesTo: 'g_key' }) }, diagrams: { g_key: inside({}, { id: 'g_claimed' }) } })
    const { doc, warnings } = expectSound(input)
    expect(doc.diagrams!.g_key.id).toBe('g_key')
    expect(doc.nodes.a.explodesTo).toBe('g_key')
    expect(warnings).toContain('Diagram "g_key": its "id" said "g_claimed"; kept "g_key".')
  })
})

/* --------------------------------------------------------------- navigation */

describe('parseDocument opens every file at its main diagram', () => {
  /** What the store holds while the diagram inside "API" is open, written out raw: no file is ever like this. */
  function dumpedFromInside(): Raw {
    useDoc.getState().setDocument(nested())
    expect(useDoc.getState().enterDiagram('n_api')).toBe(true)
    const open = useDoc.getState().doc
    expect(open.openDiagramId).toBe('g_api')
    return clone(open) as unknown as Raw
  }

  it('drops what a file says about the open diagram, and says so first', () => {
    const input = dumpedFromInside()
    at(input, 'nodes', 'n_auth', 'style').opacity = 9
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([
      'Ignored "openDiagramId" and "trail": a file always holds the main diagram on top, so its top-level layers ' +
        'and shapes were read as the main diagram.',
      'Shape "n_auth": "style.opacity" was 9, limited to 1.',
    ])
    expect(doc).not.toHaveProperty('openDiagramId')
    expect(doc).not.toHaveProperty('trail')
    // Exactly what it says: what was on top is the main diagram now, and the diagrams are as the file listed them.
    expect(Object.keys(doc.nodes)).toEqual(['n_router', 'n_auth'])
    expect(doc.diagrams).toEqual(nested().diagrams)
  })

  it('reads nothing out of the trail, whatever is in it', () => {
    const input = handwritten({
      openDiagramId: '__proto__',
      trail: [
        { diagramId: null, viaNodeId: 'a', nodes: { evil: shape({ label: 'smuggled' }) }, layers: 'x'.repeat(100_000) },
        JSON.parse('{"__proto__": {"polluted": "yes"}, "constructor": {"prototype": {"polluted": "yes"}}}'),
        null,
      ],
    })
    const { doc, warnings } = expectSound(input)
    expect(JSON.stringify(doc)).not.toMatch(/smuggled|polluted|evil/)
    expect(({} as Raw).polluted).toBeUndefined()
    expect(Object.keys(doc.nodes)).toEqual(['a', 'b'])
    expect(warnings.filter((w) => w.startsWith('Ignored'))).toHaveLength(1)
  })

  it.each([
    ['openDiagramId', 'g_api', '"openDiagramId"'],
    ['openDiagramId', '', '"openDiagramId"'],
    ['openDiagramId', 0, '"openDiagramId"'],
    ['trail', [{}], '"trail"'],
    ['trail', 'root', '"trail"'],
    ['trail', {}, '"trail"'],
  ])('says so for %s = %j alone', (key, value, named) => {
    const { doc, warnings, repairs } = expectSound(handwritten({ [key]: value }))
    expect(repairs).toBe(3)
    expect(warnings[0]).toMatch(new RegExp(`^Ignored ${named}: a file always holds the main diagram on top`))
    expect(doc).not.toHaveProperty(key)
  })

  it('says nothing when they only say "at the main diagram", as a document does once its diagrams are closed again', () => {
    useDoc.getState().setDocument(nested())
    useDoc.getState().enterDiagram('n_api')
    useDoc.getState().exitDiagram()
    const closed = useDoc.getState().doc
    expect(closed).toMatchObject({ openDiagramId: null, trail: [] })

    const result = expectSound(closed)
    expect(result.warnings).toEqual([])
    expect(result.doc).not.toHaveProperty('openDiagramId')
    expect(result.doc).not.toHaveProperty('trail')
    expect(result.doc).toEqual(nested())
  })
})

/* ------------------------------------------------------------ hostile input */

describe('parseDocument is not fooled by a hostile collection of diagrams', () => {
  const POLLUTION = '{"polluted": "yes", "isAdmin": true, "toString": "pwned"}'

  function expectUnpolluted(): void {
    const fresh: Raw = {}
    expect(fresh.polluted).toBeUndefined()
    expect(fresh.isAdmin).toBeUndefined()
    expect(typeof fresh.toString).toBe('function')
    expect(Object.keys(Object.prototype)).toEqual([])
  }

  it('ignores prototype-polluting keys among the diagrams and at every level inside them', () => {
    // Built as text: only JSON.parse creates an own property that is really called "__proto__".
    const text = serializeDocument(FULL, { compact: true })
      .replace('"diagrams":{', `"diagrams":{"__proto__": ${POLLUTION}, "constructor": ${POLLUTION}, "prototype": {"nodes": {"n_x": {}}}, `)
      .replace('"g_inside":{', `"g_inside":{"__proto__": ${POLLUTION}, "constructor": {"prototype": ${POLLUTION}}, `)
      .replace('"n_c":{', `"__proto__": ${POLLUTION}, "constructor": ${POLLUTION}, "n_c":{"__proto__": ${POLLUTION}, `)
      .replace('"source":{"nodeId":"n_c"', `"source":{"__proto__": {"nodeId": "n_evil"}, "nodeId":"n_c"`)
      .replace('"g_shared":{', `"g_shared":{"__proto__": {"name": "pwned", "nodes": {"n_evil": {}}}, `)
    for (const planted of ['"diagrams":{"__proto__"', '"g_inside":{"__proto__"', '"n_c":{"__proto__"', '"source":{"__proto__"', '"g_shared":{"__proto__"']) {
      expect(text).toContain(planted)
    }

    const { doc, warnings } = expectSound(text)
    expectUnpolluted()
    expect(doc).toEqual(FULL)
    expect(Object.keys(doc.diagrams!)).toEqual(['g_inside', 'g_shared'])
    expect(Object.keys(doc.diagrams!.g_inside.nodes)).toEqual(['n_a', 'n_c', 'n_art'])
    expect(JSON.stringify(doc)).not.toMatch(/polluted|pwned|isAdmin|n_evil|n_x/)
    expect(warnings).toContain('Ignored the unsafe key "__proto__" in "diagrams".')
    expect(warnings).toContain('Ignored the unsafe key "constructor" in "diagrams".')
    expect(warnings).toContain('Ignored the unsafe key "prototype" in "diagrams".')
    expect(warnings).toContain('Ignored the unsafe key "__proto__" in "nodes" in diagram "g_inside".')
    expect(warnings).toContain('Ignored the unsafe key "constructor" in "nodes" in diagram "g_inside".')
    expect(warnings).toContain('Ignored the unknown property "__proto__" on a diagram inside a shape.')
  })

  it('never uses a diagram id that every object already has as a key, and links still find their diagram', () => {
    const hostile = ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf']
    const nodes = hostile.map((id) => shape({ id: `to_${id}`, layerId: 'l_1', label: id, explodesTo: id }))
    const diagrams = hostile.map((id) => inside({ back: shape({ layerId: 'l_1', explodesTo: id }) }, { id, name: id }))
    const { doc } = expectSound(handwritten({ nodes, diagrams }))
    expectUnpolluted()
    expect(Object.getPrototypeOf(doc.diagrams)).toBe(Object.prototype)
    expect(Object.keys(doc.diagrams!)).toEqual(['g_1', 'g_2', 'g_3', 'g_4', 'g_5', 'g_6'])
    expect(Object.values(doc.diagrams!).map((d) => d.name)).toEqual(hostile)
    // Each shape still opens the diagram it was written for, from the main diagram and from inside it.
    expect(Object.values(doc.nodes).map((node) => node.label)).toEqual(hostile)
    for (const node of Object.values(doc.nodes)) expect(doc.diagrams![node.explodesTo!].name).toBe(node.label)
    for (const diagram of Object.values(doc.diagrams!)) expect(diagram.nodes.back.explodesTo).toBe(diagram.id)
  })

  it('reads only own properties, so no diagram can be supplied through a prototype', () => {
    const inherited = Object.create(inside({ n_x: shape({ label: 'inherited' }) }, { name: 'Inherited' }))
    const input = handwritten({ diagrams: { g_sneaky: inherited } })
    const { doc } = expectSound(input)
    expect(doc.diagrams!.g_sneaky.name).toBe('Diagram')
    expect(doc.diagrams!.g_sneaky.nodes).toEqual({})

    // Nor a collection of them.
    const { doc: none } = expectSound(Object.assign(Object.create({ diagrams: { g_ghost: inside() } }), handwritten()))
    expect(none).not.toHaveProperty('diagrams')
  })

  it('ignores entries that are not diagrams, and a collection that is not one', () => {
    const entries = expectSound(handwritten({ diagrams: { g_ok: inside(), ghost: null, number: 7, text: 'a diagram', list: [] } }))
    expect(Object.keys(entries.doc.diagrams!)).toEqual(['g_ok'])
    expect(entries.warnings).toContain('Ignored a diagram that was empty, not an object.')
    expect(entries.warnings).toContain('Ignored a diagram that was 7, not an object.')
    expect(entries.warnings).toContain('Ignored a diagram that was "a diagram", not an object.')
    expect(entries.warnings).toContain('Ignored a diagram that was a list, not an object.')

    for (const [diagrams, described] of [['all of them', '"all of them"'], [3, '3'], [true, 'true']] as const) {
      const { doc, warnings } = expectSound(handwritten({ diagrams }))
      expect(doc).not.toHaveProperty('diagrams')
      expect(warnings).toContain(`"diagrams" was ${described}, not a collection of diagrams; ignored.`)
    }
  })

  it('accepts the diagrams as a list as well as by id', () => {
    const asList = clone(nested()) as unknown as Raw
    asList.diagrams = Object.values(at(asList, 'diagrams'))
    const { doc, warnings } = expectSound(asList)
    expect(doc).toEqual(nested())
    expect(warnings).toEqual(['Diagrams were stored as a list instead of by id; converted.'])
  })

  it('accepts things that are objects but not plain ones without being misled by them', () => {
    for (const odd of [new Date(), new Map([['name', 'x']]), /regex/, new (class Diagram { name = 'classy' })(), Object.create(null)]) {
      const input = handwritten({ diagrams: { g_odd: odd, g_ok: inside({ n: shape({ explodesTo: odd }) }) } })
      at(input, 'nodes', 'a').explodesTo = odd
      at(input, 'diagrams', 'g_ok').nodes = odd
      expectSound(input)
      expectSound(handwritten({ diagrams: odd }))
    }
  })

  it('keeps warnings short and on one line whatever the diagrams are called', () => {
    const nasty = `${'<script>alert(1)</script>'.repeat(4000)}\n\r\u0000`
    const input = handwritten({ diagrams: { [nasty]: inside({ [nasty]: shape({ explodesTo: nasty, kind: nasty }) }, { name: nasty, groundLayerId: nasty }) } })
    at(input, 'nodes', 'a').explodesTo = `${nasty}!`
    const { warnings } = expectSound(input)
    expect(warnings.length).toBeGreaterThan(5)
    for (const warning of warnings) {
      expect(warning.length).toBeLessThan(250)
      // oxlint-disable-next-line no-control-regex -- checking that no control character leaks into a message
      expect(warning).not.toMatch(/[\u0000-\u001f]/)
    }
  })
})

/* ------------------------------------------------------------------- limits */

describe('parseDocument caps the document as a whole', () => {
  const many = (count: number, item: () => unknown = () => ({})) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`x${i}`, item()]))

  function refusal(input: unknown): string {
    try {
      parseDocument(input)
    } catch (error) {
      expect(error).toBeInstanceOf(DocumentError)
      // Written for a person, like every other refusal.
      expect((error as Error).message).toMatch(/^This /)
      expect((error as Error).message.length).toBeLessThan(400)
      return (error as Error).message
    }
    throw new Error('The document was not refused')
  }

  it('refuses more diagrams than any document can use, with a clear count', () => {
    expect(refusal(bare({ diagrams: many(LIMITS.diagrams + 1) }))).toBe(
      'This diagram has 1,001 diagrams inside shapes, more than the 1,000 Superglass can open.',
    )
    expect(refusal(bare({ diagrams: Array.from({ length: LIMITS.diagrams + 1 }, () => ({})) }))).toMatch(/1,001 diagrams inside shapes/)
    expect(Object.keys(parseDocument(bare({ diagrams: many(LIMITS.diagrams) })).doc.diagrams!)).toHaveLength(LIMITS.diagrams)
  })

  it('counts shapes across every diagram: no diagram is too large, the document is', () => {
    const half = LIMITS.nodes / 2
    const input = bare({ nodes: many(half), diagrams: { g_1: { nodes: many(half) }, g_2: { nodes: many(1) } } })
    expect(refusal(input)).toBe(
      'This diagram has 20,001 shapes, counting the diagrams inside its shapes, more than the 20,000 Superglass can open.',
    )
    // A shape fewer and it opens.
    delete at(input, 'diagrams').g_2
    const { doc } = parseDocument(input)
    expect(Object.keys(doc.nodes).length + Object.keys(doc.diagrams!.g_1.nodes).length).toBe(LIMITS.nodes)
  })

  it('counts connectors the same way', () => {
    const half = LIMITS.edges / 2
    const input = bare({ edges: many(half), diagrams: [{ edges: many(half) }, { edges: [{}] }] })
    expect(refusal(input)).toBe(
      'This diagram has 40,001 connectors, counting the diagrams inside its shapes, more than the 40,000 Superglass can open.',
    )
  })

  it('says it plainly when the main diagram alone is too large', () => {
    expect(refusal(bare({ nodes: many(LIMITS.nodes + 1), diagrams: { g_1: {} } }))).toBe(
      'This diagram has 20,001 shapes, more than the 20,000 Superglass can open.',
    )
  })

  it('refuses a single diagram inside a shape that is too large on its own', () => {
    expect(refusal(bare({ diagrams: { g_big: { nodes: many(LIMITS.nodes + 1) } } }))).toBe(
      'This diagram has 20,001 shapes, counting the diagrams inside its shapes, more than the 20,000 Superglass can open.',
    )
    expect(refusal(bare({ diagrams: { g_tall: { layers: Array.from({ length: LIMITS.layers + 1 }, () => ({})) } } }))).toBe(
      'This diagram has 201 layers in diagram "g_tall", more than the 200 Superglass can open.',
    )
    expect(refusal(bare({ diagrams: { g_seen: { views: Array.from({ length: LIMITS.views + 1 }, () => ({})) } } }))).toBe(
      'This diagram has 201 saved views in diagram "g_seen", more than the 200 Superglass can open.',
    )
  })

  it('does not walk a list that only claims to be huge, in whichever diagram it is', () => {
    const sparse: unknown[] = []
    sparse.length = 4_000_000_000
    expect(refusal(bare({ diagrams: { g_1: { nodes: sparse } } }))).toMatch(/4,000,000,000 shapes/)
    expect(refusal(bare({ diagrams: { g_1: { edges: sparse } } }))).toMatch(/4,000,000,000 connectors/)
    expect(refusal(bare({ diagrams: sparse }))).toMatch(/4,000,000,000 diagrams inside shapes/)
  })
})

/* -------------------------------------------------------------- serialising */

describe('serializeDocument writes the whole document with the main diagram on top', () => {
  const store = () => useDoc.getState()
  const open = () => store().doc

  /** Saved and read back, compact and laid out: always the document with its main diagram open, no repairs. */
  function expectRoundTrip(doc: ArchDocument): void {
    for (const compact of [false, true]) {
      const text = serializeDocument(doc, { compact })
      const back = parseDocument(text)
      expect(back.warnings).toEqual([])
      expect(back.repairs).toBe(0)
      expect(back.doc).toEqual(saved(doc))
      expect(problems(back.doc)).toEqual([])
      const written = JSON.parse(text)
      expect(written).not.toHaveProperty('openDiagramId')
      expect(written).not.toHaveProperty('trail')
    }
  }

  const labelsOf = (diagram: { nodes: ArchDocument['nodes'] }) => Object.values(diagram.nodes).map((node) => node.label)

  beforeEach(() => {
    store().setDocument(nested())
  })

  it('lists the diagrams after the main diagram, each laid out like a diagram', () => {
    const text = serializeDocument(nested())
    const written = JSON.parse(text)
    expect(Object.keys(written)).toEqual(['format', 'version', 'id', 'name', 'settings', 'layers', 'groundLayerId', 'views', 'nodes', 'edges', 'diagrams'])
    expect(Object.keys(written.diagrams)).toEqual(['g_api', 'g_router', 'g_store'])
    expect(Object.keys(written.diagrams.g_api)).toEqual(['id', 'name', 'layers', 'groundLayerId', 'views', 'nodes', 'edges'])
    expect(Object.keys(written.nodes.n_api).at(-1)).toBe('explodesTo')
    expect(text).toContain(`
  "diagrams": {
    "g_api": {
      "id": "g_api",
      "name": "Inside API",
      "layers": [
        { "id": "l_1", "name": "Layer 1", "visible": true, "locked": false, "color": "#5b8cff" }
      ],
      "groundLayerId": "l_1",
      "views": [],
      "nodes": {
        "n_router": {
          "id": "n_router",`)
    expect(text).toContain('      "explodesTo": "g_router"\n')
    expect(written).toEqual(clone(nested()))
  })

  it('reads back a document with nested and shared diagrams exactly, with no repairs', () => {
    expectRoundTrip(nested())
    expectRoundTrip(FULL)
    // The same goes for reading the document object directly.
    const direct = parseDocument(nested())
    expect(direct.warnings).toEqual([])
    expect(direct.doc).toEqual(nested())
  })

  it('writes the same file from inside a shape as from the main diagram', () => {
    const fromMain = serializeDocument(open())
    const compact = serializeDocument(open(), { compact: true })

    expect(store().enterDiagram('n_api')).toBe(true)
    expect(open().openDiagramId).toBe('g_api')
    expect(Object.keys(open().nodes)).toEqual(['n_router', 'n_auth'])
    expect(serializeDocument(open())).toBe(fromMain)

    // A diagram inside a diagram.
    expect(store().enterDiagram('n_router')).toBe(true)
    expect(open().trail).toHaveLength(2)
    expect(serializeDocument(open())).toBe(fromMain)
    expect(serializeDocument(open(), { compact: true })).toBe(compact)

    store().exitDiagram()
    expect(serializeDocument(open())).toBe(fromMain)
    store().exitDiagram()
    expect(open().openDiagramId ?? null).toBeNull()
    expect(serializeDocument(open())).toBe(fromMain)
  })

  it('writes what was changed inside an open diagram, though the document has not put it back yet', () => {
    store().enterDiagram('n_api')
    store().enterDiagram('n_router')
    const added = store().addNode({ layerId: 'l_1', label: 'Added two levels down', x: 200, z: 0 })
    store().updateNode('n_rules', { label: 'Renamed' })
    // In memory the entry of the open diagram is out of date until that diagram is closed.
    expect(open().diagrams!.g_router.nodes).not.toHaveProperty(added)

    const written = JSON.parse(serializeDocument(open()))
    expect(Object.keys(written.nodes)).toEqual(['n_api', 'n_orders', 'n_billing'])
    expect(written.diagrams.g_router.nodes[added].label).toBe('Added two levels down')
    expect(written.diagrams.g_router.nodes.n_rules.label).toBe('Renamed')
    expect(Object.keys(written.diagrams.g_api.nodes)).toEqual(['n_router', 'n_auth'])
    expectRoundTrip(open())
  })

  it('at every step of a session, the file reads back as the document with its main diagram open', () => {
    /** Runs one step of the session, then checks the file the document would be saved as. */
    const step = <T>(action: () => T): T => {
      const result = action()
      expectRoundTrip(open())
      return result
    }
    expectRoundTrip(open())

    // Into "Storage" through one of the two shapes that share it, and a change in there.
    expect(step(() => store().enterDiagram('n_orders'))).toBe(true)
    const index = step(() => store().addNode({ layerId: 'l_1', label: 'Index', x: 300, z: 0 }))
    // A diagram made from inside another, shared by both shapes there, and opened: three levels deep.
    const columns = step(() => store().createSubDiagram('n_table', 'Columns'))!
    step(() => store().linkSubDiagram(['n_table', index], columns))
    expect(step(() => store().enterDiagram(index))).toBe(true)
    expect(open().trail).toHaveLength(2)
    step(() => store().addNode({ layerId: open().layers[0].id, kind: 'cylinder', label: 'Primary key' }))
    step(() => store().undo())
    step(() => store().redo())
    expect(labelsOf(open())).toEqual(['Primary key'])
    step(() => store().exitDiagram())
    step(() => store().exitDiagram())
    expect(open().openDiagramId ?? null).toBeNull()

    // The other shape that shares "Storage" leads to the same changes.
    expect(step(() => store().enterDiagram('n_billing'))).toBe(true)
    expect(labelsOf(open())).toEqual(['Table', 'Index'])
    step(() => store().removeNodes(['n_table']))
    step(() => store().exitDiagram())
    // Unlinking "API" prunes its diagram and the one nested in it; undo brings both back.
    step(() => store().linkSubDiagram(['n_api'], null))
    expect(Object.keys(saved(open()).diagrams!)).toEqual(['g_store', columns])
    step(() => store().undo())
    expect(Object.keys(saved(open()).diagrams!)).toEqual(['g_api', 'g_router', 'g_store', columns])

    const end = saved(open())
    expect(labelsOf(end.diagrams![columns])).toEqual(['Primary key'])
    expect(labelsOf(end.diagrams!.g_store)).toEqual(['Index'])
    expect(end.diagrams!.g_store.nodes[index].explodesTo).toBe(columns)
    expect(labelsOf(end)).toEqual(['API', 'Orders', 'Billing'])
  })

  it('does not touch the document it is given', () => {
    store().enterDiagram('n_api')
    store().addNode({ layerId: 'l_1', label: 'Inside' })
    const doc = open()
    const before = clone(doc)
    const parts = { nodes: doc.nodes, diagrams: doc.diagrams, trail: doc.trail, api: doc.diagrams!.g_api }
    serializeDocument(doc)
    serializeDocument(doc, { compact: true })
    expect(open()).toBe(doc)
    expect(doc).toEqual(before)
    expect({ nodes: doc.nodes, diagrams: doc.diagrams, trail: doc.trail, api: doc.diagrams!.g_api }).toEqual(parts)
    expect(doc.diagrams!.g_api).toBe(parts.api)
    expect(doc.openDiagramId).toBe('g_api')
  })

  it('never fails on a document whose way back to the main diagram is damaged', () => {
    store().enterDiagram('n_api')
    const inside = open()
    const damaged: unknown[] = [
      { ...inside, trail: [null] },
      { ...inside, trail: 5 },
      { ...inside, trail: undefined },
      { ...inside, trail: [{}] },
      { ...inside, trail: [{ diagramId: 'g_gone', viaNodeId: 7 }], diagrams: null },
      { ...inside, diagrams: 'none' },
      { ...inside, diagrams: { g_api: null, g_router: 7, g_store: { nodes: null, layers: 'gone' } } },
      { ...nested(), openDiagramId: 'g_nowhere' },
      { ...nested(), diagrams: [null, 'x', {}] },
    ]
    for (const doc of damaged) {
      for (const compact of [true, false]) {
        const text = serializeDocument(doc as ArchDocument, { compact })
        // What was written is JSON, and reading it back gives a sound document that claims no open diagram.
        const back = parseDocument(text)
        expect(problems(back.doc)).toEqual([])
        expect(text).not.toMatch(/"openDiagramId"|"trail"/)
      }
    }
  })

  it('leaves out anything on a diagram that the model does not define, but for a short plain property of the diagram itself', () => {
    const doc = clone(nested()) as ArchDocument
    Object.assign(doc.diagrams!.g_api as unknown as Raw, { thumbnail: { png: 'data:image/png;base64,AAAA' }, shade: 'dusk' })
    ;(doc.diagrams!.g_api.nodes.n_auth as unknown as Raw).selected = true
    doc.diagrams!.g_store.nodes.n_table.explodesTo = undefined
    const text = serializeDocument(doc)
    expect(text).not.toMatch(/thumbnail|selected|undefined/)
    const back = parseDocument(text)
    expect(back.warnings).toEqual([])
    expect(at(back.doc, 'diagrams', 'g_api').shade).toBe('dusk')
    expect(back.doc.diagrams!.g_store.nodes.n_table).not.toHaveProperty('explodesTo')
  })

  it('reads its own output for the complete fixture damaged in any single place inside a diagram', () => {
    // The sweeps over every field (validate.hostile.test.ts) include the diagrams of the complete fixture; this
    // pins the one property they rest on, for a value that only exists inside a diagram.
    const input = full()
    at(input, 'diagrams', 'g_inside', 'nodes', 'n_c').explodesTo = 'g_shared'
    const { doc, warnings } = expectSound(input)
    // The connector that comes out of that shape said a shape of the diagram it opened before: the way is left out, and said.
    expect(warnings).toEqual(['Connector "e_ab" in diagram "g_inside": "source.inside" names "n_a", which is no shape of the diagram "g_shared" inside shape "n_c"; ignored.'])
    expect(doc.diagrams!.g_inside.nodes.n_c.explodesTo).toBe('g_shared')
  })
})

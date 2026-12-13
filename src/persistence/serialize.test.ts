import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { DOCUMENT_VERSION, DocumentError, migrateDocument, parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { at, clone, FULL, problems, random, withPlainArtwork } from './testing/documents'
import type { Random, Raw } from './testing/documents'

/** `serializeDocument`, `migrateDocument`, and the round trip of every built-in example. */

/* -------------------------------------------------------------- serialising */

describe('serializeDocument', () => {
  it('writes readable JSON: small things on one line, one property per line otherwise', () => {
    const doc = createDocument('Tiny')
    doc.id = 'd_tiny'
    // A new diagram starts in whichever shape theme the build puts first; the text below is of one in particular.
    doc.settings.shapeTheme = 'classic'
    doc.layers[0].id = 'l_1'
    doc.groundLayerId = 'l_1'
    const a = createNode({ id: 'n_a', layerId: 'l_1', x: -200, z: 0, label: 'Client' })
    const b = createNode({ id: 'n_b', layerId: 'l_1', kind: 'cylinder', x: 280, z: 0, label: 'Database', sim: { role: 'sink' } })
    doc.nodes = { n_a: a, n_b: b }
    doc.edges = { e_ab: createEdge({ id: 'e_ab', source: 'n_a', target: 'n_b', waypoints: [{ x: 40, z: -60 }] }) }
    doc.views = [{ id: 'v_1', name: 'Top', pose: { position: [0, 900, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } }]

    expect(serializeDocument(doc)).toBe(`{
  "format": "superglass",
  "version": 1,
  "id": "d_tiny",
  "name": "Tiny",
  "settings": {
    "background": "#0f2440",
    "layerSpacing": 240,
    "showLayerPlanes": true,
    "showGrid": true,
    "showShadows": false,
    "gridSize": 20,
    "snapToGrid": true,
    "labelMode": "flat",
    "shapeTheme": "classic",
    "sim": { "speed": 1, "maxPackets": 400, "seed": 1, "showCounters": false }
  },
  "layers": [
    { "id": "l_1", "name": "Layer 1", "visible": true, "locked": false, "color": "#5b8cff" }
  ],
  "groundLayerId": "l_1",
  "views": [
    {
      "id": "v_1",
      "name": "Top",
      "pose": {
        "position": [0, 900, 0],
        "target": [0, 0, 0],
        "projection": "orthographic",
        "zoom": 1
      }
    }
  ],
  "nodes": {
    "n_a": {
      "id": "n_a",
      "layerId": "l_1",
      "kind": "roundedBox",
      "label": "Client",
      "position": { "x": -200, "z": 0 },
      "lift": 0,
      "size": { "width": 160, "depth": 80, "height": 28 },
      "rotation": 0,
      "style": {
        "fill": "#ffffff",
        "stroke": "auto",
        "strokeWidth": 2,
        "textColor": "auto",
        "fontSize": 15,
        "bold": true,
        "italic": false,
        "opacity": 1
      }
    },
    "n_b": {
      "id": "n_b",
      "layerId": "l_1",
      "kind": "cylinder",
      "label": "Database",
      "position": { "x": 280, "z": 0 },
      "lift": 0,
      "size": { "width": 120, "depth": 120, "height": 90 },
      "rotation": 0,
      "style": {
        "fill": "#3d6dff",
        "stroke": "auto",
        "strokeWidth": 2,
        "textColor": "auto",
        "fontSize": 15,
        "bold": true,
        "italic": false,
        "opacity": 1
      },
      "sim": { "role": "sink" }
    }
  },
  "edges": {
    "e_ab": {
      "id": "e_ab",
      "source": { "nodeId": "n_a", "side": "auto" },
      "target": { "nodeId": "n_b", "side": "auto" },
      "routing": "orthogonal",
      "label": "",
      "style": {
        "color": "auto",
        "width": 2.5,
        "dash": "solid",
        "arrowStart": "none",
        "arrowEnd": "arrow",
        "opacity": 1
      },
      "waypoints": [
        { "x": 40, "z": -60 }
      ]
    }
  }
}
`)
  })

  it('gives the same text whatever order the properties were set in', () => {
    const shuffled = (value: unknown, r: Random): unknown => {
      if (typeof value !== 'object' || value === null) return value
      if (Array.isArray(value)) return value.map((item) => shuffled(item, r))
      const keys = Object.keys(value)
      // Record keys (the ids of shapes, connectors and diagrams inside shapes) carry the order things were made
      // in, and so do the maps by name of the AI factory parts (the outcomes of a shape, the first of which is
      // the main one; what is said about it; the shapes of a kept run). Everything else is free to move.
      const byName = 'approved' in value || 'owner' in value || 'n_b' in value
      // The ids of explanations carry that order too.
      const free = !('n_a' in value) && !('e_ab' in value) && !('g_inside' in value) && !('x_shared' in value) && !byName
      if (free) keys.sort(() => r.next() - 0.5)
      return Object.fromEntries(keys.map((key) => [key, shuffled((value as Raw)[key], r)]))
    }
    const expected = serializeDocument(FULL)
    const r = random(5)
    for (let i = 0; i < 20; i++) {
      const scrambled = shuffled(FULL, r) as ArchDocument
      expect(scrambled).toEqual(FULL)
      expect(serializeDocument(scrambled)).toBe(expected)
      expect(serializeDocument(scrambled, { compact: true })).toBe(serializeDocument(FULL, { compact: true }))
    }
  })

  it('writes the same data compact as laid out, and the laid-out form ends with a line break', () => {
    const pretty = serializeDocument(FULL)
    const compact = serializeDocument(FULL, { compact: true })
    expect(pretty.endsWith('}\n')).toBe(true)
    expect(compact).not.toMatch(/\n/)
    expect(compact.length).toBeLessThan(pretty.length * 0.75)
    // What is written is the document, and on a connector with a side on a rotated shape the word that its sides are of the stage.
    expect(parseDocument(JSON.parse(pretty)).doc).toEqual(FULL)
    expect(parseDocument(JSON.parse(compact)).doc).toEqual(FULL)
    expect(pretty).toContain('"sides": "stage"')
    // Same key order in both: the compact text is the laid-out text minus its layout.
    expect(JSON.stringify(JSON.parse(pretty))).toBe(compact)
  })

  it('leaves out properties that are undefined and what the model does not define on a drawing or on a shape', () => {
    const doc = clone(FULL) as ArchDocument & Raw
    doc.nodes.n_a.sim = undefined
    doc.nodes.n_a.locked = undefined
    doc.edges.e_ab.waypoints = undefined
    doc.runtimeCache = { big: true }
    ;(doc.nodes.n_b as unknown as Raw).selected = true
    const text = serializeDocument(doc)
    expect(text).not.toMatch(/undefined|runtimeCache|selected/)
    const { doc: back, warnings } = parseDocument(text)
    expect(warnings).toEqual([])
    expect(back.nodes.n_a).not.toHaveProperty('sim')
    expect(back.nodes.n_b).toEqual(FULL.nodes.n_b)
  })

  it('escapes whatever a label holds', () => {
    const doc = clone(FULL) as ArchDocument
    const label = 'quote " backslash \\ slash / tab \t newline \n unicode \u2028 😀 lone \ud800 end'
    doc.nodes.n_a.label = label
    doc.name = '</script><script>alert("x")</script>'
    for (const compact of [true, false]) {
      const back = parseDocument(serializeDocument(doc, { compact }))
      expect(back.warnings).toEqual([])
      expect(back.doc.nodes.n_a.label).toBe(label)
      expect(back.doc.name).toBe(doc.name)
    }
  })

  it('lays out any JSON value so that it reads back the same', () => {
    // The layout is exercised through documents whose labels and names carry the awkward values.
    const r = random(31)
    const awkward = ['', ' ', '{}', '[]', '{ "x": 1 }', '\\', '"', '\n', ',', ': ', 'null', '😀', '\u2028\u2029', '0', '-0', '1e5']
    for (let i = 0; i < 200; i++) {
      const doc = clone(FULL) as ArchDocument
      doc.nodes.n_a.label = Array.from({ length: r.int(5) }, () => r.pick(awkward)).join(r.pick(awkward))
      doc.edges.e_ab.label = r.pick(awkward)
      doc.edges.e_ab.waypoints = Array.from({ length: r.int(4) }, () => ({ x: r.int(2000) - 1000 + r.next(), z: -r.int(50) }))
      doc.nodes.n_b.sim = r.int(2) === 0 ? {} : { rate: r.next() * 10 }
      doc.views = r.int(2) === 0 ? [] : doc.views
      const back = parseDocument(serializeDocument(doc))
      expect(back.warnings).toEqual([])
      expect(back.doc).toEqual(clone(doc))
    }
  })

  it('never fails on a document that some other part of the app has damaged', () => {
    const damaged: unknown[] = [
      { ...clone(FULL), nodes: null },
      { ...clone(FULL), settings: undefined },
      { ...clone(FULL), layers: 'gone', views: null, edges: [] },
      { format: 'superglass' },
      (() => {
        const doc = clone(FULL) as unknown as Raw
        at(doc, 'nodes').n_a = null
        at(doc, 'nodes', 'n_b').style = null
        at(doc, 'nodes', 'n_b').position = 5
        at(doc, 'edges', 'e_ab').source = 'n_a'
        at(doc, 'edges', 'e_ab').waypoints = 'none'
        at(doc, 'views')[0] = { pose: null }
        at(doc, 'settings').sim = Number.NaN
        return doc
      })(),
    ]
    for (const doc of damaged) {
      for (const compact of [true, false]) {
        const text = serializeDocument(doc as ArchDocument, { compact })
        // What was written is JSON, and reading it back repairs the damage.
        expect(problems(parseDocument(text).doc)).toEqual([])
      }
    }
  })

  it('writes negative zero as zero, which is all JSON can say', () => {
    const doc = clone(FULL) as ArchDocument
    doc.nodes.n_a.position.x = -0
    const back = parseDocument(serializeDocument(doc))
    expect(back.warnings).toEqual([])
    expect(Object.is(back.doc.nodes.n_a.position.x, 0)).toBe(true)
  })
})

/* ---------------------------------------------------------------- migration */

describe('migrateDocument', () => {
  it('leaves a document of the current version alone', () => {
    const raw = { format: 'superglass', version: DOCUMENT_VERSION, anything: [1, 2, 3] }
    expect(migrateDocument(raw, DOCUMENT_VERSION)).toBe(raw)
  })

  it('applies every step between the file version and the target, in order', () => {
    const steps = {
      1: (raw: Raw) => ({ ...raw, trail: [...(raw.trail as string[]), '1 to 2'] }),
      2: (raw: Raw) => ({ ...raw, trail: [...(raw.trail as string[]), '2 to 3'] }),
      3: (raw: Raw) => ({ ...raw, trail: [...(raw.trail as string[]), '3 to 4'] }),
    }
    expect(migrateDocument({ trail: [] }, 1, steps, 4).trail).toEqual(['1 to 2', '2 to 3', '3 to 4'])
    expect(migrateDocument({ trail: [] }, 3, steps, 4).trail).toEqual(['3 to 4'])
    expect(migrateDocument({ trail: [] }, 4, steps, 4).trail).toEqual([])
  })

  it('refuses readably when a step is missing', () => {
    expect(() => migrateDocument({}, 1, { 2: (raw: Raw) => raw }, 3)).toThrow(DocumentError)
    expect(() => migrateDocument({}, 1, { 2: (raw: Raw) => raw }, 3)).toThrow(/format version 1, which Superglass can no longer upgrade/)
    // Not fooled by what every object inherits.
    expect(() => migrateDocument({}, 1, Object.create({ 1: (raw: Raw) => raw }), 2)).toThrow(DocumentError)
  })
})

/* ------------------------------------------------------------------ samples */

describe('every built-in example survives a round trip', () => {
  const ids = [...new Set([...SAMPLES.map((s) => s.id), 'tiny', 'kitchen'])]

  it('there are examples to check', () => {
    expect(ids.length).toBeGreaterThanOrEqual(2)
  })

  it.each(ids)('%s: saved and read back, it is the same document and needs no repairs', (id) => {
    const sample = loadSample(id)
    expect(sample, `loadSample("${id}")`).not.toBeNull()
    // An example may carry artwork as the text it was drawn in. A file read back holds the same artwork written
    // the one way the app writes it, and that is the only difference a round trip may make.
    const doc = withPlainArtwork(sample as ArchDocument)
    expect(problems(doc)).toEqual([])

    for (const compact of [false, true]) {
      const { doc: back, warnings, repairs } = parseDocument(serializeDocument(doc, { compact }))
      expect(warnings).toEqual([])
      expect(repairs).toBe(0)
      // `clone` writes -0 as 0, the one difference JSON cannot avoid; everything else must match exactly.
      expect(back).toEqual(clone(doc))
      expect(Object.keys(back.nodes)).toEqual(Object.keys(doc.nodes))
      expect(Object.keys(back.edges)).toEqual(Object.keys(doc.edges))
    }
    // Reading the document object directly comes to the same thing, and so does reading the example as it is built.
    for (const input of [doc, sample as ArchDocument]) {
      const direct = parseDocument(input)
      expect(direct.warnings).toEqual([])
      expect(direct.doc).toEqual(doc)
      expect(direct.doc).not.toBe(input)
    }
    expect(parseDocument(serializeDocument(sample as ArchDocument)).doc).toEqual(clone(doc))
  })
})

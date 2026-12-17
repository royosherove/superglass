import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { CONCEPTS, createDocument, createEdge, createLayer, createNode, DEFAULT_SETTINGS, KINDS } from '../model/defaults'
import { marksRead, markWritten } from '../model/formatMarks'
import { DOCUMENT_VERSION, DocumentError, LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { LEGO_PERSON } from '../solid/testing/figures'
import { partsOf } from '../solid/testing/partsOf'
import { ARTWORK, at, bare, clone, expectSound, full, FULL, handwritten } from './testing/documents'

/** `parseDocument`: what it refuses, what it leaves alone, and what it fills in. */

describe('parseDocument refuses what is not a diagram', () => {
  const refusals: Array<[what: string, input: unknown, message: RegExp]> = [
    ['text that is not JSON', 'hello world', /not valid JSON/],
    ['truncated JSON', '{"format": "superglass", "nodes": {', /not valid JSON/],
    ['an empty file', '', /it is empty/],
    ['a file of only whitespace', ' \n\t ', /it is empty/],
    ['null', null, /expected a diagram object, found empty/],
    ['undefined', undefined, /expected a diagram object/],
    ['a number', 42, /found 42/],
    ['a list', [], /found a list/],
    ['JSON text holding a list', '[1, 2, 3]', /found a list/],
    ['JSON text holding a string', '"arch3d"', /found "arch3d"/],
    ['an object without the marker', { nodes: {}, edges: {} }, /a diagram's "format" marker/],
    ['another format', { format: 'excalidraw', version: 1 }, /a diagram's "format" marker/],
    ['a marker of the wrong type', { format: ['arch3d'], version: 1 }, /marker/],
    ['a marker that is only inherited', Object.create({ format: 'superglass' }), /marker/],
    ['a newer version', { format: 'superglass', version: 2 }, /newer version of Superglass \(format version 2/],
    ['a much newer version, as text', { format: 'superglass', version: '17' }, /newer version/],
  ]
  it.each(refusals)('%s', (_what, input, message) => {
    let thrown: unknown
    try {
      parseDocument(input)
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(DocumentError)
    expect(thrown).toBeInstanceOf(Error)
    expect((thrown as Error).message).toMatch(message)
    // Written for a person: a sentence, not a stack trace.
    expect((thrown as Error).message).toMatch(/^This /)
    expect((thrown as Error).message.length).toBeLessThan(400)
  })

  /** The kind of the refusal of an input, or that it was opened. */
  const kindOf = (input: unknown): string => {
    try {
      parseDocument(input)
    } catch (error) {
      return error instanceof DocumentError ? error.kind : `not a DocumentError: ${String(error)}`
    }
    return 'opened'
  }

  it('says what kind of refusal it is, for callers that word it themselves', () => {
    const saved = serializeDocument(parseDocument(full()).doc)
    expect(kindOf('')).toBe('empty')
    expect(kindOf(' \n\t ')).toBe('empty')
    expect(kindOf('hello world')).toBe('not-json')
    expect(kindOf('\u0089PNG\r\n\u001a\n')).toBe('not-json')
    expect(kindOf('<svg xmlns="http://www.w3.org/2000/svg"/>')).toBe('not-json')
    // Not JSON, but it begins as a saved diagram does: a diagram that was cut short or edited badly.
    expect(kindOf(saved.slice(0, saved.length / 2))).toBe('damaged')
    expect(kindOf(saved.slice(0, 60))).toBe('damaged')
    expect(kindOf(`\ufeff${saved.slice(0, -3)}`)).toBe('damaged')
    expect(kindOf('{"format": "superglass", "nodes": {')).toBe('damaged')
    expect(kindOf(`  \n{ "name": "By hand", "format" : "arch3d", "nodes": { oops }`)).toBe('damaged')
    // The marker has to be where a diagram carries it: near the top of an object.
    expect(kindOf('He said "format": "superglass" and left')).toBe('not-json')
    expect(kindOf(`{${' '.repeat(5000)}"format": "superglass", oops`)).toBe('not-json')
    expect(kindOf('[1, 2, 3]')).toBe('not-a-diagram')
    expect(kindOf(null)).toBe('not-a-diagram')
    expect(kindOf({ format: 'excalidraw' })).toBe('not-a-diagram')
    expect(kindOf({ format: 'superglass', version: 2 })).toBe('newer')
    expect(kindOf(' '.repeat(LIMITS.text + 1))).toBe('too-large')
    expect(kindOf(bare({ layers: Array.from({ length: LIMITS.layers + 1 }, () => ({})) }))).toBe('too-large')
    const sparse: unknown[] = []
    sparse.length = LIMITS.nodes + 1
    expect(kindOf(bare({ nodes: sparse }))).toBe('too-large')
    const trap = Object.defineProperty(bare(), 'nodes', {
      enumerable: true,
      get: () => {
        throw new Error('boom')
      },
    })
    expect(kindOf(trap)).toBe('unreadable')
    expect(kindOf(saved)).toBe('opened')
  })

  it('says of a drawing of either mark that was cut short that it is damaged, and of no other text', () => {
    const saved = serializeDocument(parseDocument(full()).doc)
    for (const mark of marksRead('drawing')) {
      const marked = saved.replace(`"format": "${markWritten('drawing')}"`, `"format": "${mark}"`)
      expect(marked).toContain(`"format": "${mark}"`)
      expect(kindOf(marked)).toBe('opened')
      expect(kindOf(marked.slice(0, marked.length / 2))).toBe('damaged')
      expect(kindOf(`{"format": "${mark}", "nodes": {`)).toBe('damaged')
      // A longer word that begins as the mark does is no diagram's mark.
      expect(kindOf(`{"format": "${mark}s", "nodes": {`)).toBe('not-json')
    }
    // A run that was cut short is no damaged diagram.
    for (const mark of marksRead('run')) expect(kindOf(`{"format": "${mark}", "items": [`)).toBe('not-json')
  })

  it('refuses a file with no mark in a sentence that names the key and no word', () => {
    const said = (input: unknown): string => {
      try {
        parseDocument(input)
      } catch (error) {
        return (error as Error).message
      }
      return 'opened'
    }
    const SENTENCE = 'This is not a Superglass diagram: it does not carry a diagram\'s "format" marker.'
    expect([{ nodes: {}, edges: {} }, { format: 'excalidraw', version: 1 }, '{"hello":"world"}'].map(said)).toEqual([SENTENCE, SENTENCE, SENTENCE])
  })

  it('refuses absurdly large documents with a clear count', () => {
    const many = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`x${i}`, {}]))
    expect(() => parseDocument(bare({ nodes: many(LIMITS.nodes + 1) }))).toThrow(
      'This diagram has 20,001 shapes, more than the 20,000 Superglass can open.',
    )
    expect(() => parseDocument(bare({ edges: many(LIMITS.edges + 1) }))).toThrow(/40,001 connectors/)
    expect(() => parseDocument(bare({ layers: Array.from({ length: LIMITS.layers + 1 }, () => ({})) }))).toThrow(/201 layers/)
    expect(() => parseDocument(bare({ views: Array.from({ length: LIMITS.views + 1 }, () => ({})) }))).toThrow(/201 saved views/)
  })

  it('does not walk a list that only claims to be huge', () => {
    const sparse: unknown[] = []
    sparse.length = 4_000_000_000
    expect(() => parseDocument(bare({ nodes: sparse }))).toThrow(/4,000,000,000 shapes/)
  })

  it('refuses text too large to be a diagram before trying to read it', () => {
    expect(() => parseDocument(' '.repeat(LIMITS.text + 1))).toThrow(/too large/)
  })

  it('accepts a document at the limit', () => {
    const nodes = Object.fromEntries(
      Array.from({ length: LIMITS.nodes }, (_, i) => [`n${i}`, { kind: 'box', label: '', position: { x: i, z: 0 } }]),
    )
    const { doc } = parseDocument(bare({ nodes }))
    expect(Object.keys(doc.nodes)).toHaveLength(LIMITS.nodes)
  })

  it('turns a failure while reading exotic input into a refusal', () => {
    const trap = Object.defineProperty(bare(), 'nodes', {
      enumerable: true,
      get: () => {
        throw new Error('boom')
      },
    })
    expect(() => parseDocument(trap)).toThrow(DocumentError)
    expect(() => parseDocument(trap)).toThrow(/could not be read \(boom\)/)

    const { proxy, revoke } = Proxy.revocable(bare(), {})
    revoke()
    expect(() => parseDocument(proxy)).toThrow(DocumentError)
  })
})

describe('parseDocument leaves a sound document alone', () => {
  it('a new, blank document', () => {
    const doc = createDocument('Blank')
    const result = expectSound(doc)
    expect(result.warnings).toEqual([])
    expect(result.repairs).toBe(0)
    expect(result.doc).toEqual(doc)
  })

  it('a document that uses every property of the model', () => {
    const result = expectSound(FULL)
    expect(result.warnings).toEqual([])
    expect(result.doc).toEqual(FULL)
  })

  it('the same document as JSON text, with or without a byte-order mark', () => {
    // As a file holds it: a text that this build saved says of which kind the sides of its connectors are.
    const saved = JSON.parse(serializeDocument(FULL)) as unknown
    for (const text of [JSON.stringify(saved), `\ufeff${JSON.stringify(saved)}`, `\n  ${JSON.stringify(saved, null, 4)}\n`]) {
      const result = parseDocument(text)
      expect(result.warnings).toEqual([])
      expect(result.doc).toEqual(FULL)
    }
  })

  it('returns fresh objects and does not touch its input', () => {
    const input = full()
    const before = clone(input)
    const { doc } = parseDocument(input)
    expect(input).toEqual(before)
    expect(doc.nodes.n_a).not.toBe(at(input, 'nodes').n_a)
    expect(doc.nodes.n_a.style).not.toBe(at(input, 'nodes', 'n_a').style)
    expect(doc.edges.e_ab.waypoints).not.toBe(at(input, 'edges', 'e_ab').waypoints)
    expect(doc.views[0].pose.position).not.toBe(at(input, 'views', 0, 'pose').position)
  })

  it('keeps what the app itself produces: documents built with the model factories', () => {
    const doc = createDocument('Built')
    const upper = createLayer('Upper', 1)
    doc.layers.push(upper)
    for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
      // An artwork shape is made from its artwork: without any there is nothing to draw (and nothing to keep).
      const what = kind === 'art' ? { artSvg: ARTWORK } : { kind }
      const node = createNode({ ...what, layerId: kind === 'cloud' ? upper.id : doc.layers[0].id, x: 10, z: 20 })
      expect(node.kind).toBe(kind)
      doc.nodes[node.id] = node
    }
    for (const concept of CONCEPTS) {
      const node = createNode({ concept: concept.id, layerId: doc.layers[0].id })
      doc.nodes[node.id] = node
    }
    const ids = Object.keys(doc.nodes)
    const edge = createEdge({ source: ids[0], target: ids[1], flow: { enabled: false }, waypoints: [{ x: 5, z: 5 }] })
    doc.edges[edge.id] = edge
    const result = expectSound(doc)
    expect(result.warnings).toEqual([])
    expect(result.doc).toEqual(doc)
  })

  it('keeps empty optional parts as they are, rather than dropping or filling them', () => {
    const input = full()
    at(input, 'nodes', 'n_a').sim = {}
    at(input, 'edges', 'e_ab').flow = {}
    at(input, 'edges', 'e_ab').waypoints = []
    const result = parseDocument(input)
    expect(result.warnings).toEqual([])
    expect(result.doc.nodes.n_a.sim).toEqual({})
    expect(result.doc.edges.e_ab.flow).toEqual({})
    expect(result.doc.edges.e_ab.waypoints).toEqual([])
  })

  it('reads JSON null in an optional place as "not there", without complaint', () => {
    const input = full()
    Object.assign(at(input, 'nodes', 'n_a'), { concept: null, sim: null, imageSrc: null, locked: null })
    Object.assign(at(input, 'edges', 'e_ab'), { flow: null, waypoints: null })
    at(input, 'nodes', 'n_b').sim = { role: null, rate: 3 }
    const result = parseDocument(input)
    expect(result.warnings).toEqual([])
    expect(result.doc.nodes.n_a).not.toHaveProperty('concept')
    expect(result.doc.nodes.n_a).not.toHaveProperty('sim')
    expect(result.doc.nodes.n_a).not.toHaveProperty('imageSrc')
    expect(result.doc.nodes.n_a).not.toHaveProperty('locked')
    expect(result.doc.edges.e_ab).not.toHaveProperty('flow')
    expect(result.doc.edges.e_ab).not.toHaveProperty('waypoints')
    expect(result.doc.nodes.n_b.sim).toEqual({ rate: 3 })
  })
})

describe('parseDocument fills in what is missing', () => {
  it('builds a whole document around nothing but the marker', () => {
    const result = expectSound({ format: 'superglass' })
    expect(result.doc.name).toBe('Untitled diagram')
    expect(result.doc.layers).toHaveLength(1)
    expect(result.doc.groundLayerId).toBe(result.doc.layers[0].id)
    expect(result.doc.settings).toEqual(DEFAULT_SETTINGS)
    expect(result.doc.nodes).toEqual({})
    expect(result.doc.edges).toEqual({})
    expect(result.doc.views).toEqual([])
    expect(result.doc.id).toMatch(/^d_[a-z0-9]{8}$/)
    expect(result.warnings).toEqual([
      'The format version was missing; read as version 1.',
      'Diagram: filled in the missing "id", "name", "layers", "groundLayerId", "nodes", "edges" and 2 more.',
    ])
  })

  it('completes a terse hand-written shape from the defaults of its kind, with one warning per shape', () => {
    const result = expectSound(handwritten())
    expect(result.warnings).toEqual([
      'Shape "a": filled in the missing "lift", "size", "rotation" and "style".',
      'Shape "b": filled in the missing "lift", "size", "rotation" and "style".',
    ])
    expect(result.doc.nodes.a).toEqual(createNode({ id: 'a', layerId: 'l_1', kind: 'roundedBox', label: 'A', x: 0, z: 0 }))
    expect(result.doc.nodes.b).toEqual(createNode({ id: 'b', layerId: 'l_1', kind: 'cylinder', label: 'B', x: 300, z: 0 }))
  })

  it('uses the concept preset for defaults, as creating the shape would have', () => {
    const input = handwritten()
    at(input, 'nodes').a = { layerId: 'l_1', concept: 'cache', position: { x: 0, z: 0 } }
    const { doc, warnings } = expectSound(input)
    // A file that names a concept and no kind gets the concept's basic shape, whatever pictures the themes have.
    const expected = createNode({ id: 'a', layerId: 'l_1', concept: 'cache', label: '', theme: CLASSIC_THEME })
    delete expected.sim
    expect(doc.nodes.a).toEqual(expected)
    expect(doc.nodes.a.kind).toBe('cylinder')
    expect(doc.nodes.a.style.fill).toBe('#ff6b63')
    expect(warnings[0]).toBe('Shape "a": filled in the missing "kind", "label", "lift", "size", "rotation" and "style".')
  })

  it('names the missing parts of nested objects by their path', () => {
    const input = full()
    delete at(input, 'nodes', 'n_a', 'style').bold
    delete at(input, 'nodes', 'n_a', 'size').height
    delete at(input, 'settings', 'sim').seed
    delete at(input, 'views', 0, 'pose').zoom
    delete at(input, 'edges', 'e_ab', 'target').side
    const result = expectSound(input)
    expect(result.warnings).toEqual([
      'Shape "n_a": filled in the missing "size.height" and "style.bold".',
      // The end said where along its side it attaches. Without a side there is no such place.
      'Connector "e_ab": "target.offset" only applies to the sides n, s, e and w, not to "auto"; ignored.',
      'Connector "e_ab": filled in the missing "target.side".',
      'Settings: filled in the missing "sim.seed".',
      'Saved view "v_1": filled in the missing "pose.zoom".',
    ])
    expect(result.doc.nodes.n_a.style.bold).toBe(false)
    // The shape was made from the "service" concept, whose preset is taller than a plain image.
    expect(result.doc.nodes.n_a.size.height).toBe(44)
    expect(result.doc.settings.sim.seed).toBe(1)
    expect(result.doc.views[0].pose.zoom).toBe(1)
    expect(result.doc.edges.e_ab.target).toEqual({ nodeId: 'n_b', side: 'auto', rise: 1, inside: 'n_s', insideAt: { side: 'w', offset: 1 } })
  })

  it('says nothing more about the fields of an object that is missing altogether', () => {
    const input = full()
    at(input, 'nodes', 'n_a').style = 'bold please'
    delete at(input, 'nodes', 'n_b').position
    const result = expectSound(input)
    expect(result.warnings).toEqual([
      'Shape "n_a": "style" was "bold please", not an object; used the defaults.',
      'Shape "n_b": filled in the missing "position".',
    ])
    expect(result.doc.nodes.n_b.position).toEqual({ x: 0, z: 0 })
  })

  it('reads a setting that older files do not have as its default, without complaint', () => {
    // Shadows became a setting after diagrams were already being saved.
    const older = full()
    delete at(older, 'settings').showShadows
    const result = expectSound(older)
    expect(result.warnings).toEqual([])
    expect(result.doc.settings.showShadows).toBe(false)
    expect(result.doc).toEqual({ ...FULL, settings: { ...FULL.settings, showShadows: false } })

    // Present, it is checked like any other setting.
    const wrong = full()
    at(wrong, 'settings').showShadows = 'dramatic'
    const repaired = expectSound(wrong)
    expect(repaired.doc.settings.showShadows).toBe(false)
    expect(repaired.warnings).toEqual(['Settings: "showShadows" was "dramatic", not true or false; ignored.'])

    const kept = expectSound(full())
    expect(kept.doc.settings.showShadows).toBe(true)
  })

  it('guarantees a layer and a ground layer', () => {
    for (const layers of [[], 'none', [null, 7, 'x']]) {
      const { doc, warnings } = expectSound(handwritten({ layers }))
      expect(doc.layers).toEqual([createLayer('Layer 1', 0, 'l_1')])
      expect(doc.groundLayerId).toBe('l_1')
      expect(warnings).toContain('The diagram had no usable layers; added one.')
    }
    const { doc, warnings } = expectSound(handwritten({ groundLayerId: 'basement' }))
    expect(doc.groundLayerId).toBe('l_1')
    expect(warnings).toContain('Diagram: the ground layer "basement" does not exist; used the bottom layer.')
  })

  it('moves shapes whose layer does not exist onto the ground layer', () => {
    const input = full()
    at(input, 'nodes', 'n_a').layerId = 'l_gone'
    at(input, 'nodes', 'n_b').layerId = { id: 'l_top' }
    const { doc, warnings } = expectSound(input)
    expect(doc.nodes.n_a.layerId).toBe('l_top')
    expect(doc.nodes.n_b.layerId).toBe('l_top')
    expect(warnings).toEqual([
      'Shape "n_a": the layer "l_gone" does not exist; moved it to the ground layer.',
      'Shape "n_b": "layerId" was an object, not the id of a layer; moved it to the ground layer.',
      // "n_a" left the layer of the other shape of its group: neither is in a group any more.
      'Ungrouped 2 shapes: each was the only shape of its group on its layer.',
    ])
  })
})

describe('parseDocument reads the format version', () => {
  it.each([
    [undefined, 'The format version was missing; read as version 1.'],
    ['1', 'The format version was "1"; read as version 1.'],
    [1.9, 'The format version was 1.9; read as version 1.'],
    [0, 'The format version was 0; read as version 1.'],
    [-3, 'The format version was -3; read as version 1.'],
    ['latest', 'The format version was "latest"; read as version 1.'],
    [{ major: 1 }, 'The format version was an object; read as version 1.'],
  ])('version %j', (version, warning) => {
    const input = full()
    if (version === undefined) delete input.version
    else input.version = version
    const { doc, warnings } = expectSound(input)
    expect(doc.version).toBe(1)
    expect(warnings).toEqual([warning])
  })

  it('always writes the current version', () => {
    expect(DOCUMENT_VERSION).toBe(1)
    expect(JSON.parse(serializeDocument(createDocument())).version).toBe(DOCUMENT_VERSION)
  })
})

describe('parseDocument keeps count when a file is beyond the pale', () => {
  it('lists a limited number of warnings but counts every repair', () => {
    const nodes = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`n${i}`, { kind: 'no such kind' }]))
    const { doc, warnings, repairs } = expectSound(handwritten({ nodes }))
    expect(Object.keys(doc.nodes)).toHaveLength(1000)
    expect(warnings).toHaveLength(LIMITS.warnings)
    // Two for every shape: its kind, and the fields that were filled in.
    expect(repairs).toBe(2000)
  })
})

describe('parseDocument reads a drawing under every word of its marks', () => {
  /** A drawing with a shape of parts, as the app writes it. */
  const figures = createDocument('Figures')
  const figure = createNode({ layerId: figures.layers[0].id, parts: partsOf(LEGO_PERSON) })
  figures.nodes[figure.id] = figure
  const written = serializeDocument(figures)
  const asWritten = parseDocument(written)

  /** The written drawing with one mark as its "format" and one as the key of its shape's parts. */
  function marked(format: string, partsKey: string): string {
    const raw = JSON.parse(written) as { format: string; nodes: Record<string, { parts: Record<string, unknown> }> }
    const { [markWritten('parts')]: form, ...rest } = raw.nodes[figure.id].parts
    raw.nodes[figure.id].parts = { [partsKey]: form, ...rest }
    raw.format = format
    return JSON.stringify(raw)
  }

  it('opens a drawing that says the new word in its format: the same drawing, with no warning', () => {
    expect(asWritten.warnings).toEqual([])
    for (const mark of marksRead('drawing')) {
      const read = parseDocument(marked(mark, markWritten('parts')))
      expect(read.doc).toEqual(asWritten.doc)
      expect(read.warnings).toEqual([])
    }
  })

  it('opens a drawing whose shape of parts says the new key: the figure stands, with no warning', () => {
    for (const key of marksRead('parts')) {
      const read = parseDocument(marked(markWritten('drawing'), key))
      expect(read.warnings).toEqual([])
      expect(read.doc.nodes[figure.id].parts).toEqual(figure.parts)
    }
  })

  it('writes a drawing that was read with the new marks to the same bytes as the one that was read with the earlier ones', () => {
    for (const mark of marksRead('drawing')) {
      for (const key of marksRead('parts')) expect(serializeDocument(parseDocument(marked(mark, key)).doc)).toBe(written)
    }
  })
})

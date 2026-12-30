import { beforeAll, describe, expect, it } from 'vitest'
import { parseArtwork, registerShapeTheme, serializeArtwork } from '../art'
import robot from '../art/testing/robot.svg?raw'
import { LOOKS_ASKED } from '../look/kept'
import { CONCEPTS, createDocument, createEdge, createLayer, createNode, KINDS } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import { marksRead, markWritten } from '../model/formatMarks'
import { TEXT_SIZE_BOUNDS } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { buildFragment, fragmentBounds, parseFragment, retargetFragment, serializeFragment } from './fragment'

function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  const nodes = [
    createNode({ id: 'a', layerId: 'base', x: 0, z: 0, label: 'Client' }),
    createNode({ id: 'b', layerId: 'base', kind: 'diamond', x: 300, z: 0, label: 'Route', style: { fill: '#ff6b63' } }),
    createNode({ id: 'c', layerId: 'mid', kind: 'cylinder', x: 300, z: 200, label: 'Store', sim: { role: 'sink' } }),
    createNode({ id: 'd', layerId: 'top', x: 0, z: 0, label: 'Elsewhere' }),
  ]
  for (const n of nodes) doc.nodes[n.id] = n
  const edges = [
    createEdge({ id: 'ab', source: 'a', target: 'b', label: 'asks', style: { dash: 'dashed' } }),
    createEdge({ id: 'bc', source: 'b', target: 'c', waypoints: [{ x: 300, z: 100 }] }),
    createEdge({ id: 'cd', source: 'c', target: 'd' }),
  ]
  for (const e of edges) doc.edges[e.id] = e
  return doc
}

describe('buildFragment', () => {
  it('takes the picked shapes and only the connectors that run between them', () => {
    const fragment = buildFragment(sample(), ['b', 'a'], 'base')!
    expect(fragment.nodes.map((n) => n.id)).toEqual(['a', 'b'])
    expect(fragment.edges.map((e) => e.id)).toEqual(['ab'])
  })

  it('copies, so later edits to the document do not reach the fragment', () => {
    const doc = sample()
    const fragment = buildFragment(doc, ['a'], 'base')!
    expect(fragment.nodes[0]).not.toBe(doc.nodes.a)
    expect(fragment.nodes[0]).toEqual(doc.nodes.a)
  })

  it('has nothing to copy without shapes', () => {
    expect(buildFragment(sample(), [], 'base')).toBeNull()
    expect(buildFragment(sample(), ['nope'], 'base')).toBeNull()
  })

  it('records how far each layer is from the active one', () => {
    expect(buildFragment(sample(), ['a', 'c'], 'base')!.layerOffsets).toEqual({ base: 0, mid: 1 })
    expect(buildFragment(sample(), ['a', 'c'], 'mid')!.layerOffsets).toEqual({ base: -1, mid: 0 })
  })

  it('anchors on the nearest layer of the fragment when the active layer has none of the shapes', () => {
    expect(buildFragment(sample(), ['a', 'c'], 'top')!.layerOffsets).toEqual({ base: -1, mid: 0 })
    expect(buildFragment(sample(), ['c', 'd'], 'base')!.layerOffsets).toEqual({ mid: 0, top: 1 })
  })
})

describe('serializeFragment and parseFragment', () => {
  it('round-trips shapes and connectors exactly', () => {
    const fragment = buildFragment(sample(), ['a', 'b', 'c'], 'base')!
    const text = serializeFragment(fragment)
    expect(JSON.parse(text)).toMatchObject({ superglass: 'fragment', version: 1 })
    expect(parseFragment(text)).toEqual(fragment)
  })

  /** The text of a copy with another value where it says the look of its drawing; with none given, a text that does not say it. */
  const sayingLook = (text: string, ...value: unknown[]): string => {
    const { palette: _said, ...rest } = JSON.parse(text)
    return JSON.stringify(value.length > 0 ? { ...rest, palette: value[0] } : rest)
  }

  it.each(LOOKS_ASKED)('says the look of the drawing that it was copied from (%s), in memory as in its text, and writes the text it read to the same bytes', (look) => {
    const doc = sample()
    if (look !== 'none') doc.settings.palette = look
    const fragment = buildFragment(doc, ['a', 'b', 'c'], 'base')!
    const text = serializeFragment(fragment)
    expect([fragment.palette, JSON.parse(text).palette]).toEqual([look, look])
    expect(parseFragment(text)).toEqual(fragment)
    expect(serializeFragment(parseFragment(text)!)).toBe(text)
  })

  it('reads a text that does not say the look of its drawing as a copy that does not say it, with everything else of it', () => {
    const fragment = buildFragment(sample(), ['a', 'b', 'c'], 'base')!
    const { palette: _said, ...rest } = fragment
    const read = parseFragment(sayingLook(serializeFragment(fragment)))!
    expect(read).toEqual(rest)
    expect('palette' in read).toBe(false)
  })

  it.each([
    ['a list', ['dark']],
    ['a number', 7],
    ['a record', { look: 'dark' }],
    ['nothing', null],
    ['a look in capitals', 'DARK'],
    ['a word of 10,000 letters', String.fromCodePoint(100).repeat(10_000)],
    // Names that every object has, by their code points.
    ['the name of the prototype', String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95)],
    ['the name of the constructor', String.fromCodePoint(99, 111, 110, 115, 116, 114, 117, 99, 116, 111, 114)],
    ['the name of a method', String.fromCodePoint(116, 111, 83, 116, 114, 105, 110, 103)],
  ])('reads %s where the look is said as a text that does not say it', (_what, value) => {
    const text = serializeFragment(buildFragment(sample(), ['a', 'b', 'c'], 'base')!)
    expect(parseFragment(sayingLook(text, value))).toEqual(parseFragment(sayingLook(text)))
  })

  it('says no to text that is not a fragment', () => {
    expect(parseFragment('hello')).toBeNull()
    expect(parseFragment('{"superglass":"fragment"')).toBeNull()
    expect(parseFragment('{"arch3d":"document","nodes":[]}')).toBeNull()
    expect(parseFragment('{"superglass":"fragment","nodes":"lots"}')).toBeNull()
    expect(parseFragment('{"superglass":"fragment","nodes":[]}')).toBeNull()
    expect(parseFragment('["arch3d"]')).toBeNull()
  })

  it('takes a copied text whose mark stands under either word, and writes it to the same bytes', () => {
    const fragment = buildFragment(sample(), ['a', 'b', 'c'], 'base')!
    const text = serializeFragment(fragment)
    const head = `{"${markWritten('fragment')}":"fragment",`
    expect(text.startsWith(head)).toBe(true)
    for (const key of marksRead('fragment')) {
      const read = parseFragment(text.replace(head, `{"${key}":"fragment",`))
      expect(read).toEqual(fragment)
      expect(serializeFragment(read!)).toBe(text)
      // To the letter: the key in other capitals, and another value under the key, mark no fragment.
      expect(parseFragment(text.replace(head, `{"${key.toUpperCase()}":"fragment","note":"${key}",`))).toBeNull()
      expect(parseFragment(text.replace(head, `{"${key}":"document",`))).toBeNull()
    }
  })

  it('takes a text that carries the mark under both words for no fragment', () => {
    const text = serializeFragment(buildFragment(sample(), ['a'], 'base')!)
    const both = marksRead('fragment').map((key) => `"${key}":"fragment",`).join('')
    expect(parseFragment(text.replace(`{"${markWritten('fragment')}":"fragment",`, `{${both}`))).toBeNull()
  })

  it('fills in whatever a shape leaves out', () => {
    const parsed = parseFragment('{"superglass":"fragment","nodes":[{"id":"x","kind":"diamond"}]}')!
    expect(parsed.nodes).toHaveLength(1)
    expect(parsed.nodes[0]).toMatchObject({
      id: 'x',
      kind: 'diamond',
      label: 'Decision',
      position: { x: 0, z: 0 },
      size: { width: 150, depth: 110 },
      rotation: 0,
      lift: 0,
    })
    expect(parsed.nodes[0].style.fill).toBe('#2fc55e')
    expect(parsed.edges).toEqual([])
    expect(parsed.layerOffsets).toEqual({ '': 0 })
  })

  it('drops shapes it cannot make sense of and connectors that lost an end', () => {
    const text = JSON.stringify({
      superglass: 'fragment',
      nodes: [
        { id: 'ok', kind: 'box' },
        { id: 'bad', kind: 'spaceship' },
        { kind: 'box' },
        'nonsense',
        { id: 'ok', kind: 'box' },
      ],
      edges: [
        { id: 'e1', source: { nodeId: 'ok' }, target: { nodeId: 'bad' } },
        // A loop on a shape that the text does not hold has lost both its ends.
        { id: 'e2', source: { nodeId: 'gone' }, target: { nodeId: 'gone' } },
        null,
      ],
    })
    const parsed = parseFragment(text)!
    expect(parsed.nodes.map((n) => n.id)).toEqual(['ok'])
    expect(parsed.edges).toEqual([])
  })

  it('keeps a connector from a shape to itself: its sides, its label, its bend points and its role in a run', () => {
    const doc = sample()
    const loop = createEdge({ id: 'again', source: 'a', target: 'a', sourceSide: 'e', label: 'again', waypoints: [{ x: 150, z: -150 }, { x: -50, z: -150 }] })
    doc.edges.again = { ...loop, factory: { role: 'flow' } }
    const fragment = buildFragment(doc, ['a', 'b'], 'base')!
    expect(fragment.edges.map((e) => e.id)).toEqual(['ab', 'again'])
    const read = parseFragment(serializeFragment(fragment))!
    expect(read.edges.map((e) => e.id)).toEqual(['ab', 'again'])
    expect(read.edges[1]).toEqual(doc.edges.again)
  })

  it('reads ten thousand loops on one shape, each once and each with no more bend points than a connector may bring', () => {
    // What bounds the work: the length of the text, and 64 bend points a connector.
    const loops = Array.from({ length: 10_000 }, (_, i) => ({
      id: `loop${i}`,
      source: { nodeId: 'ok' },
      target: { nodeId: 'ok' },
      waypoints: Array.from({ length: 65 }, (_, j) => ({ x: j, z: i })),
    }))
    const text = JSON.stringify({ superglass: 'fragment', nodes: [{ id: 'ok', kind: 'box' }], edges: [...loops, loops[0]] })
    const parsed = parseFragment(text)!
    expect(parsed.edges).toHaveLength(10_000)
    expect(parsed.edges.every((e) => e.source.nodeId === 'ok' && e.target.nodeId === 'ok')).toBe(true)
    expect(parsed.edges.reduce((points, e) => points + (e.waypoints?.length ?? 0), 0)).toBe(10_000 * 64)
  })

  it('repairs values of the wrong type or out of range', () => {
    const text = JSON.stringify({
      superglass: 'fragment',
      nodes: [
        {
          id: 'a',
          kind: 'box',
          label: 42,
          position: { x: 'left', z: Number.NaN },
          size: { width: -5, depth: 1e12, height: 'tall' },
          lift: -30,
          style: { fill: 'javascript:alert(1)', opacity: 7, bold: 'yes', strokeWidth: 3 },
          sim: { role: 'boss', rate: 2 },
          locked: true,
        },
        { id: 'b', kind: 'box' },
      ],
      edges: [
        {
          id: 'e',
          source: { nodeId: 'a', side: 'sideways' },
          target: { nodeId: 'b', side: 'w' },
          routing: 'zigzag',
          style: { color: 'red', width: 9999, dash: 'dotted' },
          waypoints: [{ x: 1, z: 2 }, { x: 'no' }, 7],
        },
      ],
      layerOffsets: { '': 'up' },
    })
    const parsed = parseFragment(text)!
    const a = parsed.nodes[0]
    expect(a.label).toBe('Box')
    expect(a.position).toEqual({ x: 0, z: 0 })
    expect(a.size).toEqual({ width: 1, depth: 100000, height: 28 })
    expect(a.lift).toBe(0)
    expect(a.style).toMatchObject({ fill: '#dfe5ee', opacity: 1, bold: true, strokeWidth: 3 })
    expect(a.sim).toEqual({ rate: 2 })
    expect(a.locked).toBeUndefined()
    const e = parsed.edges[0]
    expect(e.source).toEqual({ nodeId: 'a', side: 'auto' })
    expect(e.target).toEqual({ nodeId: 'b', side: 'w' })
    expect(e.routing).toBe('orthogonal')
    expect(e.style).toMatchObject({ color: 'auto', width: 100, dash: 'dotted' })
    expect(e.waypoints).toEqual([{ x: 1, z: 2 }])
    expect(parsed.layerOffsets).toEqual({ '': 0 })
  })

  it('keeps embedded pictures and refuses remote ones', () => {
    const picture = 'data:image/png;base64,AAAA'
    const text = JSON.stringify({
      superglass: 'fragment',
      nodes: [
        { id: 'in', kind: 'image', imageSrc: picture },
        { id: 'out', kind: 'image', imageSrc: 'https://example.com/tracker.png' },
      ],
    })
    const parsed = parseFragment(text)!
    expect(parsed.nodes[0].imageSrc).toBe(picture)
    expect(parsed.nodes[1].imageSrc).toBeUndefined()
  })

  it('keeps the concept a shape came from without re-applying its look', () => {
    const doc = createDocument('Test')
    const concept = CONCEPTS[0]
    const made = createNode({ id: 's', layerId: doc.layers[0].id, concept: concept.id, style: { fill: '#123456' } })
    doc.nodes.s = made
    const parsed = parseFragment(serializeFragment(buildFragment(doc, ['s'], doc.layers[0].id)!))!
    expect(parsed.nodes[0].concept).toBe(concept.id)
    expect(parsed.nodes[0].style.fill).toBe('#123456')
    expect(parseFragment('{"superglass":"fragment","nodes":[{"id":"x","kind":"box","concept":"unicorn"}]}')!.nodes[0].concept).toBeUndefined()
  })

  /** A copy of the three shapes in which the connector `ab` says this size for its text and the shape `a` for its name. */
  function copyAt(size: number) {
    const doc = sample()
    doc.edges.ab.style.fontSize = size
    doc.nodes.a.style.fontSize = size
    return buildFragment(doc, ['a', 'b', 'c'], 'base')!
  }
  /** What a copy that was read says as the size of the text of the connector `ab` and of the name of the shape `a`. */
  const sizesOf = (read: ReturnType<typeof parseFragment>) => [read?.edges.find(({ id }) => id === 'ab')?.style.fontSize, read?.nodes.find(({ id }) => id === 'a')?.style.fontSize]

  it.each([40, 500, TEXT_SIZE_BOUNDS.most])('a connector that says %s as the size of its text comes back with it, and so does a shape with that size of its name', (size) => {
    expect(sizesOf(parseFragment(serializeFragment(copyAt(size))))).toEqual([size, size])
  })

  it('a connector that says no size comes back with none, and its copy carries no size of the drawing it came from', () => {
    const doc = sample()
    doc.settings.connectorFontSize = 20
    const text = serializeFragment(buildFragment(doc, ['a', 'b', 'c'], 'base')!)
    expect(text).toBe(serializeFragment(buildFragment({ ...sample(), id: doc.id }, ['a', 'b', 'c'], 'base')!))
    expect(parseFragment(text)!.edges.map((edge) => 'fontSize' in edge.style)).toEqual([false, false])
  })

  it.each([
    ['0', TEXT_SIZE_BOUNDS.least],
    ['-5', TEXT_SIZE_BOUNDS.least],
    ['0.5', TEXT_SIZE_BOUNDS.least],
    ['5000', TEXT_SIZE_BOUNDS.most],
    ['1e9', TEXT_SIZE_BOUNDS.most],
    ['1e400', undefined],
    ['null', undefined],
    ['true', undefined],
    ['"large"', undefined],
    ['"40"', undefined],
    ['[40]', undefined],
    ['{"size":40}', undefined],
  ])('a copied text that says %s as a text size is read without a throw: a number is held from 1 to 1000, anything else is left out', (written, kept) => {
    const text = serializeFragment(copyAt(40)).replaceAll('"fontSize":40', `"fontSize":${written}`)
    // The connector and the shape each say it once.
    expect(text.split(`"fontSize":${written}`)).toHaveLength(3)
    const read = parseFragment(text)
    // A shape always has a size of its name: where the text says none that can be read, the one of a new shape.
    expect(sizesOf(read)).toEqual([kept, kept ?? createNode({ layerId: 'base' }).style.fontSize])
    expect('fontSize' in read!.edges.find(({ id }) => id === 'ab')!.style).toBe(kept !== undefined)
  })

  /** The text of a copy of the three shapes in which the connector `ab` says these colours for its text and for the plate under it. */
  function copyIn(textColor: string, textBackground: string): string {
    const doc = sample()
    Object.assign(doc.edges.ab.style, { textColor, textBackground })
    return serializeFragment(buildFragment(doc, ['a', 'b', 'c'], 'base')!)
  }
  /** What a copy that was read says as the colour of the text of the connector `ab` and of the plate under it. */
  const textColoursOf = (read: ReturnType<typeof parseFragment>) => {
    const style = read!.edges.find(({ id }) => id === 'ab')!.style
    return { textColor: style.textColor, textBackground: style.textBackground, said: ['textColor', 'textBackground'].filter((key) => key in style) }
  }

  it('a connector that says a colour for its text and for the plate under it comes back with both', () => {
    expect(textColoursOf(parseFragment(copyIn('#ffe066', '#1A2')))).toEqual({ textColor: '#ffe066', textBackground: '#1A2', said: ['textColor', 'textBackground'] })
  })

  it('a connector that says neither comes back with neither', () => {
    expect(textColoursOf(parseFragment(serializeFragment(buildFragment(sample(), ['a', 'b', 'c'], 'base')!))).said).toEqual([])
  })

  it.each(['"red"', '"auto"', '"None"', '"NONE"', '" none"', '"none "', '"#12345"', '7', 'null', 'true', '["none"]', '["#ffffff"]', '{"colour":"#ffffff"}'])(
    'a copied text that says %s as the colour of the text of a connector or of the plate under it is read without a throw, and the colour is left out',
    (written) => {
      for (const [field, other] of [['textColor', 'textBackground'], ['textBackground', 'textColor']] as const) {
        const text = copyIn('#ffe066', '#101820').replace(`"${field}":"${field === 'textColor' ? '#ffe066' : '#101820'}"`, `"${field}":${written}`)
        expect(text).toContain(`"${field}":${written}`)
        expect(textColoursOf(parseFragment(text)).said).toEqual([other])
      }
    },
  )

  /** What a copy that was read says of the plate under the text of the connector `ab`: its word and its colour. */
  const plateOf = (read: ReturnType<typeof parseFragment>) => {
    const style = read!.edges.find(({ id }) => id === 'ab')!.style
    return { textPlate: style.textPlate, textBackground: style.textBackground, said: ['textPlate', 'textBackground'].filter((key) => key in style) }
  }
  /** The text of a copy in which the connector `ab` says this word for its plate beside a colour of that plate. */
  function copyWithPlate(word: string): string {
    const doc = sample()
    Object.assign(doc.edges.ab.style, { textBackground: '#101820', textPlate: word })
    return serializeFragment(buildFragment(doc, ['a', 'b', 'c'], 'base')!)
  }

  it('a connector that says that no plate is drawn under its text comes back with the word, with and without a colour of its plate', () => {
    expect(plateOf(parseFragment(copyWithPlate('none')))).toEqual({ textPlate: 'none', textBackground: '#101820', said: ['textPlate', 'textBackground'] })
    const alone = copyWithPlate('none').replace('"textBackground":"#101820",', '')
    expect(alone).not.toContain('#101820')
    expect(plateOf(parseFragment(alone))).toEqual({ textPlate: 'none', textBackground: undefined, said: ['textPlate'] })
  })

  it('a connector that says another short word for its plate comes back with that word', () => {
    expect(plateOf(parseFragment(copyWithPlate('Later-word')))).toMatchObject({ textPlate: 'Later-word', textBackground: '#101820' })
  })

  it('a copied text of the earlier form, with the word none where the colour of the plate stands, is read as the word for no plate', () => {
    const earlier = copyIn('#ffe066', '#101820').replace('"textBackground":"#101820"', '"textBackground":"none"')
    expect(earlier).toContain('"textBackground":"none"')
    expect(plateOf(parseFragment(earlier))).toEqual({ textPlate: 'none', textBackground: undefined, said: ['textPlate'] })
  })

  it.each(['" none"', '"none "', '7', 'true', 'null', '["none"]', '{"none":true}', `"${'a'.repeat(41)}"`])('a copied text that says %s as the word for the plate is read without a throw, and the word is left out', (written) => {
    const text = copyWithPlate('none').replace('"textPlate":"none"', `"textPlate":${written}`)
    expect(text).toContain(`"textPlate":${written}`)
    expect(plateOf(parseFragment(text))).toEqual({ textPlate: undefined, textBackground: '#101820', said: ['textBackground'] })
  })

  it('a copied text that says the word none as the colour of the text of a connector is read without a throw, and the colour is left out', () => {
    const text = copyIn('#ffe066', '#101820').replace('"textColor":"#ffe066"', '"textColor":"none"')
    expect(text).toContain('"textColor":"none"')
    expect(textColoursOf(parseFragment(text)).said).toEqual(['textBackground'])
  })
})

describe('retargetFragment', () => {
  it('puts a single-layer fragment on the active layer', () => {
    const doc = sample()
    const fragment = buildFragment(doc, ['a', 'b'], 'base')!
    expect(retargetFragment(fragment, doc, 'top').nodes.map((n) => n.layerId)).toEqual(['top', 'top'])
  })

  it('keeps the storeys of a fragment that spans layers', () => {
    const doc = sample()
    const fragment = buildFragment(doc, ['a', 'c'], 'base')!
    expect(retargetFragment(fragment, doc, 'base').nodes.map((n) => n.layerId)).toEqual(['base', 'mid'])
    expect(retargetFragment(fragment, doc, 'mid').nodes.map((n) => n.layerId)).toEqual(['mid', 'top'])
  })

  it('stops at the ends of the stack', () => {
    const doc = sample()
    const fragment = buildFragment(doc, ['a', 'c'], 'base')!
    expect(retargetFragment(fragment, doc, 'top').nodes.map((n) => n.layerId)).toEqual(['top', 'top'])
    const flat = createDocument('Flat')
    expect(retargetFragment(fragment, flat, flat.layers[0].id).nodes.map((n) => n.layerId)).toEqual([
      flat.layers[0].id,
      flat.layers[0].id,
    ])
  })

  it('keeps shapes off layers that are hidden or locked', () => {
    const doc = sample()
    const fragment = buildFragment(doc, ['a', 'c'], 'base')!
    doc.layers[1].visible = false
    expect(retargetFragment(fragment, doc, 'base').nodes.map((n) => n.layerId)).toEqual(['base', 'base'])
    doc.layers[1].visible = true
    doc.layers[1].locked = true
    expect(retargetFragment(fragment, doc, 'base').nodes.map((n) => n.layerId)).toEqual(['base', 'base'])
  })

  it('unlocks the copies and leaves the fragment itself untouched', () => {
    const doc = sample()
    doc.nodes.a.locked = true
    const fragment = buildFragment(doc, ['a'], 'base')!
    const placed = retargetFragment(fragment, doc, 'mid')
    expect(placed.nodes[0].locked).toBeUndefined()
    expect(fragment.nodes[0].locked).toBe(true)
    expect(fragment.nodes[0].layerId).toBe('base')
  })
})

describe('the diagram inside a shape', () => {
  /** The sample with a diagram inside `a`. */
  function exploding(): ArchDocument {
    const doc = sample()
    doc.diagrams = { inner: newSubDiagram('Inside Client', 'inner') }
    doc.nodes.a.explodesTo = 'inner'
    return doc
  }

  it('travels with a copy, so cutting a shape and pasting it back keeps what is inside it', () => {
    const doc = exploding()
    const parsed = parseFragment(serializeFragment(buildFragment(doc, ['a', 'b'], 'base')!))!
    expect(parsed.nodes.map((n) => n.explodesTo)).toEqual(['inner', undefined])
    expect(retargetFragment(parsed, doc, 'mid').nodes.map((n) => n.explodesTo)).toEqual(['inner', undefined])
  })

  it('is left behind when the shape is pasted into a document that does not have that diagram', () => {
    const parsed = parseFragment(serializeFragment(buildFragment(exploding(), ['a'], 'base')!))!
    const placed = retargetFragment(parsed, sample(), 'base')
    expect(placed.nodes[0].explodesTo).toBeUndefined()
    expect('explodesTo' in placed.nodes[0]).toBe(false)
    // The fragment itself is not changed by placing it.
    expect(parsed.nodes[0].explodesTo).toBe('inner')
  })

  it('is only ever a name: anything else in its place is dropped', () => {
    const parsed = parseFragment('{"superglass":"fragment","nodes":[{"id":"x","kind":"box","explodesTo":{"nodes":{}}},{"id":"y","kind":"box","explodesTo":""}]}')!
    expect(parsed.nodes.map((n) => 'explodesTo' in n)).toEqual([false, false])
  })
})

describe('shapes made of artwork', () => {
  const CRATE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 30" data-height="12"><rect x="2" y="2" width="36" height="26" fill="#ff9a3d" data-role="body"/></svg>'
  /** The robot as the app stores a picture someone brought in: in the canonical form of the artwork format. */
  const ROBOT = serializeArtwork(parseArtwork(robot).artwork!)

  beforeAll(() => {
    // Toys draws Slack; Crates draws Slack (differently) and the unit tests.
    registerShapeTheme({ id: 'toys', name: 'Toys', description: '' }, { slack: robot })
    registerShapeTheme({ id: 'crates', name: 'Crates', description: '' }, { slack: CRATE, 'unit-tests': CRATE })
  })

  /**
   * A one-layer diagram in a shape theme with Slack and Unit tests from the concept library, drawn the way the
   * theme draws them, and a shape made of a picture of its own.
   */
  function themed(theme: string): ArchDocument {
    const doc = createDocument('Themed')
    doc.layers = [createLayer('Base', 0, 'base')]
    doc.groundLayerId = 'base'
    doc.settings.shapeTheme = theme
    const nodes = [
      createNode({ id: 'slack', layerId: 'base', concept: 'slack', theme, x: 0, z: 0 }),
      createNode({ id: 'tests', layerId: 'base', concept: 'unit-tests', theme, x: 300, z: 0, label: 'Our tests' }),
      createNode({ id: 'own', layerId: 'base', artSvg: ROBOT, label: 'Robot', x: 600, z: 0 }),
    ]
    for (const n of nodes) doc.nodes[n.id] = n
    return doc
  }

  const look = (n: { kind: string; art?: string }) => ({ kind: n.kind, art: n.art })
  const copied = (doc: ArchDocument, ids = ['slack', 'tests', 'own']) => parseFragment(serializeFragment(buildFragment(doc, ids, 'base')!))!

  it('travel with what they are made of: built-in artwork by name, a picture of their own as text', () => {
    const doc = themed('toys')
    expect(look(doc.nodes.slack)).toEqual({ kind: 'art', art: 'toys/slack' })
    const fragment = buildFragment(doc, ['slack', 'tests', 'own'], 'base')!
    expect(fragment.theme).toBe('toys')
    const parsed = parseFragment(serializeFragment(fragment))!
    expect(parsed).toEqual(fragment)
    expect(parsed.nodes.map(look)).toEqual([
      { kind: 'art', art: 'toys/slack' },
      { kind: 'roundedBox', art: undefined },
      { kind: 'art', art: undefined },
    ])
    expect(parsed.nodes[2].artSvg).toBe(ROBOT)
  })

  it('keep the size and colour they were given', () => {
    const doc = themed('toys')
    doc.nodes.own = { ...doc.nodes.own, size: { width: 200, depth: 150, height: 40 }, style: { ...doc.nodes.own.style, fill: '#123456' } }
    const [own] = copied(doc, ['own']).nodes
    expect(own.size).toEqual({ width: 200, depth: 150, height: 40 })
    expect(own.style.fill).toBe('#123456')
  })

  it('have a picture of their own rewritten from what the artwork parser reads of it, and nothing else', () => {
    const hostile =
      '<svg viewBox="0 0 40 30" onload="alert(1)"><script>alert(2)</script>' +
      '<rect x="2" y="2" width="36" height="26" fill="#ff9a3d" onclick="alert(3)"/><foreignObject><b>hi</b></foreignObject></svg>'
    const text = JSON.stringify({ superglass: 'fragment', nodes: [{ id: 'x', kind: 'art', artSvg: hostile, label: 'Crate' }] })
    const [x] = parseFragment(text)!.nodes
    expect(x).toMatchObject({ kind: 'art', label: 'Crate', size: { width: 40, depth: 30 } })
    expect(x.artSvg).toBe(serializeArtwork(parseArtwork(hostile).artwork!))
    expect(x.artSvg).not.toMatch(/script|onload|onclick|alert|foreignObject/i)
    expect(x.artSvg).toContain('<rect x="2" y="2" width="36" height="26" fill="#ff9a3d"')
    // What is already in that form comes back letter for letter.
    expect(parseFragment(JSON.stringify({ superglass: 'fragment', nodes: [{ id: 'y', kind: 'art', artSvg: ROBOT }] }))!.nodes[0].artSvg).toBe(ROBOT)
  })

  it('stay, as plain shapes, when their artwork does not come across', () => {
    const text = JSON.stringify({
      superglass: 'fragment',
      theme: 'neon',
      nodes: [
        // Not a picture at all, and no concept to fall back on.
        { id: 'x', kind: 'art', artSvg: '<p>not a picture</p>', label: 'Logo', position: { x: 40, z: 60 }, size: { width: 96, depth: 96, height: 24 } },
        // Artwork of a theme this app does not have.
        {
          id: 'y',
          kind: 'art',
          art: 'neon/slack',
          concept: 'slack',
          label: 'Team chat',
          size: { width: 96, depth: 96, height: 24 },
          style: { fill: '#00ffcc', strokeWidth: 0 },
          sim: { rate: 2 },
        },
        { id: 'z', kind: 'art' },
      ],
      edges: [{ id: 'e', source: { nodeId: 'x' }, target: { nodeId: 'y' } }],
    })
    const parsed = parseFragment(text)!
    const [x, y, z] = parsed.nodes
    expect(x).toMatchObject({ kind: 'roundedBox', label: 'Logo', position: { x: 40, z: 60 }, size: KINDS.roundedBox.size })
    // Slack as the classic theme draws it: the size and colour the artwork had went with the artwork.
    expect(y).toMatchObject({ kind: 'roundedBox', concept: 'slack', label: 'Team chat', size: { width: 130, depth: 70, height: 34 } })
    expect(y.style.fill).toBe('#4a154b')
    expect(y.sim).toEqual({ rate: 2 })
    expect(z.kind).toBe('roundedBox')
    for (const n of parsed.nodes) {
      expect('art' in n, n.id).toBe(false)
      expect('artSvg' in n, n.id).toBe(false)
    }
    // The connector between them is kept, and a theme this app does not have is not remembered.
    expect(parsed.edges.map((e) => e.id)).toEqual(['e'])
    expect(parsed.theme).toBeUndefined()
  })

  it('are redrawn by the theme of the fragment when only the name of their artwork is off', () => {
    const text = JSON.stringify({ superglass: 'fragment', theme: 'toys', nodes: [{ id: 'y', kind: 'art', art: 'gone/slack', concept: 'slack' }] })
    expect(look(parseFragment(text)!.nodes[0])).toEqual({ kind: 'art', art: 'toys/slack' })
  })

  it('are the only shapes that carry artwork', () => {
    const text = JSON.stringify({ superglass: 'fragment', nodes: [{ id: 'x', kind: 'box', art: 'toys/slack', artSvg: ROBOT }] })
    const [x] = parseFragment(text)!.nodes
    expect(x.kind).toBe('box')
    expect('art' in x || 'artSvg' in x).toBe(false)
  })

  it('arrive in the shape theme of the diagram they are pasted into', () => {
    const fragment = copied(themed('toys'))
    // Into a diagram of basic shapes: Slack is its box again, in its own colour, where and what it was.
    const classic = retargetFragment(fragment, themed('classic'), 'base').nodes
    expect(classic.map(look)).toEqual([
      { kind: 'roundedBox', art: undefined },
      { kind: 'roundedBox', art: undefined },
      { kind: 'art', art: undefined },
    ])
    expect(classic[0]).toMatchObject({ label: 'Slack', concept: 'slack', position: { x: 0, z: 0 }, size: { width: 130, depth: 70, height: 34 } })
    expect(classic[0].style.fill).toBe('#4a154b')
    expect('art' in classic[0]).toBe(false)
    // Into a diagram drawn in another theme: both concepts as that theme draws them.
    const crates = retargetFragment(fragment, themed('crates'), 'base').nodes
    expect(crates.map(look).slice(0, 2)).toEqual([
      { kind: 'art', art: 'crates/slack' },
      { kind: 'art', art: 'crates/unit-tests' },
    ])
    expect(crates[1].label).toBe('Our tests')
    // A picture of the shape's own belongs to no theme.
    expect(classic[2].artSvg).toBe(ROBOT)
    expect(crates[2].artSvg).toBe(ROBOT)
    // The fragment itself is not changed by placing it.
    expect(fragment.nodes.map(look)[0]).toEqual({ kind: 'art', art: 'toys/slack' })
  })

  it('are left as they are in a diagram of the same theme', () => {
    const doc = themed('toys')
    const fragment = copied(doc)
    const placed = retargetFragment(fragment, doc, 'base').nodes
    expect(placed).toEqual(fragment.nodes)
  })

  it('keep a colour the person chose when the theme changes under them', () => {
    const doc = themed('toys')
    doc.nodes.slack = { ...doc.nodes.slack, style: { ...doc.nodes.slack.style, fill: '#123456' } }
    const [slack] = retargetFragment(copied(doc, ['slack']), themed('classic'), 'base').nodes
    expect(slack.kind).toBe('roundedBox')
    expect(slack.style.fill).toBe('#123456')
  })

  it('take a fragment that names no theme to be drawn in the classic one', () => {
    const text = JSON.stringify({ superglass: 'fragment', nodes: [structuredClone(themed('classic').nodes.slack)] })
    const fragment = parseFragment(text)!
    expect(fragment.theme).toBeUndefined()
    expect(look(retargetFragment(fragment, themed('toys'), 'base').nodes[0])).toEqual({ kind: 'art', art: 'toys/slack' })
    expect(look(retargetFragment(fragment, themed('classic'), 'base').nodes[0])).toEqual({ kind: 'roundedBox', art: undefined })
  })
})

describe('fragmentBounds', () => {
  it('covers every footprint', () => {
    const fragment = buildFragment(sample(), ['a', 'b'], 'base')!
    expect(fragmentBounds(fragment)).toEqual({ minX: -80, maxX: 375, minZ: -55, maxZ: 55 })
    expect(fragmentBounds({ nodes: [], edges: [] })).toBeNull()
  })
})

describe('what was said of a shape and of a connector for a run of the AI factory', () => {
  function said(): ArchDocument {
    const doc = sample()
    doc.nodes.a.factory = { takes: 120, workers: 2, hours: 'office', outcomes: { passed: 0.9, failed: 0.1 } }
    doc.nodes.b.factory = { role: 'none' }
    doc.edges.ab.factory = { role: 'call', times: 3, carries: 'tax-form' }
    return doc
  }

  it('travels with a copy, on shapes and on connectors: paste keeps what duplicate keeps', () => {
    const doc = said()
    const back = parseFragment(serializeFragment(buildFragment(doc, ['a', 'b'], 'base')!))!
    expect(back.nodes.map((n) => n.factory)).toEqual([doc.nodes.a.factory, doc.nodes.b.factory])
    // A kind of work that the diagram does not have is kept as written, as in a file.
    expect(back.edges.map((e) => e.factory)).toEqual([{ role: 'call', times: 3, carries: 'tax-form' }])
    // The look and the data flow come back as they always did: the role is what was said, not read again.
    expect(back.edges[0].style.dash).toBe('dashed')
    // And it is on the copies that are placed, under their new ids.
    const placed = retargetFragment(back, doc, 'base')
    expect(placed.nodes.map((n) => n.factory)).toEqual([doc.nodes.a.factory, doc.nodes.b.factory])
    expect(placed.edges.map((e) => e.factory)).toEqual([doc.edges.ab.factory])
  })

  it('is held to what a file is held to: what is of the wrong type or out of its limits is not kept as it came', () => {
    const raw = JSON.parse(serializeFragment(buildFragment(said(), ['a', 'b'], 'base')!))
    raw.nodes[0].factory = { role: 'boss', workers: 'many', takes: 90, hours: 'office', somethingElse: 1 }
    raw.nodes[1].factory = 'none'
    raw.edges[0].factory = { role: 'call', times: 'often', share: -3, somethingElse: true }
    const back = parseFragment(JSON.stringify(raw))!
    // What can be read is kept; a role that is no role, a count that is no number and a key nobody knows are not.
    expect(back.nodes[0].factory).toMatchObject({ takes: 90, hours: 'office' })
    expect(back.nodes[0].factory).not.toHaveProperty('role')
    expect(back.nodes[0].factory).not.toHaveProperty('somethingElse')
    expect(typeof (back.nodes[0].factory?.workers ?? 0)).toBe('number')
    // Text in place of the run properties is nothing said.
    expect(back.nodes[1]).not.toHaveProperty('factory')
    expect(back.edges[0].factory).toMatchObject({ role: 'call' })
    expect(back.edges[0].factory).not.toHaveProperty('somethingElse')
    expect(typeof (back.edges[0].factory?.times ?? 0)).toBe('number')
    expect(back.edges[0].factory?.share ?? 0).toBeGreaterThanOrEqual(0)
  })

  it('leaves a shape and a connector of which nothing was said as they were', () => {
    const back = parseFragment(serializeFragment(buildFragment(sample(), ['a', 'b'], 'base')!))!
    expect(back.nodes.some((n) => 'factory' in n)).toBe(false)
    expect(back.edges.some((e) => 'factory' in e)).toBe(false)
    // Only one of them had something said: the other gets no empty record.
    const doc = sample()
    doc.nodes.a.factory = { takes: 60 }
    const one = parseFragment(serializeFragment(buildFragment(doc, ['a', 'b'], 'base')!))!
    expect(one.nodes.map((n) => n.factory)).toEqual([{ takes: 60 }, undefined])
    expect(one.edges[0]).not.toHaveProperty('factory')
  })
})

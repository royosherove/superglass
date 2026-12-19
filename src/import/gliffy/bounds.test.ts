import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseDocument } from '../../model/validate'
import { IMPORT_LIMITS } from '../limits'
import { importer } from './index'
import { GLIFFY_LIMITS } from './limits'
import { MARK } from './mark'
import { box, bytesOf, file, group, line, opened, read, refused, rowsOf, shape, text } from './testing/file'
import type { Drawn } from './testing/file'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** A word that is written by its code points: an address that no row types as one. */
const address = (): string => String.fromCodePoint(104, 116, 116, 112, 115, 58, 47, 47) + 'pictures.invalid/a.png'

/** An object inside so many groups, each inside the one before. */
const inGroups = (parents: number, inner: Drawn): Drawn => Array.from({ length: parents }).reduce<Drawn>((held, _, at) => group(500 + at, 1, 1, [held]), inner)

describe('the bounds of the reader of a Gliffy file', () => {
  it('refuses brackets that open 65 deep before the parser is asked', async () => {
    const parse = vi.spyOn(JSON, 'parse')
    const deep = `{"contentType":"${MARK}","stage":{"objects":${'['.repeat(IMPORT_LIMITS.depth - 1)}${']'.repeat(IMPORT_LIMITS.depth - 1)}}}`
    expect(await refused(deep)).toEqual({ kind: 'tooDeep' })
    expect(parse).not.toHaveBeenCalled()
  })

  it('makes a picture with a web address a plain box, counts it, asks no address and keeps none', async () => {
    const fetched = vi.fn()
    vi.stubGlobal('fetch', fetched)
    const picture = { id: 1, x: 0, y: 0, width: 64, height: 64, rotation: 0, uid: 'gliffy.shape.basic.image', graphic: { type: 'Image', Image: { url: address() } }, children: [text('Rack')] }
    const drawing = { ...picture, id: 2, x: 200, graphic: { type: 'Svg', Svg: { embeddedResourceId: 0 } }, children: [] }
    const { doc, nodes, leftOut } = await opened(file([picture, drawing]))
    expect(nodes.map(({ kind, label, size }) => [kind, label, size.width])).toEqual([['box', 'Rack', 64], ['box', '', 64]])
    expect(leftOut).toEqual([{ kind: 'pictures', count: 2 }])
    expect(fetched).not.toHaveBeenCalled()
    expect(JSON.stringify(doc)).not.toContain('pictures.invalid')
  })

  it('never hands a drawing that the file carries to the parser, and keeps no letter of it', async () => {
    const parse = vi.spyOn(JSON, 'parse')
    const carried = { index: 1, resources: [{ id: 0, mimeType: 'image/svg+xml', data: '<svg><script>marmalade()</script></svg>' }] }
    const { doc } = await opened(file([box(1, 0, 0)], {}, { embeddedResources: carried }))
    expect(parse).toHaveBeenCalledTimes(1)
    expect(String(parse.mock.calls[0][0])).not.toContain('marmalade')
    expect(JSON.stringify(doc)).not.toContain('marmalade')
  })

  it('reads the own keys of an object alone: a key __proto__ gives it nothing and changes nothing outside it', async () => {
    const proto = '"__proto__":{"graphic":{"type":"Shape","Shape":{}},"uid":"a.hexagon","x":0,"y":0,"width":50,"height":50,"polluted":true}'
    const text = `{"contentType":"${MARK}","stage":{"objects":[{${proto}},{"id":1,"x":0,"y":0,"width":120,"height":60,"uid":"a.rectangle","graphic":{"type":"Shape","Shape":{}},${proto}}]}}`
    const { nodes, leftOut } = await opened(text)
    expect(nodes.map((node) => node.kind)).toEqual(['box'])
    // The key itself is one that is none of Gliffy's, on both objects: counted, and nothing under it is read.
    expect(leftOut).toEqual([{ kind: 'links', count: 2 }, { kind: 'notRead', count: 1 }])
    expect(({} as Drawn).polluted).toBeUndefined()
  })

  it('reads nothing that an object inherits: where another script has laid keys on every object, the file opens as it did', async () => {
    const value = file([box(1, 0, 0, 'Kept'), box(2, 300, 0), line(3, 1, 2)])
    const before = await opened(value)
    const laid = { hidden: true, children: [box(9, 0, 0)], linkMap: [1], rotation: 45, layerId: 'none', contentType: 'other' }
    const everyObject: Drawn = Object.prototype as Drawn
    Object.assign(everyObject, laid)
    try {
      const after = await opened(value)
      expect([after.counts, after.leftOut]).toEqual([before.counts, before.leftOut])
      expect(after.nodes.map((node) => node.label)).toEqual(['Kept', ''])
    } finally {
      for (const key of Object.keys(laid)) delete everyObject[key]
    }
  })

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])('makes a shape whose uid ends in %s a plain box', async (word) => {
    const { nodes, leftOut } = await opened(file([shape(1, word, 0, 0)]))
    expect(nodes.map((node) => node.kind)).toEqual(['box'])
    expect(leftOut).toEqual([{ kind: 'otherShapes', count: 1 }])
  })

  it('does not read the second of two objects with one id: a line that names the id ends on the first', async () => {
    const { nodes, ends, leftOut } = await opened(file([box(1, 0, 0, 'First'), box(1, 300, 0, 'Second'), box(2, 600, 0), line(3, 2, 1)]))
    expect(nodes.map((node) => node.label)).toEqual(['First', ''])
    expect(ends).toEqual([['n2', 'n1']])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('leaves out a line that is bound to itself, to a line, to an id that is not there and to nothing, each with its end on no shape', async () => {
    const away = { controlPath: [[900, 900], [950, 950]] }
    const lines = [line(3, 3, 1, {}, away), line(4, 1, 3, {}, away), line(5, 77, 1, {}, away), line(6, 1, 2, { constraints: null }, away), line(7, 1.5, 2, {}, away), line(8, 1, 2, { constraints: { startConstraint: 'x', endConstraint: [] } }, away)]
    const { edges, leftOut } = await opened(file([box(1, 0, 0), box(2, 300, 0), ...lines]))
    expect(edges).toEqual([])
    expect(leftOut).toEqual([{ kind: 'looseConnectors', count: 6 }])
  })

  it('leaves out a line whose path says no place for a loose end', async () => {
    const paths = [undefined, null, [], [[1], [0, 0]], [['a', 'b'], [0, 0]], 'path', [{ x: 1 }, [0, 0]]]
    const lines = paths.map((controlPath, at) => line(10 + at, [60, 30], 1, {}, { controlPath }))
    const { edges, leftOut } = await opened(file([box(1, 0, 0), ...lines]))
    expect(edges).toEqual([])
    expect(leftOut).toEqual([{ kind: 'looseConnectors', count: paths.length }])
  })

  it.each([
    ['a list', '[]'],
    ['a number', '7'],
    ['a text', '"application/gliffy+json"'],
    ['null', 'null'],
    ['a drawing of another tool', '{"type":"excalidraw","elements":[]}'],
    ['an object whose mark is no text', '{"contentType":["application/gliffy+json"],"stage":{"objects":[]}}'],
    ['an object whose mark stands under __proto__', `{"__proto__":{"contentType":"${MARK}"},"stage":{"objects":[]}}`],
  ])('refuses JSON of another kind (%s) as no Gliffy diagram', async (_, json) => {
    expect(await refused(json)).toEqual({ kind: 'notThis' })
  })

  it.each([
    ['no stage', {}],
    ['a stage that is null', { stage: null }],
    ['a stage that is a list', { stage: [] }],
    ['no objects', { stage: {} }],
    ['objects that are no list', { stage: { objects: { 0: box(1, 0, 0) } } }],
  ])('refuses the mark with %s as a damaged Gliffy diagram', async (_, rest) => {
    expect(await refused({ contentType: MARK, ...rest })).toEqual({ kind: 'damaged' })
  })

  it('refuses a file with nothing that it can draw, and never throws on what is no object', async () => {
    expect(await refused(file([]))).toEqual({ kind: 'nothingDrawn' })
    expect(await refused(file([null, 7, 'box', [box(1, 0, 0)], true, {}]))).toEqual({ kind: 'nothingDrawn' })
    expect(await refused('{"contentType":')).toEqual({ kind: 'damaged' })
    expect(await refused('')).toEqual({ kind: 'damaged' })
    expect(await importer.read(new Uint8Array([0x7b, 0x22, 0xff, 0xfe, 0x22, 0x3a, 0x31, 0x7d]), 'plan.gliffy')).toEqual({ refused: { kind: 'notText' } })
  })

  it('opens beside what is no object, and counts each thing that it does not read', async () => {
    const odd = [null, 7, { id: 5, graphic: { type: 'Mindmap' } }, { id: 6, graphic: 'Shape' }, { id: 7, graphic: { type: 'Link' }, children: [box(8, 0, 300)] }, { id: 9, children: 'none' }]
    const { nodes, leftOut } = await opened(file([box(1, 0, 0), ...odd], { layers: 'none' }))
    expect(nodes).toHaveLength(1)
    expect(leftOut).toEqual([{ kind: 'notRead', count: odd.length }])
  })

  it('holds numbers that no drawing has: a side below nought, a place that is no number, a place past the sheet', async () => {
    const text = `{"contentType":"${MARK}","stage":{"objects":[${JSON.stringify(box(1, 0, 0, '', { width: -5, height: '60' }))},{"id":2,"x":1e999,"y":-1e308,"width":1e308,"height":60,"uid":"a.rectangle","graphic":{"type":"Shape"}},${JSON.stringify(box(3, 9e7, 0, '', { rotation: 'left', id: 3 }))}]}}`
    const { doc, nodes, leftOut } = await opened(text)
    expect(nodes).toHaveLength(3)
    expect(parseDocument(JSON.parse(JSON.stringify(doc))).doc).toEqual(doc)
    expect(leftOut).toEqual([{ kind: 'notRead', count: 3 }])
  })

  it('does not draw a hidden object or what stands under it, and counts it once', async () => {
    const { nodes, leftOut } = await opened(file([box(1, 0, 0), { ...group(2, 0, 0, [box(3, 300, 0), box(4, 600, 0)]), hidden: true }, box(5, 900, 0, '', { hidden: true })]))
    expect(nodes).toHaveLength(1)
    expect(leftOut).toEqual([{ kind: 'notRead', count: 2 }])
  })

  it('reads an object with 16 parents and not one with 17, which it counts', async () => {
    const at16 = await opened(file([inGroups(GLIFFY_LIMITS.parents, box(1, 0, 0))]))
    expect(at16.nodes).toHaveLength(1)
    expect(at16.nodes[0].position).toEqual({ x: 60 + GLIFFY_LIMITS.parents, z: 30 + GLIFFY_LIMITS.parents })
    const at17 = await opened(file([box(2, 500, 500), inGroups(GLIFFY_LIMITS.parents + 1, box(1, 0, 0))]))
    expect(at17.nodes).toHaveLength(1)
    expect(at17.out('notRead')).toBe(1)
  })

  it('counts a second text of a shape and keeps the first', async () => {
    const { nodes, leftOut } = await opened(file([box(1, 0, 0, '', { children: [text('Kept'), text('Dropped')] })]))
    expect(nodes[0].label).toBe('Kept')
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('cuts the label of a box of rows at what a diagram keeps, however many rows it holds', async () => {
    const { nodes, leftOut } = await opened(file([rowsOf(1, 0, 0, Array.from({ length: 4_000 }, () => 'attribute'))]))
    expect(nodes[0].label).toHaveLength(IMPORT_LIMITS.labelCharacters)
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('refuses a file of 32 MB and a byte before a byte of it is read', async () => {
    const unread = new Proxy(new Uint8Array(0), {
      get: (_, key) => {
        if (key === 'length' || key === 'byteLength') return GLIFFY_LIMITS.fileBytes + 1
        throw new Error(`read: ${String(key)}`)
      },
    })
    expect(GLIFFY_LIMITS.fileBytes).toBe(32 * IMPORT_LIMITS.megabyte)
    expect(await importer.read(unread, 'plan.gliffy')).toEqual({ refused: { kind: 'tooLarge' } })
  })

  it('opens a file whose text is 8 MB once its pictures are cut out, and refuses a byte more', async () => {
    const parse = vi.spyOn(JSON, 'parse')
    const pictures = { index: 1, resources: [{ id: 0, data: 'A'.repeat(9 * IMPORT_LIMITS.megabyte) }] }
    const sized = (bytes: number): Uint8Array => {
      const empty = JSON.stringify(file([box(1, 0, 0)], {}, { embeddedResources: null, padding: '' })).length
      return bytesOf(file([box(1, 0, 0)], {}, { embeddedResources: pictures, padding: 'p'.repeat(bytes - empty) }))
    }
    const whole = await importer.read(sized(IMPORT_LIMITS.jsonParsedBytes), 'plan.gliffy')
    expect('doc' in whole && Object.keys(whole.doc.nodes)).toHaveLength(1)
    expect(parse).toHaveBeenCalledTimes(1)
    expect(await importer.read(sized(IMPORT_LIMITS.jsonParsedBytes + 1), 'plan.gliffy')).toEqual({ refused: { kind: 'tooLarge' } })
    expect(parse).toHaveBeenCalledTimes(1)
  })

  it('reads the same file twice as the same diagram, but for its id', async () => {
    const value = file([rowsOf(1, 0, 0, ['a', 'b']), box(2, 400, 0, 'B', { rotation: 30 }), line(3, 1, 2), line(4, [900, 900], 2)])
    const [first, second] = [await read(value), await read(value)]
    if ('refused' in first || 'refused' in second) throw new Error('refused')
    expect({ ...second, doc: { ...second.doc, id: '' } }).toEqual({ ...first, doc: { ...first.doc, id: '' } })
  })
})

import { describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { drawingWith } from '../../art/testing/drawingWith'
import { PNG_ADDRESS } from '../../art/testing/madePictures'
import { NOT_WRITTEN_FORMS } from '../../art/testing/notWrittenForms'
import { buildFragment, parseFragment, serializeFragment } from '../../commands/fragment'
import { createDocument } from '../../model/defaults'
import { parseDocument, serializeDocument } from '../../model/validate'
import { modelOf } from './bodies'
import type { OwnShape } from './bodies'
import { isKept, keep, KEPT_FULL, KEPT_LIMITS, readKept, tooLargeToKeep, writeKept } from './kept'
import { BRACKET, BRACKET_FORM } from './keptModelTestkit'
import type { KeptShape } from './kept'

const art = (n: number): OwnShape => ({ name: `Shape ${n}`, body: { artSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="${n}" y="10" width="20" height="80" fill="#2f9e44" data-role="body"/></svg>` } })
const picture = (name: string, characters: number): OwnShape => ({ name, body: { imageSrc: `data:image/png;base64,${'A'.repeat(characters)}` } })
const keepAll = (shapes: OwnShape[]): KeptShape[] =>
  shapes.reduce<KeptShape[]>((kept, shape, index) => {
    const answer = keep(kept, shape, `k${index}`)
    if (!answer.ok) throw new Error(answer.refusal)
    return answer.kept
  }, [])

describe('Kept, of My shapes', () => {
  it('keeps a shape once: the same body a second time is said to be there already', () => {
    const kept = keepAll([art(1)])
    expect(isKept(kept, art(1))).toBe(true)
    expect(keep(kept, { ...art(1), name: 'Another name' }, 'k9')).toEqual({ ok: false, refusal: '“Another name” is in my shapes already.' })
  })

  it('holds 40 shapes: the 41st is refused with its sentence', () => {
    const kept = keepAll(Array.from({ length: KEPT_LIMITS.shapes }, (_, n) => art(n)))
    expect(kept).toHaveLength(40)
    expect(keep(kept, art(40), 'k40')).toEqual({ ok: false, refusal: KEPT_FULL })
    expect(KEPT_FULL).toBe('My shapes holds 40 shapes. Take one out to keep another.')
  })

  it('refuses a picture that alone is over 600,000 characters, by its name', () => {
    expect(keep([], picture('Team photo', 600_000), 'k')).toEqual({
      ok: false,
      refusal: '“Team photo” is too large to keep in this browser: my shapes hold 600,000 characters, and this shape alone is more.',
    })
  })

  it('refuses a shape that the kept ones leave no room for, and says to remove one', () => {
    const kept = keepAll([picture('One', 400_000)])
    expect(keep(kept, picture('Two', 300_000), 'k2')).toEqual({ ok: false, refusal: 'My shapes has no room left for “Two”. Take a shape out to keep it.' })
  })

  it('reads back what it wrote', () => {
    const kept = keepAll([art(1), picture('Logo', 40), { name: 'Post', fill: '#ff0000', size: { width: 10, depth: 20, height: 20 }, body: { parts: { superglass: 'shape/1', parts: [{ is: 'box', at: [0, 10, 0], size: [10, 20, 10] }] } } }])
    expect(readKept(writeKept(kept))).toEqual(kept)
  })

  it('leaves out of a text from anywhere whatever is no kept shape: a script in a drawing, an address for a picture, parts that are none', () => {
    const text = JSON.stringify([
      { id: 'a', name: 'Script', body: { artSvg: '<svg><script>alert(1)</script></svg>' } },
      { id: 'b', name: 'Outside', body: { imageSrc: 'http://192.0.2.1/x.png' } },
      { id: 'c', name: 'No parts', body: { parts: { superglass: 'shape/1', parts: [] } } },
      { name: 'No id', body: art(1).body },
      'a word',
      { id: 'ok', ...art(2) },
    ])
    expect(readKept(text).map((shape) => shape.id)).toEqual(['ok'])
    expect(readKept('not json')).toEqual([])
    expect(readKept(null)).toEqual([])
    expect(readKept('{"a":1}')).toEqual([])
  })
})

describe('a picture that a shape of one’s own holds whole', () => {
  /** The picture that My shapes holds once the kept text of one shape with this picture, as the app writes it, is read again; nothing where the shape is left out. */
  function readBack(imageSrc: string): string | undefined {
    const [shape] = readKept(writeKept([{ id: 'k1', name: 'Photo', body: { imageSrc } }]))
    return shape && 'imageSrc' in shape.body ? shape.body.imageSrc : undefined
  }

  /** The doors by which a picture comes into a drawing whole, each as the address that it lays on the image shape; nothing where it refuses the address. */
  const DOORS: ReadonlyArray<readonly [name: string, lays: (address: string) => string | undefined]> = [
    ['a drawing’s file', (address) => parseDocument(JSON.parse(serializeDocument(drawingWith(address)))).doc.nodes['picture-1']?.imageSrc],
    [
      'an operation',
      (address) => {
        try {
          return Object.values(applyOps(createDocument('Test'), [{ op: 'addShape', kind: 'image', label: 'Picture', image: address }]).doc.nodes)[0]?.imageSrc
        } catch {
          // The operation is refused whole.
          return undefined
        }
      },
    ],
    [
      'a paste',
      (address) => {
        const doc = drawingWith(address)
        const fragment = buildFragment(doc, ['picture-1'], doc.layers[0].id)
        return fragment ? parseFragment(serializeFragment(fragment))?.nodes[0]?.imageSrc : undefined
      },
    ],
  ]

  const BODY = PNG_ADDRESS.slice(PNG_ADDRESS.indexOf(',') + 1)

  describe.each(DOORS)('laid into a drawing by %s', (_, lays) => {
    it.each([
      ['as the door of a picture file writes a PNG', `data:image/png;base64,${BODY}`],
      ['as the door of a picture file writes a JPEG', `data:image/jpeg;base64,${BODY}`],
      ['as the door of a picture file writes a WebP', `data:image/webp;base64,${BODY}`],
      ['under a head of capital letters', `DATA:IMAGE/PNG;BASE64,${BODY}`],
      ['under a head of four parameters', `data:image/png;a=b;c=d;e=f;charset=utf-8;base64,${BODY}`],
      ['under the type of an icon file', `data:image/vnd.microsoft.icon;base64,${BODY}`],
    ])('is read back out of the kept text %s: what the door lays, My shapes holds to the letter', (_, address) => {
      expect(lays(address)).toBe(address)
      expect(readBack(address)).toBe(address)
    })
  })

  it.each([
    ['a blank', ' '],
    ['a tab', '\t'],
    ['a line break', '\n'],
  ])('is left out of My shapes where its address holds %s among its letters, which neither a drawing’s file, an operation nor a paste lays into a drawing: the shapes kept beside it stay', (_, blank) => {
    const address = `${PNG_ADDRESS.slice(0, 30)}${blank}${PNG_ADDRESS.slice(30)}`
    const kept: KeptShape[] = [{ id: 'k1', ...art(1) }, { id: 'k2', name: 'Photo', body: { imageSrc: address } }, { id: 'k3', ...art(3) }]
    expect(DOORS.map(([, lays]) => lays(address))).toEqual([undefined, undefined, undefined])
    expect(readKept(writeKept(kept)).map((shape) => shape.id)).toEqual(['k1', 'k3'])
  })

  it.each(NOT_WRITTEN_FORMS)('is left out where it is %s, a picture for which the flat drawing writes no image: the reader of the kept shapes refuses it', (_, address) => {
    expect(readBack(address)).toBeUndefined()
  })
})

describe('a stored file, kept by its card', () => {
  const card = { name: 'spec.pdf', type: 'application/pdf', bytes: 48_000, hash: 'cd'.repeat(32), preview: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' } as const
  const spec: OwnShape = { name: 'Spec', body: { file: card }, size: { width: 96, depth: 120, height: 4 } }

  it('is kept once and read back whole: its name, its size and the card of its file', () => {
    const answer = keep([], spec, 'k1')
    if (!answer.ok) throw new Error(answer.refusal)
    expect(isKept(answer.kept, { name: 'Another name', body: { file: card } })).toBe(true)
    expect(readKept(writeKept(answer.kept))).toEqual([{ ...spec, id: 'k1', fill: undefined }])
  })

  it('is left out of a text from anywhere where its card is no entry of a drawing\'s files', () => {
    expect(readKept(JSON.stringify([{ id: 'k1', name: 'Spec', body: { file: { name: 'spec.pdf', hash: 'no hash' } } }]))).toEqual([])
  })
})

describe('a stored 3D model, kept by the card of its form', () => {
  const { solid: _solid, ...fileCard } = BRACKET_FORM
  const hostile = (file: unknown): string => JSON.stringify([{ id: 'k1', name: 'Bracket', body: { file } }])

  it('written and read again is the same to the letter: its card with its solid and its small picture, its size and its fill', () => {
    const pictured: OwnShape = { ...BRACKET, body: { file: { ...BRACKET_FORM, preview: PNG_ADDRESS } } }
    const answer = keep([], pictured, 'k1')
    if (!answer.ok) throw new Error(answer.refusal)
    const read = readKept(writeKept(answer.kept))
    expect(read).toEqual([{ ...pictured, id: 'k1' }])
    expect(modelOf(read[0].body)?.solid).toEqual(BRACKET_FORM.solid)
    expect(isKept(read, BRACKET)).toBe(true)
    expect(isKept(read, { name: 'Bracket', body: { file: fileCard } })).toBe(false)
  })

  it('is written as the card of a file that says its solid, under no new word: 310 letters where the card bears no bytes', () => {
    const text = writeKept([{ ...BRACKET, id: 'k1' }])
    expect(JSON.parse(text)).toEqual([
      { id: 'k1', name: 'Bracket', body: { file: { name: 'bracket.stl.solid', type: 'application/octet-stream', bytes: 248, hash: 'c4'.repeat(32), solid: { triangles: 12, box: [40, 30, 20], plain: true } } }, size: { width: 80, depth: 60, height: 40 }, fill: '#1971c2' },
    ])
    expect(text.length).toBe(310)
    expect(JSON.parse(writeKept(readKept(text)))).toEqual(JSON.parse(text))
  })

  it.each([
    ['a text', 'a cube'],
    ['100,001 triangles', { triangles: 100_001, box: [40, 30, 20] }],
    ['a side of nought', { triangles: 12, box: [40, 0, 20] }],
  ])('whose card says for its solid %s is read as the card of a file', (_what, solid) => {
    const [read] = readKept(hostile({ ...BRACKET_FORM, solid }))
    expect(read.body).toEqual({ file: fileCard })
    expect(modelOf(read.body)).toBeNull()
  })

  it('is left out where its card has neither bytes nor a hash; 41 are read as 40; a text that is no list is read as nothing', () => {
    expect(readKept(hostile({ name: 'bracket.stl.solid', solid: BRACKET_FORM.solid }))).toEqual([])
    const many = Array.from({ length: KEPT_LIMITS.shapes + 1 }, (_one, at) => ({ id: `k${at}`, name: 'Bracket', body: BRACKET.body }))
    expect(readKept(JSON.stringify(many))).toHaveLength(KEPT_LIMITS.shapes)
    expect(readKept(JSON.stringify({ body: BRACKET.body }))).toEqual([])
  })

  it('with its bytes inside past 600,000 letters is refused by its name, and the list holds as many as before', () => {
    const heavy: OwnShape = { ...BRACKET, body: { file: { ...BRACKET_FORM, data: `data:application/octet-stream;base64,${'A'.repeat(KEPT_LIMITS.characters)}` } } }
    const kept = keepAll([art(1)])
    expect(keep(kept, heavy, 'k9')).toEqual({ ok: false, refusal: tooLargeToKeep('Bracket') })
    expect(kept).toHaveLength(1)
  })
})

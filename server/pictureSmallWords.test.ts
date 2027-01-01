import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LOW_VIEW, NOT_JUDGED } from '../src/api/clearestView'
import { createFromOps, type Op } from '../src/api/ops'
import { smallWordsAmong } from '../src/api/smallWords'
import { createDocument, createEdge, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'
import type { ExportedFile, ExportRequestOptions } from './render'

const SMALL_WORDS_SAID = /^The words of \d+ connectors? are too small to read in this picture \(about \d+ px high\)(?:: |, and from so low a view )/

/** What the server says beside a picture whose connectors have words too small to read. The browser is a stand-in that hands back a picture of a size. */
const page = vi.hoisted(() => ({ width: 1600, height: 1000, names: undefined as unknown, layers: undefined as unknown, pose: undefined as unknown }))

vi.mock('playwright-core', () => {
  const picture = (): string => {
    const head = Buffer.alloc(33)
    head.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    head.writeUInt32BE(13, 8)
    head.write('IHDR', 12, 'latin1')
    head.writeUInt32BE(page.width, 16)
    head.writeUInt32BE(page.height, 20)
    head.set([8, 6, 0, 0, 0], 24)
    return head.toString('base64')
  }
  const standIn = { on: () => undefined, goto: async () => undefined, waitForFunction: async () => undefined, evaluate: async () => ({ base64: picture(), filename: 'picture', names: page.names, layerNames: page.layers, pose: page.pose }) }
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

/** Shelves in a row, on two layers, each joined to the next with a word on the line. */
function shelves(count: number): ArchDocument {
  return createFromOps('Shop', [
    { op: 'addLayer', id: 'low', name: 'Cellar', where: 'below' },
    ...Array.from({ length: count }, (_, at): Op => ({ op: 'addShape', id: `s${at}`, label: `Shelf ${at}`, layer: at < 3 ? 'low' : 'l1', position: { x: at * 300, z: 0 } })),
    ...Array.from({ length: count - 1 }, (_, at): Op => ({ op: 'connect', from: `s${at}`, to: `s${at + 1}`, label: 'fills' })),
  ]).doc
}

async function exported(doc: ArchDocument, options: ExportRequestOptions): Promise<ExportedFile> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  return exporter.export(doc, 'png', { settle: 0, ...options }).finally(() => exporter.close())
}

const said = async (doc: ArchDocument, options: ExportRequestOptions = {}): Promise<string | undefined> => (await exported(doc, options)).said

beforeEach(() => {
  Object.assign(page, { width: 1600, height: 1000, names: undefined, layers: undefined, pose: undefined })
})

describe('a picture whose connectors have words', () => {
  it('says the words that are too small to read, in both views, and nothing where all can be read', async () => {
    for (const mode of ['2d', '3d'] as const) {
      expect(await said(shelves(14), { mode }), mode).toMatch(SMALL_WORDS_SAID)
      expect(await said(shelves(3), { mode }), mode).toBeUndefined()
    }
  })

  it('reckons with the size of the file that was made', async () => {
    expect(await said(shelves(3), { mode: '2d' })).toBeUndefined()
    Object.assign(page, { width: 320, height: 200 })
    expect(await said(shelves(3), { mode: '2d' })).toMatch(SMALL_WORDS_SAID)
  })

  it('counts a layer alone and the shapes shown alone, and says nothing of a part that it cannot reckon', async () => {
    const doc = shelves(14)
    const low = doc.layers.find((layer) => layer.name === 'Cellar')!.id
    expect(await said(doc, { mode: '2d', layer: low })).toBeUndefined()
    expect(await said(doc, { mode: '2d', only: ['s0', 's1'] })).toMatch(/^The words of 1 connector are/)
    for (const part of [{ shapes: ['s0', 's1'] }, { shapes: ['s0', 's1'], view: 'clearest' }, { framing: 'view' }]) expect(await said(doc, part), JSON.stringify(part)).toBeUndefined()
  })
})

/** The names of so many shelves as the page draws them again in a picture of this size: 11 px on its stage. */
function taken(width: number, height: number, count: number): void {
  const high = 11 * Math.min(width / 1600, height / 1000)
  Object.assign(page, { width, height, names: Array.from({ length: count }, (_, at) => ({ id: `s${at}`, high, onPlate: true })) })
}

/** What is said of a picture of this size, and of one of the size that it names. */
async function tried(doc: ArchDocument, width: number, height: number, options: ExportRequestOptions = {}): Promise<[string | undefined, string | undefined]> {
  const count = Object.keys(doc.nodes).length
  taken(width, height, count)
  const first = await said(doc, options)
  const [, wide, high] = /(?:a picture of|"clearest" at) (\d+) x (\d+) px/.exec(first ?? '') ?? []
  expect(wide, first).toBeDefined()
  taken(Number(wide), Number(high), count)
  return [first, await said(doc, first?.includes('"clearest" at') ? { ...options, view: 'clearest' } : options)]
}

describe('a small picture whose names and words are both too small', () => {
  it.each([[1000, 600], [800, 500], [640, 400]])('%i x %i names one size, and a picture of that size says nothing', async (width, height) => {
    for (const mode of ['2d', '3d'] as const) for (const count of [6, 9]) {
      const [first, then] = await tried(shelves(count), width, height, { mode })
      expect(first, mode).toMatch(/^The names of all \d shapes are too small to read in this picture \(about \d px high\), and so are the words of \d connectors?: a picture of \d+ x \d+ px makes both readable\.$/)
      expect(then, `${mode} ${first}`).toBeUndefined()
      expect(smallWordsAmong(`Two stored pictures are not here. ${first}`)).toBe(first)
    }
  })

  it.each([[1000, 600], [800, 500]])('%i x %i from a low camera names a larger picture where nothing is hidden, else the clearest view at a size, and that picture says nothing', async (width, height) => {
    for (const [view, step] of [['front', /: a picture of \d+ x \d+ px makes (both readable|them 11 px)\.$/], ['side', /: take it with the camera "clearest" at \d+ x \d+ px, where the least is hidden\.$/]] as const) for (const count of [6, 9]) {
      const [first, then] = await tried(shelves(count), width, height, { mode: '3d', view })
      expect(first, view).toMatch(step)
      expect(then, `${view} ${first}`).toBeUndefined()
    }
  })

  it('names "clearest" once: the line on the camera names it where nothing is said of small letters', async () => {
    const line = async (): Promise<string | undefined> => (await exported(shelves(6), { mode: '3d', view: 'side' })).camera
    taken(800, 500, 6)
    expect(await line()).toBe(NOT_JUDGED)
    taken(1600, 1000, 6)
    expect(await line()).toBe(LOW_VIEW)
  })

  it('names the clearest view in parts where a drawing is too large to look for it', async () => {
    const large = shelves(520)
    taken(1600, 1000, 0)
    expect(await said(large, { mode: '3d', view: 'side' })).toMatch(/^The words of \d+ connectors are .*: take it with the camera "clearest" in parts \("options\.shapes" or "options\.layer"\)\.$/)
  })

  it('names a larger picture where the words alone are small, and that picture says nothing', async () => {
    for (const mode of ['2d', '3d'] as const) {
      const [first, then] = await tried(shelves(14), 1600, 1000, { mode })
      expect(first, mode).toMatch(/^The words of \d+ connectors are .*: a picture of \d+ x \d+ px makes them (11 px|readable)\.$/)
      expect(then, `${mode} ${first}`).toBeUndefined()
    }
  })

  it('names the larger text only where the picture is as large as one may be', async () => {
    taken(4096, 2560, 40)
    expect(await said(shelves(40), { mode: '2d' })).toMatch(/^The words of \d+ connectors are .*"connectorFontSize": \d+ } makes them 11 px and changes the drawing: labels may then need more room\.$/)
  })
})

describe('a picture whose connectors have words, asked with a camera', () => {
  it('says the words that are too small to read from there, as it does with no camera', async () => {
    const doc = shelves(14)
    doc.views.push({ id: 'v1', name: 'From the street', pose: { position: [6000, 2600, 3600], target: [1950, 0, 0], zoom: 1, projection: 'perspective' } })
    for (const camera of [{ view: 'clearest' }, { view: 'iso' }, { view: 'From the street' }, { view: 'v1' }, { view: 'top' }, { view: 'front' }, { projection: 'orthographic' }, { view: 'clearest', projection: 'orthographic' }] satisfies ExportRequestOptions[]) {
      expect(smallWordsAmong(await said(doc, { mode: '3d', ...camera })), JSON.stringify(camera)).toMatch(SMALL_WORDS_SAID)
      expect(smallWordsAmong(await said(shelves(3), { mode: '3d', ...camera, ...(/street|v1/.test(camera.view ?? '') ? { view: 'iso' } : {}) })), JSON.stringify(camera)).toBeNull()
    }
    expect(await said(doc, { mode: '3d', view: 'iso' })).toBe(await said(doc, { mode: '3d' }))
  })

  it('reckons how high they are from where that camera stands', async () => {
    const doc = shelves(14)
    // From the end of the row the near ones are drawn large, and with no perspective all of them are.
    expect(await said(doc, { mode: '3d', view: 'side' })).toBe('The words of 4 connectors are too small to read in this picture (about 6 px high): take it with the camera "clearest" at 3100 x 2000 px, where the least is hidden.')
    expect(await said(doc, { mode: '3d', view: 'side', projection: 'orthographic' })).toBeUndefined()
  })
})

/** Shelves in rows, more than have a plate for each of their names from the usual view. */
function rows(row: number, deep: number): ArchDocument {
  const doc = createDocument('Bakery')
  for (let at = 0; at < row * row; at++) doc.nodes[`s${at}`] = createNode({ id: `s${at}`, kind: 'art', label: `Rye bread shelf ${at}`, layerId: doc.layers[0].id, x: (at % row) * 200, z: Math.floor(at / row) * deep, size: { width: 60, depth: 40, height: 10 } })
  return doc
}

describe('a picture whose shapes have names', () => {
  it('says the names that are too small to read in 3D, before the words of connectors, and nothing in the flat view', async () => {
    const doc = rows(9, 70)
    expect(await said(doc)).toMatch(/^The names of 10 shapes are too small to read in this picture \(about 5 px high\): "Rye bread shelf 18", "Rye bread shelf 19", "Rye bread shelf 20" and 7 more\. A picture of 2700 x 1700 px makes 3 of them 11 px\. A shape stands before a part of .*, in a larger picture too\. The camera "clearest" shows them whole\.$/)
    expect(await said(doc, { mode: '2d' })).toBeUndefined()
    doc.edges.e1 = createEdge({ id: 'e1', source: 's0', target: 's1', label: 'fills' })
    expect(await said(doc)).toMatch(/^The names of 10 shapes are too small .* So are the words of 1 connector\. A picture of 2700 x 1700 px makes 3 of them and the words readable\. A shape stands before a part of /)
  })

  it('names the options that take the picture in parts as an export takes them, where no picture is large enough', async () => {
    const names = await said(rows(16, 120))
    expect(names).toMatch(/^The names of \d+ shapes are too small to read in this picture /)
    expect(names).toContain('Take the picture in parts ("options.shapes", some at a time).')
    // These stand on two layers.
    expect(await said(shelves(80), { mode: '2d' })).toContain('take the picture in parts ("options.shapes" or "options.layer").')
  })

  it('says those that stand over their boxes and face the camera too, by the labels that the picture was asked with', async () => {
    const doc = createDocument('Depot')
    for (let at = 0; at < 144; at++) doc.nodes[`b${at}`] = createNode({ id: `b${at}`, kind: 'box', label: `Goods bay ${at}`, layerId: doc.layers[0].id, x: (at % 12) * 220, z: Math.floor(at / 12) * 100, size: { width: 140, depth: 60, height: 20 } })
    expect(await said(doc, { labelMode: 'billboard' })).toMatch(/^The names of \d+ shapes are too small to read in this picture /)
    expect(await said(doc, { labelMode: 'flat' })).toBeUndefined()
  })

  it('reckons with the size of the file that was made, and with the camera that was asked', async () => {
    const doc = rows(9, 70)
    expect(await said(doc, { view: 'clearest' })).toBeUndefined()
    Object.assign(page, { width: 3200, height: 2000 })
    const large = await said(doc)
    expect(large).toMatch(/^The names of 7 shapes are partly hidden in this picture by the shapes before them: .*\. The camera "clearest" shows them whole\.$/)
    expect(smallWordsAmong(`Taken from the usual view. ${large}`)).toBe(large)
    expect(await said(doc, { view: 'clearest' })).toBeUndefined()
  })

  it('says nothing of a part of the drawing, of a frame that is not fitted and where every name was asked to lie', async () => {
    const doc = rows(9, 70)
    for (const part of [{ shapes: ['s9', 's10'] }, { only: ['s9', 's10'] }, { framing: 'view' }, { labelMode: 'flat' }] satisfies ExportRequestOptions[]) expect(await said(doc, part), JSON.stringify(part)).toBeUndefined()
  })
})

describe('a picture that is so small that no name of it can be read', () => {
  const small = (...high: number[]) => high.map((one, at) => ({ id: `s${at}`, high: one, onPlate: true }))

  it('says so in one sentence, flat, in 3D and of a part of the drawing, with a size at which they can', async () => {
    Object.assign(page, { width: 800, height: 500, names: small(5.5, 5.5, 5.5) })
    for (const options of [{ mode: '2d' }, { mode: '3d' }, { shapes: ['s0', 's1', 's2'] }, { framing: 'view' }] satisfies ExportRequestOptions[]) {
      expect(await said(shelves(3), options), JSON.stringify(options)).toContain('The names of all 3 shapes are too small to read in this picture (about 5 px high): a picture of 1600 x 1000 px makes them 11 px.')
    }
  })

  it('counts those that cannot be read where others can, and says nothing for a page that does not say how high they are', async () => {
    Object.assign(page, { width: 1100, height: 688, names: small(7.6, 9, 7.6) })
    for (const mode of ['2d', '3d'] as const) expect(await said(shelves(3), { mode }), mode).toBe('The names of 2 of the 3 shapes are too small to read in this picture (about 7 px high): a picture of 1600 x 1000 px makes them 11 px.')
    for (const names of [small(8, 8, 11).map((one) => ({ ...one, onPlate: false })), [], undefined, 'three', [{ id: 's0', high: 'low', onPlate: true }]]) {
      page.names = names
      expect(await said(shelves(3), { mode: '2d' }), JSON.stringify(names)).toBeUndefined()
    }
  })

  it('counts only the shapes that it closes in on, and none in a frame that may leave some out', async () => {
    Object.assign(page, { width: 800, height: 500, names: small(5.5, 5.5, 9, 5.5) })
    expect(await said(shelves(4), { shapes: ['s1', 's3'] })).toMatch(/^The names of all 2 shapes are too small to read /)
    expect(await said(shelves(4), { shapes: ['s2', 's3'] })).toMatch(/^The name of 1 of the 2 shapes is too small to read /)
    expect(await said(shelves(4), { shapes: ['s2'] })).toBeUndefined()
    expect(await said(shelves(4), { framing: 'view' })).toBeUndefined()
  })

  it('names one step from a low camera, in a close-up and of one layer too', async () => {
    Object.assign(page, { width: 640, height: 400, names: [3.1, 5, 9].map((high, at) => ({ id: `s${at}`, high, onPlate: false })) })
    expect(await said(shelves(3), { view: 'front' })).toMatch(/^The names of 2 of the 3 shapes are too small to read in this picture \(about 3 px high\), and so are the words of 2 connectors: a picture of 2300 x 1500 px makes both readable\.$/)
    expect(await said(shelves(3), { view: 'side', shapes: ['s0', 's1'] })).toBe('The names of all 2 shapes are too small to read in this picture (about 3 px high): take it with the camera "clearest" at 1600 x 1000 px, where the least is hidden.')
    // Of the shapes that are shown alone, and not of those that are left out.
    expect(await said(shelves(3), { view: 'front', only: ['s0', 's2'] })).toMatch(/^The name of 1 of the 2 shapes is too small to read /)
    Object.assign(page, { width: 320, height: 200 })
    expect(await said(shelves(14), { view: 'side', layer: 'Cellar' })).toMatch(/^The names of 2 of the 3 shapes are [^:]*: take it with the camera "clearest" at \d+ x \d+ px, where the least is hidden\.$/)
    expect(await said(shelves(3), { view: 'iso' })).not.toMatch(/The names? of/)
  })
})

describe('a flat picture of which some names stay small', () => {
  /** Goods bays in rows, each with its name on its face. */
  function boxes(row: number): ArchDocument {
    const doc = createDocument('Depot')
    for (let at = 0; at < row * row; at++) doc.nodes[`b${at}`] = createNode({ id: `b${at}`, kind: 'box', label: `Goods bay ${at}`, layerId: doc.layers[0].id, x: (at % row) * 170, z: Math.floor(at / row) * 90, size: { width: 140, depth: 60, height: 20 } })
    return doc
  }
  const lies = (at: number, high: number) => ({ id: `b${at}`, high, onPlate: false })
  const plated = (at: number, high = 11) => ({ id: `b${at}`, high, onPlate: true })
  const BY_SHAPES = 'Take the picture in parts ("options.shapes", some at a time).'
  const BY_LAYER_TOO = 'Take the picture in parts ("options.shapes" or "options.layer").'
  const SMALL = `The names of 4 of the 6 shapes are too small to read in this picture (about 5 px high): "Goods bay 0", "Goods bay 1", "Goods bay 2" and 1 more. ${BY_SHAPES}`

  it('says how many, the first of them and the options that take it in parts, and does not count a name on a plate', async () => {
    page.names = [lies(0, 5.2), plated(4), lies(1, 5.2), lies(2, 6), lies(3, 7.9), lies(5, 8)]
    for (const doc of [boxes(3), boxes(32)]) for (const part of [{}, { layer: 'Layer 1' }, { layersApart: true }]) expect(await said(doc, { mode: '2d', ...part }), JSON.stringify(part)).toBe(SMALL)
    page.names = [lies(7, 5), lies(8, 9)]
    expect(await said(boxes(3), { mode: '2d' })).toBe(`The name of 1 of the 2 shapes is too small to read in this picture (about 5 px high): "Goods bay 7". ${BY_SHAPES}`)
  })

  it('names the option of a layer only where the picture shows shapes of more than one', async () => {
    const doc = boxes(3)
    doc.layers.push({ ...doc.layers[0], id: 'up', name: 'Upstairs' }, { ...doc.layers[0], id: 'bare', name: 'Empty' })
    page.names = [lies(0, 5), lies(1, 9)]
    expect(await said(doc, { mode: '2d' })).toContain(BY_SHAPES)
    doc.nodes.b8.layerId = 'up'
    for (const part of [{}, { layer: ['Layer 1', 'Upstairs'] }]) expect(await said(doc, { mode: '2d', ...part }), JSON.stringify(part)).toContain(BY_LAYER_TOO)
    for (const layer of ['Layer 1', ['Layer 1'], ['Layer 1', 'Empty']]) expect(await said(doc, { mode: '2d', layer }), JSON.stringify(layer)).toContain(BY_SHAPES)
    doc.layers[1].visible = false
    expect(await said(doc, { mode: '2d' })).toContain(BY_SHAPES)
    // In 3D an empty layer takes room too, and a picture of the other alone is larger.
    page.layers = [{ id: 'bare', high: 0 }]
    expect(await said(doc, { mode: '3d' })).toContain(BY_LAYER_TOO)
    doc.layers[2].visible = false
    expect(await said(doc, { mode: '3d' })).toContain(BY_SHAPES)
  })

  it('says nothing where a plate shows each small name, and nothing where none is small', async () => {
    for (const names of [[plated(0), plated(1), lies(2, 9)], [plated(0), plated(1)], [lies(0, 8), lies(1, 11)], [], undefined]) {
      page.names = names
      expect(await said(boxes(20), { mode: '2d' })).toBeUndefined()
    }
  })

  it('stands before the words of connectors, and a tool finds it with them', async () => {
    const doc = boxes(20)
    doc.edges.e1 = createEdge({ id: 'e1', source: 'b0', target: 'b1', label: 'fills' })
    for (const [names, told] of [[[lies(0, 5), lies(1, 9)], /^The name of 1 of the 2 shapes is too small .*: "Goods bay 0"\. So are the words of 1 connector\. Take the picture in parts \([^)]*\)\.$/], [[plated(0), lies(1, 9)], /^The words of 1 connector are too small to read /]] as const) {
      page.names = names
      const all = await said(doc, { mode: '2d' })
      expect(all).toMatch(told)
      expect(smallWordsAmong(`Two stored pictures are not here. ${all}`)).toBe(all)
    }
  })

  it('gives way to the one sentence on a picture that draws the plates too small as well, and is not said of a part or in 3D', async () => {
    const doc = boxes(20)
    page.names = [plated(0, 5.5), lies(1, 9)]
    expect(await said(doc, { mode: '2d' })).toMatch(/^The name of 1 of the 2 shapes is too small to read [^.]*\.$/)
    page.names = [lies(0, 5), lies(1, 9)]
    for (const other of [{ mode: '2d', shapes: ['b0', 'b1'] }, { mode: '2d', only: ['b0'] }, { mode: '2d', framing: 'view' }, { mode: '3d', labelMode: 'flat' }] satisfies ExportRequestOptions[]) expect(await said(doc, other), JSON.stringify(other)).toBeUndefined()
  })
})

describe('a 3D picture with titles of zones and names of layers that cannot be read', () => {
  /** Three shelves on two layers, and a zone. */
  function yard(): ArchDocument {
    const doc = shelves(3)
    doc.nodes.yard = createNode({ id: 'yard', kind: 'zone', label: 'Yard', layerId: doc.layers[0].id, x: 300, z: 0, size: { width: 900, depth: 300, height: 2 } })
    return doc
  }
  const names = [{ id: 's0', high: 11, onPlate: true }, { id: 'yard', high: 5.5, onPlate: false }]
  const TITLES = 'The title of 1 zone and the name of 1 layer cannot be read in this picture: "Yard", "Cellar". '

  it('counts them in one sentence, and in none of a flat picture, a part of the drawing or a frame that is not fitted', async () => {
    Object.assign(page, { names, layers: [{ id: 'low', high: 6 }, { id: 'l1', high: 12 }] })
    expect(await said(yard(), { mode: '3d' })).toBe(`${TITLES}A picture of 3200 x 2000 px makes them 11 px.`)
    for (const part of [{ mode: '2d' }, { mode: '3d', shapes: ['s0'] }, { mode: '3d', only: ['s0', 'yard'] }, { mode: '3d', framing: 'view' }] satisfies ExportRequestOptions[]) expect(await said(yard(), part) ?? '', JSON.stringify(part)).not.toContain('cannot be read')
  })

  it('names one size for them, the names of shapes and the words of connectors, and counts no zone twice', async () => {
    Object.assign(page, { width: 800, height: 500, names: [{ id: 's0', high: 5.5, onPlate: true }, { id: 'yard', high: 5.5, onPlate: true }], layers: [{ id: 'low', high: 3 }] })
    const all = await said(yard(), { mode: '3d' })
    expect(all).toMatch(/^The names of all 2 shapes are too small to read in this picture \(about 5 px high\), and the name of 1 layer \("Cellar"\) and the words of 2 connectors cannot be read either: a picture of \d+ x \d+ px makes them all readable\.$/)
    expect(Number(/a picture of (\d+)/.exec(all!)![1])).toBeGreaterThanOrEqual(2200)
  })

  it('takes them all in parts where one of them is left out', async () => {
    Object.assign(page, { width: 800, height: 500, names: [{ id: 's0', high: 5.5, onPlate: true }], layers: [{ id: 'low', high: 0 }] })
    expect(await said(yard(), { mode: '3d' })).toMatch(/cannot be read either: take the picture in parts \("options\.shapes", some at a time\)\.$/)
  })

  it('names one step from a low camera, with the zones among the names of shapes', async () => {
    Object.assign(page, { names, layers: [{ id: 'low', high: 6 }] })
    const low = await said(yard(), { mode: '3d', view: 'front' })
    expect(low).toMatch(/^The name of 1 of the 2 shapes is too small to read in this picture \(about 5 px high\), and the name of 1 layer \("Cellar"\) cannot be read either: /)
    expect(low?.match(/a picture of|take it with|take the picture/gi)).toHaveLength(1)
    Object.assign(page, { names: [names[0]] })
    expect((await said(yard(), { mode: '3d', view: 'front' }))?.match(/a picture of|take it with|take the picture/gi)).toHaveLength(1)
  })

  it('says nothing of layers for a page that does not say how high their names are', async () => {
    Object.assign(page, { names, layers: 'low' })
    expect(await said(yard(), { mode: '3d' })).toMatch(/^The title of 1 zone cannot be read in this picture: "Yard"\./)
  })
})

describe('a 3D picture of some shapes that hides the title of their zone', () => {
  const SAID = 'The title of 1 zone is hidden in this picture by the shapes before it: "Yard". "options.labelMode": "billboard" shows it.'
  /** A yard with a shelf in the corner that its title lies in, and where the page says that its camera stands. */
  function yard(): ArchDocument {
    page.pose = { position: [497, 618, 710], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
    return createFromOps('Shop', [
      { op: 'addShape', id: 'yard', kind: 'zone', label: 'Yard', position: { x: 0, z: 0 }, size: { width: 640, depth: 360, height: 2 } },
      { op: 'addShape', id: 'shelf', label: ' ', position: { x: -235, z: -90 }, size: { width: 120, depth: 80, height: 30 } },
      { op: 'addShape', id: 'till', label: 'Till', position: { x: 180, z: 60 }, size: { width: 120, depth: 80, height: 30 } },
    ]).doc
  }

  it('says so with the option that shows it, also for a tool that says the rest in its own words', async () => {
    const all = await said(yard(), { mode: '3d', shapes: ['shelf', 'till'] })
    expect(all).toBe(SAID)
    expect(smallWordsAmong(`The picture is of the phase "Spring". ${all}`)).toBe(SAID)
  })

  it('says nothing where the page shows the title on a plate, where it faces the camera, in a flat picture and in one of the whole diagram', async () => {
    for (const part of [{ mode: '3d', shapes: ['shelf'], labelMode: 'billboard' }, { mode: '2d', shapes: ['shelf'] }, { mode: '3d' }] satisfies ExportRequestOptions[]) expect(await said(yard(), part) ?? '', JSON.stringify(part)).not.toContain('title')
    page.names = [{ id: 'yard', high: 11, onPlate: true }]
    expect(await said(yard(), { mode: '3d', shapes: ['shelf', 'till'] })).toBeUndefined()
  })
})

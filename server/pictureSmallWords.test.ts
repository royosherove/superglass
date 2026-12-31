import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFromOps, type Op } from '../src/api/ops'
import { smallWordsAmong } from '../src/api/smallWords'
import { createDocument, createEdge, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'
import type { ExportRequestOptions } from './render'

const SMALL_WORDS_SAID = /^The words of \d+ connectors? are too small to read in this picture \(about \d+ px high\): /

/** What the server says beside a picture whose connectors have words too small to read. The browser is a stand-in that hands back a picture of a size. */
const page = vi.hoisted(() => ({ width: 1600, height: 1000, names: undefined as unknown }))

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
  const standIn = { on: () => undefined, goto: async () => undefined, waitForFunction: async () => undefined, evaluate: async () => ({ base64: picture(), filename: 'picture', names: page.names }) }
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

async function said(doc: ArchDocument, options: ExportRequestOptions = {}): Promise<string | undefined> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  return exporter.export(doc, 'png', { settle: 0, ...options }).then((file) => file.said).finally(() => exporter.close())
}

beforeEach(() => {
  Object.assign(page, { width: 1600, height: 1000, names: undefined })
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
    expect(await said(doc, { mode: '3d', view: 'side' })).toMatch(/^The words of 4 connectors are too small to read in this picture \(about 6 px high\)/)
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
    expect(await said(doc)).toMatch(/^The names of 10 shapes are too small to read in this picture \(about 6 px high\): "Rye bread shelf 18", "Rye bread shelf 19", "Rye bread shelf 20" and 7 more\. A picture of 2700 x 1700 px makes 3 of them 11 px\. A shape stands before a part of .*, in a larger picture too\. The camera "clearest" shows them whole\.$/)
    expect(await said(doc, { mode: '2d' })).toBeUndefined()
    doc.edges.e1 = createEdge({ id: 'e1', source: 's0', target: 's1', label: 'fills' })
    expect(await said(doc)).toMatch(/^The names? of \d+ shapes? (is|are) too small .* The words of 1 connector are too small /)
  })

  it('names the options that take the picture in parts as an export takes them, where no picture is large enough', async () => {
    const inParts = '"options.shapes" or "options.layer"'
    const names = await said(rows(16, 120))
    expect(names).toMatch(/^The names of \d+ shapes are too small to read in this picture /)
    expect(names).toContain(`Take the picture in parts (${inParts}).`)
    expect(await said(shelves(80), { mode: '2d' })).toContain(`take the picture in parts (${inParts}).`)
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

  it('says nothing where one of them can be read, and nothing for a page that does not say how high they are', async () => {
    Object.assign(page, { width: 1200, height: 750 })
    for (const names of [small(5.5, 8, 5.5), [], undefined, 'three', [{ id: 's0', high: 'low', onPlate: true }]]) {
      page.names = names
      expect(await said(shelves(3), { mode: '2d' }), JSON.stringify(names)).toBeUndefined()
    }
  })
})

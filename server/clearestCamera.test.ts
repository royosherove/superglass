import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument, SavedView } from '../src/model/types'
import { cameraTaken } from './clearestCamera'
import type { ExportRequestOptions } from './render'

/** A bakery whose oven stands before the counter from the usual view; `high`: how high the oven is. */
function bakery(high = 200): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  doc.nodes.counter = createNode({ id: 'counter', kind: 'box', label: 'Counter', layerId, x: 0, z: 0, size: { width: 160, depth: 96, height: 40 } })
  doc.nodes.oven = createNode({ id: 'oven', kind: 'box', label: 'Oven', layerId, x: 112, z: 160, size: { width: 160, depth: 96, height: high } })
  return doc
}

/** The page that draws a picture where no other size of it is asked. */
const STAGE = { width: 1600, height: 1000 }
const taken = (options: ExportRequestOptions, doc = bakery(), closeUp = false, format = 'png', stage = STAGE, most?: { asked: number; unasked: number }) => cameraTaken(doc, 'diagram', format, options, closeUp, stage, most)
/** Files of the stage's own shape, and a tall one. */
const FILES = [{ width: 800, height: 500 }, { width: 3200, height: 2000 }, { width: 4800, height: 3000 }, { width: 900, height: 1600 }]

describe('a picture with the camera "clearest"', () => {
  it('hands the page that view beside the saved ones, and says which it is; the drawing stays as it is', () => {
    const doc = bakery()
    const { doc: drawn, options, said } = taken({ view: 'Clearest', width: 800 }, doc)
    expect(options).toEqual({ view: 'clearest', width: 800 })
    expect(drawn.views).toEqual([{ id: 'clearest', name: 'clearest', pose: expect.any(Object) }])
    expect(said).toMatch(/^Taken from [^:]*: no shape, name or label was found badly hidden there; from the usual view \d+ (is|are)(;[^.]*)?\. To keep it: \{"op":"saveView"/)
    expect(doc.views).toEqual([])
  })

  it('stands in the same place whatever the size of the file: it is reckoned for the stage that is drawn', () => {
    const doc = bakery()
    const asked = taken({ view: 'clearest' }, doc)
    for (const size of FILES) {
      const { doc: drawn, said } = taken({ view: 'clearest', ...size }, doc)
      expect([size, drawn.views, said]).toEqual([size, asked.doc.views, asked.said])
    }
    const zoom = (stage: typeof STAGE): number => taken({ view: 'clearest', projection: 'orthographic' }, doc, false, 'png', stage).doc.views[0].pose.zoom
    expect(zoom({ width: 800, height: 500 })).toBeCloseTo(zoom(STAGE) / 2, 6)
  })

  it('is the saved view of that name where there is one', () => {
    const doc = bakery()
    doc.views = [{ id: 'v1', name: 'Clearest', pose: { position: [0, 900, 900], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }]
    expect(taken({ view: 'clearest' }, doc)).toEqual({ doc, options: { view: 'clearest' } })
  })

  it('is not looked for where a deck or a PDF has no picture of the view', () => {
    const doc = bakery()
    for (const [format, includeView] of [['pptx', undefined], ['pptx', false], ['pdf', false]] as const) {
      const options = { view: 'clearest', includeView }
      expect(taken(options, doc, false, format)).toEqual({ doc, options })
    }
    expect(taken({ view: 'clearest', includeView: true }, doc, false, 'pptx').said).toMatch(/^Taken from /)
  })

  it('says from where it looks in a few words, as its sentence does', () => {
    const { said, seenFrom } = taken({ view: 'clearest' })
    expect(seenFrom).toMatch(/^\d+ degrees round( to the left)?, \d+ up(, without perspective)?$/)
    expect(said).toContain(`Taken from ${seenFrom}:`)
    expect([taken({ view: 'clearest' }, createDocument('Bakery')).seenFrom, taken({ view: 'top' }).seenFrom]).toEqual(['the usual view', undefined])
  })

  it('is the usual view where nothing is drawn', () => {
    const { options, said } = taken({ view: 'clearest' }, createDocument('Bakery'))
    expect([options, said]).toEqual([{ view: 'iso' }, undefined])
  })

  it('is the usual view where the drawing is too large to look for another, and says so', () => {
    const doc = bakery()
    expect(taken({ view: 'clearest', width: 800 }, doc, false, 'png', STAGE, { asked: 10, unasked: 1e9 })).toEqual({
      doc,
      options: { view: 'iso', width: 800 },
      said: 'Taken from the usual view: the drawing is too large to look for a clearer one. A saved view can be asked for by its name.',
      seenFrom: 'the usual view',
    })
  })
})

describe('a picture that did not ask for it', () => {
  it('says how many are hidden, and how many the camera "clearest" would hide', () => {
    for (const options of [{}, { view: 'iso' }]) expect(taken(options).said).toMatch(/^Shapes, names and labels hidden or crossed in this picture: [1-9]\d* \(the .*\)\. With the camera "clearest" no shape, name or label was found badly hidden\.$/)
  })

  it('says nothing where the drawing is too large to look for what is hidden', () => {
    const doc = bakery()
    expect(taken({}, doc, false, 'png', STAGE, { asked: 1e9, unasked: 10 })).toEqual({ doc, options: {} })
  })

  it('counts the same whatever the size of the file', () => {
    for (const size of FILES) expect([size, taken(size).said]).toEqual([size, taken({}).said])
  })

  it('says the same of a saved view that hides something', () => {
    const doc = bakery()
    const saved = (name: string, x: number): SavedView => ({ id: name, name, pose: { position: [x, 900, 900], target: [60, 0, 80], projection: 'perspective', zoom: 1 } })
    doc.views = [saved('Across', 700), saved('Behind', -900)]
    expect(taken({ view: 'across' }, doc).said).toMatch(/in this picture: [1-9]\d* \(.*\)\. With the camera "clearest" no shape/)
    expect(taken({ view: 'Behind' }, doc).said).toBeUndefined()
  })

  it('says nothing where nothing is hidden, and nothing of a flat picture, a close-up, another camera or a file that no camera draws', () => {
    expect(taken({}, bakery(40)).said).toBeUndefined()
    expect(taken({ mode: '2d' }).said).toBeUndefined()
    expect(taken({}, bakery(), true).said).toBeUndefined()
    expect(taken({ view: 'front' }).said).toBeUndefined()
    for (const format of ['svg', 'glb', 'json']) expect(taken({}, bakery(), false, format).said).toBeUndefined()
  })
})

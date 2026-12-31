import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../src/model/defaults'
import { LOW_VIEW } from '../src/api/clearestView'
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
    const { doc: drawn, options, said } = taken({ view: 'clearest' }, doc)
    expect([drawn, options, said]).toEqual([doc, { view: 'clearest' }, undefined])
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
    expect(taken({ view: 'top' }).said).toBeUndefined()
    for (const format of ['svg', 'glb', 'json']) expect(taken({}, bakery(), false, format).said).toBeUndefined()
  })
})

describe('a picture from a view too low for its names to be judged', () => {
  /** The bakery with a view saved from so many degrees over the ground. */
  const savedAt = (up: number, doc = bakery()): ArchDocument => {
    const rad = (up * Math.PI) / 180
    return { ...doc, views: [{ id: 'v1', name: 'Shop window', pose: { position: [56, 2000 * Math.sin(rad), 80 + 2000 * Math.cos(rad)], target: [56, 0, 80], projection: 'perspective', zoom: 1 } }] }
  }

  it('says so, and names the camera "clearest"', () => {
    for (const view of ['front', 'Side']) expect(taken({ view }).said).toBe(LOW_VIEW)
    for (const up of [3, 25]) expect(taken({ view: 'Shop window' }, savedAt(up)).said).toBe(LOW_VIEW)
  })

  it('says nothing of it from higher up, from straight above, of one name alone, of a close-up or of a file that is no picture', () => {
    const alone = bakery()
    delete alone.nodes.oven
    const others = [taken({ view: 'Shop window' }, savedAt(27)), taken({ view: 'Shop window' }, savedAt(90)), taken({ view: 'top' }), taken({ view: 'front' }, alone), taken({ view: 'front' }, bakery(), true), taken({ view: 'front' }, bakery(), false, 'mp4'), taken({ view: 'front', mode: '2d' }, bakery())]
    // The flat view asked with a camera is a picture of the 3D view all the same.
    expect(others.map(({ said }) => said === LOW_VIEW)).toEqual([false, false, false, false, false, false, true])
  })
})

describe('a picture whose names were asked to lie, so that none stands on a plate', () => {
  /** Three shelves in a row with a view saved from behind them: each hides its own name. */
  const shelves = (labelMode: 'flat' | 'billboard' = 'flat'): ArchDocument => {
    const doc = createDocument('Bakery')
    doc.settings.labelMode = labelMode
    ;['Rye', 'Wheat', 'Spelt'].forEach((label, at) => {
      doc.nodes[`s${at}`] = createNode({ id: `s${at}`, kind: 'art', label, layerId: doc.layers[0].id, x: at * 400, z: 0, size: { width: 120, depth: 120, height: 220 } })
    })
    return { ...doc, views: [{ id: 'v1', name: 'Behind', pose: { position: [400, 1300, -1700], target: [400, 0, 0], projection: 'perspective', zoom: 1 } }] }
  }
  const BILLBOARD = '"labels": "billboard" draws the hidden names again where they have room, facing the camera.'

  it('counts the names that their own shapes hide, and names what shows them', () => {
    for (const labelMode of ['flat', 'document'] as const) {
      expect(taken({ view: 'Behind', labelMode }, shelves()).said).toBe(`Shapes, names and labels hidden or crossed in this picture: 3 (the name "Rye", the name "Wheat", the name "Spelt"). With the camera "clearest" no shape, name or label was found badly hidden. ${BILLBOARD}`)
    }
  })

  it('counts none of them where plates show them', () => {
    for (const labelMode of ['billboard', undefined] as const) expect(taken({ view: 'Behind', labelMode }, shelves()).said).toBeUndefined()
  })
})

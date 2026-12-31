import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { checkAnswered, checkReport, describeCheck } from './check'
import { checkSteps } from './checkBound'
import { asksClearest, clearestSaid, clearestView, faultsFrom, hiddenSaid, UNASKED_STEPS_AT_MOST } from './clearestView'
import { heightOfPicture } from './heightOfPicture'
import { applyOps } from './ops'
import { PICTURE_SIZE } from './pictureNames'

/** The camera of a picture from which the least is hidden. The shop is made up. */

/** A basket, and a rack of this height that stands before it from the usual view. */
function shop(height: number): ArchDocument {
  const doc = createDocument('Bicycle shop')
  const layerId = doc.layers[0].id
  const put = (id: string, label: string, x: number, z: number, high: number): void => void (doc.nodes[id] = createNode({ id, kind: 'box', label, layerId, x, z, size: { width: 160, depth: 96, height: high } }))
  put('basket', 'Basket', 0, 0, 40)
  put('rack', 'Rack', 112, 160, height)
  doc.edges.e1 = createEdge({ id: 'e1', source: 'basket', target: 'rack' })
  return doc
}

/** A plain layout: the shape in front hides the name of the one behind it from the usual view. */
const fan = (): ArchDocument =>
  applyOps(createDocument('Bakery'), [
    { op: 'addShape', concept: 'client', label: 'Web shop', id: 'w' },
    { op: 'addShape', concept: 'service', label: 'Orders', id: 'o' },
    { op: 'addShape', concept: 'service', label: 'Returns', id: 'r' },
    { op: 'connect', from: 'w', to: 'o' },
    { op: 'connect', from: 'w', to: 'r' },
    { op: 'layout' },
  ]).doc

describe('the clearest view of a drawing', () => {
  it('is the usual one where nothing is hidden from there', () => {
    const taken = clearestView(shop(40), PICTURE_SIZE)!
    expect([taken.faults, taken.usual, taken.partly, taken.partlyUsual]).toEqual([0, 0, 0, 0])
    expect(clearestSaid(taken)).toBe('Taken from the usual view: no shape, name or label was found badly hidden there. To keep it: {"op":"saveView","name":"Clear view","look":"iso"}')
  })

  it('is another where that hides less, the same one every time, and nothing of the drawing changes', () => {
    const doc = shop(200)
    const before = structuredClone(doc)
    const taken = clearestView(doc, PICTURE_SIZE)!
    expect(taken.usual).toBeGreaterThan(0)
    expect(taken.faults).toBeLessThan(taken.usual)
    expect(clearestView(doc, PICTURE_SIZE)).toEqual(taken)
    expect(doc).toEqual(before)
  })

  it('is another too where the usual view hides a part of a shape and no more', () => {
    const doc = shop(80)
    const taken = clearestView(doc, PICTURE_SIZE)!
    expect([taken.usual, taken.partlyUsual]).toEqual([0, 1])
    expect(taken.partly).toBe(0)
    expect(clearestSaid(taken)).toMatch(/^Taken from [^:]*: no shape, name or label was found badly hidden there; shapes partly behind others: 0 there, 1 from the usual view\. To keep/)
    expect(checkReport(doc).notes).toBeUndefined()
  })

  it('stays the usual one where a shape hides a name there that a plate shows', () => {
    const taken = clearestView(fan(), PICTURE_SIZE)!
    expect([taken.faults, taken.usual]).toEqual([0, 0])
    expect(clearestSaid(taken)).toMatch(/^Taken from the usual view: no shape, name or label was found badly hidden there/)
  })

  it('is said with the operation that keeps it, and a drawing that opens with that view hides no more', () => {
    const doc = shop(200)
    const taken = clearestView(doc, PICTURE_SIZE)!
    const said = clearestSaid(taken)
    expect(said).toMatch(/^Taken from \d+ degrees round( to the left)?, \d+ up(, without perspective)?: no shape, name or label was found badly hidden there; from the usual view \d+ (is|are)(; shapes partly behind others: \d+ there, \d+ from the usual view)?\. To keep it: \{"op":"saveView"/)
    const kept = applyOps(doc, [JSON.parse(said.slice(said.indexOf('{')))]).doc
    expect(kept.views.map(({ name }) => name)).toEqual(['Clear view'])
    kept.views[0].start = true
    expect(checkReport(doc).notes).toBeDefined()
    expect(checkReport(kept).notes).toBeUndefined()
  })

  it('names the diagram inside a shape that the picture is of', () => {
    expect(clearestSaid(clearestView(shop(200), PICTURE_SIZE)!, 'g1')).toMatch(/"diagram":"g1"\}$/)
  })

  it('keeps the projection that was asked', () => {
    for (const projection of ['perspective', 'orthographic'] as const) expect(clearestView(shop(200), PICTURE_SIZE, projection)!.pose.projection).toBe(projection)
  })

  it('is nothing for a drawing with nothing in it', () => {
    expect(clearestView(createDocument('Bakery'), PICTURE_SIZE)).toBeNull()
  })

  it('is asked by its word in any case, and a saved view of that name is that saved view', () => {
    const { pose } = clearestView(shop(40), PICTURE_SIZE)!
    expect(asksClearest(' Clearest ', [])).toBe(true)
    expect(asksClearest('iso', [])).toBe(false)
    expect(asksClearest('clearest', [{ id: 'v1', name: 'Clearest', pose }])).toBe(false)
  })
})

describe('what a picture hides', () => {
  /** The words of a line that lie over the name of the shape above it; `far`: how far away the third shape is, and with it how small the names are. */
  const words = (far: number): ArchDocument =>
    applyOps(createDocument('Bakery'), [
      { op: 'addShape', concept: 'client', label: 'Web shop', id: 'w', position: { x: 0, z: 0 } },
      { op: 'addShape', concept: 'service', label: 'Orders', id: 'o', position: { x: 0, z: 260 } },
      { op: 'addShape', concept: 'service', label: 'Returns', id: 'r', position: { x: far, z: 0 } },
      { op: 'connect', from: 'w', to: 'o', label: 'sends', id: 'c' },
      { op: 'updateConnector', connector: 'c', labelAlong: 0.1 },
    ]).doc

  it('counts a name that the words of a line lie over, and none that a plate shows', () => {
    expect(faultsFrom(undefined, words(400), PICTURE_SIZE)).toEqual(['the name "Web shop"', 'the name "Web shop"'])
    expect(faultsFrom(undefined, words(1900), PICTURE_SIZE)).toEqual([])
  })

  it('is said by name, and the first three of more', () => {
    expect(faultsFrom(undefined, shop(200), PICTURE_SIZE)).toEqual(['the shape "Basket"'])
    expect(hiddenSaid(['the shape "Basket"'], { faults: 0, complete: true })).toBe('Shapes, names and labels hidden or crossed in this picture: 1 (the shape "Basket"). With the camera "clearest" no shape, name or label was found badly hidden.')
    expect(hiddenSaid(['a', 'b', 'c', 'd', 'e'], { faults: 2, complete: true })).toBe('Shapes, names and labels hidden or crossed in this picture: 5 (a, b, c and 2 more). With the camera "clearest" it is 2.')
  })

  it('holds what the check notes of the same view', () => {
    const doc = fan()
    // The name of the shape behind stands on a plate over it: it is read, and nothing is counted.
    expect(checkReport(doc).notes).toBeUndefined()
    expect(faultsFrom(undefined, doc, PICTURE_SIZE)).toEqual([])
    // A word that lies wherever such a plate would stand leaves it hidden, for the check and for the picture.
    doc.nodes.board = { ...createNode({ id: 'board', kind: 'box', label: 'WWWWWWWW', layerId: doc.layers[0].id, x: 200, z: 0, style: { fontSize: 900 } }), size: { width: 2000, depth: 1000, height: 1 } }
    expect(checkReport(doc).notes?.map(({ kind, shapes }) => [kind, shapes])).toEqual([['hidden-in-3d', ['o', 'r']]])
    expect(faultsFrom(undefined, doc, PICTURE_SIZE)).toEqual(['the name "Orders"'])
    expect(clearestView(doc, PICTURE_SIZE)).toMatchObject({ faults: 0, usual: 1 })
  })
})

describe('the steps of the clearest view', () => {
  /** What the usual view of a drawing takes. */
  const usualTakes = (doc: ArchDocument): number => {
    const steps = checkSteps()
    faultsFrom(undefined, doc, PICTURE_SIZE, undefined, steps)
    return steps.taken
  }

  it('a view that passes their bound is not taken, and the best until then stands', () => {
    const doc = shop(200)
    const all = checkSteps()
    const best = clearestView(doc, PICTURE_SIZE, undefined, all)!
    expect(best.complete).toBe(true)
    const short = Array.from({ length: 40 }, (_, at) => clearestView(doc, PICTURE_SIZE, undefined, checkSteps(Math.ceil((all.taken * (at + 1)) / 40))))
    const first = short.find((one) => one !== null)!
    expect(first.complete).toBe(false)
    expect(first.faults).toBeGreaterThanOrEqual(best.faults)
    expect(first.usual).toBe(best.usual)
    expect(short.at(-1)).toEqual(best)
  })

  it('where the usual view passes it nothing is taken, and nothing is said of what is hidden', () => {
    const doc = shop(200)
    expect(clearestView(doc, PICTURE_SIZE, undefined, checkSteps(10))).toBeNull()
    expect(faultsFrom(undefined, doc, PICTURE_SIZE, undefined, checkSteps(usualTakes(doc) - 1))).toEqual([])
    expect(faultsFrom(undefined, doc, PICTURE_SIZE, undefined, checkSteps(usualTakes(doc)))).toEqual(['the shape "Basket"'])
  })

  it('where not every view was looked from, a picture says that the camera hides as many or fewer', () => {
    expect(hiddenSaid(['a', 'b', 'c'], { faults: 2, complete: false })).toMatch(/With the camera "clearest" it is 2 or fewer\.$/)
  })

  it('names that words may lie over count, each with every text', () => {
    const named = (texts: boolean): ArchDocument => {
      const doc = shop(40)
      for (const node of Object.values(doc.nodes)) doc.nodes[node.id] = { ...node, kind: 'actor' }
      doc.edges.e1 = { ...doc.edges.e1, label: texts ? 'rolls' : '' }
      return doc
    }
    expect(usualTakes(named(true))).toBeGreaterThan(usualTakes(named(false)))
  })

  it('a drawing of 1,000 shapes and connectors is looked from every side for a plain picture', () => {
    const doc = createDocument('Bicycle shop')
    for (let at = 0; at < 600; at++) doc.nodes[`b${at}`] = createNode({ id: `b${at}`, kind: 'box', label: `Basket ${at}`, layerId: doc.layers[0].id, x: (at % 25) * 240, z: Math.floor(at / 25) * 200, size: { width: 160, depth: 96, height: 40 } })
    for (let at = 0; at < 400; at++) doc.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `b${at}`, target: `b${at + 25}`, label: 'rolls' })
    expect(clearestView(doc, PICTURE_SIZE, undefined, checkSteps(UNASKED_STEPS_AT_MOST))!.complete).toBe(true)
  })
})

describe('what names the camera "clearest"', () => {
  it('is a check with a note of any kind that is judged from one side in 3D', () => {
    const kinds = ['shape-behind', 'hidden-in-3d', 'words-behind', 'words-on-head', 'name-crossed', 'names-meet', 'labels-crowded', 'label-near', 'crossings', 'part-unseen'] as const
    const advised = kinds.filter((kind) => describeCheck({ ...checkReport(shop(40)), notes: [{ kind, message: 'A note.', shapes: [] }] }).includes('camera "clearest"'))
    expect(advised).toEqual(['shape-behind', 'hidden-in-3d', 'words-behind', 'words-on-head', 'name-crossed', 'names-meet'])
  })

  it('is a check with a note of 3D that another side may not have, and no other', () => {
    expect(describeCheck(checkReport(shop(200)))).toContain('\nA picture with the camera "clearest" looks from where the least is hidden in 3D.\nChecked 1 diagram:')
    expect(describeCheck(checkReport(shop(40)))).not.toContain('clearest')
  })

  it('is a check that a door answers, which says whether that side shows it', () => {
    const said = (doc: ArchDocument): [string | undefined, string] => {
      const report = checkAnswered(doc)
      return [report.clearest, describeCheck(report)]
    }
    const clear = said(shop(200))
    expect(clear).toEqual(['clear', expect.stringContaining('\nA picture with the camera "clearest" is taken from where none of this was found badly hidden.\n')])
    // High racks all along the south hide the basket from every side that is tried.
    const walled = shop(2000)
    for (const [at, x] of [-400, -230, -60, 280, 450].entries()) walled.nodes[`wall${at}`] = { ...walled.nodes.rack, id: `wall${at}`, position: { x, z: 160 } }
    const none = said(walled)
    expect(none).toEqual(['none', expect.stringContaining('\nThe camera "clearest" finds no view that hides less. Make more room between the shapes.\n')])
    expect(said(shop(40))[0]).toBeUndefined()
  })

  it('is a check of a large diagram as well, where no other side is tried', () => {
    const doc = shop(500)
    for (let at = 0; at < 60; at++) doc.nodes[`far${at}`] = { ...doc.nodes.basket, id: `far${at}`, label: '', position: { x: -400 - (at % 8) * 200, z: -400 - Math.floor(at / 8) * 200 } }
    const report = checkAnswered(doc)
    expect([report.clearest, describeCheck(report)]).toEqual([undefined, expect.stringContaining('looks from where the least is hidden in 3D.')])
  })

  it('is a height that fits the drawing: that of the view it takes', () => {
    const doc = shop(200)
    const { pose } = clearestView(doc, PICTURE_SIZE)!
    const kept: ArchDocument = { ...doc, views: [{ id: 'v1', name: 'Kept', pose }] }
    expect(heightOfPicture(doc, null, 1600, { flat: false, camera: 'clearest' })).toBe(heightOfPicture(kept, null, 1600, { flat: false, camera: 'Kept' }))
    // The same view at every width: a picture twice as wide is twice as high.
    expect(heightOfPicture(doc, null, 4800, { flat: false, camera: 'clearest' })).toBe(heightOfPicture(kept, null, 4800, { flat: false, camera: 'Kept' }))
    expect(heightOfPicture(doc, null, 1600, { flat: false, camera: 'clearest' })).not.toBe(heightOfPicture(doc, null, 1600, { flat: false }))
  })
})

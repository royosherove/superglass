import { describe, expect, it } from 'vitest'
import { pngHead } from '../art/testing/madePhotos'
import { dataUrl } from '../files/base64'
import { FILE_LIMITS } from '../files/limits'
import { named, tableOf } from '../files/tableTestkit'
import { canvasPictureSent, fileWords } from '../files/words'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/**
 * A picture on shapes by operation, where the drawing is large or strange: several diagrams, a full table of
 * files, ids that are no ids of the table, and a shape that is filled and removed in one batch.
 */

const OAK = { name: 'Oak.png', data: dataUrl('image/png', pngHead(40, 40)) }
const lettersOf = (...points: number[]): string => String.fromCodePoint(...points)

/** The drawing "Saltworks": a pan (a box) in the main diagram and, inside each of five sheds, a pit (a zone). */
function saltworks(): ArchDocument {
  const doc = createDocument('Saltworks')
  doc.nodes.pan = createNode({ id: 'pan', kind: 'box', layerId: doc.groundLayerId, label: 'Pan' })
  doc.diagrams = {}
  for (let at = 0; at < 5; at += 1) {
    const within = newSubDiagram(`Shed ${at}`, `g-shed${at}`)
    within.nodes.pit = createNode({ id: 'pit', kind: 'zone', layerId: within.groundLayerId, label: 'Pit' })
    doc.diagrams[within.id] = within
    doc.nodes[`shed${at}`] = { ...createNode({ id: `shed${at}`, kind: 'box', layerId: doc.groundLayerId, x: (at + 1) * 240, z: 0, label: `Shed ${at}` }), explodesTo: within.id }
  }
  return doc
}

describe('one card by a rule in every diagram', () => {
  it('is one entry, worn by the shapes of the main diagram and of the five inside', () => {
    const { doc, results } = applyOps(saltworks(), [{ op: 'updateWhere', everywhere: true, shapes: {}, set: { style: { picture: OAK } } }])
    expect(Object.keys(doc.files ?? {})).toEqual(['f1'])
    expect(Object.values(doc.diagrams ?? {}).map((within) => within.nodes.pit.style.picture)).toEqual(['f1', 'f1', 'f1', 'f1', 'f1'])
    expect(doc.nodes.pan.style.picture).toBe('f1')
    expect(results[0].say).toBe('11 shapes wear the picture "Oak.png" (file "f1"), one tile 40 units wide.')
  })
})

describe('a picture on shapes and the room of a full table', () => {
  const full = (unnamed: readonly string[]): ArchDocument => {
    const doc = createDocument('Saltworks')
    doc.nodes.pan = createNode({ id: 'pan', kind: 'box', layerId: doc.groundLayerId, label: 'Pan' })
    return { ...doc, ...named(tableOf(FILE_LIMITS.entries), unnamed) }
  }
  const fill = { op: 'updateShape', shape: 'pan', style: { picture: OAK } }

  it('refuses a card where every entry is named, by the standing sentence, and leaves the drawing as it was', () => {
    const before = full([])
    const kept = JSON.stringify(before)
    expect(refusal(before, fill)).toBe(`ops[0] (updateShape): ${fileWords.tableFullNamed(OAK.name)}`)
    expect(JSON.stringify(before)).toBe(kept)
  })

  it('makes room where entries are named by nothing, and the answer warns how many files left', () => {
    const { doc, warnings } = applyOps(full(['f7', 'f9']), [fill])
    expect(warnings).toContain(`ops[0] (updateShape): ${fileWords.madeRoom(2)}`)
    expect(Object.keys(doc.files ?? {})).toHaveLength(FILE_LIMITS.entries - 1)
    expect(doc.files?.[doc.nodes.pan.style.picture ?? '']?.name).toBe(OAK.name)
  })
})

describe('strange ids and a shape that goes in the same batch', () => {
  const pan = (style: object) => ({ op: 'updateShape', shape: 'pan', style })
  const none = (id: string): string => `ops[0] (updateShape): ${canvasPictureSent.noSuchEntry('style.picture', id, [])}`

  it('an id of 81 letters and an id with a line break are ids that the table has not, shown cut and on one line', () => {
    expect(refusal(saltworks(), pan({ picture: 'f'.repeat(81) }))).toBe(none('f'.repeat(81)))
    const broken = refusal(saltworks(), pan({ picture: `f1${lettersOf(0x0a)}f2` }))
    expect(broken).toBe(none(`f1${lettersOf(0x0a)}f2`))
    expect(broken).not.toContain(lettersOf(0x0a))
    expect(broken).not.toContain('f'.repeat(62))
  })

  it('a shape that is filled and removed in one batch leaves the entry of its card', () => {
    const { doc } = applyOps(saltworks(), [pan({ picture: OAK }), { op: 'removeShape', shape: 'pan' }])
    expect(doc.nodes.pan).toBeUndefined()
    expect(Object.keys(doc.files ?? {})).toEqual(['f1'])
  })

  it('a shape whose style was taken from it passes an update of another field', () => {
    const doc = saltworks()
    const { doc: after } = applyOps(doc, [{ op: 'updateShape', shape: 'pan', size: { width: 200 } }])
    expect(after.nodes.pan.size.width).toBe(200)
    expect('picture' in after.nodes.pan.style).toBe(false)
  })
})

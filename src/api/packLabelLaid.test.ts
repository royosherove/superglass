import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { takePackSetsHere } from '../extend/icons/packSetsHere'
import { createDocument } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { copiedShapeId } from '../packs/id'
import { keepShapesOfWorkspace } from '../packs/shapesHere'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { readPack, readShape } from './testing/laidPacksKit'

/**
 * The label that a batch lays for a shape of an installed pack: the label of the pack's file without the signs
 * that draw nothing. A label that stands in a drawing is the drawing's and stays to the letter.
 */

/** A text made of signs by their numbers. */
const sign = (...numbers: number[]): string => String.fromCodePoint(...numbers)

const POTTERY = '/srv/pottery'
const inPottery = (ops: unknown[], doc: ArchDocument = createDocument()) => applyOps(doc, ops, { packsOf: POTTERY })
const shapes = (doc: ArchDocument): NodeItem[] => Object.values(doc.nodes)

/** One sign of each family that draws nothing between two Latin letters, by its number. */
const DRAW_NOTHING = [0x115f, 0x1160, 0x3164, 0xffa0, 0x34f, 0x180e, 0x2800, 0xfe0f, 0xfe00, 0xe0100, 0xe01ef, 0xfff9, 0xfffa, 0xfffb, 0x1d173, 0xd83d, 0xdc00]

/** Hands the workspace a pack "clayworks" with one shape of each of these labels, and answers the ids of the shapes. */
function handLabels(labels: (string | { label: string; name: string })[]): string[] {
  const files = labels.map((_, nth) => `pot-${nth + 1}`)
  keepShapesOfWorkspace(POTTERY)([readPack('clayworks', 'The clayworks', ...labels.map((said, nth) => readShape(files[nth], typeof said === 'string' ? { label: said } : said)))])
  return files.map((file) => copiedShapeId('clayworks', file)!)
}

beforeEach(() => takePackSetsHere(() => null))
afterEach(() => takePackSetsHere(() => null))

describe('the label that a batch lays for a shape of an installed pack', () => {
  it('comes without a sign that draws nothing, of each family, by addShape with no label sent', () => {
    const ids = handLabels(DRAW_NOTHING.map((number) => `Glazed${sign(number)}jug`))
    const laid = shapes(inPottery(ids.map((concept) => ({ op: 'addShape', concept }))).doc)
    expect(laid.map((shape) => shape.label)).toEqual(ids.map(() => 'Glazedjug'))
    expect(laid.map((shape) => shape.concept)).toEqual(ids)
  })

  it("is the shape's name where nothing of the label shows, and the name of its file where nothing of the name shows either", () => {
    const unseen = sign(0x3164, 0x2800)
    const ids = handLabels([{ label: unseen, name: 'Tall vase' }, { label: unseen, name: sign(0x115f, 0xffa0) }])
    expect(shapes(inPottery(ids.map((concept) => ({ op: 'addShape', concept }))).doc).map((shape) => shape.label)).toEqual(['Tall vase', 'pot-2'])
  })

  it('says two shapes of one label where the labels of two shapes of a pack differ only by a sign that draws nothing', () => {
    const ids = handLabels(['Slip bowl', `Slip${sign(0x34f)} bowl`])
    const answer = inPottery([{ op: 'addShape', concept: ids[0], id: 'first' }, { op: 'addShape', concept: ids[1], id: 'second' }])
    expect(shapes(answer.doc).map((shape) => shape.label)).toEqual(['Slip bowl', 'Slip bowl'])
    expect(answer.warnings).toEqual(['ops[1] (addShape): a shape labelled "Slip bowl" already exists (first), so the label no longer says which one: refer to these two by id (first, second).'])
  })

  it('leaves a label that the operation sends as the operation sends it', () => {
    const [id] = handLabels(['Slip bowl'])
    const sent = `Bowl${sign(0x3164)} of mine`
    const plain = shapes(applyOps(createDocument(), [{ op: 'addShape', label: sent }]).doc)[0].label
    expect(shapes(inPottery([{ op: 'addShape', concept: id, label: sent }]).doc)[0].label).toBe(plain)
  })
})

describe('a drawing that holds a shape of a pack whose label holds signs that draw nothing', () => {
  it('opens, is outlined, takes a batch and is written back with that label to the letter', () => {
    const [id] = handLabels(['Slip bowl'])
    const stood = `Slip${sign(0x3164, 0x34f, 0x2800)} bowl ${sign(0xfe0f)}`
    const placed = inPottery([{ op: 'addShape', concept: id, id: 'bowl' }]).doc
    const drawing: ArchDocument = { ...placed, nodes: { ...placed.nodes, bowl: { ...placed.nodes.bowl, label: stood } } }
    const opened = parseDocument(JSON.parse(serializeDocument(drawing)))
    expect(opened.repairs).toBe(0)
    expect(opened.doc.nodes.bowl.label).toBe(stood)
    expect(describeDocument(opened.doc)).toContain('bowl')
    const after = inPottery([{ op: 'addShape', label: 'Beside' }, { op: 'connect', from: 'bowl', to: 'Beside' }], opened.doc).doc
    expect(after.nodes.bowl).toEqual(opened.doc.nodes.bowl)
    expect(parseDocument(JSON.parse(serializeDocument(after))).doc.nodes.bowl.label).toBe(stood)
  })
})

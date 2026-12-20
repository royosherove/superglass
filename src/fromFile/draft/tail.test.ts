import { describe, expect, it } from 'vitest'
import { createFromOps } from '../../api/ops'
import { parseDocument, serializeDocument } from '../../model/validate'
import { carriesOldKey, metOf, withOldKey } from '../../import/testing/oldKeyDecidesNothing'
import { notMeantToRun } from '../../model/notMeantToRun'
import { NOT_KEPT, noteLines, USUAL_FIGURES } from '../note'
import { cutSays } from '../words'
import { cardOf, tailOps } from './tail'
import { DEPLOY, drawn, recording } from './testing'

const CUT = { read: 59_983, of: 100_700, line: 3157 }
const labelsOf = (ops: object[]): string[] => ops.flatMap((op) => ('label' in op && typeof op.label === 'string' ? [op.label] : []))

describe('the tail of a drawing made from a file', () => {
  it('is the file as a shape, the note and the arranging, in that order', () => {
    expect(tailOps(DEPLOY).map((op) => ('op' in op ? op.op : ''))).toEqual(['addShape', 'addShape', 'layout'])
    expect(tailOps(DEPLOY)[0]).toEqual({ op: 'addShape', kind: 'image', label: 'deploy.yml', file: DEPLOY.card })
  })

  it("ends the note with the app's own line on whose figures the shapes carry", () => {
    expect(labelsOf(tailOps(DEPLOY))[1].split('\n')).toEqual([...noteLines('deploy.yml', null), USUAL_FIGURES])
    expect(labelsOf(tailOps({ ...DEPLOY, cut: CUT }))[1]).toContain(cutSays(CUT))
  })

  it('the note of a drawing with no shape of the file ends with the line that the file is not kept', () => {
    const tail = tailOps({ ...DEPLOY, card: null })
    expect(tail).toHaveLength(2)
    expect(labelsOf(tail)[0].split('\n').at(-1)).toBe(NOT_KEPT)
  })

  it('never keeps a file that seemed to hold a secret, and says so on the note', () => {
    const tail = tailOps({ ...DEPLOY, sentAnyway: true })
    expect(tail).toHaveLength(2)
    expect(labelsOf(tail)[0].split('\n').at(-1)).toBe(NOT_KEPT)
  })

  it.each([
    ['with a card', DEPLOY, 1],
    ['with none', { ...DEPLOY, card: null }, 0],
    ['for a file sent anyway', { ...DEPLOY, sentAnyway: true }, 0],
  ])('applies on an empty document in one batch, %s', (_, handed, files) => {
    const { doc } = createFromOps('deploy.yml, as it is today', tailOps(handed))
    expect(Object.keys(doc.files ?? {})).toHaveLength(files)
    expect([notMeantToRun(doc), carriesOldKey(doc)]).toEqual([true, false])
    expect(Object.values(doc.nodes).filter((node) => node.kind === 'note')).toHaveLength(1)
  })

  it('keeps the file through a save and a reload, and says nothing of how work runs after it', () => {
    const back = parseDocument(serializeDocument(drawn(DEPLOY, recording('deploy.yml')))).doc
    expect(Object.values(back.files ?? {})).toEqual([DEPLOY.card])
    expect(notMeantToRun(back)).toBe(true)
  })

  it('a drawing made from a file of a pipeline carries no key about running it, and lists the findings, shows the chip and plays as with the key of an older file', () => {
    const doc = drawn(DEPLOY, recording('deploy.yml'))
    expect(carriesOldKey(doc)).toBe(false)
    expect([metOf(doc).quiet, metOf(doc).listed]).toEqual([true, []])
    expect(metOf(withOldKey(doc))).toEqual(metOf(doc))
  })

  it('lands the file and the note on the lowest layer, under the flow and clear of it', () => {
    const doc = drawn(DEPLOY, recording('deploy.yml'))
    const lowest = doc.layers[0]
    const [flow, own] = [Object.values(doc.nodes).filter((node) => node.concept !== undefined && node.layerId === lowest.id), Object.values(doc.nodes).filter((node) => node.concept === undefined)]
    expect(own.map((node) => [node.kind, node.layerId])).toEqual([['image', lowest.id], ['note', lowest.id]])
    const bottom = Math.max(...flow.map((node) => node.position.z + node.size.depth / 2))
    for (const node of own) expect(node.position.z - node.size.depth / 2).toBeGreaterThan(bottom)
  })

  it('makes a card of what a shape needs and nothing more', () => {
    expect(cardOf({ ...DEPLOY.card!, known: true } as never)).toEqual(DEPLOY.card)
  })
})

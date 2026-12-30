import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { flattenToRoot } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { withCopies } from './copiesCheck'
import { checkAnswer, describeChanges, describeDocument } from './index'
import { followedCopy } from './followLive'
import { applyOps } from './ops'
import type { ApplyResult } from './ops'
import type { Originals } from './originals'

/** A copy that follows its original: when it is brought up to date by itself, what leaves it as it is, and what is said of it. */

const shape = (id: string, label: string, more: object = {}): object => ({ op: 'addShape', id, kind: 'box', label, ...more })
const drawn = (name: string, ops: unknown[]): ArchDocument => applyOps(createDocument(name), ops).doc
const bakery = drawn('Our bakery', [shape('counter', 'Counter'), shape('oven', 'Oven'), shape('cellar', 'Cellar'), { op: 'connect', id: 'loaves', from: 'oven', to: 'counter' }])
const originals = (doc: ArchDocument, more: Partial<Originals> = {}): Originals => ({ itself: 'town', read: new Map([['bakery', { doc }]]), there: [], ...more })
const apply = (doc: ArchDocument, ops: unknown[], original = bakery): ApplyResult => applyOps(doc, ops, { originals: originals(original) })

const LIVE = { op: 'insertDiagram', from: 'bakery', shape: 'bread', live: true }
const street = drawn('Town', [shape('bread', 'Bread'), shape('milk', 'Milk')])
const town = apply(street, [LIVE]).doc
const grown = applyOps(bakery, [shape('shelf', 'Shelf')]).doc
const without = (id: string): ArchDocument => applyOps(bakery, [{ op: 'removeShape', shape: id }]).doc
const follow = (doc: ArchDocument, original: ArchDocument, more: Partial<Originals> = {}): ReturnType<typeof followedCopy> => followedCopy(flattenToRoot(doc), 'g1', originals(original, more))
const checked = (doc: ArchDocument, original: ArchDocument, follows = ['g1']): ReturnType<typeof checkAnswer> =>
  withCopies(checkAnswer(doc), doc, { itself: 'town', read: originals(original).read, told: new Set(['bakery']), unread: [], follows: new Set(follows), unasked: follows.length === 0 ? ['g1'] : [] })
const refusal = (run: () => unknown): string => {
  try {
    run()
  } catch (error) {
    return (error as Error).message
  }
  return 'nothing was refused'
}

describe('what comes by itself', () => {
  it('is what the update brings, and the drawing that was handed over stays as it was', () => {
    const before = serializeDocument(town)
    const came = follow(town, grown)
    expect('doc' in came && serializeDocument(came.doc)).toBe(serializeDocument(apply(town, [{ op: 'updateFromOriginal' }], grown).doc))
    expect(serializeDocument(town)).toBe(before)
  })

  it('comes beside decisions, and connectors that go in at what stays, and over places and looks that were given here', () => {
    const told = apply(town, [
      { op: 'connect', from: 'milk', to: 'bread', toInside: 'counter' },
      // A decision keeps the name of a shape that goes.
      { op: 'setDecision', title: 'One cellar', shapes: ['cellar'], diagram: 'g1' },
      { op: 'updateShape', diagram: 'g1', shape: 'oven', style: { fill: '#0a7' }, position: { x: 900, z: 40 } },
    ]).doc
    expect(follow(told, without('cellar'))).toHaveProperty('doc')
  })
})

describe('what leaves a copy as it is', () => {
  it.each([
    ['a shape that was added in it', [shape('mine', 'Mine', { diagram: 'g1' })], grown, 'something in it was changed here (1 shape)'],
    ['a word that was changed in it', [{ op: 'updateShape', diagram: 'g1', shape: 'oven', label: 'Stone oven' }], grown, 'something in it was changed here (1 shape)'],
    ['a connector of one\'s own to a shape that goes', [{ op: 'connect', diagram: 'g1', from: 'cellar', to: 'oven' }], without('cellar'), 'something in it was changed here (1 connector)'],
    ['a diagram that was put into a shape of it', [{ op: 'createSubDiagram', diagram: 'g1', shape: 'cellar' }, shape('mine', 'Mine', { diagram: 'g2' })], without('cellar'), 'something in it was changed here (1 shape)'],
    ['a connector that goes in at a shape that goes', [{ op: 'connect', from: 'milk', to: 'bread', toInside: 'cellar' }], without('cellar'), '(1 connector)'],
    ['a story over a shape that goes', [{ op: 'connect', from: 'milk', to: 'bread' }, { op: 'setScenario', scenario: 'Morning', steps: [{ hop: 'Oven -> Counter', say: 'Fresh bread.', diagram: 'g1' }] }], without('oven'), '(1 story)'],
  ])('%s', (_, ops, original, why) => {
    const changed = apply(town, ops).doc
    expect(follow(changed, original)).toEqual({ why: expect.stringContaining(why) })
    const [finding] = checked(changed, original).findings.filter(({ kind }) => kind === 'copy-behind')
    expect(finding.message).toContain(why)
    expect(finding.message).toContain('{ "op": "updateFromOriginal", "diagram": "g1" } brings what is new.')
    // The way on that the check gives is one that the operation takes.
    expect(apply(changed, [{ op: 'updateFromOriginal', diagram: 'g1' }], original).results[0].say).toMatch(/^Brought the copy|^Nothing came: what the originals changed was changed here too/)
  })

  it('a copy whose file does not say what was copied', () => {
    const unknown = structuredClone(town)
    delete unknown.diagrams!.g1.copyPrint
    expect(follow(unknown, grown)).toEqual({ why: 'the file does not say what was copied, so nothing tells what was changed here' })
  })

  it('a ring, by the way round', () => {
    expect(follow(town, grown, { ring: () => ['town', 'bakery', 'mill'] })).toEqual({ why: 'this diagram would follow itself: it holds a copy of bakery, bakery one of mill, mill one of town. Each would grow at every change' })
  })

  it('a phase that it shows and that the original has no more', () => {
    const phased = applyOps(bakery, [{ op: 'setPhase', name: 'Now' }, { op: 'setPhase', name: 'Later' }]).doc
    const copy = apply(street, [{ ...LIVE, phase: 'Later' }], phased).doc
    expect(follow(copy, grown)).toEqual({ why: expect.stringContaining('which that has no more') })
  })
})

describe('what is said', () => {
  it('the answers name what follows, until when, and how it ends', () => {
    expect(apply(street, [LIVE]).results[0]).toMatchObject({ say: expect.stringContaining('It follows bakery from now on: what changes there comes here by itself, as long as nothing in the copy is changed here. updateFromOriginal with "live": false turns that off.'), follows: [{ diagram: 'g1', from: 'bakery', live: true }] })
    const plainTown = apply(street, [{ ...LIVE, live: undefined }]).doc
    expect(apply(plainTown, [{ op: 'updateFromOriginal', live: true }]).results[0].say).toMatch(/^The copy in g1 is as its original\. g1 follows bakery from now on: /)
    const changed = apply(plainTown, [shape('mine', 'Mine', { diagram: 'g1' })]).doc
    expect(apply(changed, [{ op: 'updateFromOriginal', live: true }]).results[0].say).toContain('g1 has changes of this drawing now, so it is left alone while those stand: updateFromOriginal brings what is new and keeps them.')
    const off = apply(town, [{ op: 'updateFromOriginal', live: false }], grown)
    expect(off.results[0].say).toBe('g1 no longer follows its original: it stays as it is until updateFromOriginal brings what is new.')
    expect(Object.keys(off.doc.diagrams!.g1.nodes)).not.toContain('shelf')
    expect(apply(plainTown, [{ op: 'updateFromOriginal', live: false }]).results[0].say).toBe('g1: this copy does not follow its original, and nothing was changed.')
  })

  it('what cannot be is refused with the way on', () => {
    expect(refusal(() => apply(street, [{ op: 'insertDiagram', shape: 'bread', document: bakery, live: true }]))).toContain('"live" goes with "from"')
    expect(refusal(() => apply(town, [{ op: 'updateFromOriginal', live: false, overwrite: true }]))).toContain('"live": false only ends the following')
    expect(refusal(() => apply(street, [{ ...LIVE, live: 'yes' }]))).toContain('"live"')
    const both = applyOps(bakery, [{ op: 'insertDiagram', from: 'town', shape: 'cellar' }], { originals: { itself: 'bakery', read: new Map([['town', { doc: street }]]), there: [] } }).doc
    expect(refusal(() => apply(street, [LIVE], both))).toContain('bakery holds a copy of this diagram, so each would grow at every change of the other.')
  })

  it('the outline and the list of changes say it of the drawing', () => {
    expect(describeDocument(town)).toContain('a copy of bakery (set to follow it)\n')
    const off = apply(town, [{ op: 'updateFromOriginal', live: false }]).doc
    expect(describeDocument(off)).toContain('a copy of bakery\n')
    expect(describeChanges(town, off)).toEqual(['in sub-diagram g1 "Our bakery": no longer set to follow its original'])
    expect(describeChanges(off, town)).toEqual(['in sub-diagram g1 "Our bakery": set to follow its original'])
  })

  it('the check says of a copy that waits that it comes by itself, and of one that nobody asked for that it does not', () => {
    const [waits] = checked(town, grown).findings.filter(({ kind }) => kind === 'copy-behind')
    expect(waits.message).toBe('The copy of "Our bakery" (bakery) inside "Bread" (bread) follows it, and is behind: the original has changed. It comes by itself once the original has stood still for a few seconds and a server runs. { "op": "updateFromOriginal", "diagram": "g1" } brings it now.')
    expect(checked(town, bakery).notes ?? []).toEqual([])
    expect(checked(town, bakery, []).notes).toEqual([{ kind: 'copy-not-following', diagram: 'g1', shapes: ['bread'], message: 'The copy inside "Bread" (bread) is set to follow "bakery", and nobody asked for that in this workspace, so it does not. { "op": "updateFromOriginal", "diagram": "g1", "live": true } asks for it, and puts what "bakery" holds into this drawing: ask the person first.' }])
  })

  it('the check notes a shape that was added here and there under one id', () => {
    const changed = apply(town, [shape('shelf', 'My shelf', { diagram: 'g1' })]).doc
    const { findings, notes } = checked(changed, grown)
    expect(findings.filter(({ kind }) => kind === 'copy-behind')).toEqual([])
    expect(notes?.map(({ message }) => message)).toEqual(['The copy inside "Bread" (bread) follows "bakery" and has not all of it: something was added here and there under one id. updateFromOriginal names it.'])
  })
})

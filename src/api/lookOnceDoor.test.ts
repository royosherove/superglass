import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, ScenarioStep } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'

/*
 * A look for one step through `setScenario`: "forThisStep": true beside a name, a state or a colour is taken in
 * "steps", in "addStep" and in "setStep" and laid last in its look; false and null are taken as left out; every
 * other value is refused. A print shop of three shapes with a story of two steps.
 */

const NAME = 'A print run'
const FED = { hop: 'Paper -> Press', say: 'A sheet is fed.' }
const CUT = { hop: 'Press -> Cutter', say: 'The sheet is cut.' }
const JAMMED = { node: 'press', label: 'Press: jammed', forThisStep: true }

const printShop = (): ArchDocument =>
  structuredClone(
    applyOps(createDocument('Print shop'), [
      { op: 'addShape', label: 'Paper', id: 'paper' },
      { op: 'addShape', label: 'Press', id: 'press' },
      { op: 'addShape', label: 'Cutter', id: 'cutter' },
      { op: 'connect', from: 'paper', to: 'press', id: 'feed' },
      { op: 'connect', from: 'press', to: 'cutter', id: 'trim' },
      { op: 'setScenario', scenario: NAME, steps: [FED, CUT] },
    ]).doc,
  )

const steps = (doc: ArchDocument): ScenarioStep[] => doc.factory?.scenarios.find((scenario) => scenario.name === NAME)?.steps ?? []
const said = (doc: ArchDocument, fields: Record<string, unknown>): { doc: ArchDocument; say: string } => {
  const applied = applyOps(doc, [{ op: 'setScenario', scenario: NAME, ...fields }])
  return { doc: applied.doc, say: applied.results[0].say ?? '' }
}
const refusal = (doc: ArchDocument, fields: Record<string, unknown>): string => {
  try {
    applyOps(doc, [{ op: 'setScenario', scenario: NAME, ...fields }])
  } catch (error) {
    return (error as Error).message
  }
  return 'NOT REFUSED'
}
/** The three doors that take the looks of a step, each with these looks on a step, and the place of the field in a refusal. */
const DOORS: [door: string, fields: (looks: unknown[]) => Record<string, unknown>, at: (doc: ArchDocument) => ScenarioStep | undefined, field: string][] = [
  ['steps', (looks) => ({ steps: [FED, { ...CUT, looks }] }), (doc) => steps(doc)[1], 'steps[1].looks[0]'],
  ['addStep', (looks) => ({ addStep: { ...CUT, say: 'A second sheet is cut.', looks } }), (doc) => steps(doc)[2], 'addStep.looks[0]'],
  ['setStep', (looks) => ({ setStep: { step: 'st2', looks } }), (doc) => steps(doc)[1], 'setStep.looks[0]'],
]

describe('a look for one step through setScenario', () => {
  it('names its two steps st1 and st2', () => {
    expect(steps(printShop()).map((step) => step.id)).toEqual(['st1', 'st2'])
  })

  it.each(DOORS)('%s takes the word beside a name, a state or a colour and lays it last in its look, as a file keeps it', (_, fields, at) => {
    const looks = [
      { forThisStep: true, node: 'Press', label: 'Press: jammed' },
      { node: 'cutter', forThisStep: true, style: { fill: '#2f8f83' }, state: 'slow' },
      { node: 'paper', label: 'Paper: low' },
    ]
    const { doc } = said(printShop(), fields(looks))
    expect(at(doc)?.looks).toEqual([JAMMED, { node: 'cutter', state: 'slow', style: { fill: '#2f8f83' }, forThisStep: true }, { node: 'paper', label: 'Paper: low' }])
    expect((at(doc)?.looks ?? []).map((look) => Object.keys(look).at(-1))).toEqual(['forThisStep', 'forThisStep', 'label'])
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(steps(read.doc)).toEqual(steps(doc))
  })

  it.each(DOORS)('%s takes false and null as left out: the look holds no key of the word', (_, fields, at) => {
    for (const value of [false, null]) {
      const { doc } = said(printShop(), fields([{ node: 'press', label: 'Press: jammed', forThisStep: value }]))
      expect(at(doc)?.looks).toEqual([{ node: 'press', label: 'Press: jammed' }])
      expect(Object.keys(at(doc)?.looks?.[0] ?? {})).toEqual(['node', 'label'])
    }
    // Beside asDrawn too: a flag that says no is not there.
    expect(at(said(printShop(), fields([{ node: 'press', asDrawn: true, forThisStep: false }])).doc)?.looks).toEqual([{ node: 'press', asDrawn: true }])
  })

  it.each(DOORS)('%s refuses every other value in a sentence that names the field by its place and never the value whole', (_, fields, _at, field) => {
    const shown: [unknown, string][] = [[0, '0'], [1, '1'], ['yes', '"yes"'], ['true', '"true"'], [[true], 'a list'], [{ is: true }, 'an object']]
    for (const [value, as] of shown) expect(refusal(printShop(), fields([{ node: 'press', label: 'Press: jammed', forThisStep: value }]))).toContain(`"${field}.forThisStep" must be true or false, not ${as}.`)
    const long = refusal(printShop(), fields([{ node: 'press', label: 'Press: jammed', forThisStep: 'q'.repeat(100_000) }]))
    expect(long).toContain(`"${field}.forThisStep" must be true or false, not "qqq`)
    expect(long.length).toBeLessThan(600)
  })

  it.each(DOORS)('%s refuses the word beside asDrawn, and a look that says the word and nothing else', (_, fields, _at, field) => {
    expect(refusal(printShop(), fields([{ node: 'press', asDrawn: true, forThisStep: true }]))).toContain(`"${field}" says "asDrawn" and "forThisStep": "asDrawn": true stands alone. Leave "forThisStep" out.`)
    expect(refusal(printShop(), fields([{ node: 'press', forThisStep: true }]))).toContain(`"${field}" says nothing: give a name ("label")`)
  })

  it('names the word last among the fields of a look where it refuses a field that is not known', () => {
    expect(refusal(printShop(), { setStep: { step: 'st2', looks: [{ node: 'press', label: 'Press: jammed', untilNoon: true }] } })).toContain('unknown field "setStep.looks[0].untilNoon". Fields here: "node", "diagram", "label", "state", "style", "asDrawn", "forThisStep".')
  })

  it('setStep given looks whole does not count a look that changes by the word alone as gone, either way', () => {
    const stays = said(printShop(), { setStep: { step: 'st2', looks: [{ node: 'press', label: 'Press: jammed' }] } }).doc
    const once = said(stays, { setStep: { step: 'st2', looks: [JAMMED] } })
    expect(once.say).not.toContain('went')
    expect(steps(once.doc)[1].looks).toEqual([JAMMED])
    const back = said(once.doc, { setStep: { step: 'st2', looks: [{ node: 'press', label: 'Press: jammed' }] } })
    expect(back.say).not.toContain('went')
    expect(steps(back.doc)[1].looks).toEqual([{ node: 'press', label: 'Press: jammed' }])
    expect(said(once.doc, { setStep: { step: 'st2', looks: [JAMMED] } }).say).not.toContain('went')
  })

  it('refuses nothing that it took before: a batch whose looks say no word lays what it laid', () => {
    const looks = [{ node: 'press', label: 'Press: warm', state: 'warm', style: { fill: '#2f8f83' } }, { node: 'cutter', asDrawn: true }]
    expect(steps(said(printShop(), { setStep: { step: 'st1', looks } }).doc)[0].looks).toEqual(looks)
  })
})

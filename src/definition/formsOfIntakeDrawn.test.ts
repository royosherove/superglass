import { beforeAll, describe, expect, it } from 'vitest'
import { openedAs, savedAs } from '../import/definition/testing/openedAndSaved'
import { conceptById, SHIPPED_PACKS } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { isOfShape, loadMap } from './map'
import type { DefinitionMap } from './map'

/** The forms of intake that have a shape of their own in the pack "Abstract bindings", by their id in the map. */
const FORMS = ['intake-product-owner', 'intake-test-finding', 'intake-review-comment', 'intake-issue-tracker', 'intake-production-signal', 'intake-customer-voice', 'intake-schedule', 'intake-dependency-feed', 'intake-agent-handoff', 'intake-direct-request', 'intake-outside-change']
const BREAK = String.fromCharCode(10)
/** A made-up factory whose Intake station takes work in by each of those forms once. */
const KITE_WORKS = [
  'definition: 1',
  'factory: kite-works',
  'name: "Kite works"',
  'map: bindings-2026-12',
  'revision: 1',
  'line:',
  '  - station: intake',
  '    is: station-intake',
  `    forms: { ${FORMS.map((form) => `${form}: {}`).join(', ')} }`,
  '  - { station: build, is: station-build }',
  '',
].join(BREAK)

let map: DefinitionMap
beforeAll(async () => {
  map = await loadMap()
})

const drawn = (text: string) => openedAs(text, map)
const written = (doc: ArchDocument): string => savedAs(doc, map)

describe('the shapes that the map of a definition names', () => {
  it('are shape files of the pack, and each entry bears the name and the label of its shape', () => {
    const files = new Set(SHIPPED_PACKS.find((pack) => pack.id === 'abstract')?.shapes.map((shape) => shape.id))
    const named = Object.entries(map.is).flatMap(([is, entry]) => (entry.shape === undefined ? [] : [{ is, shape: entry.shape, name: entry.name, label: entry.label }]))
    expect(named.filter((entry) => !files.has(entry.shape)).map((entry) => entry.is)).toEqual([])
    expect(named.map((entry) => `${entry.name} | ${entry.label}`)).toEqual(named.map((entry) => `${conceptById(entry.shape)?.name} | ${conceptById(entry.shape)?.label}`))
  })

  it('stand for the form of intake that names them, each for one', () => {
    expect(FORMS.map((form) => isOfShape(map, `abstract-${form}`))).toEqual(FORMS)
  })
})

describe('a definition file that names forms of intake with a shape of their own', () => {
  it('is drawn with those shapes, none of them a plain Slot, each saying which form it is', () => {
    const { made } = drawn(KITE_WORKS)
    const forms = made.operations.flatMap((each) => (each.op === 'addShape' && each.id.startsWith('line.intake.') ? [each] : []))
    expect(forms.map((each) => each.concept)).toEqual(FORMS.map((form) => `abstract-${form}`))
    expect(forms.map((each) => each.factory?.facts?.is)).toEqual(FORMS)
    expect(made).toMatchObject({ slots: 2, forms: FORMS.length, checks: 0, leftOut: [] })
  })

  it('is written again as the same file to the byte, with the same counts of slots and of forms', () => {
    const first = drawn(KITE_WORKS)
    const text = written(first.doc)
    const second = drawn(text)
    expect(written(second.doc)).toBe(text)
    expect({ slots: second.made.slots, forms: second.made.forms }).toEqual({ slots: first.made.slots, forms: first.made.forms })
  })
})

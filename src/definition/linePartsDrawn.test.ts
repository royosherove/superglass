import { beforeAll, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { openedAs, savedAs } from '../import/definition/testing/openedAndSaved'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument } from '../model/validate'
import type { Drawn } from './definitionDrawn'
import { isOfShape, loadMap } from './map'
import type { DefinitionMap } from './map'
import { FACT } from './words'

/** The forms of release and the further parts of the line that have a shape of their own in the pack "Abstract bindings", by their id in the map. */
const RELEASES = ['release-service-rollout', 'release-schema-change', 'release-client-build', 'release-package-publish', 'release-docs-publish', 'release-infrastructure-apply']
const LINE_PARTS = ['line-admission', 'line-hydration', 'line-reply-in-place', 'line-change-evidence', 'line-mid-run-stop', 'line-standards-checkpoint', 'line-risk-router']
/** The two forms of intake that came with them. */
const INTAKES = ['intake-direct-request', 'intake-outside-change']
/** The forms of verify and of learn, and what else of the map has a shape of its own: a part of the platform and a store. */
const CHECKS = ['verify-build-and-unit', 'verify-acceptance-scenarios', 'verify-preview-run', 'verify-standards-review', 'verify-security-scan', 'verify-eval-suite', 'verify-compatibility', 'verify-load-check']
const LESSONS = ['learn-release-watch', 'learn-incident-review', 'learn-eval-harvest', 'learn-memory-write', 'learn-outcome-signal', 'learn-lane-scorecard']
const BESIDE_THE_LINE = ['platform-policy-governance', 'durable-store']
const PLAIN_SLOT = 'abstract-slot'
const shapeOf = (is: string): string => `abstract-${is}`
const BREAK = String.fromCharCode(10)
/** A made-up factory whose line holds each further part once and whose Release station sends work out by each form once. */
const LAMP_WORKS = [
  'definition: 1',
  'factory: lamp-works',
  'name: "Lamp works"',
  'map: bindings-2026-12',
  'revision: 1',
  'line:',
  '  - { station: intake, is: station-intake }',
  ...LINE_PARTS.map((part, at) => `  - { station: stop-${at + 1}, is: ${part} }`),
  '  - station: release',
  '    is: station-release',
  `    forms: { ${RELEASES.map((form) => `${form}: {}`).join(', ')} }`,
  '',
].join(BREAK)

/** A made-up factory whose Verify and Learn stations each have every form once, with that part of the platform and a store. */
const BELL_WORKS = [
  'definition: 1',
  'factory: bell-works',
  'name: "Bell works"',
  'map: bindings-2026-12',
  'revision: 1',
  'line:',
  '  - station: verify',
  '    is: station-verify',
  `    forms: { ${CHECKS.map((form) => `${form}: {}`).join(', ')} }`,
  '  - station: learn',
  '    is: station-learn',
  `    forms: { ${LESSONS.map((form) => `${form}: {}`).join(', ')} }`,
  'platform:',
  '  rules: { is: platform-policy-governance }',
  'product:',
  '  castings: { is: durable-store }',
  '',
].join(BREAK)

let map: DefinitionMap
beforeAll(async () => {
  map = await loadMap()
})

const blank = (): ArchDocument => createDocument('Untitled diagram')
const drawn = (text: string) => openedAs(text, map)
const written = (doc: ArchDocument): string => savedAs(doc, map)
/** The shapes that a definition file is drawn with, the card left out. */
const shapesOf = (made: Drawn) => made.operations.flatMap((each) => (each.op === 'addShape' && each.concept !== 'abstract-definition' ? [each] : []))

/** A drawing of one station and beside it `concept`, which says that it is `is`: a form is joined into its station. */
function besideStation(is: string, concept: string): ArchDocument {
  const station = map.is[is].of ?? 'station-release'
  const form = map.is[is].of !== undefined
  const operations = [
    { op: 'addShape', id: 'card', concept: 'abstract-definition', label: 'Lamp works', position: { x: 0, z: -300 } },
    { op: 'addShape', id: 'station', concept: shapeOf(station), label: 'Dock', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'beside', concept, label: 'Brass lantern', position: { x: 300, z: 0 }, factory: { facts: { [FACT.is]: is } } },
    ...(form ? [{ op: 'connect', from: 'beside', to: 'station' }] : []),
  ]
  return applyOps(blank(), operations).doc
}

describe('a definition file that names the forms of release and the further parts of the line', () => {
  it('is drawn with a shape of its own for each of them and with no plain Slot', () => {
    const { made } = drawn(LAMP_WORKS)
    const concepts = shapesOf(made).map((each) => each.concept)
    expect(concepts).toEqual(['station-intake', ...LINE_PARTS, 'station-release', ...RELEASES].map(shapeOf))
    expect(concepts).not.toContain(PLAIN_SLOT)
    expect(made).toMatchObject({ slots: LINE_PARTS.length + 2, forms: RELEASES.length, checks: 0, leftOut: [] })
  })

  it('is written again as the same file to the byte, with the same counts of slots and of forms', () => {
    const first = drawn(LAMP_WORKS)
    const text = written(first.doc)
    const second = drawn(text)
    expect(written(second.doc)).toBe(text)
    expect([...RELEASES, ...LINE_PARTS].filter((is) => !text.includes(is))).toEqual([])
    expect({ slots: second.made.slots, forms: second.made.forms }).toEqual({ slots: first.made.slots, forms: first.made.forms })
  })
})

describe('a definition file that names the forms of verify and of learn, a part of the platform and a store', () => {
  it('is drawn with a shape of its own for each of them, under the label of that shape, and with no plain Slot', () => {
    const { made } = drawn(BELL_WORKS)
    const shapes = shapesOf(made)
    expect(shapes.map((each) => each.concept).sort()).toEqual(['station-verify', 'station-learn', ...CHECKS, ...LESSONS, ...BESIDE_THE_LINE].map(shapeOf).sort())
    const forms = shapes.filter((each) => [...CHECKS, ...LESSONS].map(shapeOf).includes(each.concept))
    expect(forms.map((each) => each.label)).toEqual([...CHECKS, ...LESSONS].map((is) => map.is[is].label))
    expect(made).toMatchObject({ forms: CHECKS.length + LESSONS.length, checks: 0, leftOut: [] })
  })

  it('is written again as the same file to the byte', () => {
    const text = written(drawn(BELL_WORKS).doc)
    expect(written(drawn(text).doc)).toBe(text)
    expect([...CHECKS, ...LESSONS, ...BESIDE_THE_LINE].filter((is) => !text.includes(is))).toEqual([])
  })
})

describe.each([...INTAKES, ...RELEASES, ...LINE_PARTS, ...CHECKS, ...LESSONS, ...BESIDE_THE_LINE])('a plain Slot that says it is %s', (is) => {
  it('is written as the shape that stands for it is written under the same label', () => {
    expect(isOfShape(map, shapeOf(is))).toBe(is)
    const slot = written(besideStation(is, PLAIN_SLOT))
    expect(slot).toBe(written(besideStation(is, shapeOf(is))))
    expect(slot).toContain(is)
  })

  it('stays that Slot, with what it says, when its drawing is saved and opened', () => {
    const opened = parseDocument(JSON.parse(JSON.stringify(besideStation(is, PLAIN_SLOT)))).doc
    expect(opened.nodes.beside).toMatchObject({ concept: PLAIN_SLOT, label: 'Brass lantern', factory: { facts: { [FACT.is]: is } } })
  })
})

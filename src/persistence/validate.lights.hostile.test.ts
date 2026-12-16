import { describe, expect, it } from 'vitest'
import type { ArchDocument, ScenarioStep, StepLight } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { at, full, problems } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * Files that say hostile things where a step of a story names what takes part beside the work. Each is JSON
 * TEXT, so that a key such as `__proto__` really is in the file. Whatever a file says, the reader answers with a
 * sound drawing and changes nothing else. The drawing is the complete fixture: the diagram inside its first shape
 * has a shape "n_a" and a connector "e_ab".
 */

const text = JSON.stringify
const HEAD = 'Scenario "s_main", step "st_1"'
const SHAPE = { node: 'n_a', diagram: 'g_inside' }
const LINK = { edge: 'e_ab', diagram: 'g_inside' }
const PLACE = 'THE_LIGHTS_GO_HERE'
/** Marks that a text may hide, each written by its number: a terminal's escape and markup. */
const ESCAPE = `${String.fromCodePoint(0x1b)}[31mred`
const MARKUP = `${String.fromCodePoint(0x3c)}img src=x onerror=alert(1)${String.fromCodePoint(0x3e)}`

const stepOf = (input: unknown): Raw => at(input, 'factory', 'scenarios', 0, 'steps', 0)

/** The text of the fixture's file with this text under `lights` of its one step. */
const BASE = ((): string => {
  const input = full()
  stepOf(input).lights = PLACE
  return text(input)
})()
const file = (lights: string): string => {
  expect(BASE.split(text(PLACE))).toHaveLength(2)
  return BASE.replace(text(PLACE), lights)
}
/** What is read where the step says no lights. */
const SOUND = ((): ArchDocument => {
  const input = full()
  delete stepOf(input).lights
  return parseDocument(text(input)).doc
})()

/** Reads the file: a sound drawing that differs from the one without lights in the lights of the step alone, and that its own file gives back. */
function read(lights: string): { lights: StepLight[] | undefined; warnings: string[] } {
  const { doc, warnings } = parseDocument(file(lights))
  expect(problems(doc)).toEqual([])
  expect(warnings.length).toBeLessThanOrEqual(LIMITS.warnings)
  const again = parseDocument(serializeDocument(doc))
  expect(again.warnings).toEqual([])
  expect(again.doc).toEqual(doc)
  const kept = (stepOf(doc) as unknown as ScenarioStep).lights
  const without = structuredClone(doc)
  delete (stepOf(without) as unknown as ScenarioStep).lights
  expect(without).toEqual(SOUND)
  return { lights: kept, warnings }
}

describe('hostile lights of a story step', () => {
  it('"__proto__" and "constructor" as keys of an entry are keys that nobody knows, and name nothing', () => {
    const got = read(`[{"node":"n_a","diagram":"g_inside","__proto__":{"edge":"e_ab"},"constructor":{"node":"n_c"}},{"__proto__":{"node":"n_a"}}]`)
    expect(got.lights).toEqual([SHAPE])
    expect(Object.getPrototypeOf(got.lights?.[0])).toBe(Object.prototype)
    expect(Object.keys(got.lights?.[0] ?? {})).toEqual(['node', 'diagram'])
    expect(got.warnings).toEqual([
      'Ignored the unknown property "__proto__" on an entry of the lights of a step.',
      'Ignored the unknown property "constructor" on an entry of the lights of a step.',
      `${HEAD}: entry 2 of "lights" was removed: it named neither a shape ("node") nor a connector ("edge"), where an entry names one of the two.`,
    ])
    expect(({} as Raw).node).toBeUndefined()
  })

  it.each([
    ['"__proto__" as the id of a shape', '{"node":"__proto__"}'],
    ['"constructor" as the id of a shape inside', '{"node":"constructor","diagram":"g_inside"}'],
    ['"toString" as the id of a connector', '{"edge":"toString"}'],
    ['"__proto__" as the id of a connector inside', '{"edge":"__proto__","diagram":"g_inside"}'],
    ['"__proto__" as the id of its diagram', '{"edge":"e_ab","diagram":"__proto__"}'],
    ['a diagram that is not there', '{"node":"n_a","diagram":"g_gone"}'],
    ['a shape that is a list', '{"node":["n_a"]}'],
    ['a connector that is an object', '{"edge":{"edge":"e_ab"}}'],
  ])('an entry with %s points at nothing and goes, with why', (_, light) => {
    const got = read(`[${light}]`)
    expect(got.lights).toBeUndefined()
    expect(got.warnings).toHaveLength(1)
    expect(got.warnings[0]).toMatch(/^Scenario "s_main", step "st_1": entry 1 of "lights" was removed: .+\.$/)
  })

  it('says no value that an entry wrote but the id that points nowhere, cut and cleaned', () => {
    const long = 'x'.repeat(100_000)
    const got = read(text([{ node: `${ESCAPE}${long}` }, { edge: MARKUP, color: long }, { node: 'n_a', edge: long }, long]))
    expect(got.lights).toBeUndefined()
    for (const warning of got.warnings) {
      expect(warning.length).toBeLessThan(400)
      expect(warning).not.toContain(String.fromCodePoint(0x1b))
    }
    expect(got.warnings.slice(-2)).toEqual([
      `${HEAD}: entry 3 of "lights" was removed: it named a shape ("node") and a connector ("edge") at once, where an entry names one of the two.`,
      `${HEAD}: entry 4 of "lights" was removed: it was not written as an object.`,
    ])
  })

  it('ten thousand keys in one entry: the entry stands, and no more sentences than a reading says', () => {
    const keys = Array.from({ length: 10_000 }, (_, index) => `"k${index}":${index}`).join(',')
    const got = read(`[{"edge":"e_ab","diagram":"g_inside",${keys}}]`)
    expect(got.lights).toEqual([LINK])
    expect(got.warnings).toHaveLength(LIMITS.warnings)
  })

  it('a list that claims 100,000 entries is read to its bound and no further', () => {
    const got = read(`[${Array.from({ length: 100_000 }, () => '7').join(',')}]`)
    expect(got.lights).toBeUndefined()
    expect(got.warnings[0]).toBe(`${HEAD}: had 100,000 entries of "lights"; read the first 200.`)
    expect(got.warnings.filter((warning) => warning.includes('was not written as an object'))).toHaveLength(Math.min(200, LIMITS.warnings - 1))
  })

  it('the same entry 200 times is kept 200 times', () => {
    expect(read(text(Array.from({ length: 200 }, () => LINK))).lights).toHaveLength(200)
  })

  it('400 steps that each hold 200 broken entries: a sound drawing that keeps none, and no more sentences than a reading says', { timeout: 60_000 }, () => {
    const broken = [7, { node: 'n_gone' }, { edge: 'n_a', diagram: 'g_inside' }, { ...SHAPE, edge: 'e_ab' }, {}, { diagram: 'g_inside' }, { edge: [] }, { node: 'n_a', diagram: 'g_gone', badge: 1 }]
    const lights = Array.from({ length: 200 }, (_, index) => broken[index % broken.length])
    const input = full()
    at(input, 'factory', 'scenarios', 0).steps = Array.from({ length: 400 }, (_, index) => ({ id: `st_${index}`, say: 'Told.', hops: [], lights }))
    const { doc, warnings, repairs } = parseDocument(text(input))
    expect(problems(doc)).toEqual([])
    expect(warnings).toHaveLength(LIMITS.warnings)
    expect(repairs).toBeGreaterThan(LIMITS.warnings)
    expect(doc.factory?.scenarios[0].steps).toHaveLength(400)
    expect(doc.factory?.scenarios[0].steps.some((step) => step.lights !== undefined)).toBe(false)
  })
})

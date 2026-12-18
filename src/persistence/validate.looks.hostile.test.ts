import { describe, expect, it } from 'vitest'
import type { ArchDocument, ScenarioStep, StepLook } from '../model/types'
import { LIMITS, parseDocument, readState, serializeDocument } from '../model/validate'
import { at, full, problems } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * Files that say hostile things where a step of a story says how shapes look. Each is JSON TEXT, so that a key
 * such as `__proto__` really is in the file. Whatever a file says, the reader answers with a sound drawing,
 * writes no shape, says no value that an entry wrote, and changes nothing else. The drawing is the complete
 * fixture, whose one step shows the shape "n_a" of the diagram inside the first shape.
 */

const text = JSON.stringify
const HEAD = 'Scenario "s_main", step "st_1"'
const A = '"node":"n_a","diagram":"g_inside"'
const SHAPE = { node: 'n_a', diagram: 'g_inside' }
const PLACE = 'THE_LOOKS_GO_HERE'
/** Marks that a text may hide, each written by its number: a terminal's escape, a mark that turns the direction of a line, and markup. */
const ESCAPE = `${String.fromCodePoint(0x1b)}[31mred`
const TURNED = `${String.fromCodePoint(0x202e)}desolc :A`
const MARKUP = `${String.fromCodePoint(0x3c)}img src=x onerror=alert(1)${String.fromCodePoint(0x3e)}`

const stepOf = (input: unknown): Raw => at(input, 'factory', 'scenarios', 0, 'steps', 0)

/** The text of the fixture's file with this text under `looks` of its one step. */
const BASE = ((): string => {
  const input = full()
  stepOf(input).looks = PLACE
  return text(input)
})()
const file = (looks: string): string => {
  expect(BASE.split(text(PLACE))).toHaveLength(2)
  return BASE.replace(text(PLACE), looks)
}
/** What is read where the step says no looks. */
const SOUND = ((): ArchDocument => {
  const input = full()
  delete stepOf(input).looks
  return parseDocument(text(input)).doc
})()

/** Reads the file: a sound drawing that differs from the one without looks in the looks of the step alone, and that its own file gives back. */
function read(looks: string): { looks: StepLook[] | undefined; warnings: string[] } {
  const { doc, warnings } = parseDocument(file(looks))
  expect(problems(doc)).toEqual([])
  expect(warnings.length).toBeLessThanOrEqual(LIMITS.warnings)
  const again = parseDocument(serializeDocument(doc))
  expect(again.warnings).toEqual([])
  expect(again.doc).toEqual(doc)
  const kept = (stepOf(doc) as unknown as ScenarioStep).looks
  const without = structuredClone(doc)
  delete (stepOf(without) as unknown as ScenarioStep).looks
  expect(without).toEqual(SOUND)
  return { looks: kept, warnings }
}

/** True where a shape itself keeps this text as its name, as it is written and with nothing to say. */
function shapeTakes(name: string): boolean {
  const input = full()
  delete stepOf(input).looks
  at(input, 'nodes', 'n_a').label = name
  const { doc, warnings } = parseDocument(text(input))
  return warnings.length === 0 && doc.nodes.n_a.label === name
}

describe('hostile looks of a story step', () => {
  it('a name of 10,000 characters stands and one of 10,001 falls, said by the number of its look', () => {
    const most = 'x'.repeat(LIMITS.label)
    expect(read(`[{${A},"label":${text(most)}}]`)).toEqual({ looks: [{ ...SHAPE, label: most }], warnings: [] })
    const got = read(`[{${A},"label":${text(`${most}x`)},"style":{"fill":"#112233"}}]`)
    expect(got.looks).toEqual([{ ...SHAPE, style: { fill: '#112233' } }])
    expect(got.warnings).toEqual([`${HEAD}: look 1 of "looks" had a name ("label") that was empty or was not a text of 10,000 characters at the most, free of control characters; removed the name.`])
  })

  it.each([
    ["a terminal's escape", ESCAPE],
    ['a mark that turns the direction of a line', TURNED],
    ['markup', MARKUP],
    ['a line break and a tab', 'A:\n\tclosed'],
    ['a zero character', `A${String.fromCodePoint(0)}closed`],
  ])('a name with %s stands only where a shape itself takes it as written, and no sentence says it', (_, name) => {
    const got = read(`[{${A},"label":${text(name)},"style":{"fill":"#112233"}}]`)
    expect(got.looks).toEqual([shapeTakes(name) ? { ...SHAPE, label: name, style: { fill: '#112233' } } : { ...SHAPE, style: { fill: '#112233' } }])
    expect(got.warnings).toHaveLength(shapeTakes(name) ? 0 : 1)
    const hides = (said: string): boolean => [...said].some((mark) => (mark.codePointAt(0) ?? 0) < 0x20 || mark.codePointAt(0) === 0x202e)
    for (const warning of got.warnings) expect(warning.includes(name) || hides(warning)).toBe(false)
  })

  it.each([
    ['a word', '"crimson"'],
    ['a text of 10,000 characters', text('f'.repeat(10_000))],
    ['a list', '["#112233"]'],
    ['a number', '1122867'],
    ['an object', '{"fill":"#112233"}'],
    ['a colour with markup after it', text(`#112233${MARKUP}`)],
    ['true', 'true'],
  ])('a fill that is %s falls, the name beside it stays, and no sentence says it', (_, fill) => {
    const got = read(`[{${A},"label":"A: closed","style":{"fill":${fill}}}]`)
    expect(got.looks).toEqual([{ ...SHAPE, label: 'A: closed' }])
    expect(got.warnings).toEqual([`${HEAD}: look 1 of "looks" had a fill colour that was not written like "style": { "fill": "#3d6dff" }; removed the colour.`])
  })

  it.each([
    ['a list', '["#112233"]'],
    ['a text', '"#112233"'],
    ['a number', '7'],
    ['null', 'null'],
  ])('a style that is %s holds no colour: it falls and the name stays', (_, style) => {
    const got = read(`[{${A},"label":"A: closed","style":${style}}]`)
    expect(got.looks).toEqual([{ ...SHAPE, label: 'A: closed' }])
    expect(got.warnings).toEqual([`${HEAD}: look 1 of "looks" had a fill colour that was not written like "style": { "fill": "#3d6dff" }; removed the colour.`])
  })

  it.each([
    ['a text', '"true"'],
    ['1', '1'],
    ['a list', '[true]'],
    ['an object', '{"asDrawn":true}'],
  ])('"asDrawn" as %s says nothing: the look that says no more goes', (_, drawn) => {
    expect(read(`[{${A},"asDrawn":${drawn}}]`)).toEqual({
      looks: undefined,
      warnings: [
        `${HEAD}: look 1 of "looks" wrote "asDrawn" as something other than true; ignored that.`,
        `${HEAD}: look 1 of "looks" was left saying nothing and was removed: a look says a name ("label"), a state ("state"), a fill colour ("style" with "fill") or several of them, or "asDrawn": true alone.`,
      ],
    })
  })

  const CLEANED = 'contained control characters, which were removed'
  it.each([
    ['a number', '7', '7', 'was 7, read as text'],
    ['null', 'null', undefined, 'was empty, not text; ignored'],
    ['a list', '["closed"]', undefined, 'was a list, not text; ignored'],
    ['an object', '{"state":"closed"}', undefined, 'was an object, not text; ignored'],
    ['an empty text', '""', undefined, 'was empty; ignored'],
    ['a mark of no width alone', '"\\u200b"', undefined, 'was empty; ignored'],
    ['a half of a pair of surrogates', '"clo\\ud83dsed"', 'closed', CLEANED],
    ['a text with a line break', '"in\\nreview"', 'in review', CLEANED],
    ['a text with a control character', '"clo\\u0007sed"', 'closed', CLEANED],
    ['a text with a space around it', '" closed"', 'closed', undefined],
    ['25 characters', `"${'s'.repeat(25)}"`, 's'.repeat(24), 'was too long, shortened to 24 characters'],
  ])('a state that is %s is kept as the state of a shape is, said by the number of its look and never by what the file wrote, and the name stays', (_, state, kept, said) => {
    const got = read(`[{${A},"label":"A: closed","state":${state}}]`)
    expect(readState(JSON.parse(state))).toBe(kept)
    expect(got.looks).toEqual([{ ...SHAPE, label: 'A: closed', ...(kept === undefined ? {} : { state: kept }) }])
    expect(got.warnings).toEqual(said === undefined ? [] : [`${HEAD}: look 1 of "looks": "state" ${said}.`])
  })

  it('"__proto__" as the key of a state gives the look no state, and a state of the prototype chain is no state', () => {
    const got = read(`[{${A},"label":"A: closed","__proto__":{"state":"closed"}},{${A},"state":"constructor"}]`)
    expect(got.looks).toEqual([{ ...SHAPE, label: 'A: closed' }, { ...SHAPE, state: 'constructor' }])
    expect(Object.keys(got.looks?.[0] ?? {})).toEqual(['node', 'diagram', 'label'])
    expect(got.warnings).toEqual(['Ignored the unknown property "__proto__" on a look of a step.'])
  })

  it('"__proto__" and "constructor" as keys of a look and of its style are keys that nobody knows, and give the look nothing', () => {
    const got = read(`[{${A},"label":"A: closed","__proto__":{"asDrawn":true},"constructor":{"label":"B"},"style":{"fill":"#112233","__proto__":{"fill":"#000000"},"constructor":1}},{${A},"__proto__":{"label":"A: closed"}}]`)
    expect(got.looks).toEqual([{ ...SHAPE, label: 'A: closed', style: { fill: '#112233' } }])
    expect(Object.getPrototypeOf(got.looks?.[0])).toBe(Object.prototype)
    expect(Object.keys(got.looks?.[0] ?? {})).toEqual(['node', 'diagram', 'label', 'style'])
    expect(got.warnings).toEqual([
      'Ignored the unknown property "__proto__" on a look of a step.',
      'Ignored the unknown property "constructor" on a look of a step.',
      'Ignored the unknown property "__proto__" on the style of a look of a step.',
      'Ignored the unknown property "constructor" on the style of a look of a step.',
      `${HEAD}: look 2 of "looks" was left saying nothing and was removed: a look says a name ("label"), a state ("state"), a fill colour ("style" with "fill") or several of them, or "asDrawn": true alone.`,
    ])
    expect(({} as Raw).label).toBeUndefined()
  })

  it.each([
    ['"__proto__" as the id of its shape', '{"node":"__proto__","label":"A: closed"}'],
    ['"constructor" as the id of its shape', '{"node":"constructor","diagram":"g_inside","label":"A: closed"}'],
    ['"__proto__" as the id of its diagram', '{"node":"n_a","diagram":"__proto__","label":"A: closed"}'],
    ['a shape of a diagram that is not there', '{"node":"n_a","diagram":"g_gone","label":"A: closed"}'],
    ['a shape that is a list', '{"node":["n_a"],"label":"A: closed"}'],
    ['a shape that is an object', '{"node":{"node":"n_a"},"label":"A: closed"}'],
  ])('a look with %s points at nothing and goes, with why', (_, look) => {
    const got = read(`[${look}]`)
    expect(got.looks).toBeUndefined()
    expect(got.warnings).toHaveLength(1)
    expect(got.warnings[0]).toMatch(/^Scenario "s_main", step "st_1": look 1 of "looks" was removed: .+\.$/)
    expect(got.warnings[0]).not.toContain('A: closed')
  })

  it('a look inside a look is a key that nobody knows', () => {
    expect(read(`[{${A},"label":"A: closed","looks":[{${A},"asDrawn":true}]}]`)).toEqual({ looks: [{ ...SHAPE, label: 'A: closed' }], warnings: ['Ignored the unknown property "looks" on a look of a step.'] })
  })

  it('ten thousand keys in one look: the look stands, and no more sentences than a reading says', () => {
    const keys = Array.from({ length: 10_000 }, (_, index) => `"k${index}":${index}`).join(',')
    const got = read(`[{${A},"label":"A: closed",${keys}}]`)
    expect(got.looks).toEqual([{ ...SHAPE, label: 'A: closed' }])
    expect(got.warnings).toHaveLength(LIMITS.warnings)
  })

  it('a list that claims 100,000 entries is read to its bound and no further', () => {
    const got = read(`[${Array.from({ length: 100_000 }, () => '7').join(',')}]`)
    expect(got).toEqual({ looks: undefined, warnings: [`${HEAD}: had 100,000 looks of shapes; read the first 200.`, `${HEAD}: 200 looks (1, 2, 3, 4, 5, 6 and 194 more) were not written as objects; removed them.`] })
  })

  it('400 steps that each hold 200 broken looks: a sound drawing that keeps none, and no more sentences than a reading says', { timeout: 60_000 }, () => {
    const broken = [7, { node: 'n_gone', label: 'A: closed' }, { ...SHAPE, label: 7 }, { ...SHAPE, asDrawn: true, label: 'A: closed' }, { ...SHAPE, style: [] }, { ...SHAPE, asDrawn: 1 }, { ...SHAPE }, { ...SHAPE, badge: 1 }]
    const looks = Array.from({ length: 200 }, (_, index) => broken[index % broken.length])
    const input = full()
    at(input, 'factory', 'scenarios', 0).steps = Array.from({ length: 400 }, (_, index) => ({ id: `st_${index}`, say: 'Told.', hops: [], looks }))
    const { doc, warnings, repairs } = parseDocument(text(input))
    expect(problems(doc)).toEqual([])
    expect(warnings).toHaveLength(LIMITS.warnings)
    expect(repairs).toBeGreaterThan(LIMITS.warnings)
    expect(doc.factory?.scenarios[0].steps).toHaveLength(400)
    expect(doc.factory?.scenarios[0].steps.some((step) => step.looks !== undefined)).toBe(false)
    for (const warning of warnings) expect(warning).not.toContain('A: closed')
  })
})

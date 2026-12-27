import { describe, expect, it } from 'vitest'
import type { ScenarioStep, StepLook } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, expectSound, full } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * A look of a story step that holds for its step alone (`forThisStep`), as a file holds it: true beside a name,
 * a state or a colour stands and is written last in its look; every other value, and the word beside
 * `asDrawn`, is left out and said, and the look stays as one that holds from its step on. The drawing is the
 * complete fixture, whose one step names the shape "n_a" of the diagram inside the first shape.
 */

const HEAD = 'Scenario "s_main", step "st_1"'
const PRESS = { node: 'n_a', diagram: 'g_inside' }
const TEAL = { fill: '#2f8f83' }
const NOT_TRUE = 'wrote "forThisStep" where it is not true beside a name, a state or a colour; ignored that.'

const stepOf = (input: unknown): Raw => at(input, 'factory', 'scenarios', 0, 'steps', 0)

function fileWith(looks: unknown): Raw {
  const input = full()
  stepOf(input).looks = looks
  return input
}

function read(looks: unknown): { looks: StepLook[] | undefined; warnings: string[]; repairs: number } {
  const { doc, warnings, repairs } = expectSound(fileWith(looks))
  return { looks: (stepOf(doc) as unknown as ScenarioStep).looks, warnings, repairs }
}

describe('a look for one step in a file', () => {
  it('is read as it is written, says nothing, and is written again to the same bytes with the word last', () => {
    const looks = [{ ...PRESS, label: 'Press: jammed', state: 'jammed', style: TEAL, forThisStep: true }, { ...PRESS, style: TEAL, forThisStep: true }, { node: 'n_a', label: 'Press: idle' }]
    expect(read(looks)).toEqual({ looks, warnings: [], repairs: 0 })
    const text = serializeDocument(parseDocument(fileWith(looks)).doc)
    expect(stepOf(JSON.parse(text)).looks).toEqual(looks)
    expect(serializeDocument(parseDocument(text).doc)).toBe(text)
    // Wherever the word stood in the look that a hand wrote, a file writes it last.
    const first = serializeDocument(parseDocument(fileWith([{ forThisStep: true, label: 'Press: jammed', ...PRESS }])).doc)
    expect(Object.keys(at(stepOf(JSON.parse(first)), 'looks', 0))).toEqual(['node', 'diagram', 'label', 'forThisStep'])
    // The fixture as it stands says the word on its third look alone, last in it.
    const { doc, warnings, repairs } = expectSound(full())
    expect({ warnings, repairs }).toEqual({ warnings: [], repairs: 0 })
    const whole = serializeDocument(doc)
    expect(serializeDocument(parseDocument(whole).doc)).toBe(whole)
    const written = stepOf(JSON.parse(whole)).looks as Raw[]
    expect(written.map(look => Object.keys(look).indexOf('forThisStep'))).toEqual([-1, -1, 4])
    expect(Object.keys(written[2])).toEqual(['node', 'diagram', 'label', 'state', 'forThisStep'])
  })

  it('a file whose looks say no word is read without a sentence and written to the same bytes, with no word in it', () => {
    const looks = (stepOf(full()).looks as Raw[]).filter(look => !('forThisStep' in look))
    expect(looks).toHaveLength(2)
    const { doc, warnings } = expectSound(fileWith(looks))
    expect(warnings).toEqual([])
    const text = serializeDocument(doc)
    expect(serializeDocument(parseDocument(text).doc)).toBe(text)
    expect(text).not.toContain('forThisStep')
  })

  it.each([
    ['false', false],
    ['null', null],
    ['0', 0],
    ['1', 1],
    ['a text of 100,000 letters', 'q'.repeat(100_000)],
    ['the text "true"', 'true'],
    ['a list', [true]],
    ['an object', { is: true }],
  ])('written as %s the word is left out and said once by the number of the look, and the look stays', (_, value) => {
    const kept = { ...PRESS, label: 'Press: jammed' }
    const { looks, warnings, repairs } = read([{ node: 'n_a', label: 'Press: idle' }, { ...kept, forThisStep: value }])
    expect(looks).toEqual([{ node: 'n_a', label: 'Press: idle' }, kept])
    expect(warnings).toEqual([`${HEAD}: look 2 of "looks" ${NOT_TRUE}`])
    expect(warnings[0]).not.toContain('qqq')
    expect(repairs).toBe(1)
  })

  it('beside asDrawn the word is left out and said, and the look stands as asDrawn alone', () => {
    for (const value of [true, false, 'yes']) {
      expect(read([{ ...PRESS, asDrawn: true, forThisStep: value }])).toEqual({ looks: [{ ...PRESS, asDrawn: true }], warnings: [`${HEAD}: look 1 of "looks" ${NOT_TRUE}`], repairs: 1 })
    }
  })

  it('says 200 looks of one step that all write the word as a text in one sentence with their count', () => {
    const written = Array.from({ length: 200 }, () => ({ ...PRESS, label: 'Press: jammed', forThisStep: 'yes' }))
    const { looks, warnings, repairs } = read(written)
    expect(looks).toEqual(written.map(({ forThisStep: _word, ...look }) => look))
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^Scenario "s_main", step "st_1": 200 looks \(1, 2, .+\) wrote "forThisStep" where it is not true beside a name, a state or a colour; ignored that\.$/)
    expect(repairs).toBe(1)
  })

  it('a look that says the word and nothing else says nothing and is removed, as a look without it', () => {
    const { looks, warnings } = read([{ ...PRESS, forThisStep: true }])
    expect(looks).toBeUndefined()
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('look 1 of "looks" was left saying nothing and was removed')
  })

  it('a key of a look that this build does not know is said once, the look stands without it, and a save writes the look without it', () => {
    const kept = { ...PRESS, label: 'Press: jammed' }
    const { doc, warnings, repairs } = expectSound(fileWith([{ ...kept, untilNoon: true }, { node: 'n_a', style: TEAL, untilNoon: true }]))
    expect((stepOf(doc) as unknown as ScenarioStep).looks).toEqual([kept, { node: 'n_a', style: TEAL }])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^Ignored the unknown property "untilNoon" on a look of a step/)
    expect(repairs).toBe(1)
    expect(serializeDocument(doc)).not.toContain('untilNoon')
  })
})

import { describe, expect, it } from 'vitest'
import type { ScenarioStep, StepLook } from '../model/types'
import { STATE_MAX_LENGTH } from '../model/shapeState'
import { DocumentError, FACTORY_LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { at, clone, expectSound, full } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * How shapes look from a step of a story on (`looks`), as a file holds it: what stands is kept and written as it
 * was read, what cannot stand is left out with a sentence for the step, and the file is never refused for it.
 * The drawing is the complete fixture: its one step shows the shape "n_a" of the diagram inside the first shape,
 * and the main diagram has a shape "n_a" too.
 */

const HEAD = 'Scenario "s_main", step "st_1"'
const SHAPE = { node: 'n_a', diagram: 'g_inside' }
const GREY = { fill: '#8a8f98' }
const SAYS = 'a look says a name ("label"), a state ("state"), a fill colour ("style" with "fill") or several of them, or "asDrawn": true alone'

const stepOf = (input: unknown): Raw => at(input, 'factory', 'scenarios', 0, 'steps', 0)

/** The fixture with this under `looks` of its one step. */
function fileWith(looks: unknown): Raw {
  const input = full()
  stepOf(input).looks = looks
  return input
}

/** What is read of it, checked for soundness: the looks that the step keeps, and each sentence. */
function read(looks: unknown): { looks: StepLook[] | undefined; warnings: string[] } {
  const { doc, warnings } = expectSound(fileWith(looks))
  return { looks: (stepOf(doc) as unknown as ScenarioStep).looks, warnings }
}

describe('the looks of a story step in a file', () => {
  it('keeps looks that are true, says nothing and writes the same text again', () => {
    const looks = [{ ...SHAPE, label: 'A: closed' }, { ...SHAPE, style: GREY }, { node: 'n_a', label: 'A: closed', style: GREY }, { ...SHAPE, asDrawn: true }]
    expect(read(looks)).toEqual({ looks, warnings: [] })
    const text = serializeDocument(parseDocument(fileWith(looks)).doc)
    expect(stepOf(JSON.parse(text)).looks).toEqual(looks)
    expect(serializeDocument(parseDocument(text).doc)).toBe(text)
  })

  it('ignores looks that are no list and says so; null is not there and nothing is said', () => {
    for (const written of [{}, 'n_a', 7, true]) expect(read(written)).toEqual({ looks: undefined, warnings: [`${HEAD}: "looks" was not written as a list; ignored it.`] })
    expect(read(null)).toEqual({ looks: undefined, warnings: [] })
  })

  it('reads the first 200 looks of a step and no more, and says so', () => {
    const most = Array.from({ length: FACTORY_LIMITS.looks }, () => ({ ...SHAPE, label: 'A: closed' }))
    expect(read(most)).toEqual({ looks: most, warnings: [] })
    // The one past the bound is no look: nothing is said of it, since it is not read.
    expect(read([...most, 7])).toEqual({ looks: most, warnings: [`${HEAD}: had 201 looks of shapes; read the first 200.`] })
  })

  it('leaves out a look that is no object: one by its number, several by their count', () => {
    const kept = { ...SHAPE, label: 'A: closed' }
    expect(read([7, kept])).toEqual({ looks: [kept], warnings: [`${HEAD}: look 1 of "looks" was not written as an object; removed it.`] })
    expect(read([7, 'n_a', null, [], kept])).toEqual({ looks: [kept], warnings: [`${HEAD}: 4 looks (1, 2, 3 and 4) were not written as objects; removed them.`] })
  })

  it('names several looks that fall alike by their numbers in their order, six at the most and then how many more', () => {
    const fallen = (...at: number[]): unknown[] => Array.from({ length: 9 }, (_, index) => (at.includes(index + 1) ? 7 : { ...SHAPE, label: 'A: closed' }))
    expect(read(fallen(2, 9)).warnings).toEqual([`${HEAD}: 2 looks (2 and 9) were not written as objects; removed them.`])
    expect(read(fallen(1, 2, 4, 5, 7, 8)).warnings).toEqual([`${HEAD}: 6 looks (1, 2, 4, 5, 7 and 8) were not written as objects; removed them.`])
    expect(read(fallen(1, 2, 3, 4, 5, 6, 9)).warnings).toEqual([`${HEAD}: 7 looks (1, 2, 3, 4, 5, 6 and 1 more) were not written as objects; removed them.`])
    expect(read(fallen(1, 2, 3, 4, 5, 6, 7, 8)).warnings).toEqual([`${HEAD}: 8 looks (1, 2, 3, 4, 5, 6 and 2 more) were not written as objects; removed them.`])
  })

  it('leaves out a look whose shape is not there, with why', () => {
    const kept = { ...SHAPE, label: 'A: closed' }
    expect(read([{ node: 'n_gone', label: 'Gone' }, { node: 'n_a', diagram: 'g_gone', label: 'Gone' }, { label: 'Gone' }, kept])).toEqual({
      looks: [kept],
      warnings: [
        `${HEAD}: look 1 of "looks" was removed: the shape "n_gone" does not exist.`,
        `${HEAD}: look 2 of "looks" was removed: the diagram "g_gone" does not exist.`,
        `${HEAD}: look 3 of "looks" was removed: it names no shape.`,
      ],
    })
  })

  it('takes only true as "asDrawn": any other value is ignored, and that is said', () => {
    expect(read([{ ...SHAPE, asDrawn: 'yes', label: 'A: closed' }, { ...SHAPE, asDrawn: 1, style: GREY }, { ...SHAPE, asDrawn: false, label: 'A: open' }])).toEqual({
      looks: [{ ...SHAPE, label: 'A: closed' }, { ...SHAPE, style: GREY }, { ...SHAPE, label: 'A: open' }],
      warnings: [`${HEAD}: 3 looks (1, 2 and 3) wrote "asDrawn" as something other than true; ignored that.`],
    })
    expect(read([{ ...SHAPE, asDrawn: null }])).toEqual({
      looks: undefined,
      warnings: [`${HEAD}: look 1 of "looks" wrote "asDrawn" as something other than true; ignored that.`, `${HEAD}: look 1 of "looks" was left saying nothing and was removed: ${SAYS}.`],
    })
  })

  it('leaves out whole a look that says "asDrawn" and a name, a state or a colour: none is guessed', () => {
    expect(read([{ ...SHAPE, asDrawn: true, label: 'A: closed' }, { ...SHAPE, asDrawn: true, style: GREY }, { ...SHAPE, asDrawn: true, state: 'closed' }, { ...SHAPE, asDrawn: true }])).toEqual({
      looks: [{ ...SHAPE, asDrawn: true }],
      warnings: [`${HEAD}: 3 looks (1, 2 and 3) said "asDrawn" and a name, a state or a colour beside it, where "asDrawn" stands alone; removed them.`],
    })
    expect(read([{ ...SHAPE, asDrawn: true, label: 7 }]).warnings).toEqual([`${HEAD}: look 1 of "looks" said "asDrawn" and a name, a state or a colour beside it, where "asDrawn" stands alone; removed it.`])
    expect(read([{ ...SHAPE, asDrawn: true, state: null }]).warnings).toEqual([`${HEAD}: look 1 of "looks" said "asDrawn" and a name, a state or a colour beside it, where "asDrawn" stands alone; removed it.`])
  })

  it('keeps a state of a look, alone or beside a name and a colour, says nothing and writes it between the name and the style', () => {
    const looks = [{ ...SHAPE, state: 'closed' }, { ...SHAPE, label: 'A: late', state: 'in review', style: GREY }, { ...SHAPE, state: 'x'.repeat(STATE_MAX_LENGTH) }]
    expect(read(looks)).toEqual({ looks, warnings: [] })
    const text = serializeDocument(parseDocument(fileWith(looks)).doc)
    expect(JSON.stringify(stepOf(JSON.parse(text)).looks)).toContain('{"node":"n_a","diagram":"g_inside","label":"A: late","state":"in review","style":{"fill":"#8a8f98"}}')
    expect(serializeDocument(parseDocument(text).doc)).toBe(text)
  })

  it('reads a state as the state of a shape is read, cleaned and cut, and says it in the words said of a shape, once for the looks that are said alike; what stands beside it stays', () => {
    const cut = 'y'.repeat(STATE_MAX_LENGTH)
    const got = read([{ ...SHAPE, label: 'A: closed', state: 7 }, { ...SHAPE, state: `${cut}y`, style: GREY }, { ...SHAPE, label: 'A: open', state: ' wrapped ' }, { ...SHAPE, label: 'A: late', state: null }, { ...SHAPE, state: `${cut}yy` }])
    expect(got).toEqual({
      looks: [{ ...SHAPE, label: 'A: closed', state: '7' }, { ...SHAPE, state: cut, style: GREY }, { ...SHAPE, label: 'A: open', state: 'wrapped' }, { ...SHAPE, label: 'A: late' }, { ...SHAPE, state: cut }],
      warnings: [
        `${HEAD}: look 1 of "looks": "state" was 7, read as text.`,
        `${HEAD}: 2 looks (2 and 5): "state" was too long, shortened to 24 characters.`,
        `${HEAD}: look 4 of "looks": "state" was empty, not text; ignored.`,
      ],
    })
    expect(got.warnings.join(' ')).not.toMatch(/wrapped|yyy/)
    const alone = read([{ ...SHAPE, state: '' }])
    expect(alone.looks).toBeUndefined()
    expect(alone.warnings).toEqual([`${HEAD}: look 1 of "looks": "state" was empty; ignored.`, `${HEAD}: look 1 of "looks" was left saying nothing and was removed: ${SAYS}.`])
  })

  it('drops a name or a colour that is no such value and says so by a count, never by what the file wrote; what stands beside it stays', () => {
    const got = read([{ ...SHAPE, label: 7, style: GREY }, { ...SHAPE, label: 'A: closed', style: { fill: 'crimson' } }, { ...SHAPE, label: 'A: open', style: [] }, { ...SHAPE, label: 'A: late', style: { fill: null } }])
    expect(got).toEqual({
      looks: [{ ...SHAPE, style: GREY }, { ...SHAPE, label: 'A: closed' }, { ...SHAPE, label: 'A: open' }, { ...SHAPE, label: 'A: late' }],
      warnings: [
        `${HEAD}: look 1 of "looks" had a name ("label") that was empty or was not a text of 10,000 characters at the most, free of control characters; removed the name.`,
        `${HEAD}: 3 looks (2, 3 and 4) had a fill colour that was not written like "style": { "fill": "#3d6dff" }; removed the colours.`,
      ],
    })
    expect(got.warnings.join(' ')).not.toMatch(/crimson|A: /)
    expect(read([{ ...SHAPE, label: 'A: closed', style: { fill: ' #8a8f98 ' } }]).warnings).toEqual([`${HEAD}: look 1 of "looks" had a fill colour that was not written like "style": { "fill": "#3d6dff" }; removed the colour.`])
  })

  it('opens a look that says an empty name without that name and says so: the colour beside it stays, and a look left saying nothing goes', () => {
    const EMPTY = 'had a name ("label") that was empty or was not a text of 10,000 characters at the most, free of control characters'
    expect(read([{ ...SHAPE, label: '', style: GREY }])).toEqual({ looks: [{ ...SHAPE, style: GREY }], warnings: [`${HEAD}: look 1 of "looks" ${EMPTY}; removed the name.`] })
    expect(read([{ ...SHAPE, label: 'A' }, { ...SHAPE, label: ' ', style: GREY }, { ...SHAPE, label: '\n', style: GREY }])).toEqual({
      looks: [{ ...SHAPE, label: 'A' }, { ...SHAPE, style: GREY }, { ...SHAPE, style: GREY }],
      warnings: [`${HEAD}: 2 looks (2 and 3) ${EMPTY}; removed the names.`],
    })
    const alone = read([{ ...SHAPE, label: '' }])
    expect(alone.looks).toBeUndefined()
    expect(alone.warnings).toEqual([`${HEAD}: look 1 of "looks" ${EMPTY}; removed the name.`, `${HEAD}: look 1 of "looks" was left saying nothing and was removed: ${SAYS}.`])
  })

  it('leaves out a look that then says nothing, and says what a look must hold', () => {
    expect(read([{ ...SHAPE }, { ...SHAPE, style: {} }, { ...SHAPE, label: 7 }, { ...SHAPE, asDrawn: true }])).toEqual({
      looks: [{ ...SHAPE, asDrawn: true }],
      warnings: [
        `${HEAD}: look 3 of "looks" had a name ("label") that was empty or was not a text of 10,000 characters at the most, free of control characters; removed the name.`,
        `${HEAD}: 3 looks (1, 2 and 3) were left saying nothing and were removed: ${SAYS}.`,
      ],
    })
  })

  it('says a key of a look that nobody knows, and one inside its style, once for each, and keeps neither', () => {
    expect(read([{ ...SHAPE, label: 'A: closed', badge: 'closed', style: { fill: '#8a8f98', stroke: '#000000' } }, { ...SHAPE, label: 'A: open', badge: 'open' }])).toEqual({
      looks: [{ ...SHAPE, label: 'A: closed', style: GREY }, { ...SHAPE, label: 'A: open' }],
      warnings: ['Ignored the unknown property "badge" on a look of a step.', 'Ignored the unknown property "stroke" on the style of a look of a step.'],
    })
  })

  it('keeps no list that keeps no look: a document holds no empty looks', () => {
    expect(read([])).toEqual({ looks: undefined, warnings: [] })
    const { doc } = expectSound(fileWith([7]))
    expect(Object.hasOwn(stepOf(doc), 'looks')).toBe(false)
  })

  it('keeps two looks of one step that name one shape, in their order', () => {
    const looks = [{ ...SHAPE, label: 'A: closing' }, { ...SHAPE, asDrawn: true }, { ...SHAPE, label: 'A: closed' }]
    expect(read(looks)).toEqual({ looks, warnings: [] })
  })

  it('keeps a look that says the name and the colour that its shape has, and writes no shape', () => {
    const shape = at(full(), 'diagrams', 'g_inside', 'nodes', 'n_a')
    const same = { ...SHAPE, label: shape.label, style: { fill: (shape.style as Raw).fill } }
    const { doc, warnings } = expectSound(fileWith([same]))
    expect(warnings).toEqual([])
    expect(stepOf(doc).looks).toEqual([same])
    expect({ ...doc, factory: undefined }).toEqual({ ...parseDocument(full()).doc, factory: undefined })
  })

  it('takes a look of every shape of the drawing, whatever its kind', () => {
    const [main, inside] = [at(full(), 'nodes'), at(full(), 'diagrams', 'g_inside', 'nodes')]
    const looks = [...Object.keys(main).map((node) => ({ node, label: 'Seen' })), ...Object.keys(inside).map((node) => ({ ...SHAPE, node, label: 'Seen' }))]
    expect(new Set([...Object.values(main), ...Object.values(inside)].map((shape) => (shape as Raw).kind)).size).toBeGreaterThan(1)
    expect(read(looks)).toEqual({ looks, warnings: [] })
  })
})

describe('the looks of all steps of a document', () => {
  /** The fixture with `steps` steps in each of ten scenarios, each step with these looks, and one scenario more of one step with `last`. */
  function loaded(steps: number, looks: unknown[], last: unknown[]): Raw {
    const input = full()
    const model = at(input, 'factory', 'scenarios', 0)
    const scenario = (id: string, count: number, held: unknown[]): Raw => ({
      ...clone(model),
      id,
      name: `Scenario ${id}`,
      whatIfs: undefined,
      steps: Array.from({ length: count }, (_, index) => ({ id: `st_${index}`, say: 'Told.', hops: [], looks: held })),
    })
    at(input, 'factory').scenarios = [...Array.from({ length: 10 }, (_, index) => scenario(`s_${index}`, steps, looks)), scenario('s_last', 1, last)]
    return input
  }
  const looksIn = (input: unknown): number => (at(input, 'factory').scenarios as Raw[]).reduce((sum, one) => sum + (one.steps as ScenarioStep[]).reduce((held, step) => held + (step.looks?.length ?? 0), 0), 0)

  it('opens with 200,000 looks, and is refused as too large one look past that, with the count, before any of it is read', { timeout: 60_000 }, () => {
    const one = { ...SHAPE, label: 'A: closed' }
    const full200 = Array.from({ length: FACTORY_LIMITS.looks }, () => one)
    expect(looksIn(parseDocument(loaded(100, full200, [])).doc)).toBe(FACTORY_LIMITS.looksInAll)
    // Counted is what would be read, whatever it is: these are no looks.
    let refused: unknown
    try {
      parseDocument(loaded(100, Array.from({ length: FACTORY_LIMITS.looks }, () => 7), [7]))
    } catch (error) {
      refused = error
    }
    expect(refused).toBeInstanceOf(DocumentError)
    expect((refused as DocumentError).kind).toBe('too-large')
    expect((refused as DocumentError).message).toBe('This diagram has 200,001 looks of shapes in the steps of its scenarios, more than the 200,000 Superglass can open.')
  })

  it('counts of a step no more looks than it reads', () => {
    const claims = loaded(100, Array.from({ length: FACTORY_LIMITS.looks + 5_000 }, () => 7), [])
    expect(() => parseDocument(claims)).not.toThrow()
  })
})

describe('the looks of a story step as they are written', () => {
  const written = (looks: unknown): Raw => {
    const { doc } = parseDocument(fileWith([{ ...SHAPE, label: 'A: closed' }]))
    Object.assign(stepOf(doc), { looks })
    return stepOf(JSON.parse(serializeDocument(doc)))
  }

  it('writes each look by its keys in one order, between what the step shows and its camera, and nothing else that memory holds', () => {
    const step = written([{ more: 1, style: { stroke: '#000000', fill: '#112233' }, label: 'A: closed', diagram: 'g_inside', node: 'n_a' }, { asDrawn: true, node: 'n_a' }, { node: 'n_a' }, 7])
    expect(JSON.stringify(step.looks)).toBe('[{"node":"n_a","diagram":"g_inside","label":"A: closed","style":{"fill":"#112233"}},{"node":"n_a","asDrawn":true}]')
    expect(Object.keys(step).slice(-4)).toEqual(['shows', 'looks', 'lights', 'shot'])
  })

  it('writes as many looks as a file keeps, and no list that would be empty or that is no list', () => {
    expect(written(Array.from({ length: FACTORY_LIMITS.looks + 1 }, () => ({ ...SHAPE, label: 'A: closed' }))).looks).toHaveLength(FACTORY_LIMITS.looks)
    for (const held of [[], [{ node: 'n_a' }], 'A: closed', 7, {}]) expect(Object.hasOwn(written(held), 'looks')).toBe(false)
  })
})

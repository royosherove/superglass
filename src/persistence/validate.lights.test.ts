import { describe, expect, it } from 'vitest'
import type { ScenarioStep, StepLight } from '../model/types'
import { DocumentError, FACTORY_LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { at, clone, expectSound, full } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * The shapes and connectors that take part in a step of a story beside the work (`lights`), as a file holds
 * them: what stands is kept and written as it was read, what cannot stand is left out with a sentence for the
 * step, and the file is never refused for it. The drawing is the complete fixture: the diagram inside its first
 * shape has a shape "n_a" and a connector "e_ab", and so has the main diagram.
 */

const HEAD = 'Scenario "s_main", step "st_1"'
const SHAPE = { node: 'n_a', diagram: 'g_inside' }
const LINK = { edge: 'e_ab', diagram: 'g_inside' }

const stepOf = (input: unknown): Raw => at(input, 'factory', 'scenarios', 0, 'steps', 0)

/** The fixture with this under `lights` of its one step. */
function fileWith(lights: unknown): Raw {
  const input = full()
  stepOf(input).lights = lights
  return input
}

/** What is read of it, checked for soundness: the lights that the step keeps, and each sentence. */
function read(lights: unknown): { lights: StepLight[] | undefined; warnings: string[] } {
  const { doc, warnings } = expectSound(fileWith(lights))
  return { lights: (stepOf(doc) as unknown as ScenarioStep).lights, warnings }
}

describe('the lights of a story step in a file', () => {
  it('keeps a shape and a connector, of the main diagram and of one inside, says nothing and writes the same text again', () => {
    const lights = [SHAPE, LINK, { node: 'n_a' }, { edge: 'e_ab' }]
    expect(read(lights)).toEqual({ lights, warnings: [] })
    const text = serializeDocument(parseDocument(fileWith(lights)).doc)
    expect(stepOf(JSON.parse(text)).lights).toEqual(lights)
    expect(serializeDocument(parseDocument(text).doc)).toBe(text)
  })

  it('keeps a connector that the same step travels, and the same entry as often as it is written', () => {
    expect((stepOf(full()).hops as Raw[])[0].edge).toBe(LINK.edge)
    expect(read([LINK, LINK])).toEqual({ lights: [LINK, LINK], warnings: [] })
  })

  it('ignores lights that are no list and says so; null is not there and nothing is said', () => {
    for (const written of [{}, 'n_a', 7, true]) expect(read(written)).toEqual({ lights: undefined, warnings: [`${HEAD}: "lights" was not written as a list; ignored it.`] })
    expect(read(null)).toEqual({ lights: undefined, warnings: [] })
  })

  it('reads the first 200 entries of a step and no more, and says so', () => {
    const most = Array.from({ length: FACTORY_LIMITS.lights }, (_, index) => (index % 2 === 0 ? SHAPE : LINK))
    expect(read(most)).toEqual({ lights: most, warnings: [] })
    // The one past the bound is no entry: nothing is said of it, since it is not read.
    expect(read([...most, 7])).toEqual({ lights: most, warnings: [`${HEAD}: had 201 entries of "lights"; read the first 200.`] })
  })

  it('leaves out an entry that is no object, by its number', () => {
    expect(read([7, SHAPE, 'n_a', null, []])).toEqual({
      lights: [SHAPE],
      warnings: [1, 3, 4, 5].map((number) => `${HEAD}: entry ${number} of "lights" was removed: it was not written as an object.`),
    })
  })

  it('leaves out an entry that names a shape and a connector at once, or neither: neither is guessed', () => {
    expect(read([{ ...SHAPE, edge: 'e_ab' }, LINK, { diagram: 'g_inside' }, {}])).toEqual({
      lights: [LINK],
      warnings: [
        `${HEAD}: entry 1 of "lights" was removed: it named a shape ("node") and a connector ("edge") at once, where an entry names one of the two.`,
        `${HEAD}: entry 3 of "lights" was removed: it named neither a shape ("node") nor a connector ("edge"), where an entry names one of the two.`,
        `${HEAD}: entry 4 of "lights" was removed: it named neither a shape ("node") nor a connector ("edge"), where an entry names one of the two.`,
      ],
    })
  })

  it('leaves out an entry that points at nothing that is there, with why: an id of the other kind points nowhere', () => {
    expect(read([{ node: 'e_ab', diagram: 'g_inside' }, { edge: 'n_a' }, { node: 'n_a', diagram: 'g_gone' }, { edge: 7 }, SHAPE])).toEqual({
      lights: [SHAPE],
      warnings: [
        `${HEAD}: entry 1 of "lights" was removed: the shape "e_ab" in diagram "g_inside" does not exist.`,
        `${HEAD}: entry 2 of "lights" was removed: the connector "n_a" does not exist.`,
        `${HEAD}: entry 3 of "lights" was removed: the diagram "g_gone" does not exist.`,
        `${HEAD}: entry 4 of "lights" was removed: the connector 7 does not exist.`,
      ],
    })
  })

  it('says any other key of an entry as a property that nobody knows, once, and drops it', () => {
    expect(read([{ ...SHAPE, color: '#ff0000' }, { ...LINK, back: true, color: 'red' }])).toEqual({
      lights: [SHAPE, LINK],
      warnings: ['Ignored the unknown property "color" on an entry of the lights of a step.', 'Ignored the unknown property "back" on an entry of the lights of a step.'],
    })
  })

  it('keeps no list that keeps no entry', () => {
    expect(read([]).lights).toBeUndefined()
    expect(Object.hasOwn(stepOf(parseDocument(fileWith([{ node: 'n_gone' }])).doc), 'lights')).toBe(false)
  })

  it('reads a drawing without lights to a step that has no such key', () => {
    const input = full()
    delete stepOf(input).lights
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([])
    expect(Object.hasOwn(stepOf(doc), 'lights')).toBe(false)
    expect(serializeDocument(doc)).not.toContain('"lights"')
  })
})

describe('the lights of all steps of a document', () => {
  /** The fixture with `steps` steps in each of ten scenarios, each step with these lights, and one scenario more of one step with `last`. */
  function loaded(steps: number, lights: unknown[], last: unknown[]): Raw {
    const input = full()
    const model = at(input, 'factory', 'scenarios', 0)
    const scenario = (id: string, count: number, held: unknown[]): Raw => ({
      ...clone(model),
      id,
      name: `Scenario ${id}`,
      whatIfs: undefined,
      steps: Array.from({ length: count }, (_, index) => ({ id: `st_${index}`, say: 'Told.', hops: [], lights: held })),
    })
    at(input, 'factory').scenarios = [...Array.from({ length: 10 }, (_, index) => scenario(`s_${index}`, steps, lights)), scenario('s_last', 1, last)]
    return input
  }
  const lightsIn = (input: unknown): number => (at(input, 'factory').scenarios as Raw[]).reduce((sum, one) => sum + (one.steps as ScenarioStep[]).reduce((held, step) => held + (step.lights?.length ?? 0), 0), 0)

  it('opens with 200,000 entries, and is refused as too large one past that, with the count, before any of it is read', { timeout: 60_000 }, () => {
    const full200 = Array.from({ length: FACTORY_LIMITS.lights }, () => LINK)
    expect(lightsIn(parseDocument(loaded(100, full200, [])).doc)).toBe(FACTORY_LIMITS.lightsInAll)
    // Counted is what would be read, whatever it is: these are no entries.
    let refused: unknown
    try {
      parseDocument(loaded(100, Array.from({ length: FACTORY_LIMITS.lights }, () => 7), [7]))
    } catch (error) {
      refused = error
    }
    expect(refused).toBeInstanceOf(DocumentError)
    expect((refused as DocumentError).kind).toBe('too-large')
    expect((refused as DocumentError).message).toBe('This diagram has 200,001 shapes and connectors named under "lights" in the steps of its scenarios, more than the 200,000 Superglass can open.')
  })

  it('counts of a step no more entries than it reads', () => {
    const claims = loaded(100, Array.from({ length: FACTORY_LIMITS.lights + 5_000 }, () => 7), [])
    expect(() => parseDocument(claims)).not.toThrow()
  })
})

describe('the lights of a story step as they are written', () => {
  const written = (lights: unknown): Raw => {
    const { doc } = parseDocument(fileWith([SHAPE]))
    Object.assign(stepOf(doc), { lights })
    return stepOf(JSON.parse(serializeDocument(doc)))
  }

  it('writes each entry by its keys in one order, between the looks of the step and its camera, and nothing else that memory holds', () => {
    const step = written([{ more: 1, diagram: 'g_inside', node: 'n_a' }, { label: 'tax form', diagram: 'g_inside', edge: 'e_ab' }, { edge: 'e_ab' }, 7])
    expect(JSON.stringify(step.lights)).toBe('[{"node":"n_a","diagram":"g_inside"},{"edge":"e_ab","diagram":"g_inside"},{"edge":"e_ab"}]')
    expect(Object.keys(step).slice(-3)).toEqual(['looks', 'lights', 'shot'])
  })

  it('writes no entry that names neither or both, or whose id is no text, and saving does not fail on it', () => {
    expect(written([{ diagram: 'g_inside' }, { node: 'n_a', edge: 'e_ab' }, { node: 7 }, { edge: 10n }, { node: 'n_a', diagram: 10n }, SHAPE]).lights).toEqual([SHAPE])
  })

  it('writes as many entries as a file keeps, and no list that would be empty or that is no list', () => {
    expect(written(Array.from({ length: FACTORY_LIMITS.lights + 1 }, () => SHAPE)).lights).toHaveLength(FACTORY_LIMITS.lights)
    for (const held of [[], [{ diagram: 'g_inside' }], 'n_a', 7, {}]) expect(Object.hasOwn(written(held), 'lights')).toBe(false)
  })
})

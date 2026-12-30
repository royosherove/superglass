import { describe, expect, it } from 'vitest'
import { bakery } from './testing/bakeryOfParts'
import { applyOps } from './ops'

/** What the refusal of a setScenario of the bakery says, where one of its lists holds a field at a wrong place. */
const refusal = (fields: Record<string, unknown>): string => {
  try {
    applyOps(bakery(), [{ op: 'setScenario', ...fields }])
    return 'NOT REFUSED'
  } catch (error) {
    return (error as Error).message
  }
}

const BAKE = { hop: 'Order -> Oven', say: 'The order goes to the oven.' }

describe('a field at a wrong place inside an entry of a list', () => {
  it('a run property beside "set" is told that it stands in "set", with what to write in the entry', () => {
    const said = refusal({ scenario: 'Rush', changes: [{ shape: 'Oven', workers: 6 }] })
    expect(said).toContain('unknown field "changes[0].workers". Did you mean "changes[0].set.workers"? Write "set": { "workers": … }.')
    expect(refusal({ scenario: 'Rush', changes: [{ shape: 'Oven', set: { workers: 6 } }] })).toBe('NOT REFUSED')
  })

  it('names it in the entry that holds it, not in the first', () => {
    const said = refusal({ scenario: 'Rush', changes: [{ shape: 'Oven', set: { workers: 6 } }, { shape: 'Counter', set: { workers: 2 }, takes: 60 }] })
    expect(said).toContain('unknown field "changes[1].takes". Did you mean "changes[1].set.takes"?')
  })

  it('a property of a connector is looked for among those of a connector', () => {
    expect(refusal({ scenario: 'Rush', changes: [{ connector: 'bake', share: 0.5 }] })).toContain('Did you mean "changes[0].set.share"?')
  })

  it('a field of the entry that was sent inside its object is told to stand beside it', () => {
    const said = refusal({ scenario: 'Rush', changes: [{ shape: 'Oven', set: { workers: 6, until: 60 } }] })
    expect(said).toContain('unknown field "changes[0].set.until". Did you mean "changes[0].until" beside "changes[0].set"?')
  })

  it('a field of the operation is told to stand at the top, beside the list', () => {
    expect(refusal({ scenario: 'Rush', steps: [{ ...BAKE, about: 'A busy morning' }] })).toContain('unknown field "steps[0].about". Did you mean "about" beside "steps", at the top of the operation?')
    expect(refusal({ scenario: 'Rush', starts: [{ at: 'Order', load: 'stream' }] })).toContain('Did you mean "load" beside "starts", at the top of the operation?')
  })

  it('is told so also where the list is read before the field that has the place', () => {
    expect(refusal({ steps: [{ ...BAKE, load: 'stream' }], scenario: 'Rush' })).toContain('unknown field "steps[0].load". Did you mean "load" beside "steps"')
  })

  it('a caption in a hop stands in its step, and a colour in a look stands in "style"', () => {
    expect(refusal({ scenario: 'Rush', steps: [{ hop: { from: 'Order', to: 'Oven', say: 'To the oven.' } }] })).toContain('unknown field "steps[0].hop.say". Did you mean "steps[0].say" beside "steps[0].hop"?')
    expect(refusal({ scenario: 'Rush', steps: [{ ...BAKE, looks: [{ node: 'Oven', fill: '#aa3300' }] }] })).toContain('Did you mean "steps[0].looks[0].style.fill"? Write "style": { "fill": … }.')
  })

  it('a change of a what-if is told of its own "set"', () => {
    expect(refusal({ scenario: 'Rush', whatIfs: [{ name: 'Two ovens', changes: [{ shape: 'Oven', workers: 2 }] }] })).toContain('Did you mean "whatIfs[0].changes[0].set.workers"?')
    expect(refusal({ scenario: 'Rush', whatIfs: [{ name: 'Two ovens', changes: [{ shape: 'Oven', set: { workers: 2 }, about: 'More room' }] }] })).toContain('Did you mean "whatIfs[0].about" beside "whatIfs[0].changes"?')
  })

  it('does not name a place that is taken: what stands there is not what was meant', () => {
    const said = refusal({ scenario: 'Rush', name: 'Morning rush', steps: [{ ...BAKE, name: 'Bake' }] })
    expect(said).toContain('unknown field "steps[0].name". Fields here:')
    expect(said).not.toContain('Did you mean')
  })

  it('still guesses at a name that no place has', () => {
    expect(refusal({ scenario: 'Rush', starts: [{ at: 'Order', cuont: 3 }] })).toContain('Did you mean "count"?')
  })

  it('an option of a decision says the same', () => {
    let said = ''
    try {
      applyOps(bakery(), [{ op: 'setDecision', title: 'One oven', why: 'No room for two.', shapes: ['Oven'], considered: [{ what: 'Two ovens', follows: 'More trays.' }] }])
    } catch (error) {
      said = (error as Error).message
    }
    expect(said).toContain('Did you mean "follows" beside "considered", at the top of the operation?')
  })
})

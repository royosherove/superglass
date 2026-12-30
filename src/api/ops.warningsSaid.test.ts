import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { FACTORY_LIMITS, LIMITS } from '../model/validate'
import { applyOps, createFromOps } from './ops'

/**
 * A shape and a what-if that the warnings of a batch name, where the batch set a scenario that the drawing
 * cannot tell, are a stranger's words in an answer that an agent and a terminal read: each is said on one line,
 * 48 units of it at the most, with every mark that no person sees written out. A name of 48 units or fewer with
 * no such mark reads to the letter.
 */

const of = (...units: number[]): string => String.fromCharCode(...units)

/** Marks that a file keeps in a name and no person sees: a turn of the line's direction, a mark of no width and a tag letter. */
const TURN = of(0x202e)
const NO_WIDTH = of(0x200b)
const TAG = of(0xdb40, 0xdc41)
const MARKED = `Pay${TURN}ments${NO_WIDTH}${TAG}`
const MARKED_SAID = 'Pay\\u202ements\\u200b\\udb40\\udc41'

/** A desk that asks an owner each way, a far desk, a note, and a shape with a diagram inside that calls a helper. */
const DRAWING = [
  { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' },
  { op: 'addShape', id: 'owner', concept: 'person', label: 'Owner' },
  { op: 'addShape', id: 'far', concept: 'agent', label: 'Far desk' },
  { op: 'addShape', id: 'memo', kind: 'note', label: 'Memo' },
  { op: 'connect', id: 'e1', from: 'desk', to: 'owner' },
  { op: 'connect', id: 'e2', from: 'owner', to: 'desk' },
  { op: 'connect', id: 'e3', from: 'far', to: 'owner' },
  { op: 'addShape', id: 'asker', kind: 'roundedBox', label: 'Asker', factory: { role: 'source' } },
  { op: 'addShape', id: 'wrapped', kind: 'roundedBox', label: 'Wrapped' },
  { op: 'addShape', id: 'helper', kind: 'roundedBox', label: 'Helper' },
  { op: 'connect', id: 'in', from: 'asker', to: 'wrapped' },
  { op: 'connect', id: 'asks', from: 'wrapped', to: 'helper', factory: { role: 'call' } },
  { op: 'createSubDiagram', shape: 'wrapped', name: 'Inside Wrapped' },
  { op: 'addShape', diagram: 'Inside Wrapped', kind: 'roundedBox', label: 'In one' },
  { op: 'addShape', diagram: 'Inside Wrapped', kind: 'roundedBox', label: 'In two' },
  { op: 'connect', diagram: 'Inside Wrapped', from: 'In one', to: 'In two' },
  { op: 'setScenario', scenario: 'Tried', steps: [{ hop: 'e1' }], whatIfs: [{ name: 'Quicker', changes: [{ concept: 'pull-request', set: { takes: 600 } }] }] },
]

/** Each sentence with the shape that it names, the batch that is answered with it, and the sentence for a name as it is said. */
const SENTENCES: Record<string, { shape: string; batch: object; says: (name: string) => string }> = {
  'a step that cannot happen': {
    shape: 'far',
    batch: { op: 'setScenario', scenario: 'Jump', steps: [{ hop: 'e1' }, { hop: 'e3' }] },
    says: (name) =>
      `Scenario "Jump": Step 2 cannot happen: it starts at ${name}, which the work has not reached at that point of the story. Move the step, add the step that brings the work there, or start the work again there. To start the work again there: { "op": "setScenario", "scenario": "s2", "setStep": { "step": "st2", "startsAgain": true } }.`,
  },
  'a step that is a call and nothing else': {
    shape: 'wrapped',
    batch: { op: 'setScenario', scenario: 'Alone', starts: ['asker'], steps: [{ hop: 'in' }, { hop: 'asks' }] },
    says: (name) => `Scenario "Alone": Step 2 is a call from ${name} and nothing else, and ${name} makes no call of its own in a run: it has a diagram inside, and the shapes inside do its work.`,
  },
  'a start that takes no part in a run': {
    shape: 'memo',
    batch: { op: 'setScenario', scenario: 'Memo first', starts: [{ at: 'memo' }], steps: [{ hop: 'e1' }] },
    says: (name) => `Scenario "Memo first": This scenario starts work at ${name}, which takes no part in a run: choose a shape that does. To let "${name}" take part in a run: { "op": "updateShape", "shape": "memo", "factory": { "role": "work" } }. In place of "factory", "concept": "…" also says what it is.`,
  },
}

/** The warnings of `batch` on the drawing after `lay` wrote into it what a file may hold. */
function warnings(lay: (doc: ArchDocument) => void, batch: object): string[] {
  const { doc } = createFromOps('Rows', DRAWING)
  lay(doc)
  return applyOps(doc, [batch]).warnings
}

const labelled = (shape: string, label: string) => (doc: ArchDocument) => void (doc.nodes[shape].label = label)
const whatIfNamed = (name: string) => (doc: ArchDocument) => void (doc.factory!.scenarios[0].whatIfs![0].name = name)

/** A batch that sets the scenario of the drawing again and leaves its what-if as it is. */
const AGAIN = { op: 'setScenario', scenario: 'Tried', about: 'Once more.' }
const changeSays = (name: string): string => `Scenario "Tried": Change 1 of the what-if "${name}" is to every shape of a concept the diagram has none of: choose a shape, or take the change out.`

describe('a shape in the warnings of a batch that set a scenario', () => {
  for (const [which, { shape, batch, says }] of Object.entries(SENTENCES)) {
    it(`is named in 48 units at the most, of ${which}`, () => {
      expect(warnings(labelled(shape, 'L'.repeat(LIMITS.label)), batch)).toContain(says(`${'L'.repeat(48)}…`))
    })

    it(`has its unseen marks written out, of ${which}`, () => {
      const said = warnings(labelled(shape, MARKED), batch)
      expect(said).toContain(says(MARKED_SAID))
      for (const mark of [TURN, NO_WIDTH, TAG]) expect(said.join(' ')).not.toContain(mark)
    })

    it(`reads to the letter where its name is 48 units with no such mark, of ${which}`, () => {
      expect(warnings(labelled(shape, 'N'.repeat(48)), batch)).toContain(says('N'.repeat(48)))
    })
  }

  it('is named once more, in quotation marks, by the line about a step that waits behind a call to a person', () => {
    const [said] = warnings(labelled('owner', 'L'.repeat(LIMITS.label)), { op: 'setScenario', scenario: 'Each way', steps: [{ hop: 'e1' }, { hop: 'e2' }] })
    const cut = `${'L'.repeat(48)}…`
    expect(said).toBe(
      `Scenario "Each way": Step 2 cannot happen: it starts at ${cut}, which the work has not reached at that point of the story. Move the step, add the step that brings the work there, or start the work again there. To start the work again there: { "op": "setScenario", "scenario": "s2", "setStep": { "step": "st2", "startsAgain": true } }. e1 ("Front desk" to "${cut}") is a call in a run, so the work stays at "Front desk": { "op": "updateConnector", "connector": "e1", "factory": { "role": "flow" } } makes it a hand-off.`,
    )
  })
})

describe('a what-if in the warning of a change to a concept that the drawing has none of', () => {
  it('is named in 48 units at the most', () => {
    expect(warnings(whatIfNamed('W'.repeat(FACTORY_LIMITS.whatIfName)), AGAIN)).toEqual([changeSays(`${'W'.repeat(48)}…`)])
  })

  it('has its unseen marks written out', () => {
    const said = warnings(whatIfNamed(MARKED), AGAIN)
    expect(said).toEqual([changeSays(MARKED_SAID)])
    for (const mark of [TURN, NO_WIDTH, TAG]) expect(said.join(' ')).not.toContain(mark)
  })

  it('reads to the letter where its name is 48 units with no such mark', () => {
    expect(warnings(whatIfNamed('N'.repeat(48)), AGAIN)).toEqual([changeSays('N'.repeat(48))])
  })
})

describe('the warnings of an honest drawing', () => {
  it('read to the letter', () => {
    const honest = (batch: object): string[] => warnings(() => undefined, batch)
    expect(honest(SENTENCES['a step that cannot happen'].batch)).toEqual([SENTENCES['a step that cannot happen'].says('Far desk')])
    expect(honest(SENTENCES['a step that is a call and nothing else'].batch)).toEqual([SENTENCES['a step that is a call and nothing else'].says('Wrapped')])
    expect(honest(SENTENCES['a start that takes no part in a run'].batch)).toContain(SENTENCES['a start that takes no part in a run'].says('Memo'))
    expect(honest(AGAIN)).toEqual([changeSays('Quicker')])
  })
})

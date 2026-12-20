import { describe, expect, it } from 'vitest'
import { checkScenario, readFactory } from '../../factory/engine'
import { factoryOf } from '../../model/factory'
import { saysWorkBy } from '../../model/saysWork'
import type { ArchDocument, Scenario } from '../../model/types'
import { FACTORY_LIMITS, parseDocument } from '../../model/validate'
import type { Imported } from '../result'
import { sequenceOpened } from './sequenceOpened'
import { SEQUENCE_LIMITS } from './sequenceLimits'
import type { Sequence } from './sequenceRead'
import { NOTES } from './sequenceWords'
import { answers, cast, says, talk } from './testing/talk'

type Opened = Extract<Imported, { doc: ArchDocument }>

/** The diagram of a sequence under the name of a file. */
function opened(sequence: Sequence, fileName = 'counter.mmd'): Opened {
  const made = sequenceOpened(fileName, sequence, new Map())
  if ('refused' in made) throw new Error(`refused: ${JSON.stringify(made.refused)}`)
  return made
}

const stories = (doc: ArchDocument): Scenario[] => factoryOf(doc).scenarios
const captions = (doc: ArchDocument): string[] => stories(doc).flatMap((story) => story.steps.map((step) => step.say))
const left = (made: Opened): Record<string, number> => Object.fromEntries(made.leftOut.map((one) => [one.kind, one.count]))

/** So many messages from the first participant to the second and back, by turns. */
const toAndFro = (count: number): Sequence => talk(2, Array.from({ length: count }, (_, nth) => (nth % 2 === 0 ? says(0, 1, `Ask ${nth + 1}`) : answers(1, 0, `Answer ${nth + 1}`))))

/** A sequence of each kind that a file may be, by what it is. */
const FIXTURES: Record<string, Sequence> = {
  'a call, its reply and a second call': talk(3, [says(0, 1, 'Ask'), answers(1, 0, 'Answer'), says(0, 2, 'Tell')]),
  'a call from where the work is not': talk(3, [says(0, 1), says(0, 2), says(2, 1), says(0, 1)]),
  'messages of participants to themselves alone': talk(2, [says(0, 0, 'Think'), says(1, 1)]),
  'replies alone': talk(2, [answers(1, 0, 'Done'), answers(1, 0)]),
  'one participant': talk(1, [says(0, 0, 'Wait')]),
  'a person and a group, with a note, a block, a divider, a birth and an end between the messages': {
    participants: [{ label: 'Clerk', person: true }, { label: 'Till', group: 0 }, { label: 'Vault', group: 0 }],
    groups: [{ label: 'Back room' }],
    events: [
      says(0, 1, 'Open'),
      { kind: 'note', words: 'Counted twice', at: [1] },
      { kind: 'block', head: 'alt', words: 'the till is short' },
      says(1, 2, 'Fetch'),
      { kind: 'created', participant: 2 },
      answers(2, 1, 'Here'),
      { kind: 'block', head: 'else', words: 'it is not' },
      says(1, 1, 'Count'),
      { kind: 'divider', words: 'Later' },
      { kind: 'destroyed', participant: 2 },
      answers(1, 0, 'Ready'),
    ],
  },
}

describe('the diagram of a sequence diagram', () => {
  it.each(Object.entries(FIXTURES))('tells %s as one story that the engine finds nothing wrong with, on a drawing that says nothing of work', (_, sequence) => {
    const made = opened(sequence)
    const [story, ...others] = stories(made.doc)
    expect(others).toEqual([])
    expect(checkScenario(readFactory(made.doc), story).map((problem) => problem.code)).toEqual([])
    expect(saysWorkBy(made.doc)).toEqual([])
    const messages = sequence.events.filter((event) => event.kind === 'message').length
    expect([story.steps.length, made.storySteps]).toEqual([messages, messages])
  })

  it.each(Object.entries(FIXTURES))('is read back with every step of %s kept and nothing repaired', (_, sequence) => {
    const made = opened(sequence)
    expect(parseDocument(JSON.parse(JSON.stringify(made.doc)))).toMatchObject({ doc: made.doc, warnings: [] })
  })

  it('names the story as the diagram, after the file, and deals the ids by counting', () => {
    const made = opened(FIXTURES['a call, its reply and a second call'], 'front desk.mmd')
    const [story] = stories(made.doc)
    expect([made.doc.name, story.name, story.id]).toEqual(['front desk', 'front desk', 's1'])
    expect(story).toMatchObject({ load: 'one', starts: [] })
    expect(story.steps).toEqual([
      { id: 'st1', hops: [{ edge: 'e1' }], say: 'Desk 1 to Desk 2: Ask' },
      { id: 'st2', hops: [{ edge: 'e2' }], say: 'Desk 2 to Desk 1: Answer' },
      { id: 'st3', hops: [{ edge: 'e3' }], say: 'Desk 1 to Desk 3: Tell' },
    ])
  })

  it('starts the work again where a message is sent from where the last one did not arrive, and tells a message of a participant to itself at its shape', () => {
    expect(stories(opened(FIXTURES['a call from where the work is not']).doc)[0].steps.map((step) => step.startsAgain === true)).toEqual([false, true, false, true])
    expect(stories(opened(FIXTURES['one participant']).doc)[0].steps).toEqual([{ id: 'st1', hops: [], say: 'Desk 1: Wait', at: { node: 'n1' }, lights: [{ node: 'n1' }] }])
  })

  it('counts the shapes and the connectors of the drawing, and says that it was laid out here', () => {
    const made = opened(FIXTURES['a call, its reply and a second call'])
    expect(made.counts).toEqual({ parts: 1, shapes: 3, connectors: 3 })
    expect(made.laidOut).toBe(true)
    expect(Object.keys(made.doc.nodes)).toEqual(['n1', 'n2', 'n3'])
    expect(Object.keys(made.doc.edges)).toEqual(['e1', 'e2', 'e3'])
  })

  it('leaves out nothing of messages alone, and counts each thing between them that is no step', () => {
    expect(left(opened(FIXTURES['a call, its reply and a second call']))).toEqual({})
    expect(left(opened(FIXTURES['a person and a group, with a note, a block, a divider, a birth and an end between the messages']))).toEqual({ [NOTES]: 1, blocks: 1, dividers: 1, created: 1, destroyed: 1, groups: 1 })
  })

  it(`tells ${FACTORY_LIMITS.steps} messages whole, and of 450 the first ${FACTORY_LIMITS.steps}: it says 50 that are not in the story`, () => {
    const whole = opened(toAndFro(FACTORY_LIMITS.steps))
    expect([stories(whole.doc)[0].steps.length, whole.storySteps, left(whole)]).toEqual([400, 400, {}])
    const cut = opened(toAndFro(450))
    expect([stories(cut.doc)[0].steps.length, cut.storySteps, left(cut)]).toEqual([400, 400, { untold: 50 }])
    expect(captions(cut.doc).at(-1)).toBe('Desk 2 to Desk 1: Answer 400')
    expect(parseDocument(JSON.parse(JSON.stringify(cut.doc)))).toMatchObject({ doc: cut.doc, warnings: [] })
  })

  it('lays no story on a sequence that holds no message', () => {
    const made = opened(talk(2, []))
    expect(stories(made.doc)).toEqual([])
    expect('storySteps' in made).toBe(false)
  })

  it('keeps the words of a message as a caption that a file keeps: what has no place in the text of a diagram is taken out, and a caption is cut at a whole letter', () => {
    const bell = String.fromCodePoint(7)
    const face = String.fromCodePoint(0x1f600)
    const made = opened(talk(2, [says(0, 1, `Ring${bell} twice`), says(1, 0, face.repeat(FACTORY_LIMITS.text))]))
    const [first, second] = captions(made.doc)
    expect(first).toBe('Desk 1 to Desk 2: Ring twice')
    expect(second.length).toBeLessThanOrEqual(FACTORY_LIMITS.text)
    expect(second.endsWith(face)).toBe(true)
    expect(parseDocument(JSON.parse(JSON.stringify(made.doc)))).toMatchObject({ doc: made.doc, warnings: [] })
  })

  it('names the story of a file whose name is longer than a name may be so that it is read back unrepaired', () => {
    const made = opened(FIXTURES['replies alone'], `${'counter '.repeat(60)}.mmd`)
    expect(parseDocument(JSON.parse(JSON.stringify(made.doc)))).toMatchObject({ doc: made.doc, warnings: [] })
  })

  it('refuses what the drawing refuses, and one more participant than are drawn as too many', () => {
    const most = SEQUENCE_LIMITS.drawnOfEach
    expect(sequenceOpened('counter.mmd', { participants: cast(most + 1), groups: [], events: [says(0, 1)] }, new Map())).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })
    expect(sequenceOpened('counter.mmd', talk(2, [says(0, 5)]), new Map())).toEqual({ refused: { kind: 'damaged' } })
  })

  it('holds no word of the file in what it says was left out', () => {
    const words = 'Zanzibar'
    const made = opened({ participants: [{ label: words }, { label: `${words} too` }], groups: [{ label: words }], events: [says(0, 1, words), { kind: 'note', words, at: [0] }, ...toAndFro(401).events] })
    expect(JSON.stringify([made.leftOut, made.counts, made.storySteps])).not.toContain(words)
  })

  it('makes the same diagram of the same sequence twice, but for the id of the diagram', () => {
    const sequence = FIXTURES['a person and a group, with a note, a block, a divider, a birth and an end between the messages']
    const [first, second] = [opened(sequence), opened(sequence)].map((made) => JSON.stringify({ ...made, doc: { ...made.doc, id: '' } }))
    expect(second).toBe(first)
  })
})

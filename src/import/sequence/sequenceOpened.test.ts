import { describe, expect, it } from 'vitest'
import { checkScenario, readFactory } from '../../factory/engine'
import { factoryOf } from '../../model/factory'
import { saysWorkBy } from '../../model/saysWork'
import type { ArchDocument, Scenario } from '../../model/types'
import { FACTORY_LIMITS, parseDocument } from '../../model/validate'
import type { Imported } from '../result'
import { sequenceOpened } from './sequenceOpened'
import { SEQUENCE_LIMITS } from './sequenceLimits'
import type { Sequence, SequenceEvent } from './sequenceRead'
import { NOTES } from './sequenceWords'
import { answers, cast, says, talk } from './testing/talk'

type Opened = Extract<Imported, { doc: ArchDocument }>

/** The diagram of a sequence under the name of a file, with a story that tells its notes, the heads of its blocks and its dividers too. */
function opened(sequence: Sequence, fileName = 'counter.mmd'): Opened {
  const made = sequenceOpened(fileName, sequence, new Map(), 'captions')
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
    const told = sequence.events.filter((event) => event.kind !== 'created' && event.kind !== 'destroyed').length
    expect([story.steps.length, made.storySteps]).toEqual([told, told])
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

  it('leaves out nothing of messages alone, and of what stands between them neither the note nor the divider that the story tells', () => {
    expect(left(opened(FIXTURES['a call, its reply and a second call']))).toEqual({})
    expect(left(opened(FIXTURES['a person and a group, with a note, a block, a divider, a birth and an end between the messages']))).toEqual({ blocks: 1, created: 1, destroyed: 1, groups: 1 })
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
    const made = opened({ participants: [{ label: words }, { label: `${words} too` }], groups: [{ label: words }], events: [says(0, 1, words), { kind: 'note', words, at: [0] }, { kind: 'block', head: 'alt', words }, { kind: 'divider', words }, ...toAndFro(401).events, { kind: 'note', words, at: [1] }, { kind: 'divider', words }] })
    expect(JSON.stringify([made.leftOut, made.counts, made.storySteps])).not.toContain(words)
  })

  it('makes the same diagram of the same sequence twice, but for the id of the diagram', () => {
    const sequence = FIXTURES['a person and a group, with a note, a block, a divider, a birth and an end between the messages']
    const [first, second] = [opened(sequence), opened(sequence)].map((made) => JSON.stringify({ ...made, doc: { ...made.doc, id: '' } }))
    expect(second).toBe(first)
  })
})

describe('the notes, the heads of the blocks and the dividers of a sequence diagram, where the story tells them', () => {
  const MIXED = FIXTURES['a person and a group, with a note, a block, a divider, a birth and an end between the messages']

  it('tells them between the messages in the order of the file, each word for word, at its shape', () => {
    expect(stories(opened(MIXED).doc)[0].steps).toEqual([
      { id: 'st1', hops: [{ edge: 'e1' }], say: 'Clerk to Till: Open' },
      { id: 'st2', hops: [], say: 'Note at Till: Counted twice', at: { node: 'n2' }, lights: [{ node: 'n2' }] },
      { id: 'st3', hops: [], say: 'If the till is short:', at: { node: 'n2' }, lights: [{ node: 'n2' }] },
      { id: 'st4', hops: [{ edge: 'e2' }], say: 'Till to Vault: Fetch' },
      { id: 'st5', hops: [{ edge: 'e3' }], say: 'Vault to Till: Here' },
      { id: 'st6', hops: [], say: 'Else if it is not:', at: { node: 'n2' }, lights: [{ node: 'n2' }] },
      { id: 'st7', hops: [], say: 'Till: Count', at: { node: 'n2' }, lights: [{ node: 'n2' }] },
      { id: 'st8', hops: [], say: 'Later', at: { node: 'n2' }, lights: [{ node: 'n2' }] },
      { id: 'st9', hops: [{ edge: 'e4' }], say: 'Till to Clerk: Ready' },
    ])
  })

  it('stands a head and a divider at the shape that the next message of the file leaves, and the last ones at no shape', () => {
    const made = opened(talk(3, [{ kind: 'block', head: 'loop', words: 'each morning' }, { kind: 'divider', words: 'Dawn' }, says(2, 0, 'Wake'), { kind: 'block', head: 'opt', words: '' }, { kind: 'divider', words: '' }]))
    expect(stories(made.doc)[0].steps).toEqual([
      { id: 'st1', hops: [], say: 'Repeat, each morning:', at: { node: 'n3' }, lights: [{ node: 'n3' }] },
      { id: 'st2', hops: [], say: 'Dawn', at: { node: 'n3' }, lights: [{ node: 'n3' }] },
      { id: 'st3', hops: [{ edge: 'e1' }], say: 'Desk 3 to Desk 1: Wake' },
      { id: 'st4', hops: [], say: 'Optionally:' },
      { id: 'st5', hops: [], say: 'Divider' },
    ])
    expect(left(made)).toEqual({ blocks: 2 })
    expect(parseDocument(JSON.parse(JSON.stringify(made.doc)))).toMatchObject({ doc: made.doc, warnings: [] })
  })

  it('lights both shapes of a note at two and names both, and names a shape that a note names twice once', () => {
    const made = opened(talk(3, [says(0, 1), { kind: 'note', words: 'Agreed', at: [2, 0] }, { kind: 'note', words: '', at: [1, 1] }]))
    expect(stories(made.doc)[0].steps.slice(1)).toEqual([
      { id: 'st2', hops: [], say: 'Note at Desk 3 and Desk 1: Agreed', at: { node: 'n3' }, lights: [{ node: 'n3' }, { node: 'n1' }] },
      { id: 'st3', hops: [], say: 'Note at Desk 2', at: { node: 'n2' }, lights: [{ node: 'n2' }] },
    ])
    expect(left(made)).toEqual({})
  })

  it(`tells one message and 450 notes as ${FACTORY_LIMITS.steps} steps and says the 51 notes that are not in the story`, () => {
    const made = opened(talk(2, [says(0, 1), ...Array.from({ length: 450 }, (): SequenceEvent => ({ kind: 'note', words: 'Again', at: [1] }))]))
    expect([stories(made.doc)[0].steps.length, made.storySteps, left(made)]).toEqual([400, 400, { [NOTES]: 51 }])
    expect(parseDocument(JSON.parse(JSON.stringify(made.doc)))).toMatchObject({ doc: made.doc, warnings: [] })
  })

  it('says the message that stands after the 400th step, and counts a divider there and no head', () => {
    const heads = Array.from({ length: FACTORY_LIMITS.steps }, (): SequenceEvent => ({ kind: 'block', head: 'par', words: '' }))
    const made = opened(talk(2, [...heads, says(0, 1), { kind: 'divider', words: 'Dusk' }, { kind: 'block', head: 'and', words: '' }]))
    expect([made.storySteps, left(made)]).toEqual([400, { blocks: 400, untold: 1, dividers: 1 }])
  })

  it('reads the words of no message and of no note that stands after the 400th step', () => {
    let read = 0
    const counted = (event: SequenceEvent): SequenceEvent =>
      Object.defineProperty({ ...event }, 'words', {
        get: () => {
          read++
          return 'Again'
        },
      })
    const cut = opened(talk(2, toAndFro(1000).events.map(counted)))
    // The first message of each of the two pairs is read for the words of its connector, and each of the 400 that are told once.
    expect([cut.storySteps, left(cut), read]).toEqual([400, { untold: 600 }, 402])
    read = 0
    const notes = opened(talk(2, [says(0, 1), ...Array.from({ length: 1000 }, (): SequenceEvent => ({ kind: 'note', words: '', at: [1] }))].map(counted)))
    expect([notes.storySteps, left(notes), read]).toEqual([400, { [NOTES]: 601 }, 401])
  })

  it('counts a note at a participant that is not of the list, and tells the others', () => {
    const made = opened(talk(2, [says(0, 1), { kind: 'note', words: 'Nowhere', at: [7] }, { kind: 'note', words: 'Here', at: [0] }]))
    expect(captions(made.doc)).toEqual(['Desk 1 to Desk 2', 'Note at Desk 1: Here'])
    expect(left(made)).toEqual({ [NOTES]: 1 })
  })

  it('lays no story on notes, heads and dividers alone, and says the notes and the dividers', () => {
    const made = opened(talk(2, [{ kind: 'note', words: 'Alone', at: [0] }, { kind: 'note', words: 'Alone', at: [1] }, { kind: 'divider', words: 'Dusk' }, { kind: 'block', head: 'alt', words: '' }]))
    expect(stories(made.doc)).toEqual([])
    expect('storySteps' in made).toBe(false)
    expect(left(made)).toEqual({ [NOTES]: 2, dividers: 1, blocks: 1 })
  })

  it('cleans the words of a note and of a head as the words of a message, and cuts the caption at a whole letter', () => {
    const bell = String.fromCodePoint(7)
    const face = String.fromCodePoint(0x1f600)
    const made = opened(talk(2, [says(0, 1), { kind: 'note', words: `Ring${bell} twice`, at: [0] }, { kind: 'block', head: 'alt', words: face.repeat(FACTORY_LIMITS.text) }]))
    const [, note, head] = captions(made.doc)
    expect(note).toBe('Note at Desk 1: Ring twice')
    expect(head.length).toBeLessThanOrEqual(FACTORY_LIMITS.text)
    expect(head.endsWith(face)).toBe(true)
    expect(parseDocument(JSON.parse(JSON.stringify(made.doc)))).toMatchObject({ doc: made.doc, warnings: [] })
  })

  it('tells the messages alone where it is not asked for more: a note, a block and a divider are counted as left out', () => {
    const made = sequenceOpened('counter.mmd', MIXED, new Map())
    if ('refused' in made) throw new Error('refused')
    expect(captions(made.doc)).toEqual(['Clerk to Till: Open', 'Till to Vault: Fetch', 'Vault to Till: Here', 'Till: Count', 'Till to Clerk: Ready'])
    expect([made.storySteps, left(made)]).toEqual([5, { [NOTES]: 1, blocks: 1, dividers: 1, created: 1, destroyed: 1, groups: 1 }])
  })
})

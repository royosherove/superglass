import { describe, expect, it } from 'vitest'
import type { SequenceEvent } from '../sequence/sequenceRead'
import { openedSays } from '../words'
import { plantuml } from './format'
import { importer } from './index'
import { diagramOf, refusalOf, sequenceOf } from './testing/text'

type Note = Extract<SequenceEvent, { kind: 'note' }>

/** What the walk makes of these lines: the names of its participants, the notes that it hands on, how many messages, and what it counted. */
function read(...lines: string[]) {
  const { sequence, leftOut } = sequenceOf(diagramOf(...lines))
  return {
    participants: sequence.participants,
    labels: sequence.participants.map((one) => one.label),
    notes: sequence.events.filter((event): event is Note => event.kind === 'note').map(({ at, words }) => ({ at, words })),
    messages: sequence.events.filter((event) => event.kind === 'message').length,
    leftOut,
  }
}

describe('the notes of a PlantUML sequence diagram, as the walk hands them on', () => {
  it.each(['note', 'hnote', 'rnote'])('hands a %s on with its words, at the participant left or right of which it stands and at the one or the two that it stands over', (word) => {
    const made = read(
      'Typesetter -> Press: Lock the forme',
      `${word} left of Typesetter: Mind the case`,
      `${word} right of Press: Ink is low`,
      `${word} over Press: Still warm`,
      `${word} over Press, Typesetter: Both hands`,
    )
    expect(made.notes).toEqual([
      { at: [0], words: 'Mind the case' },
      { at: [1], words: 'Ink is low' },
      { at: [1], words: 'Still warm' },
      { at: [1, 0], words: 'Both hands' },
    ])
    expect([made.messages, made.leftOut]).toEqual([1, {}])
  })

  it('stands a note that names no participant at the sender and the receiver of the message before it: at one after a message of a participant to itself, at none before any message', () => {
    const made = read('participant Typesetter', 'note left: Before the bell', 'Press --> Typesetter: Proof pulled', 'note right: Smudged', 'Press -> Press: Wipe the rollers', 'note left: Twice over')
    expect(made.notes).toEqual([
      { at: [], words: 'Before the bell' },
      { at: [1, 0], words: 'Smudged' },
      { at: [1], words: 'Twice over' },
    ])
    expect(made.leftOut).toEqual({})
  })

  it('stands a note across the diagram at no participant, and reads a note that a slash sets beside the one before it as a note of its own', () => {
    const made = read('Typesetter -> Press: Lock the forme', 'note across: Closed on Monday', 'note over Typesetter: First', '/ note over Press: Beside it', '/ hnote across: Wide')
    expect(made.notes).toEqual([
      { at: [], words: 'Closed on Monday' },
      { at: [0], words: 'First' },
      { at: [1], words: 'Beside it' },
      { at: [], words: 'Wide' },
    ])
    expect(made.leftOut).toEqual({})
  })

  it('reads a name in quotes that holds a colon as a name, and knows a participant by both names of its declaration', () => {
    const made = read(
      'participant "Hand press: old" as Albion',
      'Typesetter -> Albion: Lock the forme',
      'note over "Hand press: old": Slow',
      'note right of Albion: Heavy',
      'rnote over "Stone: flat"',
      'Level it',
      'end rnote',
    )
    expect(made.labels).toEqual(['Hand press: old', 'Typesetter', 'Stone: flat'])
    expect(made.notes).toEqual([
      { at: [0], words: 'Slow' },
      { at: [0], words: 'Heavy' },
      { at: [2], words: 'Level it' },
    ])
  })

  it('reads the lines of a note up to its end word as one note of so many lines, and after a note that says its words on its own line the next line is a line of the block again', () => {
    const made = read(
      'Typesetter -> Press: Lock the forme',
      'note over Press',
      '  Ink is low',
      'Typesetter -> Press: no message',
      '   Fetch a tin  ',
      'end note',
      'note over Press: One line',
      'Press --> Typesetter: Proof pulled',
      'hnote over Press',
      'Dry',
      'endhnote',
    )
    expect(made.notes).toEqual([
      { at: [1], words: 'Ink is low\nTypesetter -> Press: no message\nFetch a tin' },
      { at: [1], words: 'One line' },
      { at: [1], words: 'Dry' },
    ])
    expect([made.messages, made.leftOut]).toEqual([2, {}])
  })

  it('counts a colour after the names of a note as a style, and keeps no sign of it in a name or in the words', () => {
    const made = read(
      'Typesetter -> Press: Lock the forme',
      'note over Press #gold: Still warm',
      'note left of Typesetter #FFAAAA',
      'Mind the case',
      'end note',
      'note right #aqua: Smudged',
      'note over Binder, Press #pink: Both hands',
    )
    expect(made.labels).toEqual(['Typesetter', 'Press', 'Binder'])
    expect(made.notes).toEqual([
      { at: [1], words: 'Still warm' },
      { at: [0], words: 'Mind the case' },
      { at: [0, 1], words: 'Smudged' },
      { at: [2, 1], words: 'Both hands' },
    ])
    expect(made.leftOut).toEqual({ styles: 4 })
  })

  it('makes the participant that a note names first where the note stands, in the box that is open', () => {
    const made = read('Typesetter -> Press: Lock the forme', 'box Bindery', 'note over Binder, "Glue pot": Warm the glue', 'end box', 'Binder -> Press: Next')
    expect(made.participants).toEqual([{ label: 'Typesetter' }, { label: 'Press' }, { label: 'Binder', group: 0 }, { label: 'Glue pot', group: 0 }])
    expect(made.notes).toEqual([{ at: [2, 3], words: 'Warm the glue' }])
  })

  it('counts a note that is not written as one that it reads, with its lines to its end, and keeps no word and no name of it', () => {
    const made = read(
      'Typesetter -> Press: Lock the forme',
      'note top of Press: Above',
      'note over Press, Typesetter, Binder: Three names',
      'note over [Binder]',
      'Typesetter -> Press: no message',
      'end note',
      'note left of Press Binder: No comma',
      'note left Binder: No of',
    )
    expect([made.labels, made.notes, made.messages]).toEqual([['Typesetter', 'Press'], [], 1])
    expect(made.leftOut).toEqual({ notes: 5 })
  })

  it('makes no participant of a note that never closes: it is counted as a note and as one line that is not read', () => {
    const made = read('Typesetter -> Press: Lock the forme', 'note over Binder', 'Typesetter -> Press: Lost')
    expect([made.labels, made.notes, made.messages]).toEqual([['Typesetter', 'Press'], [], 1])
    expect(made.leftOut).toEqual({ notes: 1, notRead: 1 })
  })
})

describe('the end of a PlantUML note of several lines, and a line of the preprocessor inside one', () => {
  it.each(['end note', 'endnote', 'end  note', 'end\tnote', 'end \t note', 'END NOTE', 'End Note', 'ENDNOTE', 'EndNote'])('ends a note at "%s": capitals are read as small letters, and blanks and tabs between the two words as one blank or none', (end) => {
    const made = read('Typesetter -> Press: Lock the forme', 'note over Press', 'Ink is low', end, 'Press --> Typesetter: Proof pulled', 'Typesetter -> Press: Again')
    expect(made.notes).toEqual([{ at: [1], words: 'Ink is low' }])
    expect([made.messages, made.leftOut]).toEqual([3, {}])
  })

  it.each([
    ['hnote', 'end note'],
    ['rnote', 'end note'],
    ['hnote', 'end rnote'],
    ['rnote', 'END HNOTE'],
    ['note', 'endhnote'],
    ['note', 'End Rnote'],
  ])('ends a %s at "%s": any of the three words of a note ends any of them, and no line after it is a word of the note', (word, end) => {
    const made = read('Typesetter -> Press: Lock the forme', `${word} over Press`, 'Ink is low', end, 'Press --> Typesetter: Proof pulled')
    expect(made.notes).toEqual([{ at: [1], words: 'Ink is low' }])
    expect([made.messages, made.leftOut]).toEqual([2, {}])
  })

  it('ends a note that it does not read at the same end words, and reads the lines after it', () => {
    const made = read('Typesetter -> Press: Lock the forme', 'note top of Press', 'Above', 'END NOTE', 'hnote over [Binder]', 'Aside', 'end  note', 'Press --> Typesetter: Proof pulled')
    expect([made.labels, made.notes, made.messages]).toEqual([['Typesetter', 'Press'], [], 2])
    expect(made.leftOut).toEqual({ notes: 2 })
  })

  it('keeps a line that begins with the end word and goes on as a line of the note: the note ends at the end word alone on its line', () => {
    const made = read('Typesetter -> Press: Lock the forme', 'note over Press', 'Ink is low', 'end note now', 'end notes', 'endnote', 'Press --> Typesetter: Proof pulled')
    expect(made.notes).toEqual([{ at: [1], words: 'Ink is low\nend note now\nend notes' }])
    expect([made.messages, made.leftOut]).toEqual([2, {}])
  })

  it('leaves a line of the preprocessor inside a note out of its words and counts it, begins no run of lines at it, and counts it inside a note that it does not read too', () => {
    const made = read(
      'Typesetter -> Press: Lock the forme',
      'note over Press',
      '!include /opt/parts/ink.puml',
      'Ink is low',
      '  !if %true()',
      'Fetch a tin',
      '!endif',
      'end note',
      'note top of Press',
      '!define TIN 1',
      'Above',
      'end note',
      'Press --> Typesetter: Proof pulled',
    )
    expect(made.notes).toEqual([{ at: [1], words: 'Ink is low\nFetch a tin' }])
    expect(made.messages).toBe(2)
    expect(made.leftOut).toEqual({ preprocessor: 4, notes: 1 })
  })

  it('refuses a block of no message whose note holds a line that names another file as one whose messages may stand there', () => {
    expect(refusalOf(diagramOf('participant Press', 'note over Press', '!include /opt/parts/press.puml', 'end note'))).toEqual({ kind: 'own', key: 'macros' })
    expect(refusalOf(diagramOf('participant Press', 'note over Press', '!define TIN 1', 'end note'))).toEqual({ kind: 'own', key: 'sequence' })
  })
})

describe('the story of a PlantUML sequence diagram with a note, a block and a divider', () => {
  it('tells the note, the heads of the block and the divider as steps between the messages, where they stand in the file, and no longer says the note and the divider as left out', async () => {
    const made = await importer.read(
      diagramOf(
        'participant Typesetter',
        'participant Press',
        'Typesetter -> Press: Lock the forme',
        'note over Press: Ink is low',
        '== Proof ==',
        'alt the proof is clean',
        'Press --> Typesetter: Proof pulled',
        'else a letter is turned',
        'Press --> Typesetter: Reset line four',
        'end',
      ),
      'press.puml',
    )
    if ('refused' in made) throw new Error(`refused: ${JSON.stringify(made.refused)}`)
    // Each caption with the shapes that it lights: the note its own, a head and the divider the sender of the next message.
    expect(made.doc.factory?.scenarios?.[0]?.steps.map((step) => [step.say, step.lights ?? []])).toEqual([
      ['Typesetter to Press: Lock the forme', []],
      ['Note at Press: Ink is low', [{ node: 'n2' }]],
      ['Proof', [{ node: 'n2' }]],
      ['If the proof is clean:', [{ node: 'n2' }]],
      ['Press to Typesetter: Proof pulled', []],
      ['Else if a letter is turned:', [{ node: 'n2' }]],
      ['Press to Typesetter: Reset line four', []],
    ])
    expect(made.storySteps).toBe(7)
    expect(made.leftOut).toEqual([{ kind: 'blocks', count: 1 }])
    expect(openedSays(plantuml, 'press.puml', made, importer)).toBe(
      'Opened “press.puml” as a new diagram, laid out by Superglass in its own colours. Its 7 steps are a story: press Play to walk them, and open Story to read their words. Left out: 1 block, read as one run of messages. The PlantUML file stays as it is.',
    )
  })

  it.each(['END NOTE', 'end  note', 'End\tNote'])('tells the four steps of a file whose note ends at "%s"', async (end) => {
    const made = await importer.read(diagramOf('Typesetter -> Press: Lock the forme', 'hnote over Press', 'Ink is low', end, 'Press --> Typesetter: Proof pulled', 'Typesetter -> Press: Again'), 'press.puml')
    if ('refused' in made) throw new Error(`refused: ${JSON.stringify(made.refused)}`)
    expect(made.doc.factory?.scenarios?.[0]?.steps.map((step) => step.say)).toEqual(['Typesetter to Press: Lock the forme', 'Note at Press: Ink is low', 'Press to Typesetter: Proof pulled', 'Typesetter to Press: Again'])
    expect([made.storySteps, made.leftOut]).toEqual([4, []])
  })

  it('says a line of the preprocessor inside a note as one that was not run, and tells no word of it', async () => {
    const made = await importer.read(diagramOf('Typesetter -> Press: Lock the forme', 'note over Press', 'Ink is low', '!include /opt/parts/ink.puml', 'end note'), 'press.puml')
    if ('refused' in made) throw new Error(`refused: ${JSON.stringify(made.refused)}`)
    expect(made.doc.factory?.scenarios?.[0]?.steps.map((step) => step.say)).toEqual(['Typesetter to Press: Lock the forme', 'Note at Press: Ink is low'])
    expect(openedSays(plantuml, 'press.puml', made, importer)).toContain('Left out: 1 line of the preprocessor, not run.')
  })
})

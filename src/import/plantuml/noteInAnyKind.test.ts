import { describe, expect, it } from 'vitest'
import { diagramOf, walked } from './testing/text'

/** A small diagram of each kind that reads a note: the lines before the note, the name that the note stands at, and a line after the note that draws. */
const KINDS = [
  { kind: 'a class diagram', before: ['class Ledger', 'class Clerk'], at: 'Ledger', after: 'Clerk --> Ledger : keeps' },
  { kind: 'a component diagram', before: ['component Mill', 'database Silo'], at: 'Mill', after: 'Mill --> Silo : fills' },
  { kind: 'a use case diagram', before: ['actor Miller', 'usecase Grind'], at: 'Grind', after: 'Miller --> Grind : turns' },
  { kind: 'a deployment diagram', before: ['node Barn', 'artifact Sack'], at: 'Barn', after: 'Barn --> Sack : holds' },
  { kind: 'a state diagram', before: ['[*] --> Dry', 'Dry --> Wet : rain'], at: 'Dry', after: 'Wet --> Dry : sun' },
  { kind: 'a sequence diagram', before: ['Typesetter -> Press: Lock the forme'], at: 'Press', after: 'Press --> Typesetter: Proof pulled' },
] as const

type Kind = (typeof KINDS)[number]

/** What the walk makes of the lines of one diagram, in words that a red row shows whole. */
function read(...lines: string[]) {
  const end = walked(diagramOf(...lines))
  if ('refused' in end) return { refused: end.refused }
  const leftOut = Object.fromEntries(end.tally)
  if ('drawn' in end) return { shapes: end.drawn.shapes.map((shape) => shape.label), connectors: end.drawn.connectors.map((one) => one.label ?? ''), leftOut }
  return {
    cast: end.sequence.participants.map((one) => one.label),
    told: end.sequence.events.map((event) => ('words' in event ? `${event.kind}: ${event.words}` : event.kind)),
    leftOut,
  }
}

/** The diagram of a kind with these lines between what stands before its note and the line after it. */
const withLines = ({ before, after }: Kind, ...lines: string[]) => read(...before, ...lines, after)

/** A note of several lines that ends at `end`. */
const noteTo = (one: Kind, end: string) => withLines(one, `note left of ${one.at}`, 'Mind the dust', end)

describe.each(KINDS)('a note in $kind of a PlantUML file', (one) => {
  it.each(['NOTE LEFT OF', 'Note Right Of', 'nOtE\tleft  OF'])('reads a note on one line that begins "%s" as the same note in small letters', (head) => {
    const small = withLines(one, `${head.toLowerCase()} ${one.at}: Mind the dust`)
    expect(withLines(one, `${head} ${one.at}: Mind the dust`)).toEqual(small)
    expect(small.leftOut).not.toHaveProperty('notRead')
  })

  it.each(['END NOTE', 'End Note', 'end\tnote', 'end  note', 'END \t NOTE', 'ENDNOTE', 'EndNote'])('ends a note of several lines at "%s", and reads the line after it', (end) => {
    const small = noteTo(one, 'end note')
    expect(noteTo(one, end)).toEqual(small)
    expect(small.leftOut).not.toHaveProperty('notRead')
  })

  it('reads a note of several lines that begins and ends in capitals as one note: no line of it draws', () => {
    const lines = (word: string, of: string, end: string) => withLines(one, `${word} ${of} ${one.at}`, one.after, 'Mind the dust', end)
    const small = lines('note', 'left of', 'end note')
    expect(lines('NOTE', 'LEFT OF', 'END NOTE')).toEqual(small)
    expect(lines('Note', 'Left Of', 'End Note')).toEqual(small)
    expect(small.leftOut).not.toHaveProperty('notRead')
  })

  it('does not end a note at its end word where more words follow on the line: the note runs on', () => {
    expect(noteTo(one, 'end note now')).toEqual(noteTo(one, 'and more dust'))
    expect(noteTo(one, 'END NOTE now')).toEqual(noteTo(one, 'and more dust'))
  })

  it('leaves a line of the preprocessor inside a note out of the note and counts it, and still ends the note at its end word', () => {
    const made = withLines(one, `note left of ${one.at}`, 'Mind the dust', '!include /opt/mill/more.puml', '!if (DUSTY)', 'END NOTE')
    expect(made.leftOut).toEqual({ ...noteTo(one, 'end note').leftOut, preprocessor: 2 })
    expect({ ...made, leftOut: {} }).toEqual({ ...noteTo(one, 'end note'), leftOut: {} })
  })
})

describe('a name that is written as the word of a note is', () => {
  it('stays the name of a class where no word of a note follows it', () => {
    const made = read('class Note', 'class Ledger', 'Note --> Ledger : lies in', 'Note "1" --> "9" Ledger : pinned to', 'NOTE <|-- Ledger')
    expect(made).toEqual({ shapes: ['Note', 'Ledger', 'NOTE'], connectors: ['lies in', 'pinned to', ''], leftOut: {} })
  })

  it('stays the name of a participant that sends a message', () => {
    const made = read('Note -> Press: Reads itself', 'Press --> Note: Proof pulled')
    expect(made).toEqual({ cast: ['Note', 'Press'], told: ['message: Reads itself', 'message: Proof pulled'], leftOut: {} })
  })

  it('is no note where free words follow it: the line is not read and the lines after it are', () => {
    expect(read('class Ledger', 'class Clerk', 'Note the dust on the shelf', 'Clerk --> Ledger : keeps')).toEqual({ shapes: ['Ledger', 'Clerk'], connectors: ['keeps'], leftOut: { notRead: 1 } })
    expect(read('Typesetter -> Press: Lock the forme', 'NOTE', 'Press --> Typesetter: Proof pulled')).toEqual({
      cast: ['Typesetter', 'Press'],
      told: ['message: Lock the forme', 'message: Proof pulled'],
      leftOut: { notRead: 1 },
    })
  })
})

describe('a note of a PlantUML drawing that goes by a name', () => {
  it.each([
    ['NOTE "Mind the dust" AS Slip', 'note "Mind the dust" as Slip'],
    ['Note "Mind the dust" As Slip', 'note "Mind the dust" as Slip'],
    ['NOTE AS Slip\nMind the dust\nEND NOTE', 'note as Slip\nMind the dust\nend note'],
  ])('reads "%s" as the same note in small letters: a link to its name draws nothing', (capitals, small) => {
    const lines = (note: string) => read('class Ledger', 'class Clerk', ...note.split('\n'), 'Slip .. Ledger', 'Clerk --> Ledger : keeps')
    expect(lines(capitals)).toEqual(lines(small))
    expect(lines(small)).toEqual({ shapes: ['Ledger', 'Clerk'], connectors: ['keeps'], leftOut: { notes: 1 } })
  })
})

describe('a note of a PlantUML sequence diagram that is written in capitals', () => {
  it.each(['NOTE', 'HNOTE', 'RNote'])('tells a %s with its words at the participants that it names, each by its own capitals', (word) => {
    const made = read('Typesetter -> Press: Lock the forme', `${word} OVER Press, Typesetter: Both hands`, `/ ${word} Right: Ink is low`, `${word} ACROSS`, 'Still warm', `END ${word}`, 'Press --> Typesetter: Proof pulled')
    expect(made).toEqual({
      cast: ['Typesetter', 'Press'],
      told: ['message: Lock the forme', 'note: Both hands', 'note: Ink is low', 'note: Still warm', 'message: Proof pulled'],
      leftOut: {},
    })
  })

  it.each(['hnote', 'rnote', 'HNOTE'])('reads a %s of several lines as one note where a line of it is written as a shape of a drawing is', (word) => {
    const made = read('Typesetter -> Press: Lock the forme', `${word} over Press`, 'class Forme', '[Binder] --> Press', `end ${word}`, 'Press --> Typesetter: Proof pulled')
    expect(made).toEqual({
      cast: ['Typesetter', 'Press'],
      told: ['message: Lock the forme', 'note: class Forme\n[Binder] --> Press', 'message: Proof pulled'],
      leftOut: {},
    })
  })
})

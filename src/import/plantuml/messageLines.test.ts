import { describe, expect, it } from 'vitest'
import type { Tally } from '../leftOut'
import type { Refused } from '../result'
import type { Sequence } from '../sequence/sequenceRead'
import { messageReader } from './messageLines'

type Read = Sequence & { leftOut: Record<string, number> }

/** What the walk makes of these lines: the sequence with what it counted, or its refusal. */
function read(...lines: string[]): Read | { refused: Refused } {
  const tally: Tally = new Map()
  const reader = messageReader(tally)
  for (const line of lines) reader.take(line)
  const end = reader.end()
  return 'kind' in end ? { refused: end } : { ...end, leftOut: Object.fromEntries(tally) }
}

/** The sequence of these lines. It throws where they are refused. */
function sequenceOf(...lines: string[]): Read {
  const made = read(...lines)
  if ('refused' in made) throw new Error(`refused: ${JSON.stringify(made.refused)}`)
  return made
}

const labels = (made: Read): string[] => made.participants.map((one) => one.label)
/** The messages as sender, receiver and words, with a mark where the line is dotted. */
const messages = (made: Read): string[] =>
  made.events.flatMap((event) => (event.kind === 'message' ? [`${event.from}>${event.to}${event.dotted ? ' dotted' : ''}${event.words === '' ? '' : `: ${event.words}`}`] : []))
/** The events that are no message, each by its kind. */
const others = (made: Read): string[] => made.events.filter((event) => event.kind !== 'message').map((event) => event.kind)

describe('the lines of a PlantUML sequence diagram, as the walk reads them', () => {
  it('reads a message with one dash as a solid line and its answer with two dashes as a dotted one, in the order of the lines', () => {
    const made = sequenceOf('Porter -> Cellar: Fetch the crate', 'Cellar --> Porter: Crate is up')
    expect(made.participants).toEqual([{ label: 'Porter' }, { label: 'Cellar' }])
    expect(made.events).toEqual([
      { kind: 'message', from: 0, to: 1, words: 'Fetch the crate' },
      { kind: 'message', from: 1, to: 0, words: 'Crate is up', dotted: true },
    ])
    expect(made.groups).toEqual([])
    expect(made.leftOut).toEqual({})
  })

  it('declares a participant by each of its eight words: an actor is a person, and each of the six others a box that counts as another shape', () => {
    const words = ['participant', 'actor', 'boundary', 'control', 'entity', 'database', 'collections', 'queue']
    const made = sequenceOf(...words.map((word, at) => `${word} Stall${at}`), 'Stall0 -> Stall7')
    expect(made.participants).toEqual(words.map((word, at) => ({ label: `Stall${at}`, ...(word === 'actor' && { person: true }) })))
    expect(made.leftOut).toEqual({ otherShapes: 6 })
  })

  it('shows the name in quotes of a participant with a second name, the first where neither or both stand in quotes, and knows it by both', () => {
    const made = sequenceOf(
      'participant "Night desk" as Desk',
      'participant Vault as "Strong room"',
      'participant Gate as Door',
      'participant "Front hall" as "Lobby"',
      'Desk -> Vault',
      '"Night desk" -> "Strong room"',
      'Door -> Gate',
      'Lobby -> "Front hall"',
    )
    expect(labels(made)).toEqual(['Night desk', 'Strong room', 'Gate', 'Front hall'])
    expect(messages(made)).toEqual(['0>1', '0>1', '2>2', '3>3'])
  })

  it('counts the order, the colour and the stereotype of a declared participant as one style, and passes a description over several lines over', () => {
    const made = sequenceOf('participant Till order 30 #gold <<cash>>', 'participant Bell [', '=Brass', 'Till -> Bell: Not a message', ']', 'Till -> Bell: Ring')
    expect(labels(made)).toEqual(['Till', 'Bell'])
    expect(messages(made)).toEqual(['0>1: Ring'])
    expect(made.leftOut).toEqual({ styles: 1, notRead: 1 })
  })

  it('lets a participant stand where the lines first name it, and a later line that declares it say that it is a person', () => {
    const made = sequenceOf('Usher -> Guest: Welcome', 'actor Guest', 'participant Usher')
    expect(made.participants).toEqual([{ label: 'Usher' }, { label: 'Guest', person: true }])
  })

  it('takes the name at the right as the sender of an arrow that points left, and the name at the left where the arrow points both ways', () => {
    const made = sequenceOf('Kiln <- Yard: Dry bricks', 'Kiln <-- Yard', 'Kiln <-> Yard')
    expect(labels(made)).toEqual(['Kiln', 'Yard'])
    expect(messages(made)).toEqual(['1>0: Dry bricks', '1>0 dotted', '0>1'])
    expect(made.leftOut).toEqual({ arrowKinds: 1 })
  })

  it('reads a message whose arrow has another head and counts the kind of the head: a half head, a cross, a ring, a thin head', () => {
    const made = sequenceOf('Kiln -\\ Yard', 'Kiln \\\\- Yard', 'Kiln //-- Yard', 'Kiln ->x Yard', 'Kiln o-> Yard', 'Kiln ->> Yard', 'Kiln x<- Yard')
    expect(messages(made)).toEqual(['0>1', '1>0', '1>0 dotted', '0>1', '0>1', '0>1', '1>0'])
    expect(made.leftOut).toEqual({ arrowKinds: 7 })
  })

  it('counts a colour inside an arrow as a style: the dashes on both sides of it are those of the line', () => {
    const made = sequenceOf('Kiln -[#red]> Yard: Fire', 'Yard -[#0000FF]-> Kiln: Ash')
    expect(messages(made)).toEqual(['0>1: Fire', '1>0 dotted: Ash'])
    expect(made.leftOut).toEqual({ styles: 2 })
  })

  it('counts an arrow from or to the edge of the diagram as a line that is not read: it makes no participant', () => {
    const made = sequenceOf('[-> Lift: Call', 'Lift ->]: Leave', '?-> Lift', 'Lift ->?', '[o-> Lift', 'Lift -> Lobby')
    expect(labels(made)).toEqual(['Lift', 'Lobby'])
    expect(messages(made)).toEqual(['0>1'])
    expect(made.leftOut).toEqual({ notRead: 5 })
  })

  it('reads an arrow inside a name in quotes as letters of that name', () => {
    const made = sequenceOf('"Up -> down" -> Lift: Ring', 'Lift --> "Up -> down"')
    expect(labels(made)).toEqual(['Up -> down', 'Lift'])
    expect(messages(made)).toEqual(['0>1: Ring', '1>0 dotted'])
  })

  it('makes a message of a participant to itself an event with one participant', () => {
    expect(messages(sequenceOf('Clerk -> Clerk: Count again'))).toEqual(['0>0: Count again'])
  })

  it('reads a message inside blocks where it stands, and hands on the head of each block and of each further branch with its words', () => {
    const made = sequenceOf(
      'Baker -> Oven: Heat',
      'alt hot enough',
      'Baker -> Oven: Load',
      'else too cold',
      'Baker -> Oven: Wait',
      'end',
      'loop each tray',
      'opt glazed',
      'Oven --> Baker: Done',
      'end',
      'end',
      ...['par', 'break', 'critical', 'group Night shift'].flatMap((head) => [head, 'end']),
    )
    expect(messages(made)).toEqual(['0>1: Heat', '0>1: Load', '0>1: Wait', '1>0 dotted: Done'])
    expect(made.events.flatMap((event) => (event.kind === 'block' ? [`${event.head}: ${event.words}`] : []))).toEqual([
      'alt: hot enough',
      'else: too cold',
      'loop: each tray',
      'opt: glazed',
      'par: ',
      'break: ',
      'critical: ',
      'group: Night shift',
    ])
    expect(made.leftOut).toEqual({})
  })

  it('counts a branch and an end that no block is open for as lines that are not read', () => {
    expect(sequenceOf('else never', 'end', 'end box', 'Baker -> Oven').leftOut).toEqual({ notRead: 3 })
  })

  it('hands on a divider with its title', () => {
    const made = sequenceOf('Baker -> Oven', '== Evening ==', '==Night', '==')
    expect(made.events.slice(1)).toEqual([
      { kind: 'divider', words: 'Evening' },
      { kind: 'divider', words: 'Night' },
      { kind: 'divider', words: '' },
    ])
  })

  it('hands a note on once in each of its spellings, with its lines to its end, and reads no line of it as a message', () => {
    const made = sequenceOf(
      'Baker -> Oven: Heat',
      'note left: Mind the step',
      'note over Baker, Oven',
      'Baker -> Oven: Not a message',
      'end note',
      'hnote over Baker',
      'Baker -> Oven: Nor this',
      'endhnote',
      'rnote over "Oven: left"',
      'end rnote',
      '/ note right of Oven: Warm',
      'note across: Closed on Sunday',
    )
    expect(messages(made)).toEqual(['0>1: Heat'])
    expect(labels(made)).toEqual(['Baker', 'Oven', 'Oven: left'])
    expect(others(made)).toEqual(Array.from({ length: 6 }, () => 'note'))
    expect(made.leftOut).toEqual({})
  })

  it('counts an activation by its word, by the mark after a receiver and by the word that switches them on, and the numbering once for each of its lines', () => {
    const made = sequenceOf('activate Oven', 'deactivate Oven', 'Baker -> Oven ++ : Fire', 'Oven --> Baker -- : Out', 'Baker -> Oven --++ #gold: Again', 'autoactivate on', 'autonumber 10 5', 'autonumber stop')
    expect(labels(made)).toEqual(['Oven', 'Baker'])
    expect(messages(made)).toEqual(['1>0: Fire', '0>1 dotted: Out', '1>0: Again'])
    expect(made.leftOut).toEqual({ activations: 4, numbering: 2, styles: 1 })
  })

  it('hands on a participant that is created and one that is destroyed, by the word and by the mark after a receiver', () => {
    const made = sequenceOf('create Tray', 'Baker -> Tray: New', 'create database Larder', 'Baker -> Rack ** : Build', 'destroy Tray', 'Baker -> Rack !! : Scrap')
    expect(labels(made)).toEqual(['Tray', 'Baker', 'Larder', 'Rack'])
    expect(made.events).toEqual([
      { kind: 'created', participant: 0 },
      { kind: 'message', from: 1, to: 0, words: 'New' },
      { kind: 'created', participant: 2 },
      { kind: 'created', participant: 3 },
      { kind: 'message', from: 1, to: 3, words: 'Build' },
      { kind: 'destroyed', participant: 0 },
      { kind: 'message', from: 1, to: 3, words: 'Scrap' },
      { kind: 'destroyed', participant: 3 },
    ])
    expect(made.leftOut).toEqual({ otherShapes: 1 })
  })

  it('makes a box around participants a group of those that are first named inside it, one box at a time', () => {
    const made = sequenceOf('box "Back room" #LightBlue', 'participant Mixer', 'box Inner', 'Mixer -> Sink', 'end box', 'participant Counter', 'box Front', 'actor Guest')
    expect(made.groups).toEqual([{ label: 'Back room' }, { label: 'Front' }])
    expect(made.participants).toEqual([{ label: 'Mixer', group: 0 }, { label: 'Sink', group: 0 }, { label: 'Counter' }, { label: 'Guest', person: true, group: 1 }])
    expect(made.leftOut).toEqual({ styles: 1, notRead: 1 })
  })

  it('counts a reference, a return, a delay and a space as lines that are not read, and passes the lines of the looks over with no count', () => {
    const made = sequenceOf(
      'Baker -> Oven',
      'ref over Baker, Oven : Opening',
      'ref over Baker',
      'Baker -> Oven: Not a message',
      'end ref',
      'return ready',
      '...',
      '... five minutes later ...',
      '|||',
      '||45||',
      'mainframe Bakery',
      'newpage',
      'newpage Second sheet',
      'title Morning',
      'hide footbox',
      'skinparam sequence {',
      'ArrowColor red',
      '}',
    )
    expect(messages(made)).toEqual(['0>1'])
    expect(made.leftOut).toEqual({ notRead: 7 })
  })

  it('ends a note that never closes with the block: the lines after it are counted as one line that is not read', () => {
    const made = sequenceOf('Baker -> Oven: Heat', 'note over Baker', 'Baker -> Oven: Lost')
    expect(messages(made)).toEqual(['0>1: Heat'])
    expect(made.leftOut).toEqual({ notes: 1, notRead: 1 })
  })

  it('reads the messages after a box that never closes', () => {
    const made = sequenceOf('box Back', 'Baker -> Oven: Heat')
    expect(messages(made)).toEqual(['0>1: Heat'])
    expect(made.groups).toEqual([{ label: 'Back' }])
    expect(made.leftOut).toEqual({})
  })

  it('counts each line of the preprocessor once and opens no file that one names', () => {
    const made = sequenceOf('Clerk -> Desk: Sign', '!include /opt/parts/desk.puml', '!pragma teoz true', '!$late = 4', '!procedure $stamp()', 'Clerk -> Desk: Inside', '!endprocedure', 'Desk --> Clerk')
    expect(messages(made)).toEqual(['0>1: Sign', '1>0 dotted'])
    expect(made.leftOut).toEqual({ preprocessor: 6 })
  })

  it('passes a comment over, on one line and over several', () => {
    const made = sequenceOf("' Clerk -> Desk: Hidden", "/' Clerk -> Desk", 'Clerk -> Desk: Hidden too', "'/", "/' on one line '/", 'Clerk -> Desk')
    expect(messages(made)).toEqual(['0>1'])
    expect(made.leftOut).toEqual({})
  })

  it('refuses lines that hold no message as a sequence diagram with no message, and as drawn with included files where a line names one', () => {
    expect(read('participant Clerk', 'activate Clerk', '== Later ==')).toEqual({ refused: { kind: 'own', key: 'sequence' } })
    expect(read()).toEqual({ refused: { kind: 'own', key: 'sequence' } })
    expect(read('!include /opt/parts/desk.puml', 'participant Clerk')).toEqual({ refused: { kind: 'own', key: 'macros' } })
  })

  it('says how many participants and pairs the lines so far name', () => {
    const reader = messageReader(new Map())
    for (const line of ['Clerk -> Desk', 'Desk --> Clerk', 'Clerk -> Desk', 'Clerk -> Clerk', 'actor Guest']) reader.take(line)
    expect(reader.drawn()).toEqual({ shapes: 3, connectors: 2 })
  })

  it('keeps a word of the grammar as a name where its line reads as a message', () => {
    const made = sequenceOf('actor -> queue: Next', 'end -> box')
    expect(labels(made)).toEqual(['actor', 'queue', 'end', 'box'])
    expect(messages(made)).toEqual(['0>1: Next', '2>3'])
  })
})

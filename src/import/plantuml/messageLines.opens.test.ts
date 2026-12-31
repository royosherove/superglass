import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import { AS_ARRANGED } from '../clearer'
import { readByRow, roadOf } from '../door'
import { laidOut } from '../laid'
import type { Tally } from '../leftOut'
import type { Imported, ReadOptions } from '../result'
import { openedSays, refusedSays } from '../words'
import { plantuml } from './format'
import { importer } from './index'
import { blockReader } from './read'
import { diagramOf, drawnOf, fileOf, refusalOf, sequenceOf, walked } from './testing/text'

type Opened = Extract<Imported, { doc: ArchDocument }>

/** What the reader makes of a file that it opens. It throws where the file is refused. */
async function opened(bytes: Uint8Array, name = 'rounds.puml', options?: ReadOptions): Promise<Opened> {
  const read = await importer.read(bytes, name, options)
  if ('refused' in read) throw new Error(`refused: ${JSON.stringify(read.refused)}`)
  return read
}

const steps = (made: Opened): unknown => made.doc.factory?.scenarios?.[0]?.steps
/** A diagram without its id, which is dealt anew at each reading. */
const withoutId = (doc: ArchDocument): ArchDocument => ({ ...doc, id: '' })

const ROUNDS = ['Porter -> Cellar: Fetch the crate', 'Cellar --> Porter: Crate is up']

describe('a PlantUML sequence diagram, as the reader opens it', () => {
  it('opens a message and its answer as two boxes in the order of the file, two connectors of which the second is dashed, and a story of two steps', async () => {
    const made = await opened(diagramOf(...ROUNDS))
    expect(made.counts).toEqual({ parts: 1, shapes: 2, connectors: 2 })
    expect(Object.values(made.doc.nodes).map((node) => [node.kind, node.label])).toEqual([
      ['box', 'Porter'],
      ['box', 'Cellar'],
    ])
    expect(Object.values(made.doc.edges).map((edge) => [edge.label, edge.style.dash])).toEqual([
      ['Fetch the crate', 'solid'],
      ['Crate is up', 'dashed'],
    ])
    expect(made.storySteps).toBe(2)
    expect(steps(made)).toEqual([
      { id: 'st1', hops: [{ edge: 'e1' }], say: 'Porter to Cellar: Fetch the crate' },
      { id: 'st2', hops: [{ edge: 'e2' }], say: 'Cellar to Porter: Crate is up' },
    ])
    expect(openedSays(plantuml, 'rounds.puml', made, importer)).toBe(
      'Opened “rounds.puml” as a new diagram, laid out by Superglass in its own colours. Its 2 steps are a story: press Play to walk them, and open Story to read their words. The PlantUML file stays as it is.',
    )
  })

  it('opens one plain arrow between two bare names as a sequence diagram, and the same arrow beside a declared shape as a plain drawing', async () => {
    expect((await opened(diagramOf('a -> b : asks'))).storySteps).toBe(1)
    const plain = await opened(diagramOf('a -> b : asks', 'component c'))
    expect(plain.storySteps).toBeUndefined()
    expect(plain.counts).toEqual({ parts: 1, shapes: 3, connectors: 1 })
  })

  it('opens a file of an actor, a component and arrows as the reader of blocks alone draws it: no line of it is walked a second time', async () => {
    const lines = ['actor Guest', 'database Ledger', 'Guest -> Ledger: Sign in', 'Ledger --> Guest: Signed', 'component Shed']
    const tally: Tally = new Map()
    const reader = blockReader(tally)
    for (const line of lines) expect(reader.take(line)).toBeUndefined()
    const drawn = reader.end(false)
    if ('kind' in drawn) throw new Error(`refused: ${drawn.kind}`)
    expect(drawnOf(diagramOf(...lines))).toEqual(drawn)
    const laid = laidOut('rounds.puml', drawn)
    if ('refused' in laid) throw new Error(`refused: ${laid.refused.kind}`)
    const made = await opened(diagramOf(...lines))
    expect(withoutId(made.doc)).toEqual(withoutId(laid.doc))
    expect(made.storySteps).toBeUndefined()
    expect(Object.values(made.doc.nodes).map((node) => node.kind)).toEqual(['person', 'cylinder', 'box'])
  })

  it('refuses a sequence block that holds no message in its own words, and one that draws with an included file as that', async () => {
    const none = await importer.read(diagramOf('participant Clerk', 'activate Clerk'), 'rounds.puml')
    if (!('refused' in none)) throw new Error('opened')
    expect(none.refused).toEqual({ kind: 'own', key: 'sequence' })
    expect(refusedSays(plantuml, { name: 'rounds.puml', bytes: 40 }, none.refused, 'opened', importer)).toBe('“rounds.puml” is a PlantUML sequence diagram that holds no message, so nothing was opened.')
    expect(refusalOf(diagramOf('!include /opt/parts/desk.puml', 'participant Clerk'))).toEqual({ kind: 'own', key: 'macros' })
  })

  it('counts on the second pass alone: a line of the preprocessor once, and each block once whatever its branches', async () => {
    const file = diagramOf(
      '!pragma teoz true',
      'participant Baker',
      'database Oven',
      'Baker -> Oven: Heat',
      'alt hot enough',
      'Baker -> Oven: Load',
      'else too cold',
      'Baker -> Oven: Wait',
      'end',
      '== Evening ==',
      'note over Baker: Tired',
      'activate Oven',
      'autonumber',
      'create Tray',
      'Baker -> Tray: New',
      'destroy Tray',
      'box Back',
      'end box',
      'return done',
    )
    expect(sequenceOf(file).leftOut).toEqual({ preprocessor: 1, otherShapes: 1, activations: 1, numbering: 1, notRead: 1 })
    const made = await opened(file)
    expect(made.leftOut).toEqual(
      ['otherShapes', 'notRead', 'preprocessor', 'activations', 'numbering', 'blocks', 'created', 'destroyed', 'groups'].map((kind) => ({ kind, count: 1 })),
    )
    expect(openedSays(plantuml, 'rounds.puml', made, importer)).toBe(
      'Opened “rounds.puml” as a new diagram, laid out by Superglass in its own colours. Its 8 steps are a story: press Play to walk them, and open Story to read their words. Left out: 1 other shape, now a plain box; 1 other thing that was not read; 1 line of the preprocessor, not run; 1 activation; the numbers of the messages; 1 block, read as one run of messages; 1 participant that is created on the way, drawn from the start; 1 participant that is destroyed on the way, drawn to the end; 1 group of participants. The PlantUML file stays as it is.',
    )
  })

  it('begins the second pass clean: a procedure that never ends for the reader of blocks is counted anew, and the message before it is read', () => {
    const { sequence, leftOut } = sequenceOf(diagramOf('Clerk -> Desk: Sign', '!procedure $stamp()', 'Desk --> Clerk: Signed'))
    expect(sequence.events).toEqual([{ kind: 'message', from: 0, to: 1, words: 'Sign' }])
    expect(leftOut).toEqual({ preprocessor: 2, notRead: 1 })
  })

  it('says how many diagrams a file of two blocks holds, and which was read where the second block alone is one', async () => {
    const first = await opened(fileOf('@startuml', ...ROUNDS, '@enduml', '@startuml', 'component a', '@enduml'))
    expect(first).toMatchObject({ counts: { parts: 2, shapes: 2, connectors: 2 }, storySteps: 2 })
    expect(first.part).toBeUndefined()
    const second = await opened(fileOf('@startmindmap', '* root', '@endmindmap', '@startuml', ...ROUNDS, '@enduml'))
    expect(second).toMatchObject({ counts: { parts: 2, shapes: 2, connectors: 2 }, part: 2, storySteps: 2 })
    expect(openedSays(plantuml, 'rounds.puml', second, importer)).toBe(
      'Opened diagram 2 of 2 of “rounds.puml” as a new diagram, laid out by Superglass in its own colours. Its 2 steps are a story: press Play to walk them, and open Story to read their words. The other diagram was not opened. The PlantUML file stays as it is.',
    )
  })

  it('opens a file with no line that begins a block as one sequence diagram', async () => {
    expect(await opened(fileOf(...ROUNDS))).toMatchObject({ counts: { parts: 1, shapes: 2, connectors: 2 }, storySteps: 2 })
  })

  it('goes by the door that the command and the tool of an agent share: the same diagram, the line of the story and its key', async () => {
    const bytes = diagramOf('participant Nurse', 'Nurse -> Ward: Zinnia', 'Ward --> Nurse: Quince', 'Nurse -> Store: Yarrow')
    const road = roadOf(bytes, bytes.length, 'rounds.puml')
    if (road.to !== 'reader' || !road.format.load) throw new Error(`no reader: ${road.to}`)
    expect(road.format).toBe(plantuml)
    const read = await readByRow(road.format, road.format.load, bytes, 'rounds.puml', 'rounds.puml')
    if ('refused' in read) throw new Error(read.refused)
    expect(withoutId(read.doc)).toEqual(withoutId((await opened(bytes, 'rounds.puml', AS_ARRANGED)).doc))
    expect(read.lines).toEqual(['Read “rounds.puml”: 1 diagram, 3 shapes, 3 connectors.', 'Its 3 steps are a story.'])
    expect(read.json).toMatchObject({ format: plantuml.word, parts: [{ number: 1, shapes: 3, connectors: 3 }], partsNotRead: 0, story: { steps: 3 }, leftOut: [] })
  })

  it('tells the listener how far the reading of a sequence is, never further than the file is long, and the counts of the sequence at its end', async () => {
    const bytes = diagramOf('participant Clerk', ...Array.from({ length: 1_200 }, (_, at) => (at % 2 === 0 ? 'Clerk -> Desk' : 'Desk --> Clerk')))
    const told: Array<{ read: number; of: number; shapes: number; connectors: number }> = []
    await importer.read(bytes, 'rounds.puml', { progress: (at) => void told.push({ ...at }) })
    expect(told.every((at) => at.read <= bytes.length && at.of === bytes.length)).toBe(true)
    expect(told.map((at) => at.read)).toEqual([...told.map((at) => at.read)].sort((a, b) => a - b))
    expect(told.length).toBeGreaterThan(2)
    expect(told.at(-1)).toEqual({ read: bytes.length, of: bytes.length, shapes: 2, connectors: 2 })
  })

  it('walks a block that a line of the six words tells as a sequence from its first line, whatever arrow stands before that line', () => {
    const { sequence, leftOut } = sequenceOf(diagramOf('Clerk <-> Desk: Talk', 'Clerk -> Desk: Sign', 'participant Desk'))
    expect(sequence.participants).toEqual([{ label: 'Clerk' }, { label: 'Desk' }])
    expect(leftOut).toEqual({ arrowKinds: 1 })
    expect(walked(diagramOf('component Shed', 'Clerk -> Desk: Sign'))).toHaveProperty('drawn')
  })
})

import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import type { Imported } from '../result'
import { SEQUENCE_LIMITS } from '../sequence/sequenceLimits'
import { refusedSays } from '../words'
import { plantuml } from './format'
import { importer } from './index'
import { diagramOf, drawnOf, fileOf, refusalOf, sequenceOf } from './testing/text'

type Opened = Extract<Imported, { doc: ArchDocument }>

/** What the reader makes of a file that it opens. It throws where the file is refused. */
async function opened(bytes: Uint8Array): Promise<Opened> {
  const read = await importer.read(bytes, 'till.puml')
  if ('refused' in read) throw new Error(`refused: ${JSON.stringify(read.refused)}`)
  return read
}

/** The shapes of a diagram that was opened, in their order: the kind and the name of each. */
const shapes = (made: Opened): unknown => Object.values(made.doc.nodes).map((node) => [node.kind, node.label])

/** That many messages, to and fro between two names. */
const toAndFro = (messages: number): string[] => Array.from({ length: messages }, (_, at) => (at % 2 === 0 ? `Buyer -> Till: Pay ${at}` : `Till --> Buyer: Paid ${at}`))

const MIXED = { kind: 'own', key: 'mixed' }

describe('which PlantUML blocks are a sequence diagram', () => {
  it('opens a file that declares an actor and no participant with its story: a person first, then the box that a message names', async () => {
    const made = await opened(diagramOf('actor Buyer', 'Buyer -> Till: Pay', 'Till --> Buyer: Receipt'))
    expect(shapes(made)).toEqual([
      ['person', 'Buyer'],
      ['box', 'Till'],
    ])
    expect(made.counts).toEqual({ parts: 1, shapes: 2, connectors: 2 })
    expect(made.storySteps).toBe(2)
  })

  it('opens a file that declares a database alone with its story: a plain box that takes part in a run, counted as another shape, in the order of the file', async () => {
    const file = diagramOf('database Ledger', 'Clerk -> Ledger: Write', 'Ledger --> Clerk: Written')
    const made = await opened(file)
    expect(shapes(made)).toEqual([
      ['box', 'Ledger'],
      ['box', 'Clerk'],
    ])
    expect(made.counts).toEqual({ parts: 1, shapes: 2, connectors: 2 })
    expect(made.storySteps).toBe(2)
    expect(sequenceOf(file).leftOut).toEqual({ otherShapes: 1 })
  })

  it('opens a file that declares a boundary, a control and an entity alone with its story: three plain boxes, counted as other shapes', async () => {
    const file = diagramOf('boundary Gate', 'control Sorter', 'entity Parcel', 'Gate -> Sorter: Hand over', 'Sorter -> Parcel: Label')
    const made = await opened(file)
    expect(shapes(made)).toEqual([
      ['box', 'Gate'],
      ['box', 'Sorter'],
      ['box', 'Parcel'],
    ])
    expect(made.counts).toEqual({ parts: 1, shapes: 3, connectors: 2 })
    expect(made.storySteps).toBe(2)
    expect(sequenceOf(file).leftOut).toEqual({ otherShapes: 3 })
  })

  it('opens a file whose arrows all have a doubled head, and one with a lost message, with its story', async () => {
    const doubled = await opened(diagramOf('Porter ->> Cellar: Fetch', 'Cellar -->> Porter: Up'))
    expect(doubled.counts).toEqual({ parts: 1, shapes: 2, connectors: 2 })
    expect(doubled.storySteps).toBe(2)
    const lost = await opened(diagramOf('Porter -> Cellar: Fetch', 'Cellar ->x Porter: Dropped'))
    expect(lost.counts).toEqual({ parts: 1, shapes: 2, connectors: 2 })
    expect(lost.storySteps).toBe(2)
  })

  it('opens a message that activates its receiver as a step, and counts the line of the return as not read', async () => {
    const file = diagramOf('Buyer -> Till ++: Pay', 'return Receipt')
    const made = await opened(file)
    expect(made.counts).toEqual({ parts: 1, shapes: 2, connectors: 1 })
    expect(made.storySteps).toBe(1)
    expect(sequenceOf(file).leftOut).toEqual({ activations: 1, notRead: 1 })
  })

  it.each([
    ['alone', [], 0],
    ['with a title, a look and a note, which is a step of the story', ['title Till', 'note over Buyer: Counts the change', 'hide footbox'], 1],
    ['with a message of a participant to itself and a delay', ['Till -> Till: Count', '...'], 1],
  ])('opens more messages than a drawing holds connectors, %s: one connector for each pair, the first steps told and the rest counted', async (_, lines, more) => {
    for (const messages of [SEQUENCE_LIMITS.drawnOfEach + 1, 49_000]) {
      const made = await opened(diagramOf(...lines, ...toAndFro(messages)))
      expect(made.counts).toEqual({ parts: 1, shapes: 2, connectors: 2 })
      expect(made.storySteps).toBe(FACTORY_LIMITS.steps)
      expect(made.leftOut.find(({ kind }) => kind === 'untold')?.count).toBe(messages + more - FACTORY_LIMITS.steps)
    }
  })

  it('refuses a file of more messages than it reads lines by the bound of the lines', () => {
    expect(refusalOf(fileOf(...Array.from({ length: 100_000 }, () => 'Buyer->Till')))).toEqual({ kind: 'own', key: 'lines' })
  })

  it.each([
    ['a class diagram with a divider', ['class Crate', 'class Pallet', 'Crate --> Pallet', '== Later ==']],
    ['a class diagram with a participant before it', ['participant Crate', 'class Crate', 'class Pallet', 'Crate --> Pallet']],
    ['a component diagram with a line of numbering', ['component Shop', 'component Till', 'Shop --> Till', 'autonumber']],
    ['a component diagram in brackets with an activation', ['[Shop] --> [Till]', 'activate Shop']],
    ['a state diagram with a divider', ['[*] --> Idle', 'Idle --> Busy', '== Later ==', 'Busy --> [*]']],
    ['more classes than a drawing holds, with a divider and an arrow', [...Array.from({ length: 1_001 }, (_, at) => `class Crate${at}`), '== Later ==', 'Crate0 -> Crate1']],
  ])('refuses %s as a file that mixes two kinds of diagram, by a sentence with no word of the file', (_, lines) => {
    const refused = refusalOf(diagramOf(...lines))
    expect(refused).toEqual(MIXED)
    expect(refusedSays(plantuml, { name: 'till.puml', bytes: 40 }, refused as never, 'opened', importer)).toBe(
      '“till.puml” holds lines of a sequence diagram among those of another kind of diagram, so nothing was opened.',
    )
  })

  it('refuses an activity diagram with a line of a participant as an activity diagram', () => {
    expect(refusalOf(diagramOf('participant Clerk', 'start', ':Sign;', 'stop'))).toEqual({ kind: 'own', key: 'activity' })
  })

  it.each([
    ['a component', ['component Shop', 'Shop -> Till: Pay']],
    ['a use case', ['actor Buyer', 'usecase Pay', 'Buyer -> Pay']],
    ['a class by an arrow of a class diagram', ['Crate --|> Box', 'Box -> Shelf']],
    ['a database with braces', ['database Ledger {', '}', 'Clerk -> Ledger: Write']],
  ])('opens a file that declares %s as a plain drawing, with no story', (_, lines) => {
    expect(drawnOf(diagramOf(...lines)).connectors.length).toBeGreaterThan(0)
  })

  it('still opens a sequence diagram that a word tells on sight where a later arrow is none of a plain message, and where a name is in quotes', () => {
    const { sequence } = sequenceOf(diagramOf('participant Clerk', 'Clerk <-> Desk: Talk', '"Front Desk" -> Clerk: Ring', 'Clerk -[#red]> Desk: Stamp'))
    expect(sequence.events.filter((event) => event.kind === 'message')).toHaveLength(3)
  })
})

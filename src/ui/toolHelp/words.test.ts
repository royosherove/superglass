import { describe, expect, it } from 'vitest'
import { conceptLook, KINDS } from '../../model/defaults'
import { goesWithKind } from '../../model/goesWith'
import { asSentence, kindSentence } from '../../model/shapeWords'
import type { Made } from '../../model/shapeWords'
import { BASIC_SHAPES, basicEntries, factoryFamilies, familyEntries } from '../rail/families'
import { helpWords, withSentence } from './words'
import type { HelpGroup } from './words'

/** One shape a button of the rail can add, as the rail hands it in, with the line the catalogue has for it. */
interface Offered {
  title: string
  made: Made
  line: string
  group: HelpGroup
}

const FAMILIES = factoryFamilies()

/** The rows of the 17 groups, one for each shape of a group, each with the outline its concept is drawn with. */
const FAMILY_ROWS: Offered[] = FAMILIES.flatMap((family) =>
  familyEntries(family).map((entry) => ({
    title: `${family.group}: ${entry.name}`,
    made: { concept: entry.id, kind: entry.kind },
    line: entry.hint,
    group: { name: family.group, count: family.concepts.length },
  })),
)

/** The 15 rows of "Basic shapes": an outline and no concept ("person" is a concept's id too). */
const BASIC_ROWS: Offered[] = basicEntries().map((entry) => ({
  title: `${BASIC_SHAPES}: ${entry.name}`,
  made: { kind: entry.kind },
  line: entry.hint,
  group: { name: BASIC_SHAPES, count: basicEntries().length },
}))

const ROWS = [...FAMILY_ROWS, ...BASIC_ROWS]
const named = (rows: readonly Offered[]): string[] => rows.map((row) => row.title)

describe('what a button that adds a shape says of it', () => {
  it('is asked for one row for each shape of 17 groups and for 15 basic shapes', () => {
    expect([FAMILIES.length, BASIC_ROWS.length]).toEqual([17, 15])
    expect(FAMILY_ROWS).toHaveLength(FAMILIES.reduce((rows, family) => rows + family.concepts.length, 0))
  })

  it.each(ROWS)('names $title and says the catalogue\'s line of it as one sentence', ({ made, line }) => {
    const words = helpWords(made)

    expect(words.name).not.toBe('')
    expect(words.is).toBe(asSentence(line))
    expect(words.is).toMatch(/[.!?…]$/)
  })

  it('says the very sentence of the stage\'s card wherever that card has one', () => {
    for (const { made, title } of ROWS) {
      const onStage = kindSentence(made)
      if (onStage !== '') expect(helpWords(made).is, title).toBe(onStage)
    }
  })

  it('says the catalogue\'s line for a text, a sticky note and a picture, of which the stage\'s card says nothing', () => {
    const silentOnStage = ROWS.filter(({ made }) => kindSentence(made) === '')

    expect(named(silentOnStage)).toEqual(['Basic shapes: Sticky note', 'Basic shapes: Text', 'Basic shapes: Image'])
    expect(helpWords({ kind: 'text' }).is).toBe('Free text on the layer.')
  })

  it('keeps the line\'s own ending where it has one', () => {
    expect(helpWords({ concept: 'source-control', kind: 'box' }).is).toBe('Where the code lives: GitHub, GitLab, Azure DevOps…')
  })

  it('says the same of a concept whether a theme draws it as its outline or as a picture', () => {
    for (const { made, title } of FAMILY_ROWS) {
      const { name, is } = helpWords({ concept: made.concept, kind: 'art' })
      expect({ name, is }, title).toEqual({ name: helpWords(made).name, is: helpWords(made).is })
    }
  })

  it('tells the person of People from the outline of the same id', () => {
    const outline = helpWords({ kind: 'person' })
    const ofPeople = helpWords({ concept: 'person', kind: 'person' })

    expect(outline.is).toBe(asSentence(KINDS.person.hint))
    expect(ofPeople.is).not.toBe(outline.is)
  })
})

describe('what a shape usually goes with', () => {
  const saysWith = ROWS.filter(({ made }) => helpWords(made).with !== undefined)

  it('is said for exactly the kinds that something is offered beside: 92 rows, all in Agents, Harnesses, Workflows, Models, Extensions, Channels, Triggers and Decisions', () => {
    expect(named(saysWith)).toEqual(named(ROWS.filter(({ made }) => goesWithKind(made).some((row) => row.first))))
    expect(saysWith).toHaveLength(92)
    expect(new Set(saysWith.map((row) => row.group.name))).toEqual(new Set(['Agents', 'Workflows', 'Harnesses', 'Models', 'Extensions', 'Channels', 'Triggers', 'Decisions']))
  })

  it('names the five that are offered beside a new shape, in the table\'s order', () => {
    const offered = goesWithKind({ concept: 'ephemeral-agent', kind: 'art' })
      .filter((row) => row.first)
      .map((row) => row.says)

    expect(offered).toHaveLength(5)
    expect(helpWords({ concept: 'ephemeral-agent', kind: 'art' }).with).toBe(`Usually goes with: ${offered.join(', ')}.`)
    expect(helpWords({ concept: 'ephemeral-agent', kind: 'art' }).with).toBe('Usually goes with: Memory, Sandbox, Trigger, Model, Tools.')
  })

  it('is not said of "Agent runtime", which every theme draws as the zone it is, nor of any basic shape', () => {
    const runtime = FAMILIES[0].concepts.find((concept) => concept.id === 'agent-runtime')!

    expect(conceptLook(runtime, 'no-such-theme').kind).toBe('zone')
    expect(helpWords({ concept: 'agent-runtime', kind: 'zone' }).with).toBeUndefined()
    expect(BASIC_ROWS.filter(({ made }) => helpWords(made).with !== undefined)).toEqual([])
  })

  it('is, asked for by itself, the card\'s own line: what the line under an open group\'s tiles says', () => {
    expect(ROWS.map(({ made }) => withSentence(made))).toEqual(ROWS.map(({ made }) => helpWords(made).with))
  })

  it('describes the button by the sentence and that line, and by the sentence alone where there is none', () => {
    const agent = helpWords({ concept: 'ephemeral-agent', kind: 'art' })
    const box = helpWords({ kind: 'roundedBox' })

    expect(agent.about).toBe('Spins up for one task, then goes away. Usually goes with: Memory, Sandbox, Trigger, Model, Tools.')
    expect(box.about).toBe('A step, service or any generic thing.')
  })
})

describe('how a shape is added and where the rest of its group is', () => {
  it.each(ROWS)('says the count of its table for $title', ({ made, group }) => {
    expect(helpWords(made, group).more).toBe(`One of ${group.count} in ${group.name}. Hold or right-click for all.`)
  })

  it('says no group of a shape that is asked about alone', () => {
    expect(helpWords({ kind: 'box' }).more).toBeUndefined()
  })

  it('says a click and then a click on the stage, or a drag, for every shape but a picture', () => {
    const lines = new Set(ROWS.filter(({ made }) => made.kind !== 'image').map(({ made }) => helpWords(made).add))

    expect([...lines]).toEqual(['Click it, then click where it goes, or drag it onto the stage.'])
    expect(helpWords({ kind: 'image' }).add).toBe('Click it to choose a picture from a file.')
  })

  it('says the way by keys in one sentence', () => {
    expect(helpWords({ kind: 'box' }).keys).toBe('With the keyboard on the button: Enter picks the shape up, the Right arrow opens the group.')
  })
})

describe('what the button of a pack says of its pack', () => {
  const C4_PERSON: Made = { concept: 'c4-person', kind: 'person' }
  const C4 = { name: 'C4 model', count: 10, about: 'What the pack says of itself.' }

  it('says the pack\'s own sentence as a line of its own, and to a screen reader after what the shape is', () => {
    const words = helpWords(C4_PERSON, C4)

    expect(words.pack).toBe('What the pack says of itself.')
    expect(words.more).toBe('One of 10 in C4 model. Hold or right-click for all.')
    expect(words.about).toBe(`${words.is} What the pack says of itself.`)
  })

  it('says no such line of a group that has no sentence: the card of a category and of "Basic shapes" is what it was', () => {
    for (const { made, group, title } of ROWS) {
      const words = helpWords(made, group)

      expect(words.pack, title).toBeUndefined()
      expect(words.about, title).toBe(helpWords(made).about)
    }
  })
})

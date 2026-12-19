import { describe, expect, it } from 'vitest'
import { explanationOf } from '../../model/explanation'
import { linkOf, linkWords } from '../../model/explanationRead'
import { HOME_LOOP_COLORS, homeLoopsOf } from '../../model/homeLoop'
import type { ArchDocument, ExplanationRun } from '../../model/types'
import { startDiagram } from '../builder'
import type { DiagramBuilder } from '../builder'
import { background } from '../palette'
import { credit, creditSaid, meantAt, OFF_THE_ROW, PACES, paceColor, rings, textLine } from './kit'

/** A drawing of three plain shapes in a row, as the builder hands it to an example of the tab. */
function started(): DiagramBuilder {
  const d = startDiagram('Three in a row', { background: background('blueprint') })
  d.layer('row', { name: 'Row', color: '#8fb4ff' })
  for (const [key, x] of [['west', -300], ['middle', 0], ['east', 300]] as const) d.shape('row', key, { kind: 'box', label: key, at: [x, 0] })
  return d
}
const built = (): ArchDocument => started().build()

const SOURCES = import.meta.glob<string>('./*.ts', { query: '?raw', import: 'default', eager: true })

describe('the paces of the loops', () => {
  it('are six names, one for each colour a loop is given, in their order: the session of the agent, CI, a reviewer agent, a person, the main line and the factory itself', () => {
    expect(PACES).toEqual(['session', 'ci', 'review', 'person', 'main', 'factory'])
    expect(PACES.map(paceColor)).toEqual(HOME_LOOP_COLORS)
  })

  it('are the one place for a colour: no file of the folder types one', () => {
    const typed = Object.entries(SOURCES).filter(([file, text]) => !file.endsWith('.test.ts') && /#[0-9a-f]{3,8}\b/i.test(text))
    expect(Object.keys(SOURCES)).toContain('./kit.ts')
    expect(typed.map(([file]) => file)).toEqual([])
  })
})

describe('rings', () => {
  it('lays loops on a built drawing by the keys of its shapes, in the order given, each with an id written from its keys and the colour of its pace', () => {
    const doc = rings(built(), [
      ['west', 'middle', 'ci'],
      ['west', 'east', 'person'],
      ['east', 'west', 'session'],
    ])
    expect(homeLoopsOf(doc)).toEqual([
      { id: 'h_west_to_middle', home: 'n_west', end: 'n_middle', color: paceColor('ci') },
      { id: 'h_west_to_east', home: 'n_west', end: 'n_east', color: paceColor('person') },
      { id: 'h_east_to_west', home: 'n_east', end: 'n_west', color: paceColor('session') },
    ])
  })

  it('refuses a key that names no shape, by the name of the drawing', () => {
    expect(() => rings(built(), [['west', 'nowhere', 'ci']])).toThrow('Sample "Three in a row": a loop names the unknown shape "n_nowhere"')
    expect(() => rings(built(), [['nowhere', 'west', 'ci']])).toThrow('a loop names the unknown shape "n_nowhere"')
  })

  it('refuses a loop that there cannot be: from a shape to itself, and a second one from the same shape to the same end', () => {
    expect(() => rings(built(), [['west', 'west', 'ci']])).toThrow('Sample "Three in a row": there can be no loop from "west" to "west"')
    const twice = () =>
      rings(built(), [
        ['west', 'east', 'ci'],
        ['west', 'east', 'person'],
      ])
    expect(twice).toThrow('there can be no loop from "west" to "east"')
  })
})

describe('a line of text', () => {
  it('is a text shape as wide as its words need, in whole pairs of grid squares, that no run starts at', () => {
    const d = started()
    textLine(d, 'row', 'says', 'Twenty letters long.', [0, -200], 20)
    const line = d.build().nodes.n_says
    expect(line).toMatchObject({ kind: 'text', label: 'Twenty letters long.', position: { x: 0, z: -200 }, size: { width: 280, depth: 40 } })
    expect(line.style).toMatchObject({ fontSize: 20, bold: false })
    expect(line.size.width % 40).toBe(0)
  })
})

describe('the line of credit', () => {
  const WORDS = 'Inspired by the Uber deck: eng.uber.com/slides/portcon/deck.html'
  const credited = (): ArchDocument => {
    const d = started()
    credit(d, 'row', [0, 200])
    return creditSaid(d.build())
  }
  const runs = (): ExplanationRun[] => {
    const doc = credited()
    const blocks = explanationOf(doc, doc.nodes.n_credit.explainedBy)?.blocks ?? []
    expect(blocks.map((block) => block.block)).toEqual(['text'])
    return blocks[0].block === 'text' ? blocks[0].runs : []
  }

  it('is one line of text where the drawing puts it, with the address in its words', () => {
    expect(credited().nodes.n_credit).toMatchObject({ kind: 'text', label: WORDS, position: { x: 0, z: 200 } })
  })

  it('is explained in one paragraph of the same words and a full stop, under an id written from its key', () => {
    expect(credited().nodes.n_credit.explainedBy).toBe('x_credit')
    expect(runs().map((run) => run.text)).toEqual(['Inspired by the Uber deck: ', 'eng.uber.com/slides/portcon/deck.html', '.'])
    expect(runs().map((run) => run.text).join('')).toBe(`${WORDS}.`)
  })

  it('holds the address once, as a link that can be opened and whose words are the address a person is shown', () => {
    const [before, address, after] = runs()
    expect([before.link, after.link]).toEqual([undefined, undefined])
    const link = linkOf(address.link)
    expect(link).toEqual({ href: 'https://eng.uber.com/slides/portcon/deck.html', host: 'eng.uber.com' })
    expect(linkWords(address.text, link!)).toEqual({ words: address.text, host: null })
  })

  it('is not explained before it is drawn', () => {
    expect(() => creditSaid(built())).toThrow('Sample "Three in a row": the line of credit is explained before it is drawn')
  })
})

describe('what a shape of an example stores of a run', () => {
  it('is that it takes no part, for a shape off the row', () => {
    expect(OFF_THE_ROW).toEqual({ factory: { role: 'none' } })
  })

  it('is each thing the drawing means at that shape, as "That is intended" stores it, and nothing at a shape the table does not name', () => {
    const meant = { queue: ['releaseWithoutReview', 'badEndsHere'] } as const
    expect(meantAt(meant, 'queue')).toEqual({ factory: { facts: { 'intended.releaseWithoutReview': 'yes', 'intended.badEndsHere': 'yes' } } })
    expect(meantAt(meant, 'ticket')).toBeUndefined()
  })
})

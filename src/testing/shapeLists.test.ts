import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { LISTS, listsLines, TYPINGS_MOST, typingsOfTwoWords } from './shapeLists'
import type { List, ListsAsked, Pair, Row } from './shapeLists'
import { RUN_THE_WALKS } from './shapeMoves'

/**
 * The lines of the typings that a new shape takes from another row in the list of commands, on stand-in lists
 * of made-up commands: no command is registered here. Every name is made up and no shape bears it.
 */

const shape = (name: string): Row => ({ id: `insert.concept.made-up-${name.toLowerCase().replaceAll(' ', '-')}`, title: `Made-up ${name}`, shape: `made-up-${name.toLowerCase().replaceAll(' ', '-')}` })

const HERON_PIER = shape('Heron Pier')
const OTTER_QUAY = shape('Otter Quay')
const FINCH_LOCK = shape('Finch Lock')
const POND: Row = { id: 'view.madeUpPond', title: 'Show the made-up pond' }

/** The packs of the stand-in: Heron Pier and Otter Quay are shapes of cloud packs, Finch Lock came after those packs. */
const CLOUD = new Set([HERON_PIER.shape, OTTER_QUAY.shape])
const LATER = new Set([FINCH_LOCK.shape])

/** Where the draft leads for a typing: everywhere, or in the lists and by the doors that the row says. */
type Takes = Record<string, { from?: Row; first?: Row; where?: (list: List, toAddAShape: boolean) => boolean }>

/** Stand-in lists: the draft leads for the typings of `takes` where each says, and `from` led there without it. */
function asked(takes: Takes, more: Partial<ListsAsked> = {}) {
  const leads = vi.fn((list: List, toAddAShape: boolean, typed: string) => (takes[typed] && (takes[typed].where?.(list, toAddAShape) ?? true) ? HERON_PIER : POND))
  const led = vi.fn((_list: List, _toAddAShape: boolean, typed: string) => ({ first: takes[typed].first ?? takes[typed].from, to: takes[typed].from }))
  const asking: ListsAsked = {
    draft: HERON_PIER,
    typings: Object.keys(takes),
    ofTwoWords: [],
    shared: [],
    leads,
    led,
    begunAfterTheKey: () => false,
    ofACloudPack: (id) => CLOUD.has(id),
    cameAfterTheCloudPacks: (id) => LATER.has(id),
    ...more,
  }
  return { leads, led, lines: listsLines(asking) }
}

const of = (lines: readonly string[], begins: string): string[] => lines.filter((line) => line.startsWith(begins))
const EVERY_LIST = LISTS.length * 2
const inBasic = (list: List): boolean => list.state === 'BASIC'

describe('the typings that a new shape takes from another row in the list of commands', () => {
  it('share a line where one row led for them in the same lists by the same doors: what led by its title and its id, then the pair that ends with the longest of them', () => {
    const { lines } = asked({ 'heron p': { from: OTTER_QUAY }, 'heron pi': { from: OTTER_QUAY }, pier: { from: POND } })
    expect(lines).toEqual([
      'lists: "heron p", "heron pi": in all four lists by both doors: Made-up Otter Quay (insert.concept.made-up-otter-quay) -> this shape: a shape of a cloud pack led: the walks of the cloud packs read it.',
      "lists: to keep it, a pair of STEPS_ASIDE (src/commands/palette/stepsAside.ts) without its why: { aside: 'insert.concept.made-up-heron-pier', for: 'insert.concept.made-up-otter-quay', when: 'whether or not the other can run', upTo: ['heron pi'], inBasicToo: true }: the older row keeps its place and this shape stands under it: not tried.",
      "lists: or, to say the move in place of keeping the row, a line of inTheLists of WITHIN_THE_PACK (src/commands/palette/makerPacksWalks.ts): 'made-up-otter-quay': ['heron p', 'heron pi'],",
      'lists: "pier": in all four lists by both doors: Show the made-up pond (view.madeUpPond) -> this shape: another row led: the walks of the cloud packs read it.',
      "lists: to keep it, a pair of STEPS_ASIDE (src/commands/palette/stepsAside.ts) without its why: { aside: 'insert.concept.made-up-heron-pier', for: 'view.madeUpPond', when: 'whether or not the other can run', upTo: ['pier'], inBasicToo: true }: the older row keeps its place and this shape stands under it: not tried.",
      `lists: 3 typings asked in 4 lists by 2 doors, 3 of this shape and 0 of other shapes that it may answer: ${2 * 3 * EVERY_LIST} lists made: 2 lines of typings above.`,
      'lists: a typed row of a test may pin a typing that the shape takes: the command cannot know which.',
      RUN_THE_WALKS,
    ])
  })

  it('give no line where nothing led, where the draft does not lead, or where the shape only took the row as a name begun after the key that adds a shape', () => {
    const takes: Takes = { heron: {}, pond: { from: POND, where: () => false }, 'made-up h': { from: POND, where: (_list, toAddAShape) => toAddAShape } }
    const { lines, led } = asked(takes, { begunAfterTheKey: (toAddAShape, typed, first) => toAddAShape && typed === 'made-up h' && first === POND })
    expect(lines).toEqual([`lists: 3 typings asked in 4 lists by 2 doors, 3 of this shape and 0 of other shapes that it may answer: ${3 * EVERY_LIST + EVERY_LIST + EVERY_LIST / 2} lists made: no typing is taken from another row.`, RUN_THE_WALKS])
    expect(led.mock.calls.filter(([, , typed]) => typed === 'pond')).toHaveLength(0)
  })

  it('ask the list without the draft 0 times where the draft does not lead, and once a list and a door where it leads', () => {
    const { leads, led } = asked({ heron: { from: POND, where: () => false }, pier: { from: POND, where: inBasic } })
    expect(leads).toHaveBeenCalledTimes(2 * EVERY_LIST)
    expect(led.mock.calls.map(([list, toAddAShape, typed]) => `${typed} ${list.shell} ${list.state} ${toAddAShape}`).sort()).toEqual(['pier full BASIC false', 'pier full BASIC true', 'pier lean BASIC false', 'pier lean BASIC true'])
  })

  it('say one of three verdicts for a draft of a cloud pack, and only the kind of row that led for a draft of any other pack, which gets the pair and no line of the table', () => {
    const takes: Takes = { heron: { from: OTTER_QUAY }, pier: { from: POND }, lock: { from: FINCH_LOCK } }
    const verdicts = (lines: readonly string[]): string[] => of(lines, 'lists: "').map((line) => line.slice(line.indexOf('-> this shape: ')))
    expect(verdicts(asked(takes).lines)).toEqual([
      '-> this shape: a shape of a cloud pack led: the walks of the cloud packs read it.',
      '-> this shape: another row led: the walks of the cloud packs read it.',
      '-> this shape: a shape led that came after the cloud packs: no walk reads it and no row turns red.',
    ])
    const ofNoCloud = asked(takes, { ofACloudPack: (id) => id === OTTER_QUAY.shape }).lines
    expect(verdicts(ofNoCloud)).toEqual(['-> this shape: a shape of a cloud pack led.', '-> this shape: another row led.', '-> this shape: a shape led that came after the cloud packs.'])
    expect(of(ofNoCloud, 'lists: to keep it, a pair')).toHaveLength(3)
    expect(of(ofNoCloud, 'lists: or, to say the move')).toHaveLength(0)
    expect(of(asked(takes).lines, 'lists: or, to say the move')).toHaveLength(1)
  })

  it('say which lists and which door where not all moved: the pair holds in Basic too only where a list of Basic moved, and the table of the pack has a line for all four lists or for the two of Basic by both doors', () => {
    const { lines } = asked({
      heron: { from: OTTER_QUAY, where: inBasic },
      pier: { from: OTTER_QUAY, where: (list) => !inBasic(list) },
      'heron pier': { from: OTTER_QUAY, where: (list, toAddAShape) => inBasic(list) && toAddAShape },
      lock: { from: OTTER_QUAY, where: (list, toAddAShape) => list.shell === 'lean' && (inBasic(list) || !toAddAShape) },
    })
    expect(of(lines, 'lists: "').map((line) => line.slice(0, line.indexOf(': Made-up')))).toEqual([
      'lists: "heron": in the classic UI in Basic and the simple UI in Basic by both doors',
      'lists: "pier": in the classic UI in AI factory and the simple UI in AI factory by both doors',
      'lists: "heron pier": in the classic UI in Basic and the simple UI in Basic opened to add a shape',
      'lists: "lock": in the simple UI in Basic by both doors; the simple UI in AI factory opened by any other door',
    ])
    expect(of(lines, 'lists: to keep it').map((line) => line.includes(', inBasicToo: true }'))).toEqual([true, false, true, true])
    expect(of(lines, 'lists: or, to say the move')).toEqual(["lists: or, to say the move in place of keeping the row, a line of inBasicToo of WITHIN_THE_PACK (src/commands/palette/makerPacksWalks.ts): 'made-up-otter-quay': ['heron'],"])
  })

  it(`ask ${TYPINGS_MOST} typings at the most, those of the shape first, and say STOPPED with how many of how many were asked`, () => {
    const own = Array.from({ length: TYPINGS_MOST - 1 }, (_, at) => `heron ${at}`)
    const { lines, leads } = asked({}, { typings: own, shared: ['otter', 'quay', 'finch'] })
    expect(lines).toEqual([
      `lists: STOPPED: ${TYPINGS_MOST} of ${TYPINGS_MOST + 2} typings were asked, those of this shape first: the rest was not asked.`,
      `lists: ${TYPINGS_MOST} typings asked in 4 lists by 2 doors, ${TYPINGS_MOST - 1} of this shape and 1 of other shapes that it may answer: ${TYPINGS_MOST * EVERY_LIST} lists made: no typing is taken from another row.`,
      RUN_THE_WALKS,
    ])
    expect(leads.mock.calls.filter(([, , typed]) => typed === 'quay' || typed === 'finch')).toHaveLength(0)
    expect(leads.mock.calls.filter(([, , typed]) => typed === 'otter')).toHaveLength(EVERY_LIST)
  })

  it('say of typings of two words that no walk reads them, on a line apart from the typings on the way to a name: with the pair and with no line of the table', () => {
    const takes: Takes = { heron: { from: OTTER_QUAY }, 'moors pier': { from: OTTER_QUAY }, 'pier moors': { from: OTTER_QUAY } }
    const { lines } = asked(takes, { typings: ['heron'], ofTwoWords: ['moors pier', 'pier moors'] })
    expect(of(lines, 'lists: "')).toEqual([
      'lists: "heron": in all four lists by both doors: Made-up Otter Quay (insert.concept.made-up-otter-quay) -> this shape: a shape of a cloud pack led: the walks of the cloud packs read it.',
      'lists: "moors pier", "pier moors": in all four lists by both doors: Made-up Otter Quay (insert.concept.made-up-otter-quay) -> this shape: a shape of a cloud pack led: no walk reads a typing of two words and no row turns red.',
    ])
    expect(of(lines, 'lists: to keep it').map((line) => line.slice(line.indexOf('upTo: '), line.indexOf(' }')))).toEqual(["upTo: ['heron'], inBasicToo: true", "upTo: ['moors pier', 'pier moors'], inBasicToo: true"])
    expect(of(lines, 'lists: or, to say the move')).toEqual(["lists: or, to say the move in place of keeping the row, a line of inTheLists of WITHIN_THE_PACK (src/commands/palette/makerPacksWalks.ts): 'made-up-otter-quay': ['heron'],"])
    expect(of(asked(takes, { typings: ['heron'], ofTwoWords: ['moors pier', 'pier moors'], ofACloudPack: (id) => id === OTTER_QUAY.shape }).lines, 'lists: "').map((line) => line.slice(line.indexOf('-> this shape: ')))).toEqual(['-> this shape: a shape of a cloud pack led.', '-> this shape: a shape of a cloud pack led.'])
  })

  it('ask the typings of two words after those on the way to a name of the shape and before those of other shapes, and count them among its own', () => {
    const { lines, leads } = asked({}, { typings: ['heron'], ofTwoWords: ['moors pier', 'pier moors'], shared: ['otter'] })
    expect(leads.mock.calls.slice(0, 4).map(([, , typed]) => typed)).toEqual(['heron', 'moors pier', 'pier moors', 'otter'])
    expect(lines[0]).toBe(`lists: 4 typings asked in 4 lists by 2 doors, 3 of this shape, 2 of them of two words that it says of itself, and 1 of other shapes that it may answer: ${4 * EVERY_LIST} lists made: no typing is taken from another row.`)
  })

  it('lay the pair of each line where a pair can be laid and ask its typings again in its lists: KEPT where the older row leads for all of them, else NOT KEPT BY THIS PAIR ALONE with the lists and what leads there', () => {
    let laid: Pair | undefined
    const pairs: Pair[] = []
    // The stand-in: a pair for the pond holds but for "moor" in AI factory; a pair for another row sends its typing to the pond.
    const withThePair = <T>(pair: Pair, ask: () => T): T => {
      pairs.push(pair)
      laid = pair
      try {
        return ask()
      } finally {
        laid = undefined
      }
    }
    const takes: Takes = {
      heron: { from: OTTER_QUAY, where: () => laid === undefined },
      pier: { from: POND, where: () => laid === undefined },
      moor: { from: POND, where: (list) => list.shell === 'lean' && (laid === undefined || !inBasic(list)) },
    }
    const { lines, leads } = asked(takes, { withThePair })
    expect(of(lines, 'lists: to keep it').map((line) => line.slice(line.indexOf('stands under it: ')))).toEqual([
      'stands under it: NOT KEPT BY THIS PAIR ALONE in all four lists by both doors: "heron" leads to Show the made-up pond (view.madeUpPond) there.',
      'stands under it: KEPT.',
      'stands under it: NOT KEPT BY THIS PAIR ALONE in the simple UI in AI factory by both doors: "moor" leads to this shape there.',
    ])
    expect(pairs).toEqual([
      { aside: HERON_PIER.id, for: OTTER_QUAY.id, when: 'whether or not the other can run', upTo: ['heron'], inBasicToo: true },
      { aside: HERON_PIER.id, for: POND.id, when: 'whether or not the other can run', upTo: ['pier'], inBasicToo: true },
      { aside: HERON_PIER.id, for: POND.id, when: 'whether or not the other can run', upTo: ['moor'], inBasicToo: true },
    ])
    // One list more for a typing, a list and a door of a line: 8 for each of the two that moved everywhere, 4 for the one of the simple UI.
    const moved = 2 * EVERY_LIST + EVERY_LIST / 2
    expect(leads).toHaveBeenCalledTimes(3 * EVERY_LIST + moved)
    expect(lines.at(-3)).toBe(`lists: 3 typings asked in 4 lists by 2 doors, 3 of this shape and 0 of other shapes that it may answer: ${3 * EVERY_LIST + 2 * moved} lists made: 3 lines of typings above.`)
  })

  it('lay no pair where no typing is taken from another row', () => {
    const pairs: Pair[] = []
    const withThePair = <T>(pair: Pair, ask: () => T): T => {
      pairs.push(pair)
      return ask()
    }
    const { lines } = asked({ heron: {} }, { withThePair })
    expect(pairs).toEqual([])
    expect(lines).toHaveLength(2)
  })

  it('are printed by the command of package.json, which runs the file of the first lines and then the file that prints these', () => {
    const { scripts } = JSON.parse(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')) as { scripts: Record<string, string> }
    expect(scripts['shape:owes'].split(' ').filter((word) => word.endsWith('.ts'))).toEqual(['src/testing/shapeOwes.test.ts', 'src/testing/shapeListsOwed.test.ts'])
  })

  it('write no file: no source of the lines calls a function that writes', () => {
    for (const file of ['shapeLists.ts', 'shapeListsAsked.ts', 'shapeListsKept.ts', 'shapeListsPairs.ts']) {
      expect(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8'), file).not.toMatch(/\b(write|append|mkdir|unlink|rm|rename|copy)\w*\(/i)
    }
  })
})

describe('the typings of two words that a shape says of itself', () => {
  it('are a word of its hint with a word of its name or its label, both whole, in either order, each once and never a word with itself', () => {
    expect(typingsOfTwoWords({ name: 'Heron Pier', label: 'Pier', hint: 'Moors a heron, a pier away' })).toEqual([
      'moors heron',
      'heron moors',
      'moors pier',
      'pier moors',
      'a heron',
      'heron a',
      'a pier',
      'pier a',
      'heron pier',
      'pier heron',
      'away heron',
      'heron away',
      'away pier',
      'pier away',
    ])
  })

  it('are none for a shape with no hint', () => {
    expect(typingsOfTwoWords({ name: 'Heron Pier', label: 'Pier', hint: '' })).toEqual([])
  })
})

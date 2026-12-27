// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { everyCommandStands } from '../commands/palette/makerPacksWalks'
import { openedToAddAShape } from '../commands/palette/openedFor'
import { leanInUse } from '../store/shellChoice'
import { LISTS, listsLines } from './shapeLists'
import type { List, ListsAsked, Pair } from './shapeLists'
import { askingsOf, asTheListsWere, listsLinesOf } from './shapeListsAsked'
import { RUN_THE_WALKS } from './shapeMoves'

/**
 * The lines of ./shapeLists on the real lists of commands, for one made-up draft that the road of the packs lays
 * in the folder of Google Cloud: a made-up service under an id and a name that no shape bears. Its label begins
 * with a word that shapes of cloud packs are found by, and its name goes on with a word that none of them says,
 * so it takes typings from shapes of cloud packs. The rows hold no id of a row that leads and no count of
 * commands: each compares the lines with what the lists answer in the same row. The file stands in for the
 * table of pairs, so the pair of a line is laid in memory and tried before the line says that it keeps.
 */

const { DRAFT, registered } = vi.hoisted(() => ({
  // How often every command was registered: a count of its own, which no row of another test sets back.
  registered: { times: 0 },
  DRAFT: {
    pack: 'gcp',
    id: 'gcp-made-up-zinc-ferry',
    text: JSON.stringify({ name: 'Google Cloud Zinc Ferry', label: 'Address Ferry', hint: 'Carries a made-up load over a made-up river', like: 'service', style: { fill: '#a55091' }, words: 'gcp', order: 5990 }),
  },
}))

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

// The table of pairs of the app and, behind it, the pair that the lines lay in memory to ask the lists with it.
vi.mock('../commands/palette/stepsAside', async (original) => {
  const actual = await original<typeof import('../commands/palette/stepsAside')>()
  const { behindTheTable } = await import('./shapeListsPairs')
  return { ...actual, STEPS_ASIDE: behindTheTable(actual.STEPS_ASIDE) }
})

// The road of the packs lays the one draft: the model, the registry and the lists hold it as they hold a shape that lies in its folder.
vi.mock('../packs/shipped', async (original) => {
  const actual = await original<typeof import('../packs/shipped')>()
  const drafts = await import('./shapeDrafts')
  const { keptIdsInAPage } = await import('./shapeListsKept')
  return { ...actual, shippedPacks: () => drafts.laidWith(actual.shippedPacks(), keptIdsInAPage(), DRAFT) }
})

// The registering of every command, counted.
vi.mock('../commands/defs/everyCommand', async (original) => {
  const actual = await original<typeof import('../commands/defs/everyCommand')>()
  return {
    ...actual,
    registerEveryCommand: async () => {
      registered.times += 1
      await actual.registerEveryCommand()
    },
  }
})

everyCommandStands()

const COMMAND = `insert.concept.${DRAFT.id}`
const VERDICTS = {
  cloud: 'a shape of a cloud pack led: the walks of the cloud packs read it.',
  other: 'another row led: the walks of the cloud packs read it.',
  later: 'a shape led that came after the cloud packs: no walk reads it and no row turns red.',
}
/** What a line of typings of two words says in place of what the walks read, after the kind of row that led. */
const OF_TWO_WORDS = 'no walk reads a typing of two words and no row turns red.'
const EVERYWHERE = 'in all four lists by both doors'

/** A line of typings, read back: the typings, where they moved, the id of what led, and the verdict. */
function readBack(line: string): { typed: string[]; where: string; led: string; verdict: string } | undefined {
  const [, typed, where, led, verdict] = /^lists: ("[^"]+"(?:, "[^"]+")*): (in [^:]+): .+ \((\S+)\) -> this shape: (.+)$/.exec(line) ?? []
  return typed === undefined ? undefined : { typed: typed.slice(1, -1).split('", "'), where, led, verdict }
}

/** The pair of a line that keeps, read back. */
function pairBack(line: string): Pair {
  const [, aside, led, when, upTo, inBasicToo] = /\{ aside: '(\S+)', for: '(\S+)', when: '([^']+)', upTo: \['(.+)'\](, inBasicToo: true)? \}/.exec(line) ?? []
  return { aside, for: led, when: when as Pair['when'], upTo: upTo.split("', '"), ...(inBasicToo ? { inBasicToo: true as const } : {}) }
}

describe('what a made-up draft takes from another row in the real lists of commands', () => {
  /**
   * What each list with the draft answered, by the id of its row; how often a list without the draft was asked, and where nothing led in it;
   * and how often a list was asked with a pair laid.
   */
  const made = { leads: [] as (string | undefined)[], withoutTheDraft: 0, alone: [] as { list: List; toAddAShape: boolean; typed: string }[], withAPair: 0 }
  let asked: ListsAsked
  let lines: string[] = []

  beforeAll(() => {
    const real = askingsOf(DRAFT)
    if (real === undefined) throw new Error(`the model holds no shape ${DRAFT.id}`)
    const lay = real.withThePair
    if (lay === undefined) throw new Error('no pair can be laid behind the table of pairs')
    let aPairLies = false
    asked = {
      ...real,
      leads: (list, toAddAShape, typed) => {
        const row = real.leads(list, toAddAShape, typed)
        if (aPairLies) made.withAPair += 1
        else made.leads.push(row?.id)
        return row
      },
      led: (list, toAddAShape, typed) => {
        made.withoutTheDraft += 1
        const was = real.led(list, toAddAShape, typed)
        if (was.to === undefined) made.alone.push({ list, toAddAShape, typed })
        return was
      },
      withThePair: <T>(pair: Pair, ask: () => T): T => {
        aPairLies = true
        try {
          return lay(pair, ask)
        } finally {
          aPairLies = false
        }
      },
    }
    lines = listsLines(asked)
    asTheListsWere()
  }, 600_000)

  it('takes at least one typing from a shape of a cloud pack', () => {
    expect(lines.filter((line) => readBack(line)?.verdict === VERDICTS.cloud).length).toBeGreaterThan(0)
  })

  it('says each line in its form: the typings with what led and one of three verdicts, then the pair of this draft for that row, and last what was asked and that the walks are to be run', () => {
    const typings = lines.filter((line) => readBack(line) !== undefined)
    for (const line of typings) {
      const { led, verdict } = readBack(line)!
      expect([...Object.values(VERDICTS), ...Object.values(VERDICTS).map((said) => `${said.slice(0, said.indexOf(': '))}: ${OF_TWO_WORDS}`)], line).toContain(verdict)
      const pair = lines[lines.indexOf(line) + 1]
      expect(pair, line).toMatch(/^lists: to keep it, a pair of STEPS_ASIDE \(src\/commands\/palette\/stepsAside\.ts\) without its why: \{ aside: '\S+', for: '\S+', when: 'whether or not the other can run', upTo: \['.+'\](, inBasicToo: true)? \}: .+: (KEPT|NOT KEPT BY THIS PAIR ALONE in [^:]+: "[^"]+" leads to .+ there)\.$/)
      expect(pair, line).toContain(`{ aside: '${COMMAND}', for: '${led}', `)
    }
    const rest = lines.filter((line) => readBack(line) === undefined && !line.startsWith('lists: to keep it') && !line.startsWith('lists: or, to say the move'))
    expect(rest).toEqual([
      expect.stringMatching(new RegExp(`^lists: ${asked.typings.length + asked.ofTwoWords.length + asked.shared.length} typings asked in 4 lists by 2 doors, ${asked.typings.length + asked.ofTwoWords.length} of this shape, ${asked.ofTwoWords.length} of them of two words that it says of itself, and ${asked.shared.length} of other shapes that it may answer: \\d+ lists made: (one line|\\d+ lines) of typings above\\.$`)),
      'lists: a typed row of a test may pin a typing that the shape takes: the command cannot know which.',
      RUN_THE_WALKS,
    ])
    for (const line of lines.filter((one) => one.startsWith('lists: or, to say the move'))) expect(line).toMatch(/^lists: or, to say the move in place of keeping the row, a line of (inTheLists|inBasicToo) of WITHIN_THE_PACK \(src\/commands\/palette\/makerPacksWalks\.ts\): '\S+': \['.+'\],$/)
  })

  it('says only what the lists answer: every typing of every line, asked again, leads to the draft with it and to the row of the line without it, in all the lists where the line says so', () => {
    const again = askingsOf(DRAFT)!
    for (const line of lines) {
      const said = readBack(line)
      if (said === undefined) continue
      for (const typed of said.typed) {
        const moved = LISTS.flatMap((list) => [false, true].map((toAddAShape) => again.leads(list, toAddAShape, typed)?.id === COMMAND && again.led(list, toAddAShape, typed).to?.id === said.led))
        expect(moved.filter(Boolean).length, `${typed}: ${line}`).toBeGreaterThan(0)
        expect(moved.every(Boolean), `${typed}: ${line}`).toBe(said.where === EVERYWHERE)
      }
    }
  }, 600_000)

  it('registers every command once, makes two lists a typing, a list and a door at the most, the list without the draft only where the draft leads, and one list more at the most with the pair of a line laid', () => {
    const typings = asked.typings.length + asked.ofTwoWords.length + asked.shared.length
    expect(registered.times).toBe(1)
    expect(made.leads).toHaveLength(typings * LISTS.length * 2)
    expect(made.withoutTheDraft).toBe(made.leads.filter((id) => id === COMMAND).length)
    expect(made.withoutTheDraft).toBeGreaterThan(0)
    expect(made.withAPair).toBeGreaterThan(0)
    expect(made.withAPair).toBeLessThanOrEqual(made.withoutTheDraft)
    expect(lines.join('\n')).toContain(`: ${made.leads.length + made.withoutTheDraft + made.withAPair} lists made: `)
  })

  it('says KEPT only of a pair that keeps: laid again, every typing of its line leads to the older row wherever the draft took it, and the draft still leads for every typing for which it led where nothing led', () => {
    const again = askingsOf(DRAFT)!
    const everywhere = LISTS.flatMap((list) => [false, true].map((toAddAShape) => ({ list, toAddAShape })))
    const kept = lines.filter((line) => line.endsWith(': KEPT.'))
    expect(kept.length).toBeGreaterThan(0)
    expect(made.alone.length).toBeGreaterThan(0)
    for (const line of kept) {
      const said = readBack(lines[lines.indexOf(line) - 1])!
      const taken = said.typed.flatMap((typed) => everywhere.filter(({ list, toAddAShape }) => again.leads(list, toAddAShape, typed)?.id === COMMAND && again.led(list, toAddAShape, typed).to?.id === said.led).map((where) => ({ ...where, typed })))
      expect(taken.length, line).toBeGreaterThan(0)
      again.withThePair!(pairBack(line), () => {
        for (const { list, toAddAShape, typed } of taken) expect(again.leads(list, toAddAShape, typed)?.id, `${typed} in ${list.said}: ${line}`).toBe(said.led)
        for (const { list, toAddAShape, typed } of made.alone) expect(again.leads(list, toAddAShape, typed)?.id, `${typed} in ${list.said}: ${line}`).toBe(COMMAND)
      })
    }
    // No pair lies once a line was tried: the lists answer as they did.
    const [{ list, toAddAShape, typed }] = made.alone
    expect(again.leads(list, toAddAShape, typed)?.id).toBe(COMMAND)
  }, 600_000)

  it('asks the typings of two words that the draft says of itself, a word of its hint with a word of its name, apart from those on the way to a name, and gives their lines no line of the table', () => {
    expect(asked.ofTwoWords).toEqual(expect.arrayContaining(['river ferry', 'ferry river', 'load zinc']))
    expect(asked.ofTwoWords.filter((typed) => asked.typings.includes(typed) || asked.shared.includes(typed))).toEqual([])
    const ofTwoWords = lines.filter((line) => readBack(line)?.verdict.endsWith(OF_TWO_WORDS))
    for (const line of ofTwoWords) {
      expect(asked.ofTwoWords, line).toEqual(expect.arrayContaining(readBack(line)!.typed))
      expect(lines[lines.indexOf(line) + 2], line).not.toMatch(/^lists: or, to say the move/)
    }
  })

  it('says in one line that a file of which the reader takes no shape stands in no list, and asks nothing', () => {
    expect(listsLinesOf({ pack: DRAFT.pack, id: 'gcp-made-up-zinc-skiff', text: '{}' })).toEqual(['lists: the reader takes no shape of this file: it stands in no list of commands and nothing is asked.'])
  })

  it('leaves the classic UI in use and the list opened for anything, as every other test reads them', () => {
    expect(leanInUse()).toBe(false)
    expect(openedToAddAShape()).toBe(false)
  })
})

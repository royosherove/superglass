// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { shippedPacks } from '../packs/shipped'
import { draftsAmong } from './shapeDrafts'
import { keptIdsInAPage } from './shapeListsKept'

/**
 * What a new shape takes from another row in the list of commands: `npm run shape:owes` runs this file beside
 * ./shapeOwes.test.ts. For each draft that lies at builtin/<pack>/shapes/<id>.json the row prints, under the
 * path of the file, each typing for which the shape would lead where another row led, in the four lists of
 * commands by both doors, with the line that keeps the older row first: a pair, laid in memory behind the table
 * of pairs and tried before the line says that it keeps. The folders are read as they lie, so a
 * draft stands in the lists as the app shows it; where several lie, each is asked with the others left out.
 * With no draft nothing of the list is loaded and no command is registered. Nothing is written.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

// The table of pairs of the app and, behind it, the pair that the lines lay in memory to ask the lists with it.
vi.mock('../commands/palette/stepsAside', async (original) => {
  const actual = await original<typeof import('../commands/palette/stepsAside')>()
  const { behindTheTable } = await import('./shapeListsPairs')
  return { ...actual, STEPS_ASIDE: behindTheTable(actual.STEPS_ASIDE) }
})

let registerings = 0

/** The askings of the lists with every command registered: the modules of the list are loaded here and nowhere above. */
async function theLists(): Promise<typeof import('./shapeListsAsked')> {
  const [{ registerEveryCommand }, lists] = await Promise.all([import('../commands/defs/everyCommand'), import('./shapeListsAsked')])
  registerings += 1
  await registerEveryCommand()
  return lists
}

describe('what a draft that lies in a folder takes from another row in the list of commands', () => {
  it('is printed under the path of each draft, the lines of one draft in one piece; with no draft no command is registered and nothing is printed', async () => {
    const drafts = draftsAmong(shippedPacks(), keptIdsInAPage())
    if (drafts.length > 0) {
      const lists = await theLists()
      try {
        for (const one of drafts) {
          const lines = lists.listsLinesOf(one, drafts.filter((other) => other !== one).map((other) => other.id))
          for (const line of lines) expect(line).not.toContain('\n')
          process.stdout.write(`${[`builtin/${one.pack}/shapes/${one.id}.json`, ...lines.map((line) => `  ${line}`)].join('\n')}\n`)
        }
      } finally {
        lists.asTheListsWere()
      }
    }
    expect(registerings).toBe(drafts.length > 0 ? 1 : 0)
  }, 600_000)
})

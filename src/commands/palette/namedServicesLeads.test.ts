// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { NAMED_SERVICES } from '../../testing/namedServices'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { AS_LONG_AS_IT_TAKES, hintTypingsOf, ledElsewhere, ledInTheLibrary, leadsTo, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'

/*
 * WHAT LEADS FOR THE WORDS OF A NAMED SERVICE STILL LEADS WHEN THE SERVICE GETS A SHAPE OF ITS OWN. Walked on the real registry: every beginning of each
 * name of ../../testing/namedServices.ts and of each of its later words alone (“github issues” and “issues”), typed into the list of commands and into the
 * Library. Where a shape of a named service leads, the list is made a second time without those shapes, which is the list as it was before they came. A
 * typing leads to its first row, or to the first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A shape of a named service leads where nothing led before, and where the tables below say so. Every other typing leads to what it led to: “github”
 * and “hub” are GitHub, “lab” is GitLab and “claude” is Claude Code.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface and how the list was last opened outlive a test: every other file of the folder reads the classic UI's list, opened for anything.
afterEach(() => {
  chooseShell('full')
  listOpened({ toAddAShape: false })
})

const c = (shape: string) => `insert.concept.${shape}`
const IDS: ReadonlySet<string> = new Set(NAMED_SERVICES.map((service) => service.id))
const ofAService = (command: Command): boolean => IDS.has(command.id.replace('insert.concept.', ''))
const TYPED = typingsOf(NAMED_SERVICES.map((service) => service.name))

/** THE WHOLE NAMES, where Task item led: its hint names each service. */
const WHOLE_NAMES = [
  `github issues: ${c('task-item')} -> ${c('github-issues')}`,
  `jira: ${c('task-item')} -> ${c('jira')}`,
  `linear: ${c('task-item')} -> ${c('linear')}`,
]

/** What is said of each list opened by any door but “/”: the typings that lead to a named service where another row led, each with what led. */
const SAID_OF: Record<string, readonly string[]> = {
  'full B0': WHOLE_NAMES,
  'full BASIC': WHOLE_NAMES,
  'lean B0': WHOLE_NAMES,
  'lean BASIC': WHOLE_NAMES,
}
/** The same after “/”, where a name that was begun takes its row from a command. */
const SAID_AFTER_THE_KEY: Record<string, readonly string[]> = {
  'full B0': WHOLE_NAMES,
  'lean BASIC': WHOLE_NAMES,
}

/** The older shape that each of these words leads to, typed whole. */
const STILL_LEADS: Record<string, string> = { github: 'github', hub: 'github', gitlab: 'gitlab', lab: 'gitlab', claude: 'claude-code' }

describe('the list of commands with the shapes of named services', () => {
  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['full', 'BASIC'],
    ['lean', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by any door but “/”, leads with a named service only where nothing led before and for the typings said (the %s UI, %s)', (shell, state) => {
    expect(ledElsewhere(TYPED, ofAService, shell, state, false).sort()).toEqual([...SAID_OF[`${shell} ${state}`]].sort())
  }, AS_LONG_AS_IT_TAKES)

  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by “/”, leads with a named service only where nothing led before, where its name was begun and a command led, and for the typings said (the %s UI, %s)', (shell, state) => {
    expect(ledElsewhere(TYPED, ofAService, shell, state, true).sort()).toEqual([...SAID_AFTER_THE_KEY[`${shell} ${state}`]].sort())
  }, AS_LONG_AS_IT_TAKES)

  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['full', 'BASIC'],
    ['lean', 'B0'],
    ['lean', 'BASIC'],
  ])('leads with GitHub for “github” and “hub”, with GitLab for “gitlab” and “lab”, and with Claude Code for “claude”, opened by “/” and by any other door (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    for (const [typed, shape] of Object.entries(STILL_LEADS)) {
      for (const toAddAShape of [true, false]) expect(leadsTo(offered(), typed, toAddAShape).to?.id, `${toAddAShape ? '/' : ''}${typed}`).toBe(c(shape))
    }
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has one rule of who gives way (`searchLibrary`): a shape that names a product follows every shape that names none and that its name, a
 * label, an everyday word or its hint finds, until its whole name or the word that is its own is typed whole. Each typing for which an older
 * shape led and a named service leads is named here, under that older shape: each is a whole name or the word that is the service's own, typed whole.
 * Every beginning of every word of a name and of a hint is typed too, and none leads to a named service where an older shape led.
 */
const TYPED_INTO_THE_LIBRARY = [...new Set([...TYPED, ...hintTypingsOf([...IDS])])]
const IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'factory-engineer': ['platform'],
  'new-ticket': ['jira'],
  'task-item': ['github issues', 'linear'],
  'work-queue': ['issues'],
}

describe('the Library with the shapes of named services', () => {
  it('leads with a named service only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(TYPED_INTO_THE_LIBRARY, (shape) => IDS.has(shape))).toEqual(IN_THE_LIBRARY)
  })

  it('leads with GitHub for “github” and “hub”, with GitLab for “gitlab” and “lab”, and with Claude Code for “claude”', () => {
    for (const [typed, shape] of Object.entries(STILL_LEADS)) {
      const found = searchLibrary(libraryEntries(), typed)
      expect(found.entries[found.best]?.id, typed).toBe(shape)
    }
  })
})

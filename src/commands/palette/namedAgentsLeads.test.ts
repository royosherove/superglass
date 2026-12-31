// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { NAMED_AGENTS } from '../../testing/namedAgents'
import { registerEveryCommand } from '../defs/everyCommand'
import { fold } from '../fuzzy'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { AS_LONG_AS_IT_TAKES, beginningsOf, ledElsewhere, ledInTheLibrary, leadsTo, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'

/*
 * WHAT LEADS FOR THE WORDS OF A NAMED ALWAYS-ON AGENT STILL LEADS WHEN THE AGENT GETS A SHAPE OF ITS OWN. Walked on the real registry: every beginning
 * of each name of ../../testing/namedAgents.ts, of each of its later words alone (“hermes agent” and “agent”), of the other words that it is found by
 * (“nous research” and “research”) and of each word of its hint, typed into the list of commands and into the Library. Where a shape of a named agent leads, the list is made a second
 * time without those shapes, which is the list as it was before they came. A typing leads to its first row, or to the first row that can run where the
 * first is greyed; scattered letters alone lead to nothing.
 *
 * A shape of a named agent leads where nothing led before, and where the tables below say so. Every other typing leads to what it led to: “openc” is
 * OpenCode and “agent” is Agent.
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
const IDS: ReadonlySet<string> = new Set(NAMED_AGENTS.map((agent) => agent.id))
const ofAnAgent = (command: Command): boolean => IDS.has(command.id.replace('insert.concept.', ''))
/** Every word of the hints of the named agents: a hint is searched too. */
const OF_THE_HINTS = NAMED_AGENTS.flatMap((agent) => fold(conceptById(agent.id)?.hint ?? '').split(/[^a-z0-9]+/).filter((word) => word !== ''))
const TYPED = [...new Set([...typingsOf(NAMED_AGENTS.flatMap((agent) => [agent.name, ...(agent.words === undefined ? [] : [agent.words])])), ...OF_THE_HINTS.flatMap(beginningsOf)])]

const EVERY_LIST: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]

/**
 * The typings that lead to a named agent where another row led, each with what led: the same in every list, opened by “/” or by any other door.
 * A WHOLE NAME, where Always-on agent led: its hint names OpenClaw. THE LAST WORD OF A NAME, where the command Show grid led by one of its everyday
 * words, and in the classic UI the command of the dotted grid, whose title says it: “dots” leads with OpenAI dots, as “openai dots” typed whole does.
 */
const saidIn = (shell: Shell): readonly string[] => [`openclaw: ${c('always-on-agent')} -> ${c('openclaw')}`, `dots: ${shell === 'full' ? 'view.gridStyle.dots' : 'view.grid'} -> ${c('openai-dots')}`]
/** After “/” alone, where the first shape whose name was begun takes the row: “met” begins Meta Muse as it begins Meta Llama in Amazon Bedrock, which led. */
const SAID_AFTER_THE_KEY: readonly string[] = [`met: ${c('aws-bedrock-meta-llama')} -> ${c('meta-muse')}`]

/** What each of these typings leads to in every list, opened by “/” and by any other door. */
const STILL_LEADS: Record<string, string> = { op: c('opencode'), open: 'file.open', openc: c('opencode'), opencla: c('always-on-agent'), ag: c('agent-loop'), h: c('hook'), i: c('ide') }

/** The lists in which “agent” leads to the shape Agent; in Basic of the classic UI it opens the chat with an agent. */
const AGENT_LEADS_TO_THE_SHAPE: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]

describe('the list of commands with the shapes of named always-on agents', () => {
  it.each(EVERY_LIST)('leads with a named agent only where nothing led before and for the typings said, opened by “/” and by any other door (the %s UI, %s)', (shell, state) => {
    for (const toAddAShape of [true, false]) expect(ledElsewhere(TYPED, ofAnAgent, shell, state, toAddAShape).sort(), toAddAShape ? '/' : 'any other door').toEqual([...saidIn(shell), ...(toAddAShape ? SAID_AFTER_THE_KEY : [])].sort())
  }, AS_LONG_AS_IT_TAKES)

  it.each(EVERY_LIST)('leads with OpenCode for “openc”, with Open for “open” and with Always-on agent on the way to “openclaw”, opened by “/” and by any other door (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    for (const [typed, leads] of Object.entries(STILL_LEADS)) {
      for (const toAddAShape of [true, false]) expect(leadsTo(offered(), typed, toAddAShape).to?.id, `${toAddAShape ? '/' : ''}${typed}`).toBe(leads)
    }
  }, AS_LONG_AS_IT_TAKES)

  it.each(AGENT_LEADS_TO_THE_SHAPE)('leads with the shape Agent for “agent”, opened by “/” and by any other door (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    for (const toAddAShape of [true, false]) expect(leadsTo(offered(), 'agent', toAddAShape).to?.id, toAddAShape ? '/agent' : 'agent').toBe(c('agent'))
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has one rule of who gives way (`searchLibrary`): a shape that names a product follows every shape that names none and that its name, a
 * label, an everyday word or its hint finds, until its whole name or the word that is its own is typed whole. Each typing for which an older
 * shape led and a named agent leads is named here, under that older shape.
 */

/** On the way to a name of a named agent: none, and none may be laid here. Until its own word is typed whole the agent follows what led before it came. */
const ON_THE_WAY_TO_A_NAME: Record<string, readonly string[]> = {}
/** By a word of the hint of a named agent: none, and none may be laid here. The hint of a shape that names a product is found after every other hint. */
const BY_A_WORD_OF_A_HINT: Record<string, readonly string[]> = {}
/** A WHOLE NAME, where Always-on agent led: its hint names OpenClaw. */
const BY_A_WHOLE_NAME: Record<string, readonly string[]> = { 'always-on-agent': ['openclaw'] }
const IN_THE_LIBRARY = { ...ON_THE_WAY_TO_A_NAME, ...BY_A_WORD_OF_A_HINT, ...BY_A_WHOLE_NAME }

/** What each of these typings leads to in the Library. */
const STILL_LEADS_IN_THE_LIBRARY: Record<string, string> = { ag: 'agent-loop', agent: 'agent-loop', a: 'always-on-agent' }

describe('the Library with the shapes of named always-on agents', () => {
  it('leads with a named agent only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(TYPED, (shape) => IDS.has(shape))).toEqual(IN_THE_LIBRARY)
  })

  it('leads with Agent loop for “agent” and with Always-on agent for “a”', () => {
    for (const [typed, shape] of Object.entries(STILL_LEADS_IN_THE_LIBRARY)) {
      const found = searchLibrary(libraryEntries(), typed)
      expect(found.entries[found.best]?.id, typed).toBe(shape)
    }
  })
})

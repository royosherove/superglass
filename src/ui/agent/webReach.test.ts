import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseHarnessList } from '../../remote/agent'
import type { AgentHarness, AgentHarnessList } from '../../remote/agent'
import { memoryStorage } from '../../store/testkit'
import { KEEPING, setup } from './testing/fakeAgent'
import { DEFAULT_WEB_STAND, savedWebStand, standWith, useWebReach, webAsked, webCost } from './webReach'
import { noWebWords, WEB_IN_A_FOLDER, WEB_KEY, WEB_WORDS, WHOLE_WEB_COST } from './webWords'

/**
 * What the agent may read of the web, in the page (docs/agent.md, "The web"), on a fake server that records
 * every request: the stand a person has made no choice for, that a choice is kept, which messages name a stand,
 * and the row's words.
 */

const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true, web: true }
const KIRO: AgentHarness = { id: 'kiro', name: 'Kiro CLI', installed: true }
const GIVING: AgentHarnessList = { ...KEEPING, harnesses: [CLAUDE, KIRO] }

let storage: ReturnType<typeof memoryStorage>

beforeEach(() => {
  storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
  useWebReach.setState({ stand: DEFAULT_WEB_STAND })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/** A store on a server whose Claude Code is given the web, its list read. */
async function chatting() {
  const world = setup()
  world.fake.harnessAnswer = () => GIVING
  await world.agent.check()
  const ask = async (message: string) => {
    await world.agent.send(message)
    const turn = world.chat().turns.at(-1)
    if (turn?.id) world.fake.emit(world.chat().chatId, { type: 'done', turn: turn.id, ok: true, stopped: false })
  }
  return { ...world, ask, sent: () => world.fake.turns.map((turn) => turn.request) }
}

describe('the stand in use', () => {
  it('reads from the list which agent a turn may ask the web for: the word `true` and nothing else', () => {
    const list = parseHarnessList({ default: 'claude', harnesses: [{ id: 'claude', installed: true, web: true }, { id: 'kiro', installed: true, web: 'true' }, { id: 'codex', installed: true, web: 1 }, { id: 'gemini', installed: true }] })
    expect(list.harnesses.map((harness) => harness.web)).toEqual([true, undefined, undefined, undefined])
  })

  it('with no choice made it is "Links I paste"', () => {
    expect(DEFAULT_WEB_STAND).toBe('links')
    expect(savedWebStand()).toBe('links')
    expect(useWebReach.getState().stand).toBe('links')
  })

  it('a choice is kept in the browser and read back; a word that is no stand is the default', () => {
    useWebReach.getState().choose('web')
    expect(useWebReach.getState().stand).toBe('web')
    expect(storage.items.get(WEB_KEY)).toBe('web')
    expect(savedWebStand()).toBe('web')
    storage.items.set(WEB_KEY, 'everything')
    expect(savedWebStand()).toBe('links')
  })
})

describe('the stand a message names', () => {
  it('a message about a diagram to an agent that is given the web names the stand in use: "links" with no choice made', async () => {
    const { ask, sent } = await chatting()
    await ask('Read https://example.com/post and draw what it describes')
    expect(sent()[0]).toMatchObject({ diagram: 'checkout', harness: 'claude', web: 'links' })
    useWebReach.getState().choose('web')
    await ask('Look up how a kanban board limits work')
    expect(sent()[1]).toMatchObject({ web: 'web' })
    useWebReach.getState().choose('none')
    await ask('Add a queue')
    expect(sent()[2]).toMatchObject({ web: 'none' })
  })

  it('a message with files names the links of the message where the whole web is chosen, and the other two stands as they are', () => {
    expect((['web', 'links', 'none'] as const).map((stand) => [standWith(stand, true), standWith(stand, false)])).toEqual([['links', 'web'], ['links', 'links'], ['none', 'none']])
    useWebReach.getState().choose('web')
    expect([webAsked(CLAUDE, true, true), webAsked(CLAUDE, true)]).toEqual([{ web: 'links' }, { web: 'web' }])
  })

  it('while files wait and the whole web is chosen, the line under the row says what the message goes with and what that can cost', () => {
    expect(webCost('web', true, true)).toBe('With files, the agent reads only the links in your message. A page you link could get it to leak your files.')
    expect([webCost('links', true, true), webCost('none', true, true), webCost('web', true, false)]).toEqual([webCost('links', true), null, webCost('web', true)])
  })

  it('a message to an agent that is given no web names none, whatever the stand in use', async () => {
    const { agent, ask, sent } = await chatting()
    agent.chooseHarness('kiro')
    useWebReach.getState().choose('web')
    await ask('Read https://example.com/post')
    expect(sent()[0]).toMatchObject({ harness: 'kiro' })
    expect('web' in sent()[0]).toBe(false)
  })

  it('a turn about a tutorial names none, and neither does one with no agent', () => {
    expect(webAsked(CLAUDE, true)).toEqual({ web: 'links' })
    expect(webAsked(CLAUDE, false)).toEqual({})
    expect(webAsked(KIRO, true)).toEqual({})
    expect(webAsked(null, true)).toEqual({})
  })
})

describe('the row\'s words', () => {
  it('the three stands by their names, each with what the agent may then do', () => {
    expect(WEB_WORDS).toEqual({
      links: { name: 'Links I paste', does: 'The agent may read the sites whose addresses are in your message, and nothing else of the web.' },
      web: { name: 'The whole web', does: 'The agent may read and search the web as it needs.' },
      none: { name: 'No web', does: 'The agent reads nothing of the web.' },
    })
  })

  it('why the row is greyed for an agent that is given no web', () => {
    expect(noWebWords('Kiro CLI')).toBe('Kiro CLI reads nothing of the web: Superglass has no way to give it the web yet.')
  })

  it('what the stand in use can cost: with a folder one line for each stand that gives some web; with none, the whole web\'s own line; nothing at "No web"', () => {
    expect(webCost('links', true)).toBe('A page you link could get it to leak your files.')
    expect(webCost('web', true)).toBe('A page it reads could get it to leak your files.')
    expect(webCost('none', true)).toBeNull()
    expect(webCost('web', false)).toBe('A page it reads could get it to leak your drawings.')
    expect(webCost('links', false)).toBeNull()
    expect(webCost('none', false)).toBeNull()
    expect(WEB_IN_A_FOLDER).toEqual({ links: webCost('links', true), web: webCost('web', true) })
    expect(WHOLE_WEB_COST).toBe(webCost('web', false))
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentApiError } from '../../remote/agent'
import { parseHarnessList } from '../../remote/agent'
import type { AgentHarnessList } from '../../remote/agent'
import { storedElsewhere } from '../../store/doorTestkit'
import { memoryStorage } from '../../store/testkit'
import type { Told } from '../../tutorials/running'
import { applyEvent, beginTurn, emptyChat, saidAfter, tookFolder, turnAbandoned, turnAccepted, turnRestarted } from './chat'
import { FOLDER_KEY, forgetFolder } from './folderMemory'
import { recentFolders } from './recentFolders'
import { folderInUse, folderRefused, refusalWaits } from './store'
import { CLAUDE_FOLDER_NOTE, KEEPING, keptRecord, setup, TAKING_FOLDERS } from './testing/fakeAgent'

/**
 * The folder the agent works in, in the chat's store (docs/agent.md, "The folder the agent works in"), on a fake
 * server that records every request and a storage of this file's own where the browser has its memory: which
 * messages a folder travels with, whose it is, that it is remembered, and the line of the app's own that says
 * where the agent works, which is written when the server took a message and never before.
 */

let storage: ReturnType<typeof memoryStorage>

/** While a row says so, the door knows a key by other letters than the key is declared with. */
const door = vi.hoisted(() => ({ elsewhere: false }))
vi.mock('../../store/browserMemory', async (original) =>
  (await import('../../store/doorTestkit')).doorHearingElsewhere(await original<typeof import('../../store/browserMemory')>(), () => door.elsewhere),
)

beforeEach(() => {
  storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
})

afterEach(() => {
  vi.unstubAllGlobals()
  door.elsewhere = false
})

/** A store on a server that starts the agent in a folder, its list read. */
async function taking(list = TAKING_FOLDERS, overrides: Parameters<typeof setup>[0] = {}) {
  const world = setup(overrides)
  world.fake.harnessAnswer = () => list
  await world.agent.check()
  /** Sends a message and lets the agent finish it. */
  const ask = async (message: string) => {
    await world.agent.send(message)
    const turn = world.chat().turns.at(-1)
    if (turn?.id) world.fake.emit(world.chat().chatId, { type: 'done', turn: turn.id, ok: true, stopped: false })
  }
  /** The app's own lines, each with how many turns stand above it. */
  const lines = () => (world.chat().said ?? []).map((line) => [line.after, line.text])
  return { ...world, ask, lines, sent: () => world.fake.turns.map((turn) => turn.request) }
}

const W8 = 'From this message on the agent works in ~/code/shop.'

describe('the folder a message travels with', () => {
  it('reads from the list whether the server takes a folder, and what an agent is given in one', () => {
    const list = parseHarnessList({ default: 'claude', harnesses: [{ id: 'claude', name: 'Claude Code', installed: true, folderNote: CLAUDE_FOLDER_NOTE }, { id: 'kiro', installed: true, folderNote: 7 }], folders: true })
    expect(list.folders).toBe(true)
    expect(list.harnesses.map((harness) => harness.folderNote)).toEqual([CLAUDE_FOLDER_NOTE, undefined])
    // Only the word itself counts, as for the list's other words.
    for (const folders of [undefined, false, 'true', 1]) expect('folders' in parseHarnessList({ harnesses: [], folders }), String(folders)).toBe(false)
  })

  it('travels with the turn as it was written, where one is set', async () => {
    const { agent, ask, sent, state } = await taking()
    expect(state().takesFolders).toBe(true)
    agent.chooseFolder('  ~/code/My shop ')
    await ask('Document this codebase')
    expect(sent()[0]).toMatchObject({ diagram: 'checkout', message: 'Document this codebase', folder: '~/code/My shop' })
    // Emptied: the next turn names none.
    agent.chooseFolder('')
    await ask('And now?')
    expect('folder' in sent()[1]).toBe(false)
  })

  it('does not travel to a server that takes none, and such a server\'s chat is as it always was', async () => {
    storage.items.set(FOLDER_KEY, '{"checkout":{"folder":"~/code/shop"}}')
    const { ask, sent, state, chat } = await taking(KEEPING)
    expect(state().takesFolders).toBe(false)
    expect(folderInUse(state(), 'checkout')).toBeNull()
    await ask('Explain this diagram')
    expect('folder' in sent()[0]).toBe(false)
    expect(chat().said).toBeUndefined()
    expect('folder' in chat()).toBe(false)
  })

  it('does not travel with a turn about a tutorial', async () => {
    storage.items.set(FOLDER_KEY, '{"(tutorial)":{"folder":"/x"},"checkout":{"folder":"~/code/shop"}}')
    const tutorial = (): Told => ({ title: 'First steps', task: { number: 1, of: 9, say: 'Zoom in.', byPerson: false }, finished: false, left: false, lines: () => ['The tutorial "First steps" is open.'] })
    const { agent, world, ask, sent, chat } = await taking(TAKING_FOLDERS, { tutorial })
    world.diagram = null
    agent.chooseFolder('/y')
    await ask('What now?')
    expect(sent()[0].tutorial).toEqual({ lines: ['The tutorial "First steps" is open.'] })
    expect('folder' in sent()[0]).toBe(false)
    expect(chat().said).toBeUndefined()
    // Nothing was set for a chat that is about no diagram.
    expect(JSON.parse(storage.items.get(FOLDER_KEY) ?? '')).toEqual({ '(tutorial)': { folder: '/x' }, checkout: { folder: '~/code/shop' } })
  })

  it('is the diagram\'s: one diagram\'s folder is not sent for another', async () => {
    const { agent, world, ask, sent, state } = await taking()
    agent.chooseFolder('~/code/shop')
    world.diagram = 'flow'
    expect(folderInUse(state(), 'flow')).toBeNull()
    await ask('Explain this diagram')
    expect(sent()[0].diagram).toBe('flow')
    expect('folder' in sent()[0]).toBe(false)
    agent.chooseFolder('/Volumes/work/flow')
    world.diagram = 'checkout'
    await ask('Document this codebase')
    expect(sent()[1]).toMatchObject({ diagram: 'checkout', folder: '~/code/shop' })
    // Each diagram has its own; the one a message was taken with has its note away since (the app's line says it now).
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop', noted: true, given: CLAUDE_FOLDER_NOTE }, flow: { folder: '/Volumes/work/flow' } })
  })

  it('is back in a store made anew over the same memory, and gone when it was emptied', async () => {
    const first = await taking()
    first.agent.chooseFolder('~/code/shop')
    expect(storage.items.get(FOLDER_KEY)).toBe('{"checkout":{"folder":"~/code/shop"}}')
    const second = await taking()
    expect(folderInUse(second.state(), 'checkout')).toBe('~/code/shop')
    second.agent.chooseFolder('')
    expect(storage.items.has(FOLDER_KEY)).toBe(false)
    expect(folderInUse((await taking()).state(), 'checkout')).toBeNull()
  })

  it('says to a screen reader that the folder is checked later, and nothing as a fact; the same text again says and writes nothing', async () => {
    const { agent, state, chat } = await taking()
    const before = state().announcement.n
    agent.chooseFolder('~/code/shop')
    expect(state().announcement).toEqual({ n: before + 1, text: 'Folder for this diagram: ~/code/shop. It is checked when you send a message.' })
    // No line of the conversation is written for a text that was handed over.
    expect(chat()).toBeNull()
    const kept = storage.items.get(FOLDER_KEY)
    const folders = state().folders
    // The memory is read anew at every change: it is marked by a spelling that reads as the same folders and that no write would leave.
    const untouched = '{ "checkout": { "folder": "~/code/shop" } }'
    storage.items.set(FOLDER_KEY, untouched)
    agent.chooseFolder('~/code/shop')
    agent.chooseFolder(' ~/code/shop ')
    expect(state().announcement.n).toBe(before + 1)
    expect(state().folders).toBe(folders)
    expect(storage.items.get(FOLDER_KEY)).toBe(untouched)
    storage.items.set(FOLDER_KEY, kept ?? '')
    agent.chooseFolder('')
    expect(state().announcement).toEqual({ n: before + 2, text: 'No folder for this diagram: the agent sees the diagram and no files.' })
  })
})

describe('the line that says where the agent works', () => {
  it('stands above a chat\'s first message that the server took with a folder, and is written when the server took it', async () => {
    const { agent, fake, chat, lines } = await taking()
    agent.chooseFolder('~/code/shop')
    let answer: () => void = () => undefined
    fake.slow = new Promise<void>((resolve) => {
      answer = resolve
    })
    const sending = agent.send('Document this codebase')
    await Promise.resolve()
    // On its way: nothing is said yet.
    expect(chat().turns).toHaveLength(1)
    expect(lines()).toEqual([])
    answer()
    await sending
    expect(lines()).toEqual([[0, W8]])
    expect(saidAfter(chat(), 0).map((line) => line.text)).toEqual([W8])
    expect(chat().folder).toBe('~/code/shop')
  })

  it('says nothing for the same folder again, and says a change to another folder and to none above the message it came with', async () => {
    const { agent, ask, lines } = await taking()
    agent.chooseFolder('~/code/shop')
    await ask('one')
    await ask('two')
    expect(lines()).toEqual([[0, W8]])
    agent.chooseFolder('/Volumes/work/flow')
    await ask('three')
    agent.chooseFolder('')
    await ask('four')
    await ask('five')
    expect(lines()).toEqual([
      [0, W8],
      [2, 'From this message on the agent works in /Volumes/work/flow. It is told the last part of this chat again.'],
      [3, 'From this message on the agent works in no folder of yours. It is told the last part of this chat again.'],
    ])
  })

  it('a chat that began with no folder says the first folder as a change: the agent is told the chat again', async () => {
    const { agent, ask, lines, chat } = await taking()
    await ask('one')
    expect(lines()).toEqual([])
    expect(chat().folder).toBeNull()
    agent.chooseFolder('~/code/shop')
    await ask('two')
    expect(lines()).toEqual([[1, 'From this message on the agent works in ~/code/shop. It is told the last part of this chat again.']])
  })

  it('writes no line where the server refused the message, and the first message it takes after says the folder', async () => {
    const { agent, fake, chat, lines, sent } = await taking()
    agent.chooseFolder('~/code/shpo')
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'There is no folder at "~/code/shpo" on the computer this server runs on. Check the path, then send the message again.', 422, 'folder-not-found')
    }
    await agent.send('Document this codebase')
    expect(chat().turns[0]).toMatchObject({ status: 'failed', error: 'There is no folder at "~/code/shpo" on the computer this server runs on. Check the path, then send the message again.' })
    expect(lines()).toEqual([])
    expect('folder' in chat()).toBe(false)
    // The field corrected, "Try again": it goes with what the header shows now.
    fake.startAnswer = null
    agent.chooseFolder('~/code/shop')
    await agent.retry(chat().turns[0].key)
    expect(sent().map((request) => request.folder)).toEqual(['~/code/shpo', '~/code/shop'])
    expect(lines()).toEqual([[1, W8]])
  })

  it('stands plainly above this page\'s first message with a folder in a chat whose earlier turn was started elsewhere and is only followed', () => {
    const followed = applyEvent(emptyChat('followed-1', 'checkout'), { type: 'text', turn: '7', delta: 'It is a checkout.' }, 0)
    const chat = beginTurn(followed, 'And the tests?', 0)
    expect((tookFolder(chat, chat.turns[1].key, '~/code/shop').said ?? []).map((line) => [line.after, line.text])).toEqual([[1, W8]])
  })
})

/** The two ways a chat of one finished turn comes to a page that does not know its last folder, each with `folder` in the field. */
const CAME_BACK = {
  'taken up from History': async (folder: string) => {
    const world = await taking()
    world.agent.chooseFolder(folder)
    world.fake.records.set('kept-1', keptRecord('kept-1'))
    expect(await world.agent.takeUp('kept-1')).toBe(true)
    return world
  },
  'that came back after the page was loaded again': async (folder: string) => {
    const before = await taking()
    before.agent.chooseFolder(folder)
    await before.ask('Explain this diagram')
    // A store made anew over the same memory of the tab and of the browser; the server has the chat.
    const world = await taking(TAKING_FOLDERS, { session: before.session })
    world.fake.records.set(before.chat().chatId, keptRecord(before.chat().chatId))
    await world.agent.openChat('checkout')
    return world
  },
}

describe.each(Object.entries(CAME_BACK))('the line that says where the agent works, in a chat %s', (_, cameBack) => {
  it('stands plainly above the first message that the server takes with a folder, after the line that came with the chat; the same folder again adds none, and an emptied field is said as a change', async () => {
    const { agent, ask, lines, chat } = await cameBack('~/code/shop')
    // What the agent will know of the chat, and nothing of a folder.
    const stood = lines()
    expect(stood.map(([after, text]) => [after, String(text).includes('works in')])).toEqual([[1, false]])
    await ask('And the tests?')
    expect(lines()).toEqual([...stood, [1, W8]])
    await ask('And the build?')
    expect(lines()).toEqual([...stood, [1, W8]])
    expect(chat().folder).toBe('~/code/shop')
    agent.chooseFolder('')
    await ask('And now?')
    expect(lines().at(-1)).toEqual([3, 'From this message on the agent works in no folder of yours. It is told the last part of this chat again.'])
  })

  it('says nothing above a first message taken with no folder, and a folder set after it as a change: the agent is told the chat again', async () => {
    const { agent, ask, lines, chat } = await cameBack('')
    const stood = lines()
    await ask('And the tests?')
    expect(lines()).toEqual(stood)
    expect(chat().folder).toBeNull()
    agent.chooseFolder('~/code/shop')
    await ask('And the build?')
    expect(lines()).toEqual([...stood, [2, 'From this message on the agent works in ~/code/shop. It is told the last part of this chat again.']])
  })

  it('says a long path cut in its middle and keeps it whole beside it', async () => {
    const long = '/home/ada/checkouts/customers/northwind/services/billing-and-invoices'
    const { ask, chat } = await cameBack(long)
    await ask('And the tests?')
    const { text, whole } = (chat().said ?? []).at(-1)!
    expect({ text, whole }).toEqual({ text: 'From this message on the agent works in /home/ada/checkouts/…illing-and-invoices.', whole: `From this message on the agent works in ${long}.` })
  })

  it('is not written where the server refuses the message, and stands above the message that it takes after', async () => {
    const { agent, fake, chat, lines } = await cameBack('~/code/shpo')
    const stood = lines()
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'There is no folder at "~/code/shpo" on the computer this server runs on. Check the path, then send the message again.', 422, 'folder-not-found')
    }
    await agent.send('And the tests?')
    expect(chat().turns.at(-1)).toMatchObject({ status: 'failed' })
    expect(lines()).toEqual(stood)
    fake.startAnswer = null
    agent.chooseFolder('~/code/shop')
    await agent.retry(chat().turns.at(-1)!.key)
    expect(lines()).toEqual([...stood, [2, W8]])
  })
})

describe('the note about a folder', () => {
  it('"Put away" is kept with the folder, and gone with another', async () => {
    const { agent, state } = await taking()
    agent.chooseFolder('~/code/shop')
    agent.putFolderNoteAway(null)
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop', noted: true } })
    expect(storage.items.get(FOLDER_KEY)).toBe('{"checkout":{"folder":"~/code/shop","noted":true}}')
    expect((await taking()).state().folders.checkout.noted).toBe(true)
    agent.chooseFolder('~/code/other')
    expect(state().folders).toEqual({ checkout: { folder: '~/code/other' } })
    // With no folder set there is nothing to put away.
    agent.chooseFolder('')
    agent.putFolderNoteAway(null)
    expect(state().folders).toEqual({})
  })
})

describe('the note about a folder, once the server has answered for it', () => {
  it('the app\'s own line says a long path cut in its middle, as the note does; the message travels with it whole', async () => {
    const { agent, ask, lines, sent } = await taking()
    const long = '/home/ada/checkouts/customers/northwind/services/billing-and-invoices'
    agent.chooseFolder(long)
    await ask('Document this codebase')
    expect(sent()[0].folder).toBe(long)
    expect(lines()).toEqual([[0, 'From this message on the agent works in /home/ada/checkouts/…illing-and-invoices.']])
  })

  it('the line that cut a path keeps the path whole beside it, for a resting pointer and a screen reader; a line that cut nothing keeps none', async () => {
    const { agent, ask, chat } = await taking()
    const long = '/home/ada/checkouts/customers/northwind/services/billing-and-invoices'
    agent.chooseFolder(long)
    await ask('Document this codebase')
    agent.chooseFolder('~/code/shop')
    await ask('And this one?')
    agent.chooseFolder(`${long}/api`)
    await ask('And its API?')
    expect((chat().said ?? []).map(({ text, whole }) => ({ text, whole }))).toEqual([
      { text: 'From this message on the agent works in /home/ada/checkouts/…illing-and-invoices.', whole: `From this message on the agent works in ${long}.` },
      { text: 'From this message on the agent works in ~/code/shop. It is told the last part of this chat again.', whole: undefined },
      { text: 'From this message on the agent works in /home/ada/checkouts/…ng-and-invoices/api. It is told the last part of this chat again.', whole: `From this message on the agent works in ${long}/api. It is told the last part of this chat again.` },
    ])
  })

  it('goes by itself when the server has taken a message with that folder, with the sentence of the agent that answers on it, and comes again with another folder', async () => {
    const { agent, ask, state } = await taking()
    agent.chooseHarness('claude')
    agent.chooseFolder('~/code/shop')
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop' } })
    await ask('Document this codebase')
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop', noted: true, given: CLAUDE_FOLDER_NOTE } })
    expect(JSON.parse(storage.items.get(FOLDER_KEY) ?? '{}')).toEqual({ checkout: { folder: '~/code/shop', noted: true, given: CLAUDE_FOLDER_NOTE } })
    agent.chooseFolder('~/code/other')
    expect(state().folders).toEqual({ checkout: { folder: '~/code/other' } })
  })

  it('a text the server refused is held as refused for that text and that agent, and no longer once a message is taken', async () => {
    const { agent, fake, chat, state } = await taking()
    agent.chooseHarness('claude')
    agent.chooseFolder('~/code/shpo')
    expect(folderRefused(state(), 'checkout')).toBe(false)
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'There is no folder at "~/code/shpo" on the computer this server runs on. Check the path, then send the message again.', 422, 'folder-not-found')
    }
    await agent.send('Document this codebase')
    expect(state().refusedFolders).toEqual({ checkout: { folder: '~/code/shpo', harness: 'claude' } })
    expect(folderRefused(state(), 'checkout')).toBe(true)
    // Nothing was put away: the note is back with another text, and with another agent.
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shpo' } })
    agent.chooseFolder('~/code/shop')
    expect(folderRefused(state(), 'checkout')).toBe(false)
    agent.chooseFolder('~/code/shpo')
    expect(folderRefused(state(), 'checkout')).toBe(true)
    agent.chooseHarness('kiro')
    expect(folderRefused(state(), 'checkout')).toBe(false)
    agent.chooseHarness('claude')
    // Taken at last: nothing is held as refused, and the note went by itself.
    fake.startAnswer = null
    await agent.retry(chat().turns[0].key)
    expect(state().refusedFolders).toEqual({})
    expect(state().folders.checkout).toMatchObject({ folder: '~/code/shpo', noted: true })
  })

  it('a message refused for its folder waits for "Try again" whatever the field and the agent are then, until it is sent again and taken, or the chat is left', async () => {
    const { agent, fake, chat, state } = await taking()
    agent.chooseHarness('claude')
    agent.chooseFolder('~/code/shpo')
    expect(refusalWaits(state(), 'checkout')).toBe(false)
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'There is no folder at "~/code/shpo" on the computer this server runs on. Check the path, then send the message again.', 422, 'folder-not-found')
    }
    await agent.send('Document this codebase')
    expect(refusalWaits(state(), 'checkout')).toBe(true)
    // The field corrected, another agent chosen: the refused message is still the chat's last.
    agent.chooseFolder('~/code/shop')
    agent.chooseHarness('kiro')
    expect(folderRefused(state(), 'checkout')).toBe(false)
    expect(refusalWaits(state(), 'checkout')).toBe(true)
    // Refused once more, with the corrected text: it waits on.
    await agent.retry(chat().turns[0].key)
    expect(refusalWaits(state(), 'checkout')).toBe(true)
    // A new chat has no message that waits.
    agent.newChat()
    expect(refusalWaits(state(), 'checkout')).toBe(false)
    // Refused again and then taken: nothing waits.
    await agent.send('Document this codebase')
    expect(refusalWaits(state(), 'checkout')).toBe(true)
    fake.startAnswer = null
    await agent.retry(chat().turns[0].key)
    expect(refusalWaits(state(), 'checkout')).toBe(false)
  })

  it('a refusal that is not about the folder holds nothing as refused', async () => {
    const { agent, fake, state } = await taking()
    agent.chooseFolder('~/code/shop')
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'The model "x" is not on the list.', 400, 'unknown-model')
    }
    await agent.send('Document this codebase')
    expect(state().refusedFolders).toEqual({})
  })
})

describe('the folders chosen before', () => {
  it('a folder that is chosen is remembered as the newest, whichever diagram it was chosen for; an emptied field remembers nothing', async () => {
    const { agent, world } = await taking()
    agent.chooseFolder('~/code/shop')
    world.diagram = 'flow'
    agent.chooseFolder('/Volumes/work/flow')
    agent.chooseFolder('')
    expect(recentFolders()).toEqual(['/Volumes/work/flow', '~/code/shop'])
    agent.chooseFolder('~/code/shop')
    expect(recentFolders()).toEqual(['~/code/shop', '/Volumes/work/flow'])
  })

  it('a folder the server refuses for the folder\'s own sake leaves the list; one refused because the agent takes no folder stays on it', async () => {
    const { agent, fake } = await taking()
    agent.chooseFolder('~/code/shop')
    agent.chooseFolder('~/code/shpo')
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'There is no folder at "~/code/shpo" on the computer this server runs on. Check the path, then send the message again.', 422, 'folder-not-found')
    }
    await agent.send('Document this codebase')
    expect(recentFolders()).toEqual(['~/code/shop'])
    agent.chooseFolder('~/code/shop')
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'Kiro CLI cannot be started in a folder.', 422, 'harness-no-folder')
    }
    await agent.send('Document it again')
    expect(recentFolders()).toEqual(['~/code/shop'])
  })
})

describe('the folder with two tabs of one browser open', () => {
  const kept = (): unknown => JSON.parse(storage.items.get(FOLDER_KEY) ?? '{}')

  it('a folder emptied in one tab is not written back by the other: every change reads the memory anew and changes one entry', async () => {
    storage.items.set(FOLDER_KEY, '{"checkout":{"folder":"~/code/shop","noted":true}}')
    const one = await taking()
    const two = await taking()
    two.world.diagram = 'flow'
    // Tab one empties the folder of "checkout"…
    one.agent.chooseFolder('')
    expect(storage.items.has(FOLDER_KEY)).toBe(false)
    // …and tab two, which read the memory before that, sets another diagram's folder and puts its note away.
    two.agent.chooseFolder('/Volumes/work/flow')
    expect(kept()).toEqual({ flow: { folder: '/Volumes/work/flow' } })
    two.agent.putFolderNoteAway(null)
    expect(kept()).toEqual({ flow: { folder: '/Volumes/work/flow', noted: true } })
    // Tab two holds what is kept now: no folder for "checkout" there either.
    expect(folderInUse(two.state(), 'checkout')).toBeNull()
    // A store made anew over the memory (a reload): the emptied one stays empty.
    const reloaded = await taking()
    expect(folderInUse(reloaded.state(), 'checkout')).toBeNull()
    expect(folderInUse(reloaded.state(), 'flow')).toBe('/Volumes/work/flow')
  })

  it('a folder set in one tab is not dropped by a change in the other', async () => {
    const one = await taking()
    const two = await taking()
    two.world.diagram = 'flow'
    one.agent.chooseFolder('~/code/shop')
    two.agent.chooseFolder('/Volumes/work/flow')
    expect(kept()).toEqual({ checkout: { folder: '~/code/shop' }, flow: { folder: '/Volumes/work/flow' } })
    one.agent.putFolderNoteAway(null)
    expect(kept()).toEqual({ checkout: { folder: '~/code/shop', noted: true }, flow: { folder: '/Volumes/work/flow' } })
  })

  it('hears what another tab changed: at the browser\'s word that the key changed, or that all it kept was cleared, the memory is read anew', async () => {
    const page = new EventTarget()
    vi.stubGlobal('window', page)
    const told = (key: string | null): void => void page.dispatchEvent(Object.assign(new Event('storage'), { key }))
    const { state } = await taking()
    storage.items.set(FOLDER_KEY, '{"checkout":{"folder":"~/code/other"}}')
    // Another key's change is not this memory's.
    told('superglass.agent.harness')
    expect(folderInUse(state(), 'checkout')).toBeNull()
    told(FOLDER_KEY)
    expect(folderInUse(state(), 'checkout')).toBe('~/code/other')
    storage.items.delete(FOLDER_KEY)
    told(null)
    expect(folderInUse(state(), 'checkout')).toBeNull()
  })

  it('a listener hears a key by the door\'s answer, not by its letters', async () => {
    const page = new EventTarget()
    vi.stubGlobal('window', page)
    const told = (key: string): void => void page.dispatchEvent(Object.assign(new Event('storage'), { key }))
    door.elsewhere = true
    const { state } = await taking()
    storage.items.set(FOLDER_KEY, '{"checkout":{"folder":"~/code/other"}}')
    // The letters that the key is declared with are nobody's to a door that knows it by others.
    told(FOLDER_KEY)
    expect(folderInUse(state(), 'checkout')).toBeNull()
    told(storedElsewhere(FOLDER_KEY))
    expect(folderInUse(state(), 'checkout')).toBe('~/code/other')
  })
})

describe('the folder where the browser cannot write its storage', () => {
  const refused = (name: string) => (): never => {
    throw new DOMException('The browser refused.', name)
  }
  /** A browser that blocks its storage for the page: nothing is read and nothing is written. */
  const forbidden = () => ({ getItem: refused('SecurityError'), setItem: refused('SecurityError'), removeItem: refused('SecurityError') })
  /** A storage that is full: what it holds is read, and nothing more is written. */
  const full = (held: Record<string, string>) => ({ ...memoryStorage(held), setItem: refused('QuotaExceededError') })
  const folders = (requests: Array<{ folder?: string }>): Array<string | undefined> => requests.map((request) => request.folder)

  it('forbidden: a folder set lasts every message of the page\'s life, and the note that went with the first stays away', async () => {
    vi.stubGlobal('localStorage', forbidden())
    const { agent, ask, sent, state } = await taking()
    agent.chooseFolder('~/code/shop')
    for (const message of ['One', 'Two', 'Three']) await ask(message)
    expect(folders(sent())).toEqual(['~/code/shop', '~/code/shop', '~/code/shop'])
    expect(state().folders).toMatchObject({ checkout: { folder: '~/code/shop', noted: true } })
  })

  it('forbidden: "Put away" puts the note away and leaves the field as it is; a replaced folder stays replaced, and an emptied one empty', async () => {
    vi.stubGlobal('localStorage', forbidden())
    const { agent, ask, sent, state } = await taking()
    agent.chooseFolder('~/code/shop')
    agent.putFolderNoteAway(null)
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop', noted: true } })
    agent.chooseFolder('~/code/other')
    await ask('One')
    await ask('Two')
    expect(folders(sent())).toEqual(['~/code/other', '~/code/other'])
    agent.chooseFolder('')
    await ask('Three')
    expect('folder' in sent()[2]).toBe(false)
    expect(state().folders).toEqual({})
  })

  it('full: a folder that replaced a kept one stays replaced after the message it went with, though the browser still keeps the old one', async () => {
    const kept = '{"checkout":{"folder":"/old","noted":true}}'
    const storage = full({ [FOLDER_KEY]: kept })
    vi.stubGlobal('localStorage', storage)
    const { agent, ask, sent, state } = await taking()
    expect(folderInUse(state(), 'checkout')).toBe('/old')
    agent.chooseFolder('/a/longer/new/folder')
    await ask('One')
    await ask('Two')
    expect(folders(sent())).toEqual(['/a/longer/new/folder', '/a/longer/new/folder'])
    expect(state().folders).toMatchObject({ checkout: { folder: '/a/longer/new/folder', noted: true } })
    expect(storage.items.get(FOLDER_KEY)).toBe(kept)
  })

  it('full, with two tabs: another tab\'s write that the browser took does not throw away what this tab holds; what the other tab changed is heard', async () => {
    const page = new EventTarget()
    vi.stubGlobal('window', page)
    const storage = full({ [FOLDER_KEY]: '{"checkout":{"folder":"/old"},"flow":{"folder":"/flow"}}' })
    vi.stubGlobal('localStorage', storage)
    const { agent, ask, sent, state } = await taking()
    // The browser does not take the longer text: the tab holds it as its own.
    agent.chooseFolder('/a/longer/new/folder')
    // Another tab empties another diagram's folder, a shorter text, which the browser takes.
    storage.items.set(FOLDER_KEY, '{"checkout":{"folder":"/old"}}')
    page.dispatchEvent(Object.assign(new Event('storage'), { key: FOLDER_KEY }))
    expect(state().folders).toEqual({ checkout: { folder: '/a/longer/new/folder' } })
    await ask('One')
    expect(folders(sent())).toEqual(['/a/longer/new/folder'])
    // And a folder this tab emptied while it held its own is not brought back by what the browser still keeps.
    agent.chooseFolder('')
    page.dispatchEvent(Object.assign(new Event('storage'), { key: FOLDER_KEY }))
    expect(state().folders).toEqual({})
  })

  it('a store that was put away no longer hears of a forgotten folder', async () => {
    vi.stubGlobal('localStorage', forbidden())
    const { agent, state } = await taking()
    agent.chooseFolder('~/code/shop')
    agent.dispose()
    forgetFolder('checkout')
    expect(state().folders).toEqual({ checkout: { folder: '~/code/shop' } })
  })

  it('what the tab holds as refused under a diagram\'s id is forgotten with the folder', async () => {
    const { agent, fake, state } = await taking()
    agent.chooseFolder('~/code/shpo')
    fake.startAnswer = () => {
      throw new AgentApiError('refused', 'There is no folder at "~/code/shpo" on the computer this server runs on.', 422, 'folder-not-found')
    }
    await agent.send('Document this codebase')
    expect(state().refusedFolders).toHaveProperty('checkout')
    forgetFolder('checkout')
    expect(state().refusedFolders).toEqual({})
  })

  it('a diagram saved to the workspace is forgotten in what the tab holds too', async () => {
    vi.stubGlobal('localStorage', forbidden())
    const { agent, state } = await taking()
    agent.chooseFolder('~/code/shop')
    forgetFolder('checkout')
    expect(state().folders).toEqual({})
  })
})

describe('the folder of a diagram that was just saved to the workspace', () => {
  it('is none: what the browser kept under the id the diagram was given was an earlier diagram\'s, and is forgotten with its "Put away"', async () => {
    storage.items.set(FOLDER_KEY, '{"saved-diagram":{"folder":"~/code/old","noted":true},"checkout":{"folder":"~/code/shop"}}')
    // The save forgets as the app's own does, where the id is given (./workspace.ts): the store hears it.
    const saveToWorkspace = async (): Promise<string> => {
      world.diagram = 'saved-diagram'
      forgetFolder('saved-diagram')
      return 'saved-diagram'
    }
    const { agent, world, state } = await taking(TAKING_FOLDERS, { saveToWorkspace })
    world.diagram = null
    await agent.save()
    expect(world.diagram).toBe('saved-diagram')
    expect(folderInUse(state(), 'saved-diagram')).toBeNull()
    expect(JSON.parse(storage.items.get(FOLDER_KEY) ?? '{}')).toEqual({ checkout: { folder: '~/code/shop' } })
    // A folder set for it now is a new one: its note hangs.
    agent.chooseFolder('~/code/new')
    expect(state().folders['saved-diagram']).toEqual({ folder: '~/code/new' })
  })
})

const TOLD_AGAIN = ' It is told the last part of this chat again.'
const BACK_REMEMBERED = 'You are back in this chat. Claude Code remembers it.'

/** A server that says at the start of every turn how the agent takes the chat up, with what a row needs of it. */
async function saying(list: AgentHarnessList = { ...TAKING_FOLDERS, began: true }) {
  const world = await taking(list)
  /** The lines of the app's own that the conversation shows, top to bottom. */
  const shown = () => Array.from({ length: world.chat().turns.length + 1 }, (_, after) => saidAfter(world.chat(), after).map((line) => line.text)).flat()
  /** The server's word for the chat's last turn, numbered as the first event of that turn. */
  const began = (chat: 'remembered' | 'told' | 'new') => world.fake.emit(world.chat().chatId, { type: 'began', turn: world.chat().turns.at(-1)!.id!, chat, seq: 1 })
  /** A chat taken up from History that the agent in use remembers, with `folder` in the field. */
  const takenUp = async (folder: string) => {
    world.agent.chooseFolder(folder)
    world.fake.records.set('kept-1', keptRecord('kept-1', { remembers: 'claude' }))
    // The kept chat holds turn 1: the server names the next one 2.
    world.fake.n = 1
    expect(await world.agent.takeUp('kept-1')).toBe(true)
    expect(shown()).toEqual([BACK_REMEMBERED])
  }
  return { ...world, shown, began, takenUp }
}

describe('the line that says where the agent works, on a server that says how each turn begins', () => {
  it('in a chat taken up that the agent remembers, a message in a folder that the server tells again says so, under the line of the take-up', async () => {
    const { agent, shown, began, takenUp } = await saying()
    await takenUp('~/code/other')
    await agent.send('And the tests?')
    // The server took the message: the line waits for its word.
    expect(shown()).toEqual([BACK_REMEMBERED])
    began('told')
    expect(shown()).toEqual([BACK_REMEMBERED, `From this message on the agent works in ~/code/other.${TOLD_AGAIN}`])
  })

  it('the same where the agent goes on in its own session: the line says the folder and no more', async () => {
    const { agent, shown, began, takenUp } = await saying()
    await takenUp('~/code/other')
    await agent.send('And the tests?')
    began('remembered')
    expect(shown()).toEqual([BACK_REMEMBERED, 'From this message on the agent works in ~/code/other.'])
  })

  it('a folder written another way than the chat\'s last: plainly where the agent goes on in its session, and with the retelling where it is told again', async () => {
    for (const [word, end] of [['remembered', ''], ['told', TOLD_AGAIN]] as const) {
      const { agent, ask, shown, began } = await saying()
      agent.chooseFolder('~/code/shop')
      await ask('one')
      agent.chooseFolder('/home/ada/code/shop')
      await agent.send('two')
      began(word)
      expect(shown()).toEqual([W8, `From this message on the agent works in /home/ada/code/shop.${end}`])
    }
  })

  it('the word before the server\'s answer and after it: one line, the same sentence; the word again changes nothing', async () => {
    const line = `From this message on the agent works in ~/code/other.${TOLD_AGAIN}`
    // Before: the stream is ahead of the answer to the request.
    const early = await saying()
    await early.takenUp('~/code/other')
    let answer: () => void = () => undefined
    early.fake.slow = new Promise<void>((resolve) => {
      answer = resolve
    })
    const sending = early.agent.send('And the tests?')
    await Promise.resolve()
    early.fake.emit(early.chat().chatId, { type: 'began', turn: '2', chat: 'told', seq: 1 })
    expect(early.shown()).toEqual([BACK_REMEMBERED])
    answer()
    await sending
    expect(early.shown()).toEqual([BACK_REMEMBERED, line])
    // After: nothing is shown until the word.
    const late = await saying()
    await late.takenUp('~/code/other')
    await late.agent.send('And the tests?')
    expect(late.shown()).toEqual([BACK_REMEMBERED])
    late.began('told')
    for (const world of [early, late]) {
      world.began('remembered')
      world.fake.emit(world.chat().chatId, { type: 'began', turn: world.chat().turns.at(-1)!.id!, chat: 'new' })
      expect(world.shown()).toEqual([BACK_REMEMBERED, line])
      expect(world.chat().said).toHaveLength(2)
    }
  })

  it('a long path is cut in its middle and kept whole beside it, and both follow the word', async () => {
    const long = '/home/ada/checkouts/customers/northwind/services/billing-and-invoices'
    const { agent, chat, began, takenUp } = await saying()
    await takenUp(long)
    await agent.send('And the tests?')
    began('told')
    const { text, whole } = saidAfter(chat(), 1).at(-1)!
    expect({ text, whole }).toEqual({ text: `From this message on the agent works in /home/ada/checkouts/…illing-and-invoices.${TOLD_AGAIN}`, whole: `From this message on the agent works in ${long}.${TOLD_AGAIN}` })
  })

  it('the same folder again gets no line, whatever the word', async () => {
    const { agent, ask, shown, began } = await saying()
    agent.chooseFolder('~/code/shop')
    await ask('one')
    await agent.send('two')
    began('told')
    expect(shown()).toEqual([W8])
  })

  it('where no word comes, the line is said as the page knows once the turn says anything else or ends, and does not change after', async () => {
    const { agent, fake, chat, shown, began, takenUp } = await saying()
    await takenUp('~/code/other')
    await agent.send('And the tests?')
    expect(shown()).toEqual([BACK_REMEMBERED])
    fake.emit(chat().chatId, { type: 'text', turn: chat().turns.at(-1)!.id!, delta: 'They pass.', seq: 1 })
    const plain = [BACK_REMEMBERED, 'From this message on the agent works in ~/code/other.']
    expect(shown()).toEqual(plain)
    began('told')
    expect(shown()).toEqual(plain)
  })

  it('a turn that is given up before its first word shows the line, and the line stays when the turn comes back and says how it began', () => {
    const sent = beginTurn(emptyChat('gave-up', 'checkout'), 'Document this', 0)
    const key = sent.turns[0].key
    const taken = tookFolder(turnAccepted(sent, key, '1'), key, '~/code/shop', true)
    expect(saidAfter(taken, 0)).toEqual([])
    const back = applyEvent(turnRestarted(turnAbandoned(taken, key, 'failed', 'The server is not answering.'), '1'), { type: 'began', turn: '1', chat: 'told', seq: 1 }, 0)
    expect(saidAfter(back, 0).map((line) => line.text)).toEqual([W8])
  })

  it('a server whose list does not say it: the line stands at the answer as before, and a word that comes after changes nothing', async () => {
    const { agent, shown, began, takenUp } = await saying(TAKING_FOLDERS)
    await takenUp('~/code/other')
    await agent.send('And the tests?')
    const plain = [BACK_REMEMBERED, 'From this message on the agent works in ~/code/other.']
    expect(shown()).toEqual(plain)
    began('told')
    expect(shown()).toEqual(plain)
  })
})

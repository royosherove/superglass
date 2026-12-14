import { beforeEach, describe, expect, it } from 'vitest'
import { FILES_A_MESSAGE } from '../../api/chatFiles'
import { AgentApiError } from '../../remote/agent'
import type { AgentHarnessList } from '../../remote/agent'
import { setup, TAKING_FOLDERS } from './testing/fakeAgent'
import { DEFAULT_WEB_STAND, useWebReach } from './webReach'
import { FILES_NEED_FOLDER, tooManyFiles } from './words'

/** The files that wait above the message box, in the chat's store: on the fake server. */

const FOLDER = '/Users/you/code/shop'
const PAGE = `${FOLDER}/site/index.html`
const PHOTO = `${FOLDER}/photo.png`
/** A server that starts the agent in a folder and takes files with a message; its first agent is given the web. */
const TAKING_FILES: AgentHarnessList = { ...TAKING_FOLDERS, files: true, harnesses: TAKING_FOLDERS.harnesses.map((harness, at) => (at === 0 ? { ...harness, web: true } : harness)) }

/** A chat on such a server, the list read and the folder chosen. */
async function taking(list: AgentHarnessList = TAKING_FILES) {
  const world = setup()
  world.fake.harnessAnswer = () => list
  await world.agent.check()
  await world.agent.openChat('checkout')
  world.agent.chooseFolder(FOLDER)
  return world
}
const posted = (fake: { turns: Array<{ request: { files?: string[]; folder?: string; web?: string } }> }) => fake.turns.map(({ request }) => [request.files, request.folder, request.web])

beforeEach(() => useWebReach.setState({ stand: DEFAULT_WEB_STAND }))

describe('files added to the next message of a chat', () => {
  it('wait above its box in the order they came, the same path once, and a screen reader hears how many came', async () => {
    const { agent, state } = await taking()
    agent.layFiles('checkout', [PAGE, PHOTO], null)
    agent.layFiles('checkout', [PHOTO], null)
    expect(state().files.checkout).toEqual([PAGE, PHOTO])
    expect(state().announcement.text).toBe('2 files added to your next message.')
  })

  it('are as many as a message takes: what comes after is not held, and the sentence that came with them stands', async () => {
    const { agent, state } = await taking()
    const nine = Array.from({ length: FILES_A_MESSAGE + 1 }, (_, at) => `${FOLDER}/${at}.md`)
    agent.layFiles('checkout', nine, tooManyFiles(1))
    expect(state().files.checkout).toEqual(nine.slice(0, FILES_A_MESSAGE))
    expect(state().fileTrouble.checkout).toBe(tooManyFiles(1))
  })

  it('one is taken off by its path, and the sentence goes with it; "Put away" takes the sentence alone', async () => {
    const { agent, state } = await taking()
    agent.layFiles('checkout', [PAGE, PHOTO], tooManyFiles(2))
    agent.putFileTroubleAway()
    expect([state().files.checkout, state().fileTrouble.checkout]).toEqual([[PAGE, PHOTO], undefined])
    agent.layFiles('checkout', [], tooManyFiles(2))
    agent.removeFile(PAGE)
    expect([state().files.checkout, state().fileTrouble.checkout]).toEqual([[PHOTO], undefined])
    expect(state().announcement.text).toBe('index.html removed.')
  })

  it('are the chat\'s own: another diagram has none, and a drawing named "constructor" has no file that nobody added', async () => {
    const { agent, state, world } = await taking()
    agent.layFiles('checkout', [PAGE], null)
    world.diagram = 'constructor'
    expect([state().files.constructor, state().fileTrouble.constructor, state().lookingForFiles.constructor]).toEqual([undefined, undefined, undefined])
    agent.removeFile(PAGE)
    expect(state().files.checkout).toEqual([PAGE])
  })
})

describe('a message that goes with files', () => {
  it('names their paths and the folder, and leaves no file and no sentence above the box', async () => {
    const { agent, fake, state } = await taking()
    agent.layFiles('checkout', [PAGE, PHOTO], tooManyFiles(1))
    await agent.send('Draw what these show')
    expect(posted(fake)).toEqual([[[PAGE, PHOTO], FOLDER, 'links']])
    expect([state().files.checkout, state().fileTrouble.checkout]).toEqual([undefined, undefined])
  })

  it('names no files where none wait: the request is what it was', async () => {
    const { agent, fake } = await taking()
    await agent.send('Hello')
    expect('files' in fake.turns[0].request).toBe(false)
  })

  it('asks for the links of the message alone where the whole web is chosen, and the choice stays', async () => {
    const { agent, fake, chat } = await taking()
    useWebReach.setState({ stand: 'web' })
    agent.layFiles('checkout', [PAGE], null)
    await agent.send('Draw this')
    fake.emit(chat().chatId, { type: 'done', turn: '1', ok: true, stopped: false })
    await agent.send('And now without a file')
    expect(posted(fake).map(([, , web]) => web)).toEqual(['links', 'web'])
    expect(useWebReach.getState().stand).toBe('web')
  })

  it('is not sent while the server still looks for a file that is to go with it', async () => {
    const { agent, fake } = await taking()
    agent.lookForFiles('checkout', true)
    await agent.send('Draw this')
    expect(fake.turns).toHaveLength(0)
    agent.lookForFiles('checkout', false)
    await agent.send('Draw this')
    expect(fake.turns).toHaveLength(1)
  })

  it('is not sent without its files where the folder was taken out of the field: one sentence says the two ways out', async () => {
    const { agent, fake, state } = await taking()
    agent.layFiles('checkout', [PAGE], null)
    agent.chooseFolder('')
    await agent.send('Draw this')
    expect([fake.turns.length, state().files.checkout, state().fileTrouble.checkout]).toEqual([0, [PAGE], FILES_NEED_FOLDER])
  })

  it('a busy server puts the words back in the box and the files back above it, unless files wait there already', async () => {
    const { agent, fake, state } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'The agent is still working on the last message.', 409)
    }
    agent.layFiles('checkout', [PAGE], null)
    await agent.send('Draw this')
    expect([state().drafts.checkout, state().files.checkout]).toEqual(['Draw this', [PAGE]])

    let refuse: () => void = () => undefined
    fake.slow = new Promise<void>((resolve) => {
      refuse = resolve
    })
    const sending = agent.send('Draw this')
    agent.layFiles('checkout', [PHOTO], null)
    refuse()
    await sending
    expect(state().files.checkout).toEqual([PHOTO])
  })

  it('"Try again" on a refused message sends the same files with the folder that the field holds then', async () => {
    const { agent, fake, chat } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('refused', `"${PAGE}" is not in the folder of this chat.`, 403)
    }
    agent.layFiles('checkout', [PAGE], null)
    await agent.send('Draw this')
    fake.startAnswer = null
    agent.chooseFolder(`${FOLDER}/site`)
    await agent.retry(chat().turns[0].key)
    expect(posted(fake).map(([files, folder]) => [files, folder])).toEqual([[[PAGE], FOLDER], [[PAGE], `${FOLDER}/site`]])
  })

  it('keeps no path in what the browser remembers', async () => {
    const { agent, session, local } = await taking()
    agent.layFiles('checkout', [PHOTO], null)
    await agent.send('Draw this')
    expect(JSON.stringify([[...session.data], [...local.data]])).not.toContain('photo.png')
  })
})

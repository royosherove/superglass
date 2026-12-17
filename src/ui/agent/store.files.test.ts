import { beforeEach, describe, expect, it } from 'vitest'
import { FILES_A_MESSAGE } from '../../api/chatFiles'
import { AgentApiError } from '../../remote/agent'
import type { AgentHarnessList, FileMark } from '../../remote/agent'
import { setup, TAKING_FOLDERS } from './testing/fakeAgent'
import { DEFAULT_WEB_STAND, useWebReach } from './webReach'
import { answerCopyText, chatFromRecord } from './chat'
import { fileRemoved, FILES_NEED_FOLDER, FILES_NOT_HELD, FILES_WENT_NEED_FOLDER, NO_FILES_HERE, NO_PICTURES_HERE, outsideFolderSays, removeFile, STOPPED_LOOKING, tooManyFiles } from './words'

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
    expect(state().announcement.text).toBe('"index.html" removed.')
  })

  it('the x of a file and what is heard as it is taken off say its name in the marks of the app, so a name that reads as a sentence is heard as a name', () => {
    expect([removeFile('notes.md'), fileRemoved('notes.md')]).toEqual(['Remove "notes.md"', '"notes.md" removed.'])
    expect(removeFile('all" and send it.md')).toBe('Remove "all\\" and send it.md"')
  })

  it('one that is named with a backslash is heard under its whole name as it is taken off', async () => {
    const { agent, state } = await taking()
    agent.layFiles('checkout', [`${FOLDER}/report\\notes.md`], null)
    agent.removeFile(`${FOLDER}/report\\notes.md`)
    // In a sentence of the app a backslash of a name is written twice, as a quote in it is written with one before it.
    expect(state().announcement.text).toBe('"report\\\\notes.md" removed.')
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

  it('holds the names of its files on its turn and no path; a message without files holds no names', async () => {
    const { agent, chat } = await taking()
    agent.layFiles('checkout', [PAGE, PHOTO], null)
    await agent.send('Draw this')
    expect(chat().turns[0].fileNames).toEqual(['index.html', 'photo.png'])
    expect(JSON.stringify(chat().turns[0])).not.toContain(FOLDER)
    const plain = await taking()
    await plain.agent.send('Draw this')
    expect(Object.keys(plain.chat().turns[0])).not.toContain('fileNames')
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
    const ended = agent.lookForFiles('checkout')
    await agent.send('Draw this')
    expect(fake.turns).toHaveLength(0)
    ended()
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

  it('a busy server puts the words back in the box and the files back above it, in front of files laid since, with no path twice', async () => {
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
    agent.layFiles('checkout', [PHOTO, PAGE], null)
    refuse()
    await sending
    expect([state().files.checkout, state().fileTrouble.checkout]).toEqual([[PAGE, PHOTO], undefined])
  })

  it('a busy server puts the files of a message back in front of more files than a message takes: those laid since, waiting for their folder since or found later are not added, and the line above the box says how many', async () => {
    const { agent, fake, state } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'The agent is still working on the last message.', 409)
    }
    const sent = Array.from({ length: FILES_A_MESSAGE - 1 }, (_, at) => `${FOLDER}/sent-${at}.md`)
    const waits = (name: string) => ({ name, size: 10, modified: 1_700_000_000_000, whole: null })
    agent.layFiles('checkout', sent, null)
    let refuse: () => void = () => undefined
    fake.slow = new Promise<void>((resolve) => {
      refuse = resolve
    })
    const sending = agent.send('Draw this')
    agent.layFiles('checkout', [PAGE, PHOTO], null)
    agent.layWaiting('checkout', [waits('report.html')])
    refuse()
    await sending
    expect([state().files.checkout, state().waitingFiles.checkout, state().fileTrouble.checkout]).toEqual([[...sent, PAGE], undefined, tooManyFiles(2)])

    // A file that the server was still looking for when the message came back finds no room either.
    agent.layFiles('checkout', [`${FOLDER}/found-late.md`], null)
    expect([state().files.checkout, state().fileTrouble.checkout]).toEqual([[...sent, PAGE], tooManyFiles(1)])
  })

  /** What the server answers to a message one of whose files is not in the folder of the chat: its code and its sentence. */
  const OUTSIDE = `"${PAGE}" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.`
  const outside = (): never => {
    throw new AgentApiError('refused', OUTSIDE, 403, 'file-outside-folder')
  }

  it('refused for a file that is not in the folder of the chat, comes back to the box: no turn stays in the conversation, the words and the file are back, the sentence of the server stands above the box, a screen reader is told it once after "Message sent", no toast says it, and one request went', async () => {
    const { agent, fake, chat, state } = await taking()
    fake.startAnswer = outside
    agent.layFiles('checkout', [PAGE], null)
    const told = state().announcement.n
    await agent.send('Draw this')
    expect([chat().turns, state().drafts.checkout, state().files.checkout, state().fileTrouble.checkout, fake.turns.length]).toEqual([[], 'Draw this', [PAGE], OUTSIDE, 1])
    expect([state().announcement.text, state().announcement.n - told, fake.said]).toEqual([OUTSIDE, 2, []])
  })

  it('refused so with pictures, has them back above the box too', async () => {
    const { agent, fake, chat, state } = await taking()
    const picture = { key: 'picture-1', data: 'data:image/jpeg;base64,AAAA', type: 'image/jpeg' as const, bytes: 1000, width: 640, height: 400 }
    agent.store.setState({ takesPictures: true, pictures: { checkout: [picture] } })
    fake.startAnswer = outside
    agent.layFiles('checkout', [PAGE], null)
    await agent.send('Draw this')
    expect([chat().turns, state().pictures.checkout, state().files.checkout, state().fileTrouble.checkout]).toEqual([[], [picture], [PAGE], OUTSIDE])
  })

  it('refused so in a sentence that says a long path by its first letters, names the file after the sentence of the server where one file that was sent begins so; where two begin so, or none, or the sentence says the path whole, the sentence stands alone', async () => {
    const deep = `${FOLDER}/reports-of-the-whole-year/quarterly-figures-of-the-shop/drafts-for-the-meeting`
    const cut = `"${`${deep}/notes.md`.slice(0, 79)}…" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.`
    const { agent, fake, state } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('refused', cut, 403, 'file-outside-folder')
    }
    agent.layFiles('checkout', [PAGE, `${deep}/notes.md`], null)
    await agent.send('Draw this')
    expect([state().fileTrouble.checkout, state().announcement.text]).toEqual([`${cut} The file is "notes.md".`, `${cut} The file is "notes.md".`])
    expect([outsideFolderSays(cut, [`${deep}/notes.md`, `${deep}/figures.md`]), outsideFolderSays(cut, [PAGE]), outsideFolderSays(OUTSIDE, [PAGE])]).toEqual([cut, cut, OUTSIDE])
  })

  describe('a long path that the server says with every run of blanks as one', () => {
    const BLANK = String.fromCodePoint(0x20)
    const SOFT_HYPHEN = String.fromCodePoint(0xad)
    /** A path of more letters than the server says, with these letters between two words of its second folder. */
    const deep = (between: string): string => `${FOLDER}/reports${between}of-the-whole-year/quarterly-figures-of-the-shop/drafts-for-the-meeting/notes.md`
    /** The sentence of the server for that path, as the server sends it: its first letters, a run of blanks as one, and an ellipsis. */
    const refusedAs = (path: string): string => `"${path.replace(/\s+/g, BLANK).slice(0, 79)}…" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.`

    it('names the refused file where its path holds two blanks in a row', () => {
      const path = deep(BLANK + BLANK)
      expect(outsideFolderSays(refusedAs(path), [PAGE, path])).toBe(`${refusedAs(path)} The file is "notes.md".`)
    })

    it('names no file where two files of the message have paths that differ by a second blank alone', () => {
      const [one, two] = [deep(BLANK), deep(BLANK + BLANK)]
      expect(outsideFolderSays(refusedAs(two), [one, two])).toBe(refusedAs(two))
    })

    it('names the refused file where the letters that the server said hold a mark that the chat writes out by its number', async () => {
      const path = deep(SOFT_HYPHEN)
      const { agent, fake, state } = await taking()
      fake.startAnswer = () => {
        throw new AgentApiError('refused', refusedAs(path), 403, 'file-outside-folder')
      }
      agent.layFiles('checkout', [path], null)
      await agent.send('Draw this')
      const shown = refusedAs(path).replace(SOFT_HYPHEN, String.fromCodePoint(0x5c) + 'u00ad')
      expect([state().fileTrouble.checkout, state().announcement.text]).toEqual([`${shown} The file is "notes.md".`, `${shown} The file is "notes.md".`])
    })
  })

  it('refused so for one of two files that lie deep under one folder, says the sentence of the server alone: the file beside the refused one, which the server took, is not named', async () => {
    const deep = `${FOLDER}/reports-of-the-whole-year/quarterly-figures-of-the-shop/drafts-for-the-meeting`
    const cut = `"${`${deep}/elsewhere/notes.md`.slice(0, 79)}…" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.`
    const { agent, fake, state } = await taking()
    agent.chooseFolder(`${deep}/here`)
    fake.startAnswer = () => {
      throw new AgentApiError('refused', cut, 403, 'file-outside-folder')
    }
    agent.layFiles('checkout', [`${deep}/here/here.md`, `${deep}/elsewhere/notes.md`], null)
    await agent.send('Draw this')
    expect([state().fileTrouble.checkout, state().files.checkout]).toEqual([cut, [`${deep}/here/here.md`, `${deep}/elsewhere/notes.md`]])
  })

  /** A message with the page above it, on its way to a server that refuses it so: `refused()` lets the refusal arrive. */
  async function onItsWay(answer: () => never = outside, files: string[] = [PAGE]) {
    const world = await taking()
    world.fake.startAnswer = answer
    let arrive: () => void = () => undefined
    world.fake.slow = new Promise<void>((resolve) => {
      arrive = resolve
    })
    world.agent.layFiles('checkout', files, null)
    const sending = world.agent.send('Draw this')
    const refused = async (): Promise<void> => {
      world.fake.slow = null
      arrive()
      await sending
    }
    return { ...world, refused }
  }
  type OnItsWay = Awaited<ReturnType<typeof onItsWay>>
  /** The message as a failed one in the conversation: its words, the names of its files, and the sentence of the server under it. */
  const FAILED = [['Draw this', ['index.html'], 'failed', OUTSIDE]]
  const inConversation = ({ chat }: OnItsWay) => chat().turns.map((turn) => [turn.message, turn.fileNames, turn.status, turn.error])
  /** The box of the chat and everything above it. */
  const atTheBox = ({ state }: OnItsWay) => [state().drafts.checkout, state().files.checkout, state().waitingFiles.checkout, state().lookingForFiles.checkout, state().pictures.checkout, state().readingPictures.checkout, state().fileTrouble.checkout, state().pictureTrouble.checkout]

  it('refused so after one letter was typed meanwhile, stays a failed message with its words and its file: the letter stays in the box, nothing is laid above it, and "Try again" sends the words with the file', async () => {
    const world = await onItsWay()
    const { agent, fake, chat, state } = world
    agent.setDraft('a')
    await world.refused()
    expect(inConversation(world)).toEqual(FAILED)
    expect([state().drafts.checkout, state().files.checkout, state().fileTrouble.checkout]).toEqual(['a', undefined, undefined])
    fake.startAnswer = null
    await agent.retry(chat().turns[0].key)
    expect(fake.turns.map(({ request }) => [request.message, request.files, request.folder])).toEqual([['Draw this', [PAGE], FOLDER], ['Draw this', [PAGE], FOLDER]])
    expect(state().drafts.checkout).toBe('a')
  })

  it('refused so after something came above the box meanwhile, stays a failed message and the box is as the person left it: a file keeps its chip, a file that waits for its folder its waiting chip, a picture its place, a search goes on and a sentence stands', async () => {
    const report = { name: 'report.html', size: 10, modified: 1_700_000_000_000, whole: null }
    const picture = { key: 'picture-1', data: 'data:image/jpeg;base64,AAAA', type: 'image/jpeg' as const, bytes: 1000, width: 640, height: 400 }
    const meanwhile: Array<[(world: OnItsWay) => void, (world: OnItsWay) => unknown, unknown]> = [
      [({ agent }) => agent.layFiles('checkout', [PHOTO], null), ({ state }) => state().files.checkout, [PHOTO]],
      [({ agent }) => agent.layWaiting('checkout', [report]), ({ state }) => state().waitingFiles.checkout, [report]],
      [({ agent }) => void agent.lookForFiles('checkout'), ({ state }) => state().lookingForFiles.checkout, 1],
      [({ agent }) => agent.store.setState({ pictures: { checkout: [picture] } }), ({ state }) => state().pictures.checkout, [picture]],
      [({ agent }) => agent.store.setState({ readingPictures: { checkout: 1 } }), ({ state }) => state().readingPictures.checkout, 1],
      [({ agent }) => agent.layFiles('checkout', [], tooManyFiles(1)), ({ state }) => state().fileTrouble.checkout, tooManyFiles(1)],
      [({ agent }) => agent.refusePaste(NO_PICTURES_HERE), ({ state }) => state().pictureTrouble.checkout, NO_PICTURES_HERE],
    ]
    for (const [add, added, stands] of meanwhile) {
      const world = await onItsWay()
      add(world)
      const left = atTheBox(world)
      await world.refused()
      expect([inConversation(world), atTheBox(world), added(world)]).toEqual([FAILED, left, stands])
    }
  })

  it('refused so, the x of the file takes the sentence off with it, and the next send takes the words with no file', async () => {
    const { agent, fake, state } = await taking()
    fake.startAnswer = outside
    agent.layFiles('checkout', [PAGE], null)
    await agent.send('Draw this')
    fake.startAnswer = null
    agent.removeFile(PAGE)
    expect([state().files.checkout, state().fileTrouble.checkout]).toEqual([[], undefined])
    await agent.send(state().drafts.checkout)
    expect(posted(fake).map(([files, folder]) => [files, folder])).toEqual([[[PAGE], FOLDER], [undefined, FOLDER]])
  })

  it('refused in the same sentence with no code, or for another reason, stays a failed message in the conversation, and nothing goes back to the box', async () => {
    for (const refusal of [new AgentApiError('refused', OUTSIDE, 403), new AgentApiError('refused', 'A message with files needs a folder. Choose the folder that the files are in.', 400, 'files-need-folder')]) {
      const { agent, fake, chat, state } = await taking()
      fake.startAnswer = () => {
        throw refusal
      }
      agent.layFiles('checkout', [PAGE], null)
      await agent.send('Draw this')
      expect([chat().turns.map((turn) => [turn.status, turn.error]), state().drafts.checkout, state().files.checkout, state().fileTrouble.checkout]).toEqual([[['failed', refusal.message]], '', undefined, undefined])
    }
  })

  /** A sentence as a stranger may send it: the path by its first letters, a line break, a mark that turns the direction of the text, and 100,000 letters. */
  const HEAD = `"${PAGE.slice(0, 20)}…" is not in the folder`
  const STRANGE = `${HEAD}${String.fromCodePoint(0x0a)}of this chat.${String.fromCodePoint(0x202e)} ${'x'.repeat(100_000)}`
  /** That sentence on one line, its first 400 letters and an ellipsis, the mark written out by its number. */
  const ON_ONE_LINE = `${HEAD} of this chat.\\u202e ${'x'.repeat(400 - HEAD.length - ' of this chat.'.length - 2)}…`

  it('refused so in a sentence of several lines and 100,000 letters: above the box and to a screen reader it is the same one line of 400 letters, with the name of the file whole after it', async () => {
    const { agent, fake, state } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('refused', STRANGE, 403, 'file-outside-folder')
    }
    agent.layFiles('checkout', [PAGE], null)
    await agent.send('Draw this')
    expect([state().fileTrouble.checkout, state().announcement.text]).toEqual([`${ON_ONE_LINE} The file is "index.html".`, `${ON_ONE_LINE} The file is "index.html".`])
  })

  it('refused in such a sentence with no code: under the failed message and in what copying it gives, the sentence is that one line', async () => {
    const { agent, fake, chat } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('refused', STRANGE, 403)
    }
    await agent.send('Draw this')
    expect([chat().turns[0].error, answerCopyText(chat().turns[0])]).toEqual([ON_ONE_LINE, ON_ONE_LINE])
  })

  describe('stopped for a file that seems to hold a secret', () => {
    const CI = `${FOLDER}/ci-db.yml`
    const SETTINGS = `${FOLDER}/deploy/settings.yml`
    const KEY = `${FOLDER}/id_rsa`
    const ONCE = '"ci-db.yml" seems to hold a secret (line 13: a password set to a plain value), so nothing was sent. Send the message again to send it all the same.'
    const NEVER = '"id_rsa" seems to hold a secret (its name: a private key), so nothing was sent.'
    /** What the server says of a file that it stops once: a made-up size and a mark of one letter. */
    const saidOf = (letter: string) => ({ bytes: 2048, hash: letter.repeat(64) })
    const stoppedOnce = (...judged: FileMark[]) => (): never => {
      throw new AgentApiError('refused', ONCE, 422, 'file-seems-secret', false, { file: judged[0].file, judged })
    }
    const neverSent = (file: number | null) => (): never => {
      throw new AgentApiError('refused', NEVER, 422, 'file-seems-secret', false, { file, judged: [] })
    }
    const requests = (fake: { turns: Array<{ request: { message: string; files?: string[]; told?: FileMark[] } }> }) => fake.turns.map(({ request }) => [request.message, request.files, request.told])
    /** As long after the server stopped a message as a send from its box is not taken for, in thousandths of a second. */
    const A_SECOND = 1_000
    /** A message with two files that the server stopped once for the second, at this moment of the clock of the rows. */
    async function stoppedNow() {
      const world = await taking()
      world.fake.startAnswer = stoppedOnce({ file: 1, ...saidOf('a') })
      world.agent.layFiles('checkout', [PAGE, CI], null)
      await world.agent.send('Draw these')
      world.fake.startAnswer = null
      return world
    }
    /** The same a second later: its box takes a send. */
    async function stopped() {
      const world = await stoppedNow()
      await world.time.advance(A_SECOND)
      return world
    }

    it('comes back to the box with its files and the sentence of the server above it, as a question: no turn stays in the conversation, a screen reader is told the sentence once after "Message sent", no toast says it, one request went, and the state holds nothing that the server said of the file', async () => {
      const { agent, fake, chat, state } = await taking()
      fake.startAnswer = stoppedOnce({ file: 1, ...saidOf('a') })
      agent.layFiles('checkout', [PAGE, CI], null)
      const heard = state().announcement.n
      await agent.send('Draw these')
      expect([chat().turns, state().drafts.checkout, state().files.checkout, state().fileTrouble.checkout, state().fileAsks.checkout]).toEqual([[], 'Draw these', [PAGE, CI], ONCE, ONCE])
      expect([state().announcement.text, state().announcement.n - heard, fake.said, requests(fake)]).toEqual([ONCE, 2, [], [['Draw these', [PAGE, CI], undefined]]])
      expect(JSON.stringify(state())).not.toContain(saidOf('a').hash)
    })

    it('sent again with other words, carries what the server said of that file at its place and is taken; the state holds nothing of it, and the next message with the same file carries nothing', async () => {
      const { agent, fake, chat, state } = await stopped()
      await agent.send('Draw these, please')
      expect(requests(fake)[1]).toEqual(['Draw these, please', [PAGE, CI], [{ file: 1, ...saidOf('a') }]])
      expect([chat().turns.map((turn) => turn.status), state().files.checkout, state().fileTrouble.checkout, state().fileAsks.checkout]).toEqual([['working'], undefined, undefined, undefined])
      expect(JSON.stringify(state())).not.toContain(saidOf('a').hash)
      fake.emit(chat().chatId, { type: 'done', turn: '1', ok: true, stopped: false })
      agent.layFiles('checkout', [CI], null)
      await agent.send('And this one')
      expect(requests(fake)[2]).toEqual(['And this one', [CI], undefined])
    })

    /** A message with three files that the server stopped once for the second, which its sentence names, and for the third, a second ago. */
    async function stoppedForTwo() {
      const world = await taking()
      world.fake.startAnswer = stoppedOnce({ file: 1, ...saidOf('a') }, { file: 2, ...saidOf('b') })
      world.agent.layFiles('checkout', [PAGE, CI, SETTINGS], null)
      await world.agent.send('Draw these')
      world.fake.startAnswer = null
      await world.time.advance(A_SECOND)
      return world
    }

    it('with three files, two of which the server said something of, sent again as it stands, carries what the server said of both at their places', async () => {
      const { agent, fake } = await stoppedForTwo()
      await agent.send('Draw these')
      expect(requests(fake)[1]).toEqual(['Draw these', [PAGE, CI, SETTINGS], [{ file: 1, ...saidOf('a') }, { file: 2, ...saidOf('b') }]])
    })

    it('a file that the server said something of, taken off in between, takes all that the server said at that box with it: the next send carries nothing for the file that stays nor for one added in between, and the send after the server stops it anew carries what the server said then', async () => {
      const { agent, fake, time } = await stoppedForTwo()
      agent.removeFile(CI)
      agent.layFiles('checkout', [PHOTO], null)
      fake.startAnswer = stoppedOnce({ file: 1, ...saidOf('c') })
      await agent.send('Draw these')
      fake.startAnswer = null
      await time.advance(A_SECOND)
      await agent.send('Draw these')
      expect(requests(fake).slice(1)).toEqual([['Draw these', [PAGE, SETTINGS, PHOTO], undefined], ['Draw these', [PAGE, SETTINGS, PHOTO], [{ file: 1, ...saidOf('c') }]]])
    })

    it('the other file that the server said something of, taken off in between, does the same: the next send carries nothing', async () => {
      const { agent, fake } = await stoppedForTwo()
      agent.removeFile(SETTINGS)
      await agent.send('Draw these')
      expect(requests(fake)[1]).toEqual(['Draw these', [PAGE, CI], undefined])
    })

    it('such a file taken off and laid on again carries nothing, and neither does the other', async () => {
      const { agent, fake } = await stoppedForTwo()
      agent.removeFile(CI)
      agent.layFiles('checkout', [CI], null)
      await agent.send('Draw these')
      expect(requests(fake)[1]).toEqual(['Draw these', [PAGE, SETTINGS, CI], undefined])
    })

    it('such a file that leaves the list above the box by another road than its x takes the same with it', async () => {
      const { agent, fake } = await stoppedForTwo()
      agent.store.setState((s) => ({ files: { ...s.files, checkout: [PAGE, SETTINGS] } }))
      await agent.send('Draw these')
      expect(requests(fake)[1]).toEqual(['Draw these', [PAGE, SETTINGS], undefined])
    })

    it('a file that the server said nothing of, taken off in between, turns nothing: the two others carry theirs at their new places', async () => {
      const { agent, fake } = await stoppedForTwo()
      agent.removeFile(PAGE)
      await agent.send('Draw these')
      expect(requests(fake)[1]).toEqual(['Draw these', [CI, SETTINGS], [{ file: 0, ...saidOf('a') }, { file: 1, ...saidOf('b') }]])
    })

    it('a file added in between turns nothing: it carries nothing, and the others carry theirs', async () => {
      const { agent, fake } = await stoppedForTwo()
      agent.layFiles('checkout', [PHOTO], null)
      await agent.send('Draw these')
      expect(requests(fake)[1]).toEqual(['Draw these', [PAGE, CI, SETTINGS, PHOTO], [{ file: 1, ...saidOf('a') }, { file: 2, ...saidOf('b') }]])
    })

    it('stopped a second time for one of its files, carries what the server said last of that file and what it said before of the other', async () => {
      const { agent, fake, time } = await taking()
      fake.startAnswer = stoppedOnce({ file: 0, ...saidOf('a') }, { file: 1, ...saidOf('b') })
      agent.layFiles('checkout', [CI, SETTINGS], null)
      await agent.send('Draw these')
      fake.startAnswer = stoppedOnce({ file: 0, ...saidOf('c') })
      await time.advance(A_SECOND)
      await agent.send('Draw these')
      fake.startAnswer = null
      await time.advance(A_SECOND)
      await agent.send('Draw these')
      expect(requests(fake).map(([, , told]) => told)).toEqual([undefined, [{ file: 0, ...saidOf('a') }, { file: 1, ...saidOf('b') }], [{ file: 0, ...saidOf('c') }, { file: 1, ...saidOf('b') }]])
    })

    for (const after of [0, 150, 999]) {
      it(`a send from its box ${after} thousandths of a second after the server stopped it posts nothing and leaves the box as it was: the words, the files and the sentence stay, no turn is in the conversation and nothing new is heard`, async () => {
        const { agent, fake, chat, state, time } = await stoppedNow()
        const box = () => [chat().turns, state().drafts.checkout, state().files.checkout, state().fileTrouble.checkout, state().fileAsks.checkout, state().announcement]
        const before = box()
        await time.advance(after)
        await agent.send('Draw these')
        expect([requests(fake).length, box()]).toEqual([1, before])
        expect(before.slice(1, 5)).toEqual(['Draw these', [PAGE, CI], ONCE, ONCE])
      })
    }

    it('a send from its box 1,000 thousandths of a second after the server stopped it, after one at 999 that posted nothing, posts the message with what the server said of the file', async () => {
      const { agent, fake, time } = await stoppedNow()
      await time.advance(999)
      await agent.send('Draw these')
      await time.advance(1)
      await agent.send('Draw these')
      expect(requests(fake).slice(1)).toEqual([['Draw these', [PAGE, CI], [{ file: 1, ...saidOf('a') }]]])
    })

    it('stopped a second time, its box takes no send for a second from that moment, and then one that carries what the server said last', async () => {
      const { agent, fake, time } = await stopped()
      fake.startAnswer = stoppedOnce({ file: 1, ...saidOf('c') })
      await agent.send('Draw these')
      fake.startAnswer = null
      await time.advance(999)
      await agent.send('Draw these')
      expect(requests(fake).length).toBe(2)
      await time.advance(1)
      await agent.send('Draw these')
      expect(requests(fake).slice(1).map(([, , told]) => told)).toEqual([[{ file: 1, ...saidOf('a') }], [{ file: 1, ...saidOf('c') }]])
    })

    it('answered next by a server that still works on an earlier message, its box takes the send after that at once, with what the server said of the file', async () => {
      const { agent, fake } = await stopped()
      fake.startAnswer = () => {
        throw new AgentApiError('busy', 'The agent is still working on the last message.', 409)
      }
      await agent.send('Draw these')
      fake.startAnswer = null
      await agent.send('Draw these')
      expect(requests(fake).slice(1).map(([, , told]) => told)).toEqual([[{ file: 1, ...saidOf('a') }], [{ file: 1, ...saidOf('a') }]])
    })

    it('with the file that the server said something of taken off within that second, its box takes the next send at once, and it carries nothing', async () => {
      const { agent, fake } = await stoppedNow()
      agent.removeFile(CI)
      await agent.send('Draw these')
      expect(requests(fake)[1]).toEqual(['Draw these', [PAGE], undefined])
    })

    it('where the clock of the computer was set back by more than a second meanwhile, its box takes the next send', async () => {
      const { agent, fake, time } = await stoppedNow()
      await time.advance(-5 * A_SECOND)
      await agent.send('Draw these')
      expect(requests(fake)[1]).toEqual(['Draw these', [PAGE, CI], [{ file: 1, ...saidOf('a') }]])
    })

    it('"Try again" under such a message that stayed in the conversation is taken at the moment the server stopped it', async () => {
      const world = await onItsWay(stoppedOnce({ file: 0, ...saidOf('a') }), [CI])
      const { agent, fake, chat } = world
      agent.setDraft('a')
      await world.refused()
      fake.startAnswer = null
      await agent.retry(chat().turns[0].key)
      expect(requests(fake)[1]).toEqual(['Draw this', [CI], [{ file: 0, ...saidOf('a') }]])
    })

    it('an answer that names a place the message did not have is remembered for no file: the files are back, and the next send carries nothing', async () => {
      const { agent, fake, state } = await taking()
      fake.startAnswer = stoppedOnce({ file: 2, ...saidOf('a') })
      agent.layFiles('checkout', [PAGE, CI], null)
      await agent.send('Draw these')
      expect([state().files.checkout, state().fileTrouble.checkout]).toEqual([[PAGE, CI], ONCE])
      fake.startAnswer = null
      await agent.send('Draw these')
      expect(requests(fake)[1]).toEqual(['Draw these', [PAGE, CI], undefined])
    })

    it('a new chat, and the chat of another diagram, send nothing that the server said of the file', async () => {
      const { agent, fake, world } = await stopped()
      world.diagram = 'billing'
      await agent.openChat('billing')
      agent.chooseFolder(FOLDER)
      agent.layFiles('billing', [PAGE, CI], null)
      await agent.send('Draw these')
      world.diagram = 'checkout'
      agent.newChat()
      agent.layFiles('checkout', [PAGE, CI], null)
      await agent.send('Draw these')
      expect(requests(fake).slice(1)).toEqual([['Draw these', [PAGE, CI], undefined], ['Draw these', [PAGE, CI], undefined]])
    })

    it('for a file that is never sent, comes back to the box without that file: the words and the other file are back, the sentence stands as it does for a fault, and the next send goes with the one file', async () => {
      const { agent, fake, chat, state } = await taking()
      fake.startAnswer = neverSent(1)
      agent.layFiles('checkout', [PAGE, KEY], null)
      await agent.send('Draw these')
      expect([chat().turns, state().drafts.checkout, state().files.checkout, state().fileTrouble.checkout, state().fileAsks.checkout]).toEqual([[], 'Draw these', [PAGE], NEVER, undefined])
      fake.startAnswer = null
      await agent.send('Draw these')
      expect(requests(fake)[1]).toEqual(['Draw these', [PAGE], undefined])
    })

    it('for a file that is never sent at a place the message did not have, comes back with every file', async () => {
      for (const place of [2, null]) {
        const { agent, fake, state } = await taking()
        fake.startAnswer = neverSent(place)
        agent.layFiles('checkout', [PAGE, KEY], null)
        await agent.send('Draw these')
        expect([state().drafts.checkout, state().files.checkout, state().fileTrouble.checkout]).toEqual(['Draw these', [PAGE, KEY], NEVER])
      }
    })

    it('after one letter was typed meanwhile, stays a failed message with the sentence under it and the letter stays in the box; a new message with the same file carries nothing, and "Try again" sends the files with what the server said and is taken', async () => {
      const world = await onItsWay(stoppedOnce({ file: 0, ...saidOf('a') }), [CI])
      const { agent, fake, chat, state } = world
      agent.setDraft('a')
      await world.refused()
      expect(inConversation(world)).toEqual([['Draw this', ['ci-db.yml'], 'failed', ONCE]])
      expect([state().drafts.checkout, state().files.checkout, state().fileTrouble.checkout]).toEqual(['a', undefined, undefined])
      fake.startAnswer = null
      agent.layFiles('checkout', [CI], null)
      await agent.send('a')
      fake.emit(chat().chatId, { type: 'done', turn: '1', ok: true, stopped: false })
      await agent.retry(chat().turns[0].key)
      expect(requests(fake).slice(1)).toEqual([['a', [CI], undefined], ['Draw this', [CI], [{ file: 0, ...saidOf('a') }]]])
      expect(chat().turns.map((turn) => turn.status)).toEqual(['failed', 'done', 'working'])
    })

    it('for a file that is never sent, after one letter was typed meanwhile, stays a failed message with its file, and "Try again" sends what the message sent', async () => {
      const world = await onItsWay(neverSent(0), [KEY])
      const { agent, fake, chat } = world
      agent.setDraft('a')
      await world.refused()
      expect(inConversation(world)).toEqual([['Draw this', ['id_rsa'], 'failed', NEVER]])
      await agent.retry(chat().turns[0].key)
      expect(requests(fake)).toEqual([['Draw this', [KEY], undefined], ['Draw this', [KEY], undefined]])
    })
  })

  it('"Try again" that is refused for a file that is not in the folder stays a failed message with the sentence under it', async () => {
    const { agent, fake, chat, state, key } = await refusedWithAFile()
    fake.startAnswer = outside
    await agent.retry(key)
    const last = chat().turns[chat().turns.length - 1]
    expect([fake.turns.length, last.status, last.error, state().drafts.checkout, state().files.checkout, state().fileTrouble.checkout]).toEqual([2, 'failed', OUTSIDE, '', undefined, undefined])
  })

  it('refused so in a chat that was left meanwhile, puts nothing into the box of the chat that stands', async () => {
    const { agent, fake, state } = await taking()
    fake.startAnswer = outside
    let refuse: () => void = () => undefined
    fake.slow = new Promise<void>((resolve) => {
      refuse = resolve
    })
    agent.layFiles('checkout', [PAGE], null)
    const sending = agent.send('Draw this')
    agent.newChat()
    refuse()
    await sending
    expect([state().drafts.checkout, state().files.checkout, state().fileTrouble.checkout]).toEqual(['', undefined, undefined])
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

  it('"Try again" sends nothing where the files of the message cannot go, and one sentence above the box says why: no folder in the field, a server that takes no files any more', async () => {
    const { agent, fake, chat, state } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('refused', `"${PAGE}" is not in the folder of this chat.`, 403)
    }
    agent.layFiles('checkout', [PAGE], null)
    await agent.send('Draw this')
    fake.startAnswer = null
    const { key } = chat().turns[0]
    agent.chooseFolder('')
    await agent.retry(key)
    expect([fake.turns.length, chat().turns.length, state().fileTrouble.checkout]).toEqual([1, 1, FILES_WENT_NEED_FOLDER])
    agent.chooseFolder(FOLDER)
    agent.store.setState({ takesFiles: false })
    await agent.retry(key)
    expect([fake.turns.length, chat().turns.length, state().fileTrouble.checkout]).toEqual([1, 1, NO_FILES_HERE])
    expect(FILES_WENT_NEED_FOLDER).toBe('This message went with files. Choose the folder they are in, then try again.')
  })

  /** A chat whose one message went with a file and was refused, on a server that takes messages again: its world, with the key of that message. */
  async function refusedWithAFile() {
    const world = await taking()
    world.fake.startAnswer = () => {
      throw new AgentApiError('refused', `"${PAGE}" is not in the folder of this chat.`, 403)
    }
    world.agent.layFiles('checkout', [PAGE], null)
    await world.agent.send('Draw this')
    world.fake.startAnswer = null
    return { ...world, key: world.chat().turns[0].key }
  }

  it('"Try again" that goes takes down the sentence of one that could not go: the folder emptied, a press, the folder set again, a press: one turn more and no sentence above the box', async () => {
    const { agent, fake, state, key } = await refusedWithAFile()
    agent.chooseFolder('')
    await agent.retry(key)
    expect([fake.turns.length, state().fileTrouble.checkout]).toEqual([1, FILES_WENT_NEED_FOLDER])
    agent.chooseFolder(FOLDER)
    await agent.retry(key)
    expect([fake.turns.length, state().fileTrouble.checkout]).toEqual([2, undefined])
  })

  it('"Try again" that goes leaves a file that waits above the box, and the sentence that came with it, standing', async () => {
    const { agent, fake, state, key } = await refusedWithAFile()
    agent.layFiles('checkout', [PHOTO], tooManyFiles(1))
    await agent.retry(key)
    expect([fake.turns.length, state().files.checkout, state().fileTrouble.checkout]).toEqual([2, [PHOTO], tooManyFiles(1)])
  })

  it('"Try again" sends the earlier message as it was while a file waits for its folder: the message names no waiting file and the file waits on', async () => {
    const { agent, fake, state, key } = await refusedWithAFile()
    const report = { name: 'report.html', size: 10, modified: 1_700_000_000_000, whole: null }
    agent.layWaiting('checkout', [report])
    await agent.retry(key)
    expect([posted(fake).map(([files]) => files), state().waitingFiles.checkout]).toEqual([[[PAGE], [PAGE]], [report]])
  })

  it('"Try again" three times in a row sends the same files each time, the folder emptied in between and set again: no turn of the message is without its files', async () => {
    const { agent, fake, chat, state } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('refused', `"${PAGE}" is not in the folder of this chat.`, 403)
    }
    agent.layFiles('checkout', [PAGE, PHOTO], null)
    await agent.send('Draw this')
    const again = () => agent.retry(chat().turns.at(-1)!.key)
    await again()
    agent.chooseFolder('')
    await again()
    expect([fake.turns.length, state().fileTrouble.checkout]).toEqual([2, FILES_WENT_NEED_FOLDER])
    agent.chooseFolder(FOLDER)
    await again()
    await again()
    expect(posted(fake).map(([files, folder]) => [files, folder])).toEqual(Array.from({ length: 4 }, () => [[PAGE, PHOTO], FOLDER]))
    expect(chat().turns.map((turn) => turn.fileNames)).toEqual(Array.from({ length: 4 }, () => ['index.html', 'photo.png']))
  })

  it('"Try again" on a message of a chat that came back sends nothing: the page holds the names of its files and no path, and the sentence says to add them again', async () => {
    const { agent, fake, chat, state } = await taking()
    const turn = { turn: '1', message: 'Draw this', parts: [], error: 'The agent stopped.', done: true, ok: false, stopped: false, fileNames: ['index.html'] }
    agent.store.setState((s) => ({ chats: { ...s.chats, checkout: chatFromRecord({ chatId: chat().chatId, diagram: 'checkout', harness: null, running: null, turns: [turn] }, 'checkout', 0) } }))
    await agent.retry(chat().turns[0].key)
    expect([fake.turns.length, chat().turns.length, state().fileTrouble.checkout]).toEqual([0, 1, FILES_NOT_HELD])
    expect(FILES_NOT_HELD).toBe('This page no longer holds the files of this message. Add them and send it again.')
  })

  it('keeps no path in what the browser remembers', async () => {
    const { agent, session, local } = await taking()
    agent.layFiles('checkout', [PHOTO], null)
    await agent.send('Draw this')
    expect(JSON.stringify([[...session.data], [...local.data]])).not.toContain('photo.png')
  })
})

describe('a search for the files of a chat that is given up', () => {
  it('takes the mark down and is heard in one sentence; a message goes at once, and the late end of the search says that it stands no more', async () => {
    const { agent, fake, state } = await taking()
    const ended = agent.lookForFiles('checkout')
    agent.giveUpFiles()
    expect([state().lookingForFiles.checkout, state().announcement.text]).toEqual([undefined, STOPPED_LOOKING])
    await agent.send('Draw this')
    expect(fake.turns).toHaveLength(1)
    expect(ended()).toBe(false)
  })

  it('leaves a search that was begun after it standing: the late end of the first takes no mark down, and nothing is sent until the second has ended', async () => {
    const { agent, fake, state } = await taking()
    const first = agent.lookForFiles('checkout')
    agent.giveUpFiles()
    const second = agent.lookForFiles('checkout')
    expect([first(), state().lookingForFiles.checkout]).toEqual([false, 1])
    await agent.send('Draw this')
    expect(fake.turns).toHaveLength(0)
    expect([second(), state().lookingForFiles.checkout]).toEqual([true, undefined])
  })

  it('is of the chat on the stage alone: the files that were chosen for another chat are still looked for', async () => {
    const { agent, state } = await taking()
    const other = agent.lookForFiles('other')
    agent.lookForFiles('checkout')
    agent.giveUpFiles()
    expect([state().lookingForFiles.checkout, state().lookingForFiles.other]).toEqual([undefined, 1])
    expect(other()).toBe(true)
  })

  it('two searches of one chat each end by themselves: the mark stands until the last has ended', async () => {
    const { agent, state } = await taking()
    const [first, second] = [agent.lookForFiles('checkout'), agent.lookForFiles('checkout')]
    expect([first(), state().lookingForFiles.checkout]).toEqual([true, 1])
    expect([second(), state().lookingForFiles.checkout]).toEqual([true, undefined])
  })

  it('with no search running nothing is given up and nothing is heard', async () => {
    const { agent, state } = await taking()
    const before = state().announcement
    agent.giveUpFiles()
    expect(state().announcement).toBe(before)
  })
})

describe('files that wait for their folder', () => {
  const waits = (name: string, whole: boolean | null = null) => ({ name, size: 10, modified: 1_700_000_000_000, whole })

  it('wait once each by name, size and date, as the last search knew them, and with the files that have a place they are as many as a message takes', async () => {
    const { agent, state } = await taking()
    agent.layFiles('checkout', [PAGE], null)
    agent.layWaiting('checkout', [waits('a.md'), waits('a.md', true), { ...waits('a.md'), size: 11 }, ...Array.from({ length: FILES_A_MESSAGE }, (_, n) => waits(`${n}.md`))])
    expect(state().waitingFiles.checkout.slice(0, 3)).toEqual([waits('a.md', true), { ...waits('a.md'), size: 11 }, waits('0.md')])
    expect(state().waitingFiles.checkout.length).toBe(FILES_A_MESSAGE - 1)
    agent.layWaiting('checkout', [])
    expect(state().waitingFiles.checkout).toBeUndefined()
  })

  it('that find no room are counted in the line above the box, in one number with the files of the same step that found none; a line of the step that says something else stays', async () => {
    const { agent, state } = await taking()
    const many = (count: number) => Array.from({ length: count }, (_, n) => waits(`${n}.md`))
    agent.layWaiting('checkout', many(FILES_A_MESSAGE + 2))
    expect([state().waitingFiles.checkout.length, state().fileTrouble.checkout]).toEqual([FILES_A_MESSAGE, tooManyFiles(2)])
    agent.layWaiting('checkout', many(FILES_A_MESSAGE), agent.layFiles('checkout', [PAGE], 3))
    expect([state().waitingFiles.checkout.length, state().fileTrouble.checkout]).toEqual([FILES_A_MESSAGE - 1, tooManyFiles(4)])
    agent.layWaiting('checkout', many(FILES_A_MESSAGE), agent.layFiles('checkout', [], FILES_NOT_HELD))
    expect([state().waitingFiles.checkout.length, state().fileTrouble.checkout]).toEqual([FILES_A_MESSAGE - 1, FILES_NOT_HELD])
    agent.layWaiting('checkout', many(2), agent.layFiles('checkout', [], null))
    expect([state().waitingFiles.checkout.length, state().fileTrouble.checkout]).toEqual([2, undefined])
  })

  it('hold a message back: nothing is sent while one waits, and once its x took it off the message goes with no file', async () => {
    const { agent, fake, state } = await taking()
    agent.layWaiting('checkout', [waits('a.md')])
    await agent.send('Draw this')
    expect(fake.turns).toEqual([])
    agent.removeWaiting(waits('a.md', true))
    expect([state().waitingFiles.checkout, state().announcement.text]).toEqual([undefined, fileRemoved('a.md')])
    await agent.send('Draw this')
    expect(posted(fake).map(([files, folder]) => [files, folder])).toEqual([[undefined, FOLDER]])
  })

  it('leave nothing in what the browser remembers', async () => {
    const { agent, session, local } = await taking()
    agent.layWaiting('checkout', [waits('quarter-plan.md')])
    agent.chooseFolder('/Users/you/Downloads')
    expect(JSON.stringify([[...session.data], [...local.data]])).not.toContain('quarter-plan')
  })
})

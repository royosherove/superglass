import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { FILES_A_MESSAGE } from '../../api/chatFiles'
import { FOLDER as FOLDER_NOT_DROPPED } from '../../drop/words'
import { AgentApiError } from '../../remote/agent'
import type { AgentHarnessList, FilePlace, FilePlacesAnswer, FileToFind, FolderDialogAnswer } from '../../remote/agent'
import { addFilesLetGo, addFilesToMessage, chooseItsFolder, found, hearFolders, lineOfWaiting, pathIn, sendAsFile, withoutSecrets } from './files'
import type { FilesAsking } from './files'
import type { DialogAsking } from './folderDialog'
import { folderInUse, TUTORIAL_CHAT } from './store'
import { setup, TAKING_FOLDERS } from './testing/fakeAgent'
import { chooseFolderOf, FILES_NOT_LOOKED_FOR, NO_PICTURES_HERE, tooManyPictures, FOLDER_DIALOG_IS_OPEN, FOLDER_FIRST, FOLDER_FOR_ANOTHER_DIAGRAM, NO_CHAT_FOR_FILES, NO_FILE_SEARCH, NO_FILES_HERE, NO_FILES_IN_TUTORIAL, NO_FOLDER_DIALOG, noFolderForAgent, notInFolder, notInSearched, tooManyFiles } from './words'

/** "Add files to the message": the asking, with the chooser and the search handed in, on the chat's real store. */

const FOLDER = '/Users/you/code/shop'
const TAKING_FILES: AgentHarnessList = { ...TAKING_FOLDERS, files: true }

/** A file as a browser hands it over: whatever would read what it holds throws. */
function chosen(name: string, size = 10, lastModified = 1_700_000_000_000): File {
  const read = (): never => {
    throw new Error(`${name} was read`)
  }
  return { name, size, lastModified, type: '', webkitRelativePath: '', text: read, arrayBuffer: read, stream: read, slice: read, bytes: read } as unknown as File
}
const at = (place: string): FilePlace => ({ place })
const NOT_THERE: FilePlace = { place: null, whole: true }
const NOT_SEARCHED: FilePlace = { place: null, whole: false }

/** A chat on a server that takes files, with what the chooser hands over and what the search answers. */
async function asking(files: File[], answer: FilePlacesAnswer | (() => Promise<FilePlacesAnswer>) = { search: 'done', files: [] }, list: AgentHarnessList = TAKING_FILES, folder: string | null = FOLDER, deps: Parameters<typeof setup>[0] = {}) {
  const world = setup(deps)
  world.fake.harnessAnswer = () => list
  await world.agent.check()
  await world.agent.openChat('checkout')
  if (folder !== null) world.agent.chooseFolder(folder)
  const seen = { chooser: 0, searches: [] as Array<[string, readonly FileToFind[], string | undefined]>, pictures: [] as string[][], said: [] as string[], toField: 0, toBox: 0 }
  const parts: FilesAsking = {
    choose: async () => {
      seen.chooser += 1
      return files
    },
    find: async (asked, list, harness) => {
      seen.searches.push([asked, list, harness])
      return typeof answer === 'function' ? answer() : answer
    },
    state: world.state,
    hear: world.agent.store.subscribe,
    // The pictures that the road hands over are counted, and go on to the store as they came.
    chat: {
      ...world.agent,
      addPictures: (handed, theirFiles) => {
        seen.pictures.push(handed.map((file) => file.name))
        return world.agent.addPictures(handed, theirFiles)
      },
    },
    say: (words) => void seen.said.push(words),
    goToField: () => void (seen.toField += 1),
    toBox: () => void (seen.toBox += 1),
  }
  return { ...world, seen, parts, add: () => addFilesToMessage(parts) }
}

describe('files chosen for the next message', () => {
  it('are looked for once, by name, size and date, in the folder of the field and for the agent in use; each that is found waits by its path', async () => {
    const { add, seen, state } = await asking([chosen('index.html', 1204, 1_700_000_000_123), chosen('photo.png', 88_000, 1_700_000_000_456)], { search: 'done', files: [at('site/index.html'), at('photo.png')] })
    await add()
    expect(seen.searches).toEqual([[FOLDER, [{ name: 'index.html', size: 1204, modified: 1_700_000_000_123 }, { name: 'photo.png', size: 88_000, modified: 1_700_000_000_456 }], state().defaultHarness ?? undefined]])
    expect(state().files.checkout).toEqual([`${FOLDER}/site/index.html`, `${FOLDER}/photo.png`])
    expect([state().fileTrouble.checkout, state().lookingForFiles.checkout, seen.said, seen.toBox]).toEqual([undefined, undefined, [], 1])
  })

  it('are never read: a file whose every reading throws, its slice too, is found by its name, size and date alone', async () => {
    const { add, state } = await asking([chosen('notes.md')], { search: 'done', files: [at('notes.md')] })
    await expect(add()).resolves.toBeUndefined()
    expect(state().files.checkout).toEqual([`${FOLDER}/notes.md`])
  })

  it('the sources of the road name nothing that reads what a file holds', () => {
    const sources = ['files.ts', 'FilesAbove.tsx', 'filesHeld.ts', '../../drop/carried.ts'].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n')
    expect(sources.match(/FileReader|createObjectURL|createImageBitmap|arrayBuffer|\.text\(|\.stream\(|\.bytes\(|\.slice\((?!0, room\))/g)).toBeNull()
  })

  it('a path is the folder that was searched and the place the server answered, with one slash between', () => {
    expect(pathIn('~/code/shop', 'docs/a.md')).toBe('~/code/shop/docs/a.md')
    expect(pathIn('/Users/you/code/shop', 'docs/a.md')).toBe('/Users/you/code/shop/docs/a.md')
    expect(pathIn('/Users/you/code/shop/', 'docs/a.md')).toBe('/Users/you/code/shop/docs/a.md')
  })

  it('a file that is not in the folder waits beside one that is found, and the line above the box names it; one that the server could not look for everywhere says so', async () => {
    const outside = await asking([chosen('a.md'), chosen('b.md'), chosen('c.md')], { search: 'done', files: [NOT_THERE, at('b.md'), NOT_THERE] })
    await outside.add()
    expect([outside.state().files.checkout, outside.state().fileTrouble.checkout]).toEqual([[`${FOLDER}/b.md`], undefined])
    expect(outside.state().waitingFiles.checkout).toEqual(['a.md', 'c.md'].map((name) => ({ name, size: 10, modified: 1_700_000_000_000, whole: true })))
    expect(lineOfWaiting(outside.state().waitingFiles.checkout, FOLDER)).toBe('"a.md" and 1 more are not in the folder of this chat. Choose the folder they are in.')
    expect(notInFolder(['a.md'])).toBe('"a.md" is not in the folder of this chat. Choose the folder it is in.')
    const part = await asking([chosen('a.md')], { search: 'done', files: [NOT_SEARCHED] })
    await part.add()
    expect([part.state().files.checkout, part.state().fileTrouble.checkout, part.state().waitingFiles.checkout.map((file) => file.whole)]).toEqual([undefined, undefined, [false]])
    expect(lineOfWaiting(part.state().waitingFiles.checkout, FOLDER)).toBe('"a.md" was not found in what the server could search of the folder. Choose the folder it is in.')
    // A file that the whole folder does not hold is named before one that the server could not look for everywhere; with no folder in the field the line asks for the folder of all.
    const both = found(FOLDER, [{ name: 'a.md', size: 1, modified: 1 }, { name: 'b.md', size: 1, modified: 1 }], [NOT_SEARCHED, NOT_THERE]).waits
    expect([lineOfWaiting(both, FOLDER), lineOfWaiting(both, null)]).toEqual([notInFolder(['b.md']), chooseFolderOf(['a.md', 'b.md'])])
    expect([chooseFolderOf(['report.html']), chooseFolderOf(['a.md', 'b.md'])]).toEqual(['Choose the folder "report.html" is in.', 'Choose the folder "a.md" and 1 more are in.'])
  })

  it('a place that names another file, a folder, a dot or nothing is no place: the file waits as one that was not found in what the server could search', async () => {
    const asked = ['a.md', 'b.md', 'c.md', 'd.md', 'e.md'].map((name) => chosen(name))
    const lying = await asking(asked, { search: 'done', files: [at('deep/.env'), at('docs/'), at('.'), at('sub/d.md'), at('e.md/')] })
    await lying.add()
    expect([lying.state().files.checkout, lying.state().fileTrouble.checkout]).toEqual([[`${FOLDER}/sub/d.md`], undefined])
    expect(lying.state().waitingFiles.checkout.map((file) => [file.name, file.whole])).toEqual(['a.md', 'b.md', 'c.md', 'e.md'].map((name) => [name, false]))
    expect(lineOfWaiting(lying.state().waitingFiles.checkout, FOLDER)).toBe(notInSearched(['a.md', 'b.md', 'c.md', 'e.md']))
  })

  it('a place is the chosen file where its last name is the same letters in the other form, and where a backslash is a letter of the name', async () => {
    // "é" as one sign (U+00E9) and as a letter with its accent (U+0065 U+0301).
    const [one, two] = [String.fromCharCode(0xe9), String.fromCharCode(0x65, 0x301)]
    const spelled = await asking([chosen(`caf${one}.md`), chosen('report\\notes.md')], { search: 'done', files: [at(`menu/caf${two}.md`), at('docs/report\\notes.md')] })
    await spelled.add()
    expect([spelled.state().files.checkout, spelled.state().fileTrouble.checkout]).toEqual([[`${FOLDER}/menu/caf${two}.md`, `${FOLDER}/docs/report\\notes.md`], undefined])
    expect(found('C:\\code\\shop', [{ name: 'notes.md', size: 1, modified: 1 }], [at('docs\\notes.md')]).paths).toEqual(['C:\\code\\shop/docs\\notes.md'])
    expect(found(FOLDER, [{ name: 'notes.md', size: 1, modified: 1 }], [at('report\\notes.md')])).toEqual({ paths: [], waits: [{ name: 'notes.md', size: 1, modified: 1, whole: false }] })
  })

  it('a message takes eight: no more are asked for than it has room for, and what is over says so', async () => {
    const nine = Array.from({ length: FILES_A_MESSAGE + 1 }, (_, n) => chosen(`${n}.md`))
    const { add, seen, state } = await asking(nine, { search: 'done', files: nine.slice(0, FILES_A_MESSAGE).map((file) => at(file.name)) })
    await add()
    expect([seen.searches[0][1].length, state().files.checkout.length, state().fileTrouble.checkout]).toEqual([FILES_A_MESSAGE, FILES_A_MESSAGE, tooManyFiles(1)])
    // With no room left nothing is asked of the server.
    await add()
    expect([seen.searches.length, state().files.checkout.length, state().fileTrouble.checkout]).toEqual([1, FILES_A_MESSAGE, tooManyFiles(FILES_A_MESSAGE + 1)])
  })

  it('a refused search says the sentence of the server on one line: its first 400 letters and an ellipsis, a mark that no person sees written out by its number', async () => {
    const refused = await asking([chosen('a.md')], () => {
      throw new AgentApiError('busy', `Another search${String.fromCodePoint(0x0a)}is running.${String.fromCodePoint(0x202e)} ${'x'.repeat(100_000)}`, 409)
    })
    await refused.add()
    expect(refused.state().fileTrouble.checkout).toBe(`Another search is running.\\u202e ${'x'.repeat(400 - 'Another search is running.'.length - 2)}…`)
  })

  it('a server from before the search, a refusal and a search that gets no answer lay no chip and say one sentence, a refusal in the server\'s words', async () => {
    const old = await asking([chosen('a.md')], { search: 'none' })
    await old.add()
    const refusal = 'Another search for files is running. Try again when it has ended.'
    const refused = await asking([chosen('a.md')], () => {
      throw new AgentApiError('busy', refusal, 409)
    })
    await refused.add()
    const lost = await asking([chosen('a.md')], () => {
      throw new Error('network')
    })
    await lost.add()
    expect([old, refused, lost].map(({ state }) => [state().files.checkout, state().fileTrouble.checkout, state().lookingForFiles.checkout])).toEqual([
      [undefined, NO_FILE_SEARCH, undefined],
      [undefined, refusal, undefined],
      [undefined, FILES_NOT_LOOKED_FOR, undefined],
    ])
  })

  it('go to the chat in which they were chosen: another diagram that took the stage meanwhile gets none', async () => {
    const world = await asking([chosen('a.md')], { search: 'done', files: [at('a.md')] })
    world.parts.choose = async () => {
      world.world.diagram = 'other'
      return [chosen('a.md')]
    }
    await world.add()
    expect([world.state().files.checkout, world.state().files.other]).toEqual([[`${FOLDER}/a.md`], undefined])
  })
})

describe('a file whose name reads as one that holds a secret', () => {
  it('gets no chip and is not looked for; one sentence says why, in the words of a file that is drawn from, and the others are added', async () => {
    const { add, seen, state } = await asking([chosen('prod.env'), chosen('notes.md')], { search: 'done', files: [at('notes.md')] })
    await add()
    expect(seen.searches.map(([, files]) => files.map((file) => file.name))).toEqual([['notes.md']])
    expect(state().files.checkout).toEqual([`${FOLDER}/notes.md`])
    expect(state().fileTrouble.checkout).toBe('"prod.env" seems to hold a secret (its name: a file of settings for a program), so it was not added to the message.')
  })

  it('chosen alone asks the server nothing; its name is asked and the file is never read', async () => {
    const { add, seen, state } = await asking([chosen('id_rsa')])
    await add()
    expect([seen.searches, state().files.checkout]).toEqual([[], undefined])
    expect(state().fileTrouble.checkout).toMatch(/^"id_rsa" seems to hold a secret \(its name: .+\), so it was not added to the message\.$/)
    expect(withoutSecrets([chosen('notes.md'), chosen('.npmrc')]).files.map((file) => file.name)).toEqual(['notes.md'])
  })

  it('a numbered or renamed copy of a key file gets no chip either, and the file beside it that only carries the ending is added', async () => {
    const { add, seen, state } = await asking([chosen('server.key.1'), chosen('store.p12.bak2'), chosen('server.key.new'), chosen('server.key.pub')], { search: 'done', files: [at('server.key.pub')] })
    await add()
    expect(seen.searches.map(([, files]) => files.map((file) => file.name))).toEqual([['server.key.pub']])
    expect(state().files.checkout).toEqual([`${FOLDER}/server.key.pub`])
    expect(state().fileTrouble.checkout).toBe('"server.key.1" seems to hold a secret (its name: a key file), so it was not added to the message.')
  })
})

describe('where no chooser opens', () => {
  it('with no folder in the field the app says to choose it first, and the keyboard goes to the field', async () => {
    const { add, seen } = await asking([chosen('a.md')], undefined, TAKING_FILES, null)
    await add()
    expect([seen.chooser, seen.said, seen.toField, seen.searches]).toEqual([0, [FOLDER_FIRST], 1, []])
  })

  it('a server that takes no files, a chat about a tutorial, no chat and an agent that works in no folder each say one sentence', async () => {
    const older = await asking([chosen('a.md')], undefined, TAKING_FOLDERS)
    await older.add()
    const tutorial = await asking([chosen('a.md')])
    tutorial.parts.chat = { ...tutorial.agent, chatKey: () => TUTORIAL_CHAT }
    await tutorial.add()
    const none = await asking([chosen('a.md')])
    none.world.diagram = null
    await none.add()
    const noFolder = await asking([chosen('a.md')], undefined, { ...TAKING_FILES, harnesses: TAKING_FILES.harnesses.map((harness) => ({ ...harness, inFolder: false })) })
    await noFolder.add()
    expect([older, tutorial, none, noFolder].map(({ seen }) => [seen.chooser, seen.said, seen.toField])).toEqual([
      [0, [NO_FILES_HERE], 0],
      [0, [NO_FILES_IN_TUTORIAL], 0],
      [0, [NO_CHAT_FOR_FILES], 0],
      [0, [noFolderForAgent(noFolder.state().harnesses[0].name)], 0],
    ])
  })

  it('a chooser that is closed with nothing chosen asks the server nothing and says nothing', async () => {
    const { add, seen, state } = await asking([])
    await add()
    expect([seen.chooser, seen.searches, seen.said, state().fileTrouble.checkout]).toEqual([1, [], [], undefined])
  })
})

describe('files that are let go on the tab', () => {
  it('go the road from where the chooser hands its files over: no chooser opens, and the search, the refused name, the chip and the keyboard are those of chosen files', async () => {
    const { parts, seen, state } = await asking([], { search: 'done', files: [at('notes.md')] })
    const letGo = [chosen('notes.md'), chosen('prod.env')]
    await addFilesLetGo({ files: letGo, folders: 0 }, parts)
    expect([seen.chooser, seen.searches.map(([, asked]) => asked.map((file) => file.name)), state().files.checkout, seen.said, seen.toBox]).toEqual([0, [['notes.md']], [`${FOLDER}/notes.md`], [], 1])
    expect(state().fileTrouble.checkout).toBe(withoutSecrets(letGo).said)
  })

  it('a folder among them is said once, in the words of a folder let go on the drawing, and the files beside it go the road; a folder alone asks the server nothing', async () => {
    const beside = await asking([], { search: 'done', files: [at('notes.md')] })
    await addFilesLetGo({ files: [chosen('notes.md')], folders: 2 }, beside.parts)
    const alone = await asking([])
    await addFilesLetGo({ files: [], folders: 1 }, alone.parts)
    expect([beside.seen.said, beside.state().files.checkout, alone.seen.said, alone.seen.searches]).toEqual([[FOLDER_NOT_DROPPED], [`${FOLDER}/notes.md`], [FOLDER_NOT_DROPPED], []])
  })

  it('with no folder in the field a file that is let go waits, the app says nothing and nothing is looked for; where the chat takes no files the road says its own sentence and keeps nothing', async () => {
    const noFolder = await asking([], undefined, TAKING_FILES, null)
    await addFilesLetGo({ files: [chosen('a.md')], folders: 0 }, noFolder.parts)
    const older = await asking([], undefined, TAKING_FOLDERS)
    await addFilesLetGo({ files: [chosen('a.md')], folders: 0 }, older.parts)
    expect([noFolder, older].map(({ seen, state }) => [seen.said, seen.toField, seen.toBox, seen.searches, state().waitingFiles.checkout])).toEqual([
      [[], 0, 1, [], [{ name: 'a.md', size: 10, modified: 1_700_000_000_000, whole: null }]],
      [[NO_FILES_HERE], 0, 0, [], undefined],
    ])
    expect(lineOfWaiting(noFolder.state().waitingFiles.checkout, null)).toBe('Choose the folder "a.md" is in.')
  })
})

describe('a search that is given up before the server answers', () => {
  /** An asking whose search answers when the case lets it. */
  async function held(files: File[]) {
    const world = await asking(files)
    const answers: Array<(answer: FilePlacesAnswer) => void> = []
    world.parts.find = () => new Promise((resolve) => void answers.push(resolve))
    const looking = () => vi.waitFor(() => expect(world.state().lookingForFiles.checkout).toBe(1))
    return { ...world, answers, looking }
  }

  it('lays no chip and no sentence when its answer comes, and leaves the keyboard where it is', async () => {
    const { add, agent, answers, looking, seen, state } = await held([chosen('a.md'), chosen('b.md')])
    const adding = add()
    await looking()
    agent.giveUpFiles()
    answers[0]({ search: 'done', files: [at('a.md'), NOT_THERE] })
    await adding
    expect([state().files.checkout, state().fileTrouble.checkout, state().lookingForFiles.checkout, seen.toBox]).toEqual([undefined, undefined, undefined, 0])
  })

  it('given up, files added again, the first answer comes: the mark of the second search stands, and its files are laid when it answers', async () => {
    const { add, agent, answers, looking, state } = await held([chosen('a.md')])
    const first = add()
    await looking()
    agent.giveUpFiles()
    const second = add()
    await looking()
    answers[0]({ search: 'done', files: [at('old/a.md')] })
    await first
    expect([state().files.checkout, state().lookingForFiles.checkout]).toEqual([undefined, 1])
    answers[1]({ search: 'done', files: [at('a.md')] })
    await second
    expect([state().files.checkout, state().lookingForFiles.checkout]).toEqual([[`${FOLDER}/a.md`], undefined])
  })
})

type World = Awaited<ReturnType<typeof asking>>
/** The folder dialog as a row answers it, and how often it was asked. */
function dialog(world: World, answer: FolderDialogAnswer | (() => Promise<FolderDialogAnswer>)): DialogAsking & { asked: number } {
  const parts = {
    asked: 0,
    ask: async () => {
      parts.asked += 1
      return typeof answer === 'function' ? answer() : answer
    },
    diagramId: () => world.world.diagram,
    say: world.parts.say,
    goToField: world.parts.goToField,
  }
  return parts
}
const CHOSEN: FolderDialogAnswer = { dialog: 'chosen', folder: FOLDER }

describe('a file that waits for its folder', () => {
  /** Files let go on a chat on a server that takes files, with no folder in the field unless one is given. */
  async function letGo(files: File[], answer?: FilePlacesAnswer | (() => Promise<FilePlacesAnswer>), folder: string | null = null): Promise<World> {
    const world = await asking([], answer, TAKING_FILES, folder)
    await addFilesLetGo({ files, folders: 0 }, world.parts)
    return world
  }
  const waits = (world: World): string[] => (world.state().waitingFiles.checkout ?? []).map((file) => file.name)
  /** What is under way has its turn. */
  const settled = () => new Promise<void>((done) => setTimeout(done))

  it('what does not wait says the sentence it said: a name that reads as a secret, a refused search, a search with no answer, a server from before the search', async () => {
    const secret = await letGo([chosen('.env')])
    const refused = await letGo([chosen('a.md')], async () => Promise.reject(new AgentApiError('refused', 'That folder is too wide.', 400)), FOLDER)
    const silent = await letGo([chosen('a.md')], async () => Promise.reject(new Error('no answer')), FOLDER)
    const older = await letGo([chosen('a.md')], { search: 'none' }, FOLDER)
    expect([secret, refused, silent, older].map((world) => [waits(world), world.state().fileTrouble.checkout])).toEqual([
      [[], expect.stringContaining('seems to hold a secret')],
      [[], 'That folder is too wide.'],
      [[], FILES_NOT_LOOKED_FOR],
      [[], NO_FILE_SEARCH],
    ])
  })

  it('the same file waits once, and the files that wait count among the eight of a message: what finds no room says so and does not wait', async () => {
    const world = await letGo([chosen('a.md'), chosen('a.md')])
    expect(waits(world)).toEqual(['a.md'])
    await addFilesLetGo({ files: Array.from({ length: FILES_A_MESSAGE }, (_, n) => chosen(`${n}.md`)), folders: 0 }, world.parts)
    expect([waits(world).length, waits(world).at(-1), world.state().fileTrouble.checkout]).toEqual([FILES_A_MESSAGE, '6.md', tooManyFiles(1)])
  })

  it('the button asks for the folder dialog once: closed, none on this computer, refused, or answered for another diagram, no folder is set, nothing is looked for and the file waits', async () => {
    const tried: Array<[FolderDialogAnswer | (() => Promise<FolderDialogAnswer>), string[], number]> = [
      [{ dialog: 'closed' }, [], 0],
      [{ dialog: 'none' }, [NO_FOLDER_DIALOG], 1],
      [async () => Promise.reject(new AgentApiError('refused', 'Folders are chosen on the computer the server runs on.', 403)), ['Folders are chosen on the computer the server runs on.'], 1],
    ]
    for (const [answer, said, toField] of tried) {
      const world = await letGo([chosen('a.md')])
      const asked = dialog(world, answer)
      await chooseItsFolder(world.parts, asked)
      expect([asked.asked, world.seen.said, world.seen.toField, world.seen.searches, world.state().folders.checkout, waits(world)]).toEqual([1, said, toField, [], undefined, ['a.md']])
    }
    const moved = await letGo([chosen('a.md')])
    const elsewhere = dialog(moved, async () => {
      moved.world.diagram = 'other'
      return CHOSEN
    })
    await chooseItsFolder(moved.parts, elsewhere)
    expect([moved.seen.said, moved.seen.searches, moved.state().folders.other, moved.state().folders.checkout, waits(moved)]).toEqual([[FOLDER_FOR_ANOTHER_DIAGRAM], [], undefined, undefined, ['a.md']])
  })

  it('the chosen folder is set as the folder of the chat and one search follows, by name, size and date: a file that it holds stands with its place, one that it does not hold still waits, and the keyboard is in the box', async () => {
    const world = await letGo([chosen('a.md'), chosen('b.md')], { search: 'done', files: [at('docs/a.md'), NOT_THERE] })
    const stop = hearFolders(world.parts)
    await chooseItsFolder(world.parts, dialog(world, CHOSEN))
    await vi.waitFor(() => expect(world.state().files.checkout).toEqual([`${FOLDER}/docs/a.md`]))
    expect(world.seen.searches).toEqual([[FOLDER, ['a.md', 'b.md'].map((name) => ({ name, size: 10, modified: 1_700_000_000_000 })), world.state().defaultHarness ?? undefined]])
    // The keyboard went to the box at the drop and at the press.
    expect([world.state().folders.checkout?.folder, waits(world), world.seen.said, world.seen.toBox]).toEqual([FOLDER, ['b.md'], [], 2])
    expect(lineOfWaiting(world.state().waitingFiles.checkout, FOLDER)).toBe(notInFolder(['b.md']))
    stop()
  })

  it('the folder that stands already, chosen by the button, is looked through once more, and no press is followed by two searches', async () => {
    const world = await letGo([chosen('b.md')], { search: 'done', files: [NOT_THERE] }, FOLDER)
    const stop = hearFolders(world.parts)
    expect(world.seen.searches.length).toBe(1)
    await chooseItsFolder(world.parts, dialog(world, CHOSEN))
    await settled()
    expect([world.seen.searches.length, world.seen.searches[1][1], waits(world)]).toEqual([2, [{ name: 'b.md', size: 10, modified: 1_700_000_000_000 }], ['b.md']])
    await chooseItsFolder(world.parts, dialog(world, { dialog: 'chosen', folder: '/Users/you/Downloads' }))
    await settled()
    expect([world.seen.searches.length, world.seen.searches[2][0]]).toEqual([3, '/Users/you/Downloads'])
    stop()
  })

  it('a second press while the dialog stands open says where the dialog is and opens none', async () => {
    let close: (answer: FolderDialogAnswer) => void = () => {}
    const world = await letGo([chosen('a.md')])
    const asked = dialog(world, () => new Promise<FolderDialogAnswer>((answer) => (close = answer)))
    const first = chooseItsFolder(world.parts, asked)
    await chooseItsFolder(world.parts, asked)
    expect([asked.asked, world.seen.said]).toEqual([1, [FOLDER_DIALOG_IS_OPEN]])
    close({ dialog: 'closed' })
    await first
    const again = chooseItsFolder(world.parts, asked)
    expect(asked.asked).toBe(2)
    close({ dialog: 'closed' })
    await again
  })

  it('a folder that the chat gets by any road finds a file that waits, and leaves the keyboard where it is; a field that is emptied asks nothing', async () => {
    const world = await letGo([chosen('a.md')], { search: 'done', files: [at('a.md')] })
    const stop = hearFolders(world.parts)
    world.agent.chooseFolder(FOLDER)
    await vi.waitFor(() => expect(world.state().files.checkout).toEqual([`${FOLDER}/a.md`]))
    expect([world.seen.searches.length, waits(world), world.seen.toBox]).toEqual([1, [], 1])
    await addFilesLetGo({ files: [chosen('b.md')], folders: 0 }, { ...world.parts, find: async () => ({ search: 'done', files: [NOT_THERE] }) })
    world.agent.chooseFolder('')
    await settled()
    expect([world.seen.searches.length, waits(world)]).toEqual([1, ['b.md']])
    stop()
  })

  it('a search that is given up, refused or not answered leaves the file waiting, and the line asks for its folder', async () => {
    let end: (answer: FilePlacesAnswer) => void = () => {}
    const stopped = await letGo([chosen('a.md')], () => new Promise<FilePlacesAnswer>((answer) => (end = answer)))
    const stop = hearFolders(stopped.parts)
    stopped.agent.chooseFolder(FOLDER)
    expect(stopped.state().lookingForFiles.checkout).toBe(1)
    stopped.agent.giveUpFiles()
    end({ search: 'done', files: [at('a.md')] })
    await settled()
    expect([stopped.state().files.checkout, waits(stopped)]).toEqual([undefined, ['a.md']])
    stop()
    const refused = await letGo([chosen('a.md')], async () => Promise.reject(new AgentApiError('refused', 'That folder is too wide.', 400)))
    const stopRefused = hearFolders(refused.parts)
    refused.agent.chooseFolder(FOLDER)
    await vi.waitFor(() => expect(refused.state().fileTrouble.checkout).toBe('That folder is too wide.'))
    expect([waits(refused), lineOfWaiting(refused.state().waitingFiles.checkout, FOLDER)]).toEqual([['a.md'], chooseFolderOf(['a.md'])])
    stopRefused()
  })

  it('the files are for the chat that they waited for: the folder of another diagram that took the stage looks for none, and gets none', async () => {
    const world = await letGo([chosen('a.md')], { search: 'done', files: [at('a.md')] })
    const stop = hearFolders(world.parts)
    world.world.diagram = 'other'
    world.agent.chooseFolder(FOLDER)
    await settled()
    expect([world.seen.searches, world.state().files.other, world.state().waitingFiles.other, waits(world)]).toEqual([[], undefined, undefined, ['a.md']])
    stop()
  })

  describe('a chat that gets another folder while its files are looked for', () => {
    const OTHER = '/Users/you/code/site'
    const THIRD = '/Users/you/code/blog'
    const DONE = (...files: FilePlace[]): FilePlacesAnswer => ({ search: 'done', files })
    /** A chat that hears its folder, whose every search answers when the row lets it: the folders that were asked, in their order. */
    async function held(folder: string | null = FOLDER) {
      const world = await asking([], undefined, TAKING_FILES, folder)
      const answers: Array<(answer: FilePlacesAnswer) => void> = []
      const find = world.parts.find
      world.parts.find = (...asked) => {
        void find(...asked)
        return new Promise((answer) => void answers.push(answer))
      }
      const stop = hearFolders(world.parts)
      const asked = (searches: number) => vi.waitFor(() => expect(world.seen.searches.map(([where]) => where)).toHaveLength(searches))
      return { ...world, answers, stop, asked, folders: () => world.seen.searches.map(([where]) => where), letGo: (...files: File[]) => addFilesLetGo({ files, folders: 0 }, world.parts) }
    }
    const lines = (world: World): string => lineOfWaiting(world.state().waitingFiles.checkout ?? [], folderInUse(world.state(), 'checkout'))

    it('a file that is let go gets no place under the folder that the chat had: it waits, is looked for once in the folder that stands, and stands with its place there; no message goes before', async () => {
      const world = await held()
      const adding = world.letGo(chosen('a.md'))
      await world.asked(1)
      world.agent.chooseFolder(OTHER)
      world.answers[0](DONE(at('old/a.md')))
      await world.asked(2)
      expect([world.state().files.checkout, world.state().waitingFiles.checkout, world.seen.searches[1]]).toEqual([undefined, [{ name: 'a.md', size: 10, modified: 1_700_000_000_000, whole: null }], [OTHER, [{ name: 'a.md', size: 10, modified: 1_700_000_000_000 }], world.state().defaultHarness ?? undefined]])
      await world.agent.send('Draw this page')
      expect(world.fake.turns).toEqual([])
      world.answers[1](DONE(at('new/a.md')))
      await adding
      expect([world.state().files.checkout, waits(world), world.folders(), world.seen.toBox]).toEqual([[`${OTHER}/new/a.md`], [], [FOLDER, OTHER], 1])
      await world.agent.send('Draw this page')
      expect(world.fake.turns.map(({ request }) => [request.folder, request.files])).toEqual([[OTHER, [`${OTHER}/new/a.md`]]])
      world.stop()
    })

    it('where the folder that stands does not hold the file either, it waits on and the line names it', async () => {
      const world = await held()
      const adding = world.letGo(chosen('a.md'))
      await world.asked(1)
      world.agent.chooseFolder(OTHER)
      world.answers[0](DONE(at('a.md')))
      await world.asked(2)
      world.answers[1](DONE(NOT_THERE))
      await adding
      expect([world.state().files.checkout, waits(world), lines(world), world.folders()]).toEqual([undefined, ['a.md'], notInFolder(['a.md']), [FOLDER, OTHER]])
      world.stop()
    })

    it('with the field emptied meanwhile the file waits, the line asks for its folder and the server is asked nothing more', async () => {
      const world = await held()
      const adding = world.letGo(chosen('a.md'))
      await world.asked(1)
      world.agent.chooseFolder('')
      world.answers[0](DONE(at('a.md')))
      await adding
      await settled()
      expect([world.state().files.checkout, waits(world), lines(world), world.folders(), world.seen.toBox]).toEqual([undefined, ['a.md'], chooseFolderOf(['a.md']), [FOLDER], 1])
      world.stop()
    })

    it('a file that waited already, two folders one after the other, and the first answers last with a place: no chip, the file waits as the folder that stands left it, and that folder was asked once', async () => {
      const world = await held(null)
      await world.letGo(chosen('a.md'))
      world.agent.chooseFolder(FOLDER)
      await world.asked(1)
      world.agent.chooseFolder(OTHER)
      await world.asked(2)
      world.answers[1](DONE(NOT_THERE))
      await vi.waitFor(() => expect(world.state().waitingFiles.checkout?.map((file) => file.whole)).toEqual([true]))
      world.answers[0](DONE(at('old/a.md')))
      await vi.waitFor(() => expect(world.state().lookingForFiles.checkout).toBeUndefined())
      expect([world.state().files.checkout, world.state().waitingFiles.checkout?.map((file) => file.whole), lines(world), world.folders()]).toEqual([undefined, [true], notInFolder(['a.md']), [FOLDER, OTHER]])
      world.stop()
    })

    it('a folder that changes once more during the second search: the file stands with its place under the third folder, each folder asked once', async () => {
      const world = await held()
      const adding = world.letGo(chosen('a.md'))
      await world.asked(1)
      world.agent.chooseFolder(OTHER)
      world.answers[0](DONE(at('a.md')))
      await world.asked(2)
      world.agent.chooseFolder(THIRD)
      await world.asked(3)
      world.answers[1](DONE(at('a.md')))
      await adding
      expect([world.state().files.checkout, waits(world)]).toEqual([undefined, ['a.md']])
      world.answers[2](DONE(at('a.md')))
      await vi.waitFor(() => expect(world.state().files.checkout).toEqual([`${THIRD}/a.md`]))
      expect([waits(world), world.folders()]).toEqual([[], [FOLDER, OTHER, THIRD]])
      world.stop()
    })

    it('what found no room among the files that were let go is said once, when the folder that stands has answered', async () => {
      const world = await held()
      const nine = Array.from({ length: FILES_A_MESSAGE + 1 }, (_, n) => chosen(`${n}.md`))
      const adding = world.letGo(...nine)
      await world.asked(1)
      world.agent.chooseFolder(OTHER)
      world.answers[0](DONE(...nine.slice(1).map((file) => at(file.name))))
      await world.asked(2)
      expect(world.state().fileTrouble.checkout).toBeUndefined()
      world.answers[1](DONE(...nine.slice(1).map(() => NOT_THERE)))
      await adding
      expect([world.state().fileTrouble.checkout, waits(world).length, world.state().files.checkout]).toEqual([tooManyFiles(1), FILES_A_MESSAGE, undefined])
      world.stop()
    })

    /** Eight files for each of two goes, named by their go; what the server answers a go: every file found, or none. */
    const twoGoes = (): File[][] => [0, 1].map((go) => Array.from({ length: FILES_A_MESSAGE }, (_, n) => chosen(`${go}-${n}.md`)))
    const FOUND = (go: File[]): FilePlacesAnswer => DONE(...go.map((file) => at(file.name)))
    const MISSED = (go: File[]): FilePlacesAnswer => DONE(...go.map(() => NOT_THERE))
    const above = (world: World) => [(world.state().files.checkout ?? []).map((path) => path.slice(FOLDER.length + 1)), waits(world), world.state().fileTrouble.checkout]
    const names = (go: File[]): string[] => go.map((file) => file.name)

    it.each([
      ['both are found: the first eight stand with their place', FOUND, FOUND, (goes: File[][]) => [names(goes[0]), []]],
      ['neither is found: the first eight wait for their folder', MISSED, MISSED, (goes: File[][]) => [[], names(goes[0])]],
      ['the first is found and the second is not: the first eight stand with their place and none waits', FOUND, MISSED, (goes: File[][]) => [names(goes[0]), []]],
      ['the first is not found and the second is: the second eight stand with their place and none waits', MISSED, FOUND, (goes: File[][]) => [names(goes[1]), []]],
    ])('sixteen files let go in two goes, the second before the first is answered, %s; the line says that 8 more were not added', async (_, first, second, stands) => {
      const world = await held()
      const goes = twoGoes()
      const adding = goes.map((go) => world.letGo(...go))
      await world.asked(2)
      world.answers[0](first(goes[0]))
      world.answers[1](second(goes[1]))
      await Promise.all(adding)
      expect(above(world)).toEqual([...stands(goes), tooManyFiles(FILES_A_MESSAGE)])
      expect(world.seen.searches.map(([, asked]) => asked.length)).toEqual([FILES_A_MESSAGE, FILES_A_MESSAGE])
      world.stop()
    })

    it('a second go of which the server finds four and misses four, on top of eight files that stand: none of the eight is added, and the line says so in one number', async () => {
      const world = await held()
      const goes = twoGoes()
      const adding = goes.map((go) => world.letGo(...go))
      await world.asked(2)
      world.answers[0](FOUND(goes[0]))
      world.answers[1](DONE(...goes[1].map((file, n) => (n < 4 ? at(file.name) : NOT_THERE))))
      await Promise.all(adding)
      expect(above(world)).toEqual([names(goes[0]), [], tooManyFiles(FILES_A_MESSAGE)])
      world.stop()
    })

    it('a search that is given up lays nothing and keeps nothing, whatever folder the chat has by then', async () => {
      const world = await held()
      const adding = world.letGo(chosen('a.md'))
      await world.asked(1)
      world.agent.chooseFolder(OTHER)
      world.agent.giveUpFiles()
      world.answers[0](DONE(at('a.md')))
      await adding
      expect([world.state().files.checkout, waits(world), world.folders(), world.seen.toBox]).toEqual([undefined, [], [FOLDER], 0])
      world.stop()
    })

    it('a picture among the files waits as a file: it is handed to no reader, and stands with its place where the folder that stands holds it', async () => {
      const world = await held()
      const photo = (name: string): File => ({ ...chosen(name), type: 'image/png' }) as File
      const adding = world.letGo(photo('a.png'), photo('b.png'))
      await world.asked(1)
      world.agent.chooseFolder(OTHER)
      world.answers[0](DONE(NOT_THERE, NOT_THERE))
      await world.asked(2)
      expect([world.seen.pictures, waits(world)]).toEqual([[], ['a.png', 'b.png']])
      world.answers[1](DONE(at('img/a.png'), NOT_THERE))
      await adding
      expect([world.seen.pictures, world.state().files.checkout, waits(world)]).toEqual([[], [`${OTHER}/img/a.png`], ['b.png']])
      world.stop()
    })
  })
})

describe('files that are let go while a message is on its way that the server refuses for the folder of its file', () => {
  const [A, B] = ['/Users/you/A', '/Users/you/B']
  /** What each folder holds, by name. */
  const DISK: Record<string, Record<string, string>> = { [A]: { 'a.md': 'docs/a.md', 'b.md': 'b.md' }, [B]: { 'a.md': 'new/a.md', 'x.md': 'x.md', 'y.md': 'y.md' } }
  const outside = (path: string): string => `"${path}" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.`
  /** What is under way has its turn. */
  const settled = () => new Promise<void>((done) => setTimeout(done))
  const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

  /**
   * A chat in the folder A that hears its folder, on a server as it is: one search at a time (a second is
   * refused), answered from the disk when the row lets it; a message is refused where a file of it is not under
   * the folder that it names, when the row lets its answer arrive.
   */
  async function served() {
    const world = await asking([], undefined, TAKING_FILES, A)
    const { agent, fake, state, parts } = world
    const searches: Array<{ folder: string; names: string[]; answer: (answer: FilePlacesAnswer) => void }> = []
    parts.find = (folder, files) => {
      if (searches.length > 0) return Promise.reject(new AgentApiError('busy', 'Another search for files is running. Ask again when it has ended.', 409))
      return new Promise((answer) => void searches.push({ folder, names: files.map((file) => file.name), answer }))
    }
    fake.startAnswer = () => {
      const { chatId, request } = fake.turns[fake.turns.length - 1]
      const out = (request.files ?? []).find((path) => !path.startsWith(`${request.folder}/`))
      if (out !== undefined) throw new AgentApiError('refused', outside(out), 403, 'file-outside-folder')
      return { chatId, turn: String(fake.turns.length) }
    }
    const stop = hearFolders(parts)
    const letGo: string[] = []
    let arrive: (() => void) | null = null
    const does: Record<string, () => void> = {
      'folder A': () => agent.chooseFolder(A),
      'folder B': () => agent.chooseFolder(B),
      'field emptied': () => agent.chooseFolder(''),
      'search answers': () => {
        const search = searches.shift()
        search?.answer({ search: 'done', files: search.names.map((name) => (DISK[search.folder]?.[name] === undefined ? NOT_THERE : at(DISK[search.folder][name]))) })
      },
      press: () => {
        if (arrive !== null) return
        fake.slow = new Promise<void>((resolve) => (arrive = resolve))
        void agent.send('Draw these')
      },
      'turn answers': () => {
        fake.slow = null
        arrive?.()
        arrive = null
      },
    }
    /** One thing after the other, each when what the one before started has had its turn. `drop` lets files go by their names. */
    const play = async (...events: string[]): Promise<void> => {
      for (const event of events) {
        const names = event.startsWith('drop ') ? event.slice(5).split(' ') : []
        letGo.push(...names)
        if (names.length > 0) void addFilesLetGo({ files: names.map((name) => chosen(name)), folders: 0 }, parts)
        else does[event]()
        await settled()
      }
    }
    const chips = (): readonly string[] => state().files.checkout ?? []
    const waits = (): string[] => (state().waitingFiles.checkout ?? []).map((file) => file.name)
    const failed = () => world.chat().turns.filter((turn) => turn.status === 'failed')
    /** The files that were let go and are no chip, no waiting chip and in no failed message. */
    const lost = (): string[] => {
      const kept = new Set([...chips().map(nameOf), ...waits(), ...failed().flatMap((turn) => turn.fileNames ?? [])])
      return letGo.filter((name) => !kept.has(name))
    }
    return { ...world, play, chips, waits, failed, lost, stop }
  }

  it('a file that went with the message is not lost where another is let go meanwhile: the message stays a failed one that names it, the other file has its chip, and "Try again" sends the file of the message', async () => {
    const sequences = [
      ['drop b.md', 'search answers', 'folder B', 'press', 'drop a.md'],
      ['drop a.md', 'search answers', 'folder B', 'press', 'folder A', 'drop b.md'],
      ['drop b.md', 'drop a.md', 'search answers', 'folder B', 'press', 'drop a.md'],
      ['drop b.md', 'search answers', 'folder B', 'press', 'drop a.md', 'drop a.md'],
      ['drop b.md', 'search answers', 'folder B', 'press', 'drop a.md', 'search answers'],
      ['drop b.md', 'search answers', 'folder B', 'press', 'folder A', 'drop a.md'],
      ['drop b.md', 'search answers', 'field emptied', 'folder B', 'press', 'drop a.md'],
      ['folder B', 'drop a.md', 'search answers', 'folder A', 'press', 'drop b.md'],
    ]
    for (const sequence of sequences) {
      const world = await served()
      await world.play(...sequence, 'search answers', 'turn answers', 'search answers')
      expect([sequence, world.lost(), world.failed().length, world.chips().length + world.waits().length]).toEqual([sequence, [], 1, 1])
      const [message] = world.failed()
      await world.agent.retry(message.key)
      expect([sequence, world.fake.turns.length, world.fake.turns.at(-1)?.request.files?.map(nameOf)]).toEqual([sequence, 2, message.fileNames])
      world.stop()
    }
  })

  it('seven files went with the message, two more are let go meanwhile and the chat gets another folder: both stand with their places, the message is a failed one that names its seven, and no sentence stands above the box', async () => {
    const world = await served()
    const seven = Array.from({ length: FILES_A_MESSAGE - 1 }, (_, n) => `/Users/you/Z/f${n + 1}.md`)
    world.agent.layFiles('checkout', seven, null)
    await world.play('press', 'drop x.md y.md', 'folder B', 'turn answers', 'search answers', 'search answers')
    expect([world.chips(), world.waits(), world.lost(), world.state().fileTrouble.checkout]).toEqual([[`${B}/x.md`, `${B}/y.md`], [], [], undefined])
    expect(world.failed().map((turn) => [turn.message, turn.fileNames, turn.error])).toEqual([['Draw these', seven.map(nameOf), outside(seven[0])]])
    await world.agent.retry(world.failed()[0].key)
    expect(world.fake.turns.map(({ request }) => request.files)).toEqual([seven, seven])
    world.stop()
  })
})

describe('a picture that has no place goes as the picture', () => {
  /** A file that says what it is; whatever would read it throws, as for every file of these rows. */
  const saying = (name: string, type = 'image/png'): File => ({ ...chosen(name), type }) as File
  /** What the door makes of a picture: the road hands the file over, and the store has the door read it. */
  const readPicture = async () => ({ data: 'data:image/jpeg;base64,AAAA', type: 'image/jpeg' as const, bytes: 1000, width: 640, height: 400 })

  it('with no folder in the field a picture that is let go is handed over as a pasted one is: it does not wait and the server is asked nothing; a file that says no type, or another type, waits beside it', async () => {
    const world = await asking([], undefined, TAKING_FILES, null)
    await addFilesLetGo({ files: [saying('photo.png'), chosen('scan'), saying('notes.md', 'text/markdown'), saying('drawing.svg', 'image/svg+xml')], folders: 0 }, world.parts)
    expect([world.seen.pictures, world.state().waitingFiles.checkout.map((file) => file.name), world.seen.searches, world.seen.said, world.seen.toBox]).toEqual([[['photo.png', 'drawing.svg']], ['scan', 'notes.md'], [], [], 1])
  })

  it('with a folder in the field the search comes first: a picture that it finds is a chip with its place, one that it does not find goes as the picture, and a text file is never handed over', async () => {
    const world = await asking([saying('found.png'), saying('elsewhere.png'), chosen('elsewhere.md')], { search: 'done', files: [at('img/found.png'), NOT_THERE, NOT_SEARCHED] })
    await world.add()
    expect([world.state().files.checkout, world.seen.pictures, world.state().waitingFiles.checkout.map((file) => file.name)]).toEqual([[`${FOLDER}/img/found.png`], [['elsewhere.png']], ['elsewhere.md']])
  })

  it('where nothing waits no picture is handed over: a refused search, a chat that takes no files, a name that reads as a secret', async () => {
    const refused = await asking([saying('a.png')], async () => Promise.reject(new AgentApiError('refused', 'That folder is too wide.', 400)))
    await refused.add()
    const older = await asking([], undefined, TAKING_FOLDERS, null)
    await addFilesLetGo({ files: [saying('a.png')], folders: 0 }, older.parts)
    const secret = await asking([], undefined, TAKING_FILES, null)
    await addFilesLetGo({ files: [saying('.env')], folders: 0 }, secret.parts)
    expect([refused, older, secret].map(({ seen, state }) => [seen.pictures, state().waitingFiles.checkout])).toEqual([[[], undefined], [[], undefined], [[], undefined]])
    expect(older.seen.said).toEqual([NO_FILES_HERE])
  })

  it('is for the chat that it was let go on: with another diagram on the stage by the end of the search it is handed to none, and waits as a file of its chat', async () => {
    let end: (answer: FilePlacesAnswer) => void = () => {}
    const world = await asking([saying('a.png')], () => new Promise<FilePlacesAnswer>((answer) => (end = answer)))
    const adding = world.add()
    await vi.waitFor(() => expect(world.seen.searches.length).toBe(1))
    world.world.diagram = 'other'
    end({ search: 'done', files: [NOT_THERE] })
    await adding
    expect([world.seen.pictures, world.state().waitingFiles.checkout.map((file) => file.name), world.state().pictures.other]).toEqual([[], ['a.png'], undefined])
  })

  it('meets the checks and the sentences of a pasted picture: a fourth says that a message takes three, and a server that takes no pictures says so and keeps none', async () => {
    const four = ['a', 'b', 'c', 'd'].map((name) => saying(`${name}.png`))
    const taking = await asking([], undefined, { ...TAKING_FILES, pictures: true }, null, { readPicture })
    await addFilesLetGo({ files: four, folders: 0 }, taking.parts)
    await vi.waitFor(() => expect(taking.state().pictures.checkout?.length).toBe(3))
    expect([taking.state().pictureTrouble.checkout, taking.state().waitingFiles.checkout, taking.state().files.checkout]).toEqual([tooManyPictures(1), undefined, undefined])
    const none = await asking([], undefined, TAKING_FILES, null, { readPicture })
    await addFilesLetGo({ files: four.slice(0, 1), folders: 0 }, none.parts)
    expect([none.state().pictureTrouble.checkout, none.state().pictures.checkout, none.state().waitingFiles.checkout]).toEqual([NO_PICTURES_HERE, undefined, undefined])
  })

  it('knows its file as the search knows it: its name, its size and the time of its last change, and nothing that the file holds', async () => {
    const world = await asking([], undefined, { ...TAKING_FILES, pictures: true }, null, { readPicture })
    await addFilesLetGo({ files: [{ ...saying('photo.png'), size: 88_000, lastModified: 1_700_000_000_456 } as File], folders: 0 }, world.parts)
    await vi.waitFor(() => expect(world.state().pictures.checkout?.map((one) => one.file)).toEqual([{ name: 'photo.png', size: 88_000, modified: 1_700_000_000_456 }]))
  })
})

describe('"Use its path" beside a picture that came from a file', () => {
  const photo = (): File => ({ ...chosen('photo.png'), type: 'image/png' }) as File
  const readPicture = async () => ({ data: 'data:image/jpeg;base64,AAAA', type: 'image/jpeg' as const, bytes: 1000, width: 640, height: 400 })
  /**
   * A picture that was let go on a chat that takes files and pictures and went as the picture, the folder of the
   * chat heard as the app hears it, and the press beside the picture. `place`: what the searches after the drop answer.
   */
  async function dropped(folder: string | null, place: FilePlace | ((searched: string) => Promise<FilePlacesAnswer>) = NOT_THERE) {
    let answers: (searched: string) => Promise<FilePlacesAnswer> = async () => ({ search: 'done', files: [NOT_THERE] })
    const world = await asking([], () => answers(world.seen.searches.at(-1)![0]), { ...TAKING_FILES, pictures: true }, folder, { readPicture })
    await addFilesLetGo({ files: [photo()], folders: 0 }, world.parts)
    await vi.waitFor(() => expect(world.state().pictures.checkout?.length).toBe(1))
    answers = typeof place === 'function' ? place : async () => ({ search: 'done', files: [place] })
    const [picture, searched, toBox] = [world.state().pictures.checkout[0], world.seen.searches.length, world.seen.toBox]
    const stop = hearFolders(world.parts)
    const press = (asked?: DialogAsking): Promise<void> => sendAsFile(picture.key, picture.file!, world.parts, asked).finally(stop)
    /** What stands after the press: the searches since the drop, the files with a place, those that wait, how many pictures, how often the keyboard went to the box. */
    const stands = () => [world.seen.searches.length - searched, world.state().files.checkout ?? [], (world.state().waitingFiles.checkout ?? []).map((file) => file.name), world.state().pictures.checkout?.length ?? 0, world.seen.toBox - toBox]
    return { world, picture, press, stands }
  }
  /** What each message that went carried: the paths of its files, and how many pictures. */
  const carried = (world: World) => world.fake.turns.map(({ request }) => [request.files ?? [], request.pictures?.length ?? 0])
  /** A dialog that stands until the row answers it. */
  function standing(world: World) {
    let answer: (chosen: FolderDialogAnswer) => void = () => {}
    const asked = dialog(world, () => new Promise<FolderDialogAnswer>((chosen) => (answer = chosen)))
    return { asked, choose: (chosen: FolderDialogAnswer) => answer(chosen) }
  }
  const OTHER = '/Users/you/code/site'

  it('with a folder that holds the file: one search, the file stands with its path, the picture is gone, nothing waits and the keyboard is in the message box', async () => {
    const { press, stands } = await dropped(FOLDER, at('img/photo.png'))
    await press()
    expect(stands()).toEqual([1, [`${FOLDER}/img/photo.png`], [], 0, 1])
  })

  it('with no folder the dialog is asked once and nothing is searched before it answers; the chosen folder is the folder of the chat, is searched once, and the picture is gone', async () => {
    let choose: (answer: FolderDialogAnswer) => void = () => {}
    const { world, press, stands } = await dropped(null, at('img/photo.png'))
    const asked = dialog(world, () => new Promise<FolderDialogAnswer>((answer) => (choose = answer)))
    const pressed = press(asked)
    await vi.waitFor(() => expect(asked.asked).toBe(1))
    expect(stands()).toEqual([0, [], [], 1, 0])
    choose(CHOSEN)
    await pressed
    await vi.waitFor(() => expect(stands()).toEqual([1, [`${FOLDER}/img/photo.png`], [], 0, 1]))
    expect([asked.asked, folderInUse(world.state(), 'checkout'), world.seen.searches.at(-1)?.[0]]).toEqual([1, FOLDER, FOLDER])
  })

  it('a dialog that is closed leaves the picture as it stood: no file waits, nothing is searched and nothing is said', async () => {
    const { world, press, stands } = await dropped(null)
    const asked = dialog(world, { dialog: 'closed' })
    await press(asked)
    expect([stands(), asked.asked, world.seen.said, world.state().fileTrouble.checkout]).toEqual([[0, [], [], 1, 0], 1, [], undefined])
  })

  it('a message with no room for one more file loses nothing: the picture stays, no file waits and the line says that a message takes 8 files', async () => {
    const { world, press, stands } = await dropped(FOLDER)
    const eight = Array.from({ length: FILES_A_MESSAGE }, (_, n) => `${FOLDER}/${n}.md`)
    world.agent.layFiles('checkout', eight, null)
    await press()
    expect([stands(), world.state().fileTrouble.checkout]).toEqual([[0, eight, [], 1, 0], tooManyFiles(1)])
  })

  it('a chat that takes no files by now says why, as "Add files to the message" does, and the picture stays', async () => {
    const { world, press, stands } = await dropped(FOLDER)
    world.fake.harnessAnswer = () => ({ ...TAKING_FOLDERS, pictures: true })
    await world.agent.check()
    await press()
    expect([stands(), world.seen.said]).toEqual([[0, [], [], 1, 0], [NO_FILES_HERE]])
  })

  it('a file that waits already is looked for once: where the folder does not hold it the picture stands and the file waits as it did; where it does, the file stands with its path once and neither waits', async () => {
    const missed = await dropped(FOLDER)
    missed.world.agent.layWaiting('checkout', [{ ...missed.picture.file!, whole: true }])
    await missed.press()
    const held = await dropped(FOLDER, at('img/photo.png'))
    held.world.agent.layWaiting('checkout', [{ ...held.picture.file!, whole: true }])
    await held.press()
    expect([missed.stands(), held.stands()]).toEqual([[1, [], ['photo.png'], 1, 1], [1, [`${FOLDER}/img/photo.png`], [], 0, 1]])
  })

  it('with a folder that does not hold the file the picture stands as it stood: one search, no file waits, no dialog is asked, the line names the file, and the message carries the picture and no file', async () => {
    const { world, press, stands } = await dropped(FOLDER)
    const asked = dialog(world, CHOSEN)
    await press(asked)
    expect([stands(), asked.asked, world.state().fileTrouble.checkout]).toEqual([[1, [], [], 1, 1], 0, notInFolder(['photo.png'])])
    await world.agent.send('What does it show?')
    expect(carried(world)).toEqual([[[], 1]])
  })

  it('while the search runs the picture stands, no file waits and no message goes; given up, the picture stands as it stood and goes with the next message', async () => {
    let end: (answer: FilePlacesAnswer) => void = () => {}
    const { world, press, stands } = await dropped(FOLDER, () => new Promise<FilePlacesAnswer>((answer) => (end = answer)))
    const pressed = press()
    await vi.waitFor(() => expect(stands()).toEqual([1, [], [], 1, 1]))
    await world.agent.send('What does it show?')
    expect(carried(world)).toEqual([])
    world.agent.giveUpFiles()
    end({ search: 'done', files: [at('img/photo.png')] })
    await pressed
    expect(stands()).toEqual([1, [], [], 1, 1])
    await world.agent.send('What does it show?')
    expect(carried(world)).toEqual([[[], 1]])
  })

  it('a search that is refused or not answered leaves the picture as it stood: no file waits, and the line says the sentence of the search', async () => {
    const refused = await dropped(FOLDER, () => Promise.reject(new AgentApiError('refused', 'That name has a line break.', 400)))
    await refused.press()
    const silent = await dropped(FOLDER, () => Promise.reject(new Error('no answer')))
    await silent.press()
    expect([refused.stands(), refused.world.state().fileTrouble.checkout, silent.stands(), silent.world.state().fileTrouble.checkout]).toEqual([[1, [], [], 1, 1], 'That name has a line break.', [1, [], [], 1, 1], FILES_NOT_LOOKED_FOR])
  })

  it('a chat that gets another folder, or a picture that is taken off, while its file is looked for: nothing of the answer is laid and no file waits', async () => {
    const answers: Array<(answer: FilePlacesAnswer) => void> = []
    const slow = () => new Promise<FilePlacesAnswer>((answer) => void answers.push(answer))
    const moved = await dropped(FOLDER, slow)
    const pressed = moved.press()
    await vi.waitFor(() => expect(answers).toHaveLength(1))
    moved.world.agent.chooseFolder(OTHER)
    answers[0]({ search: 'done', files: [at('img/photo.png')] })
    await pressed
    const gone = await dropped(FOLDER, slow)
    const pressedToo = gone.press()
    await vi.waitFor(() => expect(answers).toHaveLength(2))
    gone.world.agent.removePicture(gone.picture.key)
    answers[1]({ search: 'done', files: [at('img/photo.png')] })
    await pressedToo
    expect([moved.stands(), gone.stands()]).toEqual([[1, [], [], 1, 1], [1, [], [], 0, 1]])
  })

  it('while the dialog stands nothing of the press waits that an x could take off: the chosen folder is searched once and the file stands with its path in place of the picture', async () => {
    const { world, picture, press, stands } = await dropped(null, at('img/photo.png'))
    const { asked, choose } = standing(world)
    const pressed = press(asked)
    await vi.waitFor(() => expect(asked.asked).toBe(1))
    world.agent.removeWaiting(picture.file!)
    choose(CHOSEN)
    await pressed
    expect(stands()).toEqual([1, [`${FOLDER}/img/photo.png`], [], 0, 1])
  })

  it('a folder typed into the field while the dialog stands is searched for nothing: a message sent before the dialog ends carries the picture alone, and the folder chosen after it is searched for nothing', async () => {
    const { world, press, stands } = await dropped(null, at('img/photo.png'))
    const { asked, choose } = standing(world)
    const pressed = press(asked)
    await vi.waitFor(() => expect(asked.asked).toBe(1))
    world.agent.chooseFolder(FOLDER)
    await new Promise<void>((done) => setTimeout(done))
    await world.agent.send('What does it show?')
    expect(carried(world)).toEqual([[[], 1]])
    choose(CHOSEN)
    await pressed
    expect([stands(), folderInUse(world.state(), 'checkout')]).toEqual([[0, [], [], 0, 1], FOLDER])
  })

  it('another folder chosen in the dialog than the one typed meanwhile: the file is looked for in the chosen folder alone, and where that does not hold it the picture stands and no path stands under the typed folder', async () => {
    const { world, press, stands } = await dropped(null, async (searched) => ({ search: 'done', files: [searched === FOLDER ? at('img/photo.png') : NOT_THERE] }))
    const { asked, choose } = standing(world)
    const pressed = press(asked)
    await vi.waitFor(() => expect(asked.asked).toBe(1))
    world.agent.chooseFolder(FOLDER)
    await new Promise<void>((done) => setTimeout(done))
    choose({ dialog: 'chosen', folder: OTHER })
    await pressed
    expect([stands(), world.seen.searches.at(-1)?.[0], folderInUse(world.state(), 'checkout'), world.state().fileTrouble.checkout]).toEqual([[1, [], [], 1, 1], OTHER, OTHER, notInFolder(['photo.png'])])
  })
})

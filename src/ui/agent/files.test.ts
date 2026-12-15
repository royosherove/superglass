import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { FILES_A_MESSAGE } from '../../api/chatFiles'
import { FOLDER as FOLDER_NOT_DROPPED } from '../../drop/words'
import { AgentApiError } from '../../remote/agent'
import type { AgentHarnessList, FilePlace, FilePlacesAnswer, FileToFind, FolderDialogAnswer } from '../../remote/agent'
import { addFilesLetGo, addFilesToMessage, chooseItsFolder, found, hearFolders, lineOfWaiting, pathIn, withoutSecrets } from './files'
import type { FilesAsking } from './files'
import type { DialogAsking } from './folderDialog'
import { TUTORIAL_CHAT } from './store'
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
      addPictures: (handed) => {
        seen.pictures.push(handed.map((file) => file.name))
        return world.agent.addPictures(handed)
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

describe('a file that waits for its folder', () => {
  type World = Awaited<ReturnType<typeof asking>>
  /** Files let go on a chat on a server that takes files, with no folder in the field unless one is given. */
  async function letGo(files: File[], answer?: FilePlacesAnswer | (() => Promise<FilePlacesAnswer>), folder: string | null = null): Promise<World> {
    const world = await asking([], answer, TAKING_FILES, folder)
    await addFilesLetGo({ files, folders: 0 }, world.parts)
    return world
  }
  const waits = (world: World): string[] => (world.state().waitingFiles.checkout ?? []).map((file) => file.name)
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
})

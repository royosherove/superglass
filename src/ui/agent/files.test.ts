import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { FILES_A_MESSAGE } from '../../api/chatFiles'
import { FOLDER as FOLDER_NOT_DROPPED } from '../../drop/words'
import { AgentApiError } from '../../remote/agent'
import type { AgentHarnessList, FilePlace, FilePlacesAnswer, FileToFind } from '../../remote/agent'
import { addFilesLetGo, addFilesToMessage, found, pathIn, withoutSecrets } from './files'
import type { FilesAsking } from './files'
import { TUTORIAL_CHAT } from './store'
import { setup, TAKING_FOLDERS } from './testing/fakeAgent'
import { FILES_NOT_LOOKED_FOR, FOLDER_FIRST, NO_CHAT_FOR_FILES, NO_FILE_SEARCH, NO_FILES_HERE, NO_FILES_IN_TUTORIAL, noFolderForAgent, notInFolder, notInSearched, tooManyFiles } from './words'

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
async function asking(files: File[], answer: FilePlacesAnswer | (() => never) = { search: 'done', files: [] }, list: AgentHarnessList = TAKING_FILES, folder: string | null = FOLDER) {
  const world = setup()
  world.fake.harnessAnswer = () => list
  await world.agent.check()
  await world.agent.openChat('checkout')
  if (folder !== null) world.agent.chooseFolder(folder)
  const seen = { chooser: 0, searches: [] as Array<[string, readonly FileToFind[], string | undefined]>, said: [] as string[], toField: 0, toBox: 0 }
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
    chat: world.agent,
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

  it('a file that is not in the folder gets no chip and one sentence that names it; one that the server could not look for everywhere says so', async () => {
    const outside = await asking([chosen('a.md'), chosen('b.md'), chosen('c.md')], { search: 'done', files: [NOT_THERE, at('b.md'), NOT_THERE] })
    await outside.add()
    expect([outside.state().files.checkout, outside.state().fileTrouble.checkout]).toEqual([[`${FOLDER}/b.md`], notInFolder(['a.md', 'c.md'])])
    expect(notInFolder(['a.md'])).toBe('"a.md" is not in the folder of this chat. Choose the folder it is in, then add it again.')
    expect(notInFolder(['a.md', 'c.md'])).toBe('"a.md" and 1 more are not in the folder of this chat. Choose the folder they are in, then add them again.')
    const part = await asking([chosen('a.md')], { search: 'done', files: [NOT_SEARCHED] })
    await part.add()
    expect([part.state().files.checkout, part.state().fileTrouble.checkout]).toEqual([undefined, notInSearched(['a.md'])])
    expect(found(FOLDER, [{ name: 'a.md', size: 1, modified: 1 }, { name: 'b.md', size: 1, modified: 1 }], [NOT_SEARCHED, NOT_THERE], 3).said).toBe(notInFolder(['b.md']))
  })

  it('a place that names another file, a folder, a dot or nothing gets no chip: the file is said as not found in what the server could search', async () => {
    const asked = ['a.md', 'b.md', 'c.md', 'd.md', 'e.md'].map((name) => chosen(name))
    const lying = await asking(asked, { search: 'done', files: [at('deep/.env'), at('docs/'), at('.'), at('sub/d.md'), at('e.md/')] })
    await lying.add()
    expect([lying.state().files.checkout, lying.state().fileTrouble.checkout]).toEqual([[`${FOLDER}/sub/d.md`], notInSearched(['a.md', 'b.md', 'c.md', 'e.md'])])
  })

  it('a place is the chosen file where its last name is the same letters in the other form, and where a backslash is a letter of the name', async () => {
    // "é" as one sign (U+00E9) and as a letter with its accent (U+0065 U+0301).
    const [one, two] = [String.fromCharCode(0xe9), String.fromCharCode(0x65, 0x301)]
    const spelled = await asking([chosen(`caf${one}.md`), chosen('report\\notes.md')], { search: 'done', files: [at(`menu/caf${two}.md`), at('docs/report\\notes.md')] })
    await spelled.add()
    expect([spelled.state().files.checkout, spelled.state().fileTrouble.checkout]).toEqual([[`${FOLDER}/menu/caf${two}.md`, `${FOLDER}/docs/report\\notes.md`], undefined])
    expect(found('C:\\code\\shop', [{ name: 'notes.md', size: 1, modified: 1 }], [at('docs\\notes.md')], 0).paths).toEqual(['C:\\code\\shop/docs\\notes.md'])
    expect(found(FOLDER, [{ name: 'notes.md', size: 1, modified: 1 }], [at('report\\notes.md')], 0)).toEqual({ paths: [], said: notInSearched(['notes.md']) })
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

  it('with no folder in the field, and where the chat takes no files, the road says its own sentence and nothing is looked for', async () => {
    const noFolder = await asking([], undefined, TAKING_FILES, null)
    await addFilesLetGo({ files: [chosen('a.md')], folders: 0 }, noFolder.parts)
    const older = await asking([], undefined, TAKING_FOLDERS)
    await addFilesLetGo({ files: [chosen('a.md')], folders: 0 }, older.parts)
    expect([noFolder, older].map(({ seen }) => [seen.said, seen.toField, seen.searches])).toEqual([
      [[FOLDER_FIRST], 1, []],
      [[NO_FILES_HERE], 0, []],
    ])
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

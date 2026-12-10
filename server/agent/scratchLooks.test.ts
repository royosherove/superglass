import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PNG } from '../../src/model/testing/pictures'
import type { RunningServer } from '../app'
import { standInServer, turnEnded } from '../testing/standInServer'
import { SCRATCH_PREFIX } from './index'

/**
 * Looks at the scratch folder that nothing a test lays on a disk can make: a look that is still under way when
 * another request comes, and a look that fails for a folder that stands (another account's mount at the name
 * answers this user so). The look's answer is made: where `look.held` is set, one look at a scratch folder waits
 * for it (the next one, or the one after `look.after` others; those after it go on), and where `look.fails` names
 * a folder that stands, the look at it fails with that code.
 */
const look = vi.hoisted(() => ({
  held: null as Promise<void> | null,
  after: 0,
  waiting: (): void => undefined,
  fails: null as { code: string; at: (folder: string) => boolean } | null,
}))

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  const lstat = async (file: string): Promise<unknown> => {
    if (!file.includes(SCRATCH_PREFIX)) return real.lstat(file)
    if (look.held !== null && look.after-- <= 0) {
      const held = look.held
      look.held = null
      look.after = 0
      look.waiting()
      await held
    }
    const there = await real.lstat(file)
    if (look.fails?.at(file)) throw Object.assign(new Error(`${look.fails.code}: a look the test made fail, lstat '${file}'`), { code: look.fails.code })
    return there
  }
  return { ...real, default: { ...real, lstat }, lstat }
})

let root: string
/** The temporary folder of this file's server alone, so that the scratch folders it makes can be told. */
let temporary: string
let before: string | undefined
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-looks-'))
  temporary = await mkdtemp(path.join(tmpdir(), 'arch3d-looks-tmp-'))
  before = process.env.TMPDIR
  process.env.TMPDIR = temporary
  running = await standInServer(root)
})

afterAll(async () => {
  await running.close()
  if (before === undefined) delete process.env.TMPDIR
  else process.env.TMPDIR = before
  await rm(root, { recursive: true, force: true })
  await rm(temporary, { recursive: true, force: true })
})

/** The scratch folders that stand in the server's temporary folder. */
const scratchFolders = async (): Promise<string[]> => (await readdir(temporary)).map((name) => path.join(temporary, name))

/** The server's one scratch folder. */
async function scratchFolder(): Promise<string> {
  const made = await scratchFolders()
  expect(made).toHaveLength(1)
  return made[0]
}

const pictures = async (chatId: string, turn: number): Promise<Array<{ gone?: true }>> =>
  ((await (await fetch(`${running.url}/api/agent/chats/${chatId}/pictures?turn=${turn}`)).json()) as { pictures: Array<{ gone?: true }> }).pictures

/** Resolves once files stand whole at their names and what wrote them has gone on to its next step. */
async function written(files: string[], bytes: number): Promise<void> {
  const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
  for (const file of files) while (!existsSync(file) || (await stat(file)).size < bytes) await pause(10)
  await pause(250)
}

/** Resolves once the server has ended a chat's event stream, which it does as the chat leaves its list. */
async function streamEnded(stream: Response): Promise<void> {
  const reader = (stream.body as ReadableStream<Uint8Array>).getReader()
  for (;;) if ((await reader.read()).done) return
}

describe('a delete that crosses another chat\'s look at the scratch folder', () => {
  it('removes nothing by the name the chat kept: the look that answered it was of the new folder', async () => {
    await turnEnded(running, 'p1', { message: 'fake:pictures', pictures: [PNG] })
    const old = await scratchFolder()
    // After a sweep: a link at the old name to somebody's folder, which holds a folder by the chat's name.
    const kept = path.join(root, 'theirs', 'p1', 'kept.txt')
    await mkdir(path.dirname(kept), { recursive: true })
    await writeFile(kept, 'kept')
    await rm(old, { recursive: true, force: true })
    await symlink(path.join(root, 'theirs'), old)
    // Another chat's message is at its look of the old name ...
    let release: () => void = () => undefined
    const atLook = new Promise<void>((resolve) => {
      look.waiting = resolve
    })
    look.held = new Promise<void>((resolve) => {
      release = resolve
    })
    const other = turnEnded(running, 'q1', { message: 'fake:pictures', pictures: [PNG] })
    await atLook
    // ... when the first chat is deleted: it is out of the server's list, so the other chat's look forgets nothing for it.
    const stream = await fetch(`${running.url}/api/agent/chats/p1/events`)
    const deleted = fetch(`${running.url}/api/agent/chats/p1`, { method: 'DELETE' })
    await streamEnded(stream)
    release()
    const answered = [(await deleted).status, (await other).error, existsSync(kept)]
    await rm(old, { force: true })
    expect(answered).toEqual([200, undefined, true])
  })
})

describe('a look that answers late', () => {
  it('after another message made a new scratch folder, forgets nothing of the new one: its answer is for the name it looked at', async () => {
    await turnEnded(running, 'l1', { message: 'fake:pictures', pictures: [PNG] })
    const old = await scratchFolder()
    // A page asks for the first chat's picture, and the look of that ask is still under way ...
    let release: () => void = () => undefined
    const atLook = new Promise<void>((resolve) => {
      look.waiting = resolve
    })
    look.held = new Promise<void>((resolve) => {
      release = resolve
    })
    const asked = pictures('l1', 1)
    await atLook
    // ... when the folder goes, something else stands at its name, and another chat's message makes a new one.
    await rm(old, { recursive: true, force: true })
    await symlink(path.join(root, 'theirs'), old)
    await turnEnded(running, 'l2', { message: 'fake:pictures', pictures: [PNG] })
    release()
    const answered = [(await asked)[0].gone, (await pictures('l2', 1))[0].gone]
    await rm(old, { force: true })
    expect(answered).toEqual([true, undefined])
  })

  it('reads no copy by a name that does not lie in the folder it looked at: a chat deleted while its picture was asked for keeps its old names, and what stands behind a link there is not handed on', async () => {
    await turnEnded(running, 'r1', { message: 'fake:pictures', pictures: [PNG] })
    const old = await scratchFolder()
    // After a sweep: a link at the old name to somebody's folder, where a file of the picture's own bytes lies at the copy's name.
    const copy = (await readdir(path.join(old, 'r1'))).find((name) => name.startsWith('picture-1-1'))!
    const theirs = path.join(root, 'theirs-r1', 'r1', copy)
    await mkdir(path.dirname(theirs), { recursive: true })
    await writeFile(theirs, await readFile(path.join(old, 'r1', copy)))
    await rm(old, { recursive: true, force: true })
    await symlink(path.join(root, 'theirs-r1'), old)
    // Another chat's message is at its look of the old name ...
    let release: () => void = () => undefined
    const atLook = new Promise<void>((resolve) => {
      look.waiting = resolve
    })
    look.held = new Promise<void>((resolve) => {
      release = resolve
    })
    const other = turnEnded(running, 'r2', { message: 'fake:pictures', pictures: [PNG] })
    await atLook
    // ... when a page asks for the first chat's picture, whose look waits behind it, and the chat is deleted: out of
    // the server's list, it keeps the names of its copies when the other chat's look forgets the old folder.
    const asked = pictures('r1', 1)
    const stream = await fetch(`${running.url}/api/agent/chats/r1/events`)
    const deleted = fetch(`${running.url}/api/agent/chats/r1`, { method: 'DELETE' })
    await streamEnded(stream)
    release()
    const answered = [(await asked)[0].gone, (await deleted).status, (await other).error, existsSync(theirs)]
    await rm(old, { force: true })
    expect(answered).toEqual([true, 200, undefined, true])
  })
})

describe('the copies a chat lets go to stay within its bound', () => {
  // Three pictures of 2 MB a message: the sixth message takes the chat over its 32 MB, and the first message's copies go.
  const HEAVY = 2 * 1024 * 1024
  const [head, payload] = PNG.split(',')
  const small = Buffer.from(payload, 'base64')
  const heavy = `${head},${Buffer.concat([small, Buffer.alloc(HEAVY - small.length)]).toString('base64')}`
  const message = { message: 'fake:hello', pictures: [heavy, heavy, heavy] }

  it('are let go only after a look of their own: where the scratch folder went as they were to go, nothing is removed at its old name', async () => {
    for (let sent = 0; sent < 5; sent++) await turnEnded(running, 'g1', message)
    const old = await scratchFolder()
    const first = path.join(old, 'g1', 'picture-1-1.png')
    // The sixth message's third look is the one before its copies go: after its look at the scratch folder and at the chat's own.
    let release: () => void = () => undefined
    const atLook = new Promise<void>((resolve) => {
      look.waiting = resolve
    })
    look.after = 2
    look.held = new Promise<void>((resolve) => {
      release = resolve
    })
    const sixth = turnEnded(running, 'g1', message)
    await atLook
    const stood = existsSync(first)
    // The folder goes, and somebody's file stands where the first copy lay, behind a link at the old name.
    const theirs = path.join(root, 'theirs-g1', 'g1', 'picture-1-1.png')
    await mkdir(path.dirname(theirs), { recursive: true })
    await writeFile(theirs, 'kept')
    await rm(old, { recursive: true, force: true })
    await symlink(path.join(root, 'theirs-g1'), old)
    release()
    await sixth
    const kept = existsSync(theirs)
    await rm(old, { force: true })
    expect([stood, kept]).toEqual([true, true])
  })

  it('are let go by the name that was looked at: where another chat\'s message made a new scratch folder while their look waited behind it, nothing is removed at the old name', async () => {
    for (let sent = 0; sent < 5; sent++) await turnEnded(running, 'f1', message)
    const old = await scratchFolder()
    const first = path.join(old, 'f1', 'picture-1-1.png')
    // The sixth message is held at its second look, the one at the chat's own folder: its look at the scratch folder is over.
    let release: () => void = () => undefined
    const atLook = new Promise<void>((resolve) => {
      look.waiting = resolve
    })
    look.after = 1
    look.held = new Promise<void>((resolve) => {
      release = resolve
    })
    const sixth = turnEnded(running, 'f1', message)
    await atLook
    const stood = existsSync(first)
    // Another chat's message comes and is held at its look of the scratch folder ...
    let releaseOther: () => void = () => undefined
    const otherAtLook = new Promise<void>((resolve) => {
      look.waiting = resolve
    })
    look.held = new Promise<void>((resolve) => {
      releaseOther = resolve
    })
    const other = turnEnded(running, 'f2', { message: 'fake:hello' })
    await otherAtLook
    // ... so the sixth message, let go, writes its pictures and waits behind it with the look of the copies that are to go.
    release()
    await written([1, 2, 3].map((n) => path.join(old, 'f1', `picture-6-${n}.png`)), HEAVY)
    // The folder goes, and somebody's file stands where the first copy lay, behind a link at the old name: the other
    // chat's message makes a new folder, and the look that waited answers for that one.
    const theirs = path.join(root, 'theirs-f1', 'f1', 'picture-1-1.png')
    await mkdir(path.dirname(theirs), { recursive: true })
    await writeFile(theirs, 'kept')
    await rm(old, { recursive: true, force: true })
    await symlink(path.join(root, 'theirs-f1'), old)
    releaseOther()
    await Promise.all([sixth, other])
    const kept = existsSync(theirs)
    await rm(old, { force: true })
    expect([stood, kept]).toEqual([true, true])
  })
})

describe('a look at the scratch folder that fails', () => {
  it('refused by the system, it is "something else stands there": the message works in a new scratch folder', async () => {
    await turnEnded(running, 'a1', { message: 'fake:pictures', pictures: [PNG] })
    const old = await scratchFolder()
    look.fails = { code: 'EACCES', at: (folder) => folder === old }
    const ended = await turnEnded(running, 'a1', { message: 'fake:pictures' })
    look.fails = null
    // What lay in the folder that is no longer looked at is said to be gone, and that folder is left as it stands.
    const after = [ended.error, (await scratchFolders()).filter((folder) => folder !== old).length, (await pictures('a1', 1))[0].gone, existsSync(old)]
    await rm(old, { recursive: true, force: true })
    expect(after).toEqual([undefined, 1, true, true])
  })

  it('refused as a message without a picture comes, it lets the agent\'s session go before one is taken up: the agent is told the chat, from the new folder', async () => {
    // One more agent of the server's file: the stand-in as an agent that takes its session up again.
    const file = path.join(root, 'agents.json')
    const listed = JSON.parse(await readFile(file, 'utf8')) as { harnesses: Array<Record<string, unknown>> }
    const standIn = fileURLToPath(new URL('./fake-harness.mjs', import.meta.url))
    const keeps = { ...listed.harnesses[0], id: 'keeps', name: 'Keeping agent', resumeArgs: [standIn, '--resume', '{session}'] }
    await writeFile(file, JSON.stringify({ ...listed, harnesses: [...listed.harnesses, keeps] }))
    await turnEnded(running, 'k1', { message: 'fake:hello first', harness: 'keeps' })
    const old = await scratchFolder()
    look.fails = { code: 'EACCES', at: (folder) => folder === old }
    const ended = await turnEnded(running, 'k1', { message: 'fake:echo second', harness: 'keeps' })
    look.fails = null
    await rm(old, { recursive: true, force: true })
    expect([ended.text.includes('"--resume"'), ended.text.split('\n').includes('- The person: fake:hello first')]).toEqual([false, true])
  })

  it('for another reason, it says neither: the message ends in the reason, nothing is read meanwhile and nothing is forgotten', async () => {
    await turnEnded(running, 'b1', { message: 'fake:pictures', pictures: [PNG] })
    const stands = await scratchFolder()
    look.fails = { code: 'EIO', at: (folder) => folder === stands }
    const ended = await turnEnded(running, 'b1', { message: 'fake:pictures' })
    const meanwhile = await pictures('b1', 1)
    look.fails = null
    expect(ended.error).toMatch(/^The agent could not be started: /)
    expect(meanwhile).toEqual([expect.objectContaining({ gone: true })])
    expect([(await pictures('b1', 1))[0].gone, await scratchFolder()]).toEqual([undefined, stands])
  })

  it('at a folder the server has just made, it leaves no empty folder behind', async () => {
    await turnEnded(running, 'c1', { message: 'fake:pictures' })
    const swept = await scratchFolder()
    await rm(swept, { recursive: true, force: true })
    look.fails = { code: 'EIO', at: () => true }
    const ended = await turnEnded(running, 'c1', { message: 'fake:pictures' })
    look.fails = null
    expect(ended.error).toMatch(/^The agent could not be started: /)
    expect(await scratchFolders()).toEqual([])
  })
})

describe('a scratch folder that is taken away between its making and its look', () => {
  const NOT_AS_MADE =
    'The agent could not be started: the folder the server had just made for the agents in the temporary folder no longer stands at its name: something on this machine renames or removes what the server makes there. Start the server with TMPDIR (on Windows: TEMP) set to a folder that this user alone can write in.'

  it.each([
    { id: 'm1', what: 'a link to somebody\'s folder', lay: (name: string, theirs: string) => symlink(theirs, name), left: true },
    { id: 'm2', what: 'a file', lay: (name: string) => writeFile(name, 'theirs'), left: true },
    { id: 'm3', what: 'nothing', lay: async () => undefined, left: false },
  ])('with $what at its name, is not taken for a disk without owners: the name is let go and the message ends in a sentence; nothing is written through the name or removed at it, and the log says nothing', async ({ id, lay, left }) => {
    // A scratch folder stands and is swept: the next message makes one anew.
    await turnEnded(running, id, { message: 'fake:hello' })
    await rm(await scratchFolder(), { recursive: true, force: true })
    const theirs = path.join(root, `theirs-${id}`)
    await mkdir(theirs)
    // That message's second look is the one at the folder it has just made: after its look at the swept name.
    let release: () => void = () => undefined
    const atLook = new Promise<void>((resolve) => {
      look.waiting = resolve
    })
    look.after = 1
    look.held = new Promise<void>((resolve) => {
      release = resolve
    })
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const sent = turnEnded(running, id, { message: 'fake:pictures', pictures: [PNG] })
    await atLook
    // Something that may rename in the temporary folder (another account, a cleaner) takes the new folder away, and this stands at its name.
    const fresh = await scratchFolder()
    await rm(fresh, { recursive: true, force: true })
    await lay(fresh, theirs)
    release()
    const ended = await sent
    const lines = said.mock.calls
    said.mockRestore()
    const after = [ended.error, lines, await readdir(theirs), existsSync(fresh)]
    await rm(fresh, { force: true })
    expect(after).toEqual([NOT_AS_MADE, [], [], left])
  })
})

describe('a session an agent says after its chat\'s folder went', () => {
  it('is not filed: the chat no longer stands in the folder that turn started in, and its next message tells the agent the chat again', async () => {
    // One more agent of the server's file: the stand-in as an agent that takes its session up again, and that says
    // nothing, its session neither, before the test lets it.
    const file = path.join(root, 'agents.json')
    const listed = JSON.parse(await readFile(file, 'utf8')) as { harnesses: Array<Record<string, unknown>> }
    const [late, started, go] = ['late.mjs', 'late-started', 'late-go'].map((name) => path.join(root, name))
    const lines = [
      "import { existsSync, writeFileSync } from 'node:fs'",
      `writeFileSync(${JSON.stringify(started)}, '')`,
      `while (!existsSync(${JSON.stringify(go)})) await new Promise((resolve) => setTimeout(resolve, 20))`,
      `await import(${JSON.stringify(new URL('./fake-harness.mjs', import.meta.url).href)})`,
    ]
    await writeFile(late, lines.join('\n'))
    const waits = { ...listed.harnesses[0], id: 'late', name: 'Late agent', args: [late, '--system', '{systemPrompt}', '--session-id', '{session}'], resumeArgs: [late, '--resume', '{session}'] }
    await writeFile(file, JSON.stringify({ ...listed, harnesses: [...listed.harnesses, waits] }))
    await turnEnded(running, 's0', { message: 'fake:hello' })
    const old = await scratchFolder()
    // The agent stands in the chat's folder and has not said its session yet ...
    const first = turnEnded(running, 's1', { message: 'fake:hello first', harness: 'late' })
    while (!existsSync(started)) await new Promise((resolve) => setTimeout(resolve, 20))
    // ... when another chat's message is refused the look at the scratch folder: the folder is forgotten, a new one made.
    look.fails = { code: 'EACCES', at: (folder) => folder === old }
    await turnEnded(running, 's2', { message: 'fake:hello' })
    look.fails = null
    await writeFile(go, '')
    await first
    const ended = await turnEnded(running, 's1', { message: 'fake:echo second', harness: 'late' })
    await rm(old, { recursive: true, force: true })
    expect([ended.text.includes('"--resume"'), ended.text.split('\n').includes('- The person: fake:hello first')]).toEqual([false, true])
  })

  it('is filed where that turn stood in a folder of the person\'s: the session lies under their folder, which did not go, and the chat\'s next message takes it up', async () => {
    // The late agent of the case above, started in a folder of the person's this time.
    const [started, go, codebase] = ['late-started', 'late-go', 'codebase'].map((name) => path.join(root, name))
    await Promise.all([rm(started, { force: true }), rm(go, { force: true }), mkdir(codebase, { recursive: true })])
    await turnEnded(running, 't0', { message: 'fake:hello' })
    const old = await scratchFolder()
    // The agent stands in the person's folder and has not said its session yet ...
    const first = turnEnded(running, 't1', { message: 'fake:hello first', harness: 'late', folder: codebase })
    while (!existsSync(started)) await new Promise((resolve) => setTimeout(resolve, 20))
    // ... when another chat's message is refused the look at the scratch folder: the chat's own folder there is forgotten.
    look.fails = { code: 'EACCES', at: (folder) => folder === old }
    await turnEnded(running, 't2', { message: 'fake:hello' })
    look.fails = null
    await writeFile(go, '')
    await first
    const ended = await turnEnded(running, 't1', { message: 'fake:echo second', harness: 'late', folder: codebase })
    await rm(old, { recursive: true, force: true })
    expect([ended.text.includes('"--resume"'), ended.text.split('\n').includes('- The person: fake:hello first')]).toEqual([true, false])
  })
})

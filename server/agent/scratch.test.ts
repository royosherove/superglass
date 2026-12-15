import { chmod, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PNG } from '../../src/model/testing/pictures'
import { standInServer } from '../testing/standInServer'
import { KILL_AFTER_MS } from './process'
import { isOwnFolder, lookAtFresh } from './scratch'

/**
 * The look at a folder under the temporary folder before it is used (scratch.ts), on a real disk; and what a
 * server leaves in a temporary folder of this file's own once it has closed.
 */

let root: string
const shut = (): string => path.join(root, 'shut')

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-scratch-'))
})

afterAll(async () => {
  await chmod(shut(), 0o700).catch(() => undefined)
  await rm(root, { recursive: true, force: true })
})

/** Where a folder has an owner and permissions, and the one who asks is held to them. */
const onModes = it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)

describe('whether a folder is this user\'s alone', () => {
  it('a folder this user made for themselves alone is', async () => {
    const own = path.join(root, 'own')
    await mkdir(own, { mode: 0o700 })
    expect(await isOwnFolder(own)).toBe(true)
  })

  onModes('one that others can open is not, and neither is a link to one that is this user\'s alone', async () => {
    const open = path.join(root, 'open')
    await mkdir(open)
    await chmod(open, 0o755)
    await symlink(path.join(root, 'own'), path.join(root, 'link'))
    expect([await isOwnFolder(open), await isOwnFolder(path.join(root, 'link'))]).toEqual([false, false])
  })

  it('a name where nothing stands, or one that lies under a file, is gone: no folder of this user\'s', async () => {
    await writeFile(path.join(root, 'file'), '')
    expect([await isOwnFolder(path.join(root, 'nothing')), await isOwnFolder(path.join(root, 'file', 'under'))]).toEqual([false, false])
  })

  onModes('a look that fails for another reason is not taken for "gone": it is the error of whoever asked', async () => {
    await mkdir(path.join(shut(), 'inside'), { recursive: true })
    await chmod(shut(), 0o000)
    await expect(isOwnFolder(path.join(shut(), 'inside'))).rejects.toMatchObject({ code: 'EACCES' })
  })
})

describe('a server that has closed', () => {
  /** The temporary folder of this case's server alone, so that what the server leaves there can be counted. */
  let temporary: string
  let before: string | undefined

  beforeAll(async () => {
    temporary = await mkdtemp(path.join(tmpdir(), 'arch3d-scratch-tmp-'))
    before = process.env.TMPDIR
    process.env.TMPDIR = temporary
  })

  afterAll(async () => {
    if (before === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = before
    await rm(temporary, { recursive: true, force: true })
  })

  it('makes no scratch folder for a message that was still on its way: nothing is left in the temporary folder', async () => {
    const folder = path.join(root, 'closing')
    await mkdir(folder)
    const running = await standInServer(folder)
    const chat = `${running.url}/api/agent/chats/c1`
    const post = (body: Record<string, unknown>): Promise<Response> => fetch(`${chat}/turns`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ diagram: 'flow', ...body }) })
    const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
    // An agent that is slow to go: once stopped, it holds the chat's next message back until it is forced.
    expect((await post({ message: 'fake:stubborn' })).status).toBe(202)
    while (((await (await fetch(chat)).json()) as { turns: Array<{ text: string }> }).turns[0].text === '') await pause(40)
    await fetch(`${chat}/turn`, { method: 'DELETE' })
    expect((await post({ message: 'fake:pictures', pictures: [PNG] })).status).toBe(202)
    // The chat is deleted while that message waits, so the closing server does not wait for it either.
    const deleted = fetch(chat, { method: 'DELETE' }).catch(() => undefined)
    // A request sent after it and answered: the server has heard the delete by now.
    await fetch(`${running.url}/api/agent/harnesses`)
    await running.close()
    await deleted
    // By the clock: nothing tells the test that the closed server has no work left; the waiting message's pictures would be written once the slow agent is forced, well after the close.
    await pause(KILL_AFTER_MS + 1500)
    expect(await readdir(temporary)).toEqual([])
  })
})

describe('what a folder the server has just made says at its one look', () => {
  onModes('this user\'s own is their own, and one that stands and is open to others is a disk that keeps no permissions', async () => {
    const [own, open] = ['fresh-own', 'fresh-open'].map((name) => path.join(root, name))
    await mkdir(own, { mode: 0o700 })
    await mkdir(open)
    await chmod(open, 0o755)
    expect([await lookAtFresh(own), await lookAtFresh(open)]).toEqual(['own', 'no modes'])
  })

  onModes('a link to a folder of this user\'s alone, a file and nothing at its name are each the folder gone', async () => {
    const [target, link, file, nothing] = ['fresh-target', 'fresh-link', 'fresh-file', 'fresh-nothing'].map((name) => path.join(root, name))
    await mkdir(target, { mode: 0o700 })
    await symlink(target, link)
    await writeFile(file, '')
    expect([await lookAtFresh(link), await lookAtFresh(file), await lookAtFresh(nothing)]).toEqual(['gone', 'gone', 'gone'])
  })
})

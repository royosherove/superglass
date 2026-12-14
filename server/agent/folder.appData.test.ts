import { mkdir, mkdtemp, realpath, rm, stat, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { brief } from './activity'
import { folderAtStart, startFolder } from './folder'
import type { FolderAsk, TurnFolder } from './folder'

/**
 * The AppData folder of a home folder as `startFolder` answers it, on folders this file makes: the system is
 * handed to the check as a value, so what Windows refuses is asked on the file system of any machine.
 */

let root: string
let home: string
let outside: string
let shop: string

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'folder-appdata-')))
  home = path.join(root, 'users', 'ada')
  outside = path.join(root, 'volumes', 'work')
  shop = path.join(home, 'AppData', 'Roaming', 'shop')
  for (const folder of [shop, path.join(home, 'code', 'shop'), path.join(home, '.ssh'), path.join(home, 'Library'), outside]) await mkdir(folder, { recursive: true })
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const ask = (more: Partial<FolderAsk> = {}): FolderAsk => ({ tutorial: false, thisComputerOnly: true, recipe: { name: 'Fake agent' }, homes: [home], ...more })
const onWindows = (more: Partial<FolderAsk> = {}): FolderAsk => ask({ platform: 'win32', ...more })

/** What a path in AppData is answered: the path as it was typed, at most eighty characters of it, then the sentence. */
const refused = (written: string) => ({
  status: 403,
  code: 'folder-too-wide',
  error: `"${brief(written, 80)}" is your AppData folder or inside it, where programs keep keys and settings. Choose the folder of a project outside AppData.`,
})

/** A turn's folder as the first look takes it at this moment. */
async function taken(real: string, written: string): Promise<TurnFolder> {
  const { dev, ino } = await stat(real, { bigint: true })
  return { real, written, is: { path: real, dev, ino } }
}

describe('the AppData folder of the home folder as the folder of a turn', () => {
  it('says a sentence of its own for AppData and for a folder inside it, typed whole and typed from the home folder', async () => {
    expect(await startFolder('~/AppData', onWindows())).toEqual({
      status: 403,
      code: 'folder-too-wide',
      error: '"~/AppData" is your AppData folder or inside it, where programs keep keys and settings. Choose the folder of a project outside AppData.',
    })
    for (const written of ['~/AppData/Roaming/shop', path.join(home, 'AppData'), shop]) expect(await startFolder(written, onWindows()), written).toEqual(refused(written))
  })

  it('leaves every other refusal its own sentence on Windows', async () => {
    const error = async (written: string) => ((await startFolder(written, onWindows())) as { error: string }).error
    expect(await error('~')).toBe('"~" holds your whole home folder, with your keys and your settings in it. Choose the folder of one project.')
    expect(await error('~/.ssh')).toBe('"~/.ssh" is where programs keep their keys and settings. Choose the folder of one project.')
    expect(await error('~/Library')).toBe(
      '"~/Library" is your Library folder or inside it, where programs keep keys and settings. If iCloud Drive, Dropbox, OneDrive or Google Drive keeps the project there, work in a copy or a clone outside Library.',
    )
    expect(await startFolder('~/code/shop', onWindows())).toMatchObject({ folder: path.join(home, 'code', 'shop') })
  })

  it('refuses a link from outside the home folder that leads into AppData, and the folder that the AppData of a home is a link to', async () => {
    const into = path.join(outside, 'link-into')
    await symlink(shop, into)
    expect(await startFolder(into, onWindows())).toEqual(refused(into))

    const second = path.join(root, 'users', 'you')
    const kept = path.join(outside, 'kept')
    await mkdir(path.join(kept, 'npm'), { recursive: true })
    await mkdir(second, { recursive: true })
    await symlink(kept, path.join(second, 'AppData'))
    for (const written of [kept, path.join(kept, 'npm')]) expect(await startFolder(written, onWindows({ homes: [second] })), written).toEqual(refused(written))
    // For the first home that folder is a folder like any other.
    expect(await startFolder(kept, onWindows())).toMatchObject({ folder: kept })
  })

  it('refuses it again in the moment before the start', async () => {
    const first = await taken(shop, '~/x')
    expect(await folderAtStart(first, [home], 'win32')).toBe('The folder "~/x" is not the folder it was when the message came. Check the field Folder, then send the message again.')
    // In either home folder of a user who has two.
    expect(await folderAtStart(first, [outside, home], 'win32')).toBe('The folder "~/x" is not the folder it was when the message came. Check the field Folder, then send the message again.')
  })

  it.skipIf(process.platform === 'win32')('takes the same folders where the system is the one this machine says', async () => {
    for (const written of ['~/AppData', '~/AppData/Roaming/shop', shop]) expect(await startFolder(written, ask()), written).toMatchObject({ folder: await realpath(written.replace('~', home)) })
    expect(await folderAtStart(await taken(shop, '~/x'), [home])).toHaveProperty('places')
  })
})

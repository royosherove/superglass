import { execFileSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { fileFolder, folderOnDisk } from './folder'
import type { PathAsk } from './folder'
import type { FolderIs } from './folderRule'

/**
 * The check of one file and of the folder it lies in, without a server: each check of `fileFolder` on files that
 * this file makes under a temporary folder. The home folders are folders made here and handed in.
 */

/** Every call to the file system while a case listens, in the order it was asked: which call, of which path. */
const looks = vi.hoisted(() => ({ heard: null as string[] | null }))
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  const listened = Object.fromEntries(
    Object.entries(real)
      .filter(([, call]) => typeof call === 'function')
      .map(([name, call]) => [
        name,
        (...asked: unknown[]) => {
          looks.heard?.push(`${name} ${String(asked[0])}`)
          return (call as (...asked: unknown[]) => unknown)(...asked)
        },
      ]),
  )
  return { ...real, ...listened, default: { ...real, ...listened } }
})

const windows = process.platform === 'win32'
/** The mark that makes the text after it run from right to left, written by its number. */
const TURNS_DIRECTION = String.fromCodePoint(0x202e)
const PAGE = '<p>hello</p>'

let root: string
let home: string
let second: string
let outside: string
let shop: string
let page: string

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'file-folder-')))
  home = path.join(root, 'users', 'ada')
  second = path.join(root, 'users', 'you')
  outside = path.join(root, 'volumes', 'work')
  shop = path.join(home, 'code', 'shop')
  page = path.join(shop, 'page.html')
  for (const folder of [shop, path.join(home, '.config', 'tool'), path.join(home, 'Library', 'app'), path.join(home, 'AppData', 'Roaming'), second, outside]) {
    await mkdir(folder, { recursive: true })
  }
  await writeFile(page, PAGE)
  for (const file of ['notes.txt', '.config/tool/key.txt', 'Library/app/data.txt', 'AppData/Roaming/app.txt']) await writeFile(path.join(home, file), 'a file')
  await writeFile(path.join(second, 'notes.txt'), 'a file')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const ask = (more: Partial<PathAsk> = {}): PathAsk => ({ homes: [home], ...more })

/** What stands at a path at this moment, as the file system knows it: its device and inode. */
async function is(at: string): Promise<FolderIs> {
  const { dev, ino } = await stat(at, { bigint: true })
  return { path: at, dev, ino }
}

/** A path as a sentence says it back. */
function brief80(written: string): string {
  return written.length > 80 ? `${written.slice(0, 79)}…` : written
}

/** A link with a plain name of its own, in a folder that is taken, to a file somewhere else. */
async function linkTo(file: string, name: string): Promise<string> {
  const link = path.join(outside, name)
  await symlink(file, link)
  return link
}

const NO_TEXT =
  '"files" must be whole paths of files on the computer this server runs on, each as text on one line and at most 4096 characters, with no hidden mark that turns the direction of the text.'
const inHome = (written: string): string =>
  `"${brief80(written)}" lies in your home folder itself or above it, so its folder holds all your keys and settings. Move the file into the folder of a project, then send the message again.`
const hiddenName = (written: string): string => `"${brief80(written)}" leads to a name with a line break or a hidden mark in it. Rename that file or folder, then send the message again.`

describe('one file and the folder it lies in', () => {
  it('is taken by its real path, with the real path of its folder, the text cut for a sentence, what each is and the size of the file: a whole path, "~" for the home folder', async () => {
    const taken = { file: page, folder: shop, folderIs: await is(shop), fileIs: await is(page), size: PAGE.length }
    expect(await fileFolder(page, ask())).toEqual({ ...taken, written: brief80(page) })
    expect(await fileFolder('~/code/shop/page.html', ask())).toEqual({ ...taken, written: '~/code/shop/page.html' })
    expect(taken.fileIs.ino).toBeTypeOf('bigint')
    expect(taken.fileIs.ino).not.toBe(taken.folderIs.ino)
  })

  it('is the real file in its real folder where the path is a link', async () => {
    const link = await linkTo(page, 'linked.html')
    expect(await fileFolder(link, ask())).toEqual({ file: page, folder: shop, written: brief80(link), folderIs: await is(shop), fileIs: await is(page), size: PAGE.length })
  })

  it('is refused by the folder of the real file where a link in a project leads into a dot folder of the home folder or into the home folder itself', async () => {
    const toKeys = path.join(shop, 'key-link.txt')
    await symlink(path.join(home, '.config', 'tool', 'key.txt'), toKeys)
    const refused = await fileFolder(toKeys, ask())
    expect(refused).toEqual({
      status: 403,
      code: 'file-folder-too-wide',
      error: `The folder of "${brief80(toKeys)}" is where programs keep their keys and settings. Choose the folder of one project.`,
    })
    // The sentence says the path as it was written: where the link leads is not told.
    expect(JSON.stringify(refused)).not.toContain('.config')

    const toHome = path.join(shop, 'notes-link.txt')
    await symlink(path.join(home, 'notes.txt'), toHome)
    expect(await fileFolder(toHome, ask())).toEqual({ status: 403, code: 'file-folder-too-wide', error: inHome(toHome) })
  })

  it('is refused with a sentence of its own where it lies directly in a home folder, the second home folder of a user who has two as the first', async () => {
    expect(await fileFolder('~/notes.txt', ask())).toEqual({ status: 403, code: 'file-folder-too-wide', error: inHome('~/notes.txt') })
    const inSecond = path.join(second, 'notes.txt')
    expect(await fileFolder(inSecond, ask({ homes: [home, second] }))).toEqual({ status: 403, code: 'file-folder-too-wide', error: inHome(inSecond) })
    // It is the home folder that refuses: for a user whose home it is not, the same file is taken.
    expect(await fileFolder(inSecond, ask())).toMatchObject({ file: inSecond, folder: second })
  })

  it('is refused with the sentence of the place where it lies under Library, and under AppData on Windows', async () => {
    expect(await fileFolder('~/Library/app/data.txt', ask())).toEqual({
      status: 403,
      code: 'file-folder-too-wide',
      error:
        'The folder of "~/Library/app/data.txt" is your Library folder or inside it, where programs keep keys and settings. If iCloud Drive, Dropbox, OneDrive or Google Drive keeps the project there, work in a copy or a clone outside Library.',
    })
    expect(await fileFolder('~/AppData/Roaming/app.txt', ask({ platform: 'win32' }))).toEqual({
      status: 403,
      code: 'file-folder-too-wide',
      error: 'The folder of "~/AppData/Roaming/app.txt" is your AppData folder or inside it, where programs keep keys and settings. Choose the folder of a project outside AppData.',
    })
    // AppData is a place of keys on Windows alone.
    expect(await fileFolder('~/AppData/Roaming/app.txt', ask({ platform: 'linux' }))).toMatchObject({ file: path.join(home, 'AppData', 'Roaming', 'app.txt') })
  })

  it.skipIf(process.platform !== 'linux')('is refused with the sentence of the place where it lies in a place of the system', async () => {
    expect(await fileFolder('/proc/version', ask())).toEqual({
      status: 403,
      code: 'file-folder-too-wide',
      error: 'The folder of "/proc/version" is the system\'s own place, not a project\'s: what running programs hold, their keys among it, can be read there. Choose the folder of one project.',
    })
  })

  it.skipIf(process.platform !== 'linux')('is refused with the sentence of the place where it lies in /etc', async () => {
    expect(await fileFolder('/etc/passwd', ask())).toEqual({
      status: 403,
      code: 'file-folder-too-wide',
      error: 'The folder of "/etc/passwd" is the system\'s own place, not a project\'s: what running programs hold, their keys among it, can be read there. Choose the folder of one project.',
    })
  })

  it.skipIf(windows)('is refused where a pipe stands at the path, and the pipe is not waited for', async () => {
    const pipe = path.join(outside, 'a-pipe')
    execFileSync('mkfifo', [pipe])
    const answered = await Promise.race([fileFolder(pipe, ask()), new Promise((resolve) => setTimeout(() => resolve('no answer within two seconds'), 2000))])
    expect(answered).toEqual({ status: 422, code: 'file-not-found', error: `"${brief80(pipe)}" is not an ordinary file. Choose another file.` })
  })

  it('is refused where a folder stands at the path, and where nothing does', async () => {
    expect(await fileFolder('~/code/shop', ask())).toEqual({ status: 422, code: 'file-not-found', error: '"~/code/shop" is a folder, not a file. Name a file in it.' })
    for (const written of ['~/code/shop/gone.html', '~/code/shop/page.html/inside.html']) {
      expect(await fileFolder(written, ask()), written).toEqual({
        status: 422,
        code: 'file-not-found',
        error: `There is no file at "${written}" on the computer this server runs on. Check the path, then send the message again.`,
      })
    }
  })

  it('is refused when its path is not whole: nothing is reckoned from where the server stands', async () => {
    for (const written of ['', 'code/shop/page.html', './page.html', '~ada/code/shop/page.html']) {
      expect(await fileFolder(written, ask()), written).toEqual({
        status: 400,
        code: 'bad-file',
        error: `"${written}" is not a whole path. Write the file from the top, /Users/you/code/project/page.html, or from your home folder, ~/code/project/page.html.`,
      })
    }
  })

  it('is refused when its path is no text on one line, is longer than a path is, or holds a mark that turns the direction of the text', async () => {
    const tooLong = `/${'x'.repeat(4096)}`
    expect(tooLong).toHaveLength(4097)
    for (const written of [undefined, null, 7, [page], { path: page }, `${page}\n`, `${page}\u0000`, tooLong, `${page}${TURNS_DIRECTION}`]) {
      expect(await fileFolder(written, ask()), JSON.stringify(written)?.slice(0, 40)).toEqual({ status: 400, code: 'bad-file', error: NO_TEXT })
    }
    // The longest text that is read as a path is read: nothing is there.
    expect(await fileFolder(tooLong.slice(1), ask())).toMatchObject({ code: 'bad-file', error: expect.stringContaining('is not a whole path') })
  })

  it.skipIf(windows)('is refused where a link with a plain name leads to a name with a line break or a mark that turns the direction: the name of the file, and of a folder above it', async () => {
    const broken = path.join(outside, 'two\nlines')
    await mkdir(broken)
    await writeFile(path.join(broken, 'inside.html'), PAGE)
    await writeFile(path.join(outside, 'page\n.html'), PAGE)
    await writeFile(path.join(outside, `page${TURNS_DIRECTION}lmth.exe`), PAGE)
    for (const [name, file] of [
      ['to-broken-folder.html', path.join(broken, 'inside.html')],
      ['to-broken-file.html', path.join(outside, 'page\n.html')],
      ['to-turned-file.html', path.join(outside, `page${TURNS_DIRECTION}lmth.exe`)],
    ]) {
      const link = await linkTo(file, name)
      expect(await fileFolder(link, ask()), name).toEqual({ status: 400, code: 'bad-file', error: hiddenName(link) })
    }
  })

  it.skipIf(windows || process.getuid?.() === 0)('is refused when the user who runs the server cannot read it, or cannot list the folder it lies in', async () => {
    const closedFile = path.join(outside, 'closed.html')
    await writeFile(closedFile, PAGE)
    await chmod(closedFile, 0o000)
    const unlisted = path.join(outside, 'unlisted')
    await mkdir(unlisted)
    await writeFile(path.join(unlisted, 'page.html'), PAGE)
    // Entered and not listed: the file in it can be reached by its name.
    await chmod(unlisted, 0o100)
    try {
      expect(await fileFolder(closedFile, ask())).toEqual({
        status: 422,
        code: 'file-not-found',
        error: `This server cannot open "${brief80(closedFile)}" (EACCES). Choose a file that the user who started the server can read.`,
      })
      expect(await fileFolder(path.join(unlisted, 'page.html'), ask())).toEqual({
        status: 422,
        code: 'file-not-found',
        error: `This server cannot open the folder of "${brief80(path.join(unlisted, 'page.html'))}". Choose a file in a folder that the user who started the server can read.`,
      })
      // Not entered either: the file cannot be reached at all.
      await chmod(unlisted, 0o000)
      expect(await fileFolder(path.join(unlisted, 'page.html'), ask())).toMatchObject({ status: 422, code: 'file-not-found', error: expect.stringContaining('(EACCES)') })
    } finally {
      await chmod(closedFile, 0o600)
      await chmod(unlisted, 0o700)
    }
  })

  it('asks the disk where the file is, what stands there and whether it can be read, then checks its folder as a folder is checked: nothing opens the file or reads it', async () => {
    const heard = async (check: () => Promise<unknown>): Promise<string[]> => {
      const calls: string[] = []
      looks.heard = calls
      try {
        expect(await check()).not.toHaveProperty('error')
        return calls
      } finally {
        looks.heard = null
      }
    }
    const ofTheFile = await heard(() => fileFolder(page, ask()))
    expect(ofTheFile.slice(0, 3)).toEqual([`realpath ${page}`, `stat ${page}`, `access ${page}`])
    expect(ofTheFile.slice(3).filter((look) => look.endsWith(` ${page}`))).toEqual([])
    expect([...new Set(ofTheFile.map((look) => look.split(' ')[0]))].sort()).toEqual(['access', 'readdir', 'realpath', 'stat'])
    // After the file, the very calls that the check of its folder makes when it is asked alone.
    expect(ofTheFile.slice(3)).toEqual(await heard(() => folderOnDisk(shop, ask())))
  })
})

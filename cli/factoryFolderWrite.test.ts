import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import type { OpenedFile } from '../src/openFactory'
import { listFactoryFolder, writeFactoryFolder } from './factoryFolder'

/**
 * The files of a factory folder are written into the folder that is named and nowhere else: no link is followed
 * or written through, nothing is written over unless that is asked, nothing is deleted, and a file has its name
 * only when it is whole. Each case makes its folders, so that a link is a real one.
 */

/** What a case sees of the disk and does to it at an exact moment, with no luck. */
const disk = vi.hoisted((): { looked?: (asked: string) => void; naming?: () => void; letters?: string; noSecondName: boolean; forWriting: string[] } => ({ noSecondName: false, forWriting: [] }))

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  const lstatSync = (...asked: Parameters<typeof real.lstatSync>): ReturnType<typeof real.lstatSync> => {
    const info = real.lstatSync(...asked)
    disk.looked?.(String(asked[0]))
    return info
  }
  const openSync = (...asked: Parameters<typeof real.openSync>): number => {
    if (typeof asked[1] === 'number' && (asked[1] & (real.constants.O_WRONLY | real.constants.O_RDWR)) !== 0) disk.forWriting.push(String(asked[0]))
    return real.openSync(...asked)
  }
  /** What a case does the moment before a file is given a name, once. */
  const named = (): void => {
    const then = disk.naming
    disk.naming = undefined
    then?.()
  }
  const linkSync = (...asked: Parameters<typeof real.linkSync>): void => {
    if (disk.noSecondName) throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' })
    named()
    real.linkSync(...asked)
  }
  const renameSync = (...asked: Parameters<typeof real.renameSync>): void => {
    named()
    real.renameSync(...asked)
  }
  return { ...real, lstatSync, openSync, linkSync, renameSync }
})

vi.mock('node:crypto', async (original) => {
  const real = await original<typeof import('node:crypto')>()
  /** The letters of a name under way: those that a case fixed, else by chance as always. */
  const randomBytes = (size: number): Buffer => (disk.letters === undefined ? real.randomBytes(size) : Buffer.from(disk.letters, 'hex'))
  return { ...real, randomBytes }
})

const made: string[] = []

/** A new folder that a case writes under: nothing of a case lands anywhere else. */
async function place(): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), 'factory-folder-write-'))
  made.push(folder)
  return folder
}

const file = (at: string, text: string, program?: true): OpenedFile => ({ path: at, bytes: Buffer.from(text), ...(program === true ? { program } : {}) })

/** The files of a small factory, in the order in which they are written. */
const FILES: OpenedFile[] = [
  file('factory.yaml', 'name: mill\n'),
  file('runners/small.yaml', 'size: small\n'),
  file('workers/checker/worker.md', 'Checks the work.\n'),
  file('skills/reply/SKILL.md', 'Writes a reply.\n'),
  file('skills/reply/scripts/draft', '#!/bin/sh\necho draft\n', true),
]
const PATHS = FILES.map((one) => one.path)

/** The bits that a new file of this process gets: a program, and any other file. */
const MASK = process.umask()
const PROGRAM = (0o777 & ~MASK).toString(8)
const PLAIN = (0o666 & ~MASK).toString(8)

/** Everything under a folder as the disk has it, no link followed: each name with what it is, its bits, and its bytes or where it points. */
function everything(folder: string, under = ''): Record<string, string> {
  const all: Record<string, string> = {}
  for (const name of readdirSync(path.join(folder, under)).sort()) {
    const at = path.join(folder, under, name)
    const info = lstatSync(at)
    all[`${under}${name}`] = info.isSymbolicLink() ? `link to ${readlinkSync(at)}` : info.isDirectory() ? 'folder' : info.isFile() ? `${(info.mode & 0o777).toString(8)} ${readFileSync(at, 'utf8')}` : 'no plain file'
    if (info.isDirectory()) Object.assign(all, everything(folder, `${under}${name}/`))
  }
  return all
}

/** The folder as it stands once `FILES` are in it. */
const WHOLE: Record<string, string> = {
  'factory.yaml': `${PLAIN} name: mill\n`,
  runners: 'folder',
  'runners/small.yaml': `${PLAIN} size: small\n`,
  skills: 'folder',
  'skills/reply': 'folder',
  'skills/reply/SKILL.md': `${PLAIN} Writes a reply.\n`,
  'skills/reply/scripts': 'folder',
  'skills/reply/scripts/draft': `${PROGRAM} #!/bin/sh\necho draft\n`,
  workers: 'folder',
  'workers/checker': 'folder',
  'workers/checker/worker.md': `${PLAIN} Checks the work.\n`,
}

/** When a file was last written and last changed, and which file it is. */
function stamp(at: string): string {
  const info = lstatSync(at, { bigint: true })
  return `${info.ino} ${info.mtimeNs} ${info.ctimeNs}`
}

/** A folder outside the one that is written, with one file; a case holds that it stays as it is. */
async function outside(): Promise<{ folder: string; asItWas: () => void }> {
  const folder = path.join(await place(), 'outside')
  mkdirSync(folder)
  writeFileSync(path.join(folder, 'theirs.md'), 'theirs\n')
  const before = [everything(folder), stamp(path.join(folder, 'theirs.md'))]
  return { folder, asItWas: () => expect([everything(folder), stamp(path.join(folder, 'theirs.md'))]).toEqual(before) }
}

/** Runs `then` the moment after the writer asked what stands at `asked` for the `nth` time. */
function afterLook(asked: string, nth: number, then: () => void): void {
  let seen = 0
  disk.looked = (at) => {
    if (at !== asked) return
    seen += 1
    if (seen !== nth) return
    disk.looked = undefined
    then()
  }
}

const STOOD = process.cwd()

afterEach(() => {
  disk.looked = undefined
  disk.naming = undefined
  disk.letters = undefined
  disk.noSecondName = false
  disk.forWriting = []
  expect(process.cwd()).toBe(STOOD)
})

afterAll(async () => {
  for (const folder of made) await rm(folder, { recursive: true, force: true })
})

describe('the files of a factory folder written into a folder', () => {
  it('makes a folder that is not there, with the folders above it, and writes every file under its path with its bytes', async () => {
    const folder = path.join(await place(), 'above', 'mill')
    expect(writeFactoryFolder(folder, FILES)).toEqual({ made: PATHS, replaced: [], unchanged: [], programs: ['skills/reply/scripts/draft'], stays: [] })
    expect(everything(folder)).toEqual(WHOLE)
  })

  it('fills an empty folder, and leaves no file under a name of its own behind', async () => {
    const folder = await place()
    expect(writeFactoryFolder(folder, FILES)).toMatchObject({ made: PATHS })
    expect(everything(folder)).toEqual(WHOLE)
  })

  it('marks a program so that it may be run within what the mask allows, and gives no other file that mark', async () => {
    const folder = await place()
    writeFactoryFolder(folder, [file('factory.yaml', 'a\n', true), file('skills/reply/scripts/draft', 'b\n', true), file('skills/reply/SKILL.md', 'c\n')])
    expect(everything(folder)).toMatchObject({ 'factory.yaml': `${PLAIN} a\n`, 'skills/reply/scripts/draft': `${PROGRAM} b\n`, 'skills/reply/SKILL.md': `${PLAIN} c\n` })
  })

  it('opens no file for writing where every file stands with the same bytes: each is left with its times and counted', async () => {
    const folder = await place()
    writeFactoryFolder(folder, FILES)
    const before = PATHS.map((at) => stamp(path.join(folder, at)))
    disk.forWriting = []
    expect(writeFactoryFolder(folder, FILES)).toEqual({ made: [], replaced: [], unchanged: PATHS, programs: [], stays: [] })
    expect(writeFactoryFolder(folder, FILES, { replace: true })).toEqual({ made: [], replaced: [], unchanged: PATHS, programs: [], stays: [] })
    expect(disk.forWriting).toEqual([])
    expect(PATHS.map((at) => stamp(path.join(folder, at)))).toEqual(before)
  })

  it('writes the files that are missing where a factory.yaml stands and no file differs', async () => {
    const folder = await place()
    writeFileSync(path.join(folder, 'factory.yaml'), 'name: mill\n')
    expect(writeFactoryFolder(folder, FILES)).toEqual({ made: PATHS.slice(1), replaced: [], unchanged: ['factory.yaml'], programs: ['skills/reply/scripts/draft'], stays: [] })
    expect(everything(folder)).toEqual(WHOLE)
  })

  it('writes nothing at all where one file differs, not the missing files either, and names the files that differ', async () => {
    const folder = await place()
    writeFileSync(path.join(folder, 'factory.yaml'), 'name: other\n')
    mkdirSync(path.join(folder, 'runners'))
    writeFileSync(path.join(folder, 'runners', 'small.yaml'), 'size: large\n')
    const before = everything(folder)
    expect(writeFactoryFolder(folder, FILES)).toEqual({ refused: 'differ', differ: ['factory.yaml', 'runners/small.yaml'] })
    expect(everything(folder)).toEqual(before)
    expect(disk.forWriting).toEqual([])
  })

  it('writes over the files that differ where that is asked, and touches no file that it does not write itself', async () => {
    const folder = await place()
    writeFactoryFolder(folder, FILES)
    writeFileSync(path.join(folder, 'factory.yaml'), 'name: other\n')
    mkdirSync(path.join(folder, '.git'))
    const theirs = ['README.md', '.git/config', 'workers/checker/notes.md', 'runners/small.yaml']
    for (const at of theirs.slice(0, 3)) writeFileSync(path.join(folder, at), `theirs: ${at}\n`)
    const before = theirs.map((at) => [readFileSync(path.join(folder, at), 'utf8'), stamp(path.join(folder, at))])
    disk.forWriting = []
    expect(writeFactoryFolder(folder, FILES, { replace: true })).toEqual({ made: [], replaced: ['factory.yaml'], unchanged: PATHS.slice(1), programs: [], stays: [] })
    expect(disk.forWriting).toHaveLength(1)
    expect(theirs.map((at) => [readFileSync(path.join(folder, at), 'utf8'), stamp(path.join(folder, at))])).toEqual(before)
    expect(everything(folder)).toEqual({ ...WHOLE, '.git': 'folder', '.git/config': `${PLAIN} theirs: .git/config\n`, 'README.md': `${PLAIN} theirs: README.md\n`, 'workers/checker/notes.md': `${PLAIN} theirs: workers/checker/notes.md\n` })
  })

  it('refuses a folder that holds other things and no factory.yaml unless writing over is asked, and makes nothing in it', async () => {
    const folder = await place()
    writeFileSync(path.join(folder, 'letter.txt'), 'mine\n')
    expect(writeFactoryFolder(folder, FILES)).toEqual({ refused: 'folder', why: 'otherThings' })
    expect(everything(folder)).toEqual({ 'letter.txt': `${PLAIN} mine\n` })
    expect(writeFactoryFolder(folder, FILES, { replace: true })).toMatchObject({ made: PATHS })
    expect(everything(folder)).toEqual({ ...WHOLE, 'letter.txt': `${PLAIN} mine\n` })
  })

  it('names a folder or a file that moved and still stands under its old name, and leaves it there', async () => {
    const folder = await place()
    writeFactoryFolder(folder, [file('factory.yaml', 'name: mill\n'), file('workers/reviewer/worker.md', 'Checks the work.\n'), file('runners/old.yaml', 'size: small\n')])
    const moved = [{ from: 'workers/reviewer' }, { from: 'runners/old.yaml' }, { from: 'workers/never-there' }, { from: 'workers/checker' }]
    expect(writeFactoryFolder(folder, FILES, { moved })).toMatchObject({ unchanged: ['factory.yaml'], stays: ['workers/reviewer', 'runners/old.yaml'] })
    expect(everything(folder)).toEqual({ ...WHOLE, 'workers/reviewer': 'folder', 'workers/reviewer/worker.md': `${PLAIN} Checks the work.\n`, 'runners/old.yaml': `${PLAIN} size: small\n` })
  })

  it('writes a file whose name is as long as a name may be, in letters of three bytes each: the name of a file under way is short, whatever the file is called', async () => {
    const folder = await place()
    const long = `skills/reply/${String.fromCodePoint(0x4e2d).repeat(80)}`
    expect(writeFactoryFolder(folder, [...FILES, file(long, 'long\n')])).toMatchObject({ made: [...PATHS, long] })
    expect(disk.forWriting.filter((name) => !/^\.[0-9a-f]{12}\.tmp$/.test(name))).toEqual([])
    expect(everything(folder)).toEqual({ ...WHOLE, [long]: `${PLAIN} long\n` })
  })

  it('writes no deeper than a look enters: a file eight folders down is written and listed again, and with one nine folders down nothing is written', async () => {
    const deep = (folders: number): string => `skills/reply/${'d/'.repeat(folders - 2)}a.md`
    const folder = await place()
    expect(writeFactoryFolder(folder, [...FILES, file(deep(8), 'deep\n')])).toMatchObject({ made: [...PATHS, deep(8)] })
    const listing = listFactoryFolder(folder)
    expect(typeof listing === 'string' ? listing : [listing.files.map((one) => one.path).includes(deep(8)), listing.passed]).toEqual([true, []])
    const other = path.join(await place(), 'mill')
    expect(writeFactoryFolder(other, [...FILES, file(deep(9), 'deep\n')])).toEqual({ refused: 'names', unwritable: [{ path: deep(9), why: 'deep' }] })
    expect(existsSync(other)).toBe(false)
  })

  it('takes the name of a new file by a rename where the disk gives a file no second name', async () => {
    const folder = await place()
    disk.noSecondName = true
    expect(writeFactoryFolder(folder, FILES)).toMatchObject({ made: PATHS })
    expect(everything(folder)).toEqual(WHOLE)
  })
})

describe('nothing is written outside the folder that is named', () => {
  it('refuses a folder named that is a link to a folder, with writing over asked too', async () => {
    const { folder: real, asItWas } = await outside()
    const link = path.join(await place(), 'mill')
    symlinkSync(real, link)
    for (const replace of [false, true]) expect(writeFactoryFolder(link, FILES, { replace })).toEqual({ refused: 'folder', why: 'link' })
    asItWas()
  })

  it('refuses a folder named that is a file', async () => {
    const at = path.join(await place(), 'mill')
    writeFileSync(at, 'a file\n')
    for (const replace of [false, true]) expect(writeFactoryFolder(at, FILES, { replace })).toEqual({ refused: 'folder', why: 'notAFolder' })
    expect(readFileSync(at, 'utf8')).toBe('a file\n')
  })

  it('writes nothing at all where a folder inside is a link to a folder outside', async () => {
    const { folder: real, asItWas } = await outside()
    const folder = await place()
    writeFileSync(path.join(folder, 'factory.yaml'), 'name: mill\n')
    symlinkSync(real, path.join(folder, 'workers'))
    const before = everything(folder)
    for (const replace of [false, true]) expect(writeFactoryFolder(folder, FILES, { replace })).toEqual({ refused: 'inTheWay', inTheWay: [{ path: 'workers', is: 'link' }] })
    expect(everything(folder)).toEqual(before)
    asItWas()
  })

  it('never writes through a file inside that is a link, to a file, to a folder or to nothing, and never replaces the link', async () => {
    const { folder: real, asItWas } = await outside()
    const folder = await place()
    mkdirSync(path.join(folder, 'runners'))
    mkdirSync(path.join(folder, 'workers', 'checker'), { recursive: true })
    symlinkSync(path.join(real, 'theirs.md'), path.join(folder, 'factory.yaml'))
    symlinkSync(real, path.join(folder, 'runners', 'small.yaml'))
    symlinkSync(path.join(real, 'not-there'), path.join(folder, 'workers', 'checker', 'worker.md'))
    const before = everything(folder)
    const links = ['factory.yaml', 'runners/small.yaml', 'workers/checker/worker.md'].map((at) => ({ path: at, is: 'link' }))
    for (const replace of [false, true]) expect(writeFactoryFolder(folder, FILES, { replace })).toEqual({ refused: 'inTheWay', inTheWay: links })
    expect(everything(folder)).toEqual(before)
    expect(existsSync(path.join(real, 'not-there'))).toBe(false)
    asItWas()
  })

  it('gives the name in the folder a new file where a file has a second name outside: the bytes under that name stay', async () => {
    const { folder: real } = await outside()
    const folder = await place()
    linkSync(path.join(real, 'theirs.md'), path.join(folder, 'factory.yaml'))
    expect(writeFactoryFolder(folder, FILES)).toEqual({ refused: 'differ', differ: ['factory.yaml'] })
    expect(writeFactoryFolder(folder, FILES, { replace: true })).toMatchObject({ replaced: ['factory.yaml'], made: PATHS.slice(1) })
    expect(everything(folder)).toEqual(WHOLE)
    expect(readFileSync(path.join(real, 'theirs.md'), 'utf8')).toBe('theirs\n')
    expect(everything(real)).toEqual({ 'theirs.md': `${PLAIN} theirs\n` })
  })

  it('leaves a file with a second name and the same bytes as it stands', async () => {
    const folder = await place()
    const twin = path.join(await place(), 'twin.yaml')
    writeFileSync(twin, 'name: mill\n')
    linkSync(twin, path.join(folder, 'factory.yaml'))
    const before = stamp(twin)
    expect(writeFactoryFolder(folder, FILES)).toMatchObject({ unchanged: ['factory.yaml'], made: PATHS.slice(1) })
    expect(stamp(twin)).toBe(before)
  })

  it('names each second name of its own form that stands beside a whole file, in the order of the files, and takes none away', async () => {
    const folder = await place()
    expect(writeFactoryFolder(folder, FILES)).toMatchObject({ made: PATHS })
    linkSync(path.join(folder, 'skills/reply/SKILL.md'), path.join(folder, 'skills/reply/.ffffffffffff.tmp'))
    for (const name of ['.0123456789ab.tmp', '.00000000000a.tmp']) linkSync(path.join(folder, 'factory.yaml'), path.join(folder, name))
    // A second name that has not the form, a name of the form on another file, and one in another folder: none is named.
    for (const name of ['.keep.tmp', '.0123456789AB.tmp', 'x.0123456789ab.tmp', 'runners/.bbbbbbbbbbbb.tmp']) linkSync(path.join(folder, 'factory.yaml'), path.join(folder, name))
    writeFileSync(path.join(folder, '.aaaaaaaaaaaa.tmp'), 'mine\n')
    const before = everything(folder)
    disk.forWriting = []
    for (const replace of [false, true]) {
      expect(writeFactoryFolder(folder, FILES, { replace })).toEqual({
        made: [],
        replaced: [],
        unchanged: PATHS,
        programs: [],
        stays: [],
        leftover: [
          { file: 'factory.yaml', name: '.00000000000a.tmp' },
          { file: 'factory.yaml', name: '.0123456789ab.tmp' },
          { file: 'skills/reply/SKILL.md', name: 'skills/reply/.ffffffffffff.tmp' },
        ],
      })
    }
    expect(everything(folder)).toEqual(before)
    expect(disk.forWriting).toEqual([])
  })

  it('refuses a folder where a file belongs, a file where a folder belongs and what is no plain file, with writing over asked too', async () => {
    const folder = await place()
    mkdirSync(path.join(folder, 'factory.yaml'))
    writeFileSync(path.join(folder, 'workers'), 'a file\n')
    mkdirSync(path.join(folder, 'runners'))
    execFileSync('mkfifo', [path.join(folder, 'runners', 'small.yaml')])
    const before = everything(folder)
    const inTheWay = [
      { path: 'factory.yaml', is: 'folder' },
      { path: 'runners/small.yaml', is: 'notAFile' },
      { path: 'workers', is: 'notAFolder' },
    ]
    for (const replace of [false, true]) expect(writeFactoryFolder(folder, FILES, { replace })).toEqual({ refused: 'inTheWay', inTheWay })
    expect(everything(folder)).toEqual(before)
  })

  it('writes nothing, and makes no folder, where a name is one that not every disk can hold or a path is not one of a factory folder', async () => {
    const base = await place()
    const folder = path.join(base, 'mill')
    const up = String.fromCodePoint(46, 46)
    expect(writeFactoryFolder(folder, [...FILES, file('runners/nul.yaml', 'x\n'), file('skills/reply/notes.', 'x\n')], { replace: true })).toEqual({
      refused: 'names',
      unwritable: [
        { path: 'runners/nul.yaml', why: 'device' },
        { path: 'skills/reply/notes.', why: 'ending' },
      ],
    })
    expect(writeFactoryFolder(folder, [...FILES, file('Workers/checker/worker.md', 'x\n'), file(`skills/${up}/${up}/escaped.md`, 'x\n'), file('/factory.yaml'.replace('/', String.fromCodePoint(47)), 'x\n')])).toMatchObject({
      refused: 'names',
      unwritable: [{ why: 'notKept' }, { why: 'notKept' }, { why: 'notKept' }],
    })
    expect(everything(base)).toEqual({})
  })
})

describe('a folder that changes while it is written', () => {
  it('ends as changed where a folder inside becomes a link after it was looked at, and nothing lands outside', async () => {
    const { folder: real, asItWas } = await outside()
    const folder = await place()
    mkdirSync(path.join(folder, 'workers', 'checker'), { recursive: true })
    writeFileSync(path.join(folder, 'factory.yaml'), 'name: mill\n')
    // The second look at the folder named is the first step of the writing: every file was looked at by then.
    afterLook(folder, 2, () => {
      renameSync(path.join(folder, 'workers'), path.join(folder, 'workers-moved'))
      symlinkSync(real, path.join(folder, 'workers'))
    })
    expect(writeFactoryFolder(folder, FILES)).toEqual({ stopped: { at: 'workers/checker/worker.md', changed: true, written: ['runners/small.yaml'], left: 3 } })
    expect(everything(folder)).toEqual({ 'factory.yaml': `${PLAIN} name: mill\n`, runners: 'folder', 'runners/small.yaml': `${PLAIN} size: small\n`, workers: `link to ${real}`, 'workers-moved': 'folder', 'workers-moved/checker': 'folder' })
    asItWas()
  })

  it('ends as changed where the folder named becomes a link after it was looked at, and nothing lands outside', async () => {
    const { folder: real, asItWas } = await outside()
    const folder = path.join(await place(), 'mill')
    mkdirSync(folder)
    afterLook(folder, 2, () => {
      renameSync(folder, `${folder}-moved`)
      symlinkSync(real, folder)
    })
    // The file that was under way when the folder moved is whole in the folder that was looked at; the next one is not begun.
    expect(writeFactoryFolder(folder, FILES)).toEqual({ stopped: { at: 'runners/small.yaml', changed: true, written: ['factory.yaml'], left: 4 } })
    expect(everything(`${folder}-moved`)).toEqual({ 'factory.yaml': WHOLE['factory.yaml'] })
    asItWas()
  })

  it('ends as changed where the folder named becomes a link before it is stepped into', async () => {
    const { folder: real, asItWas } = await outside()
    const folder = path.join(await place(), 'mill')
    mkdirSync(folder)
    afterLook(folder, 1, () => {
      renameSync(folder, `${folder}-moved`)
      symlinkSync(real, folder)
    })
    expect(writeFactoryFolder(folder, FILES)).toMatchObject({ refused: 'folder' })
    expect(everything(`${folder}-moved`)).toEqual({})
    asItWas()
  })

  it('writes over nothing that stands where nothing stood when the folder was looked at, with writing over asked too, and takes its own file away', async () => {
    const folder = await place()
    afterLook(folder, 2, () => writeFileSync(path.join(folder, 'factory.yaml'), 'theirs\n'))
    expect(writeFactoryFolder(folder, FILES, { replace: true })).toEqual({ stopped: { at: 'factory.yaml', changed: true, written: [], left: 5 } })
    expect(everything(folder)).toEqual({ 'factory.yaml': `${PLAIN} theirs\n` })
  })

  it('writes over no file that is another one than was looked at', async () => {
    const folder = await place()
    writeFileSync(path.join(folder, 'factory.yaml'), 'name: other\n')
    afterLook(folder, 2, () => {
      renameSync(path.join(folder, 'factory.yaml'), path.join(folder, 'kept.yaml'))
      writeFileSync(path.join(folder, 'factory.yaml'), 'theirs\n')
    })
    expect(writeFactoryFolder(folder, FILES, { replace: true })).toEqual({ stopped: { at: 'factory.yaml', changed: true, written: [], left: 5 } })
    expect(everything(folder)).toEqual({ 'factory.yaml': `${PLAIN} theirs\n`, 'kept.yaml': `${PLAIN} name: other\n` })
  })

  it.each([false, true])('ends as changed where another thing took the place of the file under way before it was given its name (writing over: %s)', async (replace) => {
    const { folder: real, asItWas } = await outside()
    const folder = await place()
    if (replace) writeFileSync(path.join(folder, 'factory.yaml'), 'name: other\n')
    disk.letters = '0123456789ab'
    disk.naming = () => {
      renameSync(path.join(folder, '.0123456789ab.tmp'), path.join(folder, 'aside'))
      symlinkSync(path.join(real, 'theirs.md'), path.join(folder, '.0123456789ab.tmp'))
    }
    expect(writeFactoryFolder(folder, FILES, { replace })).toEqual({ stopped: { at: 'factory.yaml', changed: true, written: [], left: 5 } })
    expect(everything(folder)).toEqual({ aside: `${PLAIN} name: mill\n`, 'factory.yaml': `link to ${path.join(real, 'theirs.md')}` })
    asItWas()
  })

  it('takes nothing away that stood at the name under way before the file was opened: the write ends there', async () => {
    const folder = await place()
    writeFileSync(path.join(folder, '.0123456789ab.tmp'), 'mine\n')
    disk.letters = '0123456789ab'
    const answer = writeFactoryFolder(folder, FILES, { replace: true })
    expect(answer).toMatchObject({ stopped: { at: 'factory.yaml', written: [], left: 5 } })
    expect('stopped' in answer && [(answer.stopped.error as NodeJS.ErrnoException).code, answer.stopped.leftBehind]).toEqual(['EEXIST', undefined])
    expect(everything(folder)).toEqual({ '.0123456789ab.tmp': `${PLAIN} mine\n` })
  })
})

describe('a write that the disk refuses on the way', () => {
  it.skipIf(process.getuid?.() === 0)('stops at the first file that is refused: the files before it are whole, the rest are not there, and the same call again writes the rest', async () => {
    const folder = await place()
    const closed = path.join(folder, 'workers', 'checker')
    mkdirSync(closed, { recursive: true })
    writeFileSync(path.join(folder, 'factory.yaml'), 'name: mill\n')
    chmodSync(closed, 0o500)
    try {
      const answer = writeFactoryFolder(folder, FILES)
      expect(answer).toMatchObject({ stopped: { at: 'workers/checker/worker.md', written: ['runners/small.yaml'], left: 3 } })
      expect('stopped' in answer && (answer.stopped.error as NodeJS.ErrnoException).code).toBe('EACCES')
      expect(everything(folder)).toEqual({ 'factory.yaml': WHOLE['factory.yaml'], runners: 'folder', 'runners/small.yaml': WHOLE['runners/small.yaml'], workers: 'folder', 'workers/checker': 'folder' })
    } finally {
      chmodSync(closed, 0o700)
    }
    expect(writeFactoryFolder(folder, FILES)).toEqual({ made: PATHS.slice(2), replaced: [], unchanged: PATHS.slice(0, 2), programs: ['skills/reply/scripts/draft'], stays: [] })
    expect(everything(folder)).toEqual(WHOLE)
  })

  it.skipIf(process.getuid?.() === 0)('says of a folder named that cannot be made where it stopped, and writes nothing', async () => {
    const base = await place()
    chmodSync(base, 0o500)
    try {
      const answer = writeFactoryFolder(path.join(base, 'mill'), FILES)
      expect(answer).toMatchObject({ stopped: { at: '', written: [], left: 5 } })
      expect(everything(base)).toEqual({})
    } finally {
      chmodSync(base, 0o700)
    }
  })
})

describe('a folder that must be new or empty', () => {
  const INTO = { newOrEmpty: true } as const
  const ALL_MADE = { made: PATHS, replaced: [], unchanged: [], programs: ['skills/reply/scripts/draft'], stays: [] }

  it('makes a folder that is not there, with the folders above it, and fills it', async () => {
    const folder = path.join(await place(), 'above', 'mill')
    expect(writeFactoryFolder(folder, FILES, INTO)).toEqual(ALL_MADE)
    expect(everything(folder)).toEqual(WHOLE)
  })

  it('fills a folder that holds nothing', async () => {
    const folder = await place()
    expect(writeFactoryFolder(folder, FILES, INTO)).toEqual(ALL_MADE)
    expect(everything(folder)).toEqual(WHOLE)
  })

  it.each<[what: string, put: (folder: string) => void]>([
    ['one file', (folder) => writeFileSync(path.join(folder, 'notes.txt'), 'mine\n')],
    ['one file that begins with a dot', (folder) => writeFileSync(path.join(folder, '.kept'), '')],
    ['one empty folder', (folder) => mkdirSync(path.join(folder, 'workers'))],
    ['a factory.yaml with the very bytes that would be written', (folder) => writeFileSync(path.join(folder, 'factory.yaml'), FILES[0].bytes)],
  ])('refuses a folder that holds %s, with writing over asked too, and opens nothing for writing', async (_what, put) => {
    const folder = await place()
    put(folder)
    const before = everything(folder)
    disk.forWriting = []
    for (const replace of [false, true]) expect(writeFactoryFolder(folder, FILES, { ...INTO, replace })).toEqual({ refused: 'folder', why: 'notEmpty' })
    expect(disk.forWriting).toHaveLength(0)
    expect(everything(folder)).toEqual(before)
  })

  it('refuses a folder named that is a link, as every write does', async () => {
    const { folder: real, asItWas } = await outside()
    const folder = path.join(await place(), 'mill')
    symlinkSync(real, folder)
    expect(writeFactoryFolder(folder, FILES, INTO)).toEqual({ refused: 'folder', why: 'link' })
    asItWas()
  })

  it('writes over no file that was put at the path of factory.yaml after the folder was looked at', async () => {
    const folder = await place()
    afterLook(folder, 2, () => writeFileSync(path.join(folder, 'factory.yaml'), 'theirs\n'))
    expect(writeFactoryFolder(folder, FILES, INTO)).toEqual({ stopped: { at: 'factory.yaml', changed: true, written: [], left: 5 } })
    expect(everything(folder)).toEqual({ 'factory.yaml': `${PLAIN} theirs\n` })
  })

  it('ends as changed where a link was put at the name of a folder after the folder was looked at, and nothing lands outside', async () => {
    const { folder: real, asItWas } = await outside()
    const folder = await place()
    afterLook(folder, 2, () => symlinkSync(real, path.join(folder, 'workers')))
    expect(writeFactoryFolder(folder, FILES, INTO)).toEqual({ stopped: { at: 'workers/checker/worker.md', changed: true, written: ['factory.yaml', 'runners/small.yaml'], left: 3 } })
    expect(everything(folder)).toEqual({ 'factory.yaml': WHOLE['factory.yaml'], runners: 'folder', 'runners/small.yaml': WHOLE['runners/small.yaml'], workers: `link to ${real}` })
    asItWas()
  })

  it('ends as changed where the folder named becomes a link after it was looked at, and nothing lands outside', async () => {
    const { folder: real, asItWas } = await outside()
    const folder = path.join(await place(), 'mill')
    mkdirSync(folder)
    afterLook(folder, 2, () => {
      renameSync(folder, `${folder}-moved`)
      symlinkSync(real, folder)
    })
    expect(writeFactoryFolder(folder, FILES, INTO)).toEqual({ stopped: { at: 'runners/small.yaml', changed: true, written: ['factory.yaml'], left: 4 } })
    expect(everything(`${folder}-moved`)).toEqual({ 'factory.yaml': WHOLE['factory.yaml'] })
    asItWas()
  })
})

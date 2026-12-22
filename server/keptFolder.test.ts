import { execFileSync } from 'node:child_process'
import { appendFileSync, chmodSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { bytesOf, countOf, folderMade, inFolderHeld, isOwnFolder, layFile, namesAFile, namesOf, ownFolderAt, temporaryFor, textOf } from './keptFolder'

/**
 * The four small things of a kept folder (keptFolder.ts), on a throwaway workspace for each case: the folder
 * as it is made, a file as it is written and read, and the count; and what each answers where something else
 * stands in the place of the folder, of a file or of a name.
 */

/**
 * What a case lets happen on the disk at a step of the server: before a rename, after the size of an open file
 * was asked, while the names of a folder are read. It also says what the server asked: the bytes of each
 * read, the names of a folder, the folders opened and closed.
 */
const disk = vi.hoisted(() => ({
  renaming: (_from: string, _to: string): void => {},
  sized: (): void => {},
  /** Where it is a number, an opened folder says so many names of its own making and none of the disk's. */
  holds: null as number | null,
  nameFails: false,
  /** True where the modes of nothing can be changed. */
  modeFails: false,
  /** True where a temporary name ends in the same twelve letters every time, so that a case knows it beforehand. */
  sameEnding: false,
  read: [] as number[],
  asked: 0,
  folders: { opened: 0, closed: 0 },
}))

vi.mock('node:crypto', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:crypto')>()
  return { ...real, randomBytes: (size: number): Buffer => (disk.sameEnding ? Buffer.alloc(size, 0xab) : real.randomBytes(size)) }
})

vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>()
  return {
    ...real,
    renameSync: (from: string, to: string): void => {
      disk.renaming(from, to)
      real.renameSync(from, to)
    },
    chmodSync: (file: string, mode: number): void => {
      if (disk.modeFails) throw new Error('The modes could not be changed, as the case said.')
      real.chmodSync(file, mode)
    },
    fstatSync: (handle: number) => {
      const stat = real.fstatSync(handle)
      disk.sized()
      return stat
    },
    readSync: (handle: number, buffer: NodeJS.ArrayBufferView, offset: number, length: number, position: number | null): number => {
      disk.read.push(length)
      return real.readSync(handle, buffer, offset, length, position)
    },
    opendirSync: (folder: string) => {
      const opened = real.opendirSync(folder)
      disk.folders.opened += 1
      let said = 0
      return {
        readSync: () => {
          disk.asked += 1
          if (disk.nameFails) throw new Error('A name could not be read, as the case said.')
          if (disk.holds === null) return opened.readSync()
          said += 1
          return said <= disk.holds ? { name: `take-${String(said).padStart(6, '0')}.json` } : null
        },
        closeSync: (): void => {
          disk.folders.closed += 1
          opened.closeSync()
        },
      }
    },
  }
})

const SLASH = String.fromCodePoint(0x2f)
const BACKSLASH = String.fromCodePoint(0x5c)
const NUL = String.fromCodePoint(0)
const SAME_ENDING = 'ab'.repeat(6)

const root = mkdtempSync(path.join(tmpdir(), 'arch3d-kept-folder-'))
let dir: string
let folder: string
let elsewhere: string

/** Everything under a folder, each by its path from it, sorted. */
const allUnder = (top: string): string[] => (readdirSync(top, { recursive: true }) as string[]).sort()

const modeOf = (file: string): number => lstatSync(file).mode & 0o777

beforeEach(() => {
  Object.assign(disk, { renaming: () => {}, sized: () => {}, holds: null, nameFails: false, modeFails: false, sameEnding: false, read: [], asked: 0, folders: { opened: 0, closed: 0 } })
  dir = mkdtempSync(path.join(root, 'workspace-'))
  folder = path.join(dir, '.takes')
  elsewhere = mkdtempSync(path.join(root, 'elsewhere-'))
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('the folder as it is made', () => {
  it('is made for this user alone, with a file that keeps it out of git', () => {
    expect(folderMade(folder)).toBe(true)
    expect(lstatSync(folder).isDirectory()).toBe(true)
    expect(modeOf(folder)).toBe(0o700)
    expect(readFileSync(path.join(folder, '.gitignore'), 'utf8')).toBe('*\n')
    expect(modeOf(path.join(folder, '.gitignore'))).toBe(0o600)
    expect(allUnder(dir)).toEqual(['.takes', path.join('.takes', '.gitignore')])
  })

  /** A folder as it can come with a workspace: open to every user, with one file and nothing that keeps it out of git. */
  const cameWithTheWorkspace = (): void => {
    mkdirSync(folder)
    chmodSync(folder, 0o777)
    writeFileSync(path.join(folder, 'take.json'), 'kept')
  }

  const ignoreFile = (): string => path.join(folder, '.gitignore')

  it('that came with the workspace keeps its files, and is made this user\'s alone and out of git', () => {
    cameWithTheWorkspace()
    expect(folderMade(folder)).toBe(true)
    expect(modeOf(folder)).toBe(0o700)
    expect(readFileSync(ignoreFile(), 'utf8')).toBe('*\n')
    expect(modeOf(ignoreFile())).toBe(0o600)
    expect(allUnder(folder)).toEqual(['.gitignore', 'take.json'])
    expect(readFileSync(path.join(folder, 'take.json'), 'utf8')).toBe('kept')
  })

  it.each([
    ['says something else', (): void => writeFileSync(ignoreFile(), '!take.json\n')],
    ['is a link to a file of another place', (): void => symlinkSync(path.join(elsewhere, 'ignored'), ignoreFile())],
  ])('lays its own file that keeps it out of git where the one that came with it %s', (_what, lay) => {
    cameWithTheWorkspace()
    writeFileSync(path.join(elsewhere, 'ignored'), '!take.json\n')
    lay()
    expect(folderMade(folder)).toBe(true)
    expect(lstatSync(ignoreFile()).isFile()).toBe(true)
    expect(readFileSync(ignoreFile(), 'utf8')).toBe('*\n')
    expect(readFileSync(path.join(elsewhere, 'ignored'), 'utf8')).toBe('!take.json\n')
  })

  it('is not this server\'s where it is open to other users and cannot be made this user\'s alone', () => {
    cameWithTheWorkspace()
    disk.modeFails = true
    expect(folderMade(folder)).toBe(false)
  })

  it('is not this server\'s where a folder lies in the place of the file that keeps it out of git', () => {
    cameWithTheWorkspace()
    mkdirSync(ignoreFile())
    expect(folderMade(folder)).toBe(false)
  })

  it('is written to no more once it is this user\'s alone and out of git', () => {
    expect(folderMade(folder)).toBe(true)
    let written = 0
    disk.renaming = () => {
      written += 1
    }
    disk.modeFails = true
    expect(folderMade(folder)).toBe(true)
    expect(written).toBe(0)
  })

  it.each([
    ['a file', (): void => writeFileSync(folder, 'no folder')],
    ['a link to a folder of another place', (): void => symlinkSync(elsewhere, folder)],
    ['a link that leads nowhere', (): void => symlinkSync(path.join(elsewhere, 'gone'), folder)],
  ])('is not made where %s stands in its place, and nothing is made elsewhere', (_what, stand) => {
    stand()
    expect(folderMade(folder)).toBe(false)
    expect(isOwnFolder(folder)).toBe(false)
    expect(ownFolderAt(folder)).toBeNull()
    expect(allUnder(elsewhere)).toEqual([])
  })

  it('is not made where the workspace is not there', () => {
    expect(folderMade(path.join(dir, 'gone', '.takes'))).toBe(false)
    expect(allUnder(dir)).toEqual([])
  })

  it('is no longer the folder that was made once a link to another place has taken its place', () => {
    expect(folderMade(folder)).toBe(true)
    const made = ownFolderAt(folder)
    expect(made).not.toBeNull()
    expect(ownFolderAt(folder)).toBe(made)
    rmSync(folder, { recursive: true })
    symlinkSync(elsewhere, folder)
    expect(isOwnFolder(folder)).toBe(false)
    expect(ownFolderAt(folder)).toBeNull()
    expect(folderMade(folder)).toBe(false)
    expect(allUnder(elsewhere)).toEqual([])
  })

  it('is another folder once the first was moved away and a second was made in its place', () => {
    expect(folderMade(folder)).toBe(true)
    const made = ownFolderAt(folder)
    renameSync(folder, path.join(dir, 'moved-away'))
    expect(folderMade(folder)).toBe(true)
    // Both folders stand at this moment, so the disk cannot have given the second the number of the first.
    expect(ownFolderAt(path.join(dir, 'moved-away'))).toBe(made)
    expect(ownFolderAt(folder)).not.toBeNull()
    expect(ownFolderAt(folder)).not.toBe(made)
  })
})

describe('the folder as it is held for a step', () => {
  /** Puts the folder aside and lays a link to the other place under its name. */
  const traded = (): string => {
    const aside = `${folder}-aside`
    renameSync(folder, aside)
    symlinkSync(elsewhere, folder)
    return aside
  }

  it('stands until something else takes its place', () => {
    expect(folderMade(folder)).toBe(true)
    const stood = inFolderHeld(folder, (_at, stands) => {
      const before = stands()
      traded()
      return [before, stands()]
    })
    expect(stood).toEqual([true, false])
  })

  it.each([
    ['a link to a folder of another place', (): void => symlinkSync(elsewhere, folder)],
    ['a file', (): void => writeFileSync(folder, 'no folder')],
    ['nothing', (): void => {}],
  ])('runs no step where %s stands in its place', (_what, stand) => {
    stand()
    let ran = false
    expect(() => inFolderHeld(folder, () => void (ran = true))).toThrow()
    expect(ran).toBe(false)
  })

  it('is not written to, read or counted through a link that stands in its place', () => {
    writeFileSync(path.join(elsewhere, 'take.json'), 'of another place')
    symlinkSync(elsewhere, folder)
    expect(() => layFile(folder, 'new.json', 'new')).toThrow()
    expect(bytesOf(folder, 'take.json', 100)).toBeNull()
    expect(textOf(folder, 'take.json', 100)).toBeNull()
    expect(() => namesOf(folder, 10)).toThrow()
    expect(() => countOf(folder, 10)).toThrow()
    expect(allUnder(elsewhere)).toEqual(['take.json'])
  })

  // Where the system names the files of an opened folder; elsewhere the files of a step are named by the folder's path.
  it.skipIf(!existsSync('/proc/self/fd'))('is written, read and counted where it was opened, whatever takes its place in the middle of the step', () => {
    expect(folderMade(folder)).toBe(true)
    layFile(folder, 'take.json', 'kept')
    writeFileSync(path.join(elsewhere, 'take.json'), 'of another place')
    let aside = ''
    const seen = inFolderHeld(folder, (at) => {
      aside = traded()
      layFile(at, 'second.json', 'second')
      return { text: textOf(at, 'take.json', 100), names: namesOf(at, 10).names, bytes: countOf(at, 10).bytes }
    })
    expect(seen).toEqual({ text: 'kept', names: ['.gitignore', 'second.json', 'take.json'], bytes: 2 + 6 + 4 })
    expect(allUnder(aside)).toEqual(['.gitignore', 'second.json', 'take.json'])
    expect(allUnder(elsewhere)).toEqual(['take.json'])
  })
})

describe('a name of a file of the folder', () => {
  it.each(['take.json', '.take.json.0a1b2c3d4e5f.tmp', 'two words.json', 'a..b'])('is one name: %s', (name) => {
    expect(namesAFile(name)).toBe(true)
  })

  it.each([
    ['nothing', ''],
    ['the folder itself', '.'],
    ['the folder above', '..'],
    ['a way up and out', `..${SLASH}out.json`],
    ['a way down', `inner${SLASH}take.json`],
    ['a path from the root', `${SLASH}srv${SLASH}takes${SLASH}take.json`],
    ['a way up with the other slash', `..${BACKSLASH}out.json`],
    ['a name that ends early', `take.json${NUL}.txt`],
  ])('is not %s: nothing is written, read or named by it', (_what, name) => {
    expect(folderMade(folder)).toBe(true)
    mkdirSync(path.join(folder, 'inner'))
    writeFileSync(path.join(folder, 'inner', 'take.json'), 'inside')
    writeFileSync(path.join(dir, 'out.json'), 'outside')
    const before = allUnder(dir)
    expect(namesAFile(name)).toBe(false)
    expect(() => layFile(folder, name, 'written')).toThrow('one name')
    expect(() => temporaryFor(folder, name)).toThrow('one name')
    expect(textOf(folder, name, 100)).toBeNull()
    expect(allUnder(dir)).toEqual(before)
    expect(readFileSync(path.join(dir, 'out.json'), 'utf8')).toBe('outside')
    expect(readFileSync(path.join(folder, 'inner', 'take.json'), 'utf8')).toBe('inside')
    expect(disk.read).toEqual([])
  })
})

describe('a file as it is written', () => {
  beforeEach(() => {
    expect(folderMade(folder)).toBe(true)
  })

  it('lies whole under its name, for this user alone, and no temporary name is left', () => {
    layFile(folder, 'take.json', 'a take')
    expect(readFileSync(path.join(folder, 'take.json'), 'utf8')).toBe('a take')
    expect(modeOf(path.join(folder, 'take.json'))).toBe(0o600)
    expect(allUnder(folder)).toEqual(['.gitignore', 'take.json'])
  })

  it('lies byte for byte where bytes are handed over, whether they are text or not', () => {
    const bytes = Buffer.from([0x61, 0xff, 0x00, 0xfe, 0x62])
    layFile(folder, 'take.bytes', bytes)
    expect(readFileSync(path.join(folder, 'take.bytes')).equals(bytes)).toBe(true)
    expect(modeOf(path.join(folder, 'take.bytes'))).toBe(0o600)
    expect(allUnder(folder)).toEqual(['.gitignore', 'take.bytes'])
  })

  it('takes the place of an earlier file of that name, and a reader meets the earlier one whole until then', () => {
    layFile(folder, 'take.json', 'the first take')
    let met: string | null = null
    disk.renaming = () => {
      met = textOf(folder, 'take.json', 100)
    }
    layFile(folder, 'take.json', 'the second')
    expect(met).toBe('the first take')
    expect(textOf(folder, 'take.json', 100)).toBe('the second')
  })

  it('is written under a temporary name of the same folder that begins with a dot and ends in twelve letters', () => {
    const seen: { from: string; to: string }[] = []
    disk.renaming = (from, to) => {
      seen.push({ from, to })
    }
    layFile(folder, 'take.json', 'a take')
    expect(seen).toHaveLength(1)
    expect(path.dirname(seen[0].from)).toBe(path.dirname(seen[0].to))
    expect(path.basename(seen[0].from)).toMatch(/^\.take\.json\.[0-9a-f]{12}\.tmp$/)
    expect(path.basename(seen[0].to)).toBe('take.json')
    expect(path.basename(temporaryFor(folder, 'take.json'))).toMatch(/^\.take\.json\.[0-9a-f]{12}\.tmp$/)
  })

  it('leaves the earlier file whole and no temporary name where the rename fails', () => {
    layFile(folder, 'take.json', 'the first take')
    disk.renaming = () => {
      throw new Error('The rename failed, as the case said.')
    }
    expect(() => layFile(folder, 'take.json', 'the second')).toThrow('as the case said')
    expect(readFileSync(path.join(folder, 'take.json'), 'utf8')).toBe('the first take')
    expect(allUnder(folder)).toEqual(['.gitignore', 'take.json'])
  })

  it('is not written where a link stands at the temporary name: what the link leads to stays as it was', () => {
    const target = path.join(elsewhere, 'theirs.txt')
    writeFileSync(target, 'theirs')
    disk.sameEnding = true
    symlinkSync(target, path.join(folder, `.take.json.${SAME_ENDING}.tmp`))
    expect(() => layFile(folder, 'take.json', 'a take')).toThrow()
    expect(readFileSync(target, 'utf8')).toBe('theirs')
    expect(allUnder(folder)).toEqual(['.gitignore'])
    expect(allUnder(elsewhere)).toEqual(['theirs.txt'])
  })

  it('writes nothing outside where a link takes the place of the temporary file before the rename, and no reader follows the link', () => {
    const target = path.join(elsewhere, 'theirs.txt')
    writeFileSync(target, 'theirs')
    disk.renaming = (from) => {
      rmSync(from)
      symlinkSync(target, from)
    }
    layFile(folder, 'take.json', 'a take')
    expect(lstatSync(path.join(folder, 'take.json')).isSymbolicLink()).toBe(true)
    expect(readFileSync(target, 'utf8')).toBe('theirs')
    expect(allUnder(elsewhere)).toEqual(['theirs.txt'])
    expect(textOf(folder, 'take.json', 100)).toBeNull()
    expect(disk.read).toEqual([])
  })
})

describe('a file as it is read', () => {
  const TAKE = 'a take of ten minutes'
  let file: string

  beforeEach(() => {
    expect(folderMade(folder)).toBe(true)
    layFile(folder, 'take.json', TAKE)
    file = path.join(folder, 'take.json')
  })

  it('is read whole where it weighs the bound or less, and its size is all that is asked of the disk', () => {
    expect(textOf(folder, 'take.json', TAKE.length)).toBe(TAKE)
    expect(disk.read).toEqual([TAKE.length])
  })

  it.each([
    ['one byte past the bound', (): number => TAKE.length - 1],
    ['a bound of nothing', (): number => 0],
    ['a bound that is no number', (): number => Number.NaN],
  ])('is not read at %s: no byte of it is asked for', (_what, most) => {
    expect(textOf(folder, 'take.json', most())).toBeNull()
    expect(disk.read).toEqual([])
  })

  it('is nothing where no file lies under the name', () => {
    expect(textOf(folder, 'another.json', 100)).toBeNull()
  })

  it.each([
    ['a link to a file of the folder', (name: string): void => symlinkSync(file, name)],
    ['a link to a file of another place', (name: string): void => {
      writeFileSync(path.join(elsewhere, 'theirs.txt'), 'theirs')
      symlinkSync(path.join(elsewhere, 'theirs.txt'), name)
    }],
    ['a second name of a file', (name: string): void => linkSync(file, name)],
    ['a folder', (name: string): void => mkdirSync(name)],
    ['a pipe that nobody writes to', (name: string): void => void execFileSync('mkfifo', [name])],
  ])('is not read where %s lies under the name', (_what, stand) => {
    stand(path.join(folder, 'other.json'))
    expect(textOf(folder, 'other.json', 100)).toBeNull()
    expect(disk.read).toEqual([])
  })

  it('is not read under its first name either once it bears a second', () => {
    linkSync(file, path.join(elsewhere, 'second-name.json'))
    expect(textOf(folder, 'take.json', 100)).toBeNull()
    expect(disk.read).toEqual([])
  })

  it('is not read where its bytes are no text', () => {
    writeFileSync(file, Buffer.from([0x61, 0xff, 0xfe, 0x62]))
    expect(textOf(folder, 'take.json', 100)).toBeNull()
  })

  it('is read as its bytes, whether they are text or not, and its size is all that is asked of the disk', () => {
    const bytes = Buffer.from([0x61, 0xff, 0x00, 0xfe, 0x62])
    writeFileSync(file, bytes)
    expect(bytesOf(folder, 'take.json', bytes.length)?.equals(bytes)).toBe(true)
    expect(disk.read).toEqual([bytes.length])
  })

  it('is not read as bytes past the bound, through a link, under a second name or by a path', () => {
    expect(bytesOf(folder, 'take.json', TAKE.length - 1)).toBeNull()
    expect(bytesOf(folder, '../take.json', 100)).toBeNull()
    symlinkSync(file, path.join(folder, 'link.json'))
    expect(bytesOf(folder, 'link.json', 100)).toBeNull()
    linkSync(file, path.join(elsewhere, 'second-name.json'))
    expect(bytesOf(folder, 'take.json', 100)).toBeNull()
    expect(disk.read).toEqual([])
  })

  it('is read as far as it weighed when its size was asked where it grows meanwhile, and never past the bound', () => {
    disk.sized = () => appendFileSync(file, ' and much more that came later')
    expect(textOf(folder, 'take.json', TAKE.length)).toBe(TAKE)
    expect(disk.read).toEqual([TAKE.length])
  })

  it('is not read where it grew past the bound before it was opened', () => {
    appendFileSync(file, ' and more')
    expect(textOf(folder, 'take.json', TAKE.length)).toBeNull()
    expect(disk.read).toEqual([])
  })

  it('is nothing where it weighs less by the time it is read than when its size was asked', () => {
    disk.sized = () => truncateSync(file, 3)
    expect(textOf(folder, 'take.json', 100)).toBeNull()
  })
})

describe('the folder as it is counted', () => {
  beforeEach(() => {
    expect(folderMade(folder)).toBe(true)
  })

  it('says its names in order, that no more lie there, and what they weigh', () => {
    layFile(folder, 'b.json', 'four')
    layFile(folder, 'a.json', 'three and more')
    expect(countOf(folder, 10)).toEqual({ names: ['.gitignore', 'a.json', 'b.json'], more: false, bytes: 2 + 14 + 4 })
    expect(namesOf(folder, 10)).toEqual({ names: ['.gitignore', 'a.json', 'b.json'], more: false })
    expect(disk.folders).toEqual({ opened: 2, closed: 2 })
  })

  it('holds exactly as many names as its bound without saying that more lie there', () => {
    layFile(folder, 'a.json', 'one')
    layFile(folder, 'b.json', 'two')
    expect(namesOf(folder, 3)).toEqual({ names: ['.gitignore', 'a.json', 'b.json'], more: false })
    expect(namesOf(folder, 2)).toEqual({ names: ['.gitignore', 'a.json'], more: true })
  })

  it('weighs a link as the link and never as what it leads to', () => {
    const target = path.join(elsewhere, 'heavy.bin')
    writeFileSync(target, Buffer.alloc(1024 * 1024))
    symlinkSync(target, path.join(folder, 'a.json'))
    const counted = countOf(folder, 10)
    expect(counted.names).toEqual(['.gitignore', 'a.json'])
    expect(counted.bytes).toBe(2 + Buffer.byteLength(target))
  })

  it('asks a folder of 100,000 files for no more names than its bound and one, and says that more lie there', () => {
    disk.holds = 100_000
    const counted = countOf(folder, 2000)
    expect(disk.asked).toBe(2001)
    expect(counted.names).toHaveLength(2000)
    expect(counted.names[0]).toBe('take-000001.json')
    expect(counted.more).toBe(true)
    expect(disk.folders).toEqual({ opened: 1, closed: 1 })
  })

  it('cannot be counted where it is not there', () => {
    expect(() => countOf(path.join(dir, 'gone'), 10)).toThrow()
    expect(() => namesOf(path.join(dir, 'gone'), 10)).toThrow()
    expect(disk.folders).toEqual({ opened: 0, closed: 0 })
  })

  it('is closed again where one of its names cannot be read', () => {
    disk.nameFails = true
    expect(() => countOf(folder, 10)).toThrow('as the case said')
    expect(disk.folders).toEqual({ opened: 1, closed: 1 })
  })
})

import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXIT, toCliError } from '../cli/errors'
import { madeTtf } from '../src/files/testing/fontMade'
import { CRUMB, SPOKE } from '../src/look/testing/brandsMadeUp'
import { putBrand, removeBrand, saveFont, showBrand } from './brandDoor'
import { brandAt, brandFile, folderStands, layBrand, removeBrandFile } from './brands'
import { Workspace } from './workspace'

/** A brand is kept while another program writes beside it, on a disk that is full, and after a run that was stopped half way. */

/** What happens at the next write of a temporary file, before the next folder is made and after the next look at the folder, and what the disk says to a second name and to a file that is to go. */
const disk = vi.hoisted((): { atWrite?: (file: string) => void; atMake?: () => void; afterLook?: () => void; atLink?: string; atUnlink?: string } => ({}))

vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  const failing = (code: string, file: unknown): never => {
    throw Object.assign(new Error(`${code}: open '${String(file)}'`), { code })
  }
  return {
    ...fs,
    writeFileSync: (...sent: Parameters<typeof fs.writeFileSync>) => {
      fs.writeFileSync(...sent)
      const { atWrite } = disk
      if (atWrite && String(sent[0]).endsWith('.tmp')) {
        disk.atWrite = undefined
        atWrite(String(sent[0]))
      }
    },
    mkdirSync: (file: string, options?: object) => {
      const { atMake } = disk
      disk.atMake = undefined
      atMake?.()
      return fs.mkdirSync(file, options)
    },
    lstatSync: (file: string, options?: object) => {
      const seen = fs.lstatSync(file, options)
      const { afterLook } = disk
      if (file.endsWith('brands')) {
        disk.afterLook = undefined
        afterLook?.()
      }
      return seen
    },
    linkSync: (...sent: Parameters<typeof fs.linkSync>) => (disk.atLink ? failing(disk.atLink, sent[0]) : fs.linkSync(...sent)),
    unlinkSync: (...sent: Parameters<typeof fs.unlinkSync>) => (disk.atUnlink ? failing(disk.atUnlink, sent[0]) : fs.unlinkSync(...sent)),
  }
})

let dir: string
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'brands-at-once-'))
})
afterEach(() => {
  disk.atWrite = disk.atMake = disk.afterLook = disk.atLink = disk.atUnlink = undefined
  rmSync(dir, { recursive: true, force: true })
})

const at = (id: string): string => path.join(dir, brandFile(id))
const lying = (): string[] => readdirSync(path.join(dir, 'brands')).sort()
const nameOf = (id: string): string => path.basename(brandFile(id))
const refusal = (run: () => unknown): Promise<string> => Promise.resolve().then(run).then(() => 'kept', (error: unknown) => {
  const { exit, message } = toCliError(error)
  return `${exit}: ${message}`
})
const full = (): never => {
  throw Object.assign(new Error("ENOSPC: no space left on device, write '/proc/self/fd/21/x'"), { code: 'ENOSPC' })
}

it.each([['with second names', undefined], ['without them', 'EPERM'], ['without them, as another system says it', 'EISDIR']])('of two that keep one id in the same moment the later is told that a brand stands: a disk %s', (_disk, atLink) => {
  mkdirSync(path.join(dir, 'brands'))
  disk.atLink = atLink
  const spoke = JSON.stringify(SPOKE)
  disk.atWrite = () => writeFileSync(at('crumb'), spoke)
  expect(layBrand(dir, 'crumb', CRUMB, false)).toEqual({ refused: 'stands' })
  expect(readFileSync(at('crumb'), 'utf8')).toBe(spoke)
  expect(lying()).toEqual([nameOf('crumb')])
  expect(layBrand(dir, 'rye', CRUMB, false)).toMatchObject({ replaced: false, changed: true })
  expect(brandAt(dir, 'rye')).toMatchObject({ written: CRUMB })
  expect(lying()).toEqual([nameOf('crumb'), nameOf('rye')])
})

it('a full disk is said by the name of the file, with what stands there now', async () => {
  const workspace = new Workspace(dir)
  disk.atWrite = full
  expect(await refusal(() => putBrand(workspace, 'crumb', CRUMB, false))).toBe(`${EXIT.failed}: ${brandFile('crumb')} could not be written: the disk is full. Nothing was kept.`)
  expect(lying()).toEqual([])
  await putBrand(workspace, 'crumb', CRUMB, false)
  const before = readFileSync(at('crumb'), 'utf8')
  disk.atWrite = full
  expect(await refusal(() => putBrand(workspace, 'crumb', SPOKE, true))).toBe(`${EXIT.failed}: ${brandFile('crumb')} could not be written: the disk is full. The brand "crumb" stands as it was.`)
  expect([readFileSync(at('crumb'), 'utf8'), lying()]).toEqual([before, [nameOf('crumb')]])
  disk.atUnlink = 'EROFS'
  expect(await refusal(() => removeBrand(dir, 'crumb'))).toBe(`${EXIT.failed}: ${brandFile('crumb')} could not be removed: the disk can only be read. The brand "crumb" stands as it was.`)
})

it('a disk that takes the new font and not the brand is said as that: the font file is another one already', async () => {
  const workspace = new Workspace(dir)
  await putBrand(workspace, 'crumb', CRUMB, false)
  await saveFont(workspace, 'crumb', 'regular', madeTtf(), 'Kettle Sans', false)
  const before = readFileSync(at('crumb'), 'utf8')
  disk.atWrite = () => {
    disk.atWrite = full
  }
  const other = madeTtf({ family: 'Rye Sans' })
  expect(await refusal(() => saveFont(workspace, 'crumb', 'regular', other, 'Rye Sans', true))).toBe(`${EXIT.failed}: ${brandFile('crumb')} could not be given its font: the disk is full. Its font file brands/crumb.regular.ttf is the new one already, and the brand does not say so yet: give the font again when there is room.`)
  expect(readFileSync(at('crumb'), 'utf8')).toBe(before)
  expect(readFileSync(path.join(dir, 'brands', 'crumb.regular.ttf')).equals(Buffer.from(other))).toBe(true)
})

it('what a run left behind goes at the next write or removal of that brand, and what is being written stays', () => {
  layBrand(dir, 'crumb', CRUMB, false)
  const left = (id: string, n: string): string => path.join(dir, 'brands', `.${nameOf(id)}.${n.repeat(12)}.tmp`)
  const old = (file: string): void => utimesSync(file, 0, 0)
  writeFileSync(left('crumb', 'a'), 'half')
  old(left('crumb', 'a'))
  writeFileSync(left('crumb', 'b'), 'half')
  writeFileSync(left('spoke', 'c'), 'half')
  old(left('spoke', 'c'))
  expect(layBrand(dir, 'crumb', SPOKE, false)).toEqual({ refused: 'stands' })
  expect(brandAt(dir, 'crumb')).toMatchObject({ written: CRUMB })
  expect(['a', 'b'].map((n) => existsSync(left('crumb', n)))).toEqual([false, true])
  expect(existsSync(left('spoke', 'c'))).toBe(true)
  layBrand(dir, 'spoke', SPOKE, false)
  expect(existsSync(left('spoke', 'c'))).toBe(false)
})

it('of two that make the folder in the same moment both keep their brand, and of one id the later is told that a brand stands', () => {
  const other = (id: string): void => {
    mkdirSync(path.join(dir, 'brands'))
    writeFileSync(at(id), JSON.stringify(SPOKE))
  }
  disk.atMake = () => other('spoke')
  expect(layBrand(dir, 'crumb', CRUMB, false)).toMatchObject({ replaced: false, changed: true })
  expect(lying()).toEqual([nameOf('crumb'), nameOf('spoke')])
  rmSync(path.join(dir, 'brands'), { recursive: true })
  disk.atMake = () => other('crumb')
  expect(layBrand(dir, 'crumb', CRUMB, false)).toEqual({ refused: 'stands' })
  rmSync(path.join(dir, 'brands'), { recursive: true })
  disk.afterLook = () => mkdirSync(path.join(dir, 'brands'))
  expect([folderStands(dir), folderStands(dir)]).toEqual(['none', 'own'])
})

it('a link that comes in the place of the folder is said as that', async () => {
  mkdirSync(path.join(dir, 'outside'))
  disk.atMake = () => symlinkSync(path.join(dir, 'outside'), path.join(dir, 'brands'))
  expect(await refusal(() => putBrand(new Workspace(dir), 'crumb', CRUMB, false))).toContain('"brands" in this workspace is no folder of its own')
  expect(readdirSync(path.join(dir, 'outside'))).toEqual([])
})

describe('a brand under two names, as a run leaves it that was stopped before it took the first one off', () => {
  const first = (): string => path.join(dir, 'brands', `.${nameOf('crumb')}.${'a'.repeat(12)}.tmp`)
  beforeEach(() => {
    layBrand(dir, 'crumb', CRUMB, false)
    linkSync(at('crumb'), first())
  })

  it('is read, and has one name from then on', () => {
    expect(brandAt(dir, 'crumb')).toMatchObject({ written: CRUMB })
    expect(lying()).toEqual([nameOf('crumb')])
  })

  it('is read and removed also where the first name cannot be taken off', () => {
    disk.atUnlink = 'EPERM'
    expect(brandAt(dir, 'crumb')).toMatchObject({ written: CRUMB })
    expect(existsSync(first())).toBe(true)
    disk.atUnlink = undefined
    expect(removeBrandFile(dir, 'crumb')).toBe(true)
    expect(lying()).toEqual([])
  })

  it('is not read where the second name lies elsewhere', () => {
    linkSync(at('crumb'), path.join(dir, 'elsewhere.json'))
    expect(brandAt(dir, 'crumb')).toHaveProperty('unreadable')
    expect(removeBrandFile(dir, 'crumb')).toBe('other')
  })
})

it('a brand that was laid is said to be laid, though its first name stays', () => {
  disk.atUnlink = 'EIO'
  expect(layBrand(dir, 'crumb', CRUMB, false)).toMatchObject({ replaced: false, changed: true })
  expect(brandAt(dir, 'crumb')).toMatchObject({ written: CRUMB })
})

it('a file left behind that does not go stops nothing', () => {
  layBrand(dir, 'crumb', CRUMB, false)
  const left = path.join(dir, 'brands', `.${nameOf('crumb')}.${'b'.repeat(12)}.tmp`)
  writeFileSync(left, 'half')
  utimesSync(left, 0, 0)
  disk.atUnlink = 'EPERM'
  expect(layBrand(dir, 'crumb', SPOKE, false)).toEqual({ refused: 'stands' })
  expect(layBrand(dir, 'crumb', SPOKE, true)).toMatchObject({ replaced: true, changed: true })
  expect(brandAt(dir, 'crumb')).toMatchObject({ written: SPOKE })
})

it('of two that replace at once where none stood, the later is told that it replaced one', () => {
  mkdirSync(path.join(dir, 'brands'))
  disk.atWrite = () => writeFileSync(at('crumb'), JSON.stringify(SPOKE))
  expect(layBrand(dir, 'crumb', CRUMB, true)).toMatchObject({ replaced: true, changed: true })
  expect(brandAt(dir, 'crumb')).toMatchObject({ written: CRUMB })
})

it.each([
  ['Unknown system error -122', 'your room on the disk is used up'],
  ['', 'the disk refused'],
])('what the disk said is said in words: "%s"', async (code, says) => {
  disk.atWrite = () => {
    throw Object.assign(new Error('x'), { code })
  }
  expect(await refusal(() => putBrand(new Workspace(dir), 'crumb', CRUMB, false))).toBe(`${EXIT.failed}: ${brandFile('crumb')} could not be written: ${says}. Nothing was kept.`)
})

it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('of a folder that may not be entered nobody says what lies in it', async () => {
  layBrand(dir, 'crumb', CRUMB, false)
  const brands = path.join(dir, 'brands')
  chmodSync(brands, 0o444)
  try {
    expect(await refusal(() => showBrand(dir, 'crumb'))).toBe(`${EXIT.refused}: ${brandFile('crumb')} cannot be read as a brand: the folder "brands" may not be entered.`)
    expect(await refusal(() => removeBrand(dir, 'crumb'))).toBe(`${EXIT.failed}: ${brandFile('crumb')} could not be removed: the folder "brands" may not be written to. Nothing was changed.`)
    expect(await refusal(() => putBrand(new Workspace(dir), 'crumb', SPOKE, true))).toBe(`${EXIT.failed}: ${brandFile('crumb')} could not be written: the folder "brands" may not be written to. Nothing was changed.`)
  } finally {
    chmodSync(brands, 0o700)
  }
  expect(brandAt(dir, 'crumb')).toMatchObject({ written: CRUMB })
})

import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EXIT, toCliError } from '../cli/errors'
import { CRUMB, SPOKE } from '../src/look/testing/brandsMadeUp'
import { putBrand, removeBrand } from './brandDoor'
import { brandAt, brandFile, layBrand } from './brands'
import { Workspace } from './workspace'

/** A brand is kept while another program writes beside it, on a disk that is full, and after a run that was stopped half way. */

/** What happens at the next write of a temporary file, and what the disk says to a second name. */
const disk = vi.hoisted((): { atWrite?: (file: string) => void; atLink?: string; atUnlink?: string } => ({}))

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
    linkSync: (...sent: Parameters<typeof fs.linkSync>) => (disk.atLink ? failing(disk.atLink, sent[0]) : fs.linkSync(...sent)),
    unlinkSync: (...sent: Parameters<typeof fs.unlinkSync>) => (disk.atUnlink ? failing(disk.atUnlink, sent[0]) : fs.unlinkSync(...sent)),
  }
})

let dir: string
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'brands-at-once-'))
})
afterEach(() => {
  disk.atWrite = disk.atLink = disk.atUnlink = undefined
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

it.each([['with second names', undefined], ['without them', 'EPERM']])('of two that keep one id in the same moment the later is told that a brand stands: a disk %s', (_disk, atLink) => {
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

it('what a run left behind goes at the next write or removal of that brand, and what is being written stays', () => {
  layBrand(dir, 'crumb', CRUMB, false)
  const left = (id: string, n: string): string => path.join(dir, 'brands', `.${nameOf(id)}.${n.repeat(12)}.tmp`)
  const old = (file: string): void => utimesSync(file, 0, 0)
  // A run that was stopped after it gave the file its name and before it took the first one off: a file of two names is not read.
  linkSync(at('crumb'), left('crumb', 'a'))
  old(left('crumb', 'a'))
  writeFileSync(left('crumb', 'b'), 'half')
  writeFileSync(left('spoke', 'c'), 'half')
  old(left('spoke', 'c'))
  expect(brandAt(dir, 'crumb')).toHaveProperty('unreadable')
  expect(layBrand(dir, 'crumb', SPOKE, false)).toEqual({ refused: 'stands' })
  expect(brandAt(dir, 'crumb')).toMatchObject({ written: CRUMB })
  expect(['a', 'b'].map((n) => existsSync(left('crumb', n)))).toEqual([false, true])
  expect(existsSync(left('spoke', 'c'))).toBe(true)
  layBrand(dir, 'spoke', SPOKE, false)
  expect(existsSync(left('spoke', 'c'))).toBe(false)
})

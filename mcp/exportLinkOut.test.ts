import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ArchClient } from '../cli/client'
import { EXPORT_FORMATS, EXPORT_WHATS } from '../server/render'
import type { ExportFormat, ExportWhat } from '../server/render'
import { EXPORT_NOT_THROUGH_A_LINK, EXPORT_NOT_THROUGH_A_LINK_OUT } from './server'
import { KINDS, listed, toolOn } from './testing/breadRound'
import type { Answer, Asks } from './testing/breadRound'

/**
 * export_diagram with a path, where a folder on the way to the file is a link. A link that leads out of the
 * workspace folder, or nowhere, writes nothing, whatever the format; a link that stays inside is written
 * through, and the answer names the file by its real path. The workspace is a bakery's: a folder of this
 * file's own, with a folder beside it that stands for another disk.
 */

let root: string
let workspace: string
/** A folder beside the workspace, with a file of its owner's in it. */
let pantry: string
let call: Asks
const closing: Array<() => Promise<void>> = []

const REFUSED: Answer = { isError: true, blocks: [EXPORT_NOT_THROUGH_A_LINK_OUT] }

/** The tool on a folder; closed with the file. */
async function tool(dir: string, drawsTheRound: boolean): Promise<Asks> {
  const { asks, close } = await toolOn(dir, { drawsTheRound })
  closing.push(close)
  return asks
}

/** The first line of an answer that wrote a file. */
const wrote = (answer: Answer): string => answer.blocks[0].split(String.fromCodePoint(10))[0]

/** The line that names a written file, for a path as it is said. */
const wroteAt = (file: string, format: string): RegExp => new RegExp(`^Wrote ${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(${format}, [^,]+, rendered in Node\\)\\.$`)

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'export-link-out-')))
  workspace = path.join(root, 'bakery')
  pantry = path.join(root, 'pantry')
  await mkdir(path.join(workspace, 'shelf'), { recursive: true })
  await mkdir(pantry)
  await writeFile(path.join(pantry, 'flour.txt'), 'flour')
  // Out of the workspace, out of it by a second link, and to nothing.
  await symlink(pantry, path.join(workspace, 'cellar'))
  await symlink('cellar', path.join(workspace, 'stairs'))
  await symlink(path.join(root, 'no-attic'), path.join(workspace, 'attic'))
  // Inside the workspace, and to the workspace itself.
  await symlink('shelf', path.join(workspace, 'short'))
  await symlink(workspace, path.join(workspace, 'round-trip'))
  call = await tool(workspace, true)
}, 120_000)

afterAll(async () => {
  for (const close of closing) await close()
  await rm(root, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('an export to a path through a link that leads out of the workspace folder', () => {
  it.each(KINDS)('writes nothing, by a relative path and by a whole one: %j', async (kind) => {
    const [before, behind] = [await listed(workspace), await listed(pantry)]
    for (const wanted of ['cellar/loaf', 'cellar/new/loaf', path.join(workspace, 'cellar', 'loaf')]) expect(await call({ ...kind, path: wanted }), wanted).toEqual(REFUSED)
    expect(await listed(pantry)).toEqual(behind)
    expect(await listed(workspace)).toEqual(before)
  })

  it.each(KINDS)('writes nothing through a link to a link that leads out: %j', async (kind) => {
    const behind = await listed(pantry)
    expect(await call({ ...kind, path: 'stairs/loaf' })).toEqual(REFUSED)
    expect(await listed(pantry)).toEqual(behind)
  })

  it.each(KINDS)('writes nothing through a link that leads nowhere, and nothing is made where it leads: %j', async (kind) => {
    expect(await call({ ...kind, path: 'attic/loaf' })).toEqual(REFUSED)
    expect(existsSync(path.join(root, 'no-attic'))).toBe(false)
  })

  it('writes nothing and draws nothing in any format of the tool', { timeout: 120_000 }, async () => {
    const drawn = vi.spyOn(ArchClient.prototype, 'export')
    drawn.mockClear()
    const behind = await listed(pantry)
    const whatOf = (format: ExportFormat): ExportWhat | undefined => (Object.keys(EXPORT_WHATS) as ExportWhat[]).find((what) => EXPORT_WHATS[what].formats.includes(format))
    for (const format of Object.keys(EXPORT_FORMATS) as ExportFormat[]) {
      const answer = await call({ format, what: whatOf(format), path: 'cellar/loaf' })
      // Markdown is refused at every link, in its own sentence.
      expect(answer, format).toEqual(format === 'md' ? { isError: true, blocks: [EXPORT_NOT_THROUGH_A_LINK] } : REFUSED)
    }
    expect(drawn).not.toHaveBeenCalled()
    expect(await listed(pantry)).toEqual(behind)
    drawn.mockRestore()
  })

  it('writes the same file by the whole path of the real folder', async () => {
    expect(await call({ format: 'svg', path: 'cellar/twice' })).toEqual(REFUSED)
    const [real, plain] = [await call({ format: 'svg', path: path.join(pantry, 'twice') }), await call({ format: 'svg', path: 'shelf/twice' })]
    expect(wrote(real)).toMatch(wroteAt(path.join(pantry, 'twice.svg'), 'svg'))
    expect(await readFile(path.join(pantry, 'twice.svg'), 'utf8')).toBe(await readFile(path.join(workspace, 'shelf', 'twice.svg'), 'utf8'))
    expect(plain.isError).toBe(false)
  })
})

describe.skipIf(process.platform === 'win32')('an export to a path through a link that stays inside the workspace folder', () => {
  it.each(KINDS)('is written, and the answer names the real path of the file: %j', async (kind) => {
    const ending = EXPORT_FORMATS[kind.format as ExportFormat].extension
    const answer = await call({ ...kind, path: 'short/tray/loaf' })
    const file = path.join(workspace, 'shelf', 'tray', `loaf.${ending}`)
    expect(wrote(answer)).toMatch(wroteAt(file, String(kind.format)))
    expect(answer.blocks.at(-1)).toBe(await readFile(file, 'utf8'))
  })

  it('names the real path too where the path goes round through the workspace itself', async () => {
    const answer = await call({ format: 'svg', path: 'round-trip/short/round' })
    expect(wrote(answer)).toMatch(wroteAt(path.join(workspace, 'shelf', 'round.svg'), 'svg'))
  })

  it('names the real path where a path that leaves the workspace by its own letters meets a link', async () => {
    await symlink(pantry, path.join(root, 'yard'))
    const answer = await call({ format: 'svg', path: '../yard/crumb' })
    expect(wrote(answer)).toMatch(wroteAt(path.join(pantry, 'crumb.svg'), 'svg'))
    expect(existsSync(path.join(pantry, 'crumb.svg'))).toBe(true)
  })
})

describe.skipIf(process.platform === 'win32')('an export to a path on which no link stands', () => {
  it.each([...KINDS, { format: 'md', what: 'factory' }])('names the file by the letters of its path, and the text of the file is the last part: %j', async (kind) => {
    const ending = EXPORT_FORMATS[kind.format as ExportFormat].extension
    const answer = await call({ ...kind, path: 'shelf/plain/loaf' })
    const file = path.join(workspace, 'shelf', 'plain', `loaf.${ending}`)
    expect(answer.isError).toBe(false)
    expect(wrote(answer)).toMatch(wroteAt(file, String(kind.format)))
    expect(answer.blocks.at(-1)).toBe(await readFile(file, 'utf8'))
  })

  it('names the file by the letters of its path in a workspace that is itself reached through a link', async () => {
    await symlink(workspace, path.join(root, 'by-the-back'))
    const through = await tool(path.join(root, 'by-the-back'), false)
    const answer = await through({ format: 'svg', path: 'shelf/back/loaf' })
    expect(wrote(answer)).toMatch(wroteAt(path.join(root, 'by-the-back', 'shelf', 'back', 'loaf.svg'), 'svg'))
    expect(existsSync(path.join(workspace, 'shelf', 'back', 'loaf.svg'))).toBe(true)
  })
})

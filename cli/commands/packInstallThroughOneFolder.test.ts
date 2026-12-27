import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { foldersOpened, lay, readsEverything, seenUntil, smallFile } from '../../server/packInstall/testing/laid'
import type { Laid } from '../../server/packInstall/testing/laid'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `pack install` of a folder of this computer opens the folder of a pack one time and reads it through that
 * opening from its listing to the write: the pack that the list showed is the pack that is written, whatever
 * stands under the name of its folder meanwhile. Every folder that the command opened is let go when it ends.
 */

const [END] = fileEndsRead('extension')
const picture = (fill: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${fill}"/></svg>`
const shape = (name: string, hint: string): string => JSON.stringify({ name, hint, group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })

/** A pack "Felting" with a shape, a picture and a view. */
const FELTING: { [name: string]: Laid } = {
  [PACK_FILE]: smallFile('Felting', 'shapes', 'icons', 'extensions'),
  shapes: { 'board.json': shape('Board', 'Rolls wet wool flat') },
  icons: { 'needle.svg': picture('#2f6fde') },
  extensions: { [`x-layers${END}`]: JSON.stringify(firings('x-layers', 'Layers')) },
}
/** Another pack under the same names of files, with other words in each: no byte of it may be written. */
const TANNING: { [name: string]: Laid } = {
  [PACK_FILE]: smallFile('Tanning', 'shapes', 'icons', 'extensions'),
  shapes: { 'board.json': shape('Pit', 'Soaks hides in bark') },
  icons: { 'needle.svg': picture('#b3261e') },
  extensions: { [`x-layers${END}`]: JSON.stringify(firings('x-barks', 'Barks')) },
}
const OF_THE_OTHER = /Tanning|Pit|hides|b3261e|barks/i

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'felting-install-once-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A case of its own: the pack "felting", the other pack beside it, and an empty workspace. */
function felting(holds: { [name: string]: Laid } = FELTING): { from: string; other: string; workspace: string } {
  made += 1
  const around = path.join(root, `case-${made}`)
  return { from: lay(path.join(around, 'from', 'felting'), holds), other: lay(path.join(around, 'beside'), TANNING), workspace: lay(path.join(around, 'ws'), {}) }
}

async function installed(words: readonly string[], cwd = root): Promise<{ code: number; said: string }> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(text), err: (text) => said.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd, home: root }
  const code = await run(['pack', 'install', ...words], io)
  return { code, said: said.join('\n') }
}

/** The text of every file under a folder, by its path inside it. */
function writtenIn(folder: string): Record<string, string> {
  const texts: Record<string, string> = {}
  const walk = (inside: string): void => {
    for (const entry of fs.readdirSync(path.join(folder, inside), { withFileTypes: true })) {
      const at = path.join(inside, entry.name)
      if (entry.isDirectory()) walk(at)
      else texts[at] = fs.readFileSync(path.join(folder, at), 'utf8')
    }
  }
  if (fs.existsSync(folder)) walk('')
  return texts
}

/** How many openings this process holds. */
const held = (): number => fs.readdirSync('/proc/self/fd').length

const isSmallFile = (file: string): boolean => path.basename(file) === PACK_FILE

describe(`${NAME.command} pack install of a folder of this computer`, () => {
  it('writes the pack that it listed where another folder is laid under the name of its folder between the list and the write', async () => {
    const { from, other, workspace } = felting()
    let smallFilesOpened = 0
    let done = false
    const { answer } = await seenUntil(
      () => installed([from, '--dir', workspace, '--yes']),
      (file) => {
        if (!file.startsWith(workspace) && isSmallFile(file)) smallFilesOpened += 1
        // The second time that the small file of the pack is opened is the writer's, after the list was said.
        if (smallFilesOpened === 2 && !done) {
          done = true
          fs.renameSync(from, `${from}-first`)
          fs.renameSync(other, from)
        }
      },
    )
    expect(done).toBe(true)
    expect(answer.said).toMatch(/Felting/)
    expect(answer.said).not.toMatch(OF_THE_OTHER)
    expect(answer.code).toBe(EXIT.ok)
    const written = writtenIn(path.join(workspace, 'packs', 'felting'))
    expect(Object.keys(written).filter((file) => !file.startsWith('.')).sort()).toEqual([path.join('icons', 'needle.svg'), path.join('shapes', 'board.json'), PACK_FILE].sort())
    expect(JSON.parse(written[PACK_FILE]).name).toBe('Felting')
    expect(written[path.join('shapes', 'board.json')]).toMatch(/Board/)
    expect(JSON.stringify(writtenIn(path.join(workspace, 'packs')))).not.toMatch(OF_THE_OTHER)
  })

  it('opens the folder of the pack as a folder one time by its name from the list to the last write, and no file and no listing by a path under that name', async () => {
    const { from, workspace } = felting()
    const seen = await seenUntil(() => installed([from, '--dir', workspace, '--yes']))
    expect(seen.answer.code).toBe(EXIT.ok)
    expect(foldersOpened(seen.opened).filter(({ file }) => file === from)).toHaveLength(1)
    expect(seen.opened.filter(({ file }) => file.startsWith(from)).map(({ file }) => file)).toEqual([from])
    expect(seen.listed.filter((file) => file.startsWith(from))).toEqual([])
  })

  it('writes a pack whose folder got one name more between the list and the write, as the list said it', async () => {
    const { from, workspace } = felting()
    let smallFilesOpened = 0
    const { answer } = await seenUntil(
      () => installed([from, '--dir', workspace, '--yes']),
      (file) => {
        if (!file.startsWith(workspace) && isSmallFile(file)) smallFilesOpened += 1
        if (smallFilesOpened === 2 && !fs.existsSync(path.join(from, 'notes.txt'))) fs.writeFileSync(path.join(from, 'notes.txt'), 'a note of the maker')
      },
    )
    expect(answer.code).toBe(EXIT.ok)
    expect(Object.keys(writtenIn(path.join(workspace, 'packs', 'felting'))).filter((file) => !file.startsWith('.'))).toHaveLength(3)
  })

  it.each<[string, (laid: { from: string; workspace: string }) => Promise<{ code: number }>, number]>([
    ['with --dry-run', ({ from, workspace }) => installed([from, '--dir', workspace, '--dry-run']), EXIT.ok],
    ['with --yes', ({ from, workspace }) => installed([from, '--dir', workspace, '--yes']), EXIT.ok],
    ['a second time with --yes, where the pack stands already', async ({ from, workspace }) => (await installed([from, '--dir', workspace, '--yes']), installed([from, '--dir', workspace, '--yes'])), EXIT.ok],
    ['with no --yes where nobody can be asked', ({ from, workspace }) => installed([from, '--dir', workspace]), EXIT.refused],
    ['outside a workspace', ({ from }) => installed([from, '--yes'], path.dirname(from)), EXIT.notFound],
    ['where packs/ of the workspace is a file', ({ from, workspace }) => (fs.writeFileSync(path.join(workspace, 'packs'), 'no folder'), installed([from, '--dir', workspace, '--yes'])), EXIT.refused],
  ])('holds no folder when it ends: %s', async (_road, runs, code) => {
    const laid = felting()
    const before = held()
    const answer = await runs(laid)
    expect(answer.code).toBe(code)
    expect(held()).toBe(before)
  })

  it('holds no folder when it ends: a pack with a fault', async () => {
    const { from, workspace } = felting({ ...FELTING, [PACK_FILE]: '{ no pack' })
    const before = held()
    const answer = await installed([from, '--dir', workspace, '--yes'])
    expect(answer.code).not.toBe(EXIT.ok)
    expect(held()).toBe(before)
  })

  it.skipIf(readsEverything)('holds no folder when it ends: a write that fails', async () => {
    const { from, workspace } = felting()
    fs.mkdirSync(path.join(workspace, 'packs'))
    fs.chmodSync(path.join(workspace, 'packs'), 0o500)
    const before = held()
    const answer = await installed([from, '--dir', workspace, '--yes'])
    fs.chmodSync(path.join(workspace, 'packs'), 0o700)
    expect(answer.code).toBe(EXIT.failed)
    expect(held()).toBe(before)
  })
})

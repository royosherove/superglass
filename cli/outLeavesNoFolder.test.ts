import { mkdir, mkdtemp, readdir, readFile, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { exportReady, EXPORT_READY_MS } from '../server/testing/exportReady'
import { NAME } from '../src/name.mjs'
import { EXIT } from './errors'
import { writeOutput } from './files'
import { arch3d as commandLine } from './host/testing'

/**
 * A writing of an export that is refused before its file is made leaves no folder that it made on the way to
 * its file: by the writer itself and by `export --out`. What the command line says of the failure is what it
 * said before.
 */

const OPS = path.resolve(__dirname, '../skills/superglass/examples/ticket-line.ops.json')

/** A name that no disk takes. */
const TOO_LONG = 'n'.repeat(300)

let root: string
let dir: string
let places = 0

/** A new empty folder for a row. */
async function emptyPlace(): Promise<string> {
  const place = path.join(root, `place-${++places}`)
  await mkdir(place)
  return place
}

const listed = async (folder: string): Promise<string[]> => (await readdir(folder, { recursive: true })).sort()

beforeAll(exportReady, EXPORT_READY_MS)

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'out-leaves-no-folder-')))
  dir = path.join(root, 'diagrams')
  expect((await commandLine(root, ['new', 'Bakery', '--from-ops', OPS, '--dir', dir])).code).toBe(EXIT.ok)
})

describe.skipIf(process.platform === 'win32')('the writer of an export, where the system refuses the file', () => {
  it('hands the refusal on as it came and takes away the two folders that it made', async () => {
    const place = await emptyPlace()
    const file = path.join(place, 'one', 'two', `${TOO_LONG}.md`)
    await expect(writeOutput(file, Buffer.from('bread'))).rejects.toMatchObject({ code: 'ENAMETOOLONG', syscall: 'open', path: file })
    expect(await listed(place)).toEqual([])
  })

  it('takes away the folders that it made until the making itself failed', async () => {
    const place = await emptyPlace()
    await expect(writeOutput(path.join(place, 'one', 'two', TOO_LONG, 'loaf.md'), Buffer.from('bread'))).rejects.toMatchObject({ code: 'ENAMETOOLONG', syscall: 'mkdir' })
    expect(await listed(place)).toEqual([])
  })

  it('never takes away a folder that stood before, empty or not', async () => {
    const place = await emptyPlace()
    await mkdir(path.join(place, 'bare'))
    await writeOutput(path.join(place, 'full', 'loaf.md'), Buffer.from('bread'))
    for (const stood of ['bare', 'full']) await expect(writeOutput(path.join(place, stood, 'new', `${TOO_LONG}.md`), Buffer.from('bread'))).rejects.toMatchObject({ code: 'ENAMETOOLONG' })
    expect(await listed(place)).toEqual(['bare', 'full', path.join('full', 'loaf.md')])
  })

  it('writes the same bytes into folders that it makes, and they stay', async () => {
    const place = await emptyPlace()
    const file = path.join(place, 'one', 'two', 'loaf.md')
    expect(await writeOutput(file, Buffer.from('bread'))).toBe(file)
    expect(await readFile(file, 'utf8')).toBe('bread')
  })
})

describe.skipIf(process.platform === 'win32')('export --out, where the system refuses the file', () => {
  it('says what it said before, ends with the same code, and leaves no folder that it made', async () => {
    const place = await emptyPlace()
    const file = path.join(place, 'one', 'two', `${TOO_LONG}.svg`)
    const refused = await commandLine(root, ['export', 'Bakery', '--format', 'svg', '--out', file, '--dir', dir])
    expect(refused.code).toBe(EXIT.failed)
    expect(refused.err).toBe(`${NAME.command}: ${`ENAMETOOLONG: name too long, open '${file}'`.slice(0, 300)}…`)
    expect(refused.out).toBe('')
    expect(await listed(place)).toEqual([])
  })

  it('writes the file into folders that it makes, as before', async () => {
    const place = await emptyPlace()
    const file = path.join(place, 'one', 'two', 'loaf.svg')
    const written = await commandLine(root, ['export', 'Bakery', '--format', 'svg', '--out', file, '--dir', dir])
    expect(written.code).toBe(EXIT.ok)
    expect(await listed(place)).toEqual(['one', path.join('one', 'two'), path.join('one', 'two', 'loaf.svg')])
  })
})

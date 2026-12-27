import { mkdir, mkdtemp, readdir, readFile, realpath, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { writeOutput } from './files'
import { goneAtTheFile, played, PLAYS, TOO_LONG } from './testing/linkLaid'

/**
 * The writer of an export takes a folder away only where the folder still is where the writing made it. Where
 * another hand lays a link at a folder of the writing, the walk ends there, at whatever moment the link came.
 */

vi.mock('node:fs/promises', async (importOriginal) => (await import('./testing/linkLaid')).withMoments(await importOriginal<typeof import('node:fs/promises')>()))

let root: string
let places = 0

/** A new empty folder for a row. */
async function emptyPlace(): Promise<string> {
  const place = path.join(root, `place-${++places}`)
  await mkdir(place)
  return place
}

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'out-away-no-link-')))
})

describe.skipIf(process.platform === 'win32')('the writer of an export, where a link is laid at a folder that it made', () => {
  it.each(PLAYS)('ends its walk at the link and leaves the place that the link leads to as it was: $moment, at the $where folder, refused $fails', async (play) => {
    const { failed, linkStands, before, after } = await played(await emptyPlace(), play, (_, file) => writeOutput(file, Buffer.from('bread')))
    expect([failed, linkStands]).toEqual([true, true])
    expect(after).toEqual(before)
  })

  it('takes away the folders that it made behind a link that stood before the writing', async () => {
    const place = await emptyPlace()
    await mkdir(path.join(place, 'real'))
    await symlink('real', path.join(place, 'link'))
    for (const refused of [`${TOO_LONG}.md`, path.join(TOO_LONG, 'loaf.md')]) {
      await expect(writeOutput(path.join(place, 'link', 'one', 'two', refused), Buffer.from('bread'))).rejects.toMatchObject({ code: 'ENAMETOOLONG' })
      expect(await readdir(path.join(place, 'real'))).toEqual([])
    }
  })

  it('makes the folders once more and writes, where they are gone at the file', async () => {
    const place = await emptyPlace()
    const file = path.join(place, 'one', 'two', 'loaf.md')
    goneAtTheFile(path.join(place, 'one'), path.join(place, 'aside'))
    expect(await writeOutput(file, Buffer.from('bread'))).toBe(file)
    expect(await readFile(file, 'utf8')).toBe('bread')
  })
})

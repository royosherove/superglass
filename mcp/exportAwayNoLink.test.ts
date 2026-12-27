import { mkdir, mkdtemp, readdir, readFile, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { goneAtTheFile, played, PLAYS, TOO_LONG } from '../cli/testing/linkLaid'
import { writeAnew } from './server'

/**
 * The writer of an export into the tool's own folder takes a folder away only where the folder still is where
 * the writing made it, and lays its file where another writing took the folder of both away meanwhile.
 */

vi.mock('node:fs/promises', async (importOriginal) => (await import('../cli/testing/linkLaid')).withMoments(await importOriginal<typeof import('node:fs/promises')>()))

const BREAD = Buffer.from('bread')

let root: string
let places = 0

/** A new empty folder for a row. */
async function emptyPlace(): Promise<string> {
  const place = path.join(root, `place-${++places}`)
  await mkdir(place)
  return place
}

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'export-away-no-link-')))
})

describe.skipIf(process.platform === 'win32')('the writer into the tool’s own folder, where a link is laid at a folder that it made', () => {
  it.each(PLAYS)('ends its walk at the link and leaves the place that the link leads to as it was: $moment, at the $where folder, refused $fails', async (play) => {
    const { failed, linkStands, before, after } = await played(await emptyPlace(), play, (own, file) => writeAnew(own, file, BREAD))
    expect([failed, linkStands]).toEqual([true, true])
    expect(after).toEqual(before)
  })
})

describe.skipIf(process.platform === 'win32')('the writer into the tool’s own folder, beside a writing that is refused', () => {
  it('lays its file in each of fifty pairs, whichever of the two begins', async () => {
    const own = await emptyPlace()
    let laid = 0
    for (let pair = 0; pair < 50; pair += 1) {
      const shared = path.join(own, `pair-${pair}`)
      const honest = (): Promise<string> => writeAnew(own, path.join(shared, 'loaf.md'), BREAD)
      const refused = (): Promise<string> => writeAnew(own, path.join(shared, `${TOO_LONG}.md`), BREAD)
      const [first, second] = await Promise.allSettled(pair % 2 === 0 ? [honest(), refused()] : [refused(), honest()])
      const written = pair % 2 === 0 ? first : second
      if (written.status === 'fulfilled' && (await readFile(written.value, 'utf8')) === 'bread') laid += 1
    }
    expect(laid).toBe(50)
  })

  it('makes the folders once more and writes, where they are gone at the file', async () => {
    const own = await emptyPlace()
    const file = path.join(own, 'one', 'two', 'loaf.md')
    goneAtTheFile(path.join(own, 'one'), path.join(root, 'aside-once'))
    expect(await writeAnew(own, file, BREAD)).toBe(file)
    expect(await readFile(file, 'utf8')).toBe('bread')
  })

  it('hands the failure on after one second try, and never makes its own folder', async () => {
    const gone = path.join(await emptyPlace(), 'own')
    await expect(writeAnew(gone, path.join(gone, 'tray', 'loaf.md'), BREAD)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readdir(path.dirname(gone))).toEqual([])
  })
})

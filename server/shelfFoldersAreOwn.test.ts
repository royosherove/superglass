import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { kinds, workOf } from '../src/extend/kinds'
import type { ShelfAnswer } from '../src/extend/shelf'
import costs from '../src/extend/view/examples/costs.superglass-ext.json'
import { startServer } from './app'
import { ExtensionShelf } from './extensions'

/**
 * The folders that the shelf of a workspace writes into are folders of the workspace itself: `extensions`, its
 * `.history` and the folder of one id in it. The trade of these rows is a bell foundry.
 */

const ID = 'x-casts-by-bell'
const FILE = `${ID}.superglass-ext.json`
/** A view of the foundry, with a sentence that tells one state from another. */
const casts = (about = 'What each bell took.', id = ID): Record<string, unknown> => ({ ...costs, id, name: `Casts ${id.slice(2, 12)}`, about })
const CANNOT_WRITE = 'This workspace cannot keep extensions: "extensions" in its folder cannot be read or written to. Make it a folder that this server may read and write to, then send this again.'
const CANNOT_READ = `What "extensions" holds under "${ID}" is a link or cannot be read, so nothing was changed. Put the file itself there or move it away, then send this again.`
const linkSaid = (named: string): string => `"${named}" in the workspace is a link, not a real folder, so nothing is kept there.`
const noFolderSaid = (named: string): string => `"${named}" in the workspace is not a folder, so nothing is kept there. Move it away, then send this again.`

/** The three folders, each by its name from the workspace. */
const PLACES = ['extensions', 'extensions/.history', `extensions/.history/${ID}`] as const

let root: string
let made = 0

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'foundry-shelf-'))
  registerBuiltInKinds()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const fresh = (name: string): string => {
  const folder = path.join(root, `${name}-${(made += 1)}`)
  fs.mkdirSync(folder)
  return folder
}

/** Every name under a folder: a link by where it leads, a file by its size and the SHA-256 of its bytes. */
function lies(folder: string): string[] {
  return (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => {
    const at = path.join(folder, name)
    const info = fs.lstatSync(at)
    if (info.isSymbolicLink()) return `${name} -> ${fs.readlinkSync(at)}`
    return info.isFile() ? `${name} ${info.size} ${createHash('sha256').update(fs.readFileSync(at)).digest('hex')}` : `${name}/`
  })
}

const put = (shelf: ExtensionShelf, sent: Record<string, unknown>): ShelfAnswer => shelf.put(sent, 'person', { accept: true })

/** A workspace where the view was added and changed twice, so that both its file and its earlier states are there. */
function foundry(): string {
  const workspace = fresh('workspace')
  const shelf = new ExtensionShelf(workspace)
  for (const about of ['First.', 'Second.', 'Third.']) expect(put(shelf, casts(about))).toMatchObject({ ok: true })
  return workspace
}

/** Puts a link in place of a folder of a workspace: the folder itself moves outside, where the link leads. */
function linked(workspace: string, place: string): string {
  const outside = path.join(fresh('outside'), 'kept')
  const inside = path.join(workspace, place)
  fs.renameSync(inside, outside)
  fs.symlinkSync(outside, inside)
  return outside
}

describe.each(PLACES)('a workspace whose %s is a link to a folder outside it', (place) => {
  it.each<[string, (shelf: ExtensionShelf) => ShelfAnswer]>([
    ['a change', (shelf) => put(shelf, casts('Fourth.'))],
    ['a removal', (shelf) => shelf.remove(ID, 'person')],
    ['a switch', (shelf) => shelf.setState(ID, { on: false }, 'person')],
    ['a switch that has nothing to change', (shelf) => shelf.setState(ID, { on: true }, 'person')],
    ['a put back', (shelf) => shelf.putBack(ID)],
    ['a newer brought back', (shelf) => shelf.putNewer(ID)],
  ])('%s answers one sentence and writes nothing, in the folder outside and in the workspace', (_what, asked) => {
    const workspace = foundry()
    const outside = linked(workspace, place)
    const before = [lies(outside), lies(workspace)]
    expect(asked(new ExtensionShelf(workspace))).toEqual({ ok: false, status: 409, error: linkSaid(place) })
    expect([lies(outside), lies(workspace)]).toEqual(before)
  })

  it('no earlier state is read or taken out through it: nothing is there to put back', () => {
    const workspace = foundry()
    const outside = linked(workspace, place)
    const before = [lies(outside), lies(workspace)]
    const shelf = new ExtensionShelf(workspace)
    expect(shelf.list()).toMatchObject([{ id: ID, extension: { about: 'Third.' }, canPutBack: false, canPutNewer: false }])
    expect(shelf.takenOut()).toEqual([])
    expect(shelf.putBack(ID)).toEqual({ ok: false, status: 409, error: linkSaid(place) })
    expect([lies(outside), lies(workspace)]).toEqual(before)
  })

  it('a link that is laid after the shelf was opened and listed is met at the write', () => {
    const workspace = foundry()
    const shelf = new ExtensionShelf(workspace)
    expect(shelf.list()).toHaveLength(1)
    const outside = linked(workspace, place)
    const before = [lies(outside), lies(workspace)]
    expect(put(shelf, casts('Fourth.'))).toEqual({ ok: false, status: 409, error: linkSaid(place) })
    expect([lies(outside), lies(workspace)]).toEqual(before)
  })

  it('a link to nothing is a link too', () => {
    const workspace = foundry()
    const outside = linked(workspace, place)
    fs.renameSync(outside, `${outside}-gone`)
    expect(put(new ExtensionShelf(workspace), casts('Fourth.'))).toEqual({ ok: false, status: 409, error: linkSaid(place) })
    expect(fs.existsSync(outside)).toBe(false)
  })

  it('the sentence is one line, no longer than that of a folder that cannot be written to', () => {
    expect(linkSaid(place)).toMatch(/^[\x20-\x7e]+$/)
    expect(linkSaid(place).length).toBeLessThanOrEqual(CANNOT_WRITE.length)
  })
})

describe.each<[string, (file: string, outside: string) => void]>([
  ['a link to a file outside', (file, outside) => {
    fs.writeFileSync(path.join(outside, 'theirs.json'), fs.readFileSync(file, 'utf8').replace('Third.', 'Theirs.'))
    fs.renameSync(file, path.join(outside, 'moved.json'))
    fs.symlinkSync(path.join(outside, 'theirs.json'), file)
  }],
  ['a link to nothing', (file, outside) => {
    fs.renameSync(file, path.join(outside, 'moved.json'))
    fs.symlinkSync(path.join(outside, 'not-there.json'), file)
  }],
  ['a file that the server may not read', (file) => fs.chmodSync(file, 0o000)],
])('where the file of an extension is %s', (_what, becomes) => {
  it.each<[string, (shelf: ExtensionShelf) => ShelfAnswer]>([
    ['a change', (shelf) => put(shelf, casts('Fourth.'))],
    ['a removal', (shelf) => shelf.remove(ID, 'person')],
    ['a switch', (shelf) => shelf.setState(ID, { on: false }, 'person')],
    ['a put back', (shelf) => shelf.putBack(ID)],
  ])('%s answers one sentence and changes nothing', (_step, asked) => {
    const [workspace, outside] = [foundry(), fresh('outside')]
    const file = path.join(workspace, 'extensions', FILE)
    becomes(file, outside)
    const names = fs.readdirSync(workspace, { recursive: true })
    const [before, stands] = [lies(outside), fs.lstatSync(file).ino]
    expect(asked(new ExtensionShelf(workspace))).toEqual({ ok: false, status: 409, error: CANNOT_READ })
    expect([lies(outside), fs.lstatSync(file).ino, fs.readdirSync(workspace, { recursive: true })]).toEqual([before, stands, names])
  })
})

it('a new id is refused where the history is a link, though no state of it is kept yet', () => {
  const workspace = foundry()
  const outside = linked(workspace, 'extensions/.history')
  const before = [lies(outside), lies(workspace)]
  expect(put(new ExtensionShelf(workspace), casts('First.', 'x-tuning'))).toEqual({ ok: false, status: 409, error: linkSaid('extensions/.history') })
  expect([lies(outside), lies(workspace)]).toEqual(before)
})

it.each(PLACES)('a plain file in place of %s: the answer names it, whatever is asked, and nothing is written', (place) => {
  const workspace = foundry()
  fs.renameSync(path.join(workspace, place), path.join(fresh('aside'), 'kept'))
  fs.writeFileSync(path.join(workspace, place), 'a file')
  const before = lies(workspace)
  const refused = { ok: false, status: 409, error: place === 'extensions' ? CANNOT_WRITE : noFolderSaid(place) }
  const shelf = new ExtensionShelf(workspace)
  expect([put(shelf, casts('Fourth.')), shelf.setState(ID, { on: false }, 'person'), shelf.remove(ID, 'person'), shelf.putBack(ID), shelf.putNewer(ID)]).toEqual(Array(5).fill(refused))
  expect(lies(workspace)).toEqual(before)
})

describe('a workspace whose own folders are real takes what is put, changed, taken out and put back', () => {
  const takesAll = (workspace: string): void => {
    const shelf = new ExtensionShelf(workspace)
    expect(put(shelf, casts('First.'))).toMatchObject({ ok: true, what: 'accepted' })
    expect(put(shelf, casts('Second.'))).toMatchObject({ ok: true, what: 'changed' })
    expect(shelf.putBack(ID)).toMatchObject({ ok: true, extension: { about: 'First.' } })
    expect(shelf.remove(ID, 'person')).toMatchObject({ ok: true })
    expect(shelf.takenOut().map((one) => one.id)).toEqual([ID])
    expect(shelf.putBack(ID)).toMatchObject({ ok: true, extension: { about: 'First.' } })
  }

  it('with no folder extensions yet', () => {
    takesAll(fresh('bare'))
  })

  it('with a folder extensions and no history yet', () => {
    const workspace = fresh('young')
    fs.mkdirSync(path.join(workspace, 'extensions'))
    takesAll(workspace)
  })

  it('reached through a link to the workspace itself, and through a link above it', () => {
    const real = path.join(fresh('real'), 'workspace')
    fs.mkdirSync(real)
    const around = fresh('links')
    fs.symlinkSync(real, path.join(around, 'workspace'))
    takesAll(path.join(around, 'workspace'))
    fs.symlinkSync(path.dirname(real), path.join(around, 'above'))
    fs.renameSync(path.join(real, 'extensions'), path.join(around, 'old'))
    takesAll(path.join(around, 'above', 'workspace'))
    expect(fs.existsSync(path.join(real, 'extensions', FILE))).toBe(true)
  })
})

it('the routes of a server answer the same sentence with 409, and write nothing outside', async () => {
  const workspace = foundry()
  const appDir = fresh('app')
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>Foundry</title>')
  const outside = linked(workspace, 'extensions')
  const before = lies(outside)
  const running = await startServer({ dir: workspace, port: 0, appDir })
  try {
    const asked = async (method: string, address: string, body?: unknown): Promise<[number, unknown]> => {
      const answer = await fetch(`${running.url}/api/extensions/${address}`, { method, headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': 'cli' }, ...(body !== undefined && { body: JSON.stringify(body) }) })
      return [answer.status, await answer.json()]
    }
    expect(await asked('GET', ID)).toMatchObject([200, { about: 'Third.' }])
    expect(await asked('PUT', `${ID}?accept=1`, casts('Fourth.'))).toEqual([409, { error: linkSaid('extensions') }])
    expect(await asked('DELETE', ID)).toEqual([409, { error: linkSaid('extensions') }])
  } finally {
    await running.close()
  }
  expect(lies(outside)).toEqual(before)
})

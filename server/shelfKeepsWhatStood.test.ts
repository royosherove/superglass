import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { kinds, workOf } from '../src/extend/kinds'
import type { ShelfAnswer } from '../src/extend/shelf'
import costs from '../src/extend/view/examples/costs.superglass-ext.json'
import { TECH } from '../src/name.mjs'
import { startServer } from './app'
import { ExtensionShelf } from './extensions'

/**
 * What stood is kept before a change is written: each way that changes an extension of a workspace either
 * leaves a state to put back, or changes nothing and says so. The trade of these rows is a lighthouse.
 */

/** What happens to a file of the history as it is opened to be written anew, by the row; nothing where it is null. `shut` is the name of a file that cannot be opened to be read, once; `changes` runs once, before the file of an extension is written or taken out. */
const disk = vi.hoisted((): { opens: ((file: string) => void) | null; full: boolean; shut: string | null; changes: (() => void) | null } => ({ opens: null, full: false, shut: null, changes: null }))

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  const beforeChange = (): void => {
    const change = disk.changes
    disk.changes = null
    change?.()
  }
  return {
    ...real,
    rmSync: (...handed: Parameters<typeof real.rmSync>) => {
      beforeChange()
      real.rmSync(...handed)
    },
    openSync: (file: string, ...more: [string]) => {
      if (more[0] === 'wx') disk.opens?.(file)
      else if (disk.shut !== null && file.endsWith(`/${disk.shut}`)) {
        disk.shut = null
        throw Object.assign(new Error('shut for a moment'), { code: 'EACCES' })
      }
      return real.openSync(file, ...more)
    },
    writeFileSync: (file: string | number, ...more: [string]) => {
      if (typeof file !== 'number') beforeChange()
      if (typeof file !== 'number' || !disk.full) return real.writeFileSync(file, ...more)
      real.writeFileSync(file, 'half')
      throw Object.assign(new Error('no space left'), { code: 'ENOSPC' })
    },
  }
})

const ID = 'x-lamps-lit'
const FILE = `extensions/${ID}.superglass-ext.json`
const HISTORY = `extensions/.history/${ID}`
const CANNOT_KEEP = `The state of "${ID}" before this change could not be kept in "extensions/.history", so nothing was changed. Make that a folder that this server may read and write to, or move it out of "extensions", then send this again.`
const tooLarge = (id: string): string => `A file in "extensions/.history/${id}" has so large a number in its name that no state can be kept after it, so nothing was changed. Move that folder out of "extensions/.history", then send this again.`
const CANNOT_WRITE = 'This workspace cannot keep extensions: "extensions" in its folder cannot be read or written to. Make it a folder that this server may read and write to, then send this again.'
const lamps = (about: string, id = ID): Record<string, unknown> => ({ ...costs, id, name: 'Lamps lit', about })
const aboutOf = (shelf: ExtensionShelf): unknown => shelf.read(ID)?.about
const refused = (error: string): ShelfAnswer => ({ ok: false, status: 409, error })

let root: string
let made = 0
/** The folders that a row closed: they are opened again after it. */
const closed: string[] = []

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'lighthouse-shelf-'))
  registerBuiltInKinds()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
})

beforeEach(() => {
  disk.opens = null
  disk.full = false
  disk.shut = null
  disk.changes = null
})

afterEach(() => {
  for (const folder of closed.splice(0)) fs.chmodSync(folder, 0o755)
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const fresh = (name: string): string => {
  const folder = path.join(root, `${name}-${(made += 1)}`)
  fs.mkdirSync(folder)
  return folder
}

const close = (folder: string): void => {
  fs.chmodSync(folder, 0o555)
  closed.push(folder)
}

/** Every name under a folder: a link by where it leads, a file by the SHA-256 of its bytes. */
const lies = (folder: string): string[] =>
  (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => {
    const at = path.join(folder, name)
    const info = fs.lstatSync(at)
    if (info.isSymbolicLink()) return `${name} -> ${fs.readlinkSync(at)}`
    return info.isFile() ? `${name} ${createHash('sha256').update(fs.readFileSync(at)).digest('hex')}` : `${name}/`
  })

/** A workspace where the view was changed twice and put back once: it is on, with a state behind it and one ahead. */
function lighthouse(): string {
  const workspace = fresh('workspace')
  const shelf = new ExtensionShelf(workspace)
  for (const about of ['First.', 'Second.', 'Third.']) expect(shelf.put(lamps(about), 'person', { accept: true })).toMatchObject({ ok: true })
  expect(shelf.putBack(ID)).toMatchObject({ ok: true, extension: { about: 'Second.' } })
  return workspace
}

/** Each way that changes an extension that stands, with the pile that what stood goes to and the way back from it. */
const WAYS: [string, (shelf: ExtensionShelf) => ShelfAnswer, '.json' | '.ahead.json'][] = [
  ['a change', (shelf) => shelf.put(lamps('New.'), 'person', { accept: true }), '.json'],
  ['a switch', (shelf) => shelf.setState(ID, { on: false }, 'person'), '.json'],
  ['a removal', (shelf) => shelf.remove(ID, 'person'), '.json'],
  ['a put back', (shelf) => shelf.putBack(ID), '.ahead.json'],
  ['a newer brought back', (shelf) => shelf.putNewer(ID), '.json'],
]
/** What a way says that finds no state in a history that cannot be listed. */
const NONE_FOUND: Record<string, string> = { 'a put back': `Nothing to put back for "${ID}".`, 'a newer brought back': `Nothing newer to bring back for "${ID}".` }
const wayBack = (shelf: ExtensionShelf, pile: string): ShelfAnswer => (pile === '.json' ? shelf.putBack(ID) : shelf.putNewer(ID))

describe.each(WAYS)('%s of an extension that stands', (way, change, pile) => {
  /** The names of the pile that what stood goes to. */
  const pileIn = (workspace: string): string[] => fs.readdirSync(path.join(workspace, HISTORY)).filter((name) => name.endsWith('.ahead.json') === (pile === '.ahead.json'))

  it('keeps what stood: the way back brings it, word for word', () => {
    const workspace = lighthouse()
    const stood = fs.readFileSync(path.join(workspace, FILE), 'utf8')
    expect(change(new ExtensionShelf(workspace))).toMatchObject({ ok: true })
    expect(wayBack(new ExtensionShelf(workspace), pile)).toMatchObject({ ok: true })
    expect(fs.readFileSync(path.join(workspace, FILE), 'utf8')).toBe(stood)
  })

  it('answers one sentence and changes nothing where the history cannot be written to', () => {
    const workspace = lighthouse()
    close(path.join(workspace, HISTORY))
    const before = lies(workspace)
    const shelf = new ExtensionShelf(workspace)
    const news: unknown[] = []
    shelf.on((one) => news.push(one))
    expect(change(shelf)).toEqual(refused(CANNOT_KEEP))
    expect([lies(workspace), aboutOf(shelf), news]).toEqual([before, 'Second.', []])
  })

  it.each([['extensions', CANNOT_WRITE], ['extensions/.history', CANNOT_KEEP], [HISTORY, CANNOT_KEEP]])('says that a folder must be read too, where %s can be written to and not listed', (place, said) => {
    const workspace = lighthouse()
    const before = lies(workspace)
    fs.chmodSync(path.join(workspace, place), 0o333)
    closed.push(path.join(workspace, place))
    const answer = change(new ExtensionShelf(workspace))
    fs.chmodSync(path.join(workspace, place), 0o755)
    expect(answer).toEqual(refused(place === 'extensions' ? said : (NONE_FOUND[way] ?? said)))
    expect(lies(workspace)).toEqual(before)
  })

  it('answers the same where the disk is full: no half of a state is left', () => {
    const workspace = lighthouse()
    const before = lies(workspace)
    disk.full = true
    expect(change(new ExtensionShelf(workspace))).toEqual(refused(CANNOT_KEEP))
    expect(lies(workspace)).toEqual(before)
  })

  it('leaves the history as it was where the file itself cannot be written', () => {
    const workspace = lighthouse()
    close(path.join(workspace, 'extensions'))
    const before = lies(workspace)
    expect(change(new ExtensionShelf(workspace))).toEqual(refused(CANNOT_WRITE))
    expect(lies(workspace)).toEqual(before)
  })

  it('takes back the very copy that it laid where the file itself cannot be written, and leaves a state that another program laid after it', () => {
    const workspace = lighthouse()
    const before = lies(workspace)
    const others = fs.readFileSync(path.join(workspace, FILE), 'utf8').replace('Second.', 'Of another program.')
    let laid = ''
    disk.changes = () => {
      laid = path.join(workspace, HISTORY, `${String(Number.parseInt(pileIn(workspace).sort().at(-1) ?? '', 10) + 1).padStart(15, '0')}${pile}`)
      fs.writeFileSync(laid, others)
      close(path.join(workspace, 'extensions'))
      throw Object.assign(new Error('no more'), { code: 'EACCES' })
    }
    expect(change(new ExtensionShelf(workspace))).toEqual(refused(CANNOT_WRITE))
    expect(fs.readFileSync(laid, 'utf8')).toBe(others)
    fs.renameSync(laid, path.join(root, `laid-${made}`))
    expect(lies(workspace)).toEqual(before)
  })

  it.each([
    ['a file lies there', true],
    ['none lies there', false],
  ])('keeps it in a file of its own, and nothing outside the workspace moves: %s', (_to, there) => {
    const [workspace, outside] = [lighthouse(), fresh('outside')]
    if (there) fs.writeFileSync(path.join(outside, 'log.txt'), 'Fog since dawn.')
    fs.writeFileSync(path.join(workspace, HISTORY, `999999999999999${pile}`), '{}')
    fs.symlinkSync(path.join(outside, 'log.txt'), path.join(workspace, HISTORY, `1000000000000000${pile}`))
    const before = lies(outside)
    const stood = fs.readFileSync(path.join(workspace, FILE), 'utf8')
    expect(change(new ExtensionShelf(workspace))).toMatchObject({ ok: true })
    expect(lies(outside)).toEqual(before)
    expect(wayBack(new ExtensionShelf(workspace), pile)).toMatchObject({ ok: true })
    expect([fs.readFileSync(path.join(workspace, FILE), 'utf8'), lies(outside)]).toEqual([stood, before])
  })

  it('takes the next free name where one is laid in the same moment, and leaves that one as it is', () => {
    const [workspace, outside] = [lighthouse(), fresh('outside')]
    const laid: string[] = []
    disk.opens = (file) => {
      if (laid.length === 7) return
      laid.push(path.basename(file))
      fs.symlinkSync(path.join(outside, 'log.txt'), file)
    }
    expect(change(new ExtensionShelf(workspace))).toMatchObject({ ok: true })
    disk.opens = null
    expect([laid.length, fs.readdirSync(outside)]).toEqual([7, []])
    expect(pileIn(workspace)).toEqual(expect.arrayContaining(laid.slice(-1)))
    expect(wayBack(new ExtensionShelf(workspace), pile)).toMatchObject({ ok: true })
    expect(aboutOf(new ExtensionShelf(workspace))).toBe('Second.')
  })

  it('changes nothing where eight names in a row are taken so', () => {
    const [workspace, outside] = [lighthouse(), fresh('outside')]
    let tried = 0
    disk.opens = (file) => {
      tried += 1
      fs.symlinkSync(path.join(outside, 'log.txt'), file)
    }
    const stood = fs.readFileSync(path.join(workspace, FILE), 'utf8')
    expect(change(new ExtensionShelf(workspace))).toEqual(refused(CANNOT_KEEP))
    expect([tried, fs.readdirSync(outside), fs.readFileSync(path.join(workspace, FILE), 'utf8')]).toEqual([8, [], stood])
  })

  it('changes nothing where the history holds the last number that a name can have', () => {
    const workspace = lighthouse()
    fs.writeFileSync(path.join(workspace, HISTORY, `${Number.MAX_SAFE_INTEGER}${pile}`), '{}')
    const before = lies(workspace)
    expect(change(new ExtensionShelf(workspace))).toEqual(refused(tooLarge(ID)))
    expect(lies(workspace)).toEqual(before)
  })
})

describe.each(WAYS)('%s that meets another change of the file', (_way, change, pile) => {
  const CHANGED = `The file of "${ID}" in "extensions" was changed by something else in the same moment, so nothing was changed here. Send this again.`
  /** The states on the pile that what stood goes to, oldest first, by what each says. */
  const pileSays = (workspace: string): unknown[] =>
    fs.readdirSync(path.join(workspace, HISTORY)).filter((name) => name.endsWith('.ahead.json') === (pile === '.ahead.json')).sort().map((name) => (JSON.parse(fs.readFileSync(path.join(workspace, HISTORY, name), 'utf8')) as { about: string }).about)
  /** Does something once, right before the next copy of what stood is laid: the step that lays it has read the file by then. */
  const beforeTheCopy = (act: () => void): void => {
    disk.opens = () => {
      disk.opens = null
      act()
    }
  }
  const byAnEditor = (workspace: string) => (): void => {
    const file = path.join(workspace, FILE)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Second.', 'By an editor, right now.'))
  }

  // The clock stands, so the copy that is laid second has the later name.
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }))
  afterEach(() => vi.useRealTimers())

  it('leaves the piles as the same step of another program laid them where it is refused: what stood is kept once', () => {
    const workspace = lighthouse()
    let after: string[] = []
    beforeTheCopy(() => {
      expect(change(new ExtensionShelf(workspace))).toMatchObject({ ok: true })
      after = lies(workspace)
    })
    expect(change(new ExtensionShelf(workspace))).toEqual(refused(CHANGED))
    expect(pileSays(workspace).filter((about) => about === 'Second.')).toHaveLength(1)
    expect(lies(workspace)).toEqual(after)
  })

  it('keeps one copy of what an editor wrote over where it and the same step of another program are refused', () => {
    const workspace = lighthouse()
    beforeTheCopy(() => {
      beforeTheCopy(byAnEditor(workspace))
      expect(change(new ExtensionShelf(workspace))).toEqual(refused(CHANGED))
    })
    expect(change(new ExtensionShelf(workspace))).toEqual(refused(CHANGED))
    expect(pileSays(workspace).filter((about) => about === 'Second.')).toHaveLength(1)
  })

  it('keeps what an editor wrote over too where a second file of the view appeared by then', () => {
    const workspace = lighthouse()
    const second = `${ID}${TECH.extension.read.find((end) => end !== TECH.extension.written)}`
    beforeTheCopy(() => {
      byAnEditor(workspace)()
      fs.copyFileSync(path.join(workspace, FILE), path.join(workspace, 'extensions', second))
    })
    const answer = change(new ExtensionShelf(workspace))
    expect(answer).toMatchObject({ ok: false, status: 409 })
    expect((answer as { error: string }).error).toMatch(new RegExp(`^"${ID}" has 2 files in the workspace's folder "extensions", `))
    expect(pileSays(workspace)).toContain('Second.')
    expect(fs.readFileSync(path.join(workspace, FILE), 'utf8')).toContain('By an editor, right now.')
  })
})

describe.each([
  ['put back', '.json', (shelf: ExtensionShelf) => shelf.putBack(ID), NONE_FOUND['a put back']],
  ['brought back', '.ahead.json', (shelf: ExtensionShelf) => shelf.putNewer(ID), NONE_FOUND['a newer brought back']],
] as const)('a state to be %s', (_what, pile, step, nothing) => {
  /** The files of the pile, the newest first. */
  const pileOf = (workspace: string): string[] => fs.readdirSync(path.join(workspace, HISTORY)).filter((name) => name.endsWith('.ahead.json') === (pile === '.ahead.json')).sort().reverse().map((name) => path.join(workspace, HISTORY, name))

  it('stays where its file cannot be read now, and comes back once it can be', () => {
    const workspace = lighthouse()
    const [kept] = pileOf(workspace)
    fs.chmodSync(kept, 0o000)
    expect(step(new ExtensionShelf(workspace))).toEqual(refused(nothing))
    expect(pileOf(workspace)).toEqual([kept])
    fs.chmodSync(kept, 0o644)
    expect(step(new ExtensionShelf(workspace))).toMatchObject({ ok: true, extension: { about: pile === '.json' ? 'First.' : 'Third.' } })
  })

  it('stays too where the one before it is taken in its place', () => {
    const workspace = lighthouse()
    const [older] = pileOf(workspace)
    const newer = path.join(workspace, HISTORY, `${String(Number.parseInt(path.basename(older), 10) + 1).padStart(15, '0')}${pile}`)
    fs.copyFileSync(older, newer)
    fs.chmodSync(newer, 0o000)
    expect(step(new ExtensionShelf(workspace))).toMatchObject({ ok: true })
    expect(pileOf(workspace)).toEqual([newer])
  })

  it('stays where its file could not be read for one moment and the one before it came back', () => {
    const workspace = lighthouse()
    const [older] = pileOf(workspace)
    const newer = path.join(workspace, HISTORY, `${String(Number.parseInt(path.basename(older), 10) + 1).padStart(15, '0')}${pile}`)
    fs.copyFileSync(older, newer)
    fs.writeFileSync(newer, fs.readFileSync(newer, 'utf8').replace(/(First|Third)\./, 'Shut for a moment.'))
    disk.shut = path.basename(newer)
    expect(step(new ExtensionShelf(workspace))).toMatchObject({ ok: true, extension: { about: pile === '.json' ? 'First.' : 'Third.' } })
    expect([disk.shut, pileOf(workspace)]).toEqual([null, [newer]])
    expect(step(new ExtensionShelf(workspace))).toMatchObject({ ok: true, extension: { about: 'Shut for a moment.' } })
  })

  it('stays where nothing could be read for one moment: the same step brings it back when it is asked again', () => {
    const workspace = lighthouse()
    const [kept] = pileOf(workspace)
    disk.shut = path.basename(kept)
    expect(step(new ExtensionShelf(workspace))).toEqual(refused(nothing))
    expect([disk.shut, pileOf(workspace)]).toEqual([null, [kept]])
    expect(step(new ExtensionShelf(workspace))).toMatchObject({ ok: true, extension: { about: pile === '.json' ? 'First.' : 'Third.' } })
  })

  it('goes with those above it that were read and are none', () => {
    const workspace = lighthouse()
    const [older] = pileOf(workspace)
    fs.writeFileSync(path.join(workspace, HISTORY, `${String(Number.parseInt(path.basename(older), 10) + 1).padStart(15, '0')}${pile}`), '{}')
    expect(step(new ExtensionShelf(workspace))).toMatchObject({ ok: true, extension: { about: pile === '.json' ? 'First.' : 'Third.' } })
    expect(pileOf(workspace)).toEqual([])
  })

  it('goes where it was read and is none: the way is not shown as open', () => {
    const workspace = lighthouse()
    fs.writeFileSync(pileOf(workspace)[0], '{}')
    const shelf = new ExtensionShelf(workspace)
    expect(step(shelf)).toEqual(refused(nothing))
    expect(pileOf(workspace)).toEqual([])
  })
})

it('where the history cannot be written to, a new id is added, and an offer is added', () => {
  const workspace = lighthouse()
  expect(new ExtensionShelf(workspace).put(lamps('Offered.', 'x-fog-horns'), 'agent')).toMatchObject({ ok: true, what: 'offered' })
  close(path.join(workspace, 'extensions/.history'))
  const shelf = new ExtensionShelf(workspace)
  expect(shelf.put(lamps('New.', 'x-keepers'), 'person', { accept: true })).toMatchObject({ ok: true, what: 'accepted' })
  expect(shelf.setState('x-fog-horns', { accepted: true }, 'person')).toMatchObject({ ok: true, what: 'accepted' })
})

it('the oldest state goes only once the change is done', () => {
  const workspace = fresh('workspace')
  const shelf = new ExtensionShelf(workspace)
  for (let at = 0; at < 11; at += 1) shelf.put(lamps(`State ${at}.`), 'person', { accept: true })
  const before = lies(workspace)
  close(path.join(workspace, 'extensions'))
  expect(shelf.put(lamps('One more.'), 'person')).toEqual(refused(CANNOT_WRITE))
  expect(lies(workspace)).toEqual(before)
  expect(fs.readdirSync(path.join(workspace, HISTORY))).toHaveLength(10)
})

it('the routes of a server answer the sentence with 409, and nothing is changed', async () => {
  const [workspace, appDir] = [lighthouse(), fresh('app')]
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>Lighthouse</title>')
  const running = await startServer({ dir: workspace, port: 0, appDir })
  try {
    close(path.join(workspace, HISTORY))
    const before = lies(path.join(workspace, 'extensions'))
    const asked = async (method: string, address: string, body?: unknown): Promise<[number, unknown]> => {
      const answer = await fetch(`${running.url}/api/extensions/${ID}${address}`, { method, headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': 'cli' }, ...(body !== undefined && { body: JSON.stringify(body) }) })
      return [answer.status, await answer.json()]
    }
    const said = [409, { error: CANNOT_KEEP }]
    expect(await asked('PUT', '?accept=1', lamps('New.'))).toEqual(said)
    expect(await asked('POST', '/state', { on: false })).toEqual(said)
    expect(await asked('DELETE', '')).toEqual(said)
    expect(await asked('POST', '/undo')).toEqual(said)
    expect(await asked('POST', '/redo')).toEqual(said)
    expect(lies(path.join(workspace, 'extensions'))).toEqual(before)
  } finally {
    await running.close()
  }
})

describe('a removal in a workspace whose history holds ten ids of a later time', () => {
  const taken = ['x-lamps-lit', 'x-fog-horn']

  it.each(['999999999999999', '001999999999999', String(Date.now() + 86_400_000).padStart(15, '0')])('keeps each view that is taken out, one after the other (%s)', (number) => {
    const workspace = fresh('workspace')
    for (let n = 0; n < 10; n += 1) {
      const pile = path.join(workspace, `extensions/.history/x-old-${n}`)
      fs.mkdirSync(pile, { recursive: true })
      fs.writeFileSync(path.join(pile, `${number}.json`), '{}')
    }
    const shelf = new ExtensionShelf(workspace)
    for (const id of taken) expect(shelf.put(lamps('Mine.', id), 'person', { accept: true })).toMatchObject({ ok: true })
    for (const id of taken) expect(shelf.remove(id, 'person')).toMatchObject({ ok: true })
    for (const id of taken) expect(shelf.putBack(id)).toMatchObject({ ok: true, extension: { id, about: 'Mine.' } })
  })

  it('still switches one off where another id has the last number that a name can have; only a removal is refused', () => {
    const workspace = fresh('workspace')
    const shelf = new ExtensionShelf(workspace)
    expect(shelf.put(lamps('Mine.'), 'person', { accept: true })).toMatchObject({ ok: true })
    const pile = path.join(workspace, 'extensions/.history/x-old')
    fs.mkdirSync(pile, { recursive: true })
    fs.writeFileSync(path.join(pile, `${Number.MAX_SAFE_INTEGER}.json`), '{}')
    expect(shelf.setState(ID, { on: false }, 'person')).toMatchObject({ ok: true })
    expect(shelf.remove(ID, 'person')).toEqual(refused(tooLarge('x-old')))
    expect(aboutOf(shelf)).toBe('Mine.')
  })

  it('names the folder with the number that is too large after a change of that view too, and goes on in the same process once the folder is moved out', () => {
    const workspace = fresh('workspace')
    const shelf = new ExtensionShelf(workspace)
    const [large, other] = ['x-old-lens', 'x-lens-hood']
    for (const id of [large, other]) expect(shelf.put(lamps('Mine.', id), 'person', { accept: true })).toMatchObject({ ok: true })
    const pile = path.join(workspace, 'extensions/.history', large)
    fs.mkdirSync(pile, { recursive: true })
    fs.writeFileSync(path.join(pile, `${Number.MAX_SAFE_INTEGER - 1}.json`), '{}')
    expect(shelf.setState(large, { on: false }, 'person')).toMatchObject({ ok: true })

    expect(shelf.setState(other, { on: false }, 'person')).toEqual(refused(tooLarge(large)))
    expect(shelf.remove(other, 'person')).toEqual(refused(tooLarge(large)))
    fs.renameSync(pile, path.join(workspace, 'moved-out'))
    expect(shelf.remove(other, 'person')).toMatchObject({ ok: true })
    expect(shelf.putBack(other)).toMatchObject({ ok: true, extension: { id: other, about: 'Mine.' } })
  })
})

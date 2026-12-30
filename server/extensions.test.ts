import { copyFile, mkdir, mkdtemp, readdir, readFile, rename, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { accept, add, forgetExtensions, heardFromWorkspace, keptForThePageOnly, list, offer, onNews, putBack, putNewer, readAgain, setOn, takeListing, takeOut } from '../src/extend/client'
import { kinds } from '../src/extend/kinds'
import { known, knownById, onKnownChanged, takenOut } from '../src/extend/known'
import { ONLY_THE_PERSON, shelfFull } from '../src/extend/shelf'
import type { News } from '../src/extend/shelf'
import { forgetTaking, registerTaker, takenIds } from '../src/extend/taking'
import { askWorkspace, holdsNothing } from '../src/extend/workspace'
import costs from '../src/extend/view/examples/costs.superglass-ext.json'
import { TECH } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'
import { openExtensionShelf } from './extensions'
import { SLOW_RUNNER } from './testing/slowRunner'

/**
 * The workspace's shelf of extensions, end to end: a server on a free port against a throwaway workspace, driven
 * over HTTP as a tool, the command line and a tab drive it, and the folder `extensions/` looked at after each.
 */

let root: string
let dir: string
let folder: string
let running: RunningServer
let base: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-extensions-'))
  dir = path.join(root, 'diagrams')
  folder = path.join(dir, 'extensions')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  running = await startServer({ dir, port: 0, appDir })
  base = running.url
  await running.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(folder, { recursive: true, force: true })
})

interface Answer {
  status: number
  body: any
}

async function call(method: string, pathname: string, body?: unknown, label?: string): Promise<Answer> {
  const response = await fetch(base + pathname, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(label === undefined ? {} : { 'X-Superglass-Client': label }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

/** The shipped example under another id and name, with a sentence of its own to tell two states apart. */
function view(id = 'x-costs', name = 'Costs', about = 'What each shape costs in a run.'): Record<string, unknown> {
  return { ...costs, id, name, about }
}

const fileOf = (id: string): string => path.join(folder, `${id}.superglass-ext.json`)
const kept = async (id: string): Promise<any> => JSON.parse(await readFile(fileOf(id), 'utf8'))
const names = async (of: string): Promise<string[]> => (await readdir(of).catch(() => [])).sort()

/** A stream of server-sent events, read one at a time. */
async function listen(pathname: string) {
  const stop = new AbortController()
  const response = await fetch(base + pathname, { signal: stop.signal })
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const next = async (): Promise<{ event: string; data: any }> => {
    for (;;) {
      const end = buffer.indexOf('\n\n')
      if (end >= 0) {
        const block = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const event = /^event: (.*)$/m.exec(block)?.[1]
        const data = /^data: (.*)$/m.exec(block)?.[1]
        if (event && data) return { event, data: JSON.parse(data) }
        continue
      }
      const { done, value } = await reader.read()
      if (done) throw new Error('the event stream ended')
      buffer += decoder.decode(value, { stream: true })
    }
  }
  return { next, close: () => stop.abort() }
}

describe('GET /api/extensions', () => {
  it('lists the kinds this server reads, what the app ships, and a shelf with nothing on it', async () => {
    const { status, body } = await call('GET', '/api/extensions')
    expect(status).toBe(200)
    expect(Object.keys(body)).toEqual(['kinds', 'builtIn', 'extensions', 'takenOut'])
    expect(body.kinds).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'view', name: 'View', plural: 'Views', contract: 1 })]))
    expect(body.kinds.map((kind: { id: string }) => kind.id)).toEqual(kinds().map((row) => row.id))
    expect(Object.keys(body.kinds[0])).toEqual(['id', 'name', 'plural', 'contract', 'about', 'ask'])
    expect(body.builtIn.map((member: { kind: string; id: string }) => `${member.kind} ${member.id}`)).toEqual(expect.arrayContaining(['view build', 'view story', 'view simulate', 'view observe', 'view bottleneck']))
    expect(body.extensions).toEqual([])
    expect(body.takenOut).toEqual([])
    // Asking makes no folder: `open-factory` and `packs` are the server's own, made when it started.
    expect(await names(dir)).toEqual(['flow.superglass.json', 'open-factory', 'packs'])
  })

  it('lists each extension with who made it and when, whether it is added and on, which ways are open, and a mark of what is kept', async () => {
    await call('PUT', '/api/extensions/x-costs', view(), 'mcp')
    await call('PUT', '/api/extensions/x-mine?accept=1', view('x-mine', 'Mine'), 'cli')
    await call('PUT', '/api/extensions/x-mine', view('x-mine', 'Mine', 'Changed.'), 'cli')
    const { body } = await call('GET', '/api/extensions')
    expect(body.extensions).toEqual([
      { id: 'x-costs', kind: 'view', name: 'Costs', about: 'What each shape costs in a run.', by: 'agent', made: expect.any(String), changed: expect.any(String), accepted: false, on: true, canPutBack: false, canPutNewer: false, mark: expect.stringMatching(/^[\w-]{16}$/) },
      { id: 'x-mine', kind: 'view', name: 'Mine', about: 'Changed.', by: 'person', made: expect.any(String), changed: expect.any(String), accepted: true, on: true, canPutBack: true, canPutNewer: false, mark: expect.stringMatching(/^[\w-]{16}$/) },
    ])
    // The mark moves with what is kept, and with nothing else: a second list says the same.
    const again = (await call('GET', '/api/extensions')).body.extensions
    expect(again.map((row: { mark: string }) => row.mark)).toEqual(body.extensions.map((row: { mark: string }) => row.mark))
    await call('POST', '/api/extensions/x-mine/state', { on: false })
    const after = (await call('GET', '/api/extensions')).body.extensions
    expect(after[0].mark).toBe(body.extensions[0].mark)
    expect(after[1].mark).not.toBe(body.extensions[1].mark)
  })
})

describe('GET /api/extensions?whole=', () => {
  it('carries the named extensions as kept in the same answer as their list, and none that is not there', async () => {
    await call('PUT', '/api/extensions/x-costs', view(), 'mcp')
    await call('PUT', '/api/extensions/x-mine?accept=1', view('x-mine', 'Mine'), 'cli')
    const { body } = await call('GET', '/api/extensions?whole=x-mine,x-gone,../agent')
    expect(body.extensions.map((row: { id: string }) => row.id)).toEqual(['x-costs', 'x-mine'])
    expect(body.whole).toEqual({ 'x-mine': await kept('x-mine') })
    expect((await call('GET', '/api/extensions')).body).not.toHaveProperty('whole')
  })
})

describe('PUT /api/extensions/:id', () => {
  it('keeps a new one as offered and stamps it itself, whatever the body said; the file is under its id in extensions/', async () => {
    const before = Date.now()
    const sent = { ...view(), by: 'person', accepted: true, on: false, made: '2001-01-01T00:00:00Z', changed: '2001-01-01T00:00:00Z', remembered: ['planted'] }
    const { status, body } = await call('PUT', '/api/extensions/x-costs', sent, 'mcp')
    expect(status).toBe(200)
    expect(body).toMatchObject({ ok: true, id: 'x-costs', what: 'offered', extension: { id: 'x-costs', kind: 'view', name: 'Costs', by: 'agent', accepted: false, on: true }, notes: [] })
    const file = await kept('x-costs')
    expect(file).toEqual(body.extension)
    expect(Object.keys(file)).toEqual(['format', 'version', 'id', 'kind', 'contract', 'name', 'about', 'by', 'made', 'changed', 'accepted', 'on', 'content'])
    expect(Date.parse(file.made)).toBeGreaterThanOrEqual(before - 1000)
    expect(file.changed).toBe(file.made)
    // Nothing was written anywhere else in the workspace: `open-factory` and `packs` are there from the server's start.
    expect(await names(dir)).toEqual(['extensions', 'flow.superglass.json', 'open-factory', 'packs'])
    expect(await names(folder)).toEqual(['x-costs.superglass-ext.json'])
  })

  it('keeps a new one as offered with no label too, as a person\'s', async () => {
    const { body } = await call('PUT', '/api/extensions/x-costs', view())
    expect(body).toMatchObject({ ok: true, what: 'offered', extension: { by: 'person', accepted: false } })
  })

  it('adds at once with ?accept=1 for a person, and refuses that from the label mcp', async () => {
    expect(await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'mcp')).toEqual({ status: 403, body: { error: ONLY_THE_PERSON } })
    expect(await names(folder)).toEqual([])
    const added = await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')
    expect(added.body).toMatchObject({ ok: true, what: 'accepted', extension: { by: 'person', accepted: true, on: true } })
    // An offer that a person then sends with ?accept=1 is added.
    await call('PUT', '/api/extensions/x-offer', view('x-offer', 'Offer'), 'mcp')
    expect((await call('PUT', '/api/extensions/x-offer?accept=1', view('x-offer', 'Offer'), 'cli')).body).toMatchObject({ what: 'accepted', extension: { accepted: true } })
  })

  it('a put on an id that is there is a change: it keeps accepted, on and when it was made, and what the file held goes to .history', async () => {
    const first = (await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')).body.extension
    await call('POST', '/api/extensions/x-costs/state', { on: false })
    const changed = await call('PUT', '/api/extensions/x-costs', { ...view('x-costs', 'Costs', 'With tokens.'), accepted: false, on: true }, 'mcp')
    expect(changed.body).toMatchObject({ ok: true, what: 'changed', extension: { about: 'With tokens.', by: 'agent', accepted: true, on: false, made: first.made } })
    const states = await names(path.join(folder, '.history', 'x-costs'))
    expect(states).toHaveLength(2)
    const earlier = JSON.parse(await readFile(path.join(folder, '.history', 'x-costs', states[1]), 'utf8'))
    expect(earlier).toMatchObject({ about: 'What each shape costs in a run.', by: 'person', accepted: true, on: false })
    // A change to an offer is an offer again.
    await call('PUT', '/api/extensions/x-offer', view('x-offer', 'Offer'), 'mcp')
    expect((await call('PUT', '/api/extensions/x-offer', view('x-offer', 'Offer', 'Again.'), 'mcp')).body).toMatchObject({ what: 'offered', extension: { accepted: false } })
  })

  it('refuses what does not pass the door with every fault, and writes nothing', async () => {
    const { status, body } = await call('PUT', '/api/extensions/x-costs', { ...view(), name: '', contract: 9, content: { ...costs.content, icon: 'nope' } }, 'mcp')
    expect(status).toBe(422)
    expect(body.error).toBe(`This extension was not taken: it has ${body.problems.length} faults.`)
    expect(body.problems.length).toBeGreaterThanOrEqual(3)
    expect(body.problems[0]).toBe('"x-costs" was written for contract 9 of views; this app reads contract 1.')
    expect(body.problems[1]).toBe('"name" must be its name, a text of 1 to 24 characters; it has 0.')
    expect(await names(folder)).toEqual([])
  })

  it('refuses what is longer than its kind may be with 413 and the sentence of its length', async () => {
    const { status, body } = await call('PUT', '/api/extensions/x-costs', { ...view(), content: { ...costs.content, hint: 'w'.repeat(20_000) } }, 'mcp')
    expect(status).toBe(413)
    expect(body.problems).toHaveLength(1)
    expect(body.problems[0]).toMatch(/^This view is 2\d,\d{3} characters long; 20,000 is the most one may be\.$/)
    expect(await names(folder)).toEqual([])
  })

  it('takes no name from a request: an id that would climb out of the folder is refused by its form, and agent.json is never written', async () => {
    const climbing = await call('PUT', `/api/extensions/${encodeURIComponent('../agent')}`, { ...view(), id: '../agent' }, 'mcp')
    expect(climbing.status).toBe(422)
    expect(climbing.body.problems).toEqual(['"id" must begin with "x-" and go on with lower-case letters, digits and hyphens, 32 characters at most in all (like "x-costs"); it is "../agent".'])
    // With no usable id the door says every fault at once, whatever the address.
    const unnamed = await call('PUT', '/api/extensions/x-unnamed', { ...view(), id: 7, name: '' }, 'mcp')
    expect(unnamed.status).toBe(422)
    expect(unnamed.body.problems).toHaveLength(2)
    // An extension is kept under its own id, never under the address's.
    const elsewhere = await call('PUT', '/api/extensions/x-other', view(), 'mcp')
    expect(elsewhere).toEqual({
      status: 422,
      body: { error: 'This extension was not taken: it has 1 fault.', problems: ['The address names "x-other" and the extension says "x-costs": send it to its own id.'] },
    })
    for (const id of ['../agent', 'agent', 'x-Costs', '.history']) {
      const address = `/api/extensions/${encodeURIComponent(id)}`
      expect((await call('GET', address)).status, id).toBe(404)
      expect((await call('DELETE', address)).status, id).toBe(404)
      expect((await call('POST', `${address}/state`, { on: false })).status, id).toBe(404)
      expect((await call('POST', `${address}/undo`)).status, id).toBe(409)
    }
    expect(await names(dir)).toEqual(['flow.superglass.json', 'open-factory', 'packs'])
  })

  it('tries without keeping: the kind\'s sentence for the card and, on a diagram, what it would show', async () => {
    const tried = await call('PUT', '/api/extensions/x-costs?try=1', view(), 'mcp')
    expect(tried).toEqual({ status: 200, body: { ok: true, id: 'x-costs', says: 'It adds a tab beside Bottleneck. It reads your run and changes nothing in your drawing.', notes: [] } })
    const shown = await call('PUT', '/api/extensions/x-costs?try=1&diagram=flow', view(), 'mcp')
    expect(shown.status).toBe(200)
    expect(shown.body.shows.length).toBeGreaterThan(0)
    expect(shown.body.shows.every((line: unknown) => typeof line === 'string')).toBe(true)
    expect((await call('PUT', '/api/extensions/x-costs?try=1&diagram=nope', view(), 'mcp')).body).toEqual({ error: 'There is no diagram called "nope" in the workspace.', missing: 'nope' })
    const faulty = await call('PUT', '/api/extensions/x-unnamed?try=1', { ...view(), id: 'costs' }, 'mcp')
    expect(faulty.status).toBe(422)
    expect(faulty.body.problems).toHaveLength(1)
    expect(await names(folder)).toEqual([])
  })

  /** A kind that holds half of a pair, a soft hyphen, a word joiner and a tag letter, made from their numbers, and its fault as it is said. */
  const UNSEEN_KIND = `x-a${String.fromCharCode(0xd800, 0xad, 0x2060)}${String.fromCodePoint(0xe0041)}`
  const UNSEEN_FAULT = '"kind" must be a kind this app reads (view, icons, rule); it is "x-a\\ud800\\u00ad\\u2060\\udb40\\udc41".'

  it('refuses what does not pass with the marks of its fault that are not seen written out, asked to keep and asked to try', async () => {
    const faulty = { ...view(), kind: UNSEEN_KIND }
    const refusal = { status: 422, body: { error: 'This extension was not taken: it has 1 fault.', problems: [UNSEEN_FAULT] } }
    expect(await call('PUT', '/api/extensions/x-costs', faulty, 'mcp')).toEqual(refusal)
    expect(await call('PUT', '/api/extensions/x-costs?try=1', faulty, 'mcp')).toEqual(refusal)
    expect(await names(folder)).toEqual([])
  })

  it('refuses a change to an id whose place a file not read holds with the marks of that file\'s fault written out', async () => {
    await mkdir(folder, { recursive: true })
    await writeFile(fileOf('x-costs'), JSON.stringify({ ...view(), kind: UNSEEN_KIND }))
    expect(await call('PUT', '/api/extensions/x-costs', view(), 'mcp')).toEqual({
      status: 409,
      body: { error: `"x-costs" is kept here as a file that this app does not read: ${UNSEEN_FAULT} Mend that file or remove it, then send this again.` },
    })
  })

  it('says the note of an unknown property with the marks of its name that are not seen written out, kept and tried', async () => {
    const noted = { ...view(), [UNSEEN_KIND]: 1 }
    const notes = ['Ignored the unknown property "x-a\\ud800\\u00ad\\u2060\\udb40\\udc41".']
    expect((await call('PUT', '/api/extensions/x-costs?try=1', noted, 'mcp')).body.notes).toEqual(notes)
    expect((await call('PUT', '/api/extensions/x-costs', noted, 'mcp')).body.notes).toEqual(notes)
    expect((await call('PUT', '/api/extensions/x-costs?try=1', { ...view(), colour: 1 }, 'mcp')).body.notes).toEqual(['Ignored the unknown property "colour".'])
  })

  it('refuses a kind in Persian letters with their joiner, and one that is a sign of several parts, to the letter', async () => {
    const persian = String.fromCodePoint(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645)
    const flag = String.fromCodePoint(0x1f3f3, 0xfe0f, 0x200d, 0x1f308)
    for (const kind of [persian, flag]) {
      const refused = await call('PUT', '/api/extensions/x-costs?try=1', { ...view(), kind }, 'mcp')
      expect(refused.body.problems).toEqual([`"kind" must be a kind this app reads (view, icons, rule); it is "${kind}".`])
    }
  })

  it('holds forty and refuses the forty-first with its sentence', async () => {
    for (let i = 0; i < 40; i += 1) expect((await call('PUT', `/api/extensions/x-n${i}`, view(`x-n${i}`, `N${i}`), 'mcp')).status).toBe(200)
    expect(await call('PUT', '/api/extensions/x-one-more', view('x-one-more', 'More'), 'mcp')).toEqual({ status: 409, body: { error: shelfFull('workspace') } })
    expect(shelfFull('workspace')).toBe('This workspace holds 40 extensions, the most there can be. Take one out first.')
    // A change of one that is there is no forty-first.
    expect((await call('PUT', '/api/extensions/x-n0', view('x-n0', 'N0', 'Again.'), 'mcp')).status).toBe(200)
    expect(await names(folder)).toHaveLength(41)
  })

  it('takes two puts of one id at once as two steps: one whole file, and the other state kept', async () => {
    const answers = await Promise.all([
      call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', 'The first.'), 'mcp'),
      call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', 'The second.'), 'mcp'),
    ])
    expect(answers.map((answer) => answer.status)).toEqual([200, 200])
    const abouts = ['The first.', 'The second.']
    const file = await kept('x-costs')
    expect(abouts).toContain(file.about)
    const states = await names(path.join(folder, '.history', 'x-costs'))
    expect(states).toHaveLength(1)
    const earlier = JSON.parse(await readFile(path.join(folder, '.history', 'x-costs', states[0]), 'utf8'))
    expect([earlier.about, file.about].sort()).toEqual(abouts)
    expect((await names(folder)).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })
})

describe('GET /api/extensions/:id', () => {
  it('answers the file as kept, and says what there is for an id that is not there', async () => {
    await call('PUT', '/api/extensions/x-costs', view(), 'mcp')
    const { status, body } = await call('GET', '/api/extensions/x-costs')
    expect(status).toBe(200)
    expect(body).toEqual(await kept('x-costs'))
    expect(await call('GET', '/api/extensions/x-cost')).toEqual({ status: 404, body: { error: 'There is no extension "x-cost". Extensions: x-costs.' } })
  })
})

describe('POST /api/extensions/:id/state', () => {
  it('switches off and on for anyone, and adds what was offered for a person alone', async () => {
    await call('PUT', '/api/extensions/x-costs', view(), 'mcp')
    expect(await call('POST', '/api/extensions/x-costs/state', { accepted: true }, 'mcp')).toEqual({ status: 403, body: { error: ONLY_THE_PERSON } })
    expect((await kept('x-costs')).accepted).toBe(false)
    expect((await call('POST', '/api/extensions/x-costs/state', { on: false }, 'mcp')).body).toMatchObject({ ok: true, what: 'off', extension: { on: false, accepted: false } })
    expect((await call('POST', '/api/extensions/x-costs/state', { accepted: true }, 'browser-abc123')).body).toMatchObject({ ok: true, what: 'accepted', extension: { by: 'agent', accepted: true, on: false } })
    expect((await call('POST', '/api/extensions/x-costs/state', { on: true }, 'mcp')).body).toMatchObject({ ok: true, what: 'on', extension: { on: true } })
    expect(await kept('x-costs')).toMatchObject({ by: 'agent', accepted: true, on: true })
  })

  it('refuses a body that says neither, and an id that is not there', async () => {
    await call('PUT', '/api/extensions/x-costs', view(), 'mcp')
    const said = 'Send { "on": true } or { "on": false } to switch an extension. The app itself sends { "accepted": true } when its person adds one.'
    for (const body of [{}, { on: 'yes' }, [], { accepted: 1 }]) expect(await call('POST', '/api/extensions/x-costs/state', body), JSON.stringify(body)).toEqual({ status: 400, body: { error: said } })
    expect(await call('POST', '/api/extensions/x-cost/state', { on: false })).toEqual({ status: 404, body: { error: 'There is no extension "x-cost". Extensions: x-costs.' } })
    expect((await call('GET', '/api/extensions/x-costs/state')).status).toBe(405)
  })
})

describe('DELETE /api/extensions/:id and POST /api/extensions/:id/undo', () => {
  it('takes it out (the file goes, what it held is kept) and puts it back as it was', async () => {
    await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')
    const out = await call('DELETE', '/api/extensions/x-costs', undefined, 'mcp')
    expect(out.body).toMatchObject({ ok: true, id: 'x-costs', what: 'removed', extension: { name: 'Costs', accepted: true }, notes: [] })
    expect(await names(folder)).toEqual(['.history'])
    expect((await call('GET', '/api/extensions')).body).toMatchObject({ extensions: [], takenOut: [{ id: 'x-costs', kind: 'view', name: 'Costs', accepted: true }] })
    expect((await call('DELETE', '/api/extensions/x-costs')).status).toBe(404)
    const back = await call('POST', '/api/extensions/x-costs/undo', undefined, 'cli')
    expect(back.body).toMatchObject({ ok: true, what: 'back', extension: { accepted: true, on: true } })
    expect(await kept('x-costs')).toEqual(back.body.extension)
    expect((await call('GET', '/api/extensions')).body.takenOut).toEqual([])
    expect(await call('POST', '/api/extensions/x-costs/undo')).toEqual({ status: 409, body: { error: 'Nothing to put back for "x-costs".' } })
  })

  it('a put back walks back a state each time, as far as states are kept, whoever asks', async () => {
    for (const about of ['One.', 'Two.', 'Three.', 'Four.']) await call('PUT', '/api/extensions/x-costs?accept=1', view('x-costs', 'Costs', about), 'cli')
    const walk: string[] = []
    for (const label of ['mcp', 'cli', 'cli', 'cli']) {
      const back = await call('POST', '/api/extensions/x-costs/undo', undefined, label)
      walk.push(back.status === 200 ? `${back.body.what} ${back.body.extension.about}` : back.body.error)
    }
    expect(walk).toEqual(['back Three.', 'back Two.', 'back One.', 'Nothing to put back for "x-costs".'])
    expect((await kept('x-costs')).about).toBe('One.')
  })

  it('what a put back replaces is kept ahead: POST …/redo brings it back, a state each time', async () => {
    for (const about of ['One.', 'Two.', 'Three.']) await call('PUT', '/api/extensions/x-costs?accept=1', view('x-costs', 'Costs', about), 'cli')
    expect((await call('GET', '/api/extensions')).body.extensions).toMatchObject([{ id: 'x-costs', canPutBack: true, canPutNewer: false }])
    await call('POST', '/api/extensions/x-costs/undo')
    await call('POST', '/api/extensions/x-costs/undo')
    expect((await call('GET', '/api/extensions')).body.extensions).toMatchObject([{ id: 'x-costs', about: 'One.', canPutBack: false, canPutNewer: true }])
    expect((await call('POST', '/api/extensions/x-costs/redo', undefined, 'mcp')).body).toMatchObject({ ok: true, id: 'x-costs', what: 'newer', extension: { about: 'Two.', accepted: true } })
    expect((await call('POST', '/api/extensions/x-costs/redo')).body).toMatchObject({ what: 'newer', extension: { about: 'Three.' } })
    expect(await call('POST', '/api/extensions/x-costs/redo')).toEqual({ status: 409, body: { error: 'Nothing newer to bring back for "x-costs".' } })
    expect((await call('GET', '/api/extensions/x-costs/redo')).status).toBe(405)
  })

  it('a new change empties what is ahead, as any undo does: a put, a switch and a taking out', async () => {
    const changes: (() => Promise<Answer>)[] = [
      () => call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', 'New.'), 'mcp'),
      () => call('POST', '/api/extensions/x-costs/state', { on: false }),
      () => call('DELETE', '/api/extensions/x-costs'),
    ]
    for (const change of changes) {
      await rm(folder, { recursive: true, force: true })
      for (const about of ['One.', 'Two.']) await call('PUT', '/api/extensions/x-costs?accept=1', view('x-costs', 'Costs', about), 'cli')
      await call('POST', '/api/extensions/x-costs/undo')
      expect((await names(path.join(folder, '.history', 'x-costs'))).filter((name) => name.endsWith('.ahead.json'))).toHaveLength(1)
      expect((await change()).status).toBe(200)
      expect((await call('POST', '/api/extensions/x-costs/redo')).status).toBe(409)
      expect((await names(path.join(folder, '.history', 'x-costs'))).filter((name) => name.endsWith('.ahead.json'))).toEqual([])
    }
  })

  it('the news of a step forward says "newer", and an offer stays an offer both ways', async () => {
    const all = await listen('/api/events')
    await all.next()
    await call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', 'One.'), 'mcp')
    await call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', 'Two.'), 'mcp')
    expect((await call('POST', '/api/extensions/x-costs/undo', undefined, 'mcp')).body).toMatchObject({ what: 'offered', extension: { about: 'One.', accepted: false } })
    expect((await call('POST', '/api/extensions/x-costs/redo', undefined, 'mcp')).body).toMatchObject({ what: 'offered', extension: { about: 'Two.', accepted: false } })
    await call('POST', '/api/extensions/x-costs/state', { accepted: true })
    await call('POST', '/api/extensions/x-costs/undo', undefined, 'mcp')
    await call('POST', '/api/extensions/x-costs/redo', undefined, 'browser-abc123')
    const whats: string[] = []
    for (let i = 0; i < 7; i += 1) whats.push((await all.next()).data.what)
    all.close()
    expect(whats).toEqual(['offered', 'offered', 'offered', 'offered', 'accepted', 'back', 'newer'])
  })

  it('an agent\'s put back of what is not added now brings it back as an offer', async () => {
    await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')
    await call('DELETE', '/api/extensions/x-costs')
    expect((await call('POST', '/api/extensions/x-costs/undo', undefined, 'mcp')).body).toMatchObject({ ok: true, what: 'offered', extension: { accepted: false } })
    expect((await kept('x-costs')).accepted).toBe(false)
  })
})

describe('the folder', () => {
  it('sees at the next question a file that was laid there by hand, lists one that is no extension with its fault, and passes over one whose name is not its id', async () => {
    const good = (await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')).body.extension
    await rm(fileOf('x-costs'))
    await writeFile(fileOf('x-by-hand'), JSON.stringify({ ...good, id: 'x-by-hand', name: 'By hand' }))
    await writeFile(fileOf('x-broken'), '{ "format": "superglass-extension", "version": 1 ')
    await writeFile(fileOf('x-renamed'), JSON.stringify({ ...good, id: 'x-another' }))
    const { body } = await call('GET', '/api/extensions')
    expect(body.extensions).toEqual([
      expect.objectContaining({ id: 'x-by-hand', kind: 'view', name: 'By hand', accepted: true, on: true }),
      { id: 'x-broken', kind: null, name: 'x-broken', about: '', by: null, made: '', changed: '', accepted: false, on: false, fault: 'This is not an extension: the text is not JSON.', canPutBack: false, canPutNewer: false },
    ])
    // This process's own list follows what the folder holds.
    expect(known().map((entry) => entry.id)).toEqual(['x-by-hand', 'x-broken'])
    // What is not read is not replaced by a put on its id.
    const over = await call('PUT', '/api/extensions/x-broken', view('x-broken', 'Mended'), 'mcp')
    expect(over).toEqual({
      status: 409,
      body: { error: '"x-broken" is kept here as a file that this app does not read: This is not an extension: the text is not JSON. Mend that file or remove it, then send this again.' },
    })
    expect(await readFile(fileOf('x-broken'), 'utf8')).toBe('{ "format": "superglass-extension", "version": 1 ')
  })

  it('puts nothing back over a file that a person broke by hand', async () => {
    await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')
    await call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', 'Changed.'), 'cli')
    await writeFile(fileOf('x-costs'), 'broken by hand')
    expect(await call('POST', '/api/extensions/x-costs/undo')).toEqual({
      status: 409,
      body: { error: '"x-costs" is kept here as a file that this app does not read: This is not an extension: the text is not JSON. Mend that file or remove it, then send this again.' },
    })
    expect(await readFile(fileOf('x-costs'), 'utf8')).toBe('broken by hand')
  })

  it('lists nothing for a folder that is there and empty, as for one that is not there', async () => {
    await mkdir(folder, { recursive: true })
    expect((await call('GET', '/api/extensions')).body).toMatchObject({ extensions: [], takenOut: [] })
  })

  it('refuses in one sentence where the workspace\'s "extensions" is no folder that can be written to', async () => {
    await writeFile(folder, 'a file where the folder should be')
    expect((await call('GET', '/api/extensions')).body).toMatchObject({ extensions: [], takenOut: [] })
    expect(await call('PUT', '/api/extensions/x-costs', view(), 'mcp')).toEqual({
      status: 409,
      body: { error: 'This workspace cannot keep extensions: "extensions" in its folder cannot be read or written to. Make it a folder that this server may read and write to, then send this again.' },
    })
    expect(known()).toEqual([])
  })

  it('keeps what was taken out of ten ids to be put back, the ten that went last, in the order they went', async () => {
    for (let i = 0; i < 12; i += 1) {
      await call('PUT', `/api/extensions/x-gone${i}`, view(`x-gone${i}`, `Gone ${i}`), 'mcp')
      await call('DELETE', `/api/extensions/x-gone${i}`, undefined, 'mcp')
    }
    const lastTen = Array.from({ length: 10 }, (_, i) => `x-gone${i + 2}`)
    expect((await call('GET', '/api/extensions')).body.takenOut.map((one: { id: string }) => one.id)).toEqual(lastTen)
    expect(await names(path.join(folder, '.history'))).toEqual([...lastTen].sort())
    expect((await call('POST', '/api/extensions/x-gone0/undo')).status).toBe(409)
    // What is put back is no longer one of the ten.
    expect((await call('POST', '/api/extensions/x-gone5/undo')).status).toBe(200)
    expect((await call('GET', '/api/extensions')).body.takenOut).toHaveLength(9)
  })

  it('lists what was taken out in the order it went, also where two went in one millisecond', async () => {
    const shelf = await openExtensionShelf(dir)
    for (const id of ['x-n9', 'x-n10', 'x-n2']) shelf.put(view(id, id), 'person', { accept: true })
    // By name "x-n10" sorts before "x-n2" and "x-n9": a clock that stands still must not let the names decide.
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-24T08:00:00Z'))
    try {
      for (const id of ['x-n9', 'x-n10', 'x-n2']) shelf.remove(id, 'person')
    } finally {
      clock.mockRestore()
    }
    expect(shelf.takenOut().map((one) => one.id)).toEqual(['x-n9', 'x-n10', 'x-n2'])
  })

  it('reads the last state of what was taken out once, not at every list', async () => {
    await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')
    await call('DELETE', '/api/extensions/x-costs')
    const pile = path.join(folder, '.history', 'x-costs')
    const state = path.join(pile, (await names(pile))[0])
    // A time the test can set again, to the millisecond.
    const when = new Date('2026-11-24T08:00:00Z')
    await utimes(state, when, when)
    expect((await call('GET', '/api/extensions')).body.takenOut).toMatchObject([{ id: 'x-costs', name: 'Costs' }])
    // The same time and size: the file is not read again, as with the files of the shelf.
    await writeFile(state, (await readFile(state, 'utf8')).replace('"Costs"', '"Other"'))
    await utimes(state, when, when)
    expect((await call('GET', '/api/extensions')).body.takenOut).toMatchObject([{ id: 'x-costs', name: 'Costs' }])
    // Another time: it is.
    await utimes(state, when, new Date(when.getTime() + 5000))
    expect((await call('GET', '/api/extensions')).body.takenOut).toMatchObject([{ id: 'x-costs', name: 'Other' }])
  })

  it('keeps ten earlier states of a view and no more', async () => {
    for (let i = 0; i < 13; i += 1) await call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', `State ${i}.`), 'mcp')
    const states = await names(path.join(folder, '.history', 'x-costs'))
    expect(states).toHaveLength(10)
    const abouts = await Promise.all(states.map(async (name) => JSON.parse(await readFile(path.join(folder, '.history', 'x-costs', name), 'utf8')).about))
    expect(abouts).toEqual(['State 2.', 'State 3.', 'State 4.', 'State 5.', 'State 6.', 'State 7.', 'State 8.', 'State 9.', 'State 10.', 'State 11.'])
  })
})

describe('the folder, where a file has either ending of an extension\'s file', () => {
  /** The ending that a new file gets, and the one that is read and never written. */
  const WRITTEN = TECH.extension.written
  const OTHER = TECH.extension.read.find((end) => end !== WRITTEN) as string
  const written = (id: string): string => path.join(folder, `${id}${WRITTEN}`)
  const other = (id: string): string => path.join(folder, `${id}${OTHER}`)
  /** The names of the extensions' files: what lies in the folder but its hidden names. */
  const files = async (): Promise<string[]> => (await names(folder)).filter((name) => !name.startsWith('.'))
  /** The fault of an id that has a file under both endings: the names in the order in which the endings are read. */
  const twoFiles = (id: string): string =>
    `It has 2 files in the workspace's folder "extensions", ${TECH.extension.read.map((end) => `${id}${end}`).join(' and ')}: the app reads none of them until only one is left (move the others out or rename them).`

  /** An extension that was added and changed once, in a file of the ending that is not written. */
  async function keptUnderTheOther(id = 'x-costs'): Promise<void> {
    await call('PUT', `/api/extensions/${id}?accept=1`, view(id), 'cli')
    await call('PUT', `/api/extensions/${id}`, view(id, 'Costs', 'Changed.'), 'cli')
    await rename(written(id), other(id))
  }

  it('lists an extension whose file has the ending that is not written, under its id, and reads it, switches it, changes it and puts it back in that file: the folder holds one file for it, under the name that it had', async () => {
    await keptUnderTheOther()
    const inItsFile = async (): Promise<any> => JSON.parse(await readFile(other('x-costs'), 'utf8'))
    expect((await call('GET', '/api/extensions')).body.extensions).toEqual([expect.objectContaining({ id: 'x-costs', kind: 'view', about: 'Changed.', accepted: true, canPutBack: true })])
    expect((await call('GET', '/api/extensions/x-costs')).body).toEqual(await inItsFile())
    expect((await call('POST', '/api/extensions/x-costs/state', { on: false }, 'mcp')).body).toMatchObject({ ok: true, what: 'off' })
    expect(await inItsFile()).toMatchObject({ on: false })
    expect((await call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', 'Changed again.'), 'cli')).body).toMatchObject({ ok: true, what: 'changed' })
    expect(await inItsFile()).toMatchObject({ about: 'Changed again.' })
    const back = await call('POST', '/api/extensions/x-costs/undo', undefined, 'cli')
    expect(back.body).toMatchObject({ ok: true, what: 'back', extension: { about: 'Changed.', on: false } })
    expect(await inItsFile()).toEqual(back.body.extension)
    expect(await files()).toEqual([`x-costs${OTHER}`])
  })

  it('gives a new id the ending that is written, and lays no second file at a put on an id that is there under either ending', async () => {
    await call('PUT', '/api/extensions/x-new', view('x-new'), 'mcp')
    await keptUnderTheOther('x-old')
    expect(await files()).toEqual([`x-new${WRITTEN}`, `x-old${OTHER}`])
    for (const id of ['x-new', 'x-old']) expect((await call('PUT', `/api/extensions/${id}`, view(id, 'Costs', 'Put again.'), 'mcp')).body, id).toMatchObject({ ok: true, extension: { about: 'Put again.' } })
    expect(await files()).toEqual([`x-new${WRITTEN}`, `x-old${OTHER}`])
  })

  it('names the files of an id that has two each on one line, its marks written out', async () => {
    const id = `x-a${String.fromCharCode(0x202e)}b${String.fromCharCode(0x200b)}`
    await mkdir(folder, { recursive: true })
    for (const end of TECH.extension.read) await writeFile(path.join(folder, `${id}${end}`), JSON.stringify(view()))
    const { body } = await call('GET', '/api/extensions')
    expect(body.extensions.map((row: { id: string; fault: string }) => [row.id, row.fault])).toEqual([[id, twoFiles('x-a\\u202eb\\u200b')]])
  })

  it('lists an id that has a file under both endings once, with the sentence that names both files, and reads, changes, switches, takes out and puts back nothing of it: both files and the kept states are as they were', async () => {
    await keptUnderTheOther()
    await copyFile(other('x-costs'), written('x-costs'))
    const asItLies = async (): Promise<unknown> => ({
      files: await Promise.all([written('x-costs'), other('x-costs')].map((file) => readFile(file, 'utf8'))),
      states: await names(path.join(folder, '.history', 'x-costs')),
    })
    const before = await asItLies()
    const { body } = await call('GET', '/api/extensions')
    expect(body.extensions).toEqual([{ id: 'x-costs', kind: null, name: 'x-costs', about: '', by: null, made: '', changed: '', accepted: false, on: false, fault: twoFiles('x-costs'), canPutBack: false, canPutNewer: false }])
    expect(body.takenOut).toEqual([])
    const notThere = { status: 404, body: { error: 'There is no extension "x-costs". Extensions: none.' } }
    expect(await call('GET', '/api/extensions/x-costs')).toEqual(notThere)
    expect(await call('POST', '/api/extensions/x-costs/state', { on: false })).toEqual(notThere)
    expect(await call('DELETE', '/api/extensions/x-costs')).toEqual(notThere)
    const notRead = { status: 409, body: { error: `"x-costs" is kept here as a file that this app does not read: ${twoFiles('x-costs')} Mend that file or remove it, then send this again.` } }
    expect(await call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', 'Put over two files.'), 'mcp')).toEqual(notRead)
    expect(await call('POST', '/api/extensions/x-costs/undo')).toEqual(notRead)
    expect(await asItLies()).toEqual(before)
  })

  it('once one of the two files is moved out, the other is the extension again, with its earlier states', async () => {
    for (const [goes, stays] of [
      [written, other],
      [other, written],
    ]) {
      await rm(folder, { recursive: true, force: true })
      await keptUnderTheOther()
      await copyFile(other('x-costs'), written('x-costs'))
      expect((await call('GET', '/api/extensions')).body.extensions).toMatchObject([{ id: 'x-costs', kind: null }])
      await rename(goes('x-costs'), path.join(root, 'moved-out.json'))
      expect((await call('GET', '/api/extensions')).body.extensions).toMatchObject([{ id: 'x-costs', kind: 'view', about: 'Changed.', canPutBack: true }])
      expect((await call('POST', '/api/extensions/x-costs/undo')).body).toMatchObject({ ok: true, what: 'back', extension: { about: 'What each shape costs in a run.' } })
      expect(await files()).toEqual([path.basename(stays('x-costs'))])
    }
  })

  it('takes out an extension whose file has the ending that is not written by removing that file, and puts it back as a file of the ending that is written', async () => {
    await keptUnderTheOther()
    expect((await call('DELETE', '/api/extensions/x-costs', undefined, 'mcp')).body).toMatchObject({ ok: true, what: 'removed' })
    expect(await files()).toEqual([])
    expect((await call('GET', '/api/extensions')).body).toMatchObject({ extensions: [], takenOut: [{ id: 'x-costs' }] })
    expect((await call('POST', '/api/extensions/x-costs/undo', undefined, 'cli')).body).toMatchObject({ ok: true, what: 'back', extension: { about: 'Changed.' } })
    expect(await files()).toEqual([`x-costs${WRITTEN}`])
  })

  it('says an id that has three files in the same sentence, with its count and every name, where the declaration reads three endings', async () => {
    vi.resetModules()
    vi.doMock('../src/name.mjs', async (theDeclaration) => {
      const real = await theDeclaration<typeof import('../src/name.mjs')>()
      return { ...real, TECH: real.techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet: [] }) }
    })
    try {
      const { TECH: madeUp } = await import('../src/name.mjs')
      const shelf = await (await import('./extensions')).openExtensionShelf(dir)
      const lying = madeUp.extension.read.map((end) => `x-costs${end}`)
      await mkdir(folder, { recursive: true })
      for (const name of lying) await writeFile(path.join(folder, name), JSON.stringify(view()))
      expect(shelf.list()).toEqual([{ id: 'x-costs', extension: null, fault: `It has 3 files in the workspace's folder "extensions", ${lying[0]}, ${lying[1]} and ${lying[2]}: the app reads none of them until only one is left (move the others out or rename them).` }])
    } finally {
      vi.doUnmock('../src/name.mjs')
      vi.resetModules()
    }
  })
})

describe('the news', () => {
  it('goes to every stream, a diagram\'s and the workspace\'s, with what happened, by whom and from which label', async () => {
    const tab = await listen('/api/diagrams/flow/events?client=browser-abc123')
    const all = await listen('/api/events')
    expect((await tab.next()).event).toBe('hello')
    expect((await all.next()).event).toBe('hello')
    await call('PUT', '/api/extensions/x-costs', view(), 'mcp')
    await call('POST', '/api/extensions/x-costs/state', { accepted: true }, 'browser-abc123')
    await call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', 'Changed.'), 'mcp')
    await call('POST', '/api/extensions/x-costs/state', { on: false })
    await call('POST', '/api/extensions/x-costs/state', { on: true }, 'cli')
    await call('DELETE', '/api/extensions/x-costs', undefined, 'mcp')
    await call('POST', '/api/extensions/x-costs/undo', undefined, 'cli')
    const expected = [
      { id: 'x-costs', kind: 'view', what: 'offered', by: 'agent', from: 'mcp' },
      { id: 'x-costs', kind: 'view', what: 'accepted', by: 'person', from: 'browser-abc123' },
      { id: 'x-costs', kind: 'view', what: 'changed', by: 'agent', from: 'mcp' },
      { id: 'x-costs', kind: 'view', what: 'off', by: 'person', from: 'api' },
      { id: 'x-costs', kind: 'view', what: 'on', by: 'person', from: 'cli' },
      { id: 'x-costs', kind: 'view', what: 'removed', by: 'agent', from: 'mcp' },
      { id: 'x-costs', kind: 'view', what: 'back', by: 'person', from: 'cli' },
    ]
    for (const stream of [tab, all]) {
      for (const news of expected) expect(await stream.next()).toEqual({ event: 'extensions', data: news })
      stream.close()
    }
  })

  it('says nothing of a try, of a refusal, or of a switch that changes nothing', async () => {
    const all = await listen('/api/events')
    await all.next()
    await call('PUT', '/api/extensions/x-costs?try=1', view(), 'mcp')
    await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'mcp')
    await call('PUT', '/api/extensions/x-costs', view(), 'mcp')
    await call('POST', '/api/extensions/x-costs/state', { on: true }, 'mcp')
    await call('DELETE', '/api/extensions/x-costs', undefined, 'mcp')
    expect((await all.next()).data.what).toBe('offered')
    expect((await all.next()).data.what).toBe('removed')
    all.close()
  })
})

describe('the server\'s own list', () => {
  it('is laid again after each change, with what was taken out', async () => {
    await call('PUT', '/api/extensions/x-costs', view(), 'mcp')
    expect(known()).toMatchObject([{ id: 'x-costs', extension: { name: 'Costs', accepted: false }, canPutBack: false }])
    await call('POST', '/api/extensions/x-costs/state', { accepted: true })
    expect(known()).toMatchObject([{ id: 'x-costs', extension: { accepted: true } }])
    await call('DELETE', '/api/extensions/x-costs')
    expect(known()).toEqual([])
  })

  it('follows a file that is laid in the folder, changed or removed by hand, with no question to the shelf between', async () => {
    const good = (await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')).body.extension
    const nextTurn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))
    await writeFile(fileOf('x-hand'), JSON.stringify({ ...good, id: 'x-hand', name: 'By hand' }))
    await nextTurn()
    expect(known().map((entry) => entry.id)).toEqual(['x-costs', 'x-hand'])
    // What a script is answered of an added view is judged on that list (server/app.ts): it is no "There is no view".
    const shown = await call('POST', '/api/diagrams/flow/ui', { actions: [{ type: 'factory', view: 'x-hand' }] }, 'mcp')
    expect(JSON.stringify(shown.body)).not.toContain('There is no view')
    await writeFile(fileOf('x-hand'), JSON.stringify({ ...good, id: 'x-hand', name: 'Changed by hand' }))
    await nextTurn()
    expect(knownById('x-hand')?.extension?.name).toBe('Changed by hand')
    await rm(fileOf('x-hand'))
    await nextTurn()
    expect(known().map((entry) => entry.id)).toEqual(['x-costs'])
  })

  it('tells nobody where a look finds the folder as it was', async () => {
    await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')
    let told = 0
    const stop = onKnownChanged(() => (told += 1))
    await new Promise((resolve) => setImmediate(resolve))
    known()
    stop()
    expect(told).toBe(0)
  })
})

describe('a taker that is registered in the server\'s process', () => {
  it('is settled after each change, so that the server answers of what is added what a tab shows', async () => {
    forgetTaking()
    registerTaker('view', () => ({ giveBack: () => {} }))
    await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')
    await vi.waitFor(() => expect(takenIds()).toEqual(['x-costs']), SLOW_RUNNER)
    await call('POST', '/api/extensions/x-costs/state', { on: false })
    await vi.waitFor(() => expect(takenIds()).toEqual([]), SLOW_RUNNER)
    forgetTaking()
  })
})

describe('the shelf of a folder with no server', () => {
  it('answers what the routes answer, and keeps where a server of that folder reads', async () => {
    const shelf = await openExtensionShelf(dir)
    expect(shelf.put(view(), 'person', { accept: true })).toMatchObject({ ok: true, what: 'accepted', extension: { by: 'person', accepted: true } })
    expect(shelf.list()).toMatchObject([{ id: 'x-costs', extension: { name: 'Costs' }, canPutBack: false }])
    expect(shelf.read('x-costs')).toEqual(await kept('x-costs'))
    expect((await call('GET', '/api/extensions/x-costs')).body).toEqual(await kept('x-costs'))
    expect(shelf.setState('x-costs', { on: false }, 'person')).toMatchObject({ ok: true, what: 'off' })
    expect(shelf.remove('x-costs', 'person')).toMatchObject({ ok: true, what: 'removed' })
    expect(shelf.takenOut()).toEqual([{ id: 'x-costs', kind: 'view', name: 'Costs', accepted: true }])
    expect(shelf.putBack('x-costs', 'person')).toMatchObject({ ok: true, what: 'back', extension: { on: false } })
    expect(shelf.putBack('x-none', 'person')).toEqual({ ok: false, status: 409, error: 'Nothing to put back for "x-none".' })
  })
})

describe('a tab on the workspace\'s shelf', () => {
  /** The tab's side of the shelf (src/extend/client.ts), asking this server's routes as a page it handed out would. */
  let heard: News[] = []
  let stopNews = () => {}

  beforeAll(() => {
    const ask = globalThis.fetch
    // A page asks its own server: an address with no host is this server's.
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => ask(input.startsWith('/') ? base + input : input, init))
  })
  afterAll(() => vi.unstubAllGlobals())

  beforeEach(async () => {
    await forgetExtensions()
    forgetTaking()
    registerTaker('view', () => ({ giveBack: () => {} }))
    heard = []
    stopNews()
    stopNews = onNews((news) => heard.push(news))
  })

  it('asks once what the shelf holds, and takes in what is added and on', async () => {
    await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')
    await call('PUT', '/api/extensions/x-offer', view('x-offer', 'Offer'), 'mcp')
    await call('PUT', '/api/extensions/x-gone?accept=1', view('x-gone', 'Gone'), 'cli')
    await call('DELETE', '/api/extensions/x-gone')
    await writeFile(fileOf('x-broken'), 'no extension')
    const listing = await askWorkspace('browser-tab')
    expect(holdsNothing(listing)).toBe(false)
    await takeListing(listing)
    expect(keptForThePageOnly()).toBe(false)
    expect(list()).toMatchObject([
      { id: 'x-costs', kind: 'view', name: 'Costs', by: 'person', accepted: true, on: true, shown: true, canPutBack: false },
      { id: 'x-offer', kind: 'view', name: 'Offer', by: 'agent', accepted: false, shown: false },
      { id: 'x-broken', kind: null, fault: 'This is not an extension: the text is not JSON.' },
    ])
    expect(takenOut()).toEqual([{ id: 'x-gone', kind: 'view', name: 'Gone', accepted: true }])
    expect(takenIds()).toEqual(['x-costs'])
    // Reading a list is no news.
    expect(heard).toEqual([])
  })

  it('a shelf with nothing on it holds nothing: the page that adds nothing loads no more', async () => {
    expect(holdsNothing(await askWorkspace('browser-tab'))).toBe(true)
  })

  it('keeps a person\'s own in the workspace, and what the card and the dialog do after it', async () => {
    await askWorkspace('browser-tab')
    expect(await add(view())).toMatchObject({ ok: true, what: 'accepted', extension: { by: 'person', accepted: true } })
    expect(await kept('x-costs')).toMatchObject({ by: 'person', accepted: true, on: true })
    expect(takenIds()).toEqual(['x-costs'])
    expect(await setOn('x-costs', false)).toMatchObject({ ok: true, what: 'off' })
    expect(takenIds()).toEqual([])
    expect(await takeOut('x-costs')).toMatchObject({ ok: true, what: 'removed', extension: { name: 'Costs' } })
    expect(list()).toEqual([])
    expect(takenOut()).toEqual([{ id: 'x-costs', kind: 'view', name: 'Costs', accepted: true }])
    expect(await putBack('x-costs')).toMatchObject({ ok: true, what: 'back', extension: { on: false } })
    expect(await setOn('x-costs', true)).toMatchObject({ ok: true, what: 'on' })
    expect(takenIds()).toEqual(['x-costs'])
    expect(heard.map((news) => `${news.what} by ${news.by}`)).toEqual(['accepted by person', 'off by person', 'removed by person', 'back by person', 'on by person'])
    // What the tab's own door refuses is answered with its faults and asked of nobody.
    expect(await add({ ...view(), id: 'costs' })).toMatchObject({ ok: false, status: 422, problems: [expect.stringContaining('"id" must begin with "x-"')] })
    expect(await accept('x-none')).toEqual({ ok: false, status: 404, error: 'There is no extension "x-none". Extensions: x-costs.' })
  })

  it('follows what another asked: the news of a stream reads the list again, and this tab\'s own echo is passed over', async () => {
    await askWorkspace('browser-tab')
    // An agent offers; the tab hears of it on its diagram's stream.
    await call('PUT', '/api/extensions/x-costs', view(), 'mcp')
    await heardFromWorkspace({ id: 'x-costs', kind: 'view', what: 'offered', by: 'agent', from: 'mcp' })
    expect(list()).toMatchObject([{ id: 'x-costs', by: 'agent', accepted: false, shown: false }])
    // The card's button, in this tab: told once, though the stream says it again.
    expect(await accept('x-costs')).toMatchObject({ ok: true, what: 'accepted' })
    await heardFromWorkspace({ id: 'x-costs', kind: 'view', what: 'accepted', by: 'person', from: 'browser-tab' })
    expect(takenIds()).toEqual(['x-costs'])
    // The agent changes what was added, then another tab switches it off.
    await call('PUT', '/api/extensions/x-costs', view('x-costs', 'Costs', 'With tokens.'), 'mcp')
    await heardFromWorkspace({ id: 'x-costs', kind: 'view', what: 'changed', by: 'agent', from: 'mcp' })
    expect(list()).toMatchObject([{ about: 'With tokens.', accepted: true, shown: true, canPutBack: true }])
    await call('POST', '/api/extensions/x-costs/state', { on: false }, 'browser-other')
    await heardFromWorkspace({ id: 'x-costs', kind: 'view', what: 'off', by: 'person', from: 'browser-other' })
    expect(takenIds()).toEqual([])
    expect(heard).toEqual([
      { id: 'x-costs', kind: 'view', what: 'offered', by: 'agent' },
      { id: 'x-costs', kind: 'view', what: 'accepted', by: 'person' },
      { id: 'x-costs', kind: 'view', what: 'changed', by: 'agent' },
      { id: 'x-costs', kind: 'view', what: 'off', by: 'person' },
    ])
  })

  it('shows a file that was changed by hand, every stamp as it was, when the list is read again', async () => {
    await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')
    await takeListing(await askWorkspace('browser-tab'))
    expect(list()).toMatchObject([{ id: 'x-costs', name: 'Costs' }])
    await writeFile(fileOf('x-costs'), JSON.stringify({ ...(await kept('x-costs')), name: 'By hand', about: 'Changed in the file.' }))
    await readAgain()
    expect(list()).toMatchObject([{ id: 'x-costs', name: 'By hand', about: 'Changed in the file.', shown: true }])
    // A list that says what the tab holds asks for no state: one request.
    const asked: string[] = []
    const ask = globalThis.fetch
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
      asked.push(input)
      return ask(input, init)
    })
    try {
      await readAgain()
    } finally {
      vi.stubGlobal('fetch', ask)
    }
    expect(asked.filter((address) => address.startsWith('/'))).toEqual(['/api/extensions'])
  })

  it('walks back and forward as a person\'s buttons do, and the list says which way is open', async () => {
    await askWorkspace('browser-tab')
    for (const about of ['One.', 'Two.', 'Three.']) await add(view('x-costs', 'Costs', about))
    expect(list()).toMatchObject([{ about: 'Three.', canPutBack: true, canPutNewer: false }])
    expect(await putBack('x-costs')).toMatchObject({ ok: true, what: 'back', extension: { about: 'Two.' } })
    expect(await putBack('x-costs')).toMatchObject({ ok: true, what: 'back', extension: { about: 'One.' } })
    expect(list()).toMatchObject([{ about: 'One.', canPutBack: false, canPutNewer: true }])
    expect(await putNewer('x-costs')).toMatchObject({ ok: true, what: 'newer', extension: { about: 'Two.' } })
    expect(list()).toMatchObject([{ about: 'Two.', shown: true, canPutBack: true, canPutNewer: true }])
    expect(heard.map((news) => news.what)).toEqual(['accepted', 'changed', 'changed', 'back', 'back', 'newer'])
  })

  it('reads what is new to it with its list in one answer: an offer that is withdrawn at once fails no request', async () => {
    await askWorkspace('browser-tab')
    const asked: string[] = []
    const ask = globalThis.fetch
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      // The test's own requests name the server; the tab's have no host.
      if (!input.startsWith('/')) return ask(input, init)
      const response = await ask(input, init)
      asked.push(`${response.status} ${input}`)
      // Between the tab's two questions the agent withdraws its offer.
      if (asked.length === 1) await call('DELETE', '/api/extensions/x-gone', undefined, 'mcp')
      return response
    })
    try {
      await call('PUT', '/api/extensions/x-costs?accept=1', view(), 'cli')
      await call('PUT', '/api/extensions/x-gone', view('x-gone', 'Gone'), 'mcp')
      await heardFromWorkspace({ id: 'x-gone', kind: 'view', what: 'offered', by: 'agent', from: 'mcp' })
      expect(list().map((row) => row.id)).toEqual(['x-costs'])
      expect(asked).toEqual(['200 /api/extensions', '200 /api/extensions?whole=x-costs,x-gone'])
    } finally {
      vi.stubGlobal('fetch', ask)
    }
  })

  it('a script that plays the agent is kept as an agent\'s, and reads the list again when it is asked to', async () => {
    await askWorkspace('browser-tab')
    expect(await offer(view())).toMatchObject({ ok: true, what: 'offered', extension: { by: 'agent', accepted: false } })
    expect((await kept('x-costs')).by).toBe('agent')
    expect(list()).toMatchObject([{ id: 'x-costs', accepted: false }])
    // Its news is the stream's to bring, as any agent's is.
    expect(heard).toEqual([])
    // What came while the tab followed no stream is there when the list is read again (File, Extensions opens).
    await call('POST', '/api/extensions/x-costs/state', { accepted: true }, 'browser-other')
    await readAgain()
    expect(list()).toMatchObject([{ id: 'x-costs', accepted: true, shown: true }])
  })
})

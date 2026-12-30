import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from '../mcp/backend'
import { createMcpServer } from '../mcp/server'
import { appliedText } from '../mcp/text'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { variableWritten } from '../src/api/variables.mjs'
import { summarize } from '../src/api'
import { createDocument, createEdge, createNode } from '../src/model/defaults'
import { KEPT_NAMED, keptNamed, parseDocument, serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { roomFor } from '../src/testing/time'
import { EXIT } from './errors'
import { keptSaid } from './format'
import type { Io } from './io'
import { run } from './run'

/**
 * A drawing may hold look properties that this copy does not know and keeps by value. Every door that prints
 * the sentences of a reading names them in one line, by name and never by value: the terminal, the answer of
 * --json under "keptProperties", the server's answer and the text of a tool. A door names the first 50 and says
 * how many there are.
 */

/** A text that stands in the drawing as the value of a kept property: no door but the document itself may show it. */
const VALUE = 'SEENVALUE'
const NAMES = ['Zoom', 'animate', 'frosted', 'gloss', 'haze', 'labelSize']
const LINE = 'Kept 6 properties this copy does not know: Zoom, animate, frosted, gloss, haze, labelSize.'

/** Lays properties on an object of the drawing past its type, as a file that holds them does. */
function lay(on: object, props: Record<string, unknown>): void {
  Object.assign(on, props)
}

/**
 * A drawing of two joined shapes, the first with a diagram inside; `keeps`: with kept properties on all five
 * objects and inside the shape; `overlap`: the second shape lies on the first, which the check finds.
 */
function drawing(name: string, keeps: boolean, overlap = false): string {
  const doc = createDocument(name)
  const layer = doc.layers[0]
  const a = createNode({ layerId: layer.id, label: 'A' })
  const b = createNode({ layerId: layer.id, label: 'B', x: overlap ? 40 : 300 })
  const ab = createEdge({ source: a.id, target: b.id })
  doc.nodes[a.id] = a
  doc.nodes[b.id] = b
  doc.edges[ab.id] = ab
  const within = createDocument('Inside A')
  const inner = createNode({ layerId: within.layers[0].id, label: 'Inner' })
  a.explodesTo = 'g_a'
  doc.diagrams = { g_a: { id: 'g_a', name: 'Inside A', layers: within.layers, groundLayerId: within.groundLayerId, views: [], nodes: { [inner.id]: inner }, edges: {} } }
  if (keeps) {
    lay(a.style, { gloss: 0.4, animate: VALUE })
    lay(ab.style, { gloss: 1, frosted: true })
    lay(ab, { labelSize: 14 })
    lay(layer, { haze: VALUE })
    lay(doc.settings, { Zoom: 2 })
    lay(inner.style, { gloss: 0.2, animate: VALUE })
    lay(within.layers[0], { frosted: false })
  }
  return serializeDocument(doc)
}

/** How many names a door says: the first ones in their order. The rest are counted. Spelled here, so that a change of the constant is seen. */
const NAMED = 50
/** The n names of `keeping(n)` in the order the reader answers them. */
const manyNames = (n: number): string[] => Array.from({ length: n }, (_, i) => `k${String(i).padStart(5, '0')}`)

/** A drawing that keeps exactly n names: rows of a hundred shapes, each with the 24 next names on its style, the most that one object keeps. */
function keeping(n: number): string {
  const doc = createDocument(`Keeps ${n}`)
  const names = manyNames(n)
  for (let at = 0; at < n; at += 24) {
    const shape = createNode({ layerId: doc.layers[0].id, label: `S${at / 24}`, x: ((at / 24) % 100) * 300, z: Math.floor(at / 2400) * 200 })
    lay(shape.style, Object.fromEntries(names.slice(at, at + 24).map((name) => [name, 1])))
    doc.nodes[shape.id] = shape
  }
  return serializeDocument(doc)
}

/** The line of a drawing that keeps n names. */
const manyLine = (n: number): string =>
  `Kept ${n.toLocaleString('en-US')} properties this copy does not know: ${manyNames(n).slice(0, NAMED).join(', ')}${n > NAMED ? ` and ${(n - NAMED).toLocaleString('en-US')} more` : ''}.`

const MANY = 96_000

let root: string
let server: RunningServer

interface Ran {
  code: number
  out: string
  err: string
  json: () => any
}

/** Runs one command line in-process. Nothing listens on port 1, so no row finds a server that it was not pointed at. */
async function ran(args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { [variableWritten('NO_BROWSER')]: '1', [variableWritten('PORT')]: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

/** A folder of this file's own with the three drawings in it: one that keeps properties, one that keeps none, one that keeps them and has two shapes on each other. */
async function folder(name: string): Promise<string> {
  const dir = path.join(root, name)
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, `keeps${TECH.drawing.written}`), drawing('Keeps', true))
  await writeFile(path.join(dir, `plain${TECH.drawing.written}`), drawing('Plain', false))
  await writeFile(path.join(dir, `crossed${TECH.drawing.written}`), drawing('Crossed', true, true))
  return dir
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-kept-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Test app</title></head><body></body></html>')
  // A server with no agents: no agent config is read and no program is looked for or started.
  const served = await folder('served')
  await writeFile(path.join(served, `many${TECH.drawing.written}`), keeping(MANY))
  server = await startServer({ dir: served, port: 0, appDir, watch: false, agents: false })
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

/** The three places a command line finds a drawing: a file by its path, an id in a folder, an id on a server. */
const PLACES: [place: string, of: (name: string) => Promise<string[]>][] = [
  ['a file', async (name) => [path.join(await folder('files'), `${name}${TECH.drawing.written}`)]],
  ['a folder', async (name) => [name, '--dir', await folder('folder')]],
  ['a server', async (name) => [name, '--server', server.url]],
]

describe('the one line that names what a reading kept', () => {
  it('says the names in their order, and how many', () => {
    expect(keptSaid(keptNamed(['animate', 'frosted', 'gloss']))).toBe('Kept 3 properties this copy does not know: animate, frosted, gloss.')
    expect(keptSaid(keptNamed(['gloss']))).toBe('Kept 1 property this copy does not know: gloss.')
  })

  it('is not there where nothing was kept', () => {
    expect(keptSaid(keptNamed([]))).toBeUndefined()
    expect(keptSaid(undefined)).toBeUndefined()
    expect(keptSaid({})).toBeUndefined()
  })

  it('says no name that is not a plain one, and does not count it', () => {
    const names = ['gloss', 'a\u001b[31mb', 'two words', '<b>', 'x'.repeat(41)]
    expect(keptSaid({ keptProperties: names })).toBe('Kept 1 property this copy does not know: gloss.')
    expect(keptSaid({ keptProperties: names, keptPropertiesCount: 5 })).toBe('Kept 1 property this copy does not know: gloss.')
    expect(keptSaid({ keptProperties: names, keptPropertiesCount: 9 })).toBe('Kept 5 properties this copy does not know: gloss and 4 more.')
  })

  it('believes no count that is no whole number or is less than the names that stand there', () => {
    const line = 'Kept 2 properties this copy does not know: animate, gloss.'
    for (const count of [-1, 0, 1, 2.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 60]) expect(keptSaid({ keptProperties: ['animate', 'gloss'], keptPropertiesCount: count }), String(count)).toBe(line)
    expect(keptSaid({ keptProperties: ['animate', 'gloss'], keptPropertiesCount: '7' as unknown as number })).toBe(line)
  })
})

describe.each(PLACES)('a drawing that keeps properties, read from %s', (_place, of) => {
  it.each([['show'], ['outline']])('%s names them in one line beside what it prints', async (command) => {
    const said = await ran([command, ...(await of('keeps'))])
    expect([said.code, said.err]).toEqual([EXIT.ok, LINE])
    // The outline holds no kept property at all; the document holds each as it was written.
    if (command === 'outline') expect(said.out).not.toContain(VALUE)
  })

  it.each([['show'], ['outline']])('%s --json lists them under "keptProperties" and prints no line', async (command) => {
    const said = await ran([command, ...(await of('keeps')), '--json'])
    expect([said.code, said.err]).toEqual([EXIT.ok, ''])
    expect(said.json().keptProperties).toEqual(NAMES)
    expect(said.json().warnings).toEqual([])
  })

  it('a change names them, and leaves each where it was', async () => {
    const place = await of('keeps')
    const before = parseDocument((await ran(['show', ...place])).out).doc
    const said = await ran(['add-layer', place[0], 'Above', ...place.slice(1)])
    expect([said.code, said.err]).toEqual([EXIT.ok, LINE])
    expect(said.out).not.toContain(VALUE)
    const json = await ran(['add-layer', place[0], 'Higher', ...place.slice(1), '--json'])
    expect([json.code, json.err, json.json().keptProperties]).toEqual([EXIT.ok, '', NAMES])
    expect(json.out).not.toContain(VALUE)
    const after = parseDocument((await ran(['show', ...place])).out).doc
    expect(after.nodes).toEqual(before.nodes)
    expect(after.edges).toEqual(before.edges)
    expect(after.settings).toEqual(before.settings)
  })

  it('scaffold names them beside what it says, and --json lists them apart from the files that it kept', async () => {
    const place = await of('keeps')
    const said = await ran(['scaffold', ...place, '--dry-run'])
    expect([said.code, said.err]).toEqual([EXIT.ok, LINE])
    expect(said.out).not.toContain(VALUE)
    const json = await ran(['scaffold', ...place, '--dry-run', '--json'])
    expect([json.code, json.err, json.json().keptProperties]).toEqual([EXIT.ok, '', NAMES])
    // Under "kept" a starter lists the files that a person changed: none in a dry run.
    expect(json.json().kept).toEqual([])
    const plain = await ran(['scaffold', ...(await of('plain')), '--dry-run', '--json'])
    expect([plain.err, plain.json().keptProperties]).toEqual(['', []])
    expect((await ran(['scaffold', ...(await of('plain')), '--dry-run'])).err).toBe('')
  })

  it('check names them in one line and stays at exit 0 for a sound drawing, and --json lists them', async () => {
    const place = await of('keeps')
    for (const one of [[], ['--in', 'main']]) {
      const said = await ran(['check', ...place, ...one])
      expect([said.code, said.err], one.join(' ')).toEqual([EXIT.ok, LINE])
      expect(said.out).not.toContain(VALUE)
      expect(said.out).not.toContain('this copy does not know')
      const json = await ran(['check', ...place, ...one, '--json'])
      expect([json.code, json.err], one.join(' ')).toEqual([EXIT.ok, ''])
      expect([json.json().keptProperties, json.json().keptPropertiesCount, json.json().findings], one.join(' ')).toEqual([NAMES, 6, []])
      expect(json.out).not.toContain(VALUE)
    }
  })

  it('check of a drawing with something wrong in its picture names them too, and exits as it did', async () => {
    const place = await of('crossed')
    const said = await ran(['check', ...place])
    expect([said.code, said.err]).toEqual([EXIT.refused, LINE])
    const json = await ran(['check', ...place, '--json'])
    expect([json.code, json.err, json.json().keptProperties]).toEqual([EXIT.refused, '', NAMES])
    expect(json.json().findings.length).toBeGreaterThan(0)
  })

  it('check of a drawing that keeps none prints no line and lists nothing', async () => {
    const place = await of('plain')
    const said = await ran(['check', ...place])
    expect([said.code, said.err]).toEqual([EXIT.ok, ''])
    expect((await ran(['check', ...place, '--json'])).json()).toMatchObject({ keptProperties: [], keptPropertiesCount: 0 })
  })

  it('a drawing that keeps none prints no line and lists nothing', async () => {
    const place = await of('plain')
    for (const command of ['show', 'outline']) {
      expect((await ran([command, ...place])).err).toBe('')
      expect((await ran([command, ...place, '--json'])).json().keptProperties).toEqual([])
    }
    const changed = await ran(['add-layer', place[0], 'Above', ...place.slice(1)])
    expect([changed.code, changed.err]).toEqual([EXIT.ok, ''])
    expect((await ran(['add-layer', place[0], 'Higher', ...place.slice(1), '--json'])).json().keptProperties).toEqual([])
  })
})

describe('a drawing that keeps properties on a saved view and on a diagram inside a shape', () => {
  it('show names them in the one line, a name that both carry once, and prints each where it stands', async () => {
    const doc = parseDocument(drawing('Docked', false)).doc
    doc.views.push({ id: 'v_dock', name: 'Dock', pose: { position: [0, 600, 400], target: [0, 0, 0], projection: 'perspective', zoom: 1 } })
    lay(doc.views[0], { tilt: 30, reviewed: true })
    lay(Object.values(doc.diagrams ?? {})[0], { reviewed: VALUE })
    const file = path.join(root, `docked${TECH.drawing.written}`)
    await writeFile(file, serializeDocument(doc))
    const said = await ran(['show', file])
    expect([said.code, said.err]).toEqual([EXIT.ok, 'Kept 2 properties this copy does not know: reviewed, tilt.'])
    const shown = parseDocument(said.out).doc
    expect(shown.views[0]).toMatchObject({ tilt: 30, reviewed: true })
    expect(Object.values(shown.diagrams ?? {})[0]).toMatchObject({ reviewed: VALUE })
  })
})

describe('the server and the tools of an agent', () => {
  const answer = async (method: string, at: string, body?: unknown): Promise<any> =>
    (await fetch(`${server.url}${at}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })).json()

  it('the server lists the names with a drawing it hands out, takes in or changes', async () => {
    expect((await answer('GET', '/api/diagrams/keeps')).keptProperties).toEqual(NAMES)
    expect((await answer('GET', '/api/diagrams/plain')).keptProperties).toEqual([])
    const sent = JSON.parse(await readFile(path.join(root, 'served', `keeps${TECH.drawing.written}`), 'utf8'))
    const made = await answer('POST', '/api/diagrams', { id: 'sent', document: sent })
    expect([made.keptProperties, made.warnings]).toEqual([NAMES, []])
    const changed = await answer('POST', '/api/diagrams/sent/ops', { ops: [{ op: 'addLayer', name: 'Roof' }] })
    expect(changed.keptProperties).toEqual(NAMES)
    expect(JSON.stringify(changed)).not.toContain(VALUE)
  })

  it('the server lists the names with what the check finds and with the outline', async () => {
    for (const at of ['/check', '/check?diagram=main', '/outline?format=json']) {
      const kept = await answer('GET', `/api/diagrams/keeps${at}`)
      expect([kept.keptProperties, kept.keptPropertiesCount], at).toEqual([NAMES, 6])
      expect(JSON.stringify(kept), at).not.toContain(VALUE)
      const plain = await answer('GET', `/api/diagrams/plain${at}`)
      expect([plain.keptProperties, plain.keptPropertiesCount], at).toEqual([[], 0])
      const many = await answer('GET', `/api/diagrams/many${at}`)
      expect([many.keptProperties, many.keptPropertiesCount], at).toEqual([manyNames(NAMED), MANY])
    }
  }, 120_000)

  describe('a tool that reads or checks a drawing', () => {
    let backend: Backend
    let client: Client
    let tools: ReturnType<typeof createMcpServer>

    beforeAll(async () => {
      backend = new Backend({ server: server.url })
      tools = createMcpServer(backend, { launch: () => true })
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
      client = new Client({ name: 'kept-said-test', version: '1.0.0' })
      await Promise.all([tools.connect(serverSide), client.connect(clientSide)])
    })

    afterAll(async () => {
      await client.close()
      await tools.close()
      await backend.close()
    })

    /** What an agent reads when it calls a tool: its blocks of text, each on lines of its own. */
    const called = async (name: string, args: Record<string, unknown>): Promise<string> => {
      const result = (await client.callTool({ name, arguments: args })) as { content: Array<{ text?: string }>; isError?: boolean }
      expect(result.isError, name).not.toBe(true)
      return result.content.map((block) => block.text ?? '').join('\n')
    }

    it.each([
      ['check_diagram', {}],
      ['check_diagram', { diagram: 'main' }],
      ['get_diagram', {}],
      ['get_diagram', { format: 'outline' }],
    ])('%s %j ends with the line, after an empty one', async (tool, args) => {
      const kept = await called(tool, { id: 'keeps', ...args })
      expect(kept.split('\n').slice(-2)).toEqual(['', LINE])
      expect(kept).not.toContain(VALUE)
      expect(await called(tool, { id: 'plain', ...args })).not.toContain('this copy does not know')
    })

    it('get_diagram with the whole document says the line last, in a block of its own', async () => {
      const result = (await client.callTool({ name: 'get_diagram', arguments: { id: 'keeps', format: 'json' } })) as { content: Array<{ text?: string }> }
      expect(result.content).toHaveLength(3)
      expect(result.content[2].text).toBe(LINE)
      expect(parseDocument(result.content[1].text ?? '').kept).toEqual(NAMES)
      const plain = (await client.callTool({ name: 'get_diagram', arguments: { id: 'plain', format: 'json' } })) as { content: Array<{ text?: string }> }
      expect(plain.content).toHaveLength(2)
    })

    it.each(['check_diagram', 'get_diagram'])('%s says in its own words what the last line names: the first 50, and a count of the rest', async (name) => {
      const { tools: listed } = await client.listTools()
      expect(listed.find((tool) => tool.name === name)?.description).toContain('a last line names the first 50 of them and counts the rest')
    })

    it('names the first 50 of many and counts the rest', async () => {
      expect((await called('get_diagram', { id: 'many' })).split('\n').at(-1)).toBe(manyLine(MANY))
      expect((await called('check_diagram', { id: 'many', diagram: 'main' })).split('\n').at(-1)).toBe(manyLine(MANY))
    }, 120_000)
  })

  it('the text of a tool that changed a drawing ends with the line', () => {
    const applied: Parameters<typeof appliedText>[0] = { id: 'x', revision: 2, results: [], warnings: [], summary: summarize(createDocument('X')) }
    expect(appliedText({ ...applied, keptProperties: ['animate', 'gloss'] }).split('\n').slice(-2)).toEqual(['', 'Kept 2 properties this copy does not know: animate, gloss.'])
    expect(appliedText({ ...applied, keptProperties: [] })).not.toContain('Kept')
    // A server of an earlier version says no list.
    expect(appliedText(applied)).not.toContain('Kept')
  })
})

describe('a drawing that keeps many properties', () => {
  /** A folder with one drawing that keeps n names, under the id "many". */
  async function many(n: number): Promise<string> {
    const dir = path.join(root, `many-${n}`)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, `many${TECH.drawing.written}`), keeping(n))
    return dir
  }

  it.each([49, 50, 51])('with %i names: the line and the list name the first 50 and say how many there are', async (n) => {
    const dir = await many(n)
    const said = await ran(['outline', 'many', '--dir', dir])
    expect([said.code, said.err]).toEqual([EXIT.ok, manyLine(n)])
    const json = (await ran(['outline', 'many', '--dir', dir, '--json'])).json()
    expect(json.keptProperties).toEqual(manyNames(n).slice(0, NAMED))
    expect(json.keptPropertiesCount).toBe(n)
    const checked = await ran(['check', 'many', '--dir', dir])
    expect([checked.code, checked.err]).toEqual([EXIT.ok, manyLine(n)])
    const checkedJson = (await ran(['check', 'many', '--dir', dir, '--json'])).json()
    expect([checkedJson.keptProperties, checkedJson.keptPropertiesCount]).toEqual([manyNames(n).slice(0, NAMED), n])
  })

  it('the line names the first 50 and says how many more: "and 1 more", "and 95,950 more"', () => {
    const line = (n: number): string | undefined => keptSaid(keptNamed(manyNames(n)))
    const first = manyNames(50).join(', ')
    expect(line(49)).toBe(`Kept 49 properties this copy does not know: ${manyNames(49).join(', ')}.`)
    expect(line(50)).toBe(`Kept 50 properties this copy does not know: ${first}.`)
    expect(line(51)).toBe(`Kept 51 properties this copy does not know: ${first} and 1 more.`)
    expect(line(MANY)).toBe(`Kept 96,000 properties this copy does not know: ${first} and 95,950 more.`)
    expect(first.split(', ')).toHaveLength(KEPT_NAMED)
  })

  it('the list of an answer is the first 50 names, with the count of all beside it', () => {
    expect(keptNamed(manyNames(49))).toEqual({ keptProperties: manyNames(49), keptPropertiesCount: 49 })
    expect(keptNamed(manyNames(51))).toEqual({ keptProperties: manyNames(50), keptPropertiesCount: 51 })
    expect(keptNamed(manyNames(MANY))).toEqual({ keptProperties: manyNames(50), keptPropertiesCount: MANY })
    expect(keptNamed([])).toEqual({ keptProperties: [], keptPropertiesCount: 0 })
  })

  it('the reader answers every name, as it did', () => {
    expect(parseDocument(keeping(51)).kept).toEqual(manyNames(51))
    expect(parseDocument(keeping(MANY)).kept).toHaveLength(MANY)
  }, 60_000)

  it.each([
    ['a file', async () => [path.join(await many(MANY), `many${TECH.drawing.written}`)]],
    ['a folder', async () => ['many', '--dir', await many(MANY)]],
    ['a server', async () => ['many', '--server', server.url]],
  ])('with 96,000 names in %s: a short line, and a short answer of a reading and of a change', async (_place, of) => {
    const place = await of()
    const said = await ran(['outline', ...place])
    expect([said.code, said.err]).toEqual([EXIT.ok, manyLine(MANY)])
    for (const command of [['outline', ...place], ['add-layer', place[0], 'Above', ...place.slice(1)], ['scaffold', ...place, '--dry-run']]) {
      const json = await ran([...command, '--json'])
      expect([json.code, json.err], command[0]).toEqual([EXIT.ok, ''])
      expect(json.json().keptProperties, command[0]).toEqual(manyNames(NAMED))
      expect(json.json().keptPropertiesCount, command[0]).toBe(MANY)
    }
    // What a change answers is as long as that of a small drawing, give or take the 50 names.
    const changed = await ran(['add-layer', place[0], 'Higher', ...place.slice(1), '--json'])
    expect(changed.out.length).toBeLessThan(2_000)
    expect((await ran(['add-layer', place[0], 'Highest', ...place.slice(1)])).err).toBe(manyLine(MANY))
  }, roomFor(38))

  it('the server lists the first 50 and counts them all, in every answer that names them', async () => {
    const answer = async (method: string, at: string, body?: unknown): Promise<string> =>
      (await fetch(`${server.url}${at}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })).text()
    const fetched = JSON.parse(await answer('GET', '/api/diagrams/many'))
    expect([fetched.keptProperties, fetched.keptPropertiesCount]).toEqual([manyNames(NAMED), MANY])
    const changed = await answer('POST', '/api/diagrams/many/ops', { ops: [{ op: 'addLayer', name: 'Roof' }] })
    expect(changed.length).toBeLessThan(2_000)
    expect([JSON.parse(changed).keptProperties, JSON.parse(changed).keptPropertiesCount]).toEqual([manyNames(NAMED), MANY])
    const undone = await answer('POST', '/api/diagrams/many/undo')
    expect(undone.length).toBeLessThan(2_000)
    expect(JSON.parse(undone).keptPropertiesCount).toBe(MANY)
    const small = JSON.parse(await answer('GET', '/api/diagrams/keeps'))
    expect([small.keptProperties, small.keptPropertiesCount]).toEqual([NAMES, 6])
    expect(JSON.parse(await answer('GET', '/api/diagrams/plain')).keptPropertiesCount).toBe(0)
  }, 120_000)

  it('the text of a tool names the first 50 and counts the rest', () => {
    const applied: Parameters<typeof appliedText>[0] = { id: 'x', revision: 2, results: [], warnings: [], summary: summarize(createDocument('X')) }
    expect(appliedText({ ...applied, keptProperties: manyNames(NAMED), keptPropertiesCount: MANY } as Parameters<typeof appliedText>[0]).split('\n').at(-1)).toBe(manyLine(MANY))
    // A server that lists every name and counts none: the line is as short.
    expect(appliedText({ ...applied, keptProperties: manyNames(MANY) }).split('\n').at(-1)).toBe(manyLine(MANY))
  })
})

describe('the pages that tell of a kept property', () => {
  const PAGES = ['docs/cli.md', 'docs/api.md', 'skills/superglass/run-and-commands.md']
  /** A page as one line: a sentence of it is found wherever its lines break. */
  const page = async (file: string): Promise<string> => (await readFile(path.resolve(__dirname, '..', file), 'utf8')).replace(/\s+/g, ' ')

  it.each(PAGES)('%s says that it is kept by value, and not as it was written', async (file) => {
    const text = await page(file)
    expect(text).not.toMatch(/(?:kept|keeps) as (?:they were |it was )?written/)
    expect(text).toMatch(/(?:kept, by|kept by|keeps by) value/)
    expect(text).toContain('a number written `2.0` comes back `2`')
  })

  it('docs/mcp.md says of the two tools that read what their last line names: the first 50, and a count of the rest', async () => {
    const rows = (await readFile(path.resolve(__dirname, '../docs/mcp.md'), 'utf8')).split('\n')
    for (const tool of ['get_diagram', 'check_diagram']) {
      const row = rows.find((line) => line.startsWith(`| \`${tool}\` |`))
      expect(row, tool).toContain('a last line names the first 50 of them and counts the rest')
    }
  })

  it.each(['docs/ARCHITECTURE.md'])('%s says that with --json the names are a list and no line', async (file) => {
    expect(await page(file)).toMatch(/in one line[^.]*\(with `--json`: in the list `keptProperties`\)/)
  })

  it('a kept number comes back by its value, as the pages say: 2.0 comes back 2', () => {
    const written = drawing('Keeps', true).replace('"Zoom": 2', '"Zoom": 2.0')
    expect(written).toContain('"Zoom": 2.0')
    const back = serializeDocument(parseDocument(written).doc)
    expect(back).toMatch(/"Zoom": 2\n/)
    expect(back).not.toContain('2.0')
  })

  it('docs/cli.md does not say that every property of an unknown name is kept', async () => {
    const text = await page('docs/cli.md')
    expect(text).toContain('Only those under a plain name of letters and digits whose value is a short text of one line, a number or true or false are kept')
    // What the sentence leaves out is left out by the reading too: a name that is not plain, a value that is a list.
    const written = drawing('Keeps', true).replace('"Zoom": 2', '"Zoom": 2, "zoom_level": 3, "zooms": [1]')
    const read = parseDocument(written)
    expect(read.kept).toEqual(NAMES)
    expect(read.warnings.join('\n')).toMatch(/zoom_level[\s\S]*zooms|zooms[\s\S]*zoom_level/)
  })
})

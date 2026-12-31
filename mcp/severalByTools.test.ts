import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ArchClient } from '../cli/client'
import type { ExportRequestOptions, Sheet } from '../server'
import { mcpSession } from './testing/mcpSession'
import type { McpSession } from './testing/mcpSession'

/**
 * One call over several diagrams: `ids` in place of `id`. The town of these rows has ten diagrams: seven with
 * nothing to look at, two with a connector that lies across a shape, and one file that holds no diagram.
 */

type Raw = Record<string, unknown>

const CLEAN = ['bakery', 'bike-shop', 'library', 'market', 'pond', 'school', 'tram']
const NOT_READ = 'cellar'

const shape = (id: string, x: number, more: Raw = {}): Raw => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x, z: 0 }, size: { width: 120, depth: 80 }, ...more })
/** Three shapes in a row with a straight connector from the first to the last, through the second. */
const across = (more: Raw = {}, of = ''): Raw[] => [shape(`mill${of}`, 0, more), shape(`oven${of}`, 220, more), shape(`shop${of}`, 440, more), { op: 'connect', from: `mill${of}`, to: `shop${of}`, routing: 'straight', ...more }]

let town: McpSession

beforeAll(async () => {
  town = await mcpSession('several-by-tools-')
  const made = async (id: string, ops: Raw[]): Promise<void> => {
    const answer = await town.call('create_diagram', { name: id, id, ops })
    if (answer.isError) throw new Error(answer.text)
  }
  for (const id of CLEAN) await made(id, [shape('door', 0), shape('desk', 300), { op: 'connect', from: 'door', to: 'desk' }])
  await made('mill', across())
  await made('station', [...across(), { op: 'createSubDiagram', shape: 'mill' }, ...across({ diagram: 'g1' }, '2')])
  await writeFile(path.join(town.dir, `${NOT_READ}.superglass.json`), 'no diagram')
}, 60_000)

afterAll(() => town.close())

const TOOLS_WITH_IDS: Array<[string, Raw]> = [
  ['check_diagram', {}],
  ['apply_ops', { ops: [{ op: 'fix', everywhere: true }] }],
  ['screenshot_diagram', {}],
  ['export_diagram', { format: 'json' }],
]

describe.each(TOOLS_WITH_IDS)('%s asked of several', (tool, args) => {
  it('takes one of "id" and "ids", and says so of both and of neither', async () => {
    const both = await town.call(tool, { id: 'pond', ids: ['tram'], ...args })
    expect([both.isError, both.text]).toEqual([true, 'Give "id" or "ids", not both: "id" is one diagram, "ids" is a list of them or "all".'])
    const neither = await town.call(tool, args)
    expect([neither.isError, neither.text]).toEqual([true, 'Give "id" for one diagram, or "ids" for several: a list of them or "all".'])
  })

  it('says what "ids" takes where it is a word or an empty list', async () => {
    const word = await town.call(tool, { ids: 'pond', ...args })
    expect([word.isError, word.text]).toEqual([true, expect.stringContaining('"ids" takes a list of 1 to 1000 diagrams, such as ["shop", "mill"], or the word "all".')])
    const none = await town.call(tool, { ids: [], ...args })
    expect([none.isError, none.text]).toEqual([true, expect.stringContaining('at ids')])
  })
})

describe('check_diagram of several', () => {
  it('counts first, then has one line for each that needs a look and none for a clean one', async () => {
    const { isError, text } = await town.call('check_diagram', { ids: 'all' })
    expect(isError).toBeFalsy()
    const lines = text.split('\n')
    expect(lines[0]).toBe('10 diagrams checked: 7 clean, 2 with 3 things to look at, 1 not read.')
    expect(lines.slice(1).map((line) => line.split(':')[0])).toEqual(['mill', 'station', NOT_READ, 'All of one', 'All 3 things to look at can be fixed with no shape moved'])
    expect(lines[1]).toMatch(/^mill: 1 thing to look at \(1 diagram\): Connector .*"oven"/)
    expect(lines[2]).toMatch(/^station: 2 things to look at \(2 diagrams\)\. The first: Connector /)
    expect(lines[3]).toMatch(/^cellar: not done: /)
    expect(lines[4]).toBe('All of one: check_diagram {"id": "station"}')
    for (const clean of CLEAN) expect(text).not.toContain(clean)
  })

  it('takes names, looks at a diagram that is named twice once, and goes on after one that is not there', async () => {
    const { isError, text } = await town.call('check_diagram', { ids: ['Pond', 'pond', 'moon', 'tram'] })
    expect(isError).toBeFalsy()
    expect(text.split('\n')).toEqual(['3 diagrams checked: 2 clean, 1 not read.', expect.stringMatching(/^moon: not done: There is no diagram called "moon".*list_diagrams/)])
  })

  it('is an error where none of them could be looked at', async () => {
    const { isError, text } = await town.call('check_diagram', { ids: ['moon', 'sun'] })
    expect(isError).toBe(true)
    expect(text).toMatch(/^2 diagrams checked: 2 not read\.\nmoon: not done: /)
  })

  it('begins no further diagram once the caller has gone', async () => {
    const turns = async (): Promise<void> => {
      for (let turn = 0; turn < 50; turn++) await new Promise((next) => setImmediate(next))
    }
    const caller = new AbortController()
    const begun: string[] = []
    const real = ArchClient.prototype.check
    const spy = vi.spyOn(ArchClient.prototype, 'check').mockImplementation(async function (this: ArchClient, id, ...rest) {
      begun.push(id)
      if (begun.length === 2) {
        caller.abort()
        await turns()
      }
      return real.call(this, id, ...rest)
    })
    await expect(town.client.callTool({ name: 'check_diagram', arguments: { ids: CLEAN } }, undefined, { signal: caller.signal })).rejects.toThrow()
    // One that is asked now is answered after whatever the first call would still have begun.
    await turns()
    await town.call('check_diagram', { ids: ['tram'] })
    spy.mockRestore()
    expect(begun).toEqual([CLEAN[0], CLEAN[1], 'tram'])
  })

  it('tells the server that nobody waits for a sheet once the caller has gone', async () => {
    const caller = new AbortController()
    const handed: Array<AbortSignal | undefined> = []
    const spy = vi.spyOn(ArchClient.prototype, 'sheet').mockImplementation(async (_of, _options, signal) => {
      handed.push(signal)
      caller.abort()
      for (let turn = 0; turn < 50; turn++) await new Promise((next) => setImmediate(next))
      throw new Error('called off')
    })
    await expect(town.client.callTool({ name: 'screenshot_diagram', arguments: { ids: CLEAN } }, undefined, { signal: caller.signal })).rejects.toThrow()
    spy.mockRestore()
    expect(handed.map((signal) => signal?.aborted)).toEqual([true])
  })

  it('leaves "diagram" to a call of one', async () => {
    const { isError, text } = await town.call('check_diagram', { ids: ['station'], diagram: 'g1' })
    expect([isError, text]).toEqual([true, '"diagram" is of one diagram: leave it out, or ask for that diagram alone by its "id".'])
  })
})

describe('apply_ops of several', () => {
  const revisionOf = async (id: string): Promise<number> => (await town.backend.connect()).client.get(id).then(({ revision }) => revision)
  const lamp = (id: string): Raw => ({ op: 'addShape', id, kind: 'cylinder', label: 'lamp', position: { x: 0, z: 600 } })

  it('applies the batch to each, whole or not at all, and says the refusal of one in its own line', async () => {
    // Only the station has a diagram inside, so the second operation is refused by every other.
    const before = await revisionOf('pond')
    const { isError, text } = await town.call('apply_ops', { ids: ['pond', 'station'], ops: [lamp('n90'), { ...lamp('n91'), diagram: 'g1' }] })
    expect(isError).toBeFalsy()
    expect(text.split('\n')).toEqual(['Applied the batch to 1 of 2 diagrams: each takes all of it or none.', 'Changed: station.', expect.stringMatching(/^pond: not changed: /)])
    expect(await revisionOf('pond')).toBe(before)
    expect((await town.call('get_diagram', { id: 'pond' })).text).not.toContain('n90')
    expect((await town.call('get_diagram', { id: 'station' })).text).toContain('n90')
  })

  it('changes a diagram that two of the names find once', async () => {
    const before = await revisionOf('tram')
    const { text } = await town.call('apply_ops', { ids: ['tram', 'Tram'], ops: [{ op: 'setSettings', background: '#102030' }] })
    expect(text).toBe('Applied the batch to 1 of 1 diagram: each takes all of it or none.\nChanged: tram.')
    expect(await revisionOf('tram')).toBe(before + 1)
  })

  it('tries the batch on each and changes none with "dryRun"', async () => {
    const before = await Promise.all(CLEAN.map(revisionOf))
    const { text } = await town.call('apply_ops', { ids: CLEAN, ops: [lamp('n95')], dryRun: true })
    expect(text).toBe(`Dry run: nothing was changed. The batch would be applied to 7 of 7 diagrams.\nWould change: ${CLEAN.join(', ')}.`)
    expect(await Promise.all(CLEAN.map(revisionOf))).toEqual(before)
  })

  it('says a refusal that all of them meet once, as an error', async () => {
    const { isError, text } = await town.call('apply_ops', { ids: CLEAN, ops: [{ op: 'removeShape', shape: 'whale' }] })
    expect(isError).toBe(true)
    const lines = text.split('\n')
    expect(lines[0]).toBe('Applied the batch to 0 of 7 diagrams: each takes all of it or none.')
    expect(lines).toHaveLength(2)
    expect(lines[1]).toMatch(/^bakery, bike-shop, .*: not changed: .*whale/)
  })

  it('leaves "ifRevision" to a call of one', async () => {
    const { isError, text } = await town.call('apply_ops', { ids: ['pond'], ops: [lamp('n96')], ifRevision: 1 })
    expect([isError, text]).toEqual([true, '"ifRevision" is of one diagram: leave it out, or ask for that diagram alone by its "id".'])
  })

  it('takes the call that the check of several ends with, after which all of them are clean', async () => {
    const last = (await town.call('check_diagram', { ids: ['mill', 'station'] })).text.split('\n').at(-1)!
    const call = JSON.parse(last.slice(last.indexOf('apply_ops ') + 'apply_ops '.length)) as Raw
    expect(call.ids).toEqual(['mill', 'station'])
    expect((await town.call('apply_ops', call)).text.split('\n')[0]).toBe('Applied the batch to 2 of 2 diagrams: each takes all of it or none.')
    expect((await town.call('check_diagram', { ids: ['mill', 'station'] })).text).toBe('2 diagrams checked: 2 clean.')
  })
})

describe('screenshot_diagram of several', () => {
  /** The server as it answers for a sheet, with no browser: every cell is drawn but those of a diagram that is not read. */
  function drawnBy() {
    const asked: Array<{ of: string[]; options: unknown }> = []
    vi.spyOn(ArchClient.prototype, 'sheet').mockImplementation(async (of, options): Promise<Sheet> => {
      asked.push({ of: of.map(({ id, diagram }) => `${id}${diagram === undefined ? '' : `/${diagram}`}`), options })
      return { bytes: new Uint8Array([1, 2, 3]), width: 2400, height: 900, cells: of.map(({ id, diagram = null }) => ({ id, diagram, ...(id === NOT_READ ? { ok: false, error: 'It holds no diagram.', status: 400 } : { ok: true, name: id, ...(options.view === 'clearest' && { seenFrom: id === 'pond' ? 'the usual view' : '35 degrees round, 60 up' }) }) })) }
    })
    return asked
  }
  afterEach(() => vi.restoreAllMocks())

  it('answers ONE picture of every diagram on every level, and says what stands in it in words', async () => {
    const asked = drawnBy()
    const { isError, content, text } = await town.call('screenshot_diagram', { ids: 'all', everyLevel: true })
    expect(isError).toBeFalsy()
    expect(content.map(({ type }) => type)).toEqual(['image', 'text'])
    expect(asked).toHaveLength(1)
    expect(asked[0].of).toEqual(expect.arrayContaining([...CLEAN, 'mill', 'station', 'station/g1', NOT_READ]))
    expect(asked[0].options).toEqual({ mode: '3d', labelMode: 'billboard' })
    const lines = text.split('\n')
    expect(lines[0]).toMatch(/^11 diagrams in one picture, row by row: .*station, station \[g1\] "Inside mill"/)
    expect(lines[1]).toMatch(/^cellar: not drawn: /)
    expect(lines[2]).toMatch(/^One of them, larger: screenshot_diagram \{"id": "/)
    expect(lines).toHaveLength(3)
  })

  it('shows a part from where the call says, and says how to ask for the rest', async () => {
    const asked = drawnBy()
    const first = await town.call('screenshot_diagram', { ids: ['pond', 'tram', 'market'], most: 2, view: '2d' })
    expect(first.text.split('\n').slice(0, 2)).toEqual(['Diagrams 1 to 2 of 3 in one picture, row by row: pond, tram.', '1 more: the same call with "from": 3.'])
    const rest = await town.call('screenshot_diagram', { ids: ['pond', 'tram', 'market'], most: 2, view: '2d', from: 3 })
    expect(rest.text).toBe('Diagram 3 of 3 in one picture, row by row: market.')
    expect(asked).toEqual([{ of: ['pond', 'tram'], options: { mode: '2d' } }, { of: ['market'], options: { mode: '2d' } }])
    const past = await town.call('screenshot_diagram', { ids: ['pond', 'tram'], from: 3 })
    expect([past.isError, past.text]).toEqual([true, '"from" is 3, and there are 2 diagrams.'])
  })

  it('says from where each is seen where their clearest views differ, and gives the call for one from there', async () => {
    drawnBy()
    const { text } = await town.call('screenshot_diagram', { ids: ['pond', 'tram'], camera: 'clearest' })
    expect(text.split('\n').slice(1)).toEqual([
      'Each is seen from its own clearest view: pond from the usual view; tram from 35 degrees round, 60 up.',
      'One of them, larger: screenshot_diagram {"id": "pond", "camera": "clearest"}',
    ])
  })

  it('takes every level of one diagram by its "id"', async () => {
    const asked = drawnBy()
    const { text } = await town.call('screenshot_diagram', { id: 'station', everyLevel: true, camera: 'top', labels: 'flat' })
    expect(asked).toEqual([{ of: ['station', 'station/g1'], options: { mode: '3d', view: 'top', labelMode: 'flat' } }])
    expect(text).toMatch(/^2 diagrams in one picture/)
  })

  it('refuses what shows a part or a size of one diagram, and "from" where one diagram is asked for', async () => {
    const asked = drawnBy()
    const part = await town.call('screenshot_diagram', { ids: ['pond', 'tram'], layer: 'l1', width: 800 })
    expect([part.isError, part.text]).toEqual([true, 'One picture of several shows whole diagrams, each at one size: leave "layer", "width" out.'])
    const one = await town.call('screenshot_diagram', { id: 'pond', from: 2 })
    expect([one.isError, one.text]).toEqual([true, '"from" and "most" are of one picture of several diagrams: give "ids" or "everyLevel": true with them.'])
    expect(asked).toEqual([])
  })

  it('says which word of the call changed nothing, once where it is the same for all that were drawn', async () => {
    const NAMES = '"labels" changed nothing: the flat view draws every name as the drawing has it. It is for the 3D view.'
    const saying = (of: readonly string[]) => vi.spyOn(ArchClient.prototype, 'sheet').mockImplementation(async (cells): Promise<Sheet> => ({
      bytes: new Uint8Array([1, 2, 3]), width: 2400, height: 900,
      cells: cells.map(({ id }) => ({ id, diagram: null, name: id, ok: true, ...(of.includes(id) && { said: [NAMES.replace('"labels"', '"options.labelMode"')] }) })),
    }))
    const sheet = saying(['pond', 'tram'])
    const all = await town.call('screenshot_diagram', { ids: ['pond', 'tram'], view: '2d', labels: 'flat' })
    expect(sheet.mock.calls[0][1]).toEqual({ mode: '2d', labelMode: 'flat' })
    expect(all.text.split('\n').slice(1)).toEqual([NAMES, 'One of them, larger: screenshot_diagram {"id": "pond", "view": "2d"}'])
    saying(['tram'])
    const one = await town.call('screenshot_diagram', { ids: ['pond', 'tram'], view: '2d', camera: 'Deck' })
    expect(one.text.split('\n')[1]).toBe(`tram: ${NAMES}`)
  })

  it('is an error where none of them could be drawn', async () => {
    drawnBy()
    const { isError, content, text } = await town.call('screenshot_diagram', { ids: [NOT_READ] })
    expect([isError, content.length]).toEqual([true, 1])
    expect(text).toMatch(/^1 diagram in one picture, row by row: cellar\.\ncellar: not drawn: /)
  })
})

describe('export_diagram of several', () => {
  const exports = (): string => path.join(town.dir, 'exports')

  it('takes "camera" as another name for "view", of one diagram and of several, and refuses two that differ', async () => {
    const one = await town.call('export_diagram', { id: 'pond', format: 'svg', options: { camera: 'top' } })
    expect(one.text).toContain('"options.camera" changed nothing: an SVG is flat, seen from above.')
    const spy = vi.spyOn(ArchClient.prototype, 'export')
    await town.call('export_diagram', { ids: ['pond'], format: 'svg', options: { camera: 'top' } })
    expect(spy.mock.calls.map(([, , options]) => options)).toEqual([{ view: 'top' }])
    spy.mockRestore()
    for (const of of [{ id: 'pond' }, { ids: ['pond', 'tram'] }]) {
      const two = await town.call('export_diagram', { ...of, format: 'svg', options: { camera: 'clearest', view: 'front' } })
      expect([two.isError, two.text]).toEqual([true, '"options.camera" is another name for "options.view", and the two differ: "clearest" and "front". Send one of them.'])
    }
  })

  it('writes a file for each diagram, says the folder and the names, and hands none of the text back', async () => {
    const { isError, content, text } = await town.call('export_diagram', { ids: ['pond', 'station', NOT_READ], everyLevel: true, format: 'svg' })
    expect(isError).toBeFalsy()
    expect(content).toHaveLength(1)
    const lines = text.split('\n')
    expect(lines[0]).toMatch(/^Wrote 3 of 4 files into .*exports \([\d.]+ kB\): pond\.svg, station\.svg, station--g1-inside-mill\.svg\.$/)
    expect(lines.slice(1)).toEqual([expect.stringMatching(/^cellar: not done: /)])
    expect((await readdir(exports())).sort()).toEqual(['pond.svg', 'station--g1-inside-mill.svg', 'station.svg'])
    expect(await readFile(path.join(exports(), 'station--g1-inside-mill.svg'), 'utf8')).toContain('<svg')
  })

  it('leaves a drawing that stands under the name as it is where several are written as JSON', async () => {
    const first = await town.call('export_diagram', { ids: ['pond'], format: 'json' })
    const file = path.join(exports(), /: (\S+)\.$/.exec(first.text)![1])
    await writeFile(file, 'gone on with')
    const { isError, text } = await town.call('export_diagram', { ids: ['pond', 'tram'], format: 'json' })
    expect(isError).toBeFalsy()
    expect(text.split('\n')).toEqual([expect.stringMatching(/^Wrote 1 of 2 files into /), 'pond: not done: a drawing of that name is in the exports folder already, and it was left as it is. Export this one alone to replace it.'])
    expect(await readFile(file, 'utf8')).toBe('gone on with')
    expect((await town.call('export_diagram', { id: 'pond', format: 'json' })).isError).toBeFalsy()
    expect(await readFile(file, 'utf8')).toContain('"nodes"')
  })

  it('names the file of another kind after it, and gives each diagram the options', async () => {
    const seen: ExportRequestOptions[] = []
    const real = ArchClient.prototype.export
    const spy = vi.spyOn(ArchClient.prototype, 'export').mockImplementation(function (this: ArchClient, id, format, options, ...rest) {
      seen.push(options ?? {})
      return real.call(this, id, format, options, ...rest)
    })
    const { text } = await town.call('export_diagram', { ids: ['pond', 'tram'], what: 'document', format: 'md' })
    spy.mockRestore()
    expect(text).toMatch(/: pond-document\.md, tram-document\.md\.$/)
    expect(seen).toEqual([{ what: 'document' }, { what: 'document' }])
  })

  it('says what each file said: once where it is the same for all, else behind the name of its diagram', async () => {
    const DECK = '"options.view" changed nothing: the slides are flat, seen from above. With "options.includeView" the deck opens with a picture of the view.'
    const alike = await town.call('export_diagram', { ids: ['pond', 'tram'], format: 'pptx', options: { view: 'top' } })
    expect(alike.text.split('\n')).toEqual([expect.stringMatching(/^Wrote 2 of 2 files into /), DECK])
    expect((await town.call('export_diagram', { id: 'pond', format: 'pptx', options: { view: 'top' } })).text.split('\n').slice(1)).toEqual([DECK])
    await town.call('apply_ops', { id: 'tram', ops: [{ op: 'setSettings', layersApart: true }] })
    const apart = await town.call('export_diagram', { ids: ['pond', 'tram'], format: 'svg', options: { layerNames: true } })
    await town.call('undo_change', { id: 'tram' })
    expect(apart.text.split('\n').slice(1)).toEqual([expect.stringMatching(/^pond: "options\.layerNames" changed nothing: /)])
  })

  it('says from where the clearest view sees each, and what another camera hides under the name of its diagram', async () => {
    const answers: Record<string, { camera?: string; seenFrom?: string }> = {}
    const spy = vi.spyOn(ArchClient.prototype, 'export').mockImplementation(async (id) => ({ bytes: new Uint8Array(3), mime: 'image/png', filename: `${id}.png`, renderer: 'browser', ...answers[id] }))
    const under = async (ids: string[]): Promise<string[]> => (await town.call('export_diagram', { ids, format: 'png', options: { camera: 'clearest' } })).text.split('\n').slice(1)
    Object.assign(answers, { pond: { camera: 'Taken from the usual view: all is seen.', seenFrom: 'the usual view' }, tram: { camera: 'Taken from 35 degrees round, 60 up.', seenFrom: '35 degrees round, 60 up' }, market: { camera: 'Taken from the usual view.', seenFrom: 'the usual view' } })
    expect(await under(['pond', 'tram'])).toEqual(['Each is seen from its own clearest view: pond from the usual view; tram from 35 degrees round, 60 up.'])
    expect(await under(['pond', 'market'])).toEqual(['Each is seen from the usual view.'])
    expect(await under(['pond'])).toEqual(['Taken from the usual view: all is seen.'])
    Object.assign(answers, { pond: {}, tram: { camera: 'Names hidden in this picture: 2.' } })
    expect(await under(['pond', 'tram'])).toEqual(['tram: Names hidden in this picture: 2.'])
    spy.mockRestore()
  })

  it('says what the server says of a file beside its options too', async () => {
    const said = (id: string): string => (id === 'pond' ? 'One picture is not here.' : '')
    const spy = vi.spyOn(ArchClient.prototype, 'export').mockImplementation(async (id) => ({ bytes: new Uint8Array(3), mime: 'image/svg+xml', filename: `${id}.svg`, renderer: 'node', said: said(id) }))
    const { text } = await town.call('export_diagram', { ids: ['pond', 'tram'], format: 'svg' })
    spy.mockRestore()
    expect(text.split('\n').slice(1)).toEqual(['pond: One picture is not here.'])
  })

  it('has eight lines at the most for what the files said, and then counts the rest', async () => {
    const spy = vi.spyOn(ArchClient.prototype, 'export').mockImplementation(async (id) => ({ bytes: new Uint8Array(3), mime: 'image/png', filename: `${id}.png`, renderer: 'browser', camera: `Names hidden in ${id}.` }))
    const lines = (await town.call('export_diagram', { ids: [...CLEAN, 'mill', 'station'], format: 'png' })).text.split('\n')
    spy.mockRestore()
    expect(lines).toHaveLength(10)
    expect(lines.at(-1)).toBe('1 more sentence, of station: ask for one of them alone to read what is said of it.')
  })

  it.each([
    [{ ids: ['pond'], format: 'svg', path: 'one.svg' }, '"path" names one file. Leave it out: the files of several go into the exports folder, each named after its diagram.'],
    [{ ids: ['pond'], format: 'svg', options: { diagram: 'g1' } }, '"diagram" is of one diagram: leave it out, or ask for that diagram alone by its "id".'],
    [{ id: 'pond', everyLevel: true, format: 'pdf' }, 'A pdf holds every level already, each in a section of its own: leave "everyLevel" out.'],
    [{ id: 'pond', everyLevel: true, format: 'md', what: 'story' }, 'A scenario, a story and a movie are of the main diagram: leave "everyLevel" out.'],
  ])('%j is refused before anything is written', async (args, sentence) => {
    const before = await readdir(exports())
    const { isError, text } = await town.call('export_diagram', args)
    expect([isError, text]).toEqual([true, sentence])
    expect(await readdir(exports())).toEqual(before)
  })

  it('names the camera by the word that was sent, in every format, of one diagram and of several', async () => {
    const spy = vi.spyOn(ArchClient.prototype, 'export').mockImplementation(async (id, format) => ({ bytes: new Uint8Array(3), mime: 'application/octet-stream', filename: `${id}.${format}`, renderer: 'node' }))
    for (const format of ['png', 'jpeg', 'webp', 'mp4', 'gif', 'webm', 'svg', 'glb', 'pptx', 'json']) {
      for (const of of [{ id: 'pond' }, { ids: ['market'] }]) {
        const { text } = await town.call('export_diagram', { ...of, format, options: { camera: 'front', mode: '2d' } })
        expect(text, format).toContain('"options.camera"')
        expect(text, format).not.toContain('"options.view"')
      }
    }
    spy.mockRestore()
  })

  it('names it so in a refusal of the server too', async () => {
    const spy = vi.spyOn(ArchClient.prototype, 'export').mockImplementation(async () => Promise.reject(new Error('"options.view" is no camera.')))
    for (const of of [{ id: 'pond' }, { ids: ['pond', 'tram'] }]) expect((await town.call('export_diagram', { ...of, format: 'svg', options: { camera: 'nowhere' } })).text).toContain('"options.camera" is no camera.')
    expect((await town.call('export_diagram', { id: 'pond', format: 'svg', options: { view: 'nowhere' } })).text).toContain('"options.view" is no camera.')
    spy.mockRestore()
  })
})

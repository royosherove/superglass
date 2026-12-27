import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyOps, describeFactory, FACTORY_LENS_IDS, whatWasTried } from '../src/api'
import { runScenario } from '../src/api/factory'
import { readDown } from '../src/api/readDown'
import { documentRefused } from '../src/api/document/asks'
import { designDocument } from '../src/api/document/build'
import { documentMarkdown } from '../src/api/document/markdown'
import { bottleneckDocument, bottleneckText, inLineAt } from '../src/factory/bottleneck'
import { readFactory, readRun, simulate } from '../src/factory/engine'
import { traceText } from '../src/factory/observe'
import { numbersNobodySet, resultsText, verdict, verdictText } from '../src/factory/simulate'
import { buildStoryboard, storyScript } from '../src/factory/story'
import { constraintOf } from '../src/factory/waits'
import { FREE_ITS_PLACE } from '../src/factory/words'
import type { ArchDocument, WhatIf } from '../src/model/types'
import { startServer } from './app'
import type { RunningServer } from './app'
import { EXPORT_WHATS, notExportedAs } from './render'
import { follow } from './testing/follow'

/**
 * What the specification adds to the server (docs/design/ai-factory-spec.md, 12.3 and 13), over HTTP as a
 * client would use it: a run by its part and with a what-if, what is exported besides the diagram, the
 * interface operations are applied for, and a step that is not there.
 */

let root: string
let running: RunningServer
let base: string

const OPS = async (): Promise<unknown[]> => JSON.parse(await readFile(new URL('../skills/superglass/examples/ticket-line.ops.json', import.meta.url), 'utf8')) as unknown[]
const STORY = async (): Promise<Record<string, unknown>> => JSON.parse(await readFile(new URL('../skills/superglass/examples/ticket-line.scenario.json', import.meta.url), 'utf8')) as Record<string, unknown>

interface Answer {
  status: number
  headers: Headers
  body: any
}

async function call(method: string, pathname: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
  const response = await fetch(base + pathname, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const type = response.headers.get('content-type') ?? ''
  return { status: response.status, headers: response.headers, body: type.includes('json') ? await response.json() : await response.text() }
}

/** A mark that a reader of Markdown reads as more than a letter, by its number. */
const sign = (...codes: number[]): string => String.fromCodePoint(...codes)

/** A run of backticks. */
const ticks = (count: number): string => sign(96).repeat(count)

/** The fence of a block of plain text around a text that holds no backtick. */
const FENCE = ticks(3)

/** The lines of a text that are, after their blanks, backticks alone. */
const backticksAlone = (text: string): string[] => text.split('\n').filter((line) => /^[ \t]*`+[ \t]*$/.test(line))

/** The longest run of backticks in a text. */
const longestRun = (text: string): number => Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length))

const document = async (id = 'ticket-line'): Promise<ArchDocument> => (await call('GET', `/api/diagrams/${id}`)).body.document as ArchDocument

/** A tab of the app on a diagram: its event stream, which the row holds open by what this returns until it says `close`. */
const tab = (id: string, client: string): Promise<{ close: () => void }> => follow(base, id, client)

/** What a tab reports of its view, in the interface given. */
const viewIn = (appMode: 'factory' | 'basic'): Record<string, unknown> => ({
  selection: { shapes: [], connectors: [] },
  shown: null,
  focusLayers: [],
  activeLayer: null,
  openDiagram: null,
  viewMode: '3d',
  appMode,
  factoryView: 'build',
  scenario: null,
  playing: false,
  time: 0,
  beat: 0,
  run: { status: 'none', headline: '' },
})

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-surface-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir })
  base = running.url
  expect((await call('POST', '/api/diagrams', { name: 'Ticket line', ops: await OPS() })).status).toBe(201)
  const set = await call('POST', '/api/diagrams/ticket-line/ops', {
    ops: [
      { ...(await STORY()), op: 'setScenario', scenario: 'Ticket to merged pull request' },
      { op: 'setScenario', scenario: 'A busy day', load: 'stream', clock: { lasts: 28_800 }, whatIfs: [{ name: 'Two reviewers', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] }] },
    ],
  })
  expect(set.status).toBe(200)
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('POST /api/diagrams/:id/runs: a run by its part, with a what-if', () => {
  it('runs the lead alone or the load, the load by default when the scenario has one, and says which', async () => {
    const lead = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', part: 'lead' })
    const load = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', part: 'load' })
    const usual = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day' })
    expect([lead.status, load.status, usual.status]).toEqual([200, 200, 200])
    expect(lead.body.part).toBe('lead')
    expect(lead.body.totals.started).toBe(1)
    expect(load.body.part).toBe('load')
    expect(load.body.totals.started).toBeGreaterThan(1)
    expect(usual.body.part).toBe('load')
    expect(usual.body.totals).toEqual(load.body.totals)
    // A scenario that sends one piece of work has no load: its run is the lead's.
    const told = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'Ticket to merged pull request' })
    expect(told.body.part).toBe('lead')
    // The first line of the text is the headline the strip shows, whichever part it is of.
    for (const ran of [lead, load, told]) expect(ran.body.text.split('\n')[0]).toBe(ran.body.headline)
  })

  it('runs with a what-if of the scenario by name or id, names it before the headline, and compares with no what-if', async () => {
    const tried = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', whatIf: 'two reviewers', compare: 'noWhatIf' })
    expect(tried.status).toBe(200)
    expect(tried.body.whatIf).toBe('Two reviewers')
    // What the strip shows: the what-if before the headline.
    expect(tried.body.text.split('\n')[0]).toBe(`What if: Two reviewers · ${tried.body.headline}`)
    expect(tried.body.comparison.what).toBe('noWhatIf')
    const plain = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', whatIf: 'none' })
    expect(plain.body.whatIf).toBeNull()
    expect(plain.body.text.split('\n')[0]).toBe(plain.body.headline)
    expect(plain.body.text.startsWith('What if:')).toBe(false)
  })

  it('sets a what-if beside the same run without it unasked, as the stage does; nothing else is compared unasked', async () => {
    const asked = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', whatIf: 'Two reviewers', compare: 'noWhatIf' })
    const unasked = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', whatIf: 'Two reviewers' })
    expect(unasked.status).toBe(200)
    expect(unasked.body.comparison.what).toBe('noWhatIf')
    expect(unasked.body.text).toBe(asked.body.text)
    expect(unasked.body.text).toContain('Compared with no what-if.')
    // The lead's run with a what-if is compared the same way; another comparison that was asked for stands.
    expect((await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', part: 'lead', whatIf: 'Two reviewers' })).body.comparison.what).toBe('noWhatIf')
    expect((await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', whatIf: 'Two reviewers', compare: 'asDrawn' })).body.comparison.what).toBe('asDrawn')
    for (const request of [{ scenario: 'A busy day' }, { scenario: 'A busy day', whatIf: 'none' }, { scenario: 'A busy day', asDrawn: true }]) {
      expect((await call('POST', '/api/diagrams/ticket-line/runs', request)).body.comparison).toBeUndefined()
    }
  })

  it('refuses a part, a what-if and a trace that are not one, saying what would have been accepted; an old client is still read', async () => {
    const missing = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', whatIf: 'Three reviewers' })
    expect(missing.status).toBe(400)
    expect(missing.body.error).toContain('Three reviewers')
    expect(missing.body.error).toContain('"Two reviewers"')
    const part = await call('POST', '/api/diagrams/ticket-line/runs', { part: 'both' })
    expect(part.status).toBe(400)
    expect(part.body.error).toContain('"part" must be "lead" or "load"')
    const trace = await call('POST', '/api/diagrams/ticket-line/runs', { trace: 'quickest' })
    expect(trace.status).toBe(400)
    expect(trace.body.error).toContain('"trace" must be "lead", "slowest", "costliest", "failed" or the number of a piece of work')
    for (const which of ['lead', 'slowest', 'costliest', 'failed', 'first']) {
      expect((await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', trace: which })).status).toBe(200)
    }
    const old = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'A busy day', compare: 'asDrawn', trace: 'first' })
    expect(old.status).toBe(200)
    expect(old.body.comparison.with).toBe('the factory as drawn')
  })
})

describe('POST /api/diagrams/:id/export: what to export, and Markdown', () => {
  const markdown = async (options: Record<string, unknown>): Promise<Answer> => call('POST', '/api/diagrams/ticket-line/export', { format: 'md', options })

  it('writes the four as Markdown in Node, each by the function that writes it for the app, and names the file after the scenario', async () => {
    const doc = await document()
    const factory = await markdown({ what: 'factory' })
    expect(factory.status).toBe(200)
    expect(factory.headers.get('content-type')).toBe('text/markdown')
    expect(factory.headers.get('x-superglass-renderer')).toBe('node')
    expect(factory.headers.get('content-disposition')).toContain('filename="Ticket line.md"')
    // The factory as text is no Markdown: its file is that text in one fenced block of plain text.
    expect(factory.body).toBe(`${FENCE}text\n${describeFactory(doc)}${FENCE}\n`)
    expect(factory.body).toBe(`${FENCE}text\n${(await call('GET', '/api/diagrams/ticket-line/factory')).body.text}${FENCE}\n`)

    const graph = readFactory(doc)
    const busy = doc.factory!.scenarios.find((scenario) => scenario.name === 'A busy day')!
    const told = doc.factory!.scenarios.find((scenario) => scenario.name === 'Ticket to merged pull request')!
    const lead = simulate(graph, told, { part: 'lead' })
    const story = await markdown({ what: 'story', scenario: 'Ticket to merged pull request' })
    expect(story.status).toBe(200)
    expect(story.headers.get('content-disposition')).toContain('filename="Ticket line - Ticket to merged pull request.md"')
    expect(story.body).toBe(storyScript(buildStoryboard(doc, graph, lead, readRun(lead, graph), readRun(lead, graph).beats())))

    const load = simulate(graph, busy, { part: 'load' })
    const results = await markdown({ what: 'results', scenario: 'A busy day' })
    expect(results.status).toBe(200)
    expect(results.headers.get('content-disposition')).toContain('filename="Ticket line - A busy day - results.md"')
    const reader = readRun(load, graph)
    // The results and a trace of a load are handed the bottleneck of its record, as the app's own are (R7 of the
    // chapter "What work waits for"): what is worth a look is one list wherever it is whole.
    const held = { constraint: constraintOf(load, graph, reader, verdict(load, graph, reader)) }
    // The results name shapes of the drawing: their file is what their writer says in one fenced block of plain
    // text. The writer's text ends in no line break, so the block adds the one before its closing line.
    expect(results.body).toBe(`${FENCE}text\n${resultsText(load, graph, reader, { was: null, whatIf: null, doc, ...held })}\n${FENCE}\n`)
    // Of the lead, asked on purpose, no bottleneck is read: one piece of work names none (T4.3).
    const one = simulate(graph, busy, { part: 'lead' })
    expect((await markdown({ what: 'results', scenario: 'A busy day', part: 'lead' })).body).toBe(`${FENCE}text\n${resultsText(one, graph, readRun(one, graph), { was: null, whatIf: null, doc })}\n${FENCE}\n`)

    // The trace is no Markdown either: its file is what its writer says in one fenced block of plain text.
    const trace = await markdown({ what: 'trace', scenario: 'A busy day' })
    expect(trace.status).toBe(200)
    expect(trace.headers.get('content-type')).toBe('text/markdown')
    expect(trace.headers.get('content-disposition')).toContain('filename="Ticket line - A busy day - trace.md"')
    expect(trace.body).toBe(`${FENCE}text\n${traceText(load, graph, reader, null, held)}${FENCE}\n`)
    const first = reader.cases().find((one) => one.lead)!
    const ofFirst = `${FENCE}text\n${traceText(load, graph, reader, first.case, held)}${FENCE}\n`
    expect((await markdown({ what: 'trace', scenario: 'A busy day', work: 'lead' })).body).toBe(ofFirst)
    expect((await markdown({ what: 'trace', scenario: 'A busy day', work: first.number })).body).toBe(ofFirst)
    expect((await markdown({ what: 'trace', scenario: 'A busy day', work: 'slowest' })).status).toBe(200)
  })

  it('writes the factory as one block of plain text that no word of the drawing closes or leaves', async () => {
    // Words that a reader of Markdown reads as more than letters: an element, a link, a picture, an entity, two fences.
    const element = `${sign(60)}iframe src=//example.com/vat${sign(62)}`
    const link = '[the dye card](https://example.com/dye)'
    const picture = '![a swatch](https://example.com/swatch.png)'
    const entity = `${sign(38)}amp;${sign(38)}#96;`
    const made = await call('POST', '/api/diagrams', {
      name: 'Dye works',
      ops: [
        { op: 'setWorkKind', id: 'bolt-of-cloth', name: `bolt ${picture}` },
        { op: 'addShape', concept: 'new-ticket', label: `Loom ${element}` },
        { op: 'addShape', concept: 'reviewer', label: `Vat ${ticks(5)} deep`, factory: { facts: { recipe: link, rinse: `${ticks(3)}text` } } },
        { op: 'addShape', concept: 'pull-request', label: `Rack ${entity}` },
        { op: 'connect', from: 'n1', to: 'n2', label: picture, factory: { on: 'approved' } },
        { op: 'connect', from: 'n2', to: 'n3' },
      ],
    })
    expect(made.status).toBe(201)
    const said = describeFactory(await document('dye-works'))
    for (const words of [element, link, picture, entity, ticks(5), `${ticks(3)}text`]) expect(said, words).toContain(words)

    const file = await call('POST', '/api/diagrams/dye-works/export', { format: 'md', options: { what: 'factory' } })
    expect(file.status).toBe(200)
    expect(file.body).toBe(`${ticks(6)}text\n${said}${ticks(6)}\n`)
    expect(file.headers.get('content-type')).toBe('text/markdown')
    expect(file.headers.get('content-disposition')).toContain('filename="Dye works.md"')
    // The text itself, asked for as text, has no fence.
    expect((await call('GET', '/api/diagrams/dye-works/factory')).body.text).toBe(said)
  })

  it('writes the trace as one block of plain text around what its writer says: of all work, of one piece of work and of a run of one piece', async () => {
    // Words that a reader of Markdown reads as more than letters: an element, a link, a picture, an entity, a
    // star and an underscore at the edge of a word, a tilde, a bar, and runs of three and of five backticks.
    const element = `${sign(60)}marquee${sign(62)}`
    const link = '[the stitch chart](https://example.com/stitch)'
    const picture = '![a hide](https://example.com/hide.png)'
    const entity = `${sign(38)}copy;`
    const starred = `${sign(42)}waxed${sign(42)}`
    const scored = `${sign(95)}oiled${sign(95)}`
    const struck = `${sign(126).repeat(2)}scrap${sign(126).repeat(2)}`
    const barred = `girth ${sign(124)} strap`
    const made = await call('POST', '/api/diagrams', {
      name: 'Saddlery',
      ops: [
        { op: 'setWorkKind', id: 'saddle', name: `saddle ${picture}` },
        { op: 'addShape', concept: 'new-ticket', label: `Hide store ${element} ${starred}` },
        { op: 'addShape', concept: 'reviewer', label: `Cutting bench ${ticks(5)} ${barred}` },
        { op: 'addShape', concept: 'pull-request', label: `Rack ${entity} ${struck}` },
        { op: 'connect', from: 'n1', to: 'n2', label: link, factory: { carries: 'saddle' } },
        { op: 'connect', from: 'n2', to: 'n3' },
        // The name of a piece of work begins a line of the trace: one begins with three backticks.
        { op: 'setScenario', scenario: `Fair week ${scored}`, load: 'stream', starts: [{ at: 'n1', count: 3, kind: 'saddle', label: `${ticks(3)} ${link}` }] },
      ],
    })
    expect(made.status).toBe(201)
    const doc = await document('saddlery')
    const graph = readFactory(doc)
    const load = simulate(graph, doc.factory!.scenarios[0], { part: 'load' })
    const reader = readRun(load, graph)
    const held = { constraint: constraintOf(load, graph, reader, verdict(load, graph, reader)) }
    const first = reader.cases().find((one) => one.lead)!
    const alone = simulate(graph, doc.factory!.scenarios[0], { part: 'lead' })
    const texts = {
      'all work': [traceText(load, graph, reader, null, held), {}, 6],
      'one piece of work': [traceText(load, graph, reader, first.case, held), { work: 'lead' }, 6],
      'the run of one piece of work': [traceText(alone, graph, readRun(alone, graph), null, {}), { part: 'lead' }, 4],
    } as const

    // The fence is one backtick longer than the longest run of the text: five in a label that the load's texts
    // name make six, three in the name of a piece of work make four.
    for (const [which, [said, asked, fence]] of Object.entries(texts)) {
      const file = await call('POST', '/api/diagrams/saddlery/export', { format: 'md', options: { what: 'trace', ...asked } })
      expect(file.status, which).toBe(200)
      expect(file.headers.get('content-type'), which).toBe('text/markdown')
      // The writer's text ends in a line break, so the block adds none.
      expect(said.endsWith('\n'), which).toBe(true)
      expect(file.body, which).toBe(`${ticks(fence)}text\n${said}${ticks(fence)}\n`)
      // No line of the text is backticks alone.
      expect(backticksAlone(said), which).toEqual([])
    }
    const [all, one, run] = [texts['all work'][0], texts['one piece of work'][0], texts['the run of one piece of work'][0]]
    // The sentence of a run of one piece of work begins with its name: that line begins with three backticks and goes on.
    expect(run.split('\n').filter((line) => line.startsWith(ticks(3)))).toEqual([expect.stringMatching(/^`{3} \[the stitch chart\]\(https:\/\/example\.com\/stitch\): \S/)])
    expect(all).toContain(`- ${ticks(3)} ${link}: `)
    for (const words of [element, starred, ticks(5), barred, link]) expect(one, words).toContain(words)
    for (const words of [picture, entity, struck, ticks(5), barred]) expect(all, words).toContain(words)
  })

  it('writes the results and the bottleneck each as one block of plain text around what its writer says, behind a fence longer than any run of backticks in a name', async () => {
    // Words that a reader of Markdown reads as more than letters: an element, a link, a picture, and a name on three lines.
    const element = `${sign(60)}details open${sign(62)}`
    const link = '[the glue chart](https://example.com/glue)'
    const picture = '![a spine](//example.com/s.png)'
    const onThreeLines = `Gathering${sign(13, 10)}table${sign(10)}${element}`
    for (const run of [3, 255, 256, 300]) {
      const made = await call('POST', '/api/diagrams', {
        name: `Bindery ${run}`,
        ops: [
          { op: 'setWorkKind', id: 'book', name: `book ${picture}` },
          { op: 'addShape', concept: 'new-ticket', label: onThreeLines },
          { op: 'addShape', concept: 'reviewer', label: `Sewing frame ${ticks(run)} ${link}` },
          { op: 'addShape', concept: 'pull-request', label: `Press ${picture}` },
          { op: 'connect', from: 'n1', to: 'n2', factory: { carries: 'book' } },
          { op: 'connect', from: 'n2', to: 'n3' },
          { op: 'setScenario', scenario: `Fair ${element} ${link}`, load: 'stream', starts: [{ at: 'n1', count: 3, kind: 'book' }] },
          { op: 'setScenario', scenario: `Fair ${element} ${link}`, addWhatIf: { name: `Twice ${picture} ${ticks(3)}`, changes: [{ shape: 'n2', set: { workers: 2 } }] } },
        ],
      })
      expect(made.status, JSON.stringify(made.body)).toBe(201)
      const id = `bindery-${run}`
      const doc = await document(id)
      const graph = readFactory(doc)
      const scenario = doc.factory!.scenarios[0]
      const whatIf = scenario.whatIfs![0]
      const plain = simulate(graph, scenario, { part: 'load' })
      const reader = readRun(plain, graph)
      const tried = simulate(graph, scenario, { part: 'load', whatIf: whatIf.id, extra: { changes: whatIf.changes } })
      const triedReader = readRun(tried, graph)
      const texts = {
        'the results': [resultsText(plain, graph, reader, { was: null, whatIf: null, doc, constraint: constraintOf(plain, graph, reader, verdict(plain, graph, reader)) }), {}],
        'the results of a what-if': [resultsText(tried, graph, triedReader, { was: plain, whatIf, doc, constraint: constraintOf(tried, graph, triedReader, verdict(tried, graph, triedReader)) }), { whatIf: whatIf.name }],
        'the bottleneck': [bottleneckDocument(plain, graph, reader, verdict(plain, graph, reader), { doc, scenario, trials: whatWasTried(doc, scenario, plain, { whatIf: null }) }), {}],
      } as const
      for (const [which, [said, asked]] of Object.entries(texts)) {
        const what = which === 'the bottleneck' ? 'bottleneck' : 'results'
        const file = await call('POST', `/api/diagrams/${id}/export`, { format: 'md', options: { what, scenario: scenario.name, ...asked } })
        expect(file.status, `${which}, ${run}`).toBe(200)
        expect(file.headers.get('content-type'), which).toBe('text/markdown')
        // The longest run of the text is the one of the label, and the fence is one backtick longer.
        expect(longestRun(said), `${which}, ${run}`).toBe(run)
        // The writer's text ends in no line break: the block adds the one before its closing line.
        expect(said.endsWith('\n'), which).toBe(false)
        expect(file.body === `${ticks(run + 1)}text\n${said}\n${ticks(run + 1)}\n`, `${which}, ${run}: the file is the block around the text of the writer`).toBe(true)
        expect(backticksAlone(said), `${which}, ${run}`).toEqual([])
      }
      // Every name stands in a text as it was typed.
      const [results, withWhatIf, bottleneck] = [texts['the results'][0], texts['the results of a what-if'][0], texts['the bottleneck'][0]]
      for (const words of [element, link, ticks(run)]) expect(results, words).toContain(words)
      for (const words of [picture, ticks(3)]) expect(withWhatIf, words).toContain(words)
      for (const words of [element, link, picture, ticks(run)]) expect(bottleneck, words).toContain(words)
    }
  })

  it('the results of a what-if stand beside the same run without it', async () => {
    const doc = await document()
    const graph = readFactory(doc)
    const busy = doc.factory!.scenarios.find((scenario) => scenario.name === 'A busy day')!
    const whatIf = busy.whatIfs![0]
    const was = simulate(graph, busy, { part: 'load' })
    const now = simulate(graph, busy, { part: 'load', whatIf: whatIf.id, extra: { changes: whatIf.changes } })
    const results = await markdown({ what: 'results', scenario: 'A busy day', whatIf: 'Two reviewers' })
    expect(results.status).toBe(200)
    // With the bottleneck of the run written of, the one made with the what-if.
    const reader = readRun(now, graph)
    expect(results.body).toBe(`${FENCE}text\n${resultsText(now, graph, reader, { was, whatIf, doc, constraint: constraintOf(now, graph, reader, verdict(now, graph, reader)) })}\n${FENCE}\n`)
  })

  it('hands out the design document as text: the maker\'s own Markdown under the name the app gives its file, and refuses an option of a run and another format', async () => {
    const doc = await document()
    // The day in the text's second line is the server's: a request at midnight is of either day.
    const days = [new Date().toISOString()]
    const written = await markdown({ what: 'document' })
    days.push(new Date().toISOString())
    expect(written.status).toBe(200)
    expect(written.headers.get('content-type')).toBe('text/markdown')
    expect(written.headers.get('x-superglass-renderer')).toBe('node')
    expect(written.headers.get('content-disposition')).toContain('filename="Ticket line - design document.md"')
    expect(days.map((made) => documentMarkdown(designDocument(doc, { made })))).toContain(written.body)
    const ofARun = await markdown({ what: 'document', scenario: 'A busy day' })
    expect(ofARun.status).toBe(400)
    expect(ofARun.body.error).toBe('The design document tells every scenario of the drawing, each as the document runs it: leave "options.scenario" out.')
    expect((await markdown({ what: 'document', whatIf: 'Two reviewers' })).body.error).toContain('leave "options.whatIf" out.')
    expect((await markdown({ what: 'document', part: 'lead' })).body.error).toContain('leave "options.part" out.')
    const asPages = await call('POST', '/api/diagrams/ticket-line/export', { format: 'pdf', options: { what: 'document' } })
    expect(asPages.status).toBe(400)
    expect(asPages.body.error).toBe('The design document is exported as md, not as pdf.')
  })

  it('begins no design document that one request does not work out: the drawing is refused in the one sentence of its count, and the engine is not asked', async () => {
    const heavy = { op: 'setScenario', scenario: 'Twenty thousand at once', load: 'one', starts: [{ at: 'Ticket', count: 20_000 }] }
    expect((await call('POST', '/api/diagrams', { name: 'Heavy load', ops: [...(await OPS()), heavy] })).status).toBe(201)
    const refused = await call('POST', '/api/diagrams/heavy-load/export', { format: 'md', options: { what: 'document' } })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toBe(documentRefused(await document('heavy-load')))
    expect(refused.body.error).toMatch(/^The design document of this drawing would take [\d,]+ pieces of work, .*; one request works out 20,000 at the most\. In the app, File > "Save the design document" makes it in the browser\.$/)
  })

  it('ends a design document whose runs grow past what one request works out while it is made, in one sentence: a drawing that the count passes', { timeout: 30_000 }, async () => {
    // One long line of shapes: every piece of work visits each of them, which the count of what is sent does not see.
    const line = Array.from({ length: 40 }, (_, index) => `Step ${index + 1}`)
    const ops = [
      { op: 'addShape', concept: 'webhook', label: 'Start' },
      ...line.map((label) => ({ op: 'addShape', concept: 'agent', label })),
      ...line.map((label, index) => ({ op: 'connect', from: index === 0 ? 'Start' : line[index - 1], to: label })),
      { op: 'setScenario', scenario: 'Many at once', load: 'one', starts: [{ at: 'Start', count: 15_000 }] },
    ]
    expect((await call('POST', '/api/diagrams', { name: 'Long line', ops })).status).toBe(201)
    expect(documentRefused(await document('long-line'))).toBeNull()
    const refused = await call('POST', '/api/diagrams/long-line/export', { format: 'md', options: { what: 'document' } })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toBe('While the design document of this drawing was made, the work of its scenarios grew past what one request works out. In the app, File > "Save the design document" makes it in the browser.')
  })

  it('writes out a mark of a name that is not seen, in the design document\'s text', async () => {
    // A mark that turns the direction of the words, a selector of a variant (two halves of a pair) and a blank of no width.
    const marks = [String.fromCharCode(0x202e), String.fromCodePoint(0xe0100), String.fromCharCode(0x200b)]
    expect((await call('POST', '/api/diagrams', { name: 'Marked', ops: [{ op: 'addShape', concept: 'agent', label: `Coder${marks.join('')}` }] })).status).toBe(201)
    const written = await call('POST', '/api/diagrams/marked/export', { format: 'md', options: { what: 'document' } })
    expect(written.status).toBe(200)
    const slash = String.fromCharCode(92)
    expect(written.body).toContain(`Coder${slash}u202e${slash}udb40${slash}udd00${slash}u200b`)
    for (const mark of marks) expect(written.body).not.toContain(mark)
  })

  it('refuses every other option beside the design document in one sentence: a layer that is there, shapes, a movie and its second, an option of a picture, a word that is no option', async () => {
    const doc = await document()
    const beside: Record<string, unknown> = { layer: doc.layers[0].name, shapes: ['Reviewer'], movie: 'Launch film', second: 2, width: 800, background: 'transparent', sections: ['glance'], nothingOfTheKind: true }
    for (const [key, value] of Object.entries(beside)) {
      const refused = await markdown({ what: 'document', [key]: value })
      expect(refused.status).toBe(400)
      expect(refused.body.error).toBe(`The design document tells the whole drawing as text, every layer and every diagram inside it, and takes no option: leave "options.${key}" out.`)
    }
    expect((await markdown({ what: 'document', width: undefined })).status).toBe(200)
  })

  it('refuses a diagram inside beside the design document, which tells the diagrams inside too', async () => {
    expect((await call('POST', '/api/diagrams', { name: 'Opens inside', ops: [{ op: 'addShape', concept: 'agent', label: 'A' }, { op: 'createSubDiagram', shape: 'A' }] })).status).toBe(201)
    const inside = Object.keys((await document('opens-inside')).diagrams ?? {})
    expect(inside).toHaveLength(1)
    const refused = await call('POST', '/api/diagrams/opens-inside/export', { format: 'md', options: { what: 'document', diagram: inside[0] } })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toBe('The design document tells the whole drawing as text, every layer and every diagram inside it, and takes no option: leave "options.diagram" out.')
  })

  it('names the file in the answer\'s header for a drawing whose name holds half a pair of a letter: the export is answered, and the half is left out of the name', async () => {
    const half = String.fromCharCode(0xd83d)
    const made = await call('POST', '/api/diagrams', { name: `Half${half} a pair`, ops: [{ op: 'addShape', concept: 'agent', label: 'A' }] })
    expect(made.status).toBe(201)
    for (const what of ['document', 'factory']) {
      const written = await call('POST', `/api/diagrams/${made.body.id}/export`, { format: 'md', options: { what } })
      expect(written.status).toBe(200)
      const header = written.headers.get('content-disposition') ?? ''
      expect(header).toContain('filename="Half a pair')
      expect(header).toContain(`filename*=UTF-8''Half%20a%20pair`)
    }
  })

  it('refuses what has no such format, and Markdown of the diagram, with the formats there are', async () => {
    const bare = await markdown({})
    expect(bare.status).toBe(400)
    expect(bare.body.error).toBe(notExportedAs('diagram', 'md'))
    expect(bare.body.error).toContain('one of story, results, trace, factory, bottleneck or document')
    const picture = await call('POST', '/api/diagrams/ticket-line/export', { format: 'png', options: { what: 'trace' } })
    expect(picture.status).toBe(400)
    expect(picture.body.error).toBe('The trace is exported as md, not as png.')
    const unknown = await markdown({ what: 'scorecard' })
    expect(unknown.status).toBe(400)
    expect(unknown.body.error).toBe('"options.what" must be one of diagram, story, results, trace, factory, bottleneck, movie, document, recording, definition; got "scorecard".')
    // "what" beside "format" was left unread once, and the diagram exported in its place: it is refused, with where it goes.
    const besideFormat = await call('POST', '/api/diagrams/ticket-line/export', { format: 'md', what: 'story' })
    expect(besideFormat.status).toBe(400)
    expect(besideFormat.body.error).toBe('An export takes "format" and "options" and nothing beside them; got "what". What is exported and how goes inside "options", like { "format": "md", "options": { "what": "story" } }.')
    // A movie's film is made by this door (server/exportMovie.test.ts): asked of a diagram that has no movie, it is refused before a browser is started, in the export dialog's sentence.
    const aMovie = await call('POST', '/api/diagrams/ticket-line/export', { format: 'mp4', options: { what: 'movie' } })
    expect(aMovie.status).toBe(400)
    expect(aMovie.body.error).toBe('This diagram has no movie yet. Make one in the Movie view, then export it. To make one: { "op": "setMovie", "movie": <a name>, "story": <the name of a story>, "make": "auto" }.')
    // The table is the specification's (13): what each entry has, and Markdown not of the diagram.
    expect(Object.fromEntries(Object.entries(EXPORT_WHATS).map(([what, entry]) => [what, entry.formats.join(' ')]))).toEqual({
      diagram: 'json svg pptx pdf png jpeg webp mp4 webm gif glb',
      story: 'mp4 webm gif pptx pdf md',
      results: 'png mp4 md',
      trace: 'md',
      factory: 'md',
      // The sixth, of the chapter "What work waits for, and the view Bottleneck" (ai-factory-toc.md, T8.2).
      bottleneck: 'md',
      // The film of a movie, and one picture of it at a second.
      movie: 'mp4 webm gif png',
      // The design document's text: an entry of the doors alone.
      document: 'md',
      // The kept recordings of the drawing, an entry of the doors alone: the list of them, and one of them as a film.
      recording: 'md mp4 gif webm',
      // The definition file of the drawing: an entry of the doors alone.
      definition: 'yaml',
    })
    expect(EXPORT_WHATS.bottleneck.name).toBe('The bottleneck')
    const asPicture = await call('POST', '/api/diagrams/ticket-line/export', { format: 'png', options: { what: 'bottleneck' } })
    expect(asPicture.status).toBe(400)
    expect(asPicture.body.error).toBe('The bottleneck is exported as md, not as png.')
  })

  it('refuses a what-if, a part, a lens and a piece of work that are not one before a browser is asked, saying what there is', async () => {
    const whatIf = await markdown({ what: 'results', scenario: 'A busy day', whatIf: 'Three reviewers' })
    expect(whatIf.status).toBe(400)
    expect(whatIf.body.error).toBe('"options.whatIf" "Three reviewers" is not a what-if of "A busy day". Its what-ifs: "Two reviewers".')
    const none = await markdown({ what: 'results', scenario: 'Ticket to merged pull request', whatIf: 'Two reviewers' })
    expect(none.body.error).toContain('It has none: add one with the operation setScenario ("addWhatIf").')
    // A picture: the app here is an empty page, so an answer of 400 was given before any browser was asked.
    const picture = (options: Record<string, unknown>): Promise<Answer> => call('POST', '/api/diagrams/ticket-line/export', { format: 'png', options: { scenario: 'A busy day', ...options } })
    const lens = await picture({ lens: 'heat' })
    expect(lens.status).toBe(400)
    expect(lens.body.error).toBe(`"options.lens" must be one of ${FACTORY_LENS_IDS.join(', ')}, not "heat".`)
    expect((await picture({ part: 'both' })).body.error).toContain('"options.part" must be "lead"')
    expect((await picture({ whatIf: 'Nope' })).body.error).toContain('Its what-ifs: "Two reviewers".')
    expect((await picture({ work: 'quickest' })).body.error).toContain('"options.work" must be "lead", "slowest", "costliest", "failed" or the number of a piece of work')
    expect((await call('POST', '/api/diagrams/ticket-line/export', { format: 'svg', options: { lens: 'memory' } })).body.error).toContain('can be shown in a picture or a video')
    const missing = await markdown({ what: 'trace', scenario: 'A busy day', work: 100_000 })
    expect(missing.status).toBe(400)
    expect(missing.body.error).toMatch(/^"options\.work" 100000 names no piece of work of this run\. There is no piece of work number 100000 in this run: they are numbered 1 to \d+, in the order they entered\.$/)
    // A picture that follows a piece of work the run does not have: said before a browser is asked, too.
    const followed = await picture({ work: 100_000, time: 600 })
    expect(followed.status).toBe(400)
    expect(followed.body.error).toMatch(/^"options\.work" 100000 names no piece of work of this run to follow\. There is no piece of work number 100000 in this run: they are numbered 1 to \d+, in the order they entered\.$/)
    expect((await picture({ part: 'lead', work: 2 })).body.error).toContain('There is no piece of work number 2 in this run: it has one, number 1.')
  })

  it('finds a what-if the app has renamed by the name it had before, however it is typed', async () => {
    // A diagram of its own, with a what-if named as the app names it now.
    const busy = { op: 'setScenario', scenario: 'A busy day', load: 'stream', clock: { lasts: 28_800 }, whatIfs: [{ name: FREE_ITS_PLACE, changes: [{ shape: 'Reviewer', set: { workers: 2 } }] }] }
    expect((await call('POST', '/api/diagrams', { name: 'Former names', ops: [...(await OPS()), busy] })).status).toBe(201)
    const results = (whatIf: string): Promise<Answer> => call('POST', '/api/diagrams/former-names/export', { format: 'md', options: { what: 'results', scenario: 'A busy day', whatIf } })
    const now = await results(FREE_ITS_PLACE)
    const before = await results('  LET go while   it waits ')
    expect([now.status, before.status]).toEqual([200, 200])
    expect(before.body).toBe(now.body)
    expect(before.body).toContain(FREE_ITS_PLACE)
  })

  it('counts the steps of a picture on the run the picture is of: its part and its what-if', async () => {
    const picture = (options: Record<string, unknown>): Promise<Answer> => call('POST', '/api/diagrams/ticket-line/export', { format: 'png', options })
    const doc = await document()
    const told = doc.factory!.scenarios.find((scenario) => scenario.name === 'Ticket to merged pull request')!
    const graph = readFactory(doc)
    const stepsOf = (part: 'lead' | 'load'): number => readRun(simulate(graph, told, { part }), graph).beats().length
    for (const part of ['lead', 'load'] as const) {
      const past = await picture({ scenario: told.name, part, beat: stepsOf(part) })
      expect(past.status).toBe(400)
      expect(past.body.steps).toBe(stepsOf(part))
      expect(past.body.error).toContain(`is not a step of "Ticket to merged pull request": its run has ${stepsOf(part)} steps`)
    }
  })
})

describe('operations are applied for the interface of the tab that last reported (12.1)', () => {
  const CONNECT = [{ op: 'addShape', concept: 'claude-code', label: 'Drawn agent' }, { op: 'addShape', concept: 'computer', label: 'Drawn computer' }, { op: 'connect', from: 'Drawn agent', to: 'Drawn computer' }]

  it('draws Basic\'s connector for a person who works in Basic, and AI factory\'s otherwise', async () => {
    const before = await document()
    const asBasic = applyOps(before, CONNECT, { interface: 'basic' }).doc
    const asFactory = applyOps(before, CONNECT).doc
    const drawn = (doc: ArchDocument): unknown => Object.values(doc.edges).at(-1)
    // The two interfaces draw this connector differently, or there would be nothing to tell apart here.
    expect(drawn(asBasic)).not.toEqual(drawn(asFactory))

    // No tab has reported: AI factory, the app's default. A dry run changes nothing.
    const alone = await call('POST', '/api/diagrams/ticket-line/ops?dryRun=1', { ops: CONNECT })
    expect(alone.status).toBe(200)
    expect((await document()).edges).toEqual(before.edges)

    const open = await tab('ticket-line', 'browser-basic1')
    expect((await call('PUT', '/api/diagrams/ticket-line/ui', { view: viewIn('basic') }, { 'X-Superglass-Client': 'browser-basic1' })).status).toBe(200)
    expect((await call('POST', '/api/diagrams/ticket-line/ops', { ops: CONNECT })).status).toBe(200)
    expect(drawn(await document())).toEqual(drawn(asBasic))
    expect((await call('POST', '/api/diagrams/ticket-line/undo')).status).toBe(200)

    expect((await call('PUT', '/api/diagrams/ticket-line/ui', { view: viewIn('factory') }, { 'X-Superglass-Client': 'browser-basic1' })).status).toBe(200)
    expect((await call('POST', '/api/diagrams/ticket-line/ops', { ops: CONNECT })).status).toBe(200)
    expect(drawn(await document())).toEqual(drawn(asFactory))
    expect((await call('POST', '/api/diagrams/ticket-line/undo')).status).toBe(200)
    open.close()
  })
})

describe('POST /api/diagrams/:id/ui: a what-if and a load of the scenario the tab has in hand', () => {
  it('looks a what-if that names no scenario up in the scenario the tab last said it has; with no tab, in the first', async () => {
    const doc = await document()
    const busy = doc.factory!.scenarios.find((scenario) => scenario.name === 'A busy day')!
    const send = (): Promise<Answer> => call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', whatIf: 'Two reviewers', part: 'load' }] })
    // Nobody has it open: the diagram's first scenario, which has no what-if and no load.
    expect((await send()).status).toBe(400)
    const open = await tab('ticket-line', 'browser-inhand1')
    expect((await call('PUT', '/api/diagrams/ticket-line/ui', { view: { ...viewIn('factory'), scenario: busy.id } }, { 'X-Superglass-Client': 'browser-inhand1' })).status).toBe(200)
    const sent = await send()
    expect(sent.status).toBe(200)
    expect(sent.body.actions).toEqual([{ type: 'factory', whatIf: busy.whatIfs![0].id, part: 'load' }])
    expect(sent.body.tabs).toBe(1)
    open.close()
  })
})

describe('POST /api/diagrams/:id/ui: a piece of work to follow is held against the run (12.3, `work`)', () => {
  const BUSY = 'A busy day'
  const view = (factory: Record<string, unknown>, playback: Record<string, unknown>): Promise<Answer> =>
    call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', scenario: BUSY, ...factory }, { type: 'playback', do: 'pause', ...playback }] })
  /** The load of the busy day as the engine works it out: its pieces of work, and the hops of one of them. */
  const load = async (): Promise<{ cases: ReturnType<ReturnType<typeof readRun>['cases']>; hops: (number: number) => number; steps: number }> => {
    const doc = await document()
    const graph = readFactory(doc)
    const reader = readRun(simulate(graph, doc.factory!.scenarios.find((scenario) => scenario.name === BUSY)!, { part: 'load' }), graph)
    const cases = reader.cases()
    return { cases, hops: (number) => reader.beats({ case: cases.find((one) => one.number === number)!.case }).length, steps: reader.beats().length }
  }

  it('refuses a piece of work the run does not have, with what it has, and says which one is followed otherwise', async () => {
    const { cases } = await load()
    const missing = await view({ view: 'observe', part: 'load' }, { follow: cases.length + 1 })
    expect(missing.status).toBe(400)
    expect(missing.body.error).toBe(`"follow" ${cases.length + 1} names no piece of work of this run to follow. There is no piece of work number ${cases.length + 1} in this run: they are numbered 1 to ${cases.length}, in the order they entered.`)
    // The lead's run has one piece of work.
    expect((await view({ view: 'observe', part: 'lead' }, { follow: 2 })).body.error).toContain('There is no piece of work number 2 in this run: it has one, number 1.')
    const second = await view({ view: 'observe', part: 'load' }, { follow: 2 })
    expect(second.status).toBe(200)
    expect(second.body.following).toBe(cases.find((one) => one.number === 2)!.name)
    expect(second.body.note).toBeUndefined()
    // "failed" where nothing failed: the tab follows the first of "failures first", and the answer says so.
    const failed = await view({ view: 'observe', part: 'load' }, { follow: 'failed' })
    expect(failed.status).toBe(200)
    expect(typeof failed.body.following).toBe('string')
    if (cases.some((one) => one.fate === 'failed')) expect(failed.body.note).toBeUndefined()
    else expect(failed.body.note).toBe(`Nothing failed in this run: what is followed is ${JSON.stringify(failed.body.following)}, the first of the list with failures first, which ${cases.find((one) => one.name === failed.body.following)!.fate === 'open' ? 'is still open' : 'was done'}.`)
    // With no part in the list and no tab that has said which part it shows, nothing is held: the number may be in the load a tab shows.
    const unknown = await view({}, { follow: cases.length + 1 })
    expect(unknown.status).toBe(200)
    expect(unknown.body.following).toBeUndefined()
  })

  it('counts the steps on the piece of work that is followed: its own hops, as the stage does', async () => {
    const { hops } = await load()
    const past = await view({ view: 'observe', part: 'load' }, { follow: 2, beat: hops(2) })
    expect(past.status).toBe(400)
    expect(past.body.steps).toBe(hops(2))
    expect(typeof past.body.following).toBe('string')
    expect(past.body.error).toBe(`"beat" ${hops(2)} is not a step of "A busy day": ${JSON.stringify(past.body.following)} is followed, and the steps are then its own hops: ${hops(2)} of them, and "beat" counts them from 0: 0 to ${hops(2) - 1}.`)
    expect((await view({ view: 'observe', part: 'load' }, { follow: 2, beat: hops(2) - 1 })).status).toBe(200)
    // A picture of it: refused before a browser is asked (the app here is an empty page).
    const picture = await call('POST', '/api/diagrams/ticket-line/export', { format: 'png', options: { scenario: BUSY, part: 'load', work: 2, beat: hops(2) } })
    expect(picture.status).toBe(400)
    expect(picture.body.steps).toBe(hops(2))
    expect(picture.body.following).toBe(past.body.following)
    expect(picture.body.error).toContain(`is followed, and the steps are then its own hops: ${hops(2)} of them, and "options.beat" counts them from 0`)
  })

  it('says the name of the piece of work that is followed on one line and in letters alone', async () => {
    const marks = [0x202e, 0xe0041, 0x200b].map((code) => String.fromCodePoint(code))
    expect((await call('POST', '/api/diagrams', { name: 'Named line', ops: await OPS() })).status).toBe(201)
    const named = { op: 'setScenario', scenario: 'Named', starts: [{ at: 'Ticket', label: `Work${marks.join('')} order` }] }
    expect((await call('POST', '/api/diagrams/named-line/ops', { ops: [named] })).status).toBe(200)
    const follow = (work: unknown, view = 'observe'): Promise<Answer> =>
      call('POST', '/api/diagrams/named-line/ui', { actions: [{ type: 'factory', scenario: 'Named', view, part: 'lead' }, { type: 'playback', do: 'pause', follow: work }] })
    for (const sent of [await follow(1), await follow('failed'), await follow(1, 'story')]) {
      expect(sent.status).toBe(200)
      const said = `${sent.body.following} ${sent.body.note}`
      for (const mark of marks) expect(said).not.toContain(mark)
      expect(said).toContain('Work\\u202e')
    }
    expect((await follow('failed')).body.note).toMatch(/^Nothing failed in this run: what is followed is "Work\\u202e.+ order", the first of the list with failures first, which /)
    expect((await follow(1, 'story')).body.note).toMatch(/open Simulate or Observe to follow "Work\\u202e.+ order"\.$/)
  })

  it('in Story a told scenario is its own follow: its steps are counted, and the answer says nothing is followed', async () => {
    const told = 'Ticket to merged pull request'
    const story = (playback: Record<string, unknown>): Promise<Answer> => call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', scenario: told, view: 'story', part: 'lead' }, { type: 'playback', do: 'pause', ...playback }] })
    const last = await story({ follow: 'lead', beat: 5 })
    expect(last.status).toBe(200)
    expect(last.body.following).toBeNull()
    expect(last.body.note).toMatch(/^Story follows its own telling, so no piece of work is followed there: open Simulate or Observe to follow ".+"\.$/)
    const past = await story({ follow: 'lead', beat: 6 })
    expect(past.status).toBe(400)
    expect(past.body.error).toBe('"beat" 6 is not a step of "Ticket to merged pull request": its run has 6 steps, and "beat" counts them from 0: 0 to 5.')
    expect(past.body.following).toBeUndefined()
  })

  it('a step asked of a tab that already follows a piece of work is counted on that piece of work, while the list leaves its run alone', async () => {
    const { cases, hops, steps } = await load()
    const doc = await document()
    const busy = doc.factory!.scenarios.find((scenario) => scenario.name === BUSY)!
    const open = await tab('ticket-line', 'browser-follows1')
    const says = { ...viewIn('factory'), factoryView: 'observe', scenario: busy.id, part: 'load', following: cases.find((one) => one.number === 2)!.name }
    expect((await call('PUT', '/api/diagrams/ticket-line/ui', { view: says }, { 'X-Superglass-Client': 'browser-follows1' })).status).toBe(200)
    const bare = (beat: number, factory: Record<string, unknown> = {}): Promise<Answer> => call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', scenario: BUSY, ...factory }, { type: 'playback', do: 'pause', beat }] })
    const past = await bare(hops(2))
    expect(past.status).toBe(400)
    expect(past.body.steps).toBe(hops(2))
    expect(past.body.following).toBe(says.following)
    expect((await bare(hops(2) - 1)).status).toBe(200)
    // Another part is another run: what was followed is let go there, and the run's own steps count.
    const lead = await bare(steps + 50, { part: 'lead' })
    expect(lead.status).toBe(400)
    expect(lead.body.following).toBeUndefined()
    open.close()
  })
})

describe('POST /api/diagrams/:id/ui: a step that is not there', () => {
  it('is refused with how many steps the run has; the steps there are, and the first, go through', async () => {
    const at = (beat: number, scenario = 'Ticket to merged pull request'): Promise<Answer> => call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', scenario }, { type: 'playback', do: 'pause', beat }] })
    const past = await at(6)
    expect(past.status).toBe(400)
    expect(past.body.error).toBe('"beat" 6 is not a step of "Ticket to merged pull request": its run has 6 steps, and "beat" counts them from 0: 0 to 5.')
    expect(past.body.steps).toBe(6)
    expect((await at(5)).status).toBe(200)
    expect((await at(0)).status).toBe(200)
    // With no scenario in the list the steps are those of the scenario the tab says it has in hand, else of the first.
    const bare = await call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'playback', do: 'seek', beat: 99 }] })
    expect(bare.status).toBe(400)
    expect(bare.body.error).toContain('is not a step of "Ticket to merged pull request"')
  })
})

describe('what work waits for, and the view Bottleneck, over HTTP (ai-factory-toc.md, T8.2)', () => {
  const BUSY = 'A busy day'
  /** The load of the busy day as the engine works it out here, with what the readers of the chapter are asked with. */
  const busyLoad = async (whatIf: WhatIf | null = null) => {
    const doc = await document()
    const graph = readFactory(doc)
    const scenario = doc.factory!.scenarios.find((one) => one.name === BUSY)!
    const run = simulate(graph, scenario, whatIf ? { part: 'load', whatIf: whatIf.id } : { part: 'load' })
    return { doc, graph, scenario, run, reader: readRun(run, graph) }
  }

  it('a run asked with "plays", "at" and "prove" answers what the one function answers, and a run that is not asked has none of the three', async () => {
    const plain = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: BUSY })
    expect(plain.status).toBe(200)
    for (const key of ['plays', 'waiting', 'trials']) expect(key in plain.body, key).toBe(false)
    const request = { scenario: BUSY, plays: true, at: 'worst', prove: true } as const
    const asked = await call('POST', '/api/diagrams/ticket-line/runs', request)
    expect(asked.status).toBe(200)
    for (const key of ['plays', 'waiting', 'trials']) expect(Array.isArray(asked.body[key]), key).toBe(true)
    // The same run, whoever asks for it: the server answers with the pure function's own answer.
    const here = runScenario(await document(), request)
    expect(asked.body.text).toBe(here.text)
    expect(asked.body.plays).toEqual(JSON.parse(JSON.stringify(here.plays)))
    expect(asked.body.trials).toEqual(JSON.parse(JSON.stringify(here.trials)))
    expect(asked.body.waiting).toEqual(here.waiting)
    expect(asked.body.bottleneck).toEqual(here.bottleneck)
    expect(asked.body.totals).toEqual(plain.body.totals)
    // What is not one of the three is refused by name.
    const refused = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: BUSY, at: 'now' })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toBe('"at" must be a moment of the run in seconds (0 or more) or "worst", not "now".')
    const drawn = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: BUSY, asDrawn: true, prove: true })
    expect(drawn.status).toBe(400)
    expect(drawn.body.error).toBe('"prove" tries things on the scenario, with its own changes in force, and "asDrawn" leaves those out: send one of the two.')
  })

  it('the block of a load\'s text is the one its writer gives for the agent, asked with what was tried', async () => {
    const { doc, graph, scenario, run, reader } = await busyLoad()
    const asked = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: BUSY, plays: true })
    const block = bottleneckText(run, graph, reader, verdict(run, graph, reader), { doc, scenario, for: 'agent', plays: true, trials: whatWasTried(doc, scenario, run, { whatIf: null }), usualSaid: numbersNobodySet(doc, graph).unset > 0 })
    const lines = (asked.body.text as string).split('\n')
    let from = 0
    for (const line of block.split('\n').filter((one) => one.trim() !== '')) {
      const at = lines.indexOf(line, from)
      expect(at, line).toBeGreaterThanOrEqual(from)
      from = at + 1
    }
  })

  it('setScenario "addWhatIf" through the server adds one what-if, marked as made by an agent, and leaves the person\'s own', async () => {
    const before = (await busyLoad()).scenario.whatIfs ?? []
    const added = await call('POST', '/api/diagrams/ticket-line/ops', { ops: [{ op: 'setScenario', scenario: BUSY, addWhatIf: { name: 'Three reviewers', play: 'oneMore', about: 'Two more people read.', changes: [{ shape: 'Reviewer', set: { workers: 3 } }] } }] })
    expect(added.status).toBe(200)
    const after = (await busyLoad()).scenario.whatIfs ?? []
    expect(after.slice(0, before.length)).toEqual(before)
    expect(after).toHaveLength(before.length + 1)
    expect(after[after.length - 1]).toMatchObject({ name: 'Three reviewers', play: 'oneMore', by: 'agent', about: 'Two more people read.' })
    for (const one of before) expect(one).not.toHaveProperty('by')
    // It runs by its name, and stands in what was tried.
    const ran = await call('POST', '/api/diagrams/ticket-line/runs', { scenario: BUSY, whatIf: 'Three reviewers' })
    expect(ran.status).toBe(200)
    expect(ran.body.whatIf).toBe('Three reviewers')
    const both = await call('POST', '/api/diagrams/ticket-line/ops', { ops: [{ op: 'setScenario', scenario: BUSY, whatIfs: [], addWhatIf: { name: 'Other', changes: [] } }] })
    expect(both.status).toBe(400)
    expect(both.body.error).toContain('"addWhatIf" adds one what-if and leaves the others as they are, and "whatIfs" gives the whole list anew: send one of the two.')
    expect((await call('POST', '/api/diagrams/ticket-line/undo')).status).toBe(200)
    expect((await busyLoad()).scenario.whatIfs).toEqual(before)
  })

  it('exports "The bottleneck" as Markdown, in Node, by its one writer, named after the scenario; with a what-if beside the run without it', async () => {
    const markdown = (options: Record<string, unknown>): Promise<Answer> => call('POST', '/api/diagrams/ticket-line/export', { format: 'md', options })
    const { doc, graph, scenario, run, reader } = await busyLoad()
    const written = await markdown({ what: 'bottleneck', scenario: BUSY })
    expect(written.status).toBe(200)
    expect(written.headers.get('content-type')).toContain('text/markdown')
    expect(written.headers.get('x-superglass-renderer')).toBe('node')
    expect(written.headers.get('content-disposition')).toContain('filename="Ticket line - A busy day - bottleneck.md"')
    // The file is what the writer says in one fenced block of plain text.
    expect(written.body).toBe(`${FENCE}text\n${bottleneckDocument(run, graph, reader, verdict(run, graph, reader), { doc, scenario, trials: whatWasTried(doc, scenario, run, { whatIf: null }) })}\n${FENCE}\n`)
    // For a person: no line of JSON to copy, no seconds after a moment.
    expect(written.body).not.toMatch(/\{"|\d s in\)/)
    const whatIf = scenario.whatIfs![0]
    const tried = await busyLoad(whatIf)
    const beside = await markdown({ what: 'bottleneck', scenario: BUSY, whatIf: 'Two reviewers' })
    expect(beside.status).toBe(200)
    expect(beside.body).toContain('What if: Two reviewers')
    // The run it is of is the stage's run of that what-if; the verdict is said beside the run without it.
    expect(beside.body).toContain(verdictText(verdict(tried.run, graph, tried.reader, run)).split('\n')[0])
    // The writer is handed how many stood in line at the end of the two runs, at the shape work waited at for
    // longest with the what-if, so that a line that moved is said with both counts.
    const longest = tried.run.totals.bottleneck!
    const lines = { now: inLineAt(tried.run, graph, tried.reader, longest, tried.run.ended), was: inLineAt(run, graph, reader, longest, run.ended) }
    expect(beside.body).toBe(`${FENCE}text\n${bottleneckDocument(tried.run, graph, tried.reader, verdict(tried.run, graph, tried.reader, run), { doc, scenario, trials: whatWasTried(doc, scenario, tried.run, { whatIf, was: readDown(run, graph, { constraint: true, lineAt: null }) }), lines })}\n${FENCE}\n`)
    // Of a scenario with no load it is of its one piece of work, as a run request takes the part unasked: the
    // export says what the card and the run's text say of it, never the sentence of a load that keeps up (T4.1, row 1).
    const one = await markdown({ what: 'bottleneck', scenario: 'Ticket to merged pull request' })
    expect(one.status).toBe(200)
    expect(one.body).toContain('One piece of work shows what holds it, not what holds the factory back.')
    expect(one.body).not.toMatch(/No bottleneck|Does not fit/)
    expect((await call('POST', '/api/diagrams/ticket-line/runs', { scenario: 'Ticket to merged pull request', at: 0 })).body.text).toContain('One piece of work shows what holds it, not what holds the factory back.')
    const missing = await markdown({ what: 'bottleneck', scenario: BUSY, whatIf: 'Nope' })
    expect(missing.status).toBe(400)
    expect(missing.body.error).toContain('Its what-ifs: "Two reviewers".')
    expect((await markdown({ what: 'bottleneck', scenario: BUSY, diagram: 'g1' })).status).toBe(400)
  })

  it('the view "bottleneck" is taken by its id and plays the load: what is asked of the run is held against the load\'s', async () => {
    const { scenario, reader } = await busyLoad()
    const second = reader.cases().find((one) => one.number === 2)!
    const follow = (view: string): Promise<Answer> => call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', scenario: BUSY, view }, { type: 'playback', do: 'pause', follow: 2 }] })
    // A tab has said what it has on its stage, so the part is the one the view plays.
    const open = await tab('ticket-line', 'browser-bottleneck1')
    expect((await call('PUT', '/api/diagrams/ticket-line/ui', { view: { ...viewIn('factory'), scenario: scenario.id } }, { 'X-Superglass-Client': 'browser-bottleneck1' })).status).toBe(200)
    // Bottleneck plays the load, as Simulate does: its second piece of work is there to follow.
    for (const view of ['bottleneck', 'simulate']) {
      const sent = await follow(view)
      expect(sent.status, view).toBe(200)
      expect(sent.body.following, view).toBe(second.name)
      expect(sent.body.actions[0]).toMatchObject({ type: 'factory', view })
    }
    // Build plays the lead, which is one piece of work.
    const build = await follow('build')
    expect(build.status).toBe(400)
    expect(build.body.error).toContain('There is no piece of work number 2 in this run: it has one, number 1.')
    // A scenario with no load (one piece of work): there Bottleneck has the lead on its stage, as Simulate has,
    // so what is asked of the run is held against that one piece of work, and the view is opened all the same.
    const alone = await call('POST', '/api/diagrams/ticket-line/ops', { ops: [{ op: 'setScenario', scenario: 'One ticket alone', load: 'one', starts: ['Ticket'] }] })
    expect(alone.status).toBe(200)
    for (const view of ['bottleneck', 'simulate']) {
      const second = await call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', scenario: 'One ticket alone', view }, { type: 'playback', do: 'pause', follow: 2 }] })
      expect(second.status, view).toBe(400)
      expect(second.body.error, view).toContain('There is no piece of work number 2 in this run: it has one, number 1.')
      const first = await call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', scenario: 'One ticket alone', view }, { type: 'playback', do: 'pause', follow: 1 }] })
      expect(first.status, view).toBe(200)
      expect(first.body.actions[0], view).toMatchObject({ type: 'factory', view })
    }
    expect((await call('POST', '/api/diagrams/ticket-line/ops', { ops: [{ op: 'removeScenario', scenario: 'One ticket alone' }] })).status).toBe(200)
    open.close()
    const unknown = await call('POST', '/api/diagrams/ticket-line/ui', { actions: [{ type: 'factory', view: 'constraint' }] })
    expect(unknown.status).toBe(400)
    expect(unknown.body.error).toContain('bottleneck')
  })
})

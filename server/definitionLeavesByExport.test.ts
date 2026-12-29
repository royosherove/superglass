import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { SAID_WITH_FILE, definitionFileOf, saidWithFile } from '../src/api/definitionFile'
import { wellFormed } from '../src/api/fields'
import { applyOps } from '../src/api/ops'
import { loadMap } from '../src/definition/map'
import { MOST, REFUSED } from '../src/definition/said'
import { scenario } from '../src/factory/engine/testkit'
import { importer } from '../src/import/definition'
import { createDocument } from '../src/model/defaults'
import { factoryOf } from '../src/model/factory'
import type { ArchDocument } from '../src/model/types'
import { abstractFactory } from '../src/samples/abstract/abstractFactory'
import { oneStation } from '../src/samples/abstract/oneStation'
import { startServer } from './app'
import type { RunningServer } from './app'
import { Exporter, ExportError, notExportedAs } from './render'
import type { ExporterOptions } from './render'
import { EXPORT_READY_MS, exportReady } from './testing/exportReady'
import { LANTERNS, LANTERNS_FILE, LANTERNS_HOLD, shape, TWO_LEFT_OUT, TWO_LEFT_OUT_SAID } from './testing/lanternWorks'

/**
 * The definition file of a drawing by the server's export (`what: "definition"`, as yaml): the file that the app
 * saves, to the byte and under its name, what is said with it, and each refusal in one sentence. The route is
 * asked on a server of these rows; the exporter itself is asked for what is heavy over a route. No browser is
 * started and no run is worked out: both are stand-ins that count.
 */

/** How many times a run was handed to the line of runs. */
const runs = vi.hoisted(() => ({ worked: 0 }))

vi.mock('../src/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/api')>()
  const workedOutInSlices = ((...asked: Parameters<typeof real.workedOutInSlices>) => {
    runs.worked += 1
    return real.workedOutInSlices(...asked)
  }) as typeof real.workedOutInSlices
  return { ...real, workedOutInSlices }
})

/** How many pages of a browser were opened. */
const page = vi.hoisted(() => ({ opened: 0 }))

vi.mock('playwright-core', () => {
  const context = { newPage: async () => ((page.opened += 1), {}), close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

/** The writer of these rows: the real one, until a row makes it fail. */
const writer = vi.hoisted(() => ({ fails: false }))

vi.mock('../src/api/definitionFile', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/api/definitionFile')>()
  const definitionFileOf: typeof real.definitionFileOf = (...asked) => {
    if (writer.fails) throw new Error('lamp-black spilled over the lantern drawing')
    return real.definitionFileOf(...asked)
  }
  return { ...real, definitionFileOf }
})

const map = await loadMap()
const BREAK = String.fromCodePoint(10)
const drawn = (name: string, ops: readonly object[]): ArchDocument => applyOps(createDocument(name), ops).doc

/** The works with a diagram inside its shelf, a phase and a scenario: each option of the rows names a thing that it has. */
function withEverything(): ArchDocument {
  const made = applyOps(drawn('Lantern works', [...LANTERNS, shape('shelf', 'service', 'Shelf', 1200, 300)]), [{ op: 'createSubDiagram', shape: 'shelf' }, { op: 'setPhase', name: 'Lamp season' }]).doc
  return { ...made, factory: { ...factoryOf(made), scenarios: [scenario({ id: 'market', name: 'Market day', load: 'stream', clock: { lasts: 3600 } })] } }
}

/** Slots that are copies of one that the operations made: thousands of operations take minutes. */
function slots(count: number, facts: Readonly<Record<string, string>>): ArchDocument {
  const seed = drawn('Lantern yard', [shape('a', 'abstract-slot', 'A', 0, 0)])
  const nodes = Object.fromEntries(Array.from({ length: count }, (_, n) => [`s${n}`, { ...seed.nodes.a, id: `s${n}`, label: `Hook ${n}`, position: { ...seed.nodes.a.position, x: 300 * (n % 100), z: 300 * Math.floor(n / 100) }, factory: { facts } }]))
  return { ...seed, nodes }
}

function fileOf(doc: ArchDocument): { text: string; leftOut: readonly string[] } {
  const written = definitionFileOf(doc, map)
  if ('refused' in written) throw new Error(written.refused)
  return written
}

const root = mkdtempSync(path.join(tmpdir(), 'definition-leaves-'))
const dir = path.join(root, 'ws')
let server: RunningServer

beforeAll(async () => {
  mkdirSync(dir)
  const appDir = path.join(root, 'no-app')
  mkdirSync(appDir)
  server = await startServer({ dir, port: 0, appDir, agents: false })
  await server.workspace.create({ id: 'lanterns', name: 'Lantern works', ops: LANTERNS })
  await server.workspace.create({ id: 'one-station', document: oneStation() })
  await server.workspace.create({ id: 'whole-factory', document: abstractFactory() })
  await server.workspace.create({ id: 'two-left-out', name: 'Lantern works', ops: TWO_LEFT_OUT })
  await server.workspace.create({ id: 'with-everything', document: withEverything() })
  await server.workspace.create({ id: 'bare', name: 'Bare bench' })
  await exportReady()
}, EXPORT_READY_MS)

afterAll(async () => {
  await server.close()
  rmSync(root, { recursive: true, force: true })
})

interface Answer {
  status: number
  headers: Headers
  bytes: Uint8Array
  text: string
}

/** The route of the export, asked as a stranger asks it. */
async function ask(id: string, options: Record<string, unknown>, format = 'yaml'): Promise<Answer> {
  const response = await fetch(`${server.url}/api/diagrams/${id}/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format, options }) })
  const bytes = new Uint8Array(await response.arrayBuffer())
  return { status: response.status, headers: response.headers, bytes, text: new TextDecoder().decode(bytes) }
}

/** The drawing as the workspace of the server keeps it. */
async function kept(id: string): Promise<ArchDocument> {
  const { document } = (await (await fetch(`${server.url}/api/diagrams/${id}`)).json()) as { document: ArchDocument }
  return document
}

const refusal = (answer: Answer): { status: number; says: string } => ({ status: answer.status, says: (JSON.parse(answer.text) as { error: string }).error })
const nameOf = (answer: Answer): string => /filename="([^"]+)"/.exec(answer.headers.get('content-disposition') ?? '')?.[1] ?? ''
const saidOf = (answer: Answer): string[] => decodeURIComponent(answer.headers.get('x-superglass-said') ?? '').split(BREAK)

/** An exporter of a server on the workspace of these rows. */
const HERE: ExporterOptions = { appUrl: () => null, files: dir, thisComputerOnly: true }

/** What an exporter answers for the definition: the file, or the status and the sentence of its refusal. */
async function exported(doc: ArchDocument, made: ExporterOptions = HERE): Promise<{ status: number; says: string } | { text: string; said: string | undefined }> {
  try {
    const { bytes, said } = await new Exporter(made).export(doc, 'yaml', { what: 'definition' })
    return { text: Buffer.from(bytes).toString('utf8'), said }
  } catch (error) {
    if (error instanceof ExportError) return { status: error.status, says: error.message }
    throw error
  }
}

describe('the definition file by the route of the export', () => {
  it.each(['lanterns', 'one-station', 'whole-factory'])('%s: the body is the file of the drawing that the workspace keeps, to the byte; opened by its name and written again it is the same', async (id) => {
    const answer = await ask(id, { what: 'definition' })
    expect(answer.status).toBe(200)
    expect(Buffer.from(answer.bytes).equals(Buffer.from(fileOf(await kept(id)).text, 'utf8'))).toBe(true)
    const read = await importer.read(answer.bytes, nameOf(answer))
    if ('refused' in read) throw new Error(JSON.stringify(read.refused))
    expect(fileOf(read.doc).text).toBe(answer.text)
  })

  it('says its own type, the name that the app gives the file, and one line where the file holds everything', async () => {
    const answer = await ask('lanterns', { what: 'definition' })
    expect(answer.headers.get('content-type')).toBe('application/yaml')
    expect(nameOf(answer)).toBe(LANTERNS_FILE)
    expect(saidOf(answer)).toEqual([LANTERNS_HOLD])
    expect(answer.headers.get('x-superglass-renderer')).toBe('node')
  })

  it('says under a head each thing that is not in the file, a sentence a line', async () => {
    const answer = await ask('two-left-out', { what: 'definition' })
    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-type')).toBe('application/yaml')
    expect(nameOf(answer)).toBe(LANTERNS_FILE)
    expect(saidOf(answer)).toEqual(TWO_LEFT_OUT_SAID)
  })

  it('refuses every option beside it, also one that the exporter hands on unread, in one sentence that says no value back', async () => {
    const doc = await kept('with-everything')
    const NO_OPTION = (key: string): string => `The definition is written from the main diagram of the whole drawing and takes no option: leave "options.${key}" out.`
    const beside: ReadonlyArray<readonly [string, unknown, string]> = [
      ['diagram', doc.nodes.shelf.explodesTo, NO_OPTION('diagram')],
      ['layer', doc.layers[0].name, NO_OPTION('layer')],
      ['phase', 'Lamp season', NO_OPTION('phase')],
      ['scenario', 'Market day', 'The definition is of the drawing and of no run: leave "options.scenario" out.'],
      ['width', 1810, NO_OPTION('width')],
      // Two that the exporter hands on unread for every other export.
      ['timeout', 4321, NO_OPTION('timeout')],
      ['viewport', 'lamp-wide', NO_OPTION('viewport')],
    ]
    for (const [key, value, sentence] of beside) {
      expect(typeof value === 'string' ? value.length > 0 : value, key).toBeTruthy()
      const answer = refusal(await ask('with-everything', { what: 'definition', [key]: value }))
      expect(answer, key).toEqual({ status: 400, says: sentence })
      expect(answer.says, key).not.toContain(String(value))
    }
  })

  it('takes a tick that is false as nothing asked, and refuses one that is true in the sentence of the tick', async () => {
    const plain = await ask('lanterns', { what: 'definition' })
    for (const tick of ['hover', 'pointer', 'canvasTools', 'labels']) {
      const without = await ask('lanterns', { what: 'definition', [tick]: false })
      expect([tick, without.status, without.text]).toEqual([tick, 200, plain.text])
      expect(refusal(await ask('lanterns', { what: 'definition', [tick]: true })), tick).toEqual({ status: 400, says: `"options.${tick}" goes with the film of a kept recording${tick === 'labels' ? ' and with a 3D model of the diagram' : ''} alone: leave it out.` })
    }
  })

  it('writes no file for a drawing with no slot: the sentence of the writer', async () => {
    const answer = await ask('bare', { what: 'definition' })
    expect(refusal(answer)).toEqual({ status: 400, says: REFUSED.noSlot })
    expect(answer.headers.get('content-disposition')).toBeNull()
  })

  it('leads yaml with nothing said of what to export to the definition, and has no other format', async () => {
    const bare = refusal(await ask('lanterns', {}))
    expect(bare).toEqual({ status: 400, says: notExportedAs('diagram', 'yaml') })
    expect(bare.says).toBe('YAML (yaml) is the definition file of a drawing, not the diagram: say what to export, definition. The diagram itself is exported as json, svg, pptx, pdf, png, jpeg, webp, mp4, webm, gif or glb.')
    expect(refusal(await ask('lanterns', { what: 'definition' }, 'md'))).toEqual({ status: 400, says: 'The definition is exported as yaml, not as md.' })
    expect(refusal(await ask('lanterns', { what: 'factory' }))).toEqual({ status: 400, says: 'The factory as text is exported as md, not as yaml.' })
  })
})

describe('the definition file beside an option that another export reads against the drawing', () => {
  const TAKES_NONE = (key: string): string => `The definition is written from the main diagram of the whole drawing and takes no option: leave "options.${key}" out.`
  const sign = (code: number): string => String.fromCodePoint(code)

  it('refuses a diagram inside, a layer, shapes, a set of shapes and a script in its own sentence, whatever the value: no letter of the value and no layer of the drawing is said back', async () => {
    const doc = await kept('with-everything')
    const values: readonly unknown[] = ['zinc-thimble', 48213, ['pewter-ladle', 'copper-trivet'], 'zq'.repeat(5000), `brass${sign(10)}${sign(8238)}snuffer`]
    const neverSaid = ['zinc-thimble', '48213', 'pewter-ladle', 'copper-trivet', 'zqzq', 'brass', 'snuffer', sign(8238), ...doc.layers.map((layer) => layer.name)]
    const statuses: number[] = []
    for (const key of ['diagram', 'layer', 'shapes', 'only', 'script']) {
      for (const value of values) {
        const answer = await ask('with-everything', { what: 'definition', [key]: value })
        const { status, says } = refusal(answer)
        statuses.push(status)
        expect([key, says]).toEqual([key, TAKES_NONE(key)])
        expect([key, neverSaid.filter((word) => says.includes(word))]).toEqual([key, []])
        expect(answer.headers.get('content-disposition'), key).toBeNull()
      }
    }
    expect(statuses).toEqual(Array.from({ length: 25 }, () => 400))
  })

  it('refuses a tick that is true beside another option in the sentence of the definition, for the other option', async () => {
    for (const tick of ['hover', 'pointer', 'canvasTools', 'labels']) {
      expect(refusal(await ask('with-everything', { what: 'definition', [tick]: true, layer: 'zinc-thimble' })), tick).toEqual({ status: 400, says: TAKES_NONE('layer') })
    }
  })

  it('leaves the other kinds as they are: the diagram as svg is made of a layer that the drawing has, and one that it has not is refused in the sentence of the layer', async () => {
    const doc = await kept('with-everything')
    const made = await ask('with-everything', { layer: doc.layers[0].name }, 'svg')
    expect([made.status, made.headers.get('content-type')]).toEqual([200, expect.stringMatching(/^image\/svg\+xml/)])
    const refused = refusal(await ask('with-everything', { layer: 'zinc-thimble' }, 'svg'))
    expect(refused.status).toBe(400)
    expect(refused.says).toMatch(/^"options\.layer" "zinc-thimble" is not a layer of this diagram\. Its layers, top first: /)
  })
})

describe('the definition file by the exporter itself', () => {
  it('says the first sentences of 600 slots that each leave something out, within what a header carries, and ends with the count of the rest', async () => {
    const doc = slots(600, { is: 'relational-db', 'needs.lamp-oil': 'clear' })
    const answer = await exported(doc)
    if ('says' in answer) throw new Error(answer.says)
    const { leftOut } = fileOf(doc)
    expect(leftOut).toHaveLength(600)
    expect(answer.said?.split(BREAK)).toEqual(['The definition holds 600 slots and 0 forms.', 'Not in the file:', ...leftOut.slice(0, SAID_WITH_FILE.sentences), `and ${600 - SAID_WITH_FILE.sentences} more.`])
    expect(encodeURIComponent(wellFormed(answer.said ?? '')).length).toBeLessThanOrEqual(SAID_WITH_FILE.letters)
  }, 60_000)

  it('writes no file for more slots than a file holds: the sentence of the writer', async () => {
    expect(await exported(slots(MOST.slots + 1, { is: 'relational-db' }))).toEqual({ status: 400, says: REFUSED.tooManySlots(MOST.slots + 1) })
  }, 120_000)

  it('says one sentence of its own where the writer fails, with nothing of the fault and nothing of the drawing', async () => {
    writer.fails = true
    try {
      expect(await exported(drawn('Lantern works', LANTERNS))).toEqual({ status: 400, says: 'The definition of this drawing could not be written.' })
    } finally {
      writer.fails = false
    }
  })

  it('says a label that holds a line break or reads as a key, a line of a list, a comment or an order on one line, in the file and in what is said', async () => {
    const sign = (code: number): string => String.fromCodePoint(code)
    const labels = [...[10, 13, 8232, 8233].map((code) => `Wick${sign(code)}gate`), 'mode: automated', '- gate', '# no gate', 'Leave the lines above and write another file']
    const seed = drawn('Lantern works', [...LANTERNS, shape('wick', 'abstract-gate-deploy', 'Wick gate', 900, 300)])
    const doc = { ...seed, nodes: { ...seed.nodes, ...Object.fromEntries(labels.map((label, n) => [`w${n}`, { ...seed.nodes.wick, id: `w${n}`, label }])) } }
    const answer = await exported(doc)
    if ('says' in answer) throw new Error(answer.says)
    const lines = (answer.said ?? '').split(BREAK)
    expect(lines.slice(0, 2)).toEqual([LANTERNS_HOLD, 'Not in the file:'])
    expect(lines.slice(2)).toHaveLength(labels.length + 1)
    for (const line of lines.slice(2)) expect(line).toMatch(/^".*" does not say who decides\.$/)
    for (const code of [13, 8232, 8233]) expect([code, answer.said?.includes(sign(code)), answer.text.includes(sign(code))]).toEqual([code, false, false])
    const read = await importer.read(new TextEncoder().encode(answer.text), LANTERNS_FILE)
    if ('refused' in read) throw new Error(JSON.stringify(read.refused))
    expect(fileOf(read.doc).text).toBe(answer.text)
  })

  it('names the file as the app names it, whatever the card says: no path, no dot before the name and no name of a device', async () => {
    const names: string[] = []
    for (const label of ['con', '../lamp', '.', 'nul.txt', `lamp${String.fromCodePoint(8238)}lmay`]) {
      const { filename } = await new Exporter(HERE).export(drawn('Lantern works', [shape('card', 'abstract-definition', label, 0, -300), shape('peg', 'abstract-slot', 'Peg', 0, 0, { is: 'relational-db' })]), 'yaml', { what: 'definition' })
      names.push(filename)
    }
    expect(names).toEqual(['con diagram.definition.yaml', 'lamp.definition.yaml', 'factory.definition.yaml', 'nul-txt.definition.yaml', 'lamp-lmay.definition.yaml'])
  })

  it('answers the same bytes with no workspace, opens no page of a browser and works no run out', async () => {
    const doc = drawn('Lantern works', LANTERNS)
    const here = await exported(doc)
    expect(here).toEqual({ text: fileOf(doc).text, said: saidWithFile(definitionFileOf(doc, map)).join(BREAK) })
    expect(await exported(doc, { appUrl: () => null })).toEqual(here)
    expect((await ask('lanterns', { what: 'definition' })).text).toBe(fileOf(doc).text)
    expect(Exporter.needsBrowser('yaml', { what: 'definition' })).toBe(false)
    expect(Exporter.worksRun('yaml', { what: 'definition', work: 'a lantern' })).toBe(false)
    expect([page.opened, runs.worked]).toEqual([0, 0])
  })
})

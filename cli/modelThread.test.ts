import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Worker, WorkerOptions } from 'node:worker_threads'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { answerTo } from '../src/solid/model/jobs'
import { binaryStl, cube } from '../src/solid/model/testing/figures'
import { fileOf, importsOf, loadedWith, sourcesOf } from '../src/testing/imports'
import { readModelInThread } from './modelThread'

/** Every thread that the end made in a row, with what it was made with. */
const made = vi.hoisted(() => ({ threads: [] as Array<{ thread: Worker; options: WorkerOptions | undefined }> }))

// The real threads of Node, counted: each row starts real ones on stand-in scripts of its own.
vi.mock('node:worker_threads', async (original) => {
  const real = await original<typeof import('node:worker_threads')>()
  class Counted extends real.Worker {
    constructor(script: string | URL, options?: WorkerOptions) {
      super(script, options)
      made.threads.push({ thread: this, options })
    }
  }
  return { ...real, Worker: Counted }
})

/** The stand-in scripts, written into a folder of this file's own and taken away with it. */
const FOLDER = mkdtempSync(path.join(tmpdir(), 'model-thread-rows-'))
const STAND_INS = {
  /** Answers what the row tells it: the bytes it is handed are that answer as JSON, a form as a list of its bytes. */
  says: `import { parentPort } from 'node:worker_threads'
parentPort.once('message', (bytes) => {
  const told = JSON.parse(new TextDecoder().decode(bytes))
  if (Array.isArray(told?.stored)) told.stored = Uint8Array.from(told.stored)
  parentPort.postMessage(told)
})`,
  /** Answers how many bytes lie in the buffer that it was handed. */
  weighs: `import { parentPort } from 'node:worker_threads'
parentPort.once('message', (bytes) => parentPort.postMessage({ n: 0, ask: 'read', why: 'too-many', had: bytes.buffer.byteLength }))`,
  /** Answers what a thread could reach of the process that started it: its arguments, its options of node and its environment. */
  looks: `import { parentPort } from 'node:worker_threads'
parentPort.postMessage({ n: 0, ask: 'read', why: 'too-many', had: process.argv.length - 2 + process.execArgv.length + Object.keys(process.env).length })`,
  waits: 'setInterval(() => {}, 1000)',
  spins: 'for (;;) {}',
  throws: "throw new Error('made up')",
  ends: 'process.exit(3)',
  /** Holds more and more until its engine has three times the bound that it was started with, and only then answers. */
  grows: `import { parentPort, resourceLimits } from 'node:worker_threads'
const most = 3 * 1024 * 1024 * (resourceLimits.maxOldGenerationSizeMb ?? 0)
const held = []
while (process.memoryUsage().heapUsed < most) held.push(Array.from({ length: 10_000 }, (_, at) => ({ at })))
parentPort.postMessage({ n: 0, ask: 'read', why: 'empty' })`,
}
type StandIn = keyof typeof STAND_INS
for (const [name, code] of Object.entries(STAND_INS)) writeFileSync(path.join(FOLDER, `${name}.mjs`), code)
const standIn = (name: StandIn): string => path.join(FOLDER, `${name}.mjs`)

afterAll(() => rmSync(FOLDER, { recursive: true, force: true }))
afterEach(() => {
  made.threads.length = 0
})

const FAILED = { ok: false, why: 'failed' }
const NO_BYTES = new Uint8Array(0)
/** A thread that has ended has no number: Node sets it to -1. */
const stillRunning = (): number[] => made.threads.map(({ thread }) => thread.threadId).filter((id) => id !== -1)

/** What the end answers where its thread says `answer`. */
const toldBy = (answer: unknown): ReturnType<typeof readModelInThread> => readModelInThread(new TextEncoder().encode(JSON.stringify(answer)), standIn('says'))

describe('a model file read in a thread of its own', () => {
  it('answers the form that the thread hands back, with what the head of the form says, and leaves no thread', async () => {
    const form = await answerTo({ n: 0, ask: 'read', file: binaryStl(cube()) })
    const read = await toldBy({ n: 0, ask: 'read', stored: 'stored' in form ? Array.from(form.stored) : [] })
    expect(read).toMatchObject({ ok: true, triangles: 12, had: 12, plain: true })
    expect(made.threads).toHaveLength(1)
    expect(stillRunning()).toEqual([])
  })

  it('starts its thread with no argument, no option of node, an empty environment, no input, its output held and its memory bound', async () => {
    await toldBy({ n: 0, ask: 'read', why: 'empty' })
    const { resourceLimits, ...rest } = made.threads[0].options ?? {}
    expect(rest).toEqual({ argv: [], execArgv: [], env: {}, stdin: false, stdout: true, stderr: true })
    expect(resourceLimits?.maxOldGenerationSizeMb).toBeGreaterThan(0)
    expect(resourceLimits?.maxYoungGenerationSizeMb).toBeGreaterThan(0)
    expect(await readModelInThread(NO_BYTES, standIn('looks'))).toEqual({ ok: false, why: 'too-many', had: 0 })
  })

  it('hands over the bytes of the file alone where they are a window of a larger buffer', async () => {
    const larger = new Uint8Array(4096)
    expect(await readModelInThread(larger.subarray(100, 150), standIn('weighs'))).toEqual({ ok: false, why: 'too-many', had: 50 })
    expect(await readModelInThread(larger, standIn('weighs'))).toEqual({ ok: false, why: 'too-many', had: 4096 })
  })

  it('hands on a refusal in a word of the list, with its count', async () => {
    expect(await toldBy({ n: 0, ask: 'read', why: 'too-many', had: 2_500_000 })).toEqual({ ok: false, why: 'too-many', had: 2_500_000 })
  })

  it.each([
    ['a word of refusal that is none of the list', { n: 0, ask: 'read', why: 'made-up' }],
    ['a form whose head does not hold', { n: 0, ask: 'read', stored: [83, 71, 49, 1] }],
    ['a picture', { n: 0, ask: 'picture', picture: null }],
    ['that the page has no worker', { n: 0, ask: 'read', why: 'no-worker' }],
    ['that the ask was stopped', { n: 0, ask: 'read', why: 'stopped' }],
    ['that its roads are not closed', 'not-sealed'],
    ['a word alone', 'too-slow'],
    ['nothing', null],
  ])('a thread that answers %s has failed', async (_, answer) => {
    expect(await toldBy(answer)).toEqual(FAILED)
    expect(stillRunning()).toEqual([])
  })

  it.each(['waits', 'spins'] as const)('a thread that %s and never answers is ended at the clock: too slow, and the function returns with no thread left', async (name) => {
    expect(await readModelInThread(NO_BYTES, standIn(name), 0.2)).toEqual({ ok: false, why: 'too-slow' })
    expect(made.threads).toHaveLength(1)
    expect(stillRunning()).toEqual([])
  })

  it.each(['throws', 'ends', 'grows'] as const)('a thread that %s has failed, and the process lives', async (name) => {
    expect(await readModelInThread(NO_BYTES, standIn(name), 25)).toEqual(FAILED)
    expect(stillRunning()).toEqual([])
  })

  it('bytes that cannot be handed over have failed, and the thread that was started for them is gone', async () => {
    const bytes = new Uint8Array(8)
    structuredClone(bytes.buffer, { transfer: [bytes.buffer] })
    expect(await readModelInThread(bytes, standIn('says'))).toEqual(FAILED)
    expect(made.threads).toHaveLength(1)
    expect(stillRunning()).toEqual([])
  })

  it.each([
    ['no script stands', path.join(FOLDER, 'nowhere.mjs')],
    ['no script was found', null],
    ['the script is named by a path that Node starts no thread on', 'package.json'],
  ])('where %s it has failed and starts nothing', async (_, script) => {
    expect(await readModelInThread(NO_BYTES, script)).toEqual(FAILED)
    expect(made.threads).toEqual([])
  })
})

describe('what the Node side carries with the reading of a model file', () => {
  const MODEL = 'src/solid/model/'
  const END = 'cli/modelThread.ts'
  const SCRIPT = ['cli/modelReaderEntry.ts', 'cli/modelReaderScript.ts']
  const ofTheReaders = (entry: string): string[] => loadedWith(entry).files.filter((file) => file.startsWith(MODEL)).map((file) => file.slice(MODEL.length))

  it.each([END, ...SCRIPT])('%s loads neither the end of the page nor the index of the readers, which would carry the worker of the page', (entry) => {
    expect(ofTheReaders(entry)).not.toEqual(expect.arrayContaining(['client.ts']))
    expect(ofTheReaders(entry)).not.toEqual(expect.arrayContaining(['index.ts']))
  })

  it('the end loads the holding and what the holding reads, and no reader: none runs on the thread of the command', () => {
    expect(ofTheReaders(END)).toEqual(['answerHeld.ts', 'limits.ts', 'stored.ts'])
    expect(loadedWith(END).files).not.toEqual(expect.arrayContaining(SCRIPT))
  })

  it('the script loads the readers through their one function', () => {
    expect(ofTheReaders(SCRIPT[0])).toEqual(expect.arrayContaining(['jobs.ts', 'seal.ts', 'stl.ts', 'threemf.ts']))
  })

  it.each([
    ['server', []],
    ['mcp', ['mcp/server.ts']],
  ])('of the sources of %s the end is imported by %j, and its script by none', (folder, ends) => {
    const importing = (ours: readonly string[]): string[] => sourcesOf(folder).filter((file) => importsOf(file).some(({ from }) => ours.includes(fileOf(from, file) ?? '')))
    expect(importing([END])).toEqual(ends)
    expect(importing(SCRIPT)).toEqual([])
  })
})

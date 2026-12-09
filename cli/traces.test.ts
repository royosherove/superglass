import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { importRun, readImportRequest, STANDARD_INPUT, traceFileName } from '../src/api/traces'
import { TRACE_LIMITS } from '../src/factory/traces'
import { NAME } from '../src/name.mjs'
import { importInFlags } from './commands/factory'
import { EXIT } from './errors'
import { readSource } from './files'
import type { Io } from './io'
import { run } from './run'
import { openDiagram } from './where'

/**
 * A recorded run from the command line (docs/traces.md): `superglass run <diagram> --import <file>`, from the flags
 * that were typed, and what it does, done with the command line's own parts in its own process: the trace file
 * is read as the command line reads a file, the diagram through its handle (a workspace folder, a file of its
 * own, a running server), and `importRun` is called here. The trace is sent to no server. Every sample is MADE
 * UP: no system wrote it.
 */

const SAMPLES = path.resolve(__dirname, '../src/factory/traces/fixtures')
const FIRST = 'agent-3-model-2-tool.otlp.json'
const HEADLINE = 'Recorded 21 Nov, 14:02 UTC: 42.5 s, 7,040 tokens, cost not in the trace'
const LAST = 'Recorded 21 Nov, 14:02 UTC, read from agent-3-model-2-tool.otlp.json. Nothing here is simulated.'

/** The first sample with a prompt of more than 100,000 characters put into every place a span may say what was said. */
function withPrompt(text: string): string {
  const prompt = `PROMPTWORD ${'the customer wrote a long letter '.repeat(3200)}`
  const file = JSON.parse(text) as { resourceSpans: Array<{ scopeSpans: Array<{ spans: Array<{ attributes: unknown[]; events?: unknown[] }> }> }> }
  for (const span of file.resourceSpans[0].scopeSpans[0].spans) {
    for (const key of ['gen_ai.input.messages', 'gen_ai.output.messages', 'gen_ai.system_instructions', 'gen_ai.prompt', 'gen_ai.completion', 'gen_ai.tool.call.arguments', 'gen_ai.tool.call.result', 'input.value', 'output.value']) {
      span.attributes.push({ key, value: { stringValue: prompt } })
    }
    span.events = [{ name: 'gen_ai.user.message', attributes: [{ key: 'content', value: { stringValue: prompt } }] }]
  }
  return JSON.stringify(file)
}

/** The drawing to try on: Support agent, Bedrock (the concept), the tools search_orders and send_reply, a call from the agent to each. */
const OPS = [
  { op: 'addShape', concept: 'ephemeral-agent', label: 'Support agent' },
  { op: 'addShape', concept: 'bedrock', label: 'Bedrock' },
  { op: 'addShape', concept: 'mcp-server', label: 'search_orders' },
  { op: 'addShape', concept: 'mcp-server', label: 'send_reply' },
  { op: 'connect', from: 'Support agent', to: 'Bedrock', factory: { role: 'call' } },
  { op: 'connect', from: 'Support agent', to: 'search_orders', factory: { role: 'call' } },
  { op: 'connect', from: 'Support agent', to: 'send_reply', factory: { role: 'call' } },
]

let root: string
let dir: string
let traces: string
let stdin = ''

const io = (): Io => ({
  out: () => {},
  err: () => {},
  outBytes: () => {},
  readStdin: async () => stdin,
  env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
  cwd: root,
  home: path.join(root, 'home'),
})

async function arch3d(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const code = await run(args, { ...io(), out: (text) => out.push(text), err: (text) => err.push(text) })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** What the command does with `--import <file>`, done with its parts: the file read here, the diagram through its handle, the run read in this process. */
async function imported(diagram: string, source: string, globals: { dir?: string; server?: string } = { dir }, trace?: number) {
  const { text } = await readSource(io(), source)
  const handle = await openDiagram(diagram, globals, io())
  const { document } = await handle.read()
  return importRun(document, { text, name: traceFileName(source), ...(trace === undefined ? {} : { trace }) })
}

/** What a report of recorded work never says, as a pattern: money, the sentence of a simulation and its words. */
const OF_A_SIMULATION = `\\$0|Simulated in ${NAME.pattern.display}|luck|verdict|bottleneck`

/** The folders of the path that is typed, which no report says: the scratch folder by the name that this file gives it, and the two under it. */
const typedFolders = (): RegExp => new RegExp(`Secret Project|last night|${path.basename(root).replace(/-[^-]*$/, '')}`)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-traces-'))
  dir = path.join(root, 'ws')
  traces = path.join(root, 'Secret Project', 'last night')
  await mkdir(dir, { recursive: true })
  await mkdir(traces, { recursive: true })
  await writeFile(path.join(root, 'desk.ops.json'), JSON.stringify(OPS))
  for (const name of [FIRST, 'agent-3-model-2-tool.lenient.otlp.json', 'two-agents-hand-off.otlp.jsonl']) await writeFile(path.join(traces, name), await readFile(path.join(SAMPLES, name), 'utf8'))
  expect((await arch3d(['new', 'Support desk', '--from-ops', path.join(root, 'desk.ops.json'), '--dir', dir])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('a trace file read by the command line itself, on a diagram read through its handle', () => {
  it('a diagram of a workspace folder: the first line, the last, and what was placed', async () => {
    const report = await imported('support-desk', path.join(traces, FIRST))
    const lines = report.text.trimEnd().split('\n')
    expect(lines[0]).toBe(HEADLINE)
    expect(lines.at(-1)).toBe(LAST)
    expect(lines).toContain('6 of 6 spans are placed on 4 shapes.')
    expect(report.text).not.toMatch(new RegExp(OF_A_SIMULATION, 'i'))
    expect(report.recorded.names.map((row) => [row.name, row.shape === null])).toEqual([
      ['Support agent', false],
      ['example-model-1', false],
      ['search_orders', false],
      ['send_reply', false],
    ])
  })

  it('no folder name of the path that was typed is in what would be printed, as text or as JSON', async () => {
    for (const source of [path.join(traces, FIRST), path.relative(root, path.join(traces, FIRST)), `./${path.relative(root, path.join(traces, FIRST))}`]) {
      const report = await imported('support-desk', source)
      const printed = `${report.text}\n${JSON.stringify(report)}`
      expect(printed).not.toMatch(typedFolders())
      expect(report.recorded.file).toBe(FIRST)
    }
    expect(traceFileName(path.join(traces, FIRST))).toBe(FIRST)
  })

  it('the same answer for a diagram that is a file of its own', async () => {
    const file = path.join(dir, 'support-desk.superglass.json')
    const a = await imported('support-desk', path.join(traces, FIRST))
    const b = await imported(file, path.join(traces, FIRST), {})
    expect(b.text).toBe(a.text)
    expect(b.recorded).toEqual(a.recorded)
  })

  it('the twin written the other ways: the same text but for the name of its file', async () => {
    const twin = 'agent-3-model-2-tool.lenient.otlp.json'
    const a = await imported('support-desk', path.join(traces, FIRST))
    const b = await imported('support-desk', path.join(traces, twin))
    expect(b.text).toBe(a.text.replace(FIRST, twin))
  })

  it('from standard input: the last line says so, and the nine spans of the hand-off sample are counted', async () => {
    stdin = await readFile(path.join(SAMPLES, 'two-agents-hand-off.otlp.jsonl'), 'utf8')
    const report = await imported('support-desk', '-')
    const lines = report.text.trimEnd().split('\n')
    expect(lines.at(-1)).toBe('Recorded 21 Nov, 14:02 UTC, read from standard input. Nothing here is simulated.')
    expect(report.recorded.file).toBe(STANDARD_INPUT)
    expect(report.recorded.spans).toBe(9)
    // On this drawing the tool that failed has no shape: the failed call is said all the same, its words in quotes on one line.
    expect(lines).toContain('- "lookup_invoice", which has no shape, failed at 13 s: "Invoice service timed out"')
  })

  it('with a piece of work asked for: the agent and its five calls in the order they happened, each by its shape', async () => {
    const report = await imported('support-desk', path.join(traces, FIRST), { dir }, 1)
    const rows = report.text.split('\n').filter((line) => /^\s+- /.test(line)).map((line) => line.trim().replace(/:.*$/, ''))
    expect(rows).toEqual(['- Support agent', '- Bedrock', '- search_orders', '- Bedrock', '- send_reply', '- Bedrock'])
    expect(report.text).not.toContain('×')
  })

  it('a file that is not there is refused by the command line as every file it reads, and nothing of a file is quoted', async () => {
    await expect(readSource(io(), path.join(traces, 'nothing.json'))).rejects.toMatchObject({ exit: EXIT.notFound })
    await writeFile(path.join(traces, 'secret.json'), 'api_key = TOPSECRETWORD\n')
    const said = await imported('support-desk', path.join(traces, 'secret.json')).then(
      () => 'it was read',
      (error: Error) => error.message,
    )
    expect(said).toMatch(/^This is none of the files Superglass reads as a recorded run/)
    expect(said).not.toMatch(/TOPSECRET|api_key|Unexpected/)
  })

  it('the flags a recorded run cannot be read with are refused by the name of the field each writes', () => {
    // What the command writes for --seed 3, --what-if, --compare, --plays, --at worst, --prove, --part, --as-drawn, --keep and a scenario's name.
    const written: Record<string, unknown> = { seed: 3, whatIf: 'A second reviewer', compare: 'asDrawn', plays: true, at: 'worst', prove: true, part: 'load', asDrawn: true, keep: 'Monday', scenario: 'A working day' }
    for (const [field, value] of Object.entries(written)) {
      expect(() => readImportRequest({ import: { text: '{}', name: FIRST }, [field]: value })).toThrow(`A recorded run is read as it happened: "${field}" reads a simulated run. With "import" send "trace" or nothing.`)
    }
    expect(readImportRequest({ import: { text: '{}', name: FIRST }, trace: 1 })).toEqual({ text: '{}', name: FIRST, trace: 1 })
  })

  it('the limit a file is held against is the reader\'s own, and it is asked before anything is parsed', async () => {
    expect(TRACE_LIMITS.text).toBe(64 * 1024 * 1024)
    const { text } = await readSource(io(), path.join(traces, FIRST))
    const handle = await openDiagram('support-desk', { dir }, io())
    const { document } = await handle.read()
    expect(() => importRun(document, { text, name: FIRST }, { limits: { text: text.length - 1 } })).toThrow(/^This file is larger than Superglass reads as a recorded run/)
    expect(importRun(document, { text, name: FIRST }, { limits: { text: text.length } }).recorded.spans).toBe(6)
  })
})

describe('where the diagram lives on a server', () => {
  let running: RunningServer
  /** Every request the server gets while a test runs: its method, its address and how long its body is. */
  const asked: Array<{ method: string; url: string; body: number }> = []

  beforeAll(async () => {
    const appDir = path.join(root, 'dist')
    await mkdir(appDir, { recursive: true })
    await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
    running = await startServer({ dir, port: 0, appDir })
    running.server.on('request', (request) => {
      asked.push({ method: request.method ?? '', url: request.url ?? '', body: Number(request.headers['content-length'] ?? 0) + (request.headers['transfer-encoding'] ? 1 : 0) })
    })
  })

  afterAll(async () => {
    await running.close()
  })

  it('the diagram is read from the server and the trace is read here: nothing of the trace is sent', async () => {
    asked.length = 0
    const report = await imported('support-desk', path.join(traces, FIRST), { server: running.url })
    expect(report.text.split('\n')[0]).toBe(HEADLINE)
    expect(report.recorded.placed).toBe(6)
    expect(asked.length).toBeGreaterThan(0)
    for (const one of asked) {
      expect(one.method).toBe('GET')
      expect(one.body).toBe(0)
      expect(one.url).toMatch(/^\/api\/(health|diagrams\/support-desk)$/)
    }
    expect(asked.some((one) => one.url === '/api/diagrams/support-desk')).toBe(true)
    // And it is the answer the folder gave.
    expect(report.text).toBe((await imported('support-desk', path.join(traces, FIRST))).text)
  })
})

describe('superglass run --import, from the flags that were typed', () => {
  const file = (): string => path.join(traces, FIRST)

  it('prints the recorded run: the headline first, where it was read from last, and no word of a simulated run', async () => {
    const ran = await arch3d(['run', 'support-desk', '--import', file(), '--dir', dir])
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.err).toBe('')
    const lines = ran.out.trimEnd().split('\n')
    expect(lines[0]).toBe(HEADLINE)
    expect(lines.at(-1)).toBe(LAST)
    expect(lines).toContain('6 of 6 spans are placed on 4 shapes.')
    expect(ran.out).not.toMatch(new RegExp(`${OF_A_SIMULATION}|\\bfix`, 'i'))
    expect(ran.out.match(/simulated/gi)).toEqual(['simulated'])
    // No folder of the path that was typed, absolute or relative.
    expect(ran.out).not.toMatch(typedFolders())
    const relative = await arch3d(['run', 'support-desk', '--import', path.relative(root, file()), '--dir', dir])
    expect(relative.out).toBe(ran.out)
    // What the command prints is what the one function answers on the same diagram.
    expect(ran.out.trimEnd()).toBe((await imported('support-desk', file())).text.trimEnd())
  })

  it('--json prints the report with "recorded": a row a name with its shape or null, and no key of a simulated run', async () => {
    const report = (await imported('support-desk', file())) as unknown as Record<string, unknown>
    const ran = await arch3d(['run', 'support-desk', '--import', file(), '--dir', dir, '--json'])
    expect(ran.code).toBe(EXIT.ok)
    const json = JSON.parse(ran.out) as Record<string, any>
    expect(json.recorded).toEqual(report.recorded)
    expect(json.recorded.names.map((row: { name: string; shape: string | null }) => [row.name, typeof row.shape])).toEqual([
      ['Support agent', 'string'],
      ['example-model-1', 'string'],
      ['search_orders', 'string'],
      ['send_reply', 'string'],
    ])
    expect(json.recorded.file).toBe(FIRST)
    expect(json.text).toBe(report.text)
    expect(json.headline).toBe(HEADLINE)
    expect(json).toMatchObject({ part: 'load', whatIf: null, seed: 0, asDrawn: false, checks: [], problems: [], cases: [1] })
    expect(json.scenario.id).toMatch(/^recorded:/)
    for (const key of ['comparison', 'kept', 'bottleneck', 'plays', 'waiting', 'trials']) expect(json).not.toHaveProperty(key)
    // No folder of the trace file's path (the JSON does say where the diagram is, as for every command).
    expect(ran.out).not.toMatch(/Secret Project|last night/)
    // With a tool's shape gone its row says null.
    await writeFile(path.join(root, 'small.ops.json'), JSON.stringify(OPS.filter((op) => !JSON.stringify(op).includes('search_orders'))))
    expect((await arch3d(['new', 'Small desk', '--from-ops', path.join(root, 'small.ops.json'), '--dir', dir])).code).toBe(EXIT.ok)
    const small = JSON.parse((await arch3d(['run', 'small-desk', '--import', file(), '--dir', dir, '--json'])).out) as Record<string, any>
    expect(small.recorded.names.find((row: { name: string }) => row.name === 'search_orders')).toMatchObject({ shape: null, spans: 1 })
    expect(small.text).toContain('- 1 span at "search_orders" has no shape')
    expect(small.totals.tokens).toBe(json.totals.tokens)
  })

  it('--trace 1: the agent and its five calls in the order they happened; and the twin, and standard input', async () => {
    const ran = await arch3d(['run', 'support-desk', '--import', file(), '--trace', '1', '--dir', dir])
    expect(ran.code).toBe(EXIT.ok)
    const rows = ran.out.split('\n').filter((line) => /^\s+- /.test(line)).map((line) => line.trim().replace(/:.*$/, ''))
    expect(rows).toEqual(['- Support agent', '- Bedrock', '- search_orders', '- Bedrock', '- send_reply', '- Bedrock'])
    expect(ran.out).not.toContain('×')
    const twin = 'agent-3-model-2-tool.lenient.otlp.json'
    const plain = await arch3d(['run', 'support-desk', '--import', file(), '--dir', dir])
    expect((await arch3d(['run', 'support-desk', '--import', path.join(traces, twin), '--dir', dir])).out).toBe(plain.out.replace(FIRST, twin))
    stdin = await readFile(path.join(SAMPLES, 'two-agents-hand-off.otlp.jsonl'), 'utf8')
    const piped = await arch3d(['run', 'support-desk', '--import', '-', '--dir', dir])
    expect(piped.code).toBe(EXIT.ok)
    expect(piped.out.trimEnd().split('\n').at(-1)).toBe('Recorded 21 Nov, 14:02 UTC, read from standard input. Nothing here is simulated.')
    expect(piped.out).toContain('- "lookup_invoice", which has no shape, failed at 13 s: "Invoice service timed out"')
    expect(JSON.parse((await arch3d(['run', 'support-desk', '--import', '-', '--dir', dir, '--json'])).out).recorded.spans).toBe(9)
  })

  it('every other flag of a run is refused with the flag that was typed, with the exit code of a refused request, and nothing is written', async () => {
    const diagram = path.join(dir, 'support-desk.superglass.json')
    const before = await readFile(diagram, 'utf8')
    const flags: Array<[string[], string]> = [
      [['--seed', '3'], '--seed'],
      [['--what-if', 'A second reviewer'], '--what-if'],
      [['--compare', 'as-drawn'], '--compare'],
      [['--plays'], '--plays'],
      [['--at', 'worst'], '--at'],
      [['--prove'], '--prove'],
      [['--part', 'load'], '--part'],
      [['--as-drawn'], '--as-drawn'],
      [['--keep', 'Monday'], '--keep'],
    ]
    for (const [typed, flag] of flags) {
      const ran = await arch3d(['run', 'support-desk', '--import', file(), ...typed, '--dir', dir])
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.out).toBe('')
      expect(ran.err).toContain(`A recorded run is read as it happened: ${flag} reads a simulated run. With --import give --trace or nothing.`)
    }
    const named = await arch3d(['run', 'support-desk', 'A working day', '--import', file(), '--dir', dir])
    expect(named.code).toBe(EXIT.refused)
    expect(named.err).toContain('A recorded run is read as it happened: "scenario" reads a simulated run. With --import give --trace or nothing.')
    // The flags are refused before a file is opened: also where the file is not there.
    expect((await arch3d(['run', 'support-desk', '--import', path.join(traces, 'nothing.json'), '--seed', '3', '--dir', dir])).code).toBe(EXIT.refused)
    const costliest = await arch3d(['run', 'support-desk', '--import', file(), '--trace', 'costliest', '--dir', dir])
    expect(costliest.code).toBe(EXIT.refused)
    expect(costliest.err).toContain('--trace costliest has no answer for this run: cost not in the trace.')
    expect(await readFile(diagram, 'utf8')).toBe(before)
    expect(importInFlags('A recorded run is read as it happened: "lucks" reads a simulated run. With "import" send "trace" or nothing.')).toBe('A recorded run is read as it happened: --lucks reads a simulated run. With --import give --trace or nothing.')
    expect(importInFlags('This file is empty.')).toBe('This file is empty.')
  })

  it('a file that is no trace is refused in the reader\'s sentence, by its kind where that is known, and nothing of it is printed', async () => {
    const diagram = path.join(dir, 'support-desk.superglass.json')
    const asTrace = await arch3d(['run', 'support-desk', '--import', diagram, '--dir', dir])
    expect(asTrace.code).toBe(EXIT.refused)
    expect(asTrace.err).toContain('This is a Superglass diagram')
    await writeFile(path.join(traces, 'secret.json'), 'api_key = TOPSECRETWORD\n')
    const secret = await arch3d(['run', 'support-desk', '--import', path.join(traces, 'secret.json'), '--dir', dir])
    expect(secret.code).toBe(EXIT.refused)
    expect(secret.err).toContain('This is none of the files Superglass reads as a recorded run')
    expect(`${secret.out}${secret.err}`).not.toMatch(/TOPSECRET|api_key|Unexpected/)
    await writeFile(path.join(traces, 'empty.json'), '')
    expect((await arch3d(['run', 'support-desk', '--import', path.join(traces, 'empty.json'), '--dir', dir])).err).toContain('This file is empty.')
    const missing = await arch3d(['run', 'support-desk', '--import', path.join(traces, 'nothing.json'), '--dir', dir])
    expect(missing.code).toBe(EXIT.notFound)
    expect((await arch3d(['run', 'support-desk', '--import', '', '--dir', dir])).code).toBe(EXIT.usage)
    // A trace of which nothing is placed: the names with their counts, and how to place one.
    await writeFile(path.join(root, 'none.ops.json'), JSON.stringify([{ op: 'addShape', concept: 'ephemeral-agent', label: 'Somebody else' }]))
    expect((await arch3d(['new', 'Other desk', '--from-ops', path.join(root, 'none.ops.json'), '--dir', dir])).code).toBe(EXIT.ok)
    const nothing = await arch3d(['run', 'other-desk', '--import', file(), '--dir', dir])
    expect(nothing.code).toBe(EXIT.refused)
    expect(nothing.err).toContain('3 spans at "example-model-1" have no shape')
    expect(nothing.err).toContain('write it into the fact "Trace names" of the shape it belongs to')
  })

  it('a folder where the trace file should be is said as a folder, in a sentence of Superglass\'s own, with the exit code of a file that is not there', async () => {
    // `traces` is a folder. What the system says of reading one ("EISDIR: illegal operation on a directory…") is not passed on.
    const said = `${traces} is a folder, not a file.`
    const ran = await arch3d(['run', 'support-desk', '--import', traces, '--dir', dir])
    expect(ran.code).toBe(EXIT.notFound)
    expect(ran.out).toBe('')
    expect(ran.err).toBe(`superglass: ${said}`)
    // By a path from the working folder, with a slash at its end, and as JSON: the same sentence, which says where it looked.
    for (const typed of [path.relative(root, traces), `${traces}${path.sep}`, `.${path.sep}${path.relative(root, traces)}`]) {
      const other = await arch3d(['run', 'support-desk', '--import', typed, '--dir', dir])
      expect([other.code, other.out, other.err], typed).toEqual([EXIT.notFound, '', `superglass: ${said}`])
    }
    const json = await arch3d(['run', 'support-desk', '--import', traces, '--dir', dir, '--json'])
    expect(json.code).toBe(EXIT.notFound)
    expect(JSON.parse(json.err)).toEqual({ error: said, exit: EXIT.notFound })
    // A folder at a path written with the home folder's sign, as the command line reads a file there.
    await mkdir(path.join(root, 'home', 'traces of mine'), { recursive: true })
    const home = await arch3d(['run', 'support-desk', '--import', '~/traces of mine', '--dir', dir])
    expect([home.code, home.err]).toEqual([EXIT.notFound, `superglass: ${path.join(root, 'home', 'traces of mine')} is a folder, not a file.`])
    // The flags are still refused first, a file that is not there is said as it was, and a file is read as it was.
    expect((await arch3d(['run', 'support-desk', '--import', traces, '--seed', '3', '--dir', dir])).code).toBe(EXIT.refused)
    const missing = await arch3d(['run', 'support-desk', '--import', path.join(traces, 'nothing.json'), '--dir', dir])
    expect([missing.code, missing.err]).toEqual([EXIT.notFound, `superglass: There is no file at ${path.join(traces, 'nothing.json')}.`])
    expect((await arch3d(['run', 'support-desk', '--import', file(), '--dir', dir])).code).toBe(EXIT.ok)
    for (const answer of [ran, json, home]) expect(`${answer.out}${answer.err}`).not.toMatch(/EISDIR|illegal operation|cannot be read/)
  })

  it('what was said in the run is in nothing the command prints: a prompt of 100,000 characters leaves no word, as text or as JSON', async () => {
    const plain = await arch3d(['run', 'support-desk', '--import', file(), '--dir', dir])
    stdin = withPrompt(await readFile(file(), 'utf8'))
    expect(stdin.length).toBeGreaterThan(6_000_000)
    for (const flags of [[], ['--trace', '1'], ['--json'], ['--trace', '1', '--json']]) {
      const ran = await arch3d(['run', 'support-desk', '--import', '-', ...flags, '--dir', dir])
      expect(ran.code).toBe(EXIT.ok)
      expect(`${ran.out}${ran.err}`).not.toMatch(/PROMPTWORD|customer|letter/)
      expect(ran.out.length).toBeLessThan(20_000)
    }
    expect((await arch3d(['run', 'support-desk', '--import', '-', '--dir', dir])).out).toBe(plain.out.replace(FIRST, 'standard input'))
  })

  it('a run with no --import is what it was, and the help says the flag, which files are read and what leaves the machine', async () => {
    const simulated = await arch3d(['run', 'support-desk', '--dir', dir])
    expect(simulated.code).toBe(EXIT.ok)
    expect(simulated.out.trimEnd().split('\n').at(-1)).toMatch(/^Simulated in Superglass, run \d+\./)
    expect(simulated.out).not.toMatch(/Recorded|read from/)
    expect(JSON.parse((await arch3d(['run', 'support-desk', '--dir', dir, '--json'])).out)).not.toHaveProperty('recorded')
    const help = (await arch3d(['run', '--help'])).out
    expect(help).toContain('[--import <file>]')
    expect(help).toContain('--import <file>        read a recorded run from this trace file (- for standard input)')
    expect(help).toContain('Two things are read, by this command, on this machine:')
    expect(help).toContain('The trace is sent\nnowhere, not to the server either.')
    expect(help).toContain('"Trace names"')
  })
})

describe('superglass run --import where the diagram lives on a server', () => {
  let running: RunningServer
  const asked: Array<{ method: string; url: string; body: number }> = []

  beforeAll(async () => {
    const appDir = path.join(root, 'dist-2')
    await mkdir(appDir, { recursive: true })
    await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
    running = await startServer({ dir, port: 0, appDir })
    running.server.on('request', (request) => {
      asked.push({ method: request.method ?? '', url: request.url ?? '', body: Number(request.headers['content-length'] ?? 0) + (request.headers['transfer-encoding'] ? 1 : 0) })
    })
  })

  afterAll(async () => {
    await running.close()
  })

  it('the command reads the diagram from the server and the trace here: the server gets a GET and no body', async () => {
    asked.length = 0
    const ran = await arch3d(['run', 'support-desk', '--import', path.join(traces, FIRST), '--server', running.url, '--json'])
    expect(ran.code).toBe(EXIT.ok)
    expect(asked.length).toBeGreaterThan(0)
    for (const one of asked) {
      expect(one.method).toBe('GET')
      expect(one.body).toBe(0)
      expect(one.url).toMatch(/^\/api\/(health|diagrams\/support-desk)$/)
    }
    // The same block as the folder's, and as the server answers when a program posts the text to it itself.
    const here = JSON.parse(ran.out) as Record<string, any>
    const folder = JSON.parse((await arch3d(['run', 'support-desk', '--import', path.join(traces, FIRST), '--dir', dir, '--json'])).out) as Record<string, any>
    expect(here.recorded).toEqual(folder.recorded)
    expect(here.text).toBe(folder.text)
    const posted = await fetch(`${running.url}/api/diagrams/support-desk/runs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ import: { text: await readFile(path.join(traces, FIRST), 'utf8'), name: FIRST } }) })
    expect(posted.status).toBe(200)
    const answer = (await posted.json()) as Record<string, any>
    expect(answer.recorded).toEqual(here.recorded)
    expect(answer.text).toBe(here.text)
    // A simulated run does go to the server: the listener hears a POST.
    asked.length = 0
    expect((await arch3d(['run', 'support-desk', '--server', running.url])).code).toBe(EXIT.ok)
    expect(asked.some((one) => one.method === 'POST' && one.url.endsWith('/runs'))).toBe(true)
  })
})

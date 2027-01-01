import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from '../mcp/backend'
import { createMcpServer } from '../mcp/server'
import { DENIED_TOOLS } from '../server/agent/harnesses'
import { VIEWER_ADDRESS } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_BOUND } from '../src/embed/block/blockForm'
import { BLOCK_OPTIONS } from '../src/embed/block/blockOptions'
import { AS_WIDE_AS_THE_SCREEN } from '../src/embed/block/blockPage'
import { BLOCK_SAID } from '../src/embed/block/blockSaid'
import { createDocument, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { NAME, TECH } from '../src/name.mjs'
import { GLOBAL_OPTIONS } from './command'
import { embedCommand } from './commands/embed'
import { EXIT } from './errors'
import { bytes } from './format'
import type { Io } from './io'
import { skillDir } from './paths'
import { run } from './run'
import { listFiles } from './skillFiles'

/**
 * `embed.md`, the page of the skill that says how a diagram is put live into a web page, held to the code. Its
 * command lines are parsed by the options of the command and run on a made drawing; its numbers and sentences
 * are those of the table of options, of the command, of the tool and of the Export window.
 */
const FILE = 'embed.md'
const TOOL = 'embed_diagram'
const COMMAND = `${NAME.command} ${embedCommand.name}`
/** An address at which nothing answers: listing the tools asks no server. */
const NOWHERE = 'http://127.0.0.1:1'

const pageOf = (file: string): string => readFileSync(path.join(skillDir(), file), 'utf8')
const page = (): string => pageOf(FILE)

/** The page with each sentence on one line: a sentence is held whatever line it breaks at. */
const sentences = (): string => page().replace(/\s+/g, ' ')

/** A command line of the page as it was typed and as it is read: its options and the diagram that it names, if it names one. */
interface Line {
  typed: string
  words: string[]
  options: Record<string, string | boolean | undefined>
  diagram: string | undefined
}

/**
 * Every line of the page that begins with the command: its words without the note after a # and without the
 * place that a shell sends the answer to, read by the options of the command and those that every command takes.
 * @throws where a line holds an option that the command does not have
 */
function lines(): Line[] {
  const typed = page().split('\n').filter((line) => line.startsWith(`${COMMAND} `))
  return typed.map((line) => {
    const words = line.replace(/\s+#.*$/, '').replace(/\s+>>?\s*\S+$/, '').split(/\s+/).slice(1)
    const { values, positionals } = parseArgs({ args: words.slice(1), options: { ...embedCommand.options, ...GLOBAL_OPTIONS }, allowPositionals: true, strict: true })
    return { typed: line, words, options: values, diagram: positionals[0] }
  })
}

/** The tool as a server in memory lists it: its description, every argument that it takes and those that it must have. Nothing is asked of the address. */
async function theTool(): Promise<{ description: string; takes: string[]; must: string[] }> {
  const backend = new Backend({ server: NOWHERE, env: {} })
  const mcp = createMcpServer(backend)
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'skill-embed-rows', version: '1.0.0' })
  await Promise.all([mcp.connect(serverSide), client.connect(clientSide)])
  try {
    const tool = (await client.listTools()).tools.find((one) => one.name === TOOL)
    return { description: tool?.description ?? '', takes: Object.keys(tool?.inputSchema.properties ?? {}), must: tool?.inputSchema.required ?? [] }
  } finally {
    await client.close()
    await mcp.close()
    await backend.close()
  }
}

describe('the page of the skill that says how a diagram is put live into a web page', () => {
  it('shows the command only in lines of their own, each with options that the command has', () => {
    expect(lines().length).toBeGreaterThan(3)
    expect(page().match(new RegExp(`${NAME.pattern.command} ${embedCommand.name} [^\`]`, 'g'))).toHaveLength(lines().length)
  })

  it('says of each option of a block what its row of the table says that it takes', () => {
    for (const { name, takes } of BLOCK_OPTIONS) expect(sentences(), name).toContain(`\`${name}\` takes ${takes}`)
  })

  it('says the most that a block holds as the command says it', () => {
    expect(sentences()).toContain(`A block holds ${bytes(BLOCK_BOUND)} at the most.`)
  })

  it('says what a block holds in the sentence of the Export window, and names the row and the button there by their words', () => {
    expect(sentences()).toContain(BLOCK_SAID.holds)
    expect(sentences()).toContain(`${BLOCK_SAID.row}, ${BLOCK_SAID.copyBlock}`)
  })

  it('says what a page of your own needs in its head for a phone, as docs/cli.md says it, with the line that the written pages have', () => {
    const SAID = `A page of your own needs \`${AS_WIDE_AS_THE_SCREEN}\` in its head for \`--screen phone\`; a page that \`-o\` writes has it.`
    expect(sentences()).toContain(SAID)
    expect(readFileSync(path.join(import.meta.dirname, '../docs/cli.md'), 'utf8').replace(/\s+/g, ' ')).toContain(SAID)
  })

  it('names the tool with exactly the arguments that its schema takes, and says from how many letters a block is a file as the tool says it', async () => {
    const { description, takes, must } = await theTool()
    expect(takes.length).toBeGreaterThan(must.length)
    expect(page()).toContain(`\`${TOOL} {${takes.map((name) => (must.includes(name) ? name : `${name}?`)).join(', ')}}\``)
    const [, most] = /A block of more than ([\d,]+ letters) is not in the answer/.exec(description) ?? []
    expect(most).toBeDefined()
    expect(sentences()).toContain(`A block of more than ${most} is not in the answer.`)
  })

  it('says that the chat inside the app does not have the tool, which is so', () => {
    expect(DENIED_TOOLS).toContain(TOOL)
    expect(sentences()).toContain('The chat inside the app does not have the tool.')
  })

  it('types no address: not the one of the viewer, and no other', () => {
    expect(page()).not.toMatch(/http|\/\//i)
    expect(page()).not.toContain(new URL(VIEWER_ADDRESS).host)
  })

  it('is short: 60 lines and 5,000 characters at the most', () => {
    expect(page().split('\n').length).toBeLessThanOrEqual(60)
    expect(page().length).toBeLessThanOrEqual(5000)
  })
})

describe('the command lines of the page, each run as it is written on a made drawing', () => {
  let root: string
  const [workspace, home] = ['workspace', 'home']
  /** What each line of the page printed, and the facts of its block where it names a diagram. */
  let ran: Array<Line & { code: number; out: string; facts: Facts | undefined }>
  /** The names under the workspace before a line ran. */
  let laid: string[]

  /** What `--json` answers of a block, as far as these rows read it. */
  interface Facts {
    head: string
    body: string
    block: string
  }

  /** A made-up drawing of two shapes. */
  function bakery(): ArchDocument {
    const doc = createDocument('Corner bakery')
    const layerId = doc.layers[0].id
    doc.nodes.n_oven = createNode({ id: 'n_oven', layerId, label: 'Oven' })
    doc.nodes.n_counter = createNode({ id: 'n_counter', layerId, label: 'Counter', x: 4 })
    return doc
  }

  /** A line of the command in the new folder, in process: no server is asked and none is started. */
  async function typed(words: readonly string[]): Promise<{ code: number; out: string }> {
    const out: string[] = []
    const io: Io = { out: (text) => out.push(text), err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: path.join(root, home) }
    const code = await run([...words, '--dir', path.join(root, workspace)], io)
    return { code, out: out.join('\n') }
  }

  /** The facts of the block that a line asks for: the same diagram with the same options of a block, as data. */
  async function factsOf({ diagram, options }: Line): Promise<Facts | undefined> {
    if (diagram === undefined) return undefined
    const ofBlock = BLOCK_OPTIONS.flatMap(({ name }) => (options[name] === undefined ? [] : [`--${name}`, String(options[name])]))
    return JSON.parse((await typed([embedCommand.name, diagram, ...ofBlock, '--json'])).out) as Facts
  }

  /** Every name under a folder of these rows. */
  const lies = async (folder: string): Promise<string[]> => (await readdir(path.join(root, folder), { recursive: true })).sort()

  /** The lines that give this option, or with nothing named those that print the whole block. */
  const linesWith = (option?: string): typeof ran => ran.filter(({ options }) => (option === undefined ? ['head', 'body', 'out', 'json'].every((name) => options[name] === undefined) : options[option] !== undefined))

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'skill-embed-'))
    for (const folder of [workspace, home]) await mkdir(path.join(root, folder))
    const named = new Set(lines().flatMap(({ diagram }) => diagram ?? []))
    for (const id of named) await writeFile(path.join(root, workspace, `${id}${TECH.drawing.written}`), serializeDocument(bakery()))
    laid = await lies(workspace)
    ran = []
    for (const line of lines()) ran.push({ ...line, facts: await factsOf(line), ...(await typed(line.words)) })
  })

  afterAll(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('every line ends with 0', () => {
    expect(ran.filter(({ code }) => code !== EXIT.ok).map(({ typed }) => typed)).toEqual([])
  })

  it('a line with a diagram alone prints the element and then the script line', () => {
    const whole = linesWith()
    expect(whole.length).toBeGreaterThan(0)
    for (const { typed, out, facts } of whole) expect(out, typed).toBe(`${facts?.body}\n${facts?.head}`)
  })

  it('the line with --head prints the script line alone, and takes no diagram', () => {
    const [head, ...more] = linesWith('head')
    const { facts } = linesWith()[0]
    expect([more.length, head.diagram, head.out]).toEqual([0, undefined, facts?.head])
  })

  it('a line with --body prints the element alone, with the options of the block that it gives', () => {
    const bodies = linesWith('body')
    expect(bodies.length).toBeGreaterThan(1)
    for (const { typed, out, facts } of bodies) expect(out, typed).toBe(facts?.body)
    expect(new Set(bodies.map(({ out }) => out)).size).toBe(bodies.length)
    expect(BLOCK_OPTIONS.filter(({ name }) => !bodies.some(({ options }) => options[name] !== undefined))).toEqual([])
  })

  it('the line with --all and -o writes one page with the element of every diagram of the workspace', async () => {
    const [{ options }, ...more] = linesWith('all')
    expect(more).toEqual([])
    const page = await readFile(path.join(root, String(options.out)), 'utf8')
    for (const { facts } of linesWith()) expect(page).toContain(facts?.body)
  })

  it('the line with a diagram and -o prints no block: it says the page that it wrote, and that page holds the block', async () => {
    const [{ out, options, facts }, ...more] = linesWith('out').filter(({ diagram }) => diagram !== undefined)
    expect(more).toEqual([])
    expect(out).toMatch(/^Wrote \S.* \(\d[^)]*\)$/)
    expect(out).toContain(String(options.out))
    expect(await readFile(path.join(root, String(options.out)), 'utf8')).toContain(facts?.block)
  })

  it('the line with --json prints the block, the element and the script line as data', () => {
    const [{ out, facts }, ...more] = linesWith('json')
    expect(more).toEqual([])
    const said = JSON.parse(out) as Facts
    expect([said.block, said.body, said.head]).toEqual([`${facts?.body}\n${facts?.head}`, facts?.body, facts?.head])
  })

  it('nothing is written but the page that -o names: not into the workspace, not into the home', async () => {
    const pages = linesWith('out').map(({ options }) => String(options.out))
    expect((await readdir(root)).sort()).toEqual([home, workspace, ...pages].sort())
    expect([await lies(workspace), await lies(home)]).toEqual([laid, []])
  })
})

describe('how the page reaches an agent', () => {
  it('is a file of the skill, so whatever hands the skill out hands it out', async () => {
    expect(await listFiles(skillDir())).toContain(FILE)
  })

  it('the first page of the skill names the page in the description that loads the skill', () => {
    const [, head] = /^---\n([\s\S]*?)\n---\n/.exec(pageOf('SKILL.md')) ?? []
    const description = /^description: (.*)$/m.exec(head)?.[1] ?? ''
    expect(description).toContain(FILE)
    // The head is YAML: a colon and a blank inside the sentence would end its value there.
    expect(description).not.toContain(': ')
  })

  it('the first page of the skill has one line with the command and the tool side by side, and it sends to the page', () => {
    const both = pageOf('SKILL.md').split('\n').filter((line) => line.includes(COMMAND) && line.includes(TOOL))
    expect(both).toHaveLength(1)
    expect(both[0]).toContain(`\`${FILE}\``)
  })

  /** The part of the reference under a heading, up to the next heading of its rank. */
  const under = (file: string, heading: string): string => pageOf(file).split(`\n## ${heading}\n`)[1]?.split('\n## ')[0] ?? ''

  it('the reference has one row for the command in its list of commands, with every option of the command, and it sends to the page', () => {
    const rows = under('run-and-commands.md', 'The command line').split('\n').filter((line) => line.startsWith(`| \`${embedCommand.name} `))
    expect(rows).toHaveLength(1)
    expect(Object.keys(embedCommand.options ?? {}).filter((option) => !rows[0].includes(`--${option}`))).toEqual([])
    expect(rows[0]).toContain(`\`${FILE}\``)
  })

  it('the row of the tool in the reference sends to the page', () => {
    const rows = under('mcp-tools.md', 'The MCP tools').split('\n').filter((line) => line.startsWith(`| \`${TOOL}\` |`))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toContain(`\`${FILE}\``)
  })

  it('the page on a running app names the command beside the tool, in its row on what the chat inside may not do', () => {
    const rows = pageOf('connect.md').split('\n').filter((line) => line.includes(`\`${TOOL}\``))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toContain(`\`${NAME.command} export\`, \`${COMMAND}\``)
  })
})

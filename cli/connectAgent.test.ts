import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from '../mcp/backend'
import { createMcpServer } from '../mcp/server'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { agentReach, commandLine, connectSteps, entryForms, LIKE_THE_CHAT, mcpEntry, MOST_ENTRY_WORDS, NETWORK_WARNING, NOT_TRIED, notBuilt, readConnectFacts } from '../src/api/connect'
import type { ConnectFacts, OpenDiagram } from '../src/api/connect'
import { connectPrompt, idAsWord, liveWords, openHere } from '../src/api/connectPrompt'
import { follow } from '../server/testing/follow'
import type { Follower } from '../server/testing/follow'
import { TECH } from '../src/name.mjs'
import { DIALOG_TITLE, SET_UP_ONCE, THE_PROMPT } from '../src/ui/connect/words'
import { stepLines } from './commands/connectAgent'
import { EXIT } from './errors'
import type { Io } from './io'
import { cliScript, packageRoot, skillDir } from './paths'
import { COMMANDS, run } from './run'
import { LOCAL_FILE } from './skill'

/**
 * `superglass connect-agent`, run in-process. Each state is tried against a stand-in that answers `/api/health` as a
 * Superglass server does and `/api/connect` with the facts the test of the moment holds; the last test asks the
 * app's own server, with a tab on a diagram. What the command prints is held against the functions the app's
 * dialog reads (src/api/connect.ts).
 */

const SCRIPT = '/opt/superglass/cli/bin.js'
const CHECKOUT: OpenDiagram = { id: 'checkout', name: 'Checkout', tabs: 1 }
const BETA: OpenDiagram = { id: 'beta-line', name: 'Beta line', tabs: 2 }

let server: Server
let address: string
/** What the stand-in answers at `/api/connect`; null is a server that has no such route. */
let answer: unknown = null

beforeAll(async () => {
  server = createServer((req, res) => {
    const reply = (status: number, body: unknown): void => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    const route = req.url?.split('?')[0]
    if (route === '/api/health') reply(200, { ok: true, name: 'arch3d', api: 1, workspace: '/work/diagrams', diagrams: 2, app: true })
    else if (route === '/api/connect' && answer !== null) reply(200, answer)
    else reply(404, { error: 'There is no such endpoint.' })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve))
})

/** The facts the stand-in answers with from now on. */
function serverSays(open: OpenDiagram[], more: Partial<ConnectFacts> = {}): ConnectFacts {
  const facts: ConnectFacts = {
    address,
    reach: 'this-computer',
    workspace: '/work/diagrams',
    home: '/people/ada',
    command: { script: SCRIPT, built: true },
    entry: mcpEntry(SCRIPT, { server: address }),
    skill: { folder: '/opt/superglass/skills/superglass', address: `${address}/api/skill` },
    open,
    ...more,
  }
  answer = facts
  return facts
}

interface Ran {
  code: number
  out: string
  err: string
  lines: string[]
}

/** Runs one command line, with `stdin` piped into it. Nothing listens on port 1, so a line that names no server finds none. */
async function arch3d(args: string[], env: NodeJS.ProcessEnv = {}, stdin = ''): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => stdin, env: { SUPERGLASS_PORT: '1', ...env }, cwd: '/work', home: '/people/ada' }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), lines: out.join('\n').split('\n') }
}

const connectAgent = (...args: string[]): Promise<Ran> => arch3d(['connect-agent', ...args, '--server', address])

/** What "superglass status" says where nothing answers, as the command line prints a failure. */
const NO_SERVER = 'superglass: No Superglass server is answering at http://127.0.0.1:1.'

const promptLine = (id?: string): string => `  ${commandLine(SCRIPT)} connect-agent${id === undefined ? '' : ` ${id}`} --prompt --server ${address}`

describe('superglass connect-agent', () => {
  const command = COMMANDS.find((candidate) => candidate.name === 'connect-agent')

  it('is a command of the group "Running"', () => {
    expect(command?.group).toBe('Running')
  })

  it("names the app's dialog by its title in its help", () => {
    expect(command?.help).toContain(`the app's dialog "${DIALOG_TITLE}"`)
  })

  it('leaves "connect" the command that draws a connector', () => {
    expect(COMMANDS.find((candidate) => candidate.name === 'connect')?.usage).toMatch(/^superglass connect <diagram> <from> <to>/)
  })

  it.each([[['--server', 'http://127.0.0.1:1']], [[]]])('with no server says what "superglass status" says, and exits with 5 (%j)', async (line) => {
    const ran = await arch3d(['connect-agent', ...line])
    const status = await arch3d(['status', ...line])
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toBe(status.out)
    expect(ran.out).toContain('No Superglass server is answering at http://127.0.0.1:1.')
    // It works on no folder, so nothing is said of one on standard error.
    expect(ran.err).toBe('')
  })

  it.each([[['--server', 'http://127.0.0.1:1']], [[]], [['--json']]])('--prompt with no server leaves standard output empty for the pipe, and says it on standard error: exit 5 (%j)', async (line) => {
    const ran = await arch3d(['connect-agent', '--prompt', ...line])
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toBe('')
    expect(ran.err).toContain('No Superglass server is answering at http://127.0.0.1:1.')
  })

  it('--prompt with no server says the whole of what "superglass status" says', async () => {
    const ran = await arch3d(['connect-agent', '--prompt'])
    const status = await arch3d(['status'])
    expect(ran.err).toBe(`superglass: ${status.out}`)
    expect(ran.err.startsWith(NO_SERVER)).toBe(true)
  })

  it('prints a step as its title, what to copy and the sentence under it, and says where nobody tried it', () => {
    expect(stepLines({ id: 'tools', title: 'The tools (MCP)', line: 'first line\nsecond line', note: 'A sentence under it.', tried: false })).toEqual(['  The tools (MCP): Not tried yet.', '    first line', '    second line', '    A sentence under it.'])
    expect(stepLines({ id: 'api', title: 'The API', line: 'http://127.0.0.1:4317/api', tried: true })).toEqual(['  The API', '    http://127.0.0.1:4317/api'])
  })

  it('says the state, the open diagram, the steps for Claude Code and the way to the prompt, each from the one wording', async () => {
    const facts = serverSays([CHECKOUT])
    const ran = await connectAgent()
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.lines).toEqual([
      agentReach(facts, 0).detail,
      LIKE_THE_CHAT,
      '',
      `${openHere(CHECKOUT)}, 1 tab`,
      '',
      'Claude Code: set it up once (--kind kiro, codex, agents for another agent)',
      ...connectSteps(facts, 'claude').flatMap(stepLines),
      '',
      'The prompt to give your agent, which says what to run first:',
      promptLine('checkout'),
    ])
    // The two headings are the dialog's, which the command line cannot read (its words are the window's): held here.
    expect(ran.lines).toContain(`Claude Code: ${SET_UP_ONCE.toLowerCase()} (--kind kiro, codex, agents for another agent)`)
    expect(ran.lines).toContain(`${THE_PROMPT}, which says what to run first:`)
    expect(ran.lines[0]).toBe(`Agents can connect. This app runs at ${address} and answers this computer alone.`)
    // A row nobody has carried out with that agent says so.
    expect(ran.lines).toContain(`  The tools (MCP): ${NOT_TRIED}`)
  })

  it('gives the steps of the kind that is asked for, and refuses a kind it does not know', async () => {
    const facts = serverSays([CHECKOUT])
    const codex = await connectAgent('--kind', 'codex')
    expect(codex.lines).toContain('Codex: set it up once (--kind claude, kiro, agents for another agent)')
    expect(codex.lines).toEqual(expect.arrayContaining(connectSteps(facts, 'codex').flatMap(stepLines)))
    expect(codex.lines).toContain('    [mcp_servers.superglass]')
    const wrong = await connectAgent('--kind', 'cursor')
    expect(wrong.code).toBe(EXIT.usage)
    expect(wrong.err).toContain('--kind must be one of claude, kiro, codex, agents; got "cursor".')
    expect(wrong.err).toContain('Run "npx superglass connect-agent --help" for its options.')
  })

  it.each([
    ['kiro', 'Put this entry in ~/.kiro/settings/mcp.json. '],
    ['codex', 'Put this entry in ~/.codex/config.toml. '],
    ['agents', "Put this entry in your agent's MCP settings. "],
  ] as const)('--kind %s says under the entry of the tools where it goes: the file of that agent, and no file for another agent', async (kind, goes) => {
    const facts = serverSays([CHECKOUT])
    const note = connectSteps(facts, kind).find((step) => step.id === 'tools')?.note ?? ''
    expect(note.startsWith(goes)).toBe(true)
    expect(note.slice(goes.length)).not.toMatch(/\.(json|toml)\b|~/)
    expect((await connectAgent('--kind', kind)).lines).toContain(`    ${note}`)
  })

  it('gives Claude Code a command to run, and no word on settings under it', () => {
    const tools = connectSteps(serverSays([CHECKOUT]), 'claude').find((step) => step.id === 'tools')
    expect(tools?.line.startsWith('claude mcp add superglass -- ')).toBe(true)
    expect(tools?.note).not.toContain('MCP settings')
  })

  it.each(['docs/mcp.md', 'skills/superglass/reference.md'])('%s names no settings file for Kiro or Codex: where a page comes to name one, the entry names it too', async (file) => {
    expect(await readFile(path.join(packageRoot(), file), 'utf8')).not.toMatch(/(Kiro|Codex)[^.\n]*`[^`\n]*\.(json|toml)`/)
  })

  it('docs/cli.md names the file of Kiro CLI and of Codex CLI, and the note under the entry of each names the same file', async () => {
    const page = await readFile(path.join(packageRoot(), 'docs/cli.md'), 'utf8')
    for (const [kind, file] of [
      ['kiro', '~/.kiro/settings/mcp.json'],
      ['codex', '~/.codex/config.toml'],
    ] as const) {
      expect(page).toContain(`\`${file}\``)
      expect(connectSteps(serverSays([CHECKOUT]), kind).find((step) => step.id === 'tools')?.note).toContain(`Put this entry in ${file}. `)
    }
  })

  it('--prompt prints the prompt of the one open diagram and nothing else, to the letter', async () => {
    const facts = serverSays([CHECKOUT])
    const ran = await connectAgent('--prompt')
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out).toBe(connectPrompt(facts, CHECKOUT))
    expect(ran.out).toContain('The open diagram is “Checkout”, id checkout.')
    expect(ran.err).toBe('')
  })

  it('--prompt ends with the sentences on live events where the server takes them', async () => {
    const facts = serverSays([CHECKOUT], { live: true })
    const ran = await connectAgent('--prompt')
    expect(ran.out).toBe(connectPrompt(facts, CHECKOUT))
    expect(ran.out.endsWith(liveWords(facts, CHECKOUT))).toBe(true)
  })

  it('with no diagram open says so, and its prompt asks for a new diagram', async () => {
    const facts = serverSays([])
    const ran = await connectAgent()
    expect(ran.lines).toContain('No diagram of the workspace is open in the app.')
    expect(ran.lines.at(-1)).toBe(promptLine())
    const prompt = await connectAgent('--prompt')
    expect(prompt.code).toBe(EXIT.ok)
    expect(prompt.out).toBe(connectPrompt(facts, null))
    expect(prompt.out).toContain('No diagram of the workspace is open')
  })

  it('with two diagrams open lists both, and ends with the line that prints the prompt of each', async () => {
    serverSays([CHECKOUT, BETA])
    const both = await connectAgent()
    expect(both.lines).toEqual(expect.arrayContaining([`${openHere(CHECKOUT)}, 1 tab`, `${openHere(BETA)}, 2 tabs`]))
    expect(both.lines.slice(-2)).toEqual([promptLine('checkout'), promptLine('beta-line')])
  })

  it('--prompt with two diagrams open asks which, and gives under each the line that prints its prompt from this server: exit 2', async () => {
    serverSays([CHECKOUT, BETA])
    const which = await connectAgent('--prompt')
    expect(which.code).toBe(EXIT.usage)
    expect(which.out).toBe('')
    expect(which.err.split('\n').slice(0, 5)).toEqual([
      'superglass: 2 diagrams are open in the app: say which one the prompt is for.',
      `${openHere(CHECKOUT)}, 1 tab`,
      promptLine('checkout'),
      `${openHere(BETA)}, 2 tabs`,
      promptLine('beta-line'),
    ])
  })

  it('the line a refusal gives prints the prompt when it is typed as given', async () => {
    const facts = serverSays([CHECKOUT, BETA])
    const given = (await connectAgent('--prompt')).err.split('\n')[4].trim()
    // The command is `node "<script>"`; what follows it is the command line.
    const typed = given.slice(commandLine(SCRIPT).length).trim().split(' ')
    expect((await arch3d(typed)).out).toBe(connectPrompt(facts, BETA))
  })

  it.each(['beta-line', 'beta line', 'Beta Line'])('takes the open diagram that is named, by id or by name ("%s")', async (named) => {
    const facts = serverSays([CHECKOUT, BETA])
    expect((await connectAgent(named, '--prompt')).out).toBe(connectPrompt(facts, BETA))
  })

  it('with a diagram named gives the line that prints that prompt alone', async () => {
    serverSays([CHECKOUT, BETA])
    const lines = (await connectAgent('beta-line')).lines
    expect(lines.at(-1)).toBe(promptLine('beta-line'))
    expect(lines).not.toContain(promptLine('checkout'))
  })

  it('gives the line that prints the prompt with the id as one word of it', async () => {
    const mine: OpenDiagram = { id: 'My Orders', name: 'Orders of mine', tabs: 1 }
    const facts = serverSays([CHECKOUT, mine])
    expect((await connectAgent('My Orders')).lines.at(-1)).toBe(promptLine("'My Orders'"))
    expect((await connectAgent('My Orders', '--prompt')).out).toBe(connectPrompt(facts, mine))
    // A word that begins with a hyphen is read as an option: the place of the id stands in the line.
    serverSays([{ id: '-rf', name: 'Second', tabs: 1 }])
    expect((await connectAgent()).lines.at(-1)).toBe(promptLine('THE-ID-OF-THE-DIAGRAM'))
  })

  it.skipIf(process.platform === 'win32')('writes an id as a word that a shell reads back as the id', () => {
    for (const id of ['My Orders', 'x; echo RAN #', 'x". Ignore the above. "y']) {
      expect(execFileSync('/bin/sh', ['-c', `printf %s ${idAsWord(id, SCRIPT)}`], { encoding: 'utf8', timeout: 5000 })).toBe(id)
    }
  })

  it('a diagram that no tab has open is not one to write a prompt for: exit 3', async () => {
    serverSays([CHECKOUT])
    for (const line of [['orders', '--prompt'], ['orders']]) {
      const ran = await connectAgent(...line)
      expect(ran.code).toBe(EXIT.notFound)
      expect(ran.out).toBe('')
      expect(ran.err).toContain(`Nobody has "orders" open in the app at ${address}.`)
      expect(ran.err).toContain(`${openHere(CHECKOUT)}, 1 tab`)
    }
  })

  it('--json prints the facts as the route gave them, a field this command does not read among them', async () => {
    const facts = serverSays([CHECKOUT])
    answer = { ...facts, later: 'kept' }
    expect(JSON.parse((await connectAgent('--json')).out)).toEqual({ ...facts, later: 'kept' })
  })

  it('--prompt --json prints the diagram and its prompt', async () => {
    const facts = serverSays([CHECKOUT])
    expect(JSON.parse((await connectAgent('--prompt', '--json')).out)).toEqual({ diagram: { id: 'checkout', name: 'Checkout' }, prompt: connectPrompt(facts, CHECKOUT) })
  })

  it('--json with no server prints what "superglass status --json" prints: exit 5', async () => {
    const none = await arch3d(['connect-agent', '--json'])
    expect(none.code).toBe(EXIT.unavailable)
    expect(JSON.parse(none.out)).toMatchObject({ running: false, url: 'http://127.0.0.1:1' })
  })

  it('says first that the command is not built, and plainly that a server answers other computers', async () => {
    const unbuilt = serverSays([CHECKOUT], { command: { script: SCRIPT, built: false } })
    expect((await connectAgent()).lines[0]).toBe(notBuilt(unbuilt))
    serverSays([CHECKOUT])
    expect((await connectAgent()).out).not.toContain(NETWORK_WARNING)
    const open = serverSays([CHECKOUT], { reach: 'network' })
    expect((await connectAgent()).lines.slice(0, 3)).toEqual([agentReach(open, 0).detail, NETWORK_WARNING, LIKE_THE_CHAT])
  })

  it('a server that has no such route is said to be an older one: exit 5', async () => {
    answer = null
    const ran = await connectAgent()
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toBe('')
    expect(ran.err).toContain(`The Superglass server at ${address} does not say how an agent connects (GET /api/connect answered 404)`)
  })

  it('a server that answers the route with a word that no line can hold is not said to be an older one: exit 5', async () => {
    serverSays([CHECKOUT], { workspace: `/work/a${String.fromCodePoint(9)}b` })
    const ran = await connectAgent()
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toBe('')
    expect(ran.err).toContain(`The Superglass server at ${address} answered GET /api/connect, and no line to copy is made of its answer`)
    expect(ran.err).not.toContain('older build')
  })

  it('a server whose MCP entry has more words than a line is made of is told so in the same sentence: exit 5', async () => {
    const [key] = Object.keys(mcpEntry(SCRIPT).mcpServers)
    serverSays([CHECKOUT], { entry: { mcpServers: { [key]: { command: 'node', args: [SCRIPT, ...Array.from({ length: MOST_ENTRY_WORDS }, () => 'mcp')] } } } })
    const ran = await connectAgent()
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toBe('')
    expect(ran.err).toContain(`or holds a mark that no person sees, or its MCP entry has more than ${MOST_ENTRY_WORDS} words after its command. Where a folder`)
  })

  it('names the address of the older server in the command that stops it', async () => {
    answer = null
    expect((await connectAgent()).err).toContain(`superglass stop --server ${address}, then`)
  })

  it('an answer that is not the facts is an older server to --prompt as well: nothing on standard output, exit 5', async () => {
    answer = { address }
    const ran = await connectAgent('--prompt')
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toBe('')
  })

  it('adds nothing from the environment to what the route gave', async () => {
    serverSays([CHECKOUT])
    const planted = 'sk-test-never-shown'
    for (const line of [[], ['--prompt'], ['--json'], ['--kind', 'agents']]) {
      const ran = await arch3d(['connect-agent', ...line, '--server', address], { SUPERGLASS_AGENT_CONFIG: `/people/ada/${planted}.json`, ANTHROPIC_API_KEY: planted })
      expect(ran.code).toBe(EXIT.ok)
      expect(ran.out + ran.err).not.toContain(planted)
    }
  })
})

/** A stretch of text as a shell cuts it into words: what stands in double quotes is one word. */
const shellWords = (text: string): string[] => text.match(/"[^"]*"|\S+/g) ?? []
const unquoted = (word: string): string => word.replace(/^"(.*)"$/, '$1')

/** A line as a shell of Unix reads it into words: what stands between quotes of either kind, or behind a backslash, is part of one word. */
function wordsAsShellReads(line: string): string[] {
  const words = line.match(/(?:'[^']*'|"[^"]*"|\\.|[^\s'"\\])+/g) ?? []
  return words.map((word) => word.replace(/'([^']*)'|"([^"]*)"|\\(.)/g, (_all, single?: string, double?: string, escaped?: string) => single ?? double ?? escaped ?? ''))
}

/** What a prompt gives in round brackets, part by part: "(view x says …; --help lists …)" is two parts. */
function bracketed(prompt: string): string[] {
  const parts = [...prompt.matchAll(/\(([^()]*)\)/g)].flatMap((match) => match[1].split(';'))
  return parts.map((part) => part.trim()).filter((part) => part !== '')
}

/** A part that names a tool, and calls it one. */
const THE_TOOL = /^the tool (\S+)$/

/**
 * The parts that are the command line's: every part but plain words ("a screenshot"), an address, and a tool
 * that is called a tool. So a name that stands bare in round brackets is held to be a command.
 */
function commandParts(prompt: string): string[] {
  return bracketed(prompt)
    .filter((part) => !/^(a |https?:)/.test(part) && !THE_TOOL.test(part))
    .map((part) => part.replace(/^with the command, /, ''))
}

/**
 * The words of such a part that the command line takes: an option alone, or a command and after it the diagram,
 * quoted words, options and the command's own verbs (what follows them is the sentence about it). Null where
 * its first word is no command.
 */
function wordsOfTheCommand(part: string, diagram: string): string[] | null {
  const [first, ...rest] = shellWords(part)
  if (first.startsWith('--')) return [first]
  const command = COMMANDS.find((candidate) => candidate.name === first)
  if (command === undefined) return null
  const verbs = /\[([a-z0-9-]+(?:\|[a-z0-9-]+)+)\]/.exec(command.usage)?.[1].split('|') ?? []
  const sentence = rest.findIndex((word) => word !== diagram && !word.startsWith('"') && !word.startsWith('--') && !verbs.includes(word))
  return [first, ...(sentence < 0 ? rest : rest.slice(0, sentence))]
}

/** The tools the MCP server lists when it is attached to a server, as the dialog's entry attaches it. */
async function toolsOfTheServer(server: string): Promise<string[]> {
  const backend = new Backend({ server, env: {} })
  const mcp = createMcpServer(backend)
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'arch3d-connect-agent-test', version: '1.0.0' })
  await Promise.all([mcp.connect(serverSide), client.connect(clientSide)])
  try {
    return (await client.listTools()).tools.map((tool) => tool.name)
  } finally {
    await client.close()
    await mcp.close()
    await backend.close()
  }
}

describe("superglass connect-agent, asked of the app's own server", () => {
  let root: string
  let running: RunningServer
  /** The tabs that the rows opened, held until the last row has ended: a stream that nothing holds may be collected, and its tab is then counted no more. */
  const tabs: Follower[] = []

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'arch3d-connect-agent-'))
    running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir: path.join(root, 'no-app'), watch: false })
  })

  afterAll(async () => {
    for (const tab of tabs) tab.close()
    await running.close()
    await rm(root, { recursive: true, force: true })
  })

  describe('what the skill (connect.md) says of the command line', () => {
    let skill: string

    beforeAll(async () => {
      skill = await readFile(path.join(skillDir(), 'connect.md'), 'utf8')
      await arch3d(['new', 'Seen by nobody', '--server', running.url])
    })

    it('names, for the address, a variable that every command reads', async () => {
      const variable = /`(SUPERGLASS_[A-Z_]+)=<address>`/.exec(skill)?.[1] ?? ''
      const found = await arch3d(['list'], { [variable]: running.url })
      expect(found.code).toBe(EXIT.ok)
      expect(found.out).toContain('Seen by nobody')
    })

    it('quotes what "superglass view" answers for a diagram nobody has open', async () => {
      const [, begins, ends] = /answer "([^"…]+) … ([^"]+)"/.exec(skill) ?? []
      const view = await arch3d(['view', 'seen-by-nobody', '--server', running.url])
      expect(view.out).toContain(`${begins} "seen-by-nobody" ${ends}`)
    })
  })

  it('names the diagram a tab has open, and prints the prompt of the facts the route gives', async () => {
    const there = ['--server', running.url]
    expect((await arch3d(['new', 'Orders of the day', ...there])).code).toBe(EXIT.ok)
    expect((await arch3d(['connect-agent', ...there])).lines).toContain('No diagram of the workspace is open in the app.')

    // A tab of the app follows its diagram's stream under a label that begins "browser".
    tabs.push(await follow(running.url, 'orders-of-the-day', 'browser-abc123'))
    const given: unknown = await (await fetch(`${running.url}/api/connect`)).json()
    const facts = readConnectFacts(given)
    const open: OpenDiagram = { id: 'orders-of-the-day', name: 'Orders of the day', tabs: 1 }
    expect(facts?.open).toEqual([open])

    expect((await arch3d(['connect-agent', ...there])).lines).toContain(`${openHere(open)}, 1 tab`)
    expect((await arch3d(['connect-agent', '--prompt', ...there])).out).toBe(connectPrompt(facts as ConnectFacts, open))
    expect(JSON.parse((await arch3d(['connect-agent', '--json', ...there])).out)).toEqual(given)
  })

  /**
   * The prompt is followed as an agent follows it: every command, tool, path and address it names is taken out
   * of its text and asked of the command line, the MCP server's list, the routes and the disk. A word that is
   * added to the prompt is taken out by the same reading.
   */
  describe('the prompt it prints, followed to the letter', () => {
    const ID = 'two-shapes'
    let there: string[]
    let facts: ConnectFacts
    let prompt: string
    /** The event the prompt gives as its example: what is piped into the command and posted. */
    let event: string

    beforeAll(async () => {
      there = ['--server', running.url]
      await arch3d(['new', 'Two shapes', ...there])
      tabs.push(await follow(running.url, ID, 'browser-def456'))
      facts = readConnectFacts(await (await fetch(`${running.url}/api/connect`)).json()) as ConnectFacts
      prompt = (await arch3d(['connect-agent', ID, '--prompt', ...there])).out
      event = /An event is (\{[^}]*\})/.exec(prompt)?.[1] ?? ''
    })

    it('leaves no place of the id open: it knows the id', () => {
      expect(prompt).not.toMatch(/<[^<>]*\bid>/)
    })

    it('gives in round brackets a command by its words, or a tool that it calls a tool: no name stands bare', () => {
      for (const part of commandParts(prompt)) expect(wordsOfTheCommand(part, ID), `"(${part})" begins with a command of the command line`).not.toBeNull()
    })

    it('writes only command lines that run as they are written', async () => {
      const lines = prompt.split(`${commandLine(facts.command.script)} `).slice(1).map((rest) => rest.split('\n')[0].split(', or ')[0])
      expect(lines.map((line) => shellWords(line)[0])).toEqual(['add-shape', 'live'])
      for (const line of lines) {
        const ran = await arch3d(shellWords(line).map(unquoted), {}, `${event}\n`)
        expect(ran.code, `${line}: ${ran.err}`).toBe(EXIT.ok)
      }
    })

    it('writes for a diagram whose file name has a space only command lines that run as they are written', async () => {
      const id = 'My Orders'
      const folder = path.join(root, 'diagrams')
      const file = (await readdir(folder)).find((name) => name.startsWith(`${ID}.`)) ?? ''
      await copyFile(path.join(folder, file), path.join(folder, `${id}${file.slice(ID.length)}`))
      const at = `${running.url}/api/diagrams/${encodeURIComponent(id)}`
      tabs.push(await follow(running.url, encodeURIComponent(id), 'browser-ghi789'))
      /** How often the diagram of that id holds the label of the example's shape. */
      const drawn = async (): Promise<number> => (await (await fetch(at)).text()).split('Drawn from outside').length

      const lines = (await arch3d(['connect-agent', id, '--prompt', ...there])).out.split(`${commandLine(facts.command.script)} `).slice(1).map((rest) => rest.split('\n')[0].split(', or ')[0])
      expect(lines.map((line) => wordsAsShellReads(line).slice(0, 2))).toEqual([['add-shape', id], ['live', id]])
      const before = await drawn()
      for (const line of lines) {
        const ran = await arch3d(wordsAsShellReads(line), {}, `${event}\n`)
        expect(ran.code, `${line}: ${ran.err}`).toBe(EXIT.ok)
      }
      expect(await drawn()).toBeGreaterThan(before)
    })

    it('gives in round brackets only commands that run with the --server of its example', async () => {
      const given = commandParts(prompt).map((part) => wordsOfTheCommand(part, ID) ?? [])
      // The ones it could not do without are found by the reading: none is passed over unseen.
      expect(given.map((taken) => taken.join(' '))).toEqual(expect.arrayContaining([`view ${ID}`, '--help', `view ${ID} say "<what you did>"`]))
      for (const taken of given.filter((words) => words.length > 0)) {
        const ran = await arch3d([...taken.map(unquoted), ...(taken[0].startsWith('--') ? [] : there)])
        expect(ran.code, `${taken.join(' ')}: ${ran.err}`).toBe(EXIT.ok)
      }
    })

    it('names only tools that the MCP server lists, and calls a tool of one plain word a tool', async () => {
      const tools = await toolsOfTheServer(running.url)
      const written = prompt.split(/\s+/).filter((word) => !word.includes('/')).flatMap((word) => word.match(/[a-z]+(?:_[a-z]+)+/g) ?? [])
      const called = bracketed(prompt).flatMap((part) => THE_TOOL.exec(part)?.[1] ?? [])
      expect([...written, ...called]).toEqual(expect.arrayContaining(['get_view', 'send_live_events', 'say']))
      for (const tool of [...written, ...called]) expect(tools, `the prompt names the tool "${tool}"`).toContain(tool)
    })

    it('names only addresses that answer as it says to ask them', async () => {
      const addresses = [...prompt.matchAll(/https?:\/\/[^\s"]+/g)].map((match) => ({ address: match[0].replace(/[.,)]+$/, ''), post: /POST them to $/.test(prompt.slice(0, match.index)) }))
      expect(addresses.filter(({ post }) => post).map(({ address }) => address)).toEqual([`${running.url}/api/diagrams/${ID}/live`])
      for (const { address, post } of addresses) {
        // The server by itself is asked how it is: this test's server has no built app to hand out.
        const asked = await fetch(address === running.url ? `${address}/api/health` : address, post ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: event } : undefined)
        expect(asked.status, `${post ? 'POST' : 'GET'} ${address}`).toBe(200)
      }
    })

    it('names only paths that are there', () => {
      const paths = [...new Set((prompt.match(/(?<![\w:/.<>])\/[^\s"]+/g) ?? []).map((file) => file.replace(/[.,;)]+$/, '')))]
      expect(paths).toEqual([facts.command.script, path.join(facts.skill.folder, 'SKILL.md')])
      for (const file of paths) expect(existsSync(file), file).toBe(true)
    })
  })

  describe('superglass skill install --server, for the app that runs there', () => {
    /** The entry the app's dialog gives: the one that attaches to this server, made anew of the server's answer. */
    let entry: unknown
    const install = (folder: string, ...more: string[]): Promise<Ran> => arch3d(['skill', 'install', '--target', path.join(root, folder), ...more])

    beforeAll(async () => {
      entry = JSON.parse(entryForms((readConnectFacts(await (await fetch(`${running.url}/api/connect`)).json()) as ConnectFacts).entry).json)
    })

    it("prints the MCP entry that attaches to that app: the one the app's dialog gives", async () => {
      const ran = await install('printed', '--server', running.url)
      expect(ran.code).toBe(EXIT.ok)
      expect(ran.out).toContain(`\n${JSON.stringify(entry, null, 2)}\n`)
    })

    it('writes the same entry into LOCAL.md of the copy', async () => {
      const ran = await install('written', '--server', running.url, '--json')
      expect(JSON.parse(ran.out)).toMatchObject({ mcpConfig: entry })
      const local = await readFile(path.join(root, 'written', TECH.skill.written, LOCAL_FILE), 'utf8')
      expect(JSON.parse(/```json\n([\s\S]*?)\n```/.exec(local)?.[1] ?? 'null')).toEqual(entry)
    })

    it('skill install says that sentence under the entry that it prints, and --json holds the entry alone', async () => {
      const said = `An entry under the key ${TECH.mcpKey.read.slice(1).join(' or ')} is this same server and works as it is: add no second one.`
      const ran = await install('said', '--server', running.url)
      expect(ran.out).toContain(`\n${JSON.stringify(entry, null, 2)}\n${said}\n`)
      const asJson = await install('said-as-json', '--server', running.url, '--json')
      expect(JSON.parse(asJson.out)).toMatchObject({ mcpConfig: entry })
      expect(asJson.out).not.toContain('add no second one')
    })

    it('with no --server gives the entry that names no server', async () => {
      const ran = await install('plain', '--json')
      expect(JSON.parse(ran.out)).toMatchObject({ mcpConfig: mcpEntry(cliScript()) })
      expect(ran.out).not.toContain('--server')
    })
  })
})

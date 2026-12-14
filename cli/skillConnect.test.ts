import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Backend } from '../mcp/backend'
import { createMcpServer } from '../mcp/server'
import { diagramListText } from '../mcp/text'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { DENIED_TOOLS } from '../server/agent/harnesses'
import { LIVE_NOT_FROM_HERE, LIVE_TOO_MANY } from '../server/live'
import { AGENT_KINDS, mcpEntry, readConnectFacts } from '../src/api/connect'
import { connectPrompt, openHere } from '../src/api/connectPrompt'
import { LIVE_MOST_EVENTS, LIVE_MOST_LENGTH, LIVE_NOT_JSON, LIVE_POSTS_A_SECOND, LIVE_TOO_LARGE, passedOn } from '../src/api/liveMessage'
import { NAME, TECH } from '../src/name.mjs'
import { DIALOG_TITLE, SAVE } from '../src/ui/connect/words'
import { GLOBAL_OPTIONS } from './command'
import { packageRoot, skillDir } from './paths'
import { COMMANDS } from './run'
import { installSkill } from './skill'

/**
 * `connect.md`, the file of the skill for an agent that works on the diagram a person has open, and what the
 * reference and the three pages say of it: it is installed with the rest, and what it says is so. The tools are
 * read from the MCP server's own list, the commands from the command line's and the dialog's words from the
 * dialog; what it says a request answers is asked of a server of the test's own. So a tool, a command or a title
 * that is renamed, and an answer that changes, turn these red. (What it says of the command line's own behaviour
 * is held where the command line is run: cli/connectAgent.test.ts.)
 */

const FILE = 'connect.md'
/** The dialog of the app, as the skill and the pages name it: by its own title. */
const DIALOG = `"${DIALOG_TITLE}"`
const JSON_HEADERS = { 'Content-Type': 'application/json' }

let root: string
let running: RunningServer
let text: string
let tools: string[]
let backend: Backend
let mcp: Client
let closeMcp: () => Promise<void>

/** A new diagram of the test's own server; its id. */
async function newDiagram(name: string): Promise<string> {
  const made = await fetch(`${running.url}/api/diagrams`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ name }) })
  return ((await made.json()) as { id: string }).id
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-skill-connect-'))
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir: path.join(root, 'no-app'), watch: false })
  // The diagram the skill's examples are tried on: "<id>" is "checkout".
  await newDiagram('Checkout')
  text = await readFile(path.join(skillDir(), FILE), 'utf8')

  // The MCP server as a client is given it, attached to the test's own server as the skill says to attach it.
  backend = new Backend({ server: running.url, env: {} })
  const server = createMcpServer(backend)
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  mcp = new Client({ name: 'arch3d-skill-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), mcp.connect(clientSide)])
  closeMcp = () => server.close()
  tools = (await mcp.listTools()).tools.map((tool) => tool.name)
})

afterAll(async () => {
  await mcp.close()
  await closeMcp()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** Every match's first group, each once. */
function named(pattern: RegExp, within: string): string[] {
  return [...new Set([...within.matchAll(pattern)].map((match) => match[1]))]
}

/** The tools a text names: written `a_name`, or as a call: `say {id, message}`. */
const toolsNamed = (within: string): string[] => [...named(/`([a-z]+(?:_[a-z]+)+)[` ]/g, within), ...named(/`([a-z]+) \{/g, within)]

const optionsOf = (command: string): string[] => Object.keys({ ...GLOBAL_OPTIONS, ...COMMANDS.find((candidate) => candidate.name === command)?.options })

/** What stands after the command's name in a text, wherever it is written, as a pattern: the name is read from its declaration, which the pages follow. */
const afterTheCommand = (rest: string): RegExp => new RegExp(`${NAME.pattern.command} ${rest}`, 'g')

/**
 * What a page writes in code font, a line for each piece: its fenced blocks and what stands between two backticks.
 * A line to type stands so. A sentence that says the name does not: where the name is its own command, its
 * words would read as a line to type.
 */
const inCodeFont = (page: string): string => [...page.matchAll(/^```[^\n]*\n([\s\S]*?)^```|`([^`\n]+)`/gm)].map(([, block, span]) => block ?? span).join('\n')

/** Holds a text to the command line: what follows the command's name is a command, and an option written after it is that command's. */
function expectTheCommandLineHas(within: string, where: string): void {
  const commands = COMMANDS.map((candidate) => candidate.name)
  const written = [...within.matchAll(afterTheCommand('([a-z][a-z-]*)([^`\\n#]*)'))]
  // Reading no command is no pass.
  expect(written.length, `${where} names a command`).toBeGreaterThan(0)
  for (const [, command, rest] of written) {
    expect(commands, `${where} names the command "${command}"`).toContain(command)
    for (const option of named(/--([a-z-]+)/g, rest)) expect(optionsOf(command), `${where} writes "superglass ${command} --${option}"`).toContain(option)
  }
}

function expectTheServerLists(within: string, where: string): void {
  for (const tool of toolsNamed(within)) expect(tools, `${where} names the tool "${tool}"`).toContain(tool)
}

/** The rows of the skill's table "the chat inside the app / you", each as its two cells. */
function tableRows(): Array<{ chat: string; you: string }> {
  return text
    .split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| ---') && !line.startsWith('| The chat inside the app'))
    .map((line) => line.split(' | '))
    .map(([chat, you]) => ({ chat: chat.slice(2), you }))
}

/** One `curl` of the skill's examples, as `fetch` takes it. */
interface Example {
  method: string
  address: string
  headers: Record<string, string>
  body?: string
}

/** The `curl` lines of the skill's fenced blocks, a line that ends in a backslash joined to the next. */
function curlExamples(): Example[] {
  const blocks = named(/```bash\n([\s\S]*?)```/g, text).map((block) => block.replaceAll('\\\n', ' '))
  return blocks
    .flatMap((block) => block.split('\n'))
    .filter((line) => line.startsWith('curl '))
    .map((line) => ({
      method: /-X (\w+)/.exec(line)?.[1] ?? 'GET',
      address: /(<address>\S+)/.exec(line)?.[1] ?? '',
      headers: Object.fromEntries([...line.matchAll(/-H '([^:']+): ([^']+)'/g)].map((match) => [match[1], match[2]])),
      body: /-d '(.*)'\s*$/.exec(line)?.[1],
    }))
}

/** An address as the skill writes it, on the test's own server and one of its diagrams. */
const onTheServer = (address: string, id = 'checkout'): string => address.replace('<address>', running.url).replace('<id>', id).replace('<file>', FILE)

/** The skill's own example of a change, sent to a diagram under a label: it adds the shape "Orders". */
function addOrders(id: string, label?: string): Promise<Response> {
  const example = curlExamples()[1]
  return fetch(onTheServer(example.address, id), { method: example.method, headers: label === undefined ? example.headers : { ...example.headers, 'X-Superglass-Client': label }, body: example.body })
}

/** Whom the server names, to those who follow a diagram, as the one who made a change sent under `label`. */
async function saidToBeBy(id: string, label: string): Promise<string> {
  const following = new AbortController()
  try {
    const stream = await fetch(`${running.url}/api/diagrams/${id}/events`, { signal: following.signal })
    const reader = (stream.body as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    await reader.read()
    await addOrders(id, label)
    let heard = ''
    while (!heard.includes('event: change')) {
      const { value, done } = await reader.read()
      if (done) break
      heard += decoder.decode(value)
    }
    return /"by":"([^"]*)"/.exec(heard)?.[1] ?? ''
  } finally {
    following.abort()
  }
}

describe('the skill, for an agent that works with a running app', () => {
  it('is installed with the rest of the skill, to the letter', async () => {
    const destination = path.join(root, 'skills', TECH.skill.written)
    const installed = await installSkill(skillDir(), destination, false)
    expect(installed.files).toContain(FILE)
    expect(await readFile(path.join(destination, FILE), 'utf8')).toBe(text)
  })

  describe('SKILL.md, in its line on how to get the tools', () => {
    let line: string

    beforeAll(async () => {
      const skill = await readFile(path.join(skillDir(), 'SKILL.md'), 'utf8')
      line = skill.split('\n').find((candidate) => candidate.startsWith('To get the MCP tools, the user adds this')) ?? ''
    })

    it('leads to it', () => {
      expect(line).toContain(`with a running app read \`${FILE}\` first`)
    })

    it('says when: the person already has the diagram open in the app', () => {
      expect(line).toMatch(/\*\*[^*]*already has the diagram open in the app[^*]*\*\*/)
    })

    it('says how the entry of the tools ends for a running app', () => {
      expect(line).toContain('"--server", "<address>"')
    })
  })

  it('is named in the line of SKILL.md that lists the files of the skill, with what it is for', async () => {
    const skill = await readFile(path.join(skillDir(), 'SKILL.md'), 'utf8')
    const more = skill.split('\n').find((candidate) => candidate.startsWith('More: ')) ?? ''
    expect(more).toContain(`\`${FILE}\` (with a running app: `)
  })

  it('is at most 150 lines', () => {
    expect(text.split('\n').length).toBeLessThanOrEqual(150)
  })

  it('lists at its head the parts it has', () => {
    expect(named(/^- \[([^\]]+)\]\(#/gm, text)).toEqual(named(/^## (.+)$/gm, text))
  })

  it('names only tools that the MCP server lists', () => {
    // The tools it could not do without are found by the reading: none is passed over unseen.
    expect(toolsNamed(text)).toEqual(expect.arrayContaining(['get_view', 'get_diagram', 'list_diagrams', 'say', 'select', 'screenshot_diagram', 'open_in_browser']))
    expectTheServerLists(text, FILE)
  })

  it('names a tool wherever a row of its table gives one bare word', () => {
    const bare = tableRows().flatMap((row) => named(/`([a-z_]+)`/g, row.you))
    expect(bare).toContain('say')
    for (const word of bare) expect(tools, `the table names the tool "${word}"`).toContain(word)
  })

  it('names only commands that the command line has, each with options of its own', () => {
    expect(named(afterTheCommand('([a-z][a-z-]*)'), text)).toEqual(expect.arrayContaining(['connect-agent', 'view', 'outline', 'open', 'screenshot']))
    expectTheCommandLineHas(inCodeFont(text), FILE)
  })

  it('names only verbs that "superglass view" has', () => {
    const verbs = /\[([a-z0-9|-]+)\]/.exec(COMMANDS.find((candidate) => candidate.name === 'view')?.usage ?? '')?.[1].split('|') ?? []
    const written = named(afterTheCommand('view <id> ([a-z-]+)'), text)
    expect(written).toEqual(['select', 'frame', 'present', 'say'])
    for (const verb of written) expect(verbs, `${FILE} names "view … ${verb}"`).toContain(verb)
  })

  it('names no option alone that no command has', () => {
    const everyOption = COMMANDS.flatMap((command) => optionsOf(command.name))
    for (const option of named(/`--([a-z-]+)/g, text)) expect(everyOption, `${FILE} names "--${option}"`).toContain(option)
  })

  it("names the app's dialog by its title, where it says how the person opens it", () => {
    expect(text).toContain(`the plug on its top bar opens ${DIALOG}`)
  })

  it("names the dialog's button by its words", () => {
    expect(text).toContain(`press **${SAVE}** in ${DIALOG}`)
  })

  it('quotes what "superglass connect-agent" prints for an open diagram', () => {
    expect(text).toContain(`\`${openHere({ id: 'checkout', name: 'Checkout' })}, 1 tab\``)
  })

  it('says where list_diagrams names the app its tools speak to', () => {
    expect(text).toContain('ends with `App: <address>`')
    expect(diagramListText([], '/work/diagrams', 'http://127.0.0.1:4317').endsWith('App: http://127.0.0.1:4317')).toBe(true)
  })

  it('says the fields of an open diagram as GET /api/connect answers them', async () => {
    const [, field, keys] = /\(`(\w+)`: `\[\{ ([^}]+) \}\]`\)/.exec(text) ?? []
    const id = await newDiagram('Shown in a tab')
    // A tab of the app follows its diagram's stream under a label that begins "browser".
    const tab = new AbortController()
    try {
      const stream = await fetch(`${running.url}/api/diagrams/${id}/events?client=browser-abc123`, { signal: tab.signal })
      await (stream.body as ReadableStream<Uint8Array>).getReader().read()
      const answered = (await (await fetch(onTheServer('<address>/api/connect'))).json()) as Record<string, Array<Record<string, unknown>>>
      expect(Object.keys(answered[field]?.[0] ?? {}).sort()).toEqual(keys.split(', ').sort())
    } finally {
      tab.abort()
    }
  })

  it('quotes what get_view answers for a diagram nobody has open', async () => {
    const [, begins, ends] = /answer "([^"…]+) … ([^"]+)"/.exec(text) ?? []
    const view = (await mcp.callTool({ name: 'get_view', arguments: { id: 'checkout' } })) as { content: Array<{ text?: string }> }
    expect(view.content[0].text).toContain(`${begins} "checkout" ${ends}`)
  })

  it('names, in the rows on what the chat inside may not do, the tools the chat is denied', () => {
    const rows = tableRows().filter((row) => row.chat.startsWith('may not '))
    expect(rows.flatMap((row) => named(/`([a-z]+(?:_[a-z]+)+)[` ]/g, row.you)).sort()).toEqual([...DENIED_TOOLS].sort())
  })

  it('gives three requests that are enough with HTTP alone: each example runs as it is written', async () => {
    const examples = curlExamples()
    expect(examples.map((example) => `${example.method} ${example.address}`)).toEqual(['GET <address>/api/diagrams/<id>/outline', 'POST <address>/api/diagrams/<id>/ops', 'POST <address>/api/diagrams/<id>/ui'])
    const [outline, ops, ui] = await Promise.all(examples.map((example) => fetch(onTheServer(example.address), { method: example.method, headers: example.headers, body: example.body })))
    expect([outline.status, ops.status, ui.status]).toEqual([200, 200, 200])
    expect(((await ops.json()) as { results: unknown[] }).results).toEqual([expect.objectContaining({ op: 'addShape', id: 'n1' })])
    // Nobody has the diagram open in this test, and the answer says so, as the skill says it does.
    expect(await ui.json()).toMatchObject({ tabs: 0, actions: [{ type: 'toast', message: 'Added Orders' }] })
    expect(await (await fetch(`${running.url}/api/diagrams/checkout/outline`)).text()).toContain('Orders')
  })

  it('says the label a request may carry as the server takes it, to the character', async () => {
    const [, marks, most] = /letters, digits, spaces and `([^`]+)`, (\d+) at\s+most/.exec(text) ?? []
    const id = await newDiagram('Labels')
    const longest = `a1 ${marks.replaceAll(' ', '')}`.padEnd(Number(most), 'x')
    expect(await saidToBeBy(id, longest)).toBe(longest)
    // One character more is no label: the change is a program's, as one sent with none.
    expect(await saidToBeBy(id, `${longest}x`)).toBe('api')
  })

  it("gives, in its examples, a label of the form it says", () => {
    expect(curlExamples()[1].headers['X-Superglass-Client']).toMatch(/^[\w .:@-]{1,60}$/)
  })

  it('says the status a refused operation answers with, and that nothing was changed', async () => {
    const said = Number(/A refusal is `(\d+)`/.exec(text)?.[1])
    const id = await newDiagram('Refused')
    const refused = await fetch(`${running.url}/api/diagrams/${id}/ops`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ ops: [{ op: 'addShape', concept: 'service', label: 'Kept out' }, { op: 'no-such-operation' }] }) })
    expect(refused.status).toBe(said)
    expect(((await refused.json()) as { error: string }).error).toContain('no-such-operation')
    expect(await (await fetch(`${running.url}/api/diagrams/${id}/outline`)).text()).not.toContain('Kept out')
  })

  it('gives an action that points at shapes, which the server takes as it is written', async () => {
    const action = JSON.parse(/and\s+`(\{ "type": [^`]+\})` among its actions/.exec(text)?.[1] ?? 'null') as { type: string }
    const id = await newDiagram('Pointed at')
    await addOrders(id)
    const sent = await fetch(`${running.url}/api/diagrams/${id}/ui`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ actions: [action] }) })
    expect(sent.status).toBe(200)
    // The server found the shape by the name written on it: it passes the shape's id on.
    expect(await sent.json()).toMatchObject({ actions: [{ type: action.type, shapes: ['n1'] }] })
  })

  it('names only addresses of the app that answer', async () => {
    const addresses = named(/`GET (<address>\/api[^`]*)`/g, text)
    expect(addresses).toEqual(expect.arrayContaining(['<address>/api/connect', '<address>/api/skill', '<address>/api/skill/<file>', '<address>/api/diagrams/<id>/ui']))
    for (const address of addresses) expect((await fetch(onTheServer(address))).status, `GET ${address}`).toBe(200)
  })

  it('holds no flag that opens the server to a network', () => {
    expect(text).not.toContain('--host')
  })

  it('shows no key', () => {
    expect(text).not.toMatch(/\bsk-[\w-]{6,}|Bearer |Authorization|api[_-]?key/i)
  })

  it('names no folder of a home', () => {
    expect(text).not.toMatch(/\/home\/|\/Users\/|~\//)
  })

  it('writes out no address but the default one: the rest are "<address>"', () => {
    for (const address of named(/(https?:\/\/[^\s`"')]+)/g, text)) expect(address.startsWith('http://127.0.0.1:4317'), address).toBe(true)
  })
})

describe("the reference and the pages, on an agent of the person's own", () => {
  const page = (file: string): Promise<string> => readFile(path.join(packageRoot(), file), 'utf8')

  /** The part of each page that is about such an agent: from its heading to the page's next rule. */
  const PARTS: Array<[file: string, heading: string]> = [
    ['docs/cli.md', '#### Your own agent on the running app: `superglass connect-agent`'],
    ['docs/mcp.md', '## With a running app'],
    ['docs/api.md', "## An agent of the person's own"],
  ]

  async function partOf(file: string, heading: string): Promise<string> {
    const whole = await page(file)
    const from = whole.indexOf(`\n${heading}\n`)
    return from < 0 ? '' : whole.slice(from, whole.indexOf('\n---\n', from))
  }

  /** A command as a table's row writes it: its usage without the program's name. */
  const usageOf = (command: string): string => (COMMANDS.find((candidate) => candidate.name === command)?.usage ?? '').replace(new RegExp(`^${NAME.pattern.command} `), '')

  describe('the reference', () => {
    let reference: string

    beforeAll(async () => {
      reference = await page('skills/superglass/reference.md')
    })

    it('says, where a command finds its server, to put the address on every command', () => {
      expect(reference).toContain('put `--server <its address>` on every command')
    })

    it('has the command among the commands, as its usage has it', () => {
      expect(reference).toContain(`| \`connect-agent [<diagram>] [--prompt] [--kind ${Object.keys(AGENT_KINDS).join('\\|')}]\` |`)
    })

    it('has the command that passes live events on among the commands, as its usage has it', () => {
      expect(reference).toContain(`| \`${usageOf('live')}\` |`)
    })

    it('has the tool that sends live events among the tools, with the most events of a message that are shown', () => {
      expect(Number(/\| `send_live_events` \| `id`, `events` \((\d+) at the most\)/.exec(reference)?.[1])).toBe(LIVE_MOST_EVENTS)
    })

    it(`ends what it says of the chat inside the app with the way to ${FILE}`, () => {
      const chat = /## In the app: the agent chat\n([\s\S]*?)\n---/.exec(reference)?.[1] ?? ''
      expect(chat.trim().endsWith(`asks for it: \`${FILE}\`.`)).toBe(true)
    })
  })

  it.each(PARTS)('%s names one thing for "how do I connect my agent": the dialog and the command', async (file, heading) => {
    const part = await partOf(file, heading)
    expect(part).toContain(DIALOG)
    expect(part).toContain('superglass connect-agent')
  })

  it.each(PARTS)('%s names only commands, options and tools that are there', async (file, heading) => {
    const part = await partOf(file, heading)
    expectTheCommandLineHas(part, file)
    expectTheServerLists(part, file)
  })

  it('no page holds a copy of the prompt', async () => {
    const script = '/opt/superglass/cli/bin.js'
    const address = 'http://127.0.0.1:4317'
    const prompt = connectPrompt({ address, reach: 'this-computer', workspace: '/work', home: '/people/ada', command: { script, built: true }, entry: mcpEntry(script, { server: address }), skill: { folder: '/opt/superglass/skills/superglass' }, open: [] }, null)
    for (const [file] of PARTS) expect(await page(file), file).not.toContain(prompt.slice(0, 40))
  })

  describe('docs/api.md, on GET /api/connect', () => {
    let part: string
    let example: unknown
    let answered: object

    beforeAll(async () => {
      part = await partOf('docs/api.md', "## An agent of the person's own")
      example = JSON.parse(/```json\n([\s\S]*?)```/.exec(part)?.[1] ?? 'null')
      answered = (await (await fetch(`${running.url}/api/connect`)).json()) as object
    })

    it('gives an answer that reads as one', () => {
      expect(readConnectFacts(example)).not.toBeNull()
    })

    it("gives the route's own fields: every one the route answers, and no other", () => {
      expect(Object.keys(example as object).sort()).toEqual(Object.keys(answered).sort())
    })

    it('has a row in its table for every field of the answer', () => {
      const rows = named(/^\| ((?:`\w+`(?:, )?)+) \|/gm, part).flatMap((cell) => named(/`(\w+)`/g, cell))
      expect(rows.sort()).toEqual(Object.keys(answered).sort())
    })

    it('names routes that answer', async () => {
      const routes = named(/`GET (\/api\/[^`]*)`/g, part)
      expect(routes).toEqual(expect.arrayContaining(['/api/connect', '/api/skill', '/api/skill/SKILL.md']))
      for (const route of routes) expect((await fetch(running.url + route)).status, `GET ${route}`).toBe(200)
    })
  })

  describe('live events, in the three pages', () => {
    /** The row of a page's table that begins with this cell. */
    const rowOf = async (file: string, cell: string): Promise<string> => (await page(file)).split('\n').find((line) => line.startsWith(`| \`${cell}\` |`)) ?? ''

    it('docs/cli.md has the command as its usage has it, with the bounds the server keeps', async () => {
      const [, events, messages] = /Up to (\d+) events go in one message, at the most (\d+) messages a second/.exec(await rowOf('docs/cli.md', `superglass ${usageOf('live')}`)) ?? []
      expect([Number(events), Number(messages)]).toEqual([LIVE_MOST_EVENTS, LIVE_POSTS_A_SECOND])
    })

    it('docs/cli.md quotes what the command prints', async () => {
      expect(await rowOf('docs/cli.md', `superglass ${usageOf('live')}`)).toContain(`\`${passedOn({ events: 3, tabs: 1 })}\``)
    })

    it('docs/mcp.md has the tool among the tools, with the most events of a message that are shown', async () => {
      expect(Number(/`events` \((\d+) at the most\)/.exec(await rowOf('docs/mcp.md', 'send_live_events'))?.[1])).toBe(LIVE_MOST_EVENTS)
    })

    it('docs/mcp.md quotes what the tool answers', async () => {
      expect(await rowOf('docs/mcp.md', 'send_live_events')).toContain(`\`${passedOn({ events: 2, tabs: 1 })}\``)
    })

    describe('docs/api.md, on POST …/live', () => {
      let part: string
      const live = (body: string, id = 'checkout'): Promise<Response> => fetch(`${running.url}/api/diagrams/${id}/live`, { method: 'POST', headers: JSON_HEADERS, body })

      beforeAll(async () => {
        part = (await partOf('docs/api.md', '## Live events')).replace(/\s+/g, ' ')
      })

      it('gives a message that the server takes as it is written, and the fields it answers with', async () => {
        const message = /-d '(\[.*?\])'/.exec(part)?.[1] ?? ''
        const shown = JSON.parse(/```json (\{.*?\}) ```/.exec(part)?.[1] ?? 'null') as { events: number }
        const sent = await live(message)
        expect(sent.status).toBe(200)
        const answered = (await sent.json()) as { events: number }
        expect(Object.keys(answered)).toEqual(Object.keys(shown))
        expect(answered.events).toBe(shown.events)
      })

      it('says how many events of a message are shown, and how large a message may be', () => {
        expect(part).toContain(`Of one message ${LIVE_MOST_EVENTS} events at the most are shown, and a message holds ${LIVE_MOST_LENGTH === 1_000_000 ? 'a million' : LIVE_MOST_LENGTH} bytes at the most.`)
      })

      it('says how many messages a second one diagram takes', () => {
        expect(part).toContain(`past ${LIVE_POSTS_A_SECOND} messages a second for one diagram`)
      })

      it.each([LIVE_NOT_FROM_HERE, LIVE_TOO_MANY, LIVE_TOO_LARGE, LIVE_NOT_JSON])("quotes a refusal in the server's own sentence: %s", (sentence) => {
        expect(part).toContain(`"${sentence}"`)
      })

      it('says the status of a message for a diagram that is not there', async () => {
        const said = Number(/`(\d+)` for a diagram that is not there/.exec(part)?.[1])
        expect((await live('[]', 'no-such-diagram')).status).toBe(said)
      })

      it('says the status of a message that is not JSON', async () => {
        const said = Number(new RegExp(`\`(\\d+)\` \\("${LIVE_NOT_JSON}"\\)`).exec(part)?.[1])
        expect((await live('{ not json')).status).toBe(said)
      })
    })
  })
})

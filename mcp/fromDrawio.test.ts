import { mkdir, mkdtemp, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { DEFAULT_MAX_BODY } from '../server/app'
import { IMPORT_WORDS } from '../src/api/traces'
import { DRAWIO_LIMITS } from '../src/drawio/limits'
import { arrow, box, cell, drawn, file, FILLED, mermaidPicture, packed, page } from '../src/drawio/testing/file'
import { leftOutLine, notChangedSays, readSays, refusedSays } from '../src/drawio/words'
import { Backend } from './backend'
import { createMcpServer, drawioSource, FROM_DRAWIO, IMPORT_NEEDS_WHOLE_PATH } from './server'

/**
 * `create_diagram` with "fromDrawio": a diagram made from a draw.io file at a path, through the tool itself. Every
 * file is written by its row into the row's own workspace, a few cells each: none was drawn by anybody.
 */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

/** Every request the server gets while a row runs: its method, its address and how long its body is. */
const asked: Array<{ method: string; url: string; body: number }> = []

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<Answer & { text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as Answer
  return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** Writes a file into the workspace of the rows and returns its whole path. */
async function written(name: string, text: string): Promise<string> {
  const where = path.join(dir, name)
  await mkdir(path.dirname(where), { recursive: true })
  await writeFile(where, text)
  return where
}

/** What the tool says where it refuses: one sentence on one line, and the workspace holds what it held. */
async function refusal(args: Record<string, unknown>): Promise<string> {
  const before = (await call('list_diagrams')).text
  const answer = await call('create_diagram', args)
  expect(answer.isError, answer.text).toBe(true)
  expect(answer.text).not.toContain('\n')
  expect((await call('list_diagrams')).text).toBe(before)
  return answer.text
}

/** The lines of an answer after the two that every made diagram has. */
const afterTheTwo = (text: string): string[] => text.split('\n').slice(2)

const TWO_BOXES = drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0, 'rounded=1;'), arrow('e', 'a', 'b'))

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-drawio-'))
  // A server of the rows' own, so that what the MCP server asks of it can be held.
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app') })
  running.server.on('request', (request) => {
    asked.push({ method: request.method ?? '', url: request.url ?? '', body: Number(request.headers['content-length'] ?? 0) })
  })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('create_diagram with "fromDrawio": what the tool says of the key', () => {
  it('lists the key as an optional object with "path", for one page "page" and for shapes "asShapes", described by its constant, and "name" is still the one required key', async () => {
    const { tools } = await client.listTools()
    const tool = tools.find((one) => one.name === 'create_diagram')
    const schema = tool?.inputSchema as { required: string[]; properties: Record<string, { type: string; description: string; required: string[]; additionalProperties: boolean; properties: Record<string, unknown> }> }
    expect(schema.required).toEqual(['name'])
    const key = schema.properties.fromDrawio
    expect(key.type).toBe('object')
    expect(key.description).toBe(FROM_DRAWIO.key)
    expect(key.required).toEqual(['path'])
    expect(key.additionalProperties).toBe(false)
    expect(key.properties).toEqual({
      path: { type: 'string', minLength: 1, maxLength: 4000 },
      page: { anyOf: [{ type: 'integer', minimum: 1, maximum: 999_999 }, { type: 'string', minLength: 1, maxLength: 200 }] },
      asShapes: { type: 'boolean' },
      asSankey: { type: 'boolean' },
    })
    expect(tool?.description?.split('\n').at(-1)).toBe(FROM_DRAWIO.tool)
    for (const ending of FROM_DRAWIO.endings) expect(FROM_DRAWIO.ending).toContain(ending)
  })

  it('docs/mcp.md names the key in the row of the tool and quotes the two refusals of the key in the tool\'s own words', async () => {
    const text = await readFile(new URL('../docs/mcp.md', import.meta.url), 'utf8')
    expect(text.split('\n').find((line) => line.startsWith('| `create_diagram`'))).toContain('`fromDrawio?`')
    const page = text.replace(/\s+/g, ' ')
    expect(page).toContain(`("${FROM_DRAWIO.ending}")`)
    expect(page).toContain(`("${FROM_DRAWIO.alone('layers')}")`)
  })

  it('README.md and docs/draw-io.md name the tool as the server lists it, and the page its key and the endings that it reads', async () => {
    const said = async (file: string): Promise<string> => (await readFile(new URL(`../${file}`, import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    const { tools } = await client.listTools()
    const takesTheKey = tools.filter((one) => 'fromDrawio' in (one.inputSchema.properties ?? {}))
    expect(takesTheKey).toHaveLength(1)
    const [{ name }] = takesTheKey
    expect(await said('README.md')).toContain(`an agent calls \`${name}\` over MCP`)
    const quoted = FROM_DRAWIO.endings.map((ending) => `\`${ending}\``)
    const endings = `${quoted.slice(0, -1).join(', ')} or ${quoted.at(-1)}`
    expect(await said('docs/draw-io.md')).toContain(`the MCP tool \`${name}\` takes \`fromDrawio\` with the \`path\` of a ${endings} file`)
  })

  it('refuses a key beside "path" inside "fromDrawio", and a path of no characters', async () => {
    expect(await refusal({ name: 'Text', fromDrawio: { path: 'plan.drawio', text: TWO_BOXES } })).toContain('text')
    expect(await refusal({ name: 'No path', fromDrawio: { path: '' } })).toContain('path')
  })
})

describe('create_diagram with "fromDrawio": a diagram made from a file', () => {
  it('two boxes and an arrow at a relative path: the lines of a made diagram, then what was read and that the file was not changed; the diagram holds them under the given name, and the file is as it was', async () => {
    const where = await written('drawings/plan.drawio', TWO_BOXES)
    asked.length = 0
    const answer = await call('create_diagram', { name: 'From a file', fromDrawio: { path: 'drawings/plan.drawio' } })
    expect(answer.isError, answer.text).toBeFalsy()
    const lines = answer.text.split('\n')
    expect(lines[0]).toBe('Created "from-a-file" ("From a file"): 1 layer, 2 shapes, 1 connector.')
    expect(lines[1]).toBe(`Not opened yet: open_in_browser opens it for the user, or give them this address: ${running.url}/?doc=from-a-file`)
    expect(lines.slice(2)).toEqual(['', readSays('plan.drawio', { pages: 1, shapes: 2, connectors: 1 }), notChangedSays('plan.drawio')])
    expect(answer.text).not.toMatch(/drawings|arch3d-mcp-drawio/)
    // The server was asked once, to make the diagram: it hears nothing of the file but the document.
    expect(asked.filter((one) => one.url !== '/api/health')).toEqual([{ method: 'POST', url: '/api/diagrams', body: expect.any(Number) }])
    const outline = (await call('get_diagram', { id: 'from-a-file' })).text
    expect(outline).toContain('From a file')
    for (const label of ['Alpha', 'Beta']) expect(outline).toContain(label)
    expect(outline).toMatch(/Alpha[^\n]*\n[^\n]*-> [^\n]*Beta|-> n2|→/)
    expect(await readFile(where, 'utf8')).toBe(TWO_BOXES)
  })

  it('a whole path and one from the home folder are read where they lead; .dio and .DRAWIO are taken; a second call with the same file makes a second diagram', async () => {
    const where = await written('home/kept/plan.dio', TWO_BOXES)
    const whole = await call('create_diagram', { name: 'Whole', fromDrawio: { path: where } })
    expect(afterTheTwo(whole.text)).toEqual(['', readSays('plan.dio', { pages: 1, shapes: 2, connectors: 1 }), notChangedSays('plan.dio')])
    const fromHome = await drawioSource('/no/such/workspace', '~/kept/plan.dio', path.join(dir, 'home'))
    expect(fromHome.pages.map((one) => Object.keys(one.doc.nodes).length)).toEqual([2])
    expect(fromHome.lines).toEqual(afterTheTwo(whole.text).slice(1))
    await written('LOUD.DRAWIO', TWO_BOXES)
    const loud = await call('create_diagram', { name: 'Loud', fromDrawio: { path: '  LOUD.DRAWIO ' } })
    expect(loud.text.split('\n')[0]).toBe('Created "loud" ("Loud"): 1 layer, 2 shapes, 1 connector.')
    const again = await call('create_diagram', { name: 'Loud', fromDrawio: { path: 'LOUD.DRAWIO' } })
    expect(again.text.split('\n')[0]).toBe('Created "loud-2" ("Loud"): 1 layer, 2 shapes, 1 connector.')
  })

  it('a link at the name of a file is read where it leads, as a path of a trace is', async () => {
    const where = await written('linked/real.drawio', TWO_BOXES)
    await symlink(where, path.join(dir, 'linked', 'link.drawio'))
    const answer = await call('create_diagram', { name: 'By a link', fromDrawio: { path: 'linked/link.drawio' } })
    expect(afterTheTwo(answer.text)[1]).toBe(readSays('link.drawio', { pages: 1, shapes: 2, connectors: 1 }))
  })

  it('a loose connector and a picture: a line for each kind that was left out', async () => {
    const loose = cell('id="x" edge="1" parent="1" source="a"', '<mxGeometry relative="1" as="geometry"/>')
    await written('left.drawio', drawn(box('a', 'Alpha', 0, 0), box('p', 'Photo', 0, 100, 'shape=image;image=https://pictures.example/cat.png;'), loose))
    const answer = await call('create_diagram', { name: 'Left out', fromDrawio: { path: 'left.drawio' } })
    const lines = afterTheTwo(answer.text)
    expect(lines[1]).toBe(readSays('left.drawio', { pages: 1, shapes: 2, connectors: 0 }))
    expect([...lines.slice(2, -1)].sort()).toEqual([leftOutLine({ kind: 'looseConnectors', count: 1 }), leftOutLine({ kind: 'pictures', count: 1 })].sort())
    expect(lines.at(-1)).toBe(notChangedSays('left.drawio'))
    expect(answer.text).not.toMatch(/pictures\.example|cat\.png/)
  })

  it('pages that keep a Sankey as Mermaid text: under the line of each page, that it is the Sankey of the table, or that its table was not used', async () => {
    /** The picture that draw.io draws of a Sankey text of these rows, with the text kept on it. */
    const keeps = (rows: string[]): string => mermaidPicture('m', JSON.stringify({ data: `sankey-beta\n${rows.join('\n')}\n` }))
    // 999 bars in a row, each feeding the next: the file may hold one shape more, and the second table has three bars.
    const nearlyFull = Array.from({ length: 998 }, (_, at) => `B${at},B${at + 1},1`)
    await written('grain.drawio', file(page(keeps(nearlyFull)), page(keeps(['Field,Mill,90', 'Mill,Flour,70']))))
    const lines = (await call('create_diagram', { name: 'Grain', fromDrawio: { path: 'grain.drawio' } })).text.split('\n')
    const under = (line: string): string => lines[lines.indexOf(line) + 1]
    expect(under('Page 1: 999 shapes, 998 connectors.')).toBe('Page 1 is a Sankey from the table in the file: 998 bands.')
    expect(under('Page 2: 1 shape, 0 connectors.')).toBe('The Sankey table of page 2 was not used: it would take the file past 1,000 shapes or connectors.')
  })

  /** Four pages, each named with a word that no answer may hold: two that are diagrams, one with nothing drawn, and one more that is a diagram. */
  const FOUR = `<mxfile>${[page(box('a', 'Alpha', 0, 0)), page(box('b', 'Beta', 0, 0)), page(), page(box('c', 'Gamma', 0, 0), box('d', 'Delta', 200, 0))].map((one, at) => `<diagram name="Zephyr ${at + 1}">${one}</diagram>`).join('')}</mxfile>`
  const reach = (id: string): string => `Not opened yet: open_in_browser opens it for the user, or give them this address: ${running.url}/?doc=${id}`

  it('a file of four pages: a diagram is made of each page that is one, the first under the name and the id that were given where the one diagram stood, each other under the name with the number of its page, and no line holds a word of the file', async () => {
    await written('pages.drawio', FOUR)
    const answer = await call('create_diagram', { name: 'Pages', id: 'first', fromDrawio: { path: 'pages.drawio' } })
    expect(answer.isError, answer.text).toBeFalsy()
    expect(answer.text.split('\n')).toEqual([
      'Created "first" ("Pages"): 1 layer, 1 shape, 0 connectors.',
      reach('first'),
      'Created "pages-2" ("Pages 2"): 1 layer, 1 shape, 0 connectors.',
      reach('pages-2'),
      'Created "pages-4" ("Pages 4"): 1 layer, 2 shapes, 0 connectors.',
      reach('pages-4'),
      '',
      'Read “pages.drawio”: 4 pages.',
      'Page 1: 1 shape, 0 connectors.',
      'Page 2: 1 shape, 0 connectors.',
      'Page 4: 2 shapes, 0 connectors.',
      'Page 3 was not read: it has nothing drawn.',
      notChangedSays('pages.drawio'),
    ])
    expect(answer.text).not.toMatch(/zephyr|alpha|beta|gamma|delta/i)
  })

  it('with "page" makes the one page that its number or its name says, under the name that was given', async () => {
    await written('pages.drawio', FOUR)
    const byNumber = await call('create_diagram', { name: 'Second', fromDrawio: { path: 'pages.drawio', page: 2 } })
    expect(byNumber.text.split('\n')).toEqual(['Created "second" ("Second"): 1 layer, 1 shape, 0 connectors.', reach('second'), '', readSays('pages.drawio', { page: 2, pages: 4, shapes: 1, connectors: 0 }), notChangedSays('pages.drawio')])
    const byName = await call('create_diagram', { name: 'Fourth', fromDrawio: { path: 'pages.drawio', page: 'Zephyr 4' } })
    expect(afterTheTwo(byName.text)).toEqual(['', readSays('pages.drawio', { page: 4, pages: 4, shapes: 2, connectors: 0 }), notChangedSays('pages.drawio')])
  })

  it('refuses a "page" that is no diagram, no page of the file, or a second page of a file of one, each in one sentence, and makes nothing', async () => {
    await written('pages.drawio', FOUR)
    await written('one.drawio', TWO_BOXES)
    expect(await refusal({ name: 'Third', fromDrawio: { path: 'pages.drawio', page: 3 } })).toBe('Page 3 of “pages.drawio” has nothing drawn, so nothing was made.')
    expect(await refusal({ name: 'Ninth', fromDrawio: { path: 'pages.drawio', page: 9 } })).toBe('“pages.drawio” has no page “9”: give "page" a number from 1 to 4, or the name of a page. Nothing was made.')
    expect(await refusal({ name: 'Named', fromDrawio: { path: 'pages.drawio', page: 'Ledger' } })).toBe('“pages.drawio” has no page “Ledger”: give "page" a number from 1 to 4, or the name of a page. Nothing was made.')
    expect(await refusal({ name: 'Second', fromDrawio: { path: 'one.drawio', page: 2 } })).toBe('“one.drawio” has 1 page, so "page" can only be 1, so nothing was made.')
    expect(await refusal({ name: 'None', fromDrawio: { path: 'one.drawio', page: 0 } })).toContain('page')
  })

  it('the largest file that is taken, 1,000 shapes and 1,000 connectors, is made by one request far under the most that the server takes', async () => {
    const most = DRAWIO_LIMITS.ofEach
    const boxes = Array.from({ length: most }, (_, at) => box(`n${at}`, `Shape ${at}`, (at % 40) * 200, Math.floor(at / 40) * 120))
    const arrows = Array.from({ length: most }, (_, at) => arrow(`e${at}`, `n${at}`, `n${(at + 1) % most}`))
    await written('largest.drawio', drawn(...boxes, ...arrows))
    asked.length = 0
    const answer = await call('create_diagram', { name: 'Largest', fromDrawio: { path: 'largest.drawio' } })
    expect(answer.isError, answer.text).toBeFalsy()
    expect(afterTheTwo(answer.text)[1]).toBe(readSays('largest.drawio', { pages: 1, shapes: most, connectors: most }))
    const made = asked.filter((one) => one.method === 'POST')
    expect(made).toHaveLength(1)
    expect(made[0].body).toBeGreaterThan(0)
    expect(made[0].body).toBeLessThan(DEFAULT_MAX_BODY / 16)
  })

  it('the chat of the app has the key with the same words, and its answer says the address and then the same lines', async () => {
    const chatServer = createMcpServer(backend, { launch: () => true, chat: ['create_diagram'] })
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    const chat = new Client({ name: 'arch3d-test-chat', version: '1.0.0' })
    await Promise.all([chatServer.connect(serverSide), chat.connect(clientSide)])
    try {
      const tool = (await chat.listTools()).tools.find((one) => one.name === 'create_diagram')
      const keys = tool?.inputSchema.properties as Record<string, { description: string }> | undefined
      expect(keys?.fromDrawio.description).toBe(FROM_DRAWIO.key)
      expect(tool?.description?.split('\n').at(-1)).toBe(FROM_DRAWIO.tool)
      await written('chat.drawio', TWO_BOXES)
      const answer = (await chat.callTool({ name: 'create_diagram', arguments: { name: 'In the chat', fromDrawio: { path: 'chat.drawio' } } })) as Answer
      expect(answer.isError).toBeFalsy()
      expect(answer.content[0].text?.split('\n')).toEqual([
        'Created "in-the-chat" ("In the chat"): 1 layer, 2 shapes, 1 connector.',
        `The user can watch it at ${running.url}/?doc=in-the-chat`,
        '',
        readSays('chat.drawio', { pages: 1, shapes: 2, connectors: 1 }),
        notChangedSays('chat.drawio'),
      ])
    } finally {
      await chat.close()
      await chatServer.close()
    }
  })

  it('a call without the key answers as it did', async () => {
    const answer = await call('create_diagram', { name: 'Plain', layers: ['Top', 'Ground'], ops: [{ op: 'addShape', kind: 'box', label: 'One' }] })
    const lines = answer.text.split('\n')
    expect(lines[0]).toBe('Created "plain" ("Plain"): 2 layers, 1 shape, 0 connectors.')
    expect(lines[1]).toBe(`Not opened yet: open_in_browser opens it for the user, or give them this address: ${running.url}/?doc=plain`)
    expect(lines[2]).toBe('')
    expect(answer.text).not.toMatch(/draw\.io|was not changed/)
  })

  it('writes the values of the placeholders of a label, as the app shows them', async () => {
    await written('values.drawio', drawn(FILLED.shape))
    const answer = await call('create_diagram', { name: 'Values', fromDrawio: { path: 'values.drawio' } })
    expect(answer.isError, answer.text).toBeFalsy()
    expect((await call('get_diagram', { id: 'values', format: 'json' })).text).toContain(JSON.stringify(FILLED.label))
  })
})

describe('create_diagram with "fromDrawio": what is refused, each in one fixed sentence, and nothing is made', () => {
  it('"layers" and "ops" beside the key, each by its name, before a file is looked at', async () => {
    expect(await refusal({ name: 'Both', layers: ['Top'], fromDrawio: { path: 'nothing/here.drawio' } })).toBe(FROM_DRAWIO.alone('layers'))
    expect(await refusal({ name: 'Both', ops: [], fromDrawio: { path: 'nothing/here.drawio' } })).toBe(FROM_DRAWIO.alone('ops'))
    expect(await refusal({ name: 'Both', ops: [], layers: ['Top'], fromDrawio: { path: 'nothing/here.txt' } })).toBe(FROM_DRAWIO.alone('layers'))
    expect(FROM_DRAWIO.alone('layers')).toContain('"layers" does not go with it')
  })

  it('a path that ends in .xml: a draw.io file is read, and another XML file is no draw.io diagram, in the one sentence of the reader', async () => {
    await written('plan.xml', TWO_BOXES)
    const made = await call('create_diagram', { name: 'From XML', fromDrawio: { path: 'plan.xml' } })
    expect(made.isError, made.text).toBeFalsy()
    expect(made.text.split('\n').slice(2)).toEqual(['', readSays('plan.xml', { pages: 1, shapes: 2, connectors: 1 }), notChangedSays('plan.xml')])
    await written('settings.xml', '<settings><server><id>central</id></server></settings>')
    expect(await refusal({ name: 'Other', fromDrawio: { path: 'settings.xml' } })).toBe(refusedSays('settings.xml', { kind: 'notDrawio' }, 'made'))
  })

  it('a path with another ending, whether a file stands there or not', async () => {
    await written('plan.txt', TWO_BOXES)
    await written('plan.drawio.svg', TWO_BOXES)
    await written('.drawio', TWO_BOXES)
    await written('kept/.drawio', TWO_BOXES)
    for (const other of ['plan.txt', 'plan.drawio.svg', '.drawio', 'kept/.drawio', 'kept/.xml', 'nothing.txt', 'plan.json', '.xml', 'plan', 'plan.drawio.', 'plan.drawio/', '.dio', '.env', '/etc/passwd']) {
      expect(await refusal({ name: 'Other', fromDrawio: { path: other } }), other).toBe(FROM_DRAWIO.ending)
    }
    // Before the disk is asked: also where the workspace is no folder of this computer.
    await expect(drawioSource('/no/such/workspace', 'plan.txt')).rejects.toThrow(FROM_DRAWIO.ending)
  })

  it('a relative path where the workspace is no folder on this computer; a whole path is read', async () => {
    const where = await written('elsewhere/plan.drawio', TWO_BOXES)
    const here = await backend.connect()
    const connect = vi.spyOn(backend, 'connect').mockResolvedValue({ ...here, workspace: path.join(dir, 'on-another-computer') })
    try {
      const refused = await call('create_diagram', { name: 'Elsewhere', fromDrawio: { path: 'elsewhere/plan.drawio' } })
      expect(refused.isError).toBe(true)
      expect(refused.text).toBe(IMPORT_NEEDS_WHOLE_PATH)
      const whole = await call('create_diagram', { name: 'Elsewhere', fromDrawio: { path: where } })
      expect(whole.isError, whole.text).toBeFalsy()
    } finally {
      connect.mockRestore()
    }
  })

  it('nothing at the path, and a folder: the sentences of a path of a trace, with the path as it was given', async () => {
    await mkdir(path.join(dir, 'folder.drawio'), { recursive: true })
    expect(await refusal({ name: 'None', fromDrawio: { path: 'nothing/here.drawio' } })).toBe(IMPORT_WORDS.noFile('nothing/here.drawio'))
    expect(await refusal({ name: 'None', fromDrawio: { path: 'folder.drawio' } })).toBe(IMPORT_WORDS.folder('folder.drawio'))
  })

  it('the size of a file is asked before it is read: one over the most is refused in the sentence of a file that is too large', async () => {
    const big = await written('big.drawio', TWO_BOXES)
    // A file that says it is one byte over the most and holds next to nothing: only its size is asked.
    await truncate(big, DRAWIO_LIMITS.fileBytes + 1)
    expect(await refusal({ name: 'Big', fromDrawio: { path: 'big.drawio' } })).toBe(refusedSays('big.drawio', { kind: 'tooLarge' }, 'made'))
    // And one that no program could read whole (3 GB, none of it on the disk): were it read first, the answer would be that it cannot be read.
    await truncate(big, 3 * 1024 * 1024 * 1024)
    expect(await refusal({ name: 'Big', fromDrawio: { path: 'big.drawio' } })).toBe(refusedSays('big.drawio', { kind: 'tooLarge' }, 'made'))
    await rm(big)
  })

  it('a file named plan.drawio that holds other text, and one that holds a diagram of the app: it is not a draw.io diagram', async () => {
    await written('other/plan.drawio', 'api_key = TOPSECRETWORD\n')
    expect(await refusal({ name: 'Other text', fromDrawio: { path: 'other/plan.drawio' } })).toBe(refusedSays('plan.drawio', { kind: 'notDrawio' }, 'made'))
    await call('create_diagram', { name: 'Own', ops: [{ op: 'addShape', kind: 'box', label: 'OWNLABELWORD' }] })
    const own = await readFile(path.join(dir, 'own.superglass.json'), 'utf8')
    expect(own).toContain('OWNLABELWORD')
    await written('own/plan.drawio', own)
    const said = await refusal({ name: 'Own again', fromDrawio: { path: 'own/plan.drawio' } })
    expect(said).toBe(refusedSays('plan.drawio', { kind: 'notDrawio' }, 'made'))
    expect(said).toMatch(/is not a draw\.io diagram, so nothing was made\.$/)
  })

  it('a file whose page is in the compressed form is read as its plain form: what was read and that the file was not changed', async () => {
    await written('packed.drawio', file(await packed(page(box('a', 'Alpha', 0, 0), box('b', 'Beta', 300, 0), arrow('c', 'a', 'b')))))
    const answer = await call('create_diagram', { name: 'Unpacked', fromDrawio: { path: 'packed.drawio' } })
    expect(answer.isError, answer.text).toBeFalsy()
    expect(answer.text.split('\n').slice(2)).toEqual(['', readSays('packed.drawio', { pages: 1, shapes: 2, connectors: 1 }), notChangedSays('packed.drawio')])
  })

  it('what the reader refuses is said in its sentence, with the ending of a diagram that was not made: a compressed page that is damaged', async () => {
    await written('packed.drawio', '<mxfile><diagram id="p" name="Page-1">7VhNc5swEP01HN0BBMQ+Jk7aHtqZzOTQ9KjAGjQViJHl2M6vrwQSIMCJ7ThOO9OLvPu0+tp9vEV20Dzf</diagram></mxfile>')
    expect(await refusal({ name: 'Packed', fromDrawio: { path: 'packed.drawio' } })).toBe(refusedSays('packed.drawio', { kind: 'damaged' }, 'made'))
  })

  it('an id that is taken: the words of a diagram that exists, and nothing is made', async () => {
    await written('taken.drawio', TWO_BOXES)
    await call('create_diagram', { name: 'Taken' })
    expect(await refusal({ name: 'Taken again', id: 'taken', fromDrawio: { path: 'taken.drawio' } })).toContain('is in the workspace already')
  })
})

describe('create_diagram with "fromDrawio": no answer and no refusal says a word of the file', () => {
  /** A word that stands nowhere but in one place of the file, with a line break, a control character and a mark that turns the direction of a text inside it. */
  const MARKS = [0x0a, 0x07, 0x202e].map((point) => String.fromCodePoint(point))
  const word = (place: string): string => `ZQ${place}${MARKS.join('')}WORD`
  /** Such a word where the form of the file takes no blank and no mark: the name of an attribute. */
  const bare = (place: string): string => `ZQ${place}WORD`
  const WORDS = /ZQ|WORD/
  const says = (text: string): void => {
    expect(text).not.toMatch(WORDS)
    for (const mark of MARKS.slice(1)) expect(text).not.toContain(mark)
  }
  const cells = [
    cell(`id="${word('IDA')}" value="${word('LABEL')}" style="rounded=1;${word('STYLEKEY')}=${word('STYLE')};" vertex="1" parent="1" ${bare('KEY')}="${word('VALUE')}"`, '<mxGeometry x="0" y="0" width="120" height="60" as="geometry"/>'),
    box('b', word('SECOND'), 200, 0, `shape=mxgraph.${word('ICON')};image=https://${word('ADDRESS')}.example/a.png`),
    arrow('e', word('IDA'), 'b', `${word('EDGESTYLE')}=1`, word('EDGELABEL')),
    `<UserObject label="${word('WRAPPED')}" link="https://${word('LINK')}.example" id="w">${cell('vertex="1" parent="1"', '<mxGeometry x="0" y="200" width="120" height="60" as="geometry"/>')}</UserObject>`,
  ]
  const hostile = `<mxfile host="${word('HOST')}"><diagram id="${word('PAGEID')}" name="${word('PAGE')}"><mxGraphModel ${bare('MODELKEY')}="${word('MODEL')}"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel></diagram><diagram name="${word('SECONDPAGE')}"></diagram></mxfile>`

  it('for a diagram that was made, in every line after the two of a made diagram, also where the name of the file holds such marks', async () => {
    await written(`words${MARKS[2]}.drawio`, hostile)
    const answer = await call('create_diagram', { name: 'Words', fromDrawio: { path: `words${MARKS[2]}.drawio` } })
    expect(answer.isError, answer.text).toBeFalsy()
    says(answer.text)
    expect(answer.text.split('\n').length).toBeGreaterThanOrEqual(5)
    // The labels are in the diagram, as in any diagram: only the answer of the making holds none.
    expect((await call('get_diagram', { id: 'words', format: 'json' })).text).toContain('LABEL')
  })

  it('for every refusal of such a file: another ending, damaged, nothing drawn, the compressed form, no draw.io diagram, too large, a key beside it', async () => {
    const refused: Array<[string, string]> = [
      ['hostile.txt', hostile],
      ['damaged.drawio', hostile.slice(0, hostile.indexOf('</root>'))],
      ['empty.drawio', `<mxfile><diagram name="${word('PAGE')}"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0" value="${word('LAYER')}"/></root></mxGraphModel></diagram></mxfile>`],
      ['packed.drawio', `<mxfile><diagram name="${word('PAGE')}">${word('PACKED')}</diagram></mxfile>`],
      ['none.drawio', `${word('FIRST')} = ${word('SECRET')}\n`],
    ]
    for (const [name, text] of refused) {
      await written(`said/${name}`, text)
      says(await refusal({ name: 'Said', fromDrawio: { path: `said/${name}` } }))
    }
    await truncate(await written('said/large.drawio', hostile), DRAWIO_LIMITS.fileBytes + 1)
    says(await refusal({ name: 'Said', fromDrawio: { path: 'said/large.drawio' } }))
    await rm(path.join(dir, 'said', 'large.drawio'))
    says(await refusal({ name: 'Said', layers: ['Top'], fromDrawio: { path: 'said/damaged.drawio' } }))
  })
})

describe('"fromDrawio" and "asShapes": a page that is drawn as a Sankey with wide connectors', () => {
  /** A quarry whose mill takes 50 and gives 30 and 20, drawn with thick lines that have no head. */
  const thick = (width: number): string => `strokeWidth=${width};endArrow=none`
  const WORKS = drawn(box('a', 'Quarry', 0, 0), box('b', 'Mill', 240, 0), box('c', 'Yard', 480, 0), box('d', 'Tip', 480, 120), arrow('e1', 'a', 'b', thick(50)), arrow('e2', 'b', 'c', thick(30)), arrow('e3', 'b', 'd', thick(20)))
  const READ = 'Read “works.drawio”: 1 page, 4 shapes, 3 connectors.'

  it('opens as a Sankey where nothing is asked, and the answer says how to have every page as shapes', async () => {
    await written('works.drawio', WORKS)
    const { lines } = await drawioSource(dir, 'works.drawio', dir)
    expect(lines.slice(0, 3)).toEqual([READ, 'Opened page 1 as a Sankey: 3 bands. Its amounts are the widths as drawn, not figures from a table.', 'To open every page as shapes and connectors instead, send "asShapes": true.'])
  })

  it('opens as shapes and connectors with "asShapes": true, through the tool, and the answer says that the page is drawn as a Sankey', async () => {
    await written('works.drawio', WORKS)
    const answer = await call('create_diagram', { name: 'Works as shapes', fromDrawio: { path: 'works.drawio', asShapes: true } })
    expect(answer.isError ?? false, answer.text).toBe(false)
    expect(answer.text).toContain(`${READ}\nPage 1 is drawn as a Sankey: it was opened as shapes and connectors, as asked.`)
    expect(answer.text).not.toContain('Opened page 1 as a Sankey')
    const { pages } = await drawioSource(dir, 'works.drawio', dir, { asShapes: true })
    expect(pages.map(({ doc }) => [Object.keys(doc.nodes).length, Object.keys(doc.edges).length, Object.keys(doc.sankeys ?? {}).length])).toEqual([[4, 3, 0]])
  })

  it('says the choice in the words of the key', () => {
    expect(FROM_DRAWIO.key).toContain('with "asShapes": true every page opens as shapes and connectors.')
    expect(FROM_DRAWIO.key).toContain('with "asSankey": true it opens as a Sankey. Send one of the two.')
  })

  /** A year of a farm, which ends where it began. */
  const YEAR = drawn(box('a', 'Sow', 0, 0), box('b', 'Reap', 240, 0), box('c', 'Store', 480, 0), arrow('e1', 'a', 'b', thick(10)), arrow('e2', 'b', 'c', thick(10)), arrow('e3', 'c', 'a', thick(9)))

  it('opens a page whose wide connectors lead round in a circle as shapes, and the answer says why and ends with how to ask for the Sankey', async () => {
    await written('year.drawio', YEAR)
    const { lines } = await drawioSource(dir, 'year.drawio', dir)
    expect(lines.slice(1, 3)).toEqual(['Page 1 opened as shapes and connectors, not as a Sankey: its wide connectors lead round in a circle.', 'To open pages drawn with wide connectors as Sankeys instead, send "asSankey": true.'])
  })

  it('says nothing of a Sankey of a page whose wide connectors are far from even at a shape, and opens it as one with "asSankey": true', async () => {
    // A trunk of routers with a switch hung on one: the router takes in 8 and gives out 13.
    await written('trunk.drawio', drawn(...[box('a', 'Edge', 0, 0), box('b', 'Core', 240, 0), box('c', 'Hall', 480, 0), box('d', 'Switch', 240, 120), arrow('e1', 'a', 'b', thick(8)), arrow('e2', 'b', 'c', thick(8)), arrow('e3', 'b', 'd', thick(5))]))
    const { lines } = await drawioSource(dir, 'trunk.drawio', dir)
    expect(lines.join(' ')).not.toContain('Sankey')
    const asked = await drawioSource(dir, 'trunk.drawio', dir, { asSankey: true })
    expect(asked.lines[1]).toBe('Opened page 1 as a Sankey: 3 bands. Its amounts are the widths as drawn, not figures from a table.')
    expect(asked.pages.map(({ doc }) => Object.keys(doc.sankeys ?? {}).length)).toEqual([1])
  })

  it('opens that page as a Sankey with "asSankey": true, through the tool, and refuses both choices at once before the file is read', async () => {
    await written('year.drawio', YEAR)
    const answer = await call('create_diagram', { name: 'Year as a Sankey', fromDrawio: { path: 'year.drawio', asSankey: true } })
    expect(answer.isError ?? false, answer.text).toBe(false)
    expect(answer.text).toContain('Opened page 1 as a Sankey: 3 bands.')
    const { pages } = await drawioSource(dir, 'year.drawio', dir, { asSankey: true })
    expect(pages.map(({ doc }) => [Object.keys(doc.nodes).length, Object.keys(doc.edges).length, Object.keys(doc.sankeys ?? {}).length])).toEqual([[3, 3, 1]])
    for (const key of ['fromDrawio', 'fromFile']) {
      const both = await call('create_diagram', { name: 'Both', [key]: { path: 'none.drawio', asSankey: true, asShapes: true } })
      expect([both.isError, both.text]).toEqual([true, '"asShapes" and "asSankey" ask for two readings of one file: give one of them.'])
    }
  })
})

describe('"fromDrawio": a page that draws a Sankey of loose pieces', () => {
  /** A stretch of a filled pipe: an outline whose top and bottom are off, so that it meets the next with no seam. */
  const stretch = (id: string, x: number, label = ''): string => box(id, label, x, 0, 'shape=partialRectangle;top=0;bottom=0;html=1')
  const PIPES = drawn(stretch('p1', 0, 'Quench'), stretch('p2', 120, 'Anneal'), stretch('p3', 240), box('v', 'Slagheap', 400, 0))

  it('opens as the drawing that it is, and the answer of the tool says why it is no Sankey in a sentence that holds no word of the file', async () => {
    await written('pipes.drawio', PIPES)
    const answer = await call('create_diagram', { name: 'Pipes', fromDrawio: { path: 'pipes.drawio' } })
    expect(answer.isError ?? false, answer.text).toBe(false)
    expect(answer.text).toContain('Read “pipes.drawio”: 1 page, 4 shapes, 0 connectors.\nPage 1 is a drawing of a Sankey made of loose pieces. It holds no amounts, so it opened as a drawing.\n')
    const { lines } = await drawioSource(dir, 'pipes.drawio', dir)
    for (const word of ['Quench', 'Anneal', 'Slagheap']) expect(lines.join(' ')).not.toContain(word)
    expect(lines.join(' ')).not.toContain('send "as')
  })
})

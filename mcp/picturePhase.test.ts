import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { commandName } from '../cli/host/installed'
import { checkReport } from '../src/api/check'
import { headersSaying } from '../src/api/wire.mjs'
import { createDocument, createNode } from '../src/model/defaults'
import { phasesFixture } from '../src/model/phasesFixture'
import type { ArchDocument } from '../src/model/types'
import { NAME, TECH } from '../src/name.mjs'
import { PHASE_WAY } from '../server/pictureNames'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * The two picture tools take "phase": the picture or the file is of the drawing as of that phase, and the answer
 * says which phase it is of. The server here is a stand-in on 127.0.0.1 that answers as a server does: of a
 * build that knows the option, which says the name of the phase in a header, or of a build from before the
 * option, which says nothing of it. It holds three drawings: one in three phases of which the later take
 * something away, one whose one phase only adds, and one with no phases.
 */

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

/** A drawing whose phases only add: its second phase brings a shape in, and nothing leaves or changes. */
function onlyAdds(): ArchDocument {
  const doc = createDocument('Grows')
  doc.phases = [
    { id: 'p_now', name: 'Now' },
    { id: 'p_next', name: 'Next' },
  ]
  doc.nodes.n_a = createNode({ id: 'n_a', layerId: doc.layers[0].id, label: 'A' })
  doc.nodes.n_b = { ...createNode({ id: 'n_b', layerId: doc.layers[0].id, label: 'B' }), phase: 'p_next' }
  return doc
}

/** A drawing with these phases and nothing else. */
function withPhases(phases: ArchDocument['phases']): ArchDocument {
  return { ...createDocument('Phases'), phases }
}

/** Three everyday names in Hebrew letters: no letter of them is one that a folded word keeps. */
const HEBREW = [
  [0x5d4, 0x5d9, 0x5d5, 0x5dd],
  [0x5e4, 0x5d9, 0x5d9, 0x5dc, 0x5d5, 0x5d8],
  [0x5d4, 0x5e8, 0x5d7, 0x5d1, 0x5d4],
].map((points) => String.fromCodePoint(...points))

const DRAWINGS: Record<string, ArchDocument> = {
  ticket: phasesFixture(),
  grows: onlyAdds(),
  plain: createDocument('Plain'),
  script: withPhases(HEBREW.map((name, index) => ({ id: `p_${index + 1}`, name }))),
  ids: withPhases([
    { id: 'a.b', name: 'First' },
    { id: 'a:b', name: 'Second' },
    { id: 'a-b', name: 'Third' },
    { id: 'p_dots', name: '..' },
  ]),
  road: withPhases([{ id: 'Pilot', name: 'First' }]),
  'road-g1': withPhases([{ id: 'p2', name: 'Second' }]),
  'road-Pilot': createDocument('Road, the pilot'),
}

let server: Server
let address: string
let place: string
let backend: Backend
let client: Client
let tools: ReturnType<typeof createMcpServer>
/** Whether the stand-in is of a build that knows "phase". */
let knows = true
/** What the stand-in says in the header of the phase whatever was asked, as written; null: what a server of the build says. */
let header: string | null = null
/** What else the stand-in says with a picture; null: nothing. */
let told: string | null = null
/** The options of every export that the stand-in was asked for, in order. */
const asked: Array<Record<string, unknown>> = []

beforeAll(async () => {
  place = await mkdtemp(path.join(tmpdir(), 'mcp-picture-phase-'))
  server = createServer((req, res) => {
    const sent: Buffer[] = []
    req.on('data', (part: Buffer) => sent.push(part))
    req.on('end', () => {
      const json = (body: unknown): void => void res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
      const [, , , id, rest] = (req.url ?? '').split('?')[0].split('/')
      if (id === undefined) return json({ ok: true, name: TECH.healthName.read[0], api: 1, workspace: place, diagrams: 3, app: true })
      const document = DRAWINGS[id]
      if (rest === undefined) return json({ id, revision: 1, document, warnings: [] })
      if (rest === 'check') return json({ id, revision: 1, ...checkReport(document) })
      const { options } = JSON.parse(Buffer.concat(sent).toString('utf8')) as { options: Record<string, unknown> }
      asked.push(options)
      // The server says the phase by its name, whatever word found it.
      const mark = header !== null ? headersSaying({ phase: header }) : knows && options.phase !== undefined ? headersSaying({ phase: 'Pilot' }) : {}
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="plan.png"', ...mark, ...(told === null ? {} : headersSaying({ said: encodeURIComponent(told) })) }).end('a picture')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  backend = new Backend({ server: address, env: {} })
  tools = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'test', version: '1.0.0' })
  await Promise.all([tools.connect(serverSide), client.connect(clientSide)])
})

beforeEach(() => {
  knows = true
  header = null
  told = null
  asked.length = 0
})

afterAll(async () => {
  await client.close()
  await tools.close()
  await backend.close()
  await new Promise((closed) => (server.close(closed), server.closeAllConnections()))
  await rm(place, { recursive: true, force: true })
})

/** What a tool answers about a drawing, with its words on their own. */
async function call(name: string, args: Record<string, unknown>, id = 'ticket'): Promise<Answer & { text: string }> {
  const result = (await client.callTool({ name, arguments: { id, ...args } })) as Answer
  return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** The sentence of a server that does not say it took the option, with the option as a tool names it. */
const older = (word: string): string =>
  `The ${NAME.display} server at ${address} runs an older build than this command and does not know ${word}: stop it and start it again (${commandName()} stop --server ${address}, then ${commandName()} serve --background with the port and the folder it was started with).`

const OF_ALL_PHASES = 'This picture is of all phases at once: what a later phase takes away is still in it, and what a later phase changes is as it starts. Say "phase" for the picture of one.'

describe('what a server says with a picture', () => {
  it('is handed on by screenshot_diagram where words are too small to read, and the rest is said in words of its own', async () => {
    const small = 'The words of 9 connectors are too small to read in this picture (about 5 px high): { "op": "setSettings", "connectorFontSize": 31 } makes them 11 px.'
    told = `Two stored pictures are not here. ${small}`
    const { text } = await call('screenshot_diagram', {})
    expect(text.split('\n').at(-1)).toBe(small)
    expect(text).not.toContain('Two stored pictures')
  })

  it('is handed on where names of shapes are too small to read, before the words of connectors', async () => {
    const names = 'The name of 1 shape is too small to read in this picture (about 5 px high): "Oven". A picture of 3600 x 2300 px makes them 11 px.'
    const words = (inParts: string): string => `The words of 2 connectors are too small to read in this picture (about 3 px high): take the picture in parts (${inParts}).`
    const answered = async (small: string): Promise<string | undefined> => {
      told = `Two stored pictures are not here. ${small}`
      return (await call('screenshot_diagram', {})).text.split('\n').at(-1)
    }
    expect(await answered(names)).toBe(names)
    const again = (inParts: string): string => `In this picture at least 2 names are under 11 px: they are drawn again beside their shapes, wider than them. Among them: "Oven", "Till". Take the picture in parts (${inParts}) or shorten the names.`
    expect(await answered(again('"options.shapes" or "options.layer"'))).toBe(again('"shapes" or "layer"'))
    // The two options are named as this tool takes them.
    expect(await answered(`${names} ${words('"options.shapes" or "options.layer"')}`)).toBe(`${names} ${words('"shapes" or "layer"')}`)
  })
})

describe('screenshot_diagram with "phase"', () => {
  it('asks for the drawing as of the phase and says under the picture which phase it is of, by the name that the server says', async () => {
    const answer = await call('screenshot_diagram', { phase: 'p_pilot' })
    expect(answer.isError).toBeFalsy()
    expect(asked).toHaveLength(1)
    expect(asked[0].phase).toBe('p_pilot')
    expect(answer.content.filter((block) => block.type === 'image')).toHaveLength(1)
    expect(answer.text.split('\n')[1]).toBe('This picture is of the drawing as of “Pilot”.')
    expect(answer.text).not.toContain('all phases at once')
  })

  it('goes with a diagram inside, a layer, a close-up and a camera, each handed on beside it', async () => {
    await call('screenshot_diagram', { phase: 'Pilot', diagram: 'g_reviewer_agent', view: '2d' })
    await call('screenshot_diagram', { phase: 'Pilot', only: ['Review'], camera: 'top' })
    expect(asked.map((options) => options.phase)).toEqual(['Pilot', 'Pilot'])
    expect(asked[0]).toMatchObject({ diagram: 'g_reviewer_agent', mode: '2d' })
    expect(asked[1]).toMatchObject({ only: ['Review'], view: 'top' })
  })

  it('sends nothing of it where it was not asked', async () => {
    await call('screenshot_diagram', {})
    expect(asked[0]).not.toHaveProperty('phase')
  })

  it('under a picture asked with no phase, of a drawing whose phases take something away, one line says that it is of all phases at once', async () => {
    const lines = (await call('screenshot_diagram', {})).text.split('\n')
    expect(lines[1]).toBe(OF_ALL_PHASES)
    expect(lines.filter((line) => line.includes('phase'))).toHaveLength(1)
  })

  it.each(['grows', 'plain'])('the drawing "%s", whose phases take nothing away, gets no such line', async (id) => {
    expect((await call('screenshot_diagram', {}, id)).text).not.toMatch(/phase/i)
  })

  it('a picture of a run says nothing of the phases: a run has its own word for them', async () => {
    expect((await call('screenshot_diagram', { scenario: 's_ticket' })).text).not.toContain(OF_ALL_PHASES)
  })

  it('refuses the picture of a server that does not say the phase, in one sentence that names the server and the field, and hands no picture', async () => {
    knows = false
    const answer = await call('screenshot_diagram', { phase: 'Pilot' })
    expect(asked).toHaveLength(1)
    expect(answer.isError).toBe(true)
    expect(answer.text).toBe(older('"phase"'))
    expect(answer.content.some((block) => block.type === 'image')).toBe(false)
  })

  it('a frame of a film takes no phase: it is refused before the server is asked', async () => {
    const answer = await call('screenshot_diagram', { movie: 'Launch film', second: 1, phase: 'Pilot' })
    expect(answer.isError).toBe(true)
    expect(answer.text).toBe('A picture of a movie\'s film is of the film as it is told: leave "phase" out ("width" and "height" may stay).')
    expect(asked).toHaveLength(0)
  })

  it.each([[''], [5], [['Pilot']], ['x'.repeat(201)]])('%j is no word of a phase: the server is not asked', async (phase) => {
    expect((await call('screenshot_diagram', { phase })).isError).toBe(true)
    expect(asked).toHaveLength(0)
  })
})

describe('export_diagram with "phase" in its options', () => {
  it('writes the file of a server that says the phase, and says under "Wrote ..." which phase the file is of', async () => {
    const answer = await call('export_diagram', { format: 'png', path: 'known.png', options: { phase: 'p_pilot' } })
    expect(answer.isError).toBeFalsy()
    expect(asked[0].phase).toBe('p_pilot')
    expect(await readFile(path.join(place, 'known.png'), 'utf8')).toBe('a picture')
    const lines = answer.text.split('\n')
    expect(lines[0]).toMatch(/^Wrote /)
    expect(lines[1]).toBe('This file is of the drawing as of “Pilot”.')
  })

  /** The name of the file that the tool wrote, as its answer says it. */
  const written = async (options: Record<string, unknown> | undefined, id = 'ticket'): Promise<string> => {
    const answer = await call('export_diagram', { format: 'png', ...(options === undefined ? {} : { options }) }, id)
    expect(answer.isError, answer.text).toBeFalsy()
    const name = path.basename(/^Wrote (.+) \(png, /.exec(answer.text)?.[1] ?? '')
    expect(existsSync(path.join(place, 'exports', name)), name).toBe(true)
    return name
  }

  it('a file that the tool names itself carries, behind the id of the drawing, the id of the phase and a mark of the two', async () => {
    expect(await written({ phase: 'Pilot' })).toBe('ticket-p_pilot-65519755.png')
    expect(await written({ phase: 'p_scale', diagram: 'g_reviewer_agent' })).toBe('ticket-g_reviewer_agent-p_scale-94e356bf.png')
    expect(await written(undefined)).toBe('ticket.png')
  })

  it('one phase has one file, by whatever word it was asked', async () => {
    const names = [await written({ phase: 'p_pilot' }), await written({ phase: 'Pilot' }), await written({ phase: ' PILOT ' })]
    expect(new Set(names).size).toBe(1)
  })

  it('no two phases and no two drawings share a file: names in another script, ids and words that fold alike, a drawing named as another with its phase', async () => {
    const slashed = `a${String.fromCodePoint(0x2f)}b`
    const names = [
      ...(await Promise.all(HEBREW.map((name) => written({ phase: name }, 'script')))),
      await written({ phase: 'a.b' }, 'ids'),
      await written({ phase: 'a:b' }, 'ids'),
      await written({ phase: 'a-b' }, 'ids'),
      await written({ phase: '..' }, 'ids'),
      // Words that name no phase of the drawing: the stand-in takes any word, as a server that is not this build may.
      await written({ phase: 'a b' }, 'ids'),
      await written({ phase: slashed }, 'ids'),
      await written({ phase: 'Pilot' }, 'road'),
      await written(undefined, 'road-Pilot'),
      await written({ phase: 'p2' }, 'road-g1'),
      await written({ phase: 'p2', diagram: 'g1' }, 'road'),
    ]
    expect(new Set(names).size, names.join(' ')).toBe(names.length)
    for (const name of names) expect(name).toMatch(/^[A-Za-z0-9_.-]+$/)
    expect(names.slice(0, 3).map((name) => name.slice(0, -13))).toEqual(['script-p_1', 'script-p_2', 'script-p_3'])
    expect(names[6]).toMatch(/^ids-p_dots-[0-9a-f]{8}\.png$/)
  })

  it('refuses the file of a server that does not say the phase, in one sentence that names the server and the field, and writes no file', async () => {
    knows = false
    const answer = await call('export_diagram', { format: 'png', path: 'older.png', options: { phase: 'Pilot' } })
    expect(asked).toHaveLength(1)
    expect(answer.isError).toBe(true)
    expect(answer.text).toBe(older('"options.phase"'))
    expect(existsSync(path.join(place, 'older.png'))).toBe(false)
  })

  it('a file asked without it is written from either server, with no word of a phase', async () => {
    knows = false
    const answer = await call('export_diagram', { format: 'png', path: 'whole.png' })
    expect(answer.isError).toBeFalsy()
    expect(answer.text).not.toContain('as of')
    expect(await readFile(path.join(place, 'whole.png'), 'utf8')).toBe('a picture')
  })
})

describe.each(['%', '%E0%A4%A', '%ED%A0%80'])('a server whose header of the phase does not decode (%s)', (undecodable) => {
  beforeEach(() => {
    header = undecodable
  })

  it('a picture and a file asked with a phase are refused in the sentence for a server that did not take it: no picture, no file', async () => {
    const picture = await call('screenshot_diagram', { phase: 'Pilot' })
    expect(picture.isError).toBe(true)
    expect(picture.text).toBe(older('"phase"'))
    expect(picture.content.some((block) => block.type === 'image')).toBe(false)
    const file = await call('export_diagram', { format: 'png', path: 'undecoded.png', options: { phase: 'Pilot' } })
    expect(file.isError).toBe(true)
    expect(file.text).toBe(older('"options.phase"'))
    expect(existsSync(path.join(place, 'undecoded.png'))).toBe(false)
  })

  it('a picture and a file asked without a phase are handed on, with no word of a phase', async () => {
    const picture = await call('screenshot_diagram', {}, 'grows')
    expect(picture.isError).toBeFalsy()
    expect(picture.content.some((block) => block.type === 'image')).toBe(true)
    expect(picture.text).not.toContain('as of')
    const file = await call('export_diagram', { format: 'png', path: 'decoded-none.png' })
    expect(file.isError).toBeFalsy()
    expect(file.text).not.toContain('as of')
    expect(await readFile(path.join(place, 'decoded-none.png'), 'utf8')).toBe('a picture')
  })
})

describe('a server that says a phase of its own choosing', () => {
  it('to a caller who asked none: neither tool says a phase, and a picture says what it says of the phases without one', async () => {
    header = 'Injected'
    const grows = await call('screenshot_diagram', {}, 'grows')
    expect(grows.isError).toBeFalsy()
    expect(grows.text).not.toContain('Injected')
    expect(grows.text).not.toContain('as of')
    expect((await call('screenshot_diagram', {})).text.split('\n')[1]).toMatch(/^This picture is of all phases at once: /)
    const file = await call('export_diagram', { format: 'png', path: 'unasked.png' })
    expect(file.isError).toBeFalsy()
    expect(file.text.split('\n')).toHaveLength(1)
  })

  it('a name longer than a phase can have is cut in the line of both tools', async () => {
    header = 'n'.repeat(2000)
    const cut = `as of “${'n'.repeat(60)}…”.`
    expect((await call('screenshot_diagram', { phase: 'Pilot' })).text.split('\n')[1]).toBe(`This picture is of the drawing ${cut}`)
    expect((await call('export_diagram', { format: 'png', path: 'long.png', options: { phase: 'Pilot' } })).text.split('\n')[1]).toBe(`This file is of the drawing ${cut}`)
  })
})

describe('the two tools say what "phase" does', () => {
  it('in the one sentence that the server has for it', async () => {
    const { tools: listed } = await client.listTools()
    const properties = (name: string): Record<string, { description?: string; properties?: Record<string, { description?: string }> }> =>
      listed.find((tool) => tool.name === name)?.inputSchema.properties as never
    expect(properties('screenshot_diagram').phase.description).toBe(PHASE_WAY)
    expect(properties('export_diagram').options.properties?.phase.description).toBe(PHASE_WAY)
  })
})

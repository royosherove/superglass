import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { ArchClient } from '../cli/client'
import { cardSaid } from '../cli/commands/files'
import type { Io } from '../cli/io'
import { run } from '../cli/run'
import { CHAT_TOOLS } from '../server/agent/harnesses'
import { storedFiles } from '../server/files'
import { modelOutsideWords, modelStandsWords, notAddedWords } from '../src/drop/modelWords'
import { box, drawn } from '../src/drawio/testing/file'
import { sha256 } from '../src/files/sha256'
import { readOf } from '../src/solid/model/answerHeld'
import type { ModelRead, ModelRefusal } from '../src/solid/model/index'
import { answerTo } from '../src/solid/model/jobs'
import { ball, binaryStl, cube } from '../src/solid/model/testing/figures'
import { Backend } from './backend'
import { CHAT_EDITS } from './chat'
import { createMcpServer, drawioSource, fileSource, importSource, MODEL } from './server'
import { closeThreeDoors, DIAGRAM, documentIn, freshWorkspace } from './threeDoors'

/**
 * "model" of add_shapes: an agent stands the file of a 3D model in a drawing with the tool that it has. The file
 * is read here, only from the workspace folder; the drawing keeps the small form that the reader made, never the
 * file as it came, and one art shape stands by it. The answer says what `superglass files add --diagram` says.
 */

const FORM_TYPE = 'application/octet-stream' as const
/** The letters of the description of add_shapes before the sentence of "model": for an agent outside, and as the chat is handed it. */
const BEFORE = { outside: 1124, chat: 1080 }

/** A made-up model: a cube of twelve triangles, as a binary STL. A wider one lies outside every workspace. */
let gate: Buffer
let far: Buffer
let gateRead: Extract<ModelRead, { ok: true }>
let gateSolid: { triangles: number; box: number[]; plain?: true }

const stlOf = async (corners: ArrayLike<number>): Promise<Buffer> => Buffer.from(await binaryStl(corners).arrayBuffer())

/** The reader as the thread runs it, in this realm. */
const readHere = async (bytes: Uint8Array): Promise<ModelRead> => readOf(await answerTo({ n: 0, ask: 'read', file: new Blob([bytes as Uint8Array<ArrayBuffer>]) }), 0)
const refuses = (why: ModelRefusal) => async (): Promise<ModelRead> => ({ ok: false, why })

/** What the tool handed its reader, in the order of its calls. */
const handed: Uint8Array[] = []

/** The files that the tool opened to read, in their order: each asking of the disk to open one. */
const opened = vi.hoisted(() => [] as string[])

vi.mock('../cli/files', async (importOriginal) => {
  const real = await importOriginal<typeof import('../cli/files')>()
  const openPlain: typeof real.openPlain = (file) => {
    opened.push(file)
    return real.openPlain(file)
  }
  return { ...real, openPlain }
})

interface Said {
  ok: boolean
  text: string
}

/** Calls of add_shapes on the diagram of a workspace folder, through one MCP server whose reader is `reader`. */
async function withTool<T>(dir: string, ask: (add: (args: Record<string, unknown>) => Promise<Said>) => Promise<T>, reader: (bytes: Uint8Array) => Promise<ModelRead> = readHere): Promise<T> {
  const backend = new Backend({ dir, port: 0, env: {} })
  const readModel = (bytes: Uint8Array): Promise<ModelRead> => {
    handed.push(bytes)
    return reader(bytes)
  }
  const server = createMcpServer(backend, { launch: () => true, readModel })
  const client = new Client({ name: 'model-at-path', version: '1.0.0' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  try {
    return await ask(async (args) => {
      const answer = (await client.callTool({ name: 'add_shapes', arguments: { id: DIAGRAM, ...args } })) as { isError?: boolean; content: Array<{ text?: string }> }
      return { ok: answer.isError !== true, text: answer.content.map((block) => block.text ?? '').join('\n') }
    })
  } finally {
    await client.close()
    await server.close()
    await backend.close()
  }
}

/** One call with one reader. */
const added = (dir: string, args: Record<string, unknown>, reader?: (bytes: Uint8Array) => Promise<ModelRead>): Promise<Said> => withTool(dir, (add) => add(args), reader)

/** The hashes of the store and the bytes of the drawing: what a refusal leaves as it was. */
const kept = async (dir: string): Promise<{ store: string[]; drawing: string }> => ({
  store: (await storedFiles(dir)).map((file) => file.hash).sort(),
  drawing: await readFile(path.join(dir, `${DIAGRAM}.superglass.json`), 'utf8'),
})

/** A fresh workspace with the model at models/gate.stl, and beside the workspace a folder `far` that is outside it. */
async function yard(): Promise<{ dir: string; outside: string }> {
  const dir = await freshWorkspace()
  const outside = path.join(dir, '..', 'far')
  await mkdir(path.join(dir, 'models'))
  await mkdir(outside)
  await writeFile(path.join(dir, 'models', 'gate.stl'), gate)
  await writeFile(path.join(outside, 'gate.stl'), far)
  return { dir, outside }
}

/** The shapes of a drawing that were not in it before. */
async function newShapes(dir: string, before: string): Promise<Array<Record<string, any>>> {
  const was = Object.keys((JSON.parse(before) as { nodes: object }).nodes)
  return Object.entries((await documentIn(dir)).nodes).flatMap(([id, node]) => (was.includes(id) ? [] : [node as Record<string, any>]))
}

const formOf = (read: Extract<ModelRead, { ok: true }>, name: string) => ({ hash: sha256(read.stored), bytes: read.stored.length, type: FORM_TYPE, name })

beforeAll(async () => {
  gate = await stlOf(cube())
  far = await stlOf(cube().map((along, place) => (place % 3 === 0 ? 2 * along : along)))
  const read = await readHere(gate)
  if (!read.ok) throw new Error('the made-up model is not read')
  gateRead = read
  gateSolid = { triangles: read.triangles, box: read.box, ...(read.plain ? { plain: true as const } : {}) }
})

beforeEach(() => {
  handed.length = 0
  opened.length = 0
})

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(closeThreeDoors)

describe('add_shapes with "model" on one shape', () => {
  it.each(['a relative path', 'its whole path'])('stands the model by %s: the answer says the kept form, that it stands, then what the tool answers; the store holds the form and not the file', async (how) => {
    const { dir } = await yard()
    const before = await kept(dir)
    const said = await added(dir, { shapes: [{ model: { path: how === 'a relative path' ? 'models/gate.stl' : path.join(dir, 'models', 'gate.stl') } }] })
    expect(said.ok, said.text).toBe(true)
    const form = formOf(gateRead, 'gate.stl.solid')
    expect(said.text.split('\n').slice(0, 4)).toEqual([...cardSaid({ ...form, known: false }).split('\n'), modelStandsWords(12, 12), expect.stringMatching(/^1\. .*\("Gate"\)$/)])
    const now = await documentIn(dir)
    expect(await newShapes(dir, before.drawing)).toMatchObject([{ kind: 'art', label: 'Gate' }])
    expect(Object.values(now.files ?? {})).toEqual([{ ...form, solid: gateSolid }])
    expect((await kept(dir)).store).toEqual([form.hash])
    expect(form.hash).not.toBe(sha256(gate))
    expect(handed.map((bytes) => [bytes.byteLength, bytes.buffer.byteLength])).toEqual([[gate.length, gate.length]])
  })

  it('leaves the shape and the form that the command leaves of the same file in a twin workspace, and says the same sentence', async () => {
    const [tool, command] = [await yard(), await yard()]
    const before = (await kept(tool.dir)).drawing
    const said = await added(tool.dir, { shapes: [{ model: { path: 'models/gate.stl' } }] })
    const out: string[] = []
    const io: Io = { out: (text) => out.push(text), err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: command.dir, home: command.outside, readModel: readHere }
    expect(await run(['files', 'add', path.join(command.dir, 'models', 'gate.stl'), '--diagram', DIAGRAM, '--dir', command.dir], io)).toBe(0)
    expect(await newShapes(tool.dir, before)).toEqual(await newShapes(command.dir, before))
    expect((await documentIn(tool.dir)).files).toEqual((await documentIn(command.dir)).files)
    expect((await kept(tool.dir)).store).toEqual((await kept(command.dir)).store)
    expect(out.join('\n').split('\n').slice(0, 3)).toEqual(said.text.split('\n').slice(0, 3))
  })

  it('names the shape by the label that was sent and keeps every other key of it', async () => {
    const { dir } = await yard()
    const before = (await kept(dir)).drawing
    const said = await added(dir, { shapes: [{ model: { path: 'models/gate.stl' }, kind: 'art', label: 'North gate', id: 'gate', position: { x: 400, z: 400 }, size: { height: 90 } }] })
    expect(said.ok, said.text).toBe(true)
    expect(await newShapes(dir, before)).toMatchObject([{ id: 'gate', kind: 'art', label: 'North gate', position: { x: 400, z: 400 }, size: { height: 90 } }])
  })

  it('adds three shapes in their order where the second is the model, and tidies the drawing with "layout"', async () => {
    const { dir } = await yard()
    const before = (await kept(dir)).drawing
    const said = await added(dir, { shapes: [{ concept: 'service', label: 'Weighbridge' }, { model: { path: 'models/gate.stl' } }, { concept: 'database', label: 'Ledger' }], layout: true })
    expect(said.ok, said.text).toBe(true)
    expect((await newShapes(dir, before)).map((shape) => shape.label)).toEqual(['Weighbridge', 'Gate', 'Ledger'])
    expect(said.text.split('\n').slice(3, 7)).toEqual([expect.stringContaining('("Weighbridge")'), expect.stringContaining('("Gate")'), expect.stringContaining('("Ledger")'), expect.stringMatching(/^4\. /)])
  })

  it('sends the server neither the path nor the key: the form alone goes to the store, under the name of the file', async () => {
    const { dir } = await yard()
    const ops = vi.spyOn(ArchClient.prototype, 'applyOps')
    const bytes = vi.spyOn(ArchClient.prototype, 'sendBytes')
    expect((await added(dir, { shapes: [{ model: { path: path.join(dir, 'models', 'gate.stl') } }] })).ok).toBe(true)
    const sent = JSON.stringify(ops.mock.calls.map((call) => call[1]))
    expect([sent.includes('"model"'), sent.includes('"path"'), sent.includes('models'), sent.includes(path.basename(path.dirname(dir)))]).toEqual([false, false, false, false])
    expect(bytes.mock.calls.map(([address, body]) => [address, sha256(body)])).toEqual([['/api/files?name=gate.stl.solid', sha256(gateRead.stored)]])
  })

  it('reads one model at a time where two calls come at once, and answers both', async () => {
    const { dir } = await yard()
    await writeFile(path.join(dir, 'models', 'mast.stl'), await stlOf(ball(6, 4)))
    const alive = { now: 0, most: 0 }
    const counted = async (bytes: Uint8Array): Promise<ModelRead> => {
      alive.most = Math.max(alive.most, (alive.now += 1))
      await new Promise((resolve) => setImmediate(resolve))
      const read = await readHere(bytes)
      alive.now -= 1
      return read
    }
    const said = await withTool(dir, (add) => Promise.all(['gate', 'mast'].map((name) => add({ shapes: [{ model: { path: `models/${name}.stl` } }] }))), counted)
    expect(said.map((one) => one.ok)).toEqual([true, true])
    expect([handed.length, alive.most]).toEqual([2, 1])
  })

  it('lets four calls wait for the reader and refuses each further one at once: of twenty calls at once one reads, four wait with no file opened, fifteen are refused', async () => {
    const { dir } = await yard()
    const before = await kept(dir)
    const CALLS = 20
    const gates = { handedFirst: (): void => {}, refusedAll: (): void => {}, go: (): void => {} }
    const [handedFirst, refusedAll, go] = (['handedFirst', 'refusedAll', 'go'] as const).map((gate) => new Promise<void>((resolve) => (gates[gate] = resolve)))
    // A row that ends red lets the held reader go, so that nothing of it waits on.
    onTestFinished(() => gates.go())
    const alive = { now: 0, most: 0 }
    const heldUntilGo = async (bytes: Uint8Array): Promise<ModelRead> => {
      alive.most = Math.max(alive.most, (alive.now += 1))
      gates.handedFirst()
      await go
      const read = await readHere(bytes)
      alive.now -= 1
      return read
    }
    let answered = 0
    const said = await withTool(dir, async (add) => {
      const calls = Array.from({ length: CALLS }, () => add({ shapes: [{ model: { path: 'models/gate.stl' } }] }).then((one) => ((answered += 1) === CALLS - 5 && gates.refusedAll(), one)))
      await Promise.all([handedFirst, refusedAll])
      // One call reads; the four that wait have opened nothing and were handed nothing; the store is as it was.
      expect([answered, handed.length, opened.length]).toEqual([CALLS - 5, 1, 1])
      expect(await kept(dir)).toEqual(before)
      gates.go()
      return [...(await Promise.all(calls)), await add({ shapes: [{ model: { path: 'models/gate.stl' } }] })]
    }, heldUntilGo)
    expect(said.filter((one) => one.ok)).toHaveLength(5 + 1)
    expect(said.filter((one) => !one.ok).map((one) => one.text)).toEqual(Array.from({ length: CALLS - 5 }, () => MODEL.busy))
    expect([handed.length, opened.length, alive.most]).toEqual([6, 6, 1])
    expect(MODEL.busy.length).toBeLessThanOrEqual(160)
  })

  it('writes no line break, no escape of a terminal and no mark that turns the text of a file name raw, in the answer or in a refusal', async () => {
    const { dir, outside } = await yard()
    const [lineBreak, escape, turn] = [10, 27, 0x202e].map((code) => String.fromCharCode(code))
    const name = `hook${lineBreak}up${escape}[31m${turn}.stl`
    await writeFile(path.join(dir, 'models', name), gate)
    await writeFile(path.join(outside, name), far)
    const said = [await added(dir, { shapes: [{ model: { path: `models/${name}` } }] }), await added(dir, { shapes: [{ model: { path: `models/${name}` } }] }, refuses('empty')), await added(dir, { shapes: [{ model: { path: path.join(outside, name) } }] })]
    expect(said.map((one) => one.ok)).toEqual([true, false, false])
    for (const { text } of said) expect([text.includes(escape), text.includes(turn), text.includes(`hook${lineBreak}`)]).toEqual([false, false, false])
  })
})

describe('add_shapes with "model" that is refused: no shape of the call is added and nothing is stored', () => {
  /** A call that is refused in this sentence, with the reader handed nothing, the store and the drawing as before. */
  async function refusedIn(dir: string, shapes: unknown[], sentence: string | RegExp, reader?: (bytes: Uint8Array) => Promise<ModelRead>, readerAsked = 0): Promise<string> {
    const before = await kept(dir)
    handed.length = 0
    const said = await added(dir, { shapes }, reader)
    expect(said.ok, said.text).toBe(false)
    if (typeof sentence === 'string') expect(said.text).toBe(sentence)
    else expect(said.text).toMatch(sentence)
    expect(handed).toHaveLength(readerAsked)
    expect(await kept(dir)).toEqual(before)
    return said.text
  }

  it('refuses a file outside the workspace folder: by its whole path, by dots that climb, and by a link in the folder to a model, to a text, to a file named as a key and to a folder outside', async () => {
    const { dir, outside } = await yard()
    await writeFile(path.join(outside, 'notes.txt'), 'words that no row may read')
    await writeFile(path.join(outside, 'id_ed25519'), 'a file that is named as a key is named')
    for (const [name, leads] of [['linked.stl', 'gate.stl'], ['text.stl', 'notes.txt'], ['key.stl', 'id_ed25519']]) await symlink(path.join(outside, leads), path.join(dir, 'models', name))
    await symlink(outside, path.join(dir, 'models', 'out'))
    for (const wanted of [path.join(outside, 'gate.stl'), '../far/gate.stl', 'models/../../far/gate.stl', 'models/linked.stl', 'models/text.stl', 'models/key.stl', 'models/out/gate.stl']) {
      await refusedIn(dir, [{ concept: 'service', label: 'Weighbridge' }, { model: { path: wanted } }], modelOutsideWords(path.basename(wanted), dir))
    }
  })

  it('refuses a text and a picture that end as an STL in one sentence', async () => {
    const { dir } = await yard()
    await writeFile(path.join(dir, 'models', 'words.stl'), 'a line of words and no model')
    await writeFile(path.join(dir, 'models', 'photo.stl'), new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 9]))
    await refusedIn(dir, [{ model: { path: 'models/words.stl' } }], /^“words\.stl” was not added as a 3D model\. [^\n]+: nothing was added\.$/, readHere, 1)
    await refusedIn(dir, [{ model: { path: 'models/photo.stl' } }], notAddedWords('photo.stl', 'failed'))
  })

  it('says the sentences of the command for what the reader refuses: a cut STL, a glTF without its file of bytes, the clock and no script', async () => {
    const { dir } = await yard()
    await writeFile(path.join(dir, 'models', 'cut.stl'), gate.subarray(0, gate.length - 7))
    await writeFile(path.join(dir, 'models', 'arm.gltf'), JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'arm.bin', byteLength: 36 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }] }))
    await refusedIn(dir, [{ model: { path: 'models/cut.stl' } }], notAddedWords('cut.stl', 'cut-short'), readHere, 1)
    await refusedIn(dir, [{ model: { path: 'models/arm.gltf' } }], /^“arm\.gltf” was not added as a 3D model\. [^\n]+: nothing was added\.$/, readHere, 1)
    await refusedIn(dir, [{ model: { path: 'models/gate.stl' } }], notAddedWords('gate.stl', 'too-slow'), refuses('too-slow'), 1)
    await refusedIn(dir, [{ model: { path: 'models/gate.stl' } }], notAddedWords('gate.stl', 'failed'), refuses('no-worker'), 1)
  })

  it('refuses a key beside "model" that says what a shape is made of, by its name, and a second model in one call, before the disk is asked', async () => {
    const { dir } = await yard()
    const model = { path: 'models/gate.stl' }
    for (const [key, sent] of Object.entries({ concept: 'service', parts: {}, file: { hash: 'a' }, image: 'data:,', artSvg: '<svg/>', kind: 'box' })) await refusedIn(dir, [{ label: 'Ledger', concept: 'database' }, { model, [key]: sent }], MODEL.beside(key))
    await refusedIn(dir, [{ model }, { concept: 'service' }, { model }], MODEL.second)
  })

  it('refuses a diagram that is not there as ever, with the reader not asked', async () => {
    const { dir } = await yard()
    const before = await kept(dir)
    const said = await withTool(dir, async (add) => [await add({ id: 'no-such-yard', shapes: [{ model: { path: 'models/gate.stl' } }] }), await add({ id: 'no-such-yard', shapes: [{ concept: 'service' }] })])
    expect(said.map((one) => one.ok)).toEqual([false, false])
    expect(said[0].text).toBe(said[1].text)
    expect(handed).toHaveLength(0)
    expect(await kept(dir)).toEqual(before)
  })

  it('asks the operations dry before the store: a diagram inside, a layer and a zone that are not there and an unknown concept refuse the call as they refuse it without a model, and the store has no new file', async () => {
    const { dir } = await yard()
    const before = await kept(dir)
    const model = { model: { path: 'models/gate.stl' } }
    const calls: Array<{ shapes: Array<Record<string, unknown>>; diagram?: string }> = [
      { shapes: [model], diagram: 'none-inside' },
      { shapes: [model, { concept: 'service', layer: 'No such floor' }] },
      { shapes: [{ ...model, in: 'No such bay' }] },
      { shapes: [{ concept: 'no-such-concept' }, model] },
    ]
    for (const call of calls) {
      const plain = { ...call, shapes: call.shapes.map(({ model: left, ...rest }) => (left === undefined ? rest : { ...rest, concept: 'service' })) }
      const [withModel, without] = await withTool(dir, async (add) => [await add(call), await add(plain)])
      expect([withModel.ok, without.ok], withModel.text).toEqual([false, false])
      expect(withModel.text).toBe(without.text)
      expect(await kept(dir)).toEqual(before)
    }
    expect(handed).toHaveLength(calls.length)
  })
})

describe('the words of "model" as an agent is handed them', () => {
  /** The tool as a client is handed it: for an agent outside, or as the chat is. */
  async function toolHanded(chat: boolean): Promise<{ description: string; key: string }> {
    const backend = new Backend({ dir: await freshWorkspace(), port: 0, env: {} })
    const server = createMcpServer(backend, { launch: () => true, ...(chat ? { chat: CHAT_TOOLS } : {}) })
    const client = new Client({ name: 'model-at-path', version: '1.0.0' })
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverSide), client.connect(clientSide)])
    try {
      const tool = (await client.listTools()).tools.find((one) => one.name === 'add_shapes')
      const shapes = tool?.inputSchema.properties?.shapes as { items: { properties: { model: { description: string } } } }
      return { description: tool?.description ?? '', key: shapes.items.properties.model.description }
    } finally {
      await client.close()
      await server.close()
      await backend.close()
    }
  }

  it('lengthens the description of add_shapes by one sentence of 180 letters at the most, laid before its last, which the chat is handed without', async () => {
    const [outside, chat] = [await toolHanded(false), await toolHanded(true)]
    const last = CHAT_EDITS.find((edit) => edit.tool === 'add_shapes')?.sentence ?? ''
    expect(MODEL.tool.length).toBeLessThanOrEqual(180)
    expect([outside.description.length, chat.description.length]).toEqual([BEFORE.outside + MODEL.tool.length, BEFORE.chat + MODEL.tool.length])
    expect(outside.description.endsWith(MODEL.tool + last)).toBe(true)
    expect(chat.description.endsWith(MODEL.tool)).toBe(true)
  })

  it('says the key in 500 letters at the most: what it is, the seven forms, where the file must lie, what the drawing keeps, one a call', async () => {
    const { key } = await toolHanded(false)
    expect(key).toBe(MODEL.key)
    expect(key.length).toBeLessThanOrEqual(500)
    for (const said of ['STL, 3MF, PLY, AMF, GLB, glTF, OBJ', 'in the workspace folder or in a folder inside it', 'a small form of the model and not the file', 'One shape of a call']) expect(key).toContain(said)
  })

  it('is quoted by docs/mcp.md where the page says how many calls wait for the reader', async () => {
    const page = (await readFile(new URL('../docs/mcp.md', import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    expect(page).toContain(`at once ("${MODEL.busy}")`)
  })

  it('keeps every new sentence, and the sentence of a file outside a folder with a name of 200 letters, within what a tool says back', () => {
    const longest = Math.max(MODEL.ending.length, MODEL.second.length, MODEL.notHere.length, MODEL.busy.length, MODEL.beside('artSvg').length, modelOutsideWords('gate.stl', `/srv/${'a'.repeat(200)}`).length)
    expect(longest).toBeLessThanOrEqual(3000)
  })
})

describe('the files that the other tools read at a path, which have no folder to lie in', () => {
  it('are read by a whole path outside the workspace folder as before: "fromFile", "fromDrawio" and "import"', async () => {
    const { dir, outside } = await yard()
    await writeFile(path.join(outside, 'plan.drawio'), drawn(box('a', 'Alpha', 0, 0)))
    await writeFile(path.join(outside, 'run.json'), '{"held":1}')
    const read = 'Read “plan.drawio”: 1 page, 1 shape, 0 connectors.'
    expect((await fileSource(dir, path.join(outside, 'plan.drawio'))).lines[0]).toBe(read)
    expect((await drawioSource(dir, path.join(outside, 'plan.drawio'))).lines[0]).toBe(read)
    expect((await importSource(dir, { path: path.join(outside, 'run.json') })).text).toBe('{"held":1}')
  })
})

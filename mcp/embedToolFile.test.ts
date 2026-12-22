import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { bytes as sizeOf } from '../cli/format'
import { LONGEST_ID } from '../src/api/fields'
import { BLOCK_CONTRACT, VIEWER_ADDRESS } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_BOUND } from '../src/embed/block/blockForm'
import { blockPage } from '../src/embed/block/blockPage'
import { BLOCK_SAID } from '../src/embed/block/blockSaid'
import { HOSTILE } from '../src/embed/block/blockTestkit'
import { SCRIPT_LINE } from '../src/embed/block/makeBlock'
import { embedSaid as ofTheExportWindow } from '../src/export/dialog/embed/embedSaid'
import { createDocument, createNode } from '../src/model/defaults'
import { keepFolder, keptListed } from '../src/model/factoryFolder'
import type { ArchDocument } from '../src/model/types'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { FIRST_RUN_SAMPLE, loadSample, SAMPLES } from '../src/samples/index'
import { Backend } from './backend'
import { createMcpServer, EXPORT_NOT_THROUGH_A_LINK_AT_EXPORTS } from './server'

/*
 * embed_diagram and the one file it writes: a block that is longer than an answer holds is written, as the whole
 * page of the Export window, where export_diagram writes its files and by its rules. A shorter block writes
 * nothing, and a drawing that gets no block gets no file.
 */

/** The most letters of a block that an answer hands out. */
const MOST = 40_000

interface Answered {
  isError: boolean
  blocks: string[]
}

/** These rows hold the answer of a published viewer: what the tool says while it is not has its rows in embedTool.test.ts. */
vi.mock('./embedTool', async (original) => {
  const real = await original<typeof import('./embedTool')>()
  const registerEmbedTool: typeof real.registerEmbedTool = (server, given) => real.registerEmbedTool(server, given, true)
  return { ...real, registerEmbedTool }
})

/** A workspace folder of a row's own with the app's server and an MCP client on it. */
interface Workspace {
  dir: string
  backend: Backend
  /** The folder where a file is written that was given no path. */
  exports: string
  embed: (args: Record<string, unknown>) => Promise<Answered>
  /** Lays a drawing into the workspace as a person's own server takes one. */
  laid: (id: string, doc: ArchDocument) => Promise<void>
  /** The drawing as the workspace holds it, with what the Export window says of it. */
  inTheWindow: (id: string) => Promise<{ name: string; block: string; length: number }>
  revision: (id: string) => Promise<number>
  /** The tools as the server lists them. */
  listed: () => ReturnType<Client['listTools']>
}

const closing: Array<() => Promise<void>> = []

async function opened(): Promise<Workspace> {
  const dir = await mkdtemp(path.join(tmpdir(), 'mcp-embed-file-'))
  const backend = new Backend({ dir, port: 0, env: {} })
  const server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'embed-file-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  closing.push(async () => {
    await client.close()
    await server.close()
    await backend.close()
    await rm(dir, { recursive: true, force: true })
  })
  return {
    dir,
    backend,
    exports: path.join(dir, 'exports'),
    embed: async (args) => {
      const result = (await client.callTool({ name: 'embed_diagram', arguments: args })) as { isError?: boolean; content: Array<{ text?: string }> }
      return { isError: result.isError === true, blocks: result.content.map((block) => block.text ?? '') }
    },
    laid: async (id, doc) => {
      await backend.call((app) => app.create({ id, document: JSON.parse(serializeDocument(doc)) }))
    },
    inTheWindow: async (id) => {
      const { doc } = parseDocument((await backend.call((app) => app.get(id))).document)
      const said = ofTheExportWindow(doc)
      if ('refused' in said) throw new Error(said.refused)
      return { name: doc.name, block: said.block, length: said.length }
    },
    revision: async (id) => (await backend.call((app) => app.get(id))).revision,
    listed: () => client.listTools(),
  }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

afterAll(async () => {
  for (const close of closing) await close()
})

/** A made-up drawing whose shapes (five, unless said) have labels of so many letters together, under a name. */
function quay(name: string, together: number, shapes = 5): ArchDocument {
  const doc = createDocument(name)
  for (let index = 0; index < shapes; index++) doc.nodes[`berth_${index}`] = { ...createNode({ id: `berth_${index}`, kind: 'box', layerId: doc.layers[0].id, x: index * 4 }), label: 'k'.repeat(Math.floor(together / shapes) + (index < together % shapes ? 1 : 0)) }
  return doc
}

/** A drawing whose block is longer than an answer holds. */
const long = (name: string): ArchDocument => quay(name, MOST + 2_000)

/** Every file under a folder by its path, with the hash of its bytes. */
function filesUnder(folder: string): Record<string, string> {
  if (!existsSync(folder)) return {}
  const paths = (readdirSync(folder, { recursive: true }) as string[]).map((name) => path.join(folder, name)).filter((file) => statSync(file).isFile())
  return Object.fromEntries(paths.sort().map((file) => [path.relative(folder, file), createHash('sha256').update(readFileSync(file)).digest('hex')]))
}

/** The lines of a written page at which the facts say the block stands. */
function cutOut(file: string, [first, last]: [number, number]): string {
  return readFileSync(file, 'utf8').split('\n').slice(first - 1, last).join('\n')
}

const noLetterOfTheBlock = (blocks: readonly string[]): void => {
  expect(blocks.join('\n').split('<div')).toHaveLength(1)
  expect(blocks.join('\n')).not.toContain('kkkk')
}

describe('embed_diagram in the list of tools, now that it writes', () => {
  it('is no longer marked as reading only, and export_diagram alone of the two is marked as replacing a file', async () => {
    const { tools } = await (await opened()).listed()
    const marks = (name: string): unknown => tools.find((tool) => tool.name === name)?.annotations
    expect(marks('embed_diagram')).toMatchObject({ readOnlyHint: false, destructiveHint: false })
    expect(marks('export_diagram')).toMatchObject({ readOnlyHint: false, destructiveHint: true })
    const description = tools.find((tool) => tool.name === 'embed_diagram')?.description ?? ''
    expect(description).toContain(`A block of more than ${MOST.toLocaleString('en-US')} letters is not in the answer: it is written to a file`)
    expect(description).toContain('The block of a drawing that keeps the files of a factory folder is not handed out and no file is written')
    expect(description).not.toContain('Nothing is written')
  })
})

describe('a block that is longer than an answer holds', () => {
  it('is written to exports/<id>-embed.html as the page of the Export window, and the answer says the path, the facts and no letter of the block', async () => {
    const { exports, embed, laid, inTheWindow } = await opened()
    await laid('long-quay', long('Tide tables'))
    const { isError, blocks } = await embed({ id: 'long-quay' })
    const { name, block, length } = await inTheWindow('long-quay')
    const file = path.join(exports, 'long-quay-embed.html')
    const page = blockPage(name, block)
    expect(block.length).toBeGreaterThan(MOST)
    expect([isError, blocks.length]).toEqual([false, 2])
    expect(readFileSync(file, 'utf8')).toBe(page)
    expect(blocks[0]).toBe(
      `The block that shows "long-quay" in a web page has ${block.length.toLocaleString('en-US')} letters (5 shapes), and an answer here holds a block of 40,000 letters at the most, so it is in a file. ` +
        `Wrote ${file} (html, ${sizeOf(Buffer.byteLength(page))}): a whole web page with the block as its lines 10 and 11. Open it in a browser to see the diagram, or copy those two lines into another page.`,
    )
    expect(blocks[1]).not.toContain('\n')
    expect(JSON.parse(blocks[1])).toEqual({ contract: BLOCK_CONTRACT, script: VIEWER_ADDRESS, head: SCRIPT_LINE, bytes: length, most: BLOCK_BOUND, shapes: 5, options: {}, file, blockLines: [10, 11] })
    expect(cutOut(file, [10, 11])).toBe(block)
    noLetterOfTheBlock(blocks)
  })

  it('writes that one file and nothing else, changes no drawing, and writes the same file again at a second call', async () => {
    const { dir, embed, laid, revision } = await opened()
    await laid('long-quay', long('Tide tables'))
    const state = async (): Promise<{ revision: number; files: Record<string, string> }> => ({ revision: await revision('long-quay'), files: filesUnder(dir) })
    const before = await state()
    expect((await embed({ id: 'long-quay' })).isError).toBe(false)
    const after = await state()
    const written = path.join('exports', 'long-quay-embed.html')
    expect(Object.keys(after.files).filter((file) => !(file in before.files))).toEqual([written])
    expect({ revision: after.revision, files: { ...after.files, [written]: undefined } }).toEqual({ revision: before.revision, files: { ...before.files, [written]: undefined } })
    expect((await embed({ id: 'long-quay' })).isError).toBe(false)
    expect(await state()).toEqual(after)
  })

  it('writes the page with the options that were asked in its block', async () => {
    const { exports, embed, laid } = await opened()
    await laid('long-quay', long('Tide tables'))
    const { blocks } = await embed({ id: 'long-quay', view: '2d', height: 480 })
    expect(JSON.parse(blocks[1])).toMatchObject({ options: { view: '2d', height: 480 } })
    expect(cutOut(path.join(exports, 'long-quay-embed.html'), [10, 11])).toContain('"height":480')
  })

  it('replaces a plain file that stands at its name, as export_diagram replaces the file of an export', async () => {
    const { exports, embed, laid, inTheWindow } = await opened()
    await laid('long-quay', long('Tide tables'))
    await mkdir(exports)
    await writeFile(path.join(exports, 'long-quay-embed.html'), 'an older page')
    expect((await embed({ id: 'long-quay' })).isError).toBe(false)
    const { name, block } = await inTheWindow('long-quay')
    expect(readFileSync(path.join(exports, 'long-quay-embed.html'), 'utf8')).toBe(blockPage(name, block))
  })

  it('a block of exactly the bound is in the answer and no file is written', async () => {
    const { dir, exports, embed, laid, inTheWindow } = await opened()
    await laid('probe', quay('Tide tables', 10_000))
    const bare = (await inTheWindow('probe')).block.length - 10_000
    await laid('at-the-bound', quay('Tide tables', MOST - bare))
    const before = filesUnder(dir)
    const { isError, blocks } = await embed({ id: 'at-the-bound' })
    expect([isError, blocks.length, blocks[1].length]).toEqual([false, 3, MOST])
    expect(Object.keys(JSON.parse(blocks[2]))).not.toContain('file')
    expect([existsSync(exports), filesUnder(dir)]).toEqual([false, before])
  })
})

describe('the examples of the app, those for testing among them', () => {
  it('each gets its block in the answer or in a file that holds it to the byte, but for one that keeps files or is past what a block may be', { timeout: 240_000 }, async () => {
    const { exports, embed, laid, inTheWindow } = await opened()
    const examples = SAMPLES.map((sample) => sample.id)
    const met = { inTheAnswer: [] as string[], inAFile: [] as string[], none: [] as string[] }
    for (const id of examples) {
      const doc = loadSample(id)
      if (doc === null) throw new Error(`no example ${id}`)
      await laid(id, doc)
      const { isError, blocks } = await embed({ id })
      const window = ofTheExportWindow(doc)
      if ('refused' in window || keptListed(doc).length > 0) {
        expect(blocks.length, id).toBeLessThan(3)
        met.none.push(id)
        continue
      }
      const { name, block } = await inTheWindow(id)
      expect(isError, id).toBe(false)
      if (block.length <= MOST) {
        expect([blocks.length, blocks[1]], id).toEqual([3, block])
        met.inTheAnswer.push(id)
        continue
      }
      const facts = JSON.parse(blocks[1]) as { file: string; blockLines: [number, number] }
      expect([blocks.length, facts.file], id).toEqual([2, path.join(exports, `${id}-embed.html`)])
      expect(readFileSync(facts.file, 'utf8'), id).toBe(blockPage(name, block))
      expect(cutOut(facts.file, facts.blockLines), id).toBe(block)
      expect(blocks.join('\n').split('<div'), id).toHaveLength(1)
      met.inAFile.push(id)
    }
    expect(met.inAFile).toContain(FIRST_RUN_SAMPLE)
    expect(met.inTheAnswer.length).toBeGreaterThan(0)
    expect(readdirSync(exports).sort()).toEqual(met.inAFile.map((id) => `${id}-embed.html`).sort())
  })
})

describe('the name of the file', () => {
  const marks = (...codes: number[]): string => String.fromCodePoint(...codes)
  const SLASH = marks(0x2f)
  const NAMES: ReadonlyArray<readonly [what: string, name: string]> = [
    ['slashes that climb', ['..', '..', 'srv', 'pier', '..'].join(SLASH)],
    ['a whole path', `${SLASH}srv${SLASH}pier${SLASH}index.html`],
    ['backslashes', ['..', '..', 'pier'].join(marks(0x5c))],
    ['dots alone', '..'],
    ['one dot', '.'],
    ['the name of a device', 'CON'],
    ['another device with an ending', 'NUL.html'],
    ['300 letters', 'w'.repeat(300)],
    ['letters of four scripts and a picture letter', `Quai ${marks(0xe9, 0x6e2f, 0x53e3, 0x1f6a2, 0x5e0, 0x5de)}`],
    ...HOSTILE.slice(1, 5),
  ]

  it.each(NAMES.map(([what, name], index) => [what, name, index] as const))('comes from the id of the diagram, whatever the diagram is called: %s', async (_what, called, index) => {
    const { exports, embed, laid, inTheWindow } = await opened()
    const id = `called-${index}`
    await laid(id, long(called))
    const { isError, blocks } = await embed({ id })
    const { name, block } = await inTheWindow(id)
    const file = path.join(exports, `${id}-embed.html`)
    expect([isError, blocks.length, (JSON.parse(blocks[1]) as { file: string }).file]).toEqual([false, 2, file])
    expect(readdirSync(exports)).toEqual([`${id}-embed.html`])
    const page = readFileSync(file, 'utf8')
    expect(page).toBe(blockPage(name, block))
    // The name stands in the page as text: the title and the heading are one element each, and the block follows on its two lines.
    expect(page.split('\n')[5]).toMatch(/^<title>[^<>]*<\/title>$/)
    expect(page.split('\n')[8]).toMatch(/^<h1>[^<>]*<\/h1>$/)
    expect(cutOut(file, [10, 11])).toBe(block)
  })

  it.each(['con', 'nul', 'k'.repeat(LONGEST_ID)])('is the id with -embed.html after it, in exports and nowhere else: the id %s', async (id) => {
    const { dir, exports, embed, laid } = await opened()
    await laid(id, long('Tide tables'))
    const before = filesUnder(dir)
    expect((await embed({ id })).isError).toBe(false)
    expect(Object.keys(filesUnder(dir)).filter((file) => !(file in before))).toEqual([path.join('exports', `${id}-embed.html`)])
    expect(readdirSync(exports)).toEqual([`${id}-embed.html`])
  })
})

describe.skipIf(process.platform === 'win32')('a link where the file would be written', () => {
  const refused = { isError: true, blocks: [EXPORT_NOT_THROUGH_A_LINK_AT_EXPORTS] }

  it('writes nothing where exports is a link to another folder, and that folder holds what it held', async () => {
    const { dir, exports, embed, laid } = await opened()
    await laid('long-quay', long('Tide tables'))
    const other = await mkdtemp(path.join(tmpdir(), 'mcp-embed-file-other-'))
    closing.push(() => rm(other, { recursive: true, force: true }))
    await writeFile(path.join(other, 'theirs.txt'), 'theirs')
    await symlink(other, exports)
    const before = [filesUnder(dir), filesUnder(other)]
    expect(await embed({ id: 'long-quay' })).toEqual(refused)
    expect([filesUnder(dir), filesUnder(other)]).toEqual(before)
    expect(readdirSync(other)).toEqual(['theirs.txt'])
  })

  it('writes nothing where exports is a link that leads nowhere, and nothing is made where it leads', async () => {
    const { dir, exports, embed, laid } = await opened()
    await laid('long-quay', long('Tide tables'))
    const nowhere = path.join(dir, 'no-such-folder')
    await symlink(nowhere, exports)
    expect(await embed({ id: 'long-quay' })).toEqual(refused)
    expect(existsSync(nowhere)).toBe(false)
  })

  it.each([
    ['a file', true],
    ['nothing', false],
  ])('writes nothing where the file in exports is a link to %s, and what it leads to is as it was', async (_what, stands) => {
    const { dir, exports, embed, laid } = await opened()
    await laid('long-quay', long('Tide tables'))
    const theirs = path.join(dir, 'theirs.txt')
    if (stands) await writeFile(theirs, 'theirs')
    await mkdir(exports)
    await symlink(theirs, path.join(exports, 'long-quay-embed.html'))
    expect(await embed({ id: 'long-quay' })).toEqual(refused)
    expect(stands ? readFileSync(theirs, 'utf8') : existsSync(theirs)).toBe(stands ? 'theirs' : false)
  })

  it('writes nothing where a folder stands at the name of the file, and says an error', async () => {
    const { exports, embed, laid } = await opened()
    await laid('long-quay', long('Tide tables'))
    await mkdir(path.join(exports, 'long-quay-embed.html'), { recursive: true })
    const { isError, blocks } = await embed({ id: 'long-quay' })
    expect([isError, blocks.length]).toEqual([true, 1])
    expect(filesUnder(exports)).toEqual({})
    noLetterOfTheBlock(blocks)
  })
})

describe.skipIf(process.platform === 'win32')('where the workspace is no folder on this computer', () => {
  it('the page goes into the folder that the MCP server made for itself in the temporary folder, for this user alone, and the folder of the workspace gets nothing', async () => {
    const { dir, backend, exports, embed, laid, inTheWindow } = await opened()
    await laid('long-quay', long('Tide tables'))
    const { name, block } = await inTheWindow('long-quay')
    const temporary = await mkdtemp(path.join(tmpdir(), 'mcp-embed-file-temporary-'))
    closing.push(() => rm(temporary, { recursive: true, force: true }))
    const here = await backend.connect()
    vi.spyOn(backend, 'connect').mockResolvedValue({ ...here, workspace: path.join(dir, 'on-another-computer') })
    for (const variable of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(variable, temporary)
    const { isError, blocks } = await embed({ id: 'long-quay' })
    expect([isError, blocks.length]).toEqual([false, 2])
    const { file } = JSON.parse(blocks[1]) as { file: string }
    expect(path.relative(temporary, file)).toMatch(/^[a-z]+-exports-[^/]+\/exports\/long-quay-embed\.html$/)
    expect(blocks[0]).toContain(`Wrote ${file} (html, `)
    expect(readFileSync(file, 'utf8')).toBe(blockPage(name, block))
    expect(statSync(path.dirname(path.dirname(file))).mode & 0o077).toBe(0)
    expect([existsSync(exports), readdirSync(temporary)]).toEqual([false, [path.relative(temporary, file).split('/')[0]]])
  })
})

describe('a drawing that gets no block gets no file', () => {
  it('one that keeps the files of a factory folder, however long its block: the answer is as for a short one, and no file is written', async () => {
    const { dir, exports, embed, laid, inTheWindow } = await opened()
    const doc = long('Mill')
    doc.factoryFolder = keepFolder([{ path: 'factory.yaml', bytes: new TextEncoder().encode('name: harbour-mill') }])
    await laid('kept-quay', doc)
    const before = filesUnder(dir)
    const { isError, blocks } = await embed({ id: 'kept-quay' })
    const { block, length } = await inTheWindow('kept-quay')
    expect(block.length).toBeGreaterThan(MOST)
    expect([isError, blocks.length]).toEqual([false, 2])
    expect(blocks[0]).toBe(`"kept-quay" keeps 1 file of a factory folder. Its block (${block.length.toLocaleString('en-US')} letters, 5 shapes) holds what they say, so it is not handed to an agent. The Export window of the app copies it: ${BLOCK_SAID.row}, ${BLOCK_SAID.copyBlock}.`)
    expect(JSON.parse(blocks[1])).toEqual({ contract: BLOCK_CONTRACT, script: VIEWER_ADDRESS, head: SCRIPT_LINE, bytes: length, most: BLOCK_BOUND, shapes: 5, options: {}, keptFiles: 1 })
    expect([existsSync(exports), filesUnder(dir)]).toEqual([false, before])
    expect(blocks.join('\n')).not.toContain('harbour-mill')
    noLetterOfTheBlock(blocks)
  })

  it('one whose block would be longer than a block may be: the refusal of the Export window, and no file is written', { timeout: 60_000 }, async () => {
    const { dir, exports, embed, laid } = await opened()
    await laid('past-a-block', quay('Breakwater', BLOCK_BOUND + 50_000, 215))
    const before = filesUnder(dir)
    const { isError, blocks } = await embed({ id: 'past-a-block' })
    expect([isError, blocks.length]).toEqual([true, 1])
    expect(blocks[0]).toMatch(/^This diagram makes a block of .+, and a block holds .+ at the most\. Export a picture instead\.$/)
    expect([existsSync(exports), filesUnder(dir)]).toEqual([false, before])
  })
})

import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { skillDir } from '../cli/paths'
import { BYTES_MOST } from '../cli/skillFiles'
import { show } from '../src/api/fields'
import { NAME, TECH } from '../src/name.mjs'
import type { Backend } from './backend'
import { createMcpServer } from './server'
import { notInThisCopy, registerSkillPages, skillPageAddress, skillPages } from './skillPages'

/**
 * The pages of the agent skill that the MCP server offers as resources: a closed list of three, each at a fixed
 * address, read from the skill folder of the installation and from nowhere else. Driven by the SDK's own client
 * over an in-memory transport; no row asks a server of the app.
 */

const WRITTEN = `${TECH.mcpKey.written}://`
const addressOf = (file: string): string => skillPageAddress(WRITTEN, file)
const FILES = skillPages().map((page) => page.file)

const clients: Client[] = []
const servers: McpServer[] = []

/** A client of a server, joined in memory. */
async function clientOf(server: McpServer): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'skill-pages-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  clients.push(client)
  servers.push(server)
  return client
}

/** A server that offers the pages alone, read from a folder. */
const pagesAlone = (dir?: string): Promise<Client> => {
  const server = new McpServer({ name: 'pages-alone', version: '1.0.0' })
  registerSkillPages(server, WRITTEN, dir)
  return clientOf(server)
}

/** What a refusal of a request says. */
const refusal = (asked: Promise<unknown>): Promise<string> =>
  asked.then(
    () => 'answered',
    (error: Error) => error.message,
  )

/** How often the whole server asked its backend. */
let asked = 0
let whole: Client
let scratch: string

beforeAll(async () => {
  const backend = {
    call: async () => {
      asked += 1
      throw new Error('No server is asked in this file.')
    },
    close: async () => {},
  } as unknown as Backend
  whole = await clientOf(createMcpServer(backend, { launch: () => true }))
  scratch = await mkdtemp(path.join(tmpdir(), 'mcp-skill-pages-'))
})

afterAll(async () => {
  for (const client of clients) await client.close()
  for (const server of servers) await server.close()
  await rm(scratch, { recursive: true, force: true })
})

describe('the pages of the skill that are resources', () => {
  it('are these three and no other', () => {
    expect(FILES).toEqual(['extend.md', 'extensions.md', 'extend-examples.md'])
  })

  it('are listed as they are registered, each with its address, a title and a sentence, and by no template', async () => {
    const client = await pagesAlone()
    const { resources } = await client.listResources()
    expect(resources).toEqual(skillPages().map(({ file, title, description }) => ({ uri: addressOf(file), name: file, title, description, mimeType: 'text/markdown' })))
    expect((await client.listResourceTemplates()).resourceTemplates).toEqual([])
  })

  it('answer each file of the skill to the letter as Markdown, under every scheme of the declaration, and ask no server', async () => {
    for (const file of FILES) {
      const text = await readFile(path.join(skillDir(), file), 'utf8')
      for (const key of TECH.mcpKey.read) {
        const read = await whole.readResource({ uri: skillPageAddress(`${key}://`, file) })
        expect(read.contents, `${key} ${file}`).toEqual([{ uri: addressOf(file), mimeType: 'text/markdown', text }])
      }
    }
    expect(asked).toBe(0)
  })

  it('are in both pages that name the resources, each by its address', async () => {
    for (const page of ['../docs/mcp.md', `../skills/${TECH.skill.written}/reference.md`]) {
      const text = await readFile(new URL(page, import.meta.url), 'utf8')
      for (const file of FILES) expect(text, `${page} ${file}`).toContain(`\`${addressOf(file)}\``)
    }
  })
})

describe('the pages as an agent with tools alone reads them', () => {
  /** What each page says of who does what. */
  const WHO = 'With no terminal, you explain and offer: the person types the commands.'
  /** A paragraph says that a person types what it shows. */
  const PERSON_TYPES = /\bperson\b[^.]*\b(?:types|to type)\b/
  const pageOf = (file: string): Promise<string> => readFile(path.join(skillDir(), file), 'utf8')
  /** Where the body of a page begins: its first table or its first heading under the title. */
  const body = (page: string): number => Math.min(...['\n|', '\n## '].map((mark) => page.indexOf(mark)).filter((at) => at >= 0))
  /** The addresses of the server that a text names and the server refuses: all but the three pages, the catalogue and a diagram. */
  function refused(text: string): string[] {
    const schemes = TECH.mcpKey.read.map((key) => `${key}://`)
    const answered = schemes.flatMap((scheme) => [`${scheme}catalogue`, ...FILES.map((file) => skillPageAddress(scheme, file))])
    const named = (text.match(new RegExp(`(?:${TECH.mcpKey.read.join('|')})://[^\\s\`"'|)>]*`, 'gi')) ?? []).map((address) => address.replace(/[.,;:]+$/, ''))
    return named.filter((address) => !answered.includes(address) && !schemes.some((scheme) => address.startsWith(`${scheme}diagram/`)))
  }

  it('say in one sentence, before the first table or heading, who does what: the person types the commands', async () => {
    for (const file of FILES) {
      const page = await pageOf(file)
      expect(page, file).toContain(WHO)
      expect(page.indexOf(WHO), file).toBeLessThan(body(page))
    }
  })

  it('say of every line that installs a pack, in its own paragraph, that the person types it', async () => {
    const install = `${NAME.command} pack install`
    const installs = new Map<string, string[]>()
    for (const file of FILES) installs.set(file, (await pageOf(file)).split(/\n\s*\n/).filter((paragraph) => paragraph.includes(install)))
    for (const [file, paragraphs] of installs) for (const paragraph of paragraphs) expect(paragraph, file).toMatch(PERSON_TYPES)
    expect([...installs].filter(([, paragraphs]) => paragraphs.length > 0).map(([file]) => file)).toEqual(['extend.md', 'extend-examples.md'])
  })

  it('are each listed with a sentence that says whose the commands are', () => {
    for (const { file, description } of skillPages()) expect(description, file).toMatch(/ With tools alone, the commands in it are for the person to type\.$/)
  })

  it('name no address that the server refuses, which the reader of addresses finds in a made text', async () => {
    const [first] = FILES
    const made = `Read \`${addressOf('SKILL.md')}\`, ${addressOf(first)}, ${WRITTEN}catalogue, ${WRITTEN}diagram/d1 and (${TECH.mcpKey.read[0]}://skill/reference.md).`
    expect(refused(made)).toEqual([addressOf('SKILL.md'), `${TECH.mcpKey.read[0]}://skill/reference.md`])
    for (const address of refused(made)) expect(await refusal(whole.readResource({ uri: address })), address).toContain('There is no resource at')
    for (const file of FILES) expect(refused(await pageOf(file)), file).toEqual([])
  })
})

describe('an address that is not one of the three', () => {
  const [first] = FILES
  const none = (address: string): string => `MCP error -32602: MCP error -32602: There is no resource at ${show(address)}.`

  it('is answered as an address of nothing: another file of the skill, more behind a page, another spelling', async () => {
    const others = ['SKILL.md', 'LOCAL.md', 'examples/ticket-line.ops.json', `${first}/x`, `${first}/`, `${first}?page=SKILL.md`, `${first}?`, `${first}#x`, first.replace('.', '%2e'), first.toUpperCase(), `/${first}`, `..%2f${first}`, `${first}%00`, '']
    const addresses = [...others.map(addressOf), `${WRITTEN}SKILL/${first}`, `${WRITTEN}skill`, `${WRITTEN}user@skill/${first}`, `${WRITTEN}skill:80/${first}`, `${TECH.mcpKey.written}:/skill/${first}`, `${TECH.mcpKey.written}:skill/${first}`]
    for (const address of addresses) expect(await refusal(whole.readResource({ uri: address })), address).toBe(none(address))
  })

  it('is that page where the library folds the address to it: dots that fold away, however many, and the scheme in capitals', async () => {
    const text = await readFile(path.join(skillDir(), first), 'utf8')
    const folded = [addressOf(`./${first}`), addressOf(`x/../${first}`), addressOf(`%2e/${first}`), addressOf(`../../${first}`), `${WRITTEN.toUpperCase()}skill/${first}`]
    for (const address of folded) expect((await whole.readResource({ uri: address })).contents, address).toEqual([{ uri: addressOf(first), mimeType: 'text/markdown', text }])
  })
})

describe('a page that this copy does not have as a plain file', () => {
  it('is not opened where a link, a folder or a file past the bound stands in its place: reading says that it is not in this copy', async () => {
    const outside = path.join(scratch, 'outside.md')
    await writeFile(outside, '# A file outside the folder of the skill\n')
    const dir = path.join(scratch, 'skill')
    await mkdir(dir)
    const [link, folder, heavy] = FILES
    await symlink(outside, path.join(dir, link))
    await mkdir(path.join(dir, folder))
    await writeFile(path.join(dir, heavy), Buffer.alloc(BYTES_MOST + 1, 35))
    const client = await pagesAlone(dir)
    for (const file of FILES) expect(await refusal(client.readResource({ uri: addressOf(file) })), file).toBe(`MCP error -32603: ${notInThisCopy(file)}`)
    expect(notInThisCopy(link)).toBe('extend.md is not in this copy of Superglass.')
  })

  it('is read as soon as it stands there, up to the bound, and is said the same way where the folder itself is missing', async () => {
    const dir = path.join(scratch, 'whole')
    const [page] = FILES
    const missing = await pagesAlone(dir)
    expect(await refusal(missing.readResource({ uri: addressOf(page) }))).toBe(`MCP error -32603: ${notInThisCopy(page)}`)
    await mkdir(dir)
    const text = `# ${'x'.repeat(BYTES_MOST - 3)}\n`
    await writeFile(path.join(dir, page), text)
    expect((await missing.readResource({ uri: addressOf(page) })).contents).toEqual([{ uri: addressOf(page), mimeType: 'text/markdown', text }])
  })
})

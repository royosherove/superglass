import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../server/app'
import { ADDRESS, bakery, contexts, cut, handed, headingStands, jsonBlocksOf, kindsNamed, lengthAndSteps, SAID_OF_BOUNDS, serverWithBakery, TAKEN } from '../server/testing/scriptOfPage'
import { readScript } from '../src/api/takeScript'
import { FILM_TICKS } from '../src/export/keptRecordingFilm'
import type { TakeScript } from '../src/api/takeScript'
import { videoOf } from '../src/export/testing/videoOfViewport'
import { onOneLine, read } from '../src/testing/pages'
import { Backend } from './backend'
import { createMcpServer } from './server'

/**
 * What docs/mcp.md says of a video made by a script, held against the code: its numbers are read from the
 * code, and the arguments of its example are cut out of the page and handed to the tool, against a server of
 * this file whose browser is a stand-in. No Chromium is started.
 */

vi.mock('playwright-core', async () => (await import('../server/testing/scriptOfPage')).standInBrowser())

const PAGE = read('docs/mcp.md')

/** The row of the tool in the table of tools. */
const ROW = PAGE.split('\n').find((row) => row.startsWith('| `export_diagram` |')) ?? ''

/** The longer words of the tool on a script, with the example. */
const WORDS = cut(PAGE, '\n- **`export_diagram`** makes a video by a script', '\n- **')

/** The arguments of the example. */
const ARGUMENTS = (jsonBlocksOf(WORDS)[0] ?? {}) as { options?: { script?: unknown } }
const script = (): TakeScript => readScript(bakery(), ARGUMENTS.options?.script, { gif: false }) as TakeScript

let root: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'script-page-of-mcp-'))
  running = await serverWithBakery(root)
  backend = new Backend({ server: running.url, env: {}, home: path.join(root, 'home') })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'script-page-of-mcp-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('what docs/mcp.md says of a video made by a script', () => {
  it('names the script in the row of the tool and points to the heading of docs/api.md, which stands', () => {
    expect(ROW).toContain('`script` in the options')
    for (const text of [ROW, WORDS]) expect(text).toContain(`(${ADDRESS})`)
    expect(headingStands()).toBe(true)
  })

  it('says the bounds that it names with the numbers of the code', () => {
    for (const said of [SAID_OF_BOUNDS.seconds, SAID_OF_BOUNDS.gifSeconds, SAID_OF_BOUNDS.text]) expect(WORDS).toContain(said)
  })

  it('names the kinds of view command that a script takes, and no other kind', () => {
    expect(kindsNamed(WORDS)).toEqual(TAKEN)
  })

  it('has an example whose script reads well against its drawing, with the length and the steps that the page says', () => {
    expect(script()).not.toHaveProperty('refused')
    expect(WORDS).toContain(`${lengthAndSteps(script())}.`)
  })

  it('has an example that the tool makes the video of, and the tool says under Wrote the sentence that the page quotes', async () => {
    handed.length = 0
    const answer = (await client.callTool({ name: 'export_diagram', arguments: ARGUMENTS })) as { isError?: boolean; content: Array<{ text?: string }> }
    expect(answer.isError).toBeFalsy()
    expect(handed).toEqual([script()])
    const [wrote, said, ...more] = (answer.content[0].text ?? '').split('\n')
    expect(wrote).toMatch(/^Wrote .*\.mp4 \(mp4, 4 bytes, rendered by the app in headless Chromium\)\.$/)
    expect(WORDS).toContain(`\`${said}\``)
    expect(more).toEqual([])
  })
})

describe('what docs/mcp.md says of the size of a video made by a script', () => {
  it('prints a viewport for a slide with the video that it gives, and the tool takes it beside the script: the page that films has that size', async () => {
    const said = onOneLine(WORDS)
    const [, printed = ''] = said.match(/`"viewport": (\{[^`]*\})`/) ?? []
    const viewport = JSON.parse(printed) as { width: number; height: number }
    expect(said).toContain(`For a video in the size of a slide, ${videoOf(viewport)} pixels, put \`"viewport": ${printed}\` in \`options\` beside \`script\`.`)
    contexts.length = 0
    handed.length = 0
    const answer = (await client.callTool({ name: 'export_diagram', arguments: { ...ARGUMENTS, options: { ...ARGUMENTS.options, viewport } } })) as { isError?: boolean }
    expect(answer.isError).toBeFalsy()
    expect(contexts).toEqual([{ viewport, deviceScaleFactor: 1 }])
    expect(handed).toEqual([script()])
  })
})

describe('what docs/mcp.md says of the film of a kept recording', () => {
  it('names the options of the film in the row of the tool, each of which the tool has a field for', async () => {
    const tool = (await client.listTools()).tools.find(({ name }) => name === 'export_diagram')
    const fields = (tool?.inputSchema.properties as Record<string, { properties?: Record<string, unknown> }> | undefined)?.options?.properties ?? {}
    for (const tick of FILM_TICKS) {
      expect(ROW).toContain(`\`${tick}\` (`)
      expect(fields).toHaveProperty(tick)
    }
    expect(ROW).toMatch(/the film shows what the pointer brought up unless `hover` \([^)]+\) in the options is `false`/)
    expect(ROW).toContain('in the options is `true`, and each of these three is off where it is left out')
  })
})

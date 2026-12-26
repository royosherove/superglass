import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawingBrowserFlags } from '../src/api/drawingBrowserFlags.mjs'
import { variableNames } from '../src/api/variables.mjs'
import { Exporter, ExportError } from './render'
import { bakery, launches } from './testing/scriptOfPage'

vi.mock('playwright-core', async () => (await import('./testing/scriptOfPage')).standInBrowser())

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const APP = 'http://127.0.0.1:4411'
const ONE_STEP = [{ at: 0, actions: [{ type: 'showAll' }] }]
/** The flags of the graphics, as the server hands them on this system. */
const GRAPHICS = [...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars']
/** Both names of the variable that holds the flags of a person. */
const OF_PERSON = variableNames('CHROMIUM_ARGS')
/** The names under which an environment names a proxy. */
const PROXIES = ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY'].flatMap((name) => [name, name.toLowerCase()])

const flagsFor = (address: string): string[] => {
  const made = drawingBrowserFlags(address)
  return 'flags' in made ? made.flags : []
}

/** The folder of a workspace that holds nothing: a film of a script is asked of a server that has one. */
let workspace: string
beforeAll(async () => {
  workspace = await mkdtemp(path.join(tmpdir(), 'drawing-browser-start-'))
})
afterAll(() => rm(workspace, { recursive: true, force: true }))

const exporterFor = (appUrl: () => string): Exporter => new Exporter({ appUrl, files: workspace, thisComputerOnly: true })

/** One film through an exporter of its own for this address; what its browser was started with. */
async function startedFor(address: string): Promise<unknown[]> {
  launches.length = 0
  const exporter = exporterFor(() => address)
  try {
    await exporter.export(bakery(), 'mp4', { what: 'recording', script: ONE_STEP })
  } finally {
    await exporter.close()
  }
  return [...launches]
}

const argsOf = (started: unknown[]): unknown => (started as Array<{ args?: unknown }>).map((one) => one.args)

beforeEach(() => {
  for (const name of [...OF_PERSON, ...PROXIES]) vi.stubEnv(name, undefined)
})
afterEach(() => vi.unstubAllEnvs())

describe('what the browser of an export is started with', () => {
  it('is the flags of the graphics, then those of the one place for the address of the app, where a person set none', async () => {
    expect(argsOf(await startedFor(APP))).toEqual([[...GRAPHICS, ...flagsFor(APP)]])
    expect(flagsFor(APP)).not.toEqual([])
  })

  it.each(OF_PERSON)('keeps the one flag that a person set under %s between the two', async (name) => {
    vi.stubEnv(name, '--use-angle=gl-egl')
    expect(argsOf(await startedFor(APP))).toEqual([[...GRAPHICS, '--use-angle=gl-egl', ...flagsFor(APP)]])
  })

  it.each(OF_PERSON)('keeps the three flags that a person set under %s, cut at every blank, in their order', async (name) => {
    vi.stubEnv(name, '  --use-angle=gl-egl --window-size=640,360\t--host-resolver-rules=MAP_OF_A_PERSON ')
    expect(argsOf(await startedFor(APP))).toEqual([[...GRAPHICS, '--use-angle=gl-egl', '--window-size=640,360', '--host-resolver-rules=MAP_OF_A_PERSON', ...flagsFor(APP)]])
  })

  it.each(['http://localhost:4412', 'http://[::1]:4413', 'http://10.20.30.40:4414'])('lets the host of %s through', async (address) => {
    expect(argsOf(await startedFor(address))).toEqual([[...GRAPHICS, ...flagsFor(address)]])
    expect(flagsFor(address)).not.toEqual(flagsFor(APP))
  })

  it('is the same where the environment names a proxy', async () => {
    for (const name of PROXIES) vi.stubEnv(name, 'http://10.20.30.41:3128')
    expect(argsOf(await startedFor(APP))).toEqual([[...GRAPHICS, ...flagsFor(APP)]])
  })

  it('starts no browser for an address that names no host, says why as an error of the exporter, and draws again for one that does', async () => {
    launches.length = 0
    const addresses = ['http://draw room:4415', APP]
    const exporter = exporterFor(() => addresses[0])
    try {
      const refused = await exporter.export(bakery(), 'mp4', { what: 'recording', script: ONE_STEP }).catch((error: unknown) => error)
      expect(refused).toBeInstanceOf(ExportError)
      expect(refused).toMatchObject({ status: 503, message: (drawingBrowserFlags(addresses[0]) as { refused: string }).refused })
      expect(launches).toEqual([])
      addresses.shift()
      await exporter.export(bakery(), 'mp4', { what: 'recording', script: ONE_STEP })
      expect(argsOf(launches)).toEqual([[...GRAPHICS, ...flagsFor(APP)]])
    } finally {
      await exporter.close()
    }
  })
})

/** The code of the server, the command line and the MCP tools: not their rows and not what only rows read. */
async function ownCode(): Promise<Array<{ file: string; text: string }>> {
  const found: Array<{ file: string; text: string }> = []
  for (const folder of ['server', 'cli', 'mcp']) {
    const entries = await readdir(path.join(ROOT, folder), { recursive: true, withFileTypes: true })
    for (const entry of entries) {
      const file = path.relative(ROOT, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')
      if (!entry.isFile() || !/\.(?:ts|mts|mjs|js)$/.test(file) || file.endsWith('.test.ts') || file.split('/').includes('testing')) continue
      found.push({ file, text: await readFile(path.join(ROOT, file), 'utf8') })
    }
  }
  return found
}

describe('the code of the server, the command line and the MCP tools', () => {
  it('writes no switch of the one place itself', async () => {
    const switches = flagsFor(APP).map((flag) => flag.split('=')[0])
    const words = [...switches, ...switches.map((name) => name.slice(2)), '~NOTFOUND']
    const writes = (await ownCode()).flatMap(({ file, text }) => words.filter((word) => text.includes(word)).map((word) => `${file}: ${word}`))
    expect(switches.length).toBeGreaterThan(1)
    expect(writes).toEqual([])
  })

  it('starts a browser in one place, which reads the one place', async () => {
    const STARTS = /\.(?:launch|launchPersistentContext|launchServer|connectOverCDP|connect)\(\s*\{/
    const code = await ownCode()
    expect(code.length).toBeGreaterThan(100)
    expect(code.filter(({ text }) => STARTS.test(text) && /playwright/.test(text)).map(({ file }) => file)).toEqual(['server/render.ts'])
    const [render] = code.filter(({ file }) => file === 'server/render.ts')
    expect(render.text.match(/chromium\.launch\(/g)).toHaveLength(1)
    expect(render.text).toContain('args: chromiumArgs(forApp.flags)')
    expect(code.filter(({ text }) => text.includes('drawingBrowserFlags')).map(({ file }) => file)).toEqual(['server/render.ts'])
  })
})

describe('SECURITY.md, the row of an export among the programs that the server starts', () => {
  it('names every switch of the one place and says which host that browser finds', async () => {
    const page = await readFile(path.join(ROOT, 'SECURITY.md'), 'utf8')
    const row = page.split('\n').find((line) => line.startsWith('| An export of a picture, a film or a 3D model |')) ?? ''
    const switches = flagsFor(APP).map((flag) => flag.split('=')[0])
    expect(switches.filter((name) => !row.includes(`\`${name}\``))).toEqual([])
    expect(row).toContain('finds the host of this server and no other')
  })
})

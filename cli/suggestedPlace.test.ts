import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/**
 * Every command that an answer names reaches the workspace that the command line named: it carries the --dir or the
 * --server that was typed, and nothing where nothing was. The rows walk the answers of a bakery's workspace.
 */

let root: string
let folder: string
let server: RunningServer

/** Runs one command line. Nothing listens on port 1, so no row finds a server it was not pointed at. */
async function typed(args: readonly string[]): Promise<{ code: number; said: string }> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(text), err: (text) => said.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: path.join(root, 'home') }
  return { code: await run([...args], io), said: said.join('\n') }
}

/** Commands that read no workspace: what they answer is the same everywhere. */
const OF_NO_WORKSPACE = /^(catalogue (--|<)(?!pack <id>)|example (list|show)|[a-z-]+ --help)/

/** The commands that an answer names, each to the end of its line or to the next one. */
const suggestedIn = (said: string): string[] =>
  said.split('\n').flatMap((line) => line.split(`${commandName()} `).slice(1)).filter((command) => /^[a-z]/.test(command) && !OF_NO_WORKSPACE.test(command))

const box = (id: string, x: number): Record<string, unknown> => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x, z: 0 }, size: { width: 120, depth: 80 } })
/** Mill, oven and shop in one row, and a connector from the first to the last that runs through the oven. */
const ROW = [box('mill', 0), box('oven', 220), box('shop', 440), { op: 'connect', id: 'flour', from: 'mill', to: 'shop', routing: 'straight' }]
/** A till and a door in the shop's own colours, so a brand can be taken from them. */
const COUNTER = [...[box('till', 0), box('door', 660)].map((shape) => ({ ...shape, style: { fill: '#4a1d3f' } })), { op: 'setSettings', background: '#f7f1e5' }]

/** Command lines in the order that they are run, on a workspace that begins empty. The number is how many commands their answers name at the least. */
const LINES: ReadonlyArray<[line: string[], least: number]> = [
  [['list'], 1],
  [['new', 'Bakery', '--from-ops', 'row.json'], 1],
  [['new', 'Bakery', '--from-ops', 'row.json'], 1],
  [['new', 'Bakery', '--from-ops', 'other.json', '--replace'], 2],
  [['new', 'Bakery', '--from-ops', 'row.json', '--replace'], 2],
  [['check', 'bakery'], 2],
  [['check', 'bakery', '--in', 'main'], 2],
  [['check', '--all'], 1],
  [['check', 'bakery', '--fix'], 2],
  [['outline', 'kitchen'], 1],
  [['scenarios', 'bakery'], 1],
  [['scenario', 'bakery', 'Morning', '--from', 'morning.json'], 1],
  [['factory', 'bakery'], 0],
  [['apply', 'bakery', 'other.json'], 0],
  [['layout', 'bakery', '--force'], 0],
  [['example', 'copy', 'layered-system'], 1],
  [['example', 'show', 'layered-system'], 1],
  [['pattern', 'make', 'ticket-to-production'], 1],
  [['catalogue', '--search', 'logo'], 1],
  [['catalogue', '--search', 'queue', '--search', 'cache'], 1],
  [['draw-from', 'notes.txt'], 1],
  [['brand', 'from', 'bakery', '--as', 'flour'], 1],
  [['export', 'bakery', '--to-open-factory'], 0],
  [['threats', 'bakery'], 0],
  [['undo', 'bakery'], 0],
]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-place-'))
  folder = path.join(root, 'bakery files')
  await writeFile(path.join(root, 'row.json'), JSON.stringify(ROW))
  await writeFile(path.join(root, 'other.json'), JSON.stringify(COUNTER))
  await writeFile(path.join(root, 'morning.json'), JSON.stringify(['mill -> shop']))
  await writeFile(path.join(root, 'notes.txt'), 'The mill sends flour to the oven, and the oven sends bread to the shop.')
  server = await startServer({ dir: path.join(root, 'served'), port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

/** Runs every line with this place behind it and answers what each named. */
async function walked(place: readonly string[]): Promise<Array<{ line: string; least: number; said: string; named: string[] }>> {
  const all = []
  for (const [line, least] of LINES) {
    const { said } = await typed([...line, ...place])
    all.push({ line: line.join(' '), least, said, named: suggestedIn(said) })
  }
  return all
}

describe('the commands that the answers of a command name', () => {
  it('carry the folder that was typed with --dir', async () => {
    const went = await walked(['--dir', folder])
    expect(went.flatMap(({ line, named }) => named.filter((command) => !command.includes(`--dir "${folder}"`)).map((command) => `${line}: ${command}`))).toEqual([])
    expect(went.filter(({ least, named }) => named.length < least).map(({ line, said }) => `${line}: ${said}`)).toEqual([])
  })

  it('carry the address that was typed with --server', async () => {
    const went = await walked(['--server', server.url])
    expect(went.flatMap(({ line, named }) => named.filter((command) => !command.includes(`--server "${server.url}"`)).map((command) => `${line}: ${command}`))).toEqual([])
  })

  it('name no place where none was typed', async () => {
    const went = await walked([])
    expect(went.flatMap(({ line, named }) => named.filter((command) => /--(dir|server) "/.test(command)).map((command) => `${line}: ${command}`))).toEqual([])
    expect((await typed(['new', 'Mill'])).said).toContain(`To open it in the app, start one: ${commandName()} serve --background`)
  })

  it('name the folder that status was asked of as the one to serve', async () => {
    const { code, said } = await typed(['status', '--dir', folder])
    expect(code).toBe(EXIT.unavailable)
    expect(said).toContain(`Start one with: ${commandName()} serve --dir "${folder}" --background`)
  })

  it('name no folder for a drawing that was given by its path', async () => {
    const file = path.join(root, 'yard.superglass.json')
    await typed(['new', 'Yard', '--file', file, '--from-ops', 'row.json'])
    const named = suggestedIn((await typed(['check', file, '--dir', folder])).said)
    expect(named).toEqual([expect.stringContaining(`factory "${file}"`), expect.stringContaining(`check "${file}" --fix`)])
    expect(named.filter((command) => command.includes('--dir'))).toEqual([])
  })

  it.each(['view', 'live'])('say of %s, which needs the app, how that folder is served and that the command is then sent without --dir', async (command) => {
    const { code, said } = await typed([command, 'bakery', '--dir', folder])
    expect(code).toBe(EXIT.unavailable)
    expect(said).toContain(`Start one with "${commandName()} serve --dir "${folder}" --background"`)
    expect(said).toContain('then try again without --dir')
  })
})

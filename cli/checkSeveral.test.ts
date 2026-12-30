import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { NAME, TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/** `check` over several diagrams of a bakery in one command: the order, what is said of each, and how it ends. */

const NOWHERE = 'http://127.0.0.1:1'

let root: string
/** A workspace with a clean diagram, one with findings on two levels, and one that has something to fix as a factory. */
let dir: string
/** The refusal of an id that no diagram of `dir` has. */
const notThere = (id: string): string => `There is no diagram called "${id}" in the workspace. A "new" that was refused made none. ${commandName()} list --dir "${dir}" names those there are.`
let server: RunningServer

interface Ran {
  code: number
  out: string
  err: string
  json: () => any
}

/** Runs one command line. Nothing listens on port 1, so no row finds a server it was not pointed at. */
async function typed(args: string[], cwd = root): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: () => {},
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

const box = (label: string, x: number, more: Record<string, unknown> = {}) => ({ op: 'addShape', kind: 'roundedBox', label, position: { x, z: 0 }, ...more })

const DRAWINGS: Record<string, unknown[]> = {
  oven: [box('Dough', 0), box('Bread', 400)],
  shop: [
    box('Till', 0),
    box('Counter', 40),
    { op: 'createSubDiagram', shape: 'Till', name: 'Inside Till' },
    box('Coins', 0, { diagram: 'Inside Till' }),
    box('Notes', 40, { diagram: 'Inside Till' }),
  ],
  stack: [{ op: 'addLayer', name: 'Kitchen' }, { op: 'addLayer', name: 'Shop' }, box('Oven', 0, { layer: 'Kitchen' }), box('Window', 0, { layer: 'Shop' })],
  orders: [{ op: 'addShape', concept: 'new-ticket', label: 'Order' }, { op: 'addShape', concept: 'claude-code', label: 'Baker' }, { op: 'addShape', concept: 'claude-code', label: 'Taster' }, { op: 'connect', from: 'Order', to: 'Baker' }, { op: 'layout' }],
}

const fileOf = (folder: string, id: string): string => path.join(folder, `${id}${TECH.drawing.written}`)

async function workspace(name: string, ids: readonly string[]): Promise<string> {
  const folder = path.join(root, name)
  await mkdir(folder, { recursive: true })
  for (const id of ids) {
    const ops = path.join(root, `${id}.ops.json`)
    await writeFile(ops, JSON.stringify(DRAWINGS[id]))
    expect((await typed(['new', id, '--id', id, '--from-ops', ops, '--dir', folder])).code).toBe(EXIT.ok)
  }
  return folder
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-check-several-'))
  dir = await workspace('bakery', ['oven', 'shop', 'orders'])
  server = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

describe('several diagrams in one check', () => {
  it('says each in the order they were named: a clean one in a line, the others with their findings under their id, and counts them at the end', async () => {
    const { code, out, err } = await typed(['check', 'oven', 'shop', '--dir', dir])
    const lines = out.split('\n')
    expect(lines).toEqual([
      'oven: nothing to fix (1 diagram)',
      'shop: 2 things to look at (2 diagrams)',
      expect.stringMatching(/^- "Till" \(n1\) and "Counter" \(n2\) overlap/),
      expect.stringMatching(/^- \[g1\] "Coins" \(n\d\) and "Notes" \(n\d\) overlap/),
      '2 diagrams checked: 1 clean, 1 with 2 things to look at.',
    ])
    expect(err).toBe('')
    expect(code).toBe(EXIT.refused)
  })

  it('says under the count of a diagram how many come from layers over one another, and the operation', async () => {
    const stacked = await workspace('stacked', ['stack'])
    const { out } = await typed(['check', '--all', '--dir', stacked])
    expect(out.split('\n').slice(0, 2)).toEqual(['stack: 1 thing to look at (1 diagram)', 'This one comes from layers that lie over one another in the flat view ("Shop", "Kitchen"). One operation cures it and moves nothing: { "op": "setSettings", "layersApart": true }.'])
  })

  it('goes on past one that is not there, says so in its place and in the last line, and ends with the code of that refusal', async () => {
    const { code, out } = await typed(['check', 'oven', 'mill', 'shop', '--dir', dir])
    const lines = out.split('\n')
    expect(lines[1]).toBe(`mill: not done: ${notThere('mill')}`)
    expect(lines[2]).toBe('shop: 2 things to look at (2 diagrams)')
    expect(lines.at(-1)).toBe('3 diagrams checked: 1 clean, 1 with 2 things to look at, 1 not read (mill).')
    expect(code).toBe(EXIT.notFound)
  })

  it('ends with 0 where all are clean', async () => {
    const { code, out } = await typed(['check', 'oven', 'orders', '--dir', dir])
    expect(out.split('\n').at(-1)).toMatch(/^2 diagrams checked: 2 clean\./)
    expect(code).toBe(EXIT.ok)
  })

  it('counts what is left to fix as a factory in the last line, with the command that lists it, and leaves the exit code alone', async () => {
    const one = await typed(['check', 'orders', '--dir', dir, '--json'])
    const count = one.json().factory.length
    expect(count).toBeGreaterThan(0)
    const { code, out } = await typed(['check', 'orders', 'oven', '--dir', dir])
    expect(out).not.toContain('As a factory, to fix')
    expect(out.split('\n').at(-1)).toBe(`2 diagrams checked: 2 clean. Factory findings, ${count} in 1 diagram: ${commandName()} factory "orders" --dir "${dir}"`)
    expect(code).toBe(EXIT.ok)
  })

  it('under --json is one object: how many, and for each what the check of one answers, with ok', async () => {
    const { code, json, err } = await typed(['check', 'shop', 'mill', 'oven', '--dir', dir, '--json'])
    const [shop, oven] = await Promise.all(['shop', 'oven'].map(async (id) => (await typed(['check', id, '--dir', dir, '--json'])).json()))
    expect(json()).toEqual({
      of: 3,
      done: 2,
      failed: 1,
      results: [{ ...shop, ok: true }, { id: 'mill', ok: false, error: notThere('mill'), exit: EXIT.notFound }, { ...oven, ok: true }],
    })
    expect(err).toBe('')
    expect(code).toBe(EXIT.notFound)
  })

  it('says the same of the diagrams of a running server', async () => {
    const folder = await typed(['check', 'oven', 'mill', 'shop', '--dir', dir])
    const { code, out } = await typed(['check', 'oven', 'mill', 'shop', '--server', server.url])
    // The refusal names the list of the place that was asked.
    expect(out).toBe(folder.out.replace(`--dir "${dir}"`, `--server "${server.url}"`))
    expect(code).toBe(folder.code)
  })

  it('takes files beside ids, names a file as it lies from here, and looks for the workspace once', async () => {
    const here = path.join(root, 'here')
    await mkdir(path.join(here, 'diagrams'), { recursive: true })
    for (const id of ['oven', 'shop']) await copyFile(fileOf(dir, id), fileOf(path.join(here, 'diagrams'), id))
    await copyFile(fileOf(dir, 'oven'), fileOf(here, 'apart'))
    const { out, err } = await typed(['check', `./apart${TECH.drawing.written}`, 'oven', 'shop'], here)
    expect(out.split('\n').slice(0, 3)).toEqual([`apart${TECH.drawing.written}: nothing to fix (1 diagram)`, 'oven: nothing to fix (1 diagram)', 'shop: 2 things to look at (2 diagrams)'])
    expect(err.match(/^Note: /gm)).toHaveLength(1)
  })

  it('finds a diagram by its name, and says one that is not there as it was typed', async () => {
    const { out, code } = await typed(['check', 'Oven', 'Flour mill', '--dir', dir])
    expect(out.split('\n').slice(0, 2)).toEqual(['"Oven": nothing to fix (1 diagram)', `"Flour mill": not done: ${notThere('Flour mill')}`])
    expect(code).toBe(EXIT.notFound)
  })

  it('looks once at one that is named twice', async () => {
    expect((await typed(['check', 'oven', 'oven', '--dir', dir])).out).toBe('oven: nothing to fix (1 diagram)\n1 diagram checked: 1 clean.')
  })

  it('stops where no server answers, with the reason once and how many were not tried', async () => {
    const { code, out, err } = await typed(['check', 'oven', 'shop', 'orders', '--server', NOWHERE])
    expect(err).toMatch(new RegExp(`^${NAME.failure}No ${NAME.display} server is answering at ${NOWHERE} .*\nStopped at oven: 2 not tried\\.$`))
    expect(out).toBe('1 diagram checked: 1 not read (oven). 2 not tried.')
    expect(code).toBe(EXIT.unavailable)
    const json = await typed(['check', 'oven', 'shop', 'orders', '--server', NOWHERE, '--json'])
    expect(json.json()).toEqual({ of: 3, done: 0, failed: 1, notTried: 2, results: [{ id: 'oven', ok: false, error: expect.stringContaining('is answering at'), exit: EXIT.unavailable }] })
    expect(json.err).toBe('')
  })
})

describe('check --all', () => {
  it('looks at every diagram of the workspace in the order of the list, in a folder and at a server', async () => {
    const listed = (await typed(['list', '--dir', dir, '--json'])).json().diagrams.map((one: { id: string }) => one.id)
    for (const where of [['--dir', dir], ['--server', server.url]]) {
      const { json } = await typed(['check', '--all', '--json', ...where])
      expect(json().results.map((one: { id: string }) => one.id)).toEqual(listed)
      expect(json()).toMatchObject({ of: 3, done: 3, failed: 0 })
    }
  })

  it('says of a file that is no diagram that it was not read, and looks at the rest', async () => {
    const folder = await workspace('with a stranger', ['oven', 'shop'])
    await writeFile(fileOf(folder, 'recipe'), 'flour, water, salt')
    const { code, out } = await typed(['check', '--all', '--dir', folder])
    expect(out).toMatch(/^recipe: not done: .+$/m)
    expect(out.split('\n').at(-1)).toBe('3 diagrams checked: 1 clean, 1 with 2 things to look at, 1 not read (recipe).')
    expect(code).toBe(EXIT.refused)
  })

  it('opens each id of the list to the letter, where another is like it or reads as a path', async () => {
    const folder = await workspace('alike', ['oven', 'shop'])
    await copyFile(fileOf(folder, 'shop'), fileOf(folder, 'OVEN'))
    await copyFile(fileOf(folder, 'shop'), fileOf(folder, 'cake.json'))
    const { results } = (await typed(['check', '--all', '--dir', folder, '--json'])).json()
    const found = Object.fromEntries(results.map((one: { id: string; findings: unknown[] }) => [one.id, one.findings.length]))
    expect(found).toEqual({ oven: 0, shop: 2, OVEN: 2, 'cake.json': 2 })
  })

  it('writes an id with a mark that turns the order of a line, or with a line break, in letters alone and on one line', async () => {
    const folder = await workspace('marks', ['oven'])
    const [turned, lineBreak] = [0x202e, 10].map((code) => String.fromCharCode(code))
    await copyFile(fileOf(folder, 'oven'), fileOf(folder, `pie${turned}`))
    expect((await typed(['check', '--all', '--dir', folder])).out.split('\n')).toEqual(['oven: nothing to fix (1 diagram)', '"pie\\u202e": nothing to fix (1 diagram)', '2 diagrams checked: 2 clean.'])
    const missing = (await typed(['check', 'oven', `pie${lineBreak}tart`, '--dir', folder])).out.split('\n')
    expect(missing).toHaveLength(3)
    expect(missing[1]).toMatch(/^"pie\\ntart": not done: /)
    expect(missing[2]).toBe('2 diagrams checked: 1 clean, 1 not read ("pie\\ntart").')
  })

  it('takes the answer for several where the workspace holds one', async () => {
    const folder = await workspace('one alone', ['oven'])
    expect((await typed(['check', '--all', '--dir', folder])).out).toBe('oven: nothing to fix (1 diagram)\n1 diagram checked: 1 clean.')
  })

  it('says that a workspace has no diagrams', async () => {
    const folder = await workspace('empty', [])
    const { code, err } = await typed(['check', '--all', '--dir', folder])
    expect(err).toBe(`${NAME.failure}There are no diagrams in ${folder}.`)
    expect(code).toBe(EXIT.notFound)
  })
})

describe('what check does not take', () => {
  it.each([
    ['diagrams beside --all', ['shop', '--all'], 'Give diagrams or --all, not both.'],
    ['--every-level', ['shop', '--every-level'], 'check looks at every level by itself.'],
    ['--every-level for all', ['--all', '--every-level'], 'check looks at every level by itself.'],
    ['--in with several', ['shop', 'oven', '--in', 'g1'], '--in looks at one diagram inside one drawing: name one drawing with it.'],
    ['--in with --all', ['--all', '--in', 'g1'], '--in looks at one diagram inside one drawing: name one drawing with it.'],
    ['neither a diagram nor --all', ['--no-all'], 'Name a diagram, or several, or give --all.'],
    ['an empty name among several', ['shop', ''], `The diagram argument is empty: give a workspace id (checkout) or a file (./checkout${TECH.drawing.written}).`],
  ])('%s', async (_, args, said) => {
    const { code, out, err } = await typed(['check', ...args, '--dir', dir])
    expect(err.split('\n')[0]).toBe(`${NAME.failure}${said}`)
    expect(out).toBe('')
    expect(code).toBe(EXIT.usage)
  })
})

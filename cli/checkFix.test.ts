import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import type { CuredFinding, Finding, OpResult } from '../src/api'
import { NAME, TECH } from '../src/name.mjs'
import { fixFound, fixSaid, foundAgain, typedOf } from './commands/checkFix'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'
import { noAnswerSaid } from './where'
import type { DiagramHandle } from './where'

/** `check --fix` on a bakery: what it cures and prints, how it ends, what it writes, and how it is taken back. */

let root: string
let count = 0

interface Ran {
  code: number
  out: string
  err: string
  json: () => any
}

/** Runs one command line. Nothing listens on port 1, so no row finds a server it was not pointed at. */
async function typed(args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: path.join(root, 'home') }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

type Raw = Record<string, unknown>
const box = (id: string, x: number, more: Raw = {}): Raw => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x, z: 0 }, size: { width: 120, depth: 80 }, ...more })
/** Mill, oven and shop in one row, and a straight connector from the first to the last that runs through the oven. */
const row = (of = '', more: Raw = {}): Raw[] => [box(`mill${of}`, 0, more), box(`oven${of}`, 220, more), box(`shop${of}`, 440, more), { op: 'connect', id: `flour${of}`, from: `mill${of}`, to: `shop${of}`, routing: 'straight', ...more }]
const twoLevels = (): Raw[] => [...row(), { op: 'createSubDiagram', shape: 'mill' }, ...row('1', { diagram: 'g1' })]
/** Two trays on each other: a shape would have to move. */
const trays = [box('tray', 0), box('sheet', 40)]

/** A workspace with these drawings, for one row alone. */
async function workspace(drawings: Record<string, Raw[]>): Promise<string> {
  const folder = path.join(root, `w${++count}`)
  await mkdir(folder, { recursive: true })
  for (const [id, ops] of Object.entries(drawings)) {
    const file = path.join(root, 'made.ops.json')
    await writeFile(file, JSON.stringify(ops))
    expect((await typed(['new', id, '--id', id, '--from-ops', file, '--dir', folder])).code).toBe(EXIT.ok)
  }
  return folder
}
const fileOf = (folder: string, id: string): string => path.join(folder, `${id}${TECH.drawing.written}`)
const textOf = (folder: string, id: string): Promise<string> => readFile(fileOf(folder, id), 'utf8')
const lines = (text: string): string[] => text.split('\n')

let served: string
let server: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-check-fix-'))
  served = await workspace({ depot: twoLevels() })
  server = await startServer({ dir: served, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

describe('check, where --fix cures something', () => {
  it('ends with how much and the command, and --json gives each finding its cures', async () => {
    const dir = await workspace({ depot: [...twoLevels(), ...trays.map((tray) => ({ ...tray, position: { x: tray.id === 'tray' ? 0 : 40, z: 900 } }))] })
    const { code, out } = await typed(['check', 'depot', '--dir', dir])
    expect(code).toBe(EXIT.refused)
    expect(lines(out).at(-1)).toBe(`2 of the 3 things to look at can be fixed with no shape moved (--json: each finding has its "cures"): ${commandName()} check "depot" --fix --dir "${dir}"`)
    const answer = (await typed(['check', 'depot', '--dir', dir, '--json'])).json()
    expect(answer.fixable).toBe(2)
    expect(answer.findings.map(({ kind, cures, why }: { kind: string; cures?: unknown[]; why?: string }) => [kind, cures?.length, why]).sort()).toEqual([['overlap', undefined, 'shape'], ['through', 1, undefined], ['through', 1, undefined]])
  })

  it('names the one level that was asked for, and says nothing where nothing can be cured', async () => {
    const dir = await workspace({ depot: twoLevels(), oven: trays })
    expect(lines((await typed(['check', 'depot', '--in', 'g1', '--dir', dir])).out).at(-1)).toMatch(/^The one thing to look at can be fixed .*check "depot" --in "g1" --fix --dir ".*"$/)
    expect((await typed(['check', 'oven', '--dir', dir])).out).not.toContain('--fix')
  })
})

describe('check, where an operation is too long for its sentence', () => {
  const places = [-3, -2, -1, 0, 1, 2, 3]
  /** A store packed with sacks, and among them a connector with so many words that no place is free for them. */
  const packed: Raw[] = [
    ...places.flatMap((x) => places.map((z) => ({ op: 'addShape', id: `s${x + 3}${z + 3}`, kind: 'roundedBox', label: 'rye', position: { x: x * 140, z: z * 100 }, size: { width: 120, depth: 80 } }))),
    { op: 'connect', id: 'flour', from: 's23', to: 's33', label: 'carries the flour until the dough has risen twice '.repeat(9).trim() },
  ]

  it.each([['one drawing', ['store']], ['several', ['store', 'clean']]])('names the option that gives it, of %s, and --json has it', async (_, named) => {
    const folder = await workspace({ store: packed, clean: [box('mill', 0)] })
    expect((await typed(['check', ...named, '--dir', folder])).out).toContain('keep the words on its card alone: the operation is in its "cures", with --json.')
    const answer = (await typed(['check', 'store', '--dir', folder, '--json'])).json()
    expect(answer.findings[0].message).toMatch(/ alone: the operation is in its "cures"\.$/)
    expect(answer.findings[0].cures[0].operations).toMatchObject([{ op: 'updateConnector', connector: 'flour', label: '' }])
  })
})

describe('check --fix', () => {
  it('cures every level in one step of undo, says what it did, and exits with 0 where nothing is left', async () => {
    const dir = await workspace({ depot: twoLevels() })
    const was = await textOf(dir, 'depot')
    const { code, out, err } = await typed(['check', 'depot', '--fix', '--dir', dir])
    expect(code).toBe(EXIT.ok)
    expect(err).toBe('')
    expect(lines(out).slice(0, 5)).toEqual([
      'Fixed 2 of 2 things that the check found; no shape moved and no word changed. New bend points: flour, flour1.',
      `${commandName()} undo "depot" --dir "${dir}" takes it back.`,
      '',
      expect.stringMatching(/^Nothing to fix: /),
      'Checked 2 diagrams:',
    ])
    expect((await typed(['check', 'depot', '--dir', dir])).code).toBe(EXIT.ok)
    expect((await typed(['undo', 'depot', '--dir', dir])).code).toBe(EXIT.ok)
    expect(await textOf(dir, 'depot')).toBe(was)
  })

  it('says what stays and exits with 4', async () => {
    const dir = await workspace({ depot: [...row(), ...trays.map((tray, at) => ({ ...tray, position: { x: at * 40, z: 900 } }))] })
    const { code, out } = await typed(['check', 'depot', '--fix', '--dir', dir])
    expect(code).toBe(EXIT.refused)
    expect(out).toMatch(/^Fixed 1 of 2 things .*\n1 stays: it needs a shape moved, .*\n.* undo "depot" .* takes it back\.\n\n1 thing to look at: /)
  })

  it('writes nothing where nothing changes: a clean drawing, and one that only a moved shape cures', async () => {
    const dir = await workspace({ clean: [box('oven', 0)], trays })
    for (const [id, exit, begins] of [['clean', EXIT.ok, 'Nothing to fix: '], ['trays', EXIT.refused, 'Nothing was changed: ']] as const) {
      const was = [await textOf(dir, id), (await stat(fileOf(dir, id))).mtimeMs, (await readdir(dir)).sort()]
      const { code, out } = await typed(['check', id, '--fix', '--dir', dir])
      expect(code).toBe(exit)
      expect(out.startsWith(begins)).toBe(true)
      expect(out).not.toContain(' undo ')
      expect([await textOf(dir, id), (await stat(fileOf(dir, id))).mtimeMs, (await readdir(dir)).sort()]).toEqual(was)
    }
  })

  it('works on the one level that --in names, by its id, its name or as main', async () => {
    const left = async (level: string): Promise<Array<string | undefined>> => {
      const dir = await workspace({ depot: [...row(), { op: 'createSubDiagram', shape: 'mill', name: 'Inside the mill' }, ...row('1', { diagram: 'g1' })] })
      expect((await typed(['check', 'depot', '--fix', '--in', level, '--dir', dir])).code).toBe(EXIT.ok)
      return (await typed(['check', 'depot', '--dir', dir, '--json'])).json().findings.map(({ diagram }: Finding) => diagram)
    }
    expect(await left('g1')).toEqual([undefined])
    expect(await left('Inside the mill')).toEqual([undefined])
    expect(await left('main')).toEqual(['g1'])
  })

  it('--json: the check afterwards, with what went, how many there were and the steps', async () => {
    const dir = await workspace({ depot: twoLevels() })
    const answer = (await typed(['check', 'depot', '--fix', '--dir', dir, '--json'])).json()
    expect(answer).toMatchObject({ findings: [], before: 2, steps: 1, left: [], fixed: [{ kind: 'through', shapes: ['oven'], connectors: ['flour'] }, { kind: 'through', connectors: ['flour1'], diagram: 'g1' }] })
    expect(answer.say).toHaveLength(1)
    expect(answer.fixed.flatMap((one: object) => Object.keys(one)).filter((key: string) => ['cures', 'why', 'message'].includes(key))).toEqual([])
  })

  it('--dry-run says how much and lists the operations, and changes nothing', async () => {
    const dir = await workspace({ depot: twoLevels() })
    const was = await textOf(dir, 'depot')
    const { code, out } = await typed(['check', 'depot', '--fix', '--dry-run', '--dir', dir])
    expect(code).toBe(EXIT.refused)
    const [first, ...rest] = lines(out)
    expect(first).toBe('Would fix 2 of 2 things; nothing was changed.')
    expect(rest.map((line) => JSON.parse(line.replace(/^- /, '')))).toMatchObject([{ op: 'updateConnector', connector: 'flour' }, { op: 'updateConnector', diagram: 'g1', connector: 'flour1' }])
    expect((await typed(['check', 'depot', '--fix', '--dry-run', '--dir', dir, '--json'])).json()).toMatchObject({ dryRun: true, before: 2, wouldFix: 2, findings: [{}, {}] })
    expect(await textOf(dir, 'depot')).toBe(was)
  })

  it('--dry-run alone is refused', async () => {
    const { code, err } = await typed(['check', 'depot', '--dry-run', '--dir', served])
    expect(code).toBe(EXIT.usage)
    expect(err).toContain('--dry-run goes with --fix')
  })

  it('works on a file given by its path, and over a server', async () => {
    const dir = await workspace({ depot: twoLevels() })
    const file = fileOf(dir, 'depot')
    const byFile = await typed(['check', file, '--fix'])
    expect(byFile.code).toBe(EXIT.ok)
    expect(lines(byFile.out)[1]).toBe(`${commandName()} undo "${file}" takes it back.`)
    const byServer = await typed(['check', 'depot', '--fix', '--server', server.url])
    expect(byServer.code).toBe(EXIT.ok)
    expect(lines(byServer.out)[1]).toBe(`${commandName()} undo "depot" --server "${server.url}" takes it back.`)
  })

  it('goes on where one go did not reach the end, three times at the most, and says how many steps that was', async () => {
    const { depotOps } = await import('../src/api/testing/depotDrawings')
    const dir = await workspace({ depot: depotOps(1, { placed: 'tight' }) })
    const { json, code } = await typed(['check', 'depot', '--fix', '--dir', dir, '--json'])
    const answer = json()
    expect(code).toBe(answer.findings.length === 0 ? EXIT.ok : EXIT.refused)
    expect(answer.steps).toBeGreaterThan(1)
    expect(answer.steps).toBeLessThanOrEqual(3)
    expect(answer.say).toHaveLength(answer.steps)
    expect(answer.fixed.length).toBeGreaterThan(answer.before / 2)
    const was = await textOf(dir, 'depot')
    for (let step = 0; step < answer.steps; step++) expect((await typed(['undo', 'depot', '--dir', dir])).code).toBe(EXIT.ok)
    expect(await textOf(dir, 'depot')).not.toBe(was)
    expect((await typed(['check', 'depot', '--dir', dir, '--json'])).json().findings).toHaveLength(answer.before)
  })

  it('twenty diagrams inside one another: new, check --fix, check: nothing is left and no shape moved', async () => {
    const nested = Array.from({ length: 20 }, (_, at) => at).flatMap((at) => {
      const inside = at === 0 ? {} : { diagram: `g${at}` }
      return [...row(String(at), inside), { op: 'createSubDiagram', shape: `mill${at}`, ...inside }]
    })
    const dir = await workspace({ depot: [...nested, box('last', 0, { diagram: 'g20' })] })
    const places = async (): Promise<unknown> => {
      const { nodes, diagrams } = JSON.parse(await textOf(dir, 'depot'))
      const of = (all: Record<string, { id: string; position: unknown; size: unknown }>): unknown => Object.values(all).map(({ id, position, size }) => ({ id, position, size }))
      return [of(nodes), ...Object.values(diagrams as Record<string, { nodes: never }>).map((sub) => of(sub.nodes))]
    }
    const was = await places()
    expect((await typed(['check', 'depot', '--dir', dir, '--json'])).json().findings).toHaveLength(20)
    expect((await typed(['check', 'depot', '--fix', '--dir', dir])).code).toBe(EXIT.ok)
    expect((await typed(['check', 'depot', '--dir', dir])).code).toBe(EXIT.ok)
    expect(await places()).toEqual(was)
  })
})

describe('check --fix over several', () => {
  it('a line for each with what went and what is left, then a count and how it is taken back', async () => {
    const dir = await workspace({ clean: [box('oven', 0)], depot: twoLevels(), shop: [...row(), ...trays.map((tray, at) => ({ ...tray, position: { x: at * 40, z: 900 } }))] })
    const before = await typed(['check', '--all', '--dir', dir])
    expect(lines(before.out).at(-1)).toBe(`3 of the 4 things to look at can be fixed with no shape moved (--json: each finding has its "cures"): ${commandName()} check --all --fix --dir "${dir}"`)
    const tried = await typed(['check', '--all', '--fix', '--dry-run', '--dir', dir])
    expect(lines(tried.out).filter((line) => /^\w+: /.test(line))).toEqual(['clean: nothing to fix (1 diagram)', 'depot: would fix 2 of 2 things, 2 things to look at (2 diagrams)', 'shop: would fix 1 of 2 things, 2 things to look at (1 diagram)'])
    expect(tried.out).toContain('Would fix 3 things in 2 diagrams; nothing was changed.')
    const { code, out } = await typed(['check', '--all', '--fix', '--dir', dir])
    expect(code).toBe(EXIT.refused)
    expect(lines(out)).toEqual([
      'clean: nothing to fix (1 diagram)',
      'depot: fixed 2 of 2 things, nothing left (2 diagrams)',
      'shop: fixed 1 of 2 things, 1 thing to look at (1 diagram)',
      expect.stringMatching(/^- "tray".* overlap/),
      `3 diagrams checked: 2 clean, 1 with 1 thing to look at. Fixed 3 things in 2 diagrams. ${commandName()} undo <diagram> --dir "${dir}" takes back one step of one diagram.`,
    ])
    expect((await typed(['check', 'clean', 'depot', '--dir', dir])).code).toBe(EXIT.ok)
  })

  it('names the diagrams again as they were typed', async () => {
    const dir = await workspace({ depot: row(), shop: row() })
    expect(lines((await typed(['check', 'depot', 'shop', '--dir', dir])).out).at(-1)).toMatch(/^All 2 things to look at .* check "depot" "shop" --fix --dir ".*"$/)
  })
})

describe('the lines that check --fix prints for one of several', () => {
  /** The first command of an answer that begins so, as a shell hands it on. */
  const commandIn = (text: string, verb: string): string[] => {
    const [, line] = new RegExp(`${commandName()} (${verb} (?:"[^"]*"|--[a-z]+| )+)`).exec(text)!
    return [...line.matchAll(/"([^"]*)"|([^\s"]+)/g)].map(([, between, bare]) => between ?? bare)
  }
  /** `depot` as somebody left it today, and beside it a drawing of this id that has something to fix. */
  async function beside(id: string, named = 'depot'): Promise<{ dir: string; today: string; was: string }> {
    const dir = await workspace({ [named]: [box('oven', 0)], other: row() })
    expect((await typed(['add-shape', named, '--label', 'today', '--dir', dir])).code).toBe(EXIT.ok)
    await copyFile(fileOf(dir, 'other'), fileOf(dir, id))
    expect((await typed(['delete', 'other', '--dir', dir])).code).toBe(EXIT.ok)
    return { dir, today: await textOf(dir, named), was: await textOf(dir, id) }
  }
  const shapesOf = (text: string): unknown => { const { nodes, edges } = JSON.parse(text); return { nodes, edges } }

  it.each([['a capital letter', 'Depot'], ['a blank at its end', 'depot '], ['a blank at its beginning', ' depot'], ['a name with a blank', 'De Pot', 'de-pot']])('take back what was fixed where another drawing differs by %s', async (...[, id, named]: string[]) => {
    const { dir, today, was } = await beside(id, named)
    const { out } = await typed(['check', '--all', '--fix', '--dir', dir])
    expect(lines(out).at(-1)).toContain(`Fixed 1 thing in 1 diagram. ${commandName()} undo "${fileOf(dir, id)}" takes it back.`)
    expect((await typed(commandIn(out, 'undo'))).code).toBe(EXIT.ok)
    expect(shapesOf(await textOf(dir, id))).toEqual(shapesOf(was))
    expect(await textOf(dir, named ?? 'depot')).toBe(today)
  })

  it('take back what was fixed where its id reads as a file that lies where the command is typed', async () => {
    const own = `stock${TECH.drawing.written}`
    const { dir, was } = await beside(own)
    const mine = path.join(root, own)
    await copyFile(fileOf(dir, 'depot'), mine)
    expect((await typed(['add-shape', mine, '--label', 'today'])).code).toBe(EXIT.ok)
    const today = await readFile(mine, 'utf8')
    const { out } = await typed(['check', '--all', '--fix', '--dir', dir])
    expect((await typed(commandIn(out, 'undo'))).code).toBe(EXIT.ok)
    expect(shapesOf(await textOf(dir, own))).toEqual(shapesOf(was))
    expect(await readFile(mine, 'utf8')).toBe(today)
  })

  it('name a file whole where its path from here would lose a blank', async () => {
    const [plain, blank] = [path.join(root, `tray${TECH.drawing.written}`), path.join(root, ` tray${TECH.drawing.written}`)]
    const dir = await workspace({ depot: row() })
    for (const file of [plain, blank]) await copyFile(fileOf(dir, 'depot'), file)
    const { out } = await typed(['check', blank, path.join(root, 'none.json'), '--fix'])
    expect(out).toContain(`${commandName()} undo "${blank}" takes it back.`)
    expect((await typed(['check', plain, path.join(root, 'none.json'), '--fix'])).out).toContain(`${commandName()} undo "tray${TECH.drawing.written}" takes it back.`)
  })

  it('leave the name out over a server where the id is not plain, and say what finds it', async () => {
    const { dir } = await beside('Depot')
    const app = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    try {
      const { out } = await typed(['check', '--all', '--fix', '--server', app.url])
      expect(lines(out).at(-1)).toContain(`${commandName()} undo <the diagram> --server "${app.url}" takes it back. "Depot" is found for sure only by the path of its file.`)
    } finally {
      await app.close()
    }
  })

  it('name each of several fixed that its label would not find', async () => {
    const dir = await workspace({ depot: row(), shop: row() })
    await copyFile(fileOf(dir, 'depot'), fileOf(dir, 'Depot'))
    const { out } = await typed(['check', '--all', '--fix', '--dir', dir])
    expect(lines(out).at(-1)).toContain(`takes back one step of one diagram. "Depot" is found for sure only by the path of its file: ${commandName()} undo "${fileOf(dir, 'Depot')}".`)
  })

  it('name the drawing so for its factory and for one level of it', async () => {
    const dir = await workspace({ orders: [{ op: 'addShape', concept: 'new-ticket', label: 'Order' }, { op: 'addShape', concept: 'claude-code', label: 'Baker' }, { op: 'addShape', concept: 'claude-code', label: 'Taster' }, { op: 'connect', from: 'Order', to: 'Baker' }, { op: 'layout' }] })
    await copyFile(fileOf(dir, 'orders'), fileOf(dir, 'Orders'))
    expect((await typed(['delete', 'orders', '--dir', dir])).code).toBe(EXIT.ok)
    expect((await typed(['check', '--all', '--dir', dir])).out).toContain(`${commandName()} factory "${fileOf(dir, 'Orders')}"`)
    const ctx = { globals: { dir }, json: false, io: { cwd: root, home: root } } as unknown as Parameters<typeof foundAgain>[0]
    const handle = (id: string): DiagramHandle => ({ id: () => id, file: () => fileOf(dir, id) }) as unknown as DiagramHandle
    expect(typedOf(foundAgain(ctx, '"Orders"', handle('Orders'))).level('g1')).toBe(`${commandName()} check "${fileOf(dir, 'Orders')}" --in "g1" --fix`)
    expect(typedOf(foundAgain(ctx, 'orders', handle('orders'))).level(null)).toBe(`${commandName()} check "orders" --in "main" --fix --dir "${dir}"`)
  })

  it('stay as they were typed where one drawing is named alone', async () => {
    const { dir, was } = await beside('Check Out')
    const { out } = await typed(['check', 'Check Out', '--fix', '--dir', dir])
    expect(lines(out)[1]).toBe(`${commandName()} undo "Check Out" --dir "${dir}" takes it back.`)
    expect((await typed(commandIn(out, 'undo'))).code).toBe(EXIT.ok)
    expect(shapesOf(await textOf(dir, 'Check Out'))).toEqual(shapesOf(was))
  })
})

describe('a fix that the operation does not end in one go', () => {
  const finding = (connector: string, more: Partial<CuredFinding> = {}): CuredFinding => ({ kind: 'through', message: connector, shapes: [], connectors: [connector], ...more })
  const checked = (findings: CuredFinding[]) => ({ findings, checked: [{ diagram: null, shapes: 1, connectors: 1 }, { diagram: 'g1', name: 'Hall', shapes: 1, connectors: 1 }], notChecked: [], kept: { keptProperties: [], keptPropertiesCount: 0 } })
  const typedOfOne = { undo: 'undo it', level: (diagram: string | null) => `fix ${diagram ?? 'main'}` }

  /** A drawing whose fixes answer these one after the other, and what was sent to it. */
  function answering(goes: Array<Partial<OpResult> | Error>, left: CuredFinding[]) {
    const sent: unknown[] = []
    const handle = {
      apply: async (ops: readonly unknown[]) => {
        const go = goes[sent.length]
        sent.push(...ops)
        if (go instanceof Error) throw go
        return { results: [{ op: 'fix', say: `go ${sent.length}`, ...go }], warnings: [`ops[0] (fix): why ${sent.length}`, `repaired ${sent.length}`] }
      },
      check: async () => checked(left),
    } as unknown as DiagramHandle
    return { sent, handle }
  }
  const found = checked(['a', 'b', 'c', 'd', 'e'].map((id) => finding(id)))

  it('is sent three times at the most, and says that the same command goes on', async () => {
    const { sent, handle } = answering([{ fixed: 2, ended: true }, { fixed: 1, ended: true }, { fixed: 1, ended: true }], [finding('e', { why: 'bound' })])
    const run = await fixFound(handle, found, {}, typedOfOne, 'yes')
    expect(sent).toEqual(Array(3).fill({ op: 'fix', everywhere: true }))
    expect(run).toMatchObject({ before: 5, fixed: 4, steps: 3, warnings: ['repaired 3'] })
    expect(run.gone.map(({ connectors }) => connectors[0])).toEqual(['a', 'b', 'c', 'd'])
    expect(fixSaid(run, 'undo it')).toBe('go 1\ngo 2\ngo 3\nwhy 3\nThe same command again goes on from here.\nThat was 3 steps: undo it takes back one at a time.')
  })

  it('stops where a go fixes nothing, and names the level to fix alone', async () => {
    const { sent, handle } = answering([{ fixed: 2, ended: true }, { fixed: 0, ended: true }], [finding('b', { why: 'shape' }), finding('c', { why: 'bound', diagram: 'g1' })])
    const run = await fixFound(handle, found, {}, typedOfOne, 'yes')
    expect(sent).toHaveLength(2)
    expect(fixSaid(run, 'undo it')).toBe('go 1\nwhy 2\nOne level at a time goes further: fix g1\nundo it takes it back.')
  })

  it('says what is saved where a later go is refused, and hands a first refusal on as it is', async () => {
    const late = answering([{ fixed: 2, ended: true }, new Error('The server went away.')], [])
    await expect(fixFound(late.handle, found, {}, typedOfOne, 'yes')).rejects.toThrow('The server went away.\nWhat was fixed before that is saved. undo it takes it back.')
    const first = answering([new Error('The server went away.')], [])
    await expect(fixFound(first.handle, found, {}, typedOfOne, 'yes')).rejects.toThrow(/^The server went away\.$/)
  })
})

describe('check --fix at a server that answers otherwise', () => {
  const finding = { kind: 'through', message: 'runs through the oven', shapes: ['oven'], connectors: ['flour'] }
  const check = { findings: [finding], checked: [{ diagram: null, shapes: 3, connectors: 1, findings: 1 }], notChecked: [] }
  const ops = { results: [{ op: 'fix', fixed: 1, findings: 0, say: 'Fixed 1 of 1 things.' }], warnings: [], revision: 2, summary: {} }

  /** Runs one command line against a stand-in that is well and answers a check and operations with these. */
  async function against(answers: { check: unknown; ops: unknown }, ...args: string[]): Promise<Ran & { url: string }> {
    const said = { ok: true, name: TECH.healthName.read[0], api: 1, workspace: root, diagrams: 1, app: true }
    const stand = createServer((req, res) => {
      req.resume()
      const answer = req.url === '/api/health' ? said : req.url!.includes('/check') ? answers.check : answers.ops
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer))
    })
    await new Promise<void>((resolve) => stand.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${(stand.address() as AddressInfo).port}`
    try {
      return { ...(await typed(['check', 'depot', '--server', url, ...args])), url }
    } finally {
      stand.closeAllConnections()
      await new Promise((resolve) => stand.close(resolve))
    }
  }

  const NO_CHECK: Array<[string, unknown]> = [['nothing', null], ['a text', 'well'], ['no findings', { ...check, findings: undefined }], ['a finding that is none', { ...check, findings: [null] }], ['no diagram that was checked', { ...check, checked: [] }]]
  it.each(NO_CHECK)('says so in a sentence where the check is %s', async (_, answer) => {
    for (const more of [[], ['--fix'], ['--fix', '--dry-run']]) {
      const { code, out, err, url } = await against({ check: answer, ops }, ...more)
      expect({ code, out, err }).toEqual({ code: EXIT.unavailable, out: '', err: `${NAME.failure}${noAnswerSaid(url)}` })
    }
  })

  const NO_OPS: Array<[string, unknown]> = [['nothing', null], ['a text', 'well'], ['no results', { ...ops, results: undefined }], ['fewer results than operations', { ...ops, results: [] }], ['no warnings', { ...ops, warnings: undefined }]]
  it.each(NO_OPS)('says so in a sentence where the operations are answered with %s', async (_, answer) => {
    for (const more of [[], ['--dry-run']]) {
      const { code, out, err, url } = await against({ check, ops: answer }, '--fix', ...more)
      expect({ code, out, err }).toEqual({ code: EXIT.unavailable, out: '', err: `${NAME.failure}${noAnswerSaid(url)}` })
    }
  })

  it('says of a dry run that it was not told the operations, where the check names none', async () => {
    const { out } = await against({ check, ops }, '--fix', '--dry-run')
    expect(lines(out).slice(0, 2)).toEqual(['Would fix 1 of 1 thing; nothing was changed.', '- The check did not say which operations: the server is of an earlier version, or the drawing is too large or too crowded to check whole.'])
  })
})

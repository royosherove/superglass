import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer, Workspace } from '../server'
import type { RunningServer } from '../server'
import { notReplacedNotKept } from '../server/history'
import { box, page } from '../src/drawio/testing/file'
import { parseDocument } from '../src/model/validate'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/** `new --replace`: a new drawing in the place of one that stands, on a running server, in a folder and in a file of its own. */

let root: string
let server: RunningServer | undefined

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'new-in-place-'))
})
afterEach(async () => {
  await server?.close()
  server = undefined
  await rm(root, { recursive: true, force: true })
})

const BATCH = JSON.stringify([
  { op: 'addShape', kind: 'box', id: 'oven', label: 'Oven' },
  { op: 'addShape', kind: 'box', id: 'shelf', label: 'Shelf' },
  { op: 'connect', from: 'oven', to: 'shelf' },
])
const ANOTHER = JSON.stringify([{ op: 'addShape', kind: 'box', id: 'till', label: 'Till' }])
/** A batch with two stories and an explanation, and the line that says so of the drawing that went in its place. */
const TOLD = JSON.stringify([{ op: 'addShape', kind: 'box', id: 'oven', label: 'Oven', explanation: 'Bakes at night.' }, { op: 'setScenario', scenario: 'Early bread' }, { op: 'setScenario', scenario: 'Late cakes' }])
const GONE = '2 stories and 1 explanation of the earlier drawing are not in this one: the same undo brings them back.'
const REFUSED_BATCH = JSON.stringify([{ op: 'addShape', kind: 'box', id: 'till', label: 'Till' }, { op: 'connect', from: 'till', to: 'nobody' }])

async function said(args: string[], stdin = ''): Promise<{ exit: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => stdin, env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
  const exit = await run(args, io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}
const inFolder = (args: string[], stdin?: string) => said([...args, '--dir', root], stdin)
const fileOf = (id: string): string => path.join(root, `${id}.superglass.json`)
const labelsIn = async (file: string): Promise<string[]> => Object.values(parseDocument(JSON.parse(await readFile(file, 'utf8'))).doc.nodes).map((node) => node.label).sort()

/** A draw.io file of two pages under these names. */
const twoPages = (first: string, second: string): string =>
  `<mxfile><diagram name="${first}">${page(box('b1', 'Oven', 0, 0))}</diagram><diagram name="${second}">${page(box('b2', 'Till', 0, 0))}</diagram></mxfile>`

const TAKEN = 'superglass: A diagram called "bakery" is in the workspace already. --replace puts this one in its place, and undo brings the earlier one back. Or give another --id. No diagram was made.'

describe('new --replace in a workspace folder', () => {
  it('puts the drawing in the place of the one that stands, says what it had and the way back, and undo takes that way', async () => {
    expect((await inFolder(['new', 'Bakery', '--from-ops', '-'], BATCH)).exit).toBe(EXIT.ok)
    const first = await readFile(fileOf('bakery'), 'utf8')
    const replaced = await inFolder(['new', 'Bakery', '--id', 'bakery', '--from-ops', '-', '--replace'], ANOTHER)
    expect(replaced).toMatchObject({ exit: EXIT.ok, err: '' })
    expect(replaced.out.split('\n').slice(0, 2)).toEqual([
      `Replaced "bakery" in ${root}: 1 layer, 1 shape, 0 connectors (before: "Bakery", 1 layer, 2 shapes, 1 connector).`,
      `What was changed in it by hand is in the earlier state: ${commandName()} undo bakery --dir "${root}"`,
    ])
    expect(await labelsIn(fileOf('bakery'))).toEqual(['Till'])
    expect((await inFolder(['undo', 'bakery'])).exit).toBe(EXIT.ok)
    expect(await readFile(fileOf('bakery'), 'utf8')).toBe(first)
  })

  it('without --id takes the id of the name; the same drawing again is said to be there, and nothing is written', async () => {
    await inFolder(['new', 'Bakery', '--from-ops', '-', '--replace'], BATCH)
    const first = await readFile(fileOf('bakery'), 'utf8')
    expect(await inFolder(['new', 'Bakery', '--from-ops', '-', '--replace'], BATCH)).toEqual({ exit: EXIT.ok, out: `"bakery" in ${root} is this drawing already: nothing was written.`, err: '' })
    expect(await readFile(fileOf('bakery'), 'utf8')).toBe(first)
    expect((await readdir(root)).filter((name) => !name.startsWith('.'))).toEqual(['bakery.superglass.json'])
  })

  it('--json says whether it was made, whether it changed, and what stood before', async () => {
    const asked = ['new', 'Bakery', '--from-ops', '-', '--replace', '--json']
    expect(JSON.parse((await inFolder(asked, BATCH)).out)).toMatchObject({ id: 'bakery', created: true, changed: true })
    expect(JSON.parse((await inFolder(asked, ANOTHER)).out)).toMatchObject({ created: false, changed: true, before: { shapes: 2 }, summary: { shapes: 1 } })
    expect(JSON.parse((await inFolder(asked, ANOTHER)).out)).toMatchObject({ created: false, changed: false })
    expect(JSON.parse((await inFolder(['new', 'Mill', '--json'])).out)).not.toHaveProperty('created')
  })

  it('a taken id is refused without the word, and the refusal names it', async () => {
    await inFolder(['new', 'Bakery'])
    expect(await inFolder(['new', 'Bakery', '--id', 'bakery'])).toEqual({ exit: EXIT.refused, out: '', err: TAKEN })
  })

  it('a batch that is refused leaves the drawing as it was', async () => {
    await inFolder(['new', 'Bakery', '--from-ops', '-'], BATCH)
    const first = await readFile(fileOf('bakery'), 'utf8')
    expect((await inFolder(['new', 'Bakery', '--from-ops', '-', '--replace'], REFUSED_BATCH)).exit).toBe(EXIT.refused)
    expect(await readFile(fileOf('bakery'), 'utf8')).toBe(first)
    expect((await inFolder(['undo', 'bakery'])).err).toContain('There is nothing to undo')
  })
})

describe('new --replace of a drawing with stories and explanations', () => {
  it('says how many of them the new one has not, as a dry run does before, and undo brings them back', async () => {
    await inFolder(['new', 'Bakery', '--from-ops', '-'], TOLD)
    const first = await readFile(fileOf('bakery'), 'utf8')
    const tried = await inFolder(['new', 'Bakery', '--from-ops', '-', '--replace', '--dry-run'], ANOTHER)
    expect(tried.out).toBe(`Dry run: nothing was replaced. "bakery" in ${root} would hold 1 layer, 1 shape, 0 connectors (now: "Bakery", 1 layer, 1 shape, 0 connectors). 2 stories and 1 explanation of it are not in the new one.`)
    expect((await inFolder(['new', 'Bakery', '--from-ops', '-', '--replace'], ANOTHER)).out.split('\n')[2]).toBe(GONE)
    await inFolder(['undo', 'bakery'])
    expect(await readFile(fileOf('bakery'), 'utf8')).toBe(first)
  })

  it('says it on a server and of a file too, and --json gives the counts', async () => {
    server = await startServer({ dir: path.join(root, 'served'), port: 0, appDir: path.join(root, 'no-app'), watch: false })
    const there = (args: string[], stdin?: string) => said([...args, '--server', server!.url], stdin)
    await there(['new', 'Bakery', '--from-ops', '-'], TOLD)
    expect((await there(['new', 'Bakery', '--from-ops', '-', '--replace'], ANOTHER)).out.split('\n')[2]).toBe(GONE)
    const file = ['new', 'Plan', '--file', fileOf('plan'), '--from-ops', '-']
    await said(file, TOLD)
    expect(JSON.parse((await said([...file, '--replace', '--dry-run', '--json'], ANOTHER)).out).gone).toEqual({ stories: 2, explanations: 1 })
    expect((await said([...file, '--replace'], ANOTHER)).out.split('\n')[2]).toBe(GONE)
  })

  it('says nothing where the new drawing has them all', async () => {
    await inFolder(['new', 'Bakery', '--from-ops', '-'], TOLD)
    const more = JSON.stringify([...JSON.parse(TOLD), ...JSON.parse(ANOTHER)])
    const answer = JSON.parse((await inFolder(['new', 'Bakery', '--from-ops', '-', '--replace', '--json'], more)).out)
    expect(answer).toMatchObject({ created: false, changed: true })
    expect(answer).not.toHaveProperty('gone')
  })
})

describe('new --replace with no --id where a diagram of another name stands', () => {
  it('is refused in a folder and on a server, with the line that replaces it and the line that makes a new one: each does what it says', async () => {
    const batch = path.join(root, 'cakes.json')
    await writeFile(batch, ANOTHER)
    await inFolder(['new', 'C++', '--from-ops', '-'], BATCH)
    server = await startServer({ dir: root, port: 0, appDir: path.join(root, 'no-app'), watch: false })
    const typed = `${commandName()} new "C#" --from-ops "${batch}"`
    for (const [option, where] of [['--dir', root], ['--server', server.url]]) {
      expect(await said(['new', 'C#', '--from-ops', batch, '--replace', option, where])).toEqual({
        exit: EXIT.refused,
        out: '',
        err: [
          `superglass: The id "c" is that of another diagram, "C++". To replace it: ${typed} --replace ${option} "${where}" --id c`,
          `To make a new one: ${typed} ${option} "${where}" --id c-2`,
          'No diagram was made or replaced.',
        ].join('\n'),
      })
    }
    expect(await labelsIn(fileOf('c'))).toEqual(['Oven', 'Shelf'])
    expect((await inFolder(['new', 'C#', '--from-ops', batch, '--id', 'c-2'])).out).toContain('Created "c-2"')
    expect((await inFolder(['new', 'C#', '--from-ops', batch, '--replace', '--id', 'c'])).out).toContain('(before: "C++", 1 layer, 2 shapes, 1 connector).')
  })

  it('of a file with several pages gives the line of that page alone, and no page is written', async () => {
    await writeFile(path.join(root, 'plan.drawio'), twoPages('Floor', 'C#'))
    await inFolder(['new', 'C++'])
    const refused = await said(['new', '--from', 'plan.drawio', '--replace', '--dir', '.'])
    expect(refused.exit).toBe(EXIT.refused)
    expect(refused.err.split('\n')).toEqual([
      'superglass: Page 2 ("C#"): The id "c" is that of another diagram, "C++". Make each page with a line of its own.',
      `To replace it: ${commandName()} new --replace --dir "." --page 2 --from-drawio "plan.drawio" --id c`,
      `To make a new one: ${commandName()} new --dir "." --page 2 --from-drawio "plan.drawio" --id c-2`,
      'No diagram was made or replaced.',
    ])
    expect((await readdir(root)).filter((name) => name.endsWith('.superglass.json'))).toEqual(['c.superglass.json'])
    expect((await said(['new', '--replace', '--dir', '.', '--page', '2', '--from-drawio', 'plan.drawio', '--id', 'c'])).out).toContain('Replaced "c" in ')
  })
})

describe('new --replace where the earlier drawing cannot be kept', () => {
  it('is refused in a folder and on a server, and the drawing stays', async () => {
    await inFolder(['new', 'Bakery', '--from-ops', '-'], BATCH)
    const first = await readFile(fileOf('bakery'), 'utf8')
    await writeFile(path.join(root, '.history'), 'flour')
    server = await startServer({ dir: root, port: 0, appDir: path.join(root, 'no-app'), watch: false })
    for (const where of [['--dir', root], ['--server', server.url]]) {
      expect(await said(['new', 'Bakery', '--from-ops', '-', '--replace', ...where], ANOTHER)).toEqual({ exit: EXIT.refused, out: '', err: `superglass: ${notReplacedNotKept('')} No diagram was made or replaced.` })
    }
    expect(await readFile(fileOf('bakery'), 'utf8')).toBe(first)
  })
})

describe('new --replace on a running server', () => {
  it('replaces there, says the address, hears --if-revision, and refuses a taken id in the words of the command', async () => {
    server = await startServer({ dir: path.join(root, 'served'), port: 0, appDir: path.join(root, 'no-app'), watch: false })
    const there = (args: string[], stdin?: string) => said([...args, '--server', server!.url], stdin)
    await there(['new', 'Bakery', '--from-ops', '-'], BATCH)
    const stale = await there(['new', 'Bakery', '--from-ops', '-', '--replace', '--if-revision', '7'], ANOTHER)
    expect(stale.exit).toBe(EXIT.refused)
    expect(stale.err).toContain('it is at revision 1 now')
    expect((await there(['new', 'Bakery', '--from-ops', '-', '--replace', '--if-revision', '1'], ANOTHER)).out.split('\n')).toEqual([
      `Replaced "bakery" on ${server.url}: 1 layer, 1 shape, 0 connectors (before: "Bakery", 1 layer, 2 shapes, 1 connector).`,
      `What was changed in it by hand is in the earlier state: ${commandName()} undo bakery --server "${server.url}"`,
      `A page that has it open shows this one. Address: ${server.url}/?doc=bakery`,
    ])
    expect(await there(['new', 'Bakery', '--id', 'bakery'])).toEqual({ exit: EXIT.refused, out: '', err: TAKEN })
  })
})

describe('new --file --replace', () => {
  it('writes over the file and keeps what it held, which --force does not', async () => {
    const file = fileOf('plan')
    await said(['new', 'Plan', '--file', file, '--from-ops', '-'], BATCH)
    const first = await readFile(file, 'utf8')
    const replaced = await said(['new', 'Plan', '--file', file, '--from-ops', '-', '--replace'], ANOTHER)
    expect(replaced.exit).toBe(EXIT.ok)
    expect(replaced.out.split('\n')[0]).toBe('Replaced plan.superglass.json: 1 layer, 1 shape, 0 connectors (before: "Plan", 1 layer, 2 shapes, 1 connector).')
    expect(replaced.out).toContain(`${commandName()} undo "plan.superglass.json"`)
    expect((await said(['new', 'Plan', '--file', file, '--from-ops', '-', '--replace'], ANOTHER)).out).toBe('plan.superglass.json is this drawing already: nothing was written.')
    expect((await said(['undo', './plan.superglass.json'])).exit).toBe(EXIT.ok)
    expect(await readFile(file, 'utf8')).toBe(first)
    await said(['new', 'Plan', '--file', file, '--from-ops', '-', '--force'], ANOTHER)
    expect((await said(['undo', './plan.superglass.json'])).err).toContain('There is nothing to undo')
  })

  it('leaves the file as it is where what it holds cannot be kept, and names the option that keeps nothing', async () => {
    const file = fileOf('plan')
    await said(['new', 'Plan', '--file', file, '--from-ops', '-'], BATCH)
    const first = await readFile(file, 'utf8')
    const states = path.join(root, '.history', 'plan')
    await mkdir(states, { recursive: true })
    await chmod(states, 0o555)
    const answer = await said(['new', 'Plan', '--file', file, '--from-ops', '-', '--replace'], ANOTHER)
    await chmod(states, 0o755)
    expect(answer).toEqual({
      exit: EXIT.refused,
      out: '',
      err: `superglass: ${notReplacedNotKept('EACCES')} Or give --force in place of --replace: it keeps nothing of the earlier drawing. No diagram was made or replaced.`,
    })
    expect(await readFile(file, 'utf8')).toBe(first)
  })

  it('leaves a file that is no drawing as it is', async () => {
    const file = path.join(root, 'notes.json')
    await writeFile(file, 'flour, salt')
    expect((await said(['new', 'Notes', '--file', file, '--replace'])).exit).not.toBe(EXIT.ok)
    expect(await readFile(file, 'utf8')).toBe('flour, salt')
  })

  it('makes the file where there is none', async () => {
    expect((await said(['new', 'Plan', '--file', fileOf('plan'), '--from-ops', '-', '--replace'], BATCH)).out.split('\n')[0]).toBe('Created plan.superglass.json (1 layer, 2 shapes, 1 connector)')
  })
})

describe('the options that say how an earlier drawing gives way', () => {
  it.each([
    [['--force'], '--force goes with --file. To replace a diagram of the workspace: --replace.'],
    [['--file', 'plan.superglass.json', '--force', '--replace'], 'Give --replace or --force, not both: --replace keeps the earlier drawing for "undo", --force keeps nothing of it.'],
    [['--if-revision', '2'], '--if-revision goes with --replace: it is asked of the diagram that is replaced.'],
  ])('%j is a mistake of use, and nothing is made', async (options, why) => {
    const answer = await inFolder(['new', 'Plan', ...options])
    expect(answer.exit).toBe(EXIT.usage)
    expect(answer.err.split('\n')[0]).toBe(`superglass: ${why}`)
    expect(await readdir(root)).toEqual([])
  })

  it('--if-revision needs a server: a folder and a file count none', async () => {
    await inFolder(['new', 'Plan'])
    for (const where of [[], ['--file', fileOf('plan')]]) {
      const answer = await inFolder(['new', 'Plan', '--replace', '--if-revision', '1', ...where])
      expect([answer.exit, answer.err.split('\n')[0]]).toEqual([EXIT.usage, 'superglass: --if-revision needs a running server: revisions are counted by the server, and files on their own have none.'])
    }
  })

  it('a file of which two diagrams would have one id is refused whole, and one whose pages have names of their own replaces each', async () => {
    await writeFile(path.join(root, 'twins.drawio'), twoPages('Floor', 'floor'))
    const refused = await inFolder(['new', '--from-drawio', 'twins.drawio', '--replace'])
    expect(refused).toMatchObject({ exit: EXIT.refused, out: '' })
    expect(refused.err).toContain('Two diagrams of this file would have the id "floor", so nothing was made')
    expect((await inFolder(['list'])).out).toContain('No diagrams yet')
    await writeFile(path.join(root, 'plan.drawio'), twoPages('Floor', 'Shop'))
    for (const word of ['Created', 'is this drawing already']) expect((await inFolder(['new', '--from-drawio', 'plan.drawio', '--replace'])).out.split(word)).toHaveLength(3)
    expect((await readdir(root)).filter((name) => name.endsWith('.superglass.json')).sort()).toEqual(['floor.superglass.json', 'shop.superglass.json'])
  })

  it('asks every page before the first is written: where one is refused none is, in a folder and on a server', async () => {
    await writeFile(path.join(root, 'plan.drawio'), twoPages('Floor', 'Shop'))
    await inFolder(['new', 'Floor', '--from-ops', '-'], BATCH)
    await writeFile(fileOf('shop'), 'flour')
    const first = await readFile(fileOf('floor'), 'utf8')
    server = await startServer({ dir: root, port: 0, appDir: path.join(root, 'no-app'), watch: false })
    for (const where of [['--dir', root], ['--server', server.url]]) {
      const refused = await said(['new', '--from-drawio', 'plan.drawio', '--replace', ...where])
      expect(refused).toMatchObject({ exit: EXIT.refused, out: '' })
      expect(refused.err).toMatch(/^superglass: Page 2 \("Shop"\): [^\n]+\. No diagram was made or replaced\.$/)
    }
    expect(await readFile(fileOf('floor'), 'utf8')).toBe(first)
    expect((await inFolder(['undo', 'floor'])).err).toContain('There is nothing to undo')
  })

  it('tells of the pages that were written before one that fails, each with its undo', async () => {
    await writeFile(path.join(root, 'plan.drawio'), twoPages('Floor', 'Shop'))
    await inFolder(['new', 'Floor', '--from-ops', '-'], BATCH)
    const made = Workspace.prototype.create
    let written = 0
    const failing = vi.spyOn(Workspace.prototype, 'create').mockImplementation(function (this: Workspace, input, ...rest) {
      if (!input?.dryRun && ++written === 2) return Promise.reject(Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' }))
      return made.call(this, input, ...rest)
    })
    try {
      const asked = ['new', '--from-drawio', 'plan.drawio', '--replace']
      const failed = await inFolder(asked)
      expect(failed).toMatchObject({ exit: EXIT.failed, out: '' })
      expect(failed.err.split('\n')).toEqual([
        expect.stringMatching(/^superglass: Page 2 \("Shop"\): .*ENOSPC/),
        'The pages before it:',
        expect.stringMatching(/^Replaced "floor" in /),
        `What was changed in it by hand is in the earlier state: ${commandName()} undo floor --dir "${root}"`,
        'Once that is cured, the same command again leaves these as they are.',
      ])
      written = 0
      expect(JSON.parse((await inFolder([...asked, '--json'])).err)).toMatchObject({ exit: EXIT.failed, madeBefore: ['floor'], diagrams: [{ id: 'floor', created: false, changed: false }] })
    } finally {
      failing.mockRestore()
    }
    expect((await inFolder(['new', '--from-drawio', 'plan.drawio', '--replace'])).out).toContain('"floor" in')
    await inFolder(['undo', 'floor'])
    expect(await labelsIn(fileOf('floor'))).toEqual(['Oven', 'Shelf'])
  })

  it('the help of new and of delete name it', async () => {
    expect((await said(['new', '--help'])).out).toContain('--replace')
    expect((await said(['delete', '--help'])).out).toContain('To make it anew use "superglass new --replace"')
  })
})

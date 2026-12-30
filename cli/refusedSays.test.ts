import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer, Workspace } from '../server'
import type { RunningServer } from '../server'
import { box, page } from '../src/drawio/testing/file'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/** What the command says where a diagram is refused, in a folder and on a server: what stands, and what would pass. */

let root: string
let server: RunningServer | undefined

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'refused-says-'))
})
afterEach(async () => {
  await server?.close()
  server = undefined
  await rm(root, { recursive: true, force: true })
})

async function said(args: string[], stdin = '', env: Record<string, string> = {}): Promise<{ exit: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => stdin, env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1', ...env }, cwd: root, home: root }
  const exit = await run(args, io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}

/** The workspace of a row: a folder that the command works on itself, or a server. */
async function placeOf(kind: string): Promise<string[]> {
  if (kind === 'a folder') return ['--dir', root]
  server = await startServer({ dir: path.join(root, 'served'), port: 0, appDir: path.join(root, 'no-app'), watch: false })
  return ['--server', server.url]
}

const NOT_APPLIED = JSON.stringify([{ op: 'addShape', kind: 'box', id: 'oven', label: 'Oven' }, { op: 'connect', from: 'oven', to: 'shelf' }])

describe.each(['a folder', 'a server'])('on %s', (kind) => {
  it('a refused id is answered with the one that would pass', async () => {
    const place = await placeOf(kind)
    const refused = await said(['new', 'Bike shop', '--id', 'Bike-Shop', ...place])
    expect(refused.exit).toBe(EXIT.refused)
    expect(refused.err).toContain('got "Bike-Shop". Use "bike-shop".')
    expect((await said(['new', 'Bike shop', '--id', 'bike-shop', ...place])).exit).toBe(EXIT.ok)
  })
  it('a new diagram whose name is taken says the id that it got', async () => {
    const place = await placeOf(kind)
    expect((await said(['new', 'Bakery', ...place])).out).not.toContain('was taken')
    expect((await said(['new', 'Bakery', ...place])).out.split('\n')[1]).toBe('"bakery" was taken, so this one is "bakery-2".')
    expect(JSON.parse((await said(['new', 'Bakery', '--json', ...place])).out)).toMatchObject({ id: 'bakery-3', taken: 'bakery' })
    expect(JSON.parse((await said(['new', 'Bakery', '--id', 'till', '--json', ...place])).out)).not.toHaveProperty('taken')
  })

  it('a diagram that is not there is answered with what a refused new did, the command that lists them, and the id a letter away', async () => {
    const place = await placeOf(kind)
    await said(['new', 'Bakery', ...place])
    const way = `A "new" that was refused made none. ${commandName()} list ${place[0]} "${place[1]}" names those there are.`
    const near = await said(['outline', 'bakey', ...place])
    expect([near.exit, near.err]).toEqual([EXIT.notFound, `superglass: There is no diagram called "bakey" in the workspace. ${way} Did you mean "bakery"?`])
    expect(JSON.parse((await said(['outline', 'bakey', '--json', ...place])).err)).toMatchObject({ near: 'bakery' })
    expect((await said(['outline', 'florist', ...place])).err).toBe(`superglass: There is no diagram called "florist" in the workspace. ${way}`)
    // The command it names lists the same workspace.
    expect((await said(['list', ...place])).out).toContain('bakery')
  })

  it('a refused new says that no diagram was made, in words and under --json', async () => {
    const place = await placeOf(kind)
    await said(['new', 'Bakery', ...place])
    for (const asked of [['Till', '--from-ops', '-'], ['Till', '--id', 'Till'], ['Bakery', '--id', 'bakery']]) {
      const refused = await said(['new', ...asked, ...place], NOT_APPLIED)
      expect([refused.exit, refused.err.endsWith('. No diagram was made.')], asked.join(' ')).toEqual([EXIT.refused, true])
      const { error, made } = JSON.parse((await said(['new', ...asked, '--json', ...place], NOT_APPLIED)).err) as Record<string, unknown>
      expect([`superglass: ${error}`, made]).toEqual([refused.err, false])
    }
    expect((await said(['new', 'Bakery', '--id', 'bakery', '--replace', '--from-ops', '-', ...place], NOT_APPLIED)).err).toMatch(/\. No diagram was made or replaced\.$/)
    // A wrong command line says so to a program alone: the line under it names the help.
    expect(JSON.parse((await said(['new', 'Till', '--from-ops', '-', '--json', ...place], '{ not')).err)).toMatchObject({ made: false, exit: EXIT.usage })
  })

  it('a refused batch says that nothing was changed, in words and under --json, and so does a command that sends one operation', async () => {
    const place = await placeOf(kind)
    await said(['new', 'Bakery', ...place])
    const refused = await said(['apply', 'bakery', '-', ...place], NOT_APPLIED)
    expect([refused.exit, refused.err.endsWith('. Nothing was changed.')]).toEqual([EXIT.refused, true])
    expect(JSON.parse((await said(['apply', 'bakery', '-', '--json', ...place], NOT_APPLIED)).err)).toMatchObject({ changed: false, opIndex: 1 })
    expect((await said(['connect', 'bakery', 'Oven', 'Shelf', ...place])).err).toMatch(/\. Nothing was changed\.$/)
    expect((await said(['outline', 'bakery', ...place])).out).not.toContain('Oven')
  })

  describe('a file of several pages, of which one is refused', () => {
    /** The place, and the command line of `new` for a file of three pages. */
    async function threePages(): Promise<{ asked: string[]; place: string[] }> {
      const place = await placeOf(kind)
      const pages = ['Oven', 'Shelf', 'Till'].map((name) => `<diagram name="${name}">${page(box('b1', name, 0, 0))}</diagram>`).join('')
      await writeFile(path.join(root, 'shop.drawio'), `<mxfile>${pages}</mxfile>`)
      return { asked: ['new', '--from-drawio', path.join(root, 'shop.drawio'), ...place], place }
    }

    it('with --replace, says at the question that no diagram was made or replaced, once', async () => {
      const { asked, place } = await threePages()
      const folder = kind === 'a folder' ? root : path.join(root, 'served')
      await mkdir(folder, { recursive: true })
      await writeFile(path.join(folder, 'shelf.superglass.json'), '{ broken')
      const refused = await said([...asked, '--replace'])
      expect(refused.exit).toBe(EXIT.refused)
      expect(refused.err).toMatch(/^superglass: Page 2 \("Shelf"\): .+\. No diagram was made or replaced\.$/)
      expect(refused.err.match(/was made/g)).toHaveLength(1)
      const answer = JSON.parse((await said([...asked, '--replace', '--json'])).err) as Record<string, unknown>
      expect([answer.made, 'madeBefore' in answer]).toEqual([false, false])
      expect((await said(['list', '--json', ...place])).out).not.toMatch(/"oven"|"till"/)
    })

    it.each([[2, ', nor the one after it'], [3, '']])('once others were made, names those and says that page %i was not made%s', async (stopsAt, after) => {
      const { asked } = await threePages()
      const create = Workspace.prototype.create
      let written = 0
      const refusing = vi.spyOn(Workspace.prototype, 'create').mockImplementation(function (this: Workspace, input, ...rest) {
        return create.call(this, ++written % 3 === stopsAt % 3 ? { ...input, id: 'No Id' } : input, ...rest)
      })
      try {
        const refused = await said(asked)
        const lines = refused.err.split('\n')
        expect([refused.exit, lines[1]]).toEqual([EXIT.refused, 'The pages before it:'])
        expect(lines[0].endsWith(`. This page was not made${after}.`)).toBe(true)
        expect(lines.slice(2).map((line) => line.replace(/ (?:in|on) .*/, ''))).toEqual(['Created "oven"', 'Created "shelf"'].slice(0, stopsAt - 1))
        expect(refused.err).not.toContain('No diagram was made')
        written = 0
        const answer = JSON.parse((await said([...asked, '--json'])).err) as Record<string, unknown>
        expect([answer.madeBefore, 'made' in answer]).toEqual([['oven-2', 'shelf-2'].slice(0, stopsAt - 1), false])
      } finally {
        refusing.mockRestore()
      }
    })
  })
})

describe('status, where no server answers', () => {
  const NONE = 'http://127.0.0.1:1'

  it('promises the folder only where commands would work on it', async () => {
    const plain = await said(['status'])
    expect([plain.exit, plain.out]).toEqual([EXIT.unavailable, expect.stringContaining(`Until then, commands work on the folder ${path.join(root, 'diagrams')} directly.`)])
    expect((await said(['list'])).exit).not.toBe(EXIT.unavailable)
  })

  it.each([
    ['the variable names it', [], { SUPERGLASS_SERVER: NONE }, 'commands are refused: SUPERGLASS_SERVER names this server.'],
    ['--server names it', ['--server', NONE], {}, `a command with --server ${NONE} is refused.`],
  ] as Array<[string, string[], Record<string, string>, string]>)('says that commands are refused where %s, and they are', async (_what, place, env, sentence) => {
    const { exit, out } = await said(['status', ...place], '', env)
    expect(exit).toBe(EXIT.unavailable)
    expect(out).toContain(`Until then, ${sentence} --dir <folder> works on a folder with no server.`)
    expect(out).not.toContain('directly')
    expect(JSON.parse((await said(['status', '--json', ...place], '', env)).out)).toMatchObject({ running: false, usedByCommandsHere: true })
    expect((await said(['list', ...place], '', env)).exit).toBe(EXIT.unavailable)
    await mkdir(path.join(root, 'shelf'))
    expect((await said(['list', '--dir', 'shelf'], '', env)).exit).toBe(EXIT.ok)
  })
})

describe('a diagram file', () => {
  it('that is refused is not made, and one that stands is not changed', async () => {
    const file = path.join(root, 'tin.json')
    expect((await said(['new', 'Tin', '--file', file, '--from-ops', '-'], NOT_APPLIED)).err).toMatch(/\. No diagram was made\.$/)
    await expect(readFile(file)).rejects.toThrow('ENOENT')
    await said(['new', 'Tin', '--file', file])
    expect((await said(['new', 'Tin', '--file', file])).err).toMatch(/\. No diagram was made\.$/)
    const before = await readFile(file, 'utf8')
    expect((await said(['apply', file, '-'], NOT_APPLIED)).err).toMatch(/\. Nothing was changed\.$/)
    expect(JSON.parse((await said(['apply', file, '-', '--json'], NOT_APPLIED)).err)).toMatchObject({ changed: false, opIndex: 1 })
    expect(await readFile(file, 'utf8')).toBe(before)
  })
})

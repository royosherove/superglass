import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { largeDrawings, SMALL_DRAWINGS } from '../src/api/testing/bakeryTown'
import { EXIT } from './errors'
import { arch3d } from './host/testing'

/** insertDiagram on the command line: a town whose large drawings take copies of its small ones, by a folder and by a server, and a file by its path. */

let root: string
let folder: string
let served: string
let server: RunningServer

const COPIES = 25
const LARGE = largeDrawings(9, COPIES)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-insert-diagram-'))
  folder = path.join(root, 'folder')
  served = path.join(root, 'served')
  await Promise.all([mkdir(folder), mkdir(served)])
  server = await startServer({ dir: served, port: 0, host: '127.0.0.1' })
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

/** A drawing of a folder without what is new in every drawing: its own id and its times. */
async function drawing(dir: string, id: string): Promise<Record<string, any>> {
  const { id: _own, createdAt: _made, updatedAt: _changed, ...rest } = JSON.parse(await readFile(path.join(dir, `${id}.superglass.json`), 'utf8')) as Record<string, any>
  return rest
}

describe('insertDiagram by superglass new and superglass apply', () => {
  it(`builds 9 large drawings with ${COPIES} copies each out of 17 small ones, the same by a folder and by a server`, async () => {
    for (const [id, ops] of Object.entries({ ...SMALL_DRAWINGS, ...LARGE })) {
      const said: string[] = []
      for (const at of [['--dir', folder], ['--server', server.url]]) {
        const made = await arch3d(root, ['new', id, '--id', id, '--from-ops', '-', '--json', ...at], { stdin: JSON.stringify(ops) })
        expect([made.code, made.err], id).toEqual([EXIT.ok, ''])
        said.push(JSON.stringify((JSON.parse(made.out) as { results: unknown }).results))
      }
      expect(said[0]).toBe(said[1])
      expect(await drawing(folder, id)).toEqual(await drawing(served, id))
    }
    const north = await drawing(folder, 'north-shop')
    // Each copy brings its own diagram and the one further in.
    expect(Object.keys(north.diagrams)).toHaveLength(2 * COPIES)
    expect(LARGE['north-shop'].filter((op) => (op as { op: string }).op === 'insertDiagram')).toHaveLength(COPIES)
  }, 120_000)

  it('says what was copied where a new drawing is made with copies in it, and where it would be', async () => {
    const ops = JSON.stringify([{ op: 'addShape', kind: 'box', label: 'Bread' }, { op: 'insertDiagram', from: 'oven', shape: 'Bread' }])
    for (const at of [['--dir', folder], ['--server', server.url]]) {
      const tried = await arch3d(root, ['new', 'Booth', '--from-ops', '-', '--dry-run', ...at], { stdin: ops })
      expect(tried.out).toMatch(/^Dry run: nothing was made\. .*\nPut a copy of "oven" \(oven\) inside "Bread" \(n1\) as g1: /)
      const made = await arch3d(root, ['new', 'Booth', '--from-ops', '-', ...at], { stdin: ops })
      expect(made.out).toMatch(/^Created "booth" .*\nPut a copy of "oven" \(oven\) inside "Bread" \(n1\) as g1: /)
      expect(made.out.match(/Put a copy/g)).toHaveLength(1)
    }
  })

  it('says in the answer what was put where, and in a refusal which diagrams there are', async () => {
    expect((await arch3d(root, ['new', 'Stall', '--dir', folder])).code).toBe(EXIT.ok)
    const ops = [{ op: 'addShape', kind: 'box', label: 'Bread' }, { op: 'insertDiagram', from: 'oven', shape: 'Bread' }]
    const made = await arch3d(root, ['apply', 'stall', '-', '--dir', folder], { stdin: JSON.stringify(ops) })
    expect(made.code).toBe(EXIT.ok)
    expect(made.out).toContain('Put a copy of "oven" (oven) inside "Bread" (n1) as g1: 5 shapes')
    const refused = await arch3d(root, ['apply', 'stall', '-', '--dir', folder], { stdin: JSON.stringify([{ op: 'insertDiagram', from: 'ovn', shape: 'Bread' }]) })
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('"from" "ovn": the workspace has no diagram of that id. Did you mean "oven"')
  })

  it('reads the original of a file by its path in the folder of that file', async () => {
    const file = path.join(folder, 'kiosk.superglass.json')
    const ops = [{ op: 'addShape', kind: 'box', label: 'Bread' }, { op: 'insertDiagram', from: 'dough', shape: 'Bread' }]
    expect((await arch3d(root, ['new', 'Kiosk', '--file', file, '--from-ops', '-'], { stdin: JSON.stringify(ops) })).code).toBe(EXIT.ok)
    expect(Object.keys((await drawing(folder, 'kiosk')).diagrams)).toHaveLength(2)
    const again = [{ op: 'insertDiagram', from: 'oven.superglass.json', shape: 'Bread', replace: true }]
    expect((await arch3d(root, ['apply', file, '-'], { stdin: JSON.stringify(again) })).code).toBe(EXIT.ok)
    expect((await drawing(folder, 'kiosk')).diagrams).toHaveProperty('g3')
    const itself = await arch3d(root, ['apply', file, '-'], { stdin: JSON.stringify([{ op: 'insertDiagram', from: 'kiosk', shape: 'Bread', replace: true }]) })
    expect(itself.err).toContain('a diagram cannot be put inside itself.')
  })
})

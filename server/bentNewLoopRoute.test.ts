import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RunningServer } from './app'
import { startServer } from './app'

/**
 * A loop that is bent from its first operation, by the route of the server: the operations of a new diagram and
 * of a batch make it with `addLoop`, the file holds its points, and a point that cannot stand is refused with
 * the file as it was.
 */

let root: string
let running: RunningServer
const json = { 'content-type': 'application/json' }
const POINTS = [{ at: 0.7, by: 0.5 }, { at: 0.3, by: 2 }]
const KEPT = [{ at: 0.3, by: 2 }, { at: 0.7, by: 0.5 }]
const SHAPES = [{ op: 'addShape', label: 'Press', id: 'p1' }, { op: 'addShape', label: 'Bindery', id: 'p2' }, { op: 'addShape', label: 'Store', id: 'p3' }]

const post = async (where: string, body: unknown): Promise<{ status: number; text: string }> => {
  const response = await fetch(`${running.url}${where}`, { method: 'POST', headers: json, body: JSON.stringify(body) })
  return { status: response.status, text: await response.text() }
}
const fileOf = (id: string): Promise<Buffer> => readFile(path.join(root, 'workspace', `${id}.superglass.json`))
const loopsOf = async (id: string): Promise<Record<string, Record<string, unknown>>> => (JSON.parse((await fileOf(id)).toString('utf8')) as { loops: Record<string, Record<string, unknown>> }).loops

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'bent-new-loop-route-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('a loop made bent by the route of the server', () => {
  it('the operations of a new diagram make a bent loop, and the file holds its points in the order of "at"', async () => {
    const made = await post('/api/diagrams', { name: 'Printer', id: 'printer', ops: [...SHAPES, { op: 'addLoop', id: 'h_run', home: 'p1', end: 'p2', outBends: POINTS }] })
    expect(made.status, made.text).toBe(201)
    expect((await loopsOf('printer')).h_run.outBends).toEqual(KEPT)
  })

  it('a batch makes a bent loop that is, key for key, the loop after addLoop and updateLoop', async () => {
    const one = await post('/api/diagrams/printer/ops', { ops: [{ op: 'addLoop', id: 'h_one', home: 'p2', end: 'p3', backBends: POINTS, wide: 0.5 }] })
    expect(one.status, one.text).toBe(200)
    expect(one.text).toContain('backBends [{\\"at\\":0.3,\\"by\\":2},{\\"at\\":0.7,\\"by\\":0.5}]')
    const two = await post('/api/diagrams/printer/ops', { ops: [{ op: 'addLoop', id: 'h_two', home: 'p3', end: 'p2', wide: 0.5 }, { op: 'updateLoop', loop: 'h_two', backBends: POINTS }] })
    expect(two.status, two.text).toBe(200)
    const loops = await loopsOf('printer')
    const alike = ({ id: _id, home: _home, end: _end, color: _color, ...rest }: Record<string, unknown>): string => JSON.stringify(rest)
    expect(alike(loops.h_one)).toBe(alike(loops.h_two))
    expect(Object.keys(loops.h_one)).toEqual(Object.keys(loops.h_two))
    expect(loops.h_one.backBends).toEqual(KEPT)
  })

  it('a point that cannot stand is refused with 400, and the file stays the same bytes', async () => {
    const before = await fileOf('printer')
    const refused = await post('/api/diagrams/printer/ops', { ops: [{ op: 'addLoop', home: 'p1', end: 'p3', outBends: [{ at: 0.5, by: 2, colour: 'red' }] }] })
    expect(refused.status).toBe(400)
    expect(refused.text).toContain('(addLoop): \\"outBends[0]\\" has the property \\"colour\\": a point holds \\"at\\" and \\"by\\" alone.')
    expect((await fileOf('printer')).equals(before)).toBe(true)
  })

  it('a point as far out as 1,000,000 stands in the file by addLoop and by updateLoop; the next number above it is refused by both in one line with 400, and the file stays the same bytes', async () => {
    const taken = await post('/api/diagrams/printer/ops', { ops: [{ op: 'addLoop', id: 'h_far', home: 'p1', end: 'p3', outBends: [{ at: 0.5, by: 1_000_000 }] }, { op: 'updateLoop', loop: 'h_run', backBends: [{ at: 0.5, by: 1_000_000 }] }] })
    expect(taken.status, taken.text).toBe(200)
    const loops = await loopsOf('printer')
    expect([loops.h_far.outBends, loops.h_run.backBends]).toEqual([[{ at: 0.5, by: 1_000_000 }], [{ at: 0.5, by: 1_000_000 }]])
    const before = await fileOf('printer')
    for (const op of [{ op: 'addLoop', home: 'p3', end: 'p1' }, { op: 'updateLoop', loop: 'h_run' }]) {
      const refused = await post('/api/diagrams/printer/ops', { ops: [{ ...op, outBends: [{ at: 0.5, by: 1000000.0000000001 }] }] })
      expect(refused.status).toBe(400)
      expect(refused.text).toContain(`(${op.op}): \\"outBends[0].by\\" must be at most 1,000,000, not 1000000.0000000001.`)
      expect(refused.text).not.toContain('\\n')
    }
    expect((await fileOf('printer')).equals(before)).toBe(true)
  })
})

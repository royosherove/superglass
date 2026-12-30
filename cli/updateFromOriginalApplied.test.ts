import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { EXIT } from './errors'
import { arch3d } from './host/testing'

/** updateFromOriginal on the command line: by a folder, by a server and by the path of a file. */

let root: string
let server: RunningServer

const box = (label: string): object => ({ op: 'addShape', kind: 'box', label })

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-update-copies-'))
  server = await startServer({ dir: root, port: 0, host: '127.0.0.1' })
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

describe('updateFromOriginal by superglass apply', () => {
  it.each([
    ['a folder', (id: string) => [id, '--dir', root]],
    ['a server', (id: string) => [id, '--server', server.url]],
    ['a file', (id: string) => [path.join(root, `${id}.superglass.json`)]],
  ])('brings a copy up to date by %s', async (_, by) => {
    const run = async (args: string[], ops: object[]): Promise<string> => {
      const made = await arch3d(root, args, { stdin: JSON.stringify(ops) })
      expect(made.code).toBe(EXIT.ok)
      // A next step may be offered; nothing else is said beside the answer.
      expect(made.err).toMatch(/^(Next: .*)?$/)
      return made.out
    }
    const [shop, town] = ['shop', 'town'].map((name) => `${name}-${_.split(' ')[1]}`)
    await run(['new', 'Shop', '--id', shop, '--from-ops', '-', '--dir', root], [box('Counter')])
    await run(['new', 'Town', '--id', town, '--from-ops', '-', '--dir', root], [box('Bread'), { op: 'insertDiagram', from: shop, shape: 'Bread' }])
    await run(['apply', ...by(shop), '-'], [box('Shelf')])
    expect(await run(['apply', ...by(town), '-'], [{ op: 'updateFromOriginal' }])).toContain(`Brought the copy of "Shop" (${shop}) in g1 up to date: 1 shape new\n`)
    expect(await readFile(path.join(root, `${town}.superglass.json`), 'utf8')).toContain('"Shelf"')
  }, 60_000)
})

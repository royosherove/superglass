import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { startServer } from '../server'
import { EXIT } from './errors'
import { arch3d } from './host/testing'

/** Copies that follow their originals, by commands: on a folder at the end of each command, and by a server at the latest when it ends. */

let root: string
let dir: string

const box = (label: string): object => ({ op: 'addShape', kind: 'box', label })
const live = (from: string, shape: string): object => ({ op: 'insertDiagram', from, shape, live: true })
const typed = async (args: string[], ops?: unknown): Promise<string> => {
  const { code, out, err } = await arch3d(root, args, ops === undefined ? {} : { stdin: JSON.stringify(ops) })
  expect(code, err).toBe(EXIT.ok)
  return out
}
const fileOf = (id: string): string => path.join(dir, `${id}.superglass.json`)
const textOf = (id: string): Promise<string> => readFile(fileOf(id), 'utf8')

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-copies-follow-'))
  dir = path.join(root, 'town')
  await mkdir(dir)
  const made: Array<[string, object[]]> = [
    ['bakery', [box('Oven')]],
    ['street', [box('Bread'), live('bakery', 'Bread')]],
    ['town', [box('High street'), live('street', 'High street')]],
  ]
  for (const [id, ops] of made) await typed(['new', id, '--id', id, '--from-ops', '-', '--dir', dir], ops)
}, 60_000)

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

it('a command on a folder ends once the copies have followed, a copy of a copy too, and a dry run writes nothing', async () => {
  const before = await textOf('street')
  await typed(['apply', 'bakery', '-', '--dry-run', '--dir', dir], [box('Shelf')])
  expect(await textOf('street')).toBe(before)
  const out = await typed(['apply', 'bakery', '-', '--dir', dir], [box('Shelf')])
  expect(out.split('\n').at(-1)).toBe('The copy in street follows this diagram and is brought up to date by itself. Where it is left alone, the check of street says why.')
  for (const id of ['street', 'town']) expect(await textOf(id)).toContain('"Shelf"')
  await typed(['undo', 'bakery', '--dir', dir])
  for (const id of ['street', 'town']) expect(await textOf(id)).not.toContain('"Shelf"')
})

it('and so does a command that names the file', async () => {
  await typed(['apply', fileOf('bakery'), '-'], [box('Shelf')])
  expect(await textOf('town')).toContain('"Shelf"')
  await typed(['undo', fileOf('bakery')])
  expect(await textOf('town')).not.toContain('"Shelf"')
  await typed(['new', 'bakery', '--file', fileOf('bakery'), '--replace', '--from-ops', '-'], [box('Mixer')])
  expect(await textOf('town')).toContain('"Mixer"')
})

it('a server that ends a moment after a change has the copies follow first', async () => {
  const server = await startServer({ dir, port: 0, host: '127.0.0.1' })
  try {
    await typed(['apply', 'bakery', '-', '--server', server.url], [box('Shelf')])
  } finally {
    await server.close()
  }
  expect(await textOf('town')).toContain('"Shelf"')
})

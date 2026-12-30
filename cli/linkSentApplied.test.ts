import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import { arch3d } from './host/testing'

/**
 * "linkedDiagram" on the command line: `superglass apply` links a Diagram shape to another diagram of the folder,
 * and says where the folder has none of that name. A diagram that is a file by itself knows of no folder.
 */

let root: string

const START = [{ op: 'addShape', id: 'pay', concept: 'linked-diagram', label: 'Payments' }]
const linkTo = (linkedDiagram: string): string => JSON.stringify([{ op: 'updateShape', shape: 'pay', linkedDiagram }])
const NONE = 'The workspace has no diagram "stock.superglass.json".'

const linkOf = async (file: string): Promise<unknown> => (JSON.parse(await readFile(file, 'utf8')) as { nodes: Record<string, { linkedDiagram?: string }> }).nodes.pay.linkedDiagram

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-link-sent-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('a link of a Diagram shape by superglass apply', () => {
  it('is written in a folder of diagrams, and said where the folder has none of that name', async () => {
    const at = ['--dir', root]
    expect((await arch3d(root, ['new', 'Shop', '--id', 'shop', '--from-ops', '-', ...at], { stdin: JSON.stringify(START) })).code).toBe(EXIT.ok)
    const there = await arch3d(root, ['apply', 'shop', '-', ...at], { stdin: linkTo('shop') })
    expect([there.code, there.err]).toEqual([EXIT.ok, ''])
    const none = await arch3d(root, ['apply', 'shop', '-', ...at], { stdin: linkTo('stock') })
    expect(none.code).toBe(EXIT.ok)
    expect(none.err).toContain(NONE)
    expect(await linkOf(path.join(root, 'shop.superglass.json'))).toBe('stock.superglass.json')
  })

  it('is written in a file by itself, with nothing said of a folder', async () => {
    const file = path.join(root, 'alone', 'shop.superglass.json')
    expect((await arch3d(root, ['new', 'Shop', '--file', file, '--from-ops', '-'], { stdin: JSON.stringify(START) })).code).toBe(EXIT.ok)
    const done = await arch3d(root, ['apply', file, '-'], { stdin: linkTo('stock') })
    expect([done.code, done.err, await linkOf(file)]).toEqual([EXIT.ok, '', 'stock.superglass.json'])
  })

  it('is named in the help of the operation', async () => {
    expect((await arch3d(root, ['apply', '--help', 'all'])).out).toContain('linkedDiagram (on a Diagram shape alone, concept "linked-diagram"')
  })
})

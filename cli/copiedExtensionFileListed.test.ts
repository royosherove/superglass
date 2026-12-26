import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import costs from '../src/extend/view/examples/costs.superglass-ext.json'
import { fileNameWritten } from '../src/model/fileEnds'
import type { Io } from './io'
import { run } from './run'

/**
 * `superglass extension list` on a workspace folder with no server, where a person copied the file of a view
 * into `extensions/` by hand.
 */

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'copied-extension-listed-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

it('lists a copied file under the heading of the files that could not be read, with the sentence that it is not added', async () => {
  const dir = path.join(root, 'drawings')
  await mkdir(path.join(dir, 'extensions'), { recursive: true })
  await writeFile(path.join(dir, 'extensions', fileNameWritten('extension', 'x-ledger')), JSON.stringify({ ...costs, id: 'x-ledger', name: 'Ledger' }))
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  expect(await run(['extension', 'list', '--dir', dir], io)).toBe(0)
  const lines = out.join('\n').split('\n')
  expect(lines[lines.indexOf('Files that could not be read:') + 1]).toBe('- x-ledger: its file is not read. This file was copied here and is not added. A person can move it out of this folder and add it with "Add from a file".')
  expect(lines).not.toContain('Added:')
  expect(err).toEqual([])
})

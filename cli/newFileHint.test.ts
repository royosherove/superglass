import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/**
 * After `new --file` the command line shows a next command to type. It names the new file only where the name
 * can be typed as it is said: a name that is said cut, or with a mark written out, would not find the file.
 */

const folders: string[] = []

/** What `new --file` prints on standard output, in a folder of its own. */
async function made(file: string): Promise<string[]> {
  const folder = await mkdtemp(path.join(tmpdir(), 'arch3d-new-hint-'))
  folders.push(folder)
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: () => {}, outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: folder, home: folder }
  expect(await run(['new', 'Probe', '--file', file], io)).toBe(EXIT.ok)
  return out.join('\n').split('\n')
}

afterAll(async () => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true })
})

describe('the hint after "new --file"', () => {
  it('names the file where its name is said as it is typed', async () => {
    expect((await made('./orders.superglass.json')).at(-1)).toBe(`Add to it with, for example: ${commandName()} add-shape "orders.superglass.json" --concept service --label Orders`)
  })

  it('says the command without the name where the name is said with a mark written out', async () => {
    const lines = await made(`./n${String.fromCharCode(27)}[2J x.superglass.json`)
    expect(lines[0]).toContain('Created "n\\u001b[2J x.superglass.json"')
    expect(lines.at(-1)).toBe(`Add to it with, for example: ${commandName()} add-shape <the file> --concept service --label Orders`)
  })
})

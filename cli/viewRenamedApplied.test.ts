import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/** "view" of saveView on the command line: `superglass apply` renames a saved view in a file and says so. Run in-process on a file of a folder of its own. */

let root: string

async function superglass(args: string[], stdin = ''): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => stdin,
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const viewsOf = async (file: string): Promise<Array<Record<string, unknown>>> => (JSON.parse(await readFile(file, 'utf8')) as { views: Array<Record<string, unknown>> }).views

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-view-renamed-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('a saved view renamed by superglass apply', () => {
  it('keeps its id, its camera and its mark, and the answer says both names', async () => {
    const file = path.join(root, 'shipyard.superglass.json')
    expect((await superglass(['new', 'Shipyard', '--file', file])).code).toBe(EXIT.ok)
    expect((await superglass(['apply', file, '-'], JSON.stringify([{ op: 'saveView', name: 'Deck', look: 'front', start: true }]))).code).toBe(EXIT.ok)
    const was = await viewsOf(file)
    const done = await superglass(['apply', file, '-'], JSON.stringify([{ op: 'saveView', view: 'Deck', name: 'Opening' }]))
    expect(done.code, done.err).toBe(EXIT.ok)
    expect(done.out).toContain(`Renamed the saved view ${String(was[0].id)} from "Deck" to "Opening"`)
    expect(await viewsOf(file)).toEqual([{ ...was[0], name: 'Opening' }])
  })

  it('is refused where no view has that name, with the file as it was', async () => {
    const file = path.join(root, 'shipyard.superglass.json')
    const before = await readFile(file)
    const refused = await superglass(['apply', file, '-'], JSON.stringify([{ op: 'saveView', view: 'Deck', name: 'Bow', look: 'iso' }]))
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('"view" "Deck" is not a saved view of the diagram. Saved views: "Opening"')
    expect((await readFile(file)).equals(before)).toBe(true)
  })

  it('the help of the operations names the field', async () => {
    expect((await superglass(['apply', '--help'])).out).toContain('view (the saved view to change, by its id or name: "name" is then its new name')
  })
})

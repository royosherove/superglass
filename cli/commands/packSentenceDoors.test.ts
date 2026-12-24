import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * The sentence and the name of a pack at the doors of the command line: the list of `superglass catalogue --packs`
 * writes a joiner of the sentence by its number, and the page of `superglass pack check <folder> --page` keeps
 * the non-joiner between two letters as the pack wrote it. Every row names its own workspace, and every sign
 * that nobody sees is made from its number.
 */

const HELLO = path.resolve(__dirname, '../../examples/packs/hello')
const SMALL = 'superglass-pack.json'
const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const [NON_JOINER, JOINER] = [sign(0x200c), sign(0x200d)]

/** Six packs as honest people name them, each with a sign that draws nothing where their writing needs it. */
const HONEST: Readonly<Record<string, string>> = {
  persian: sign(0x062e, 0x0627, 0x0646, 0x0647, 0x200c, 0x0647, 0x0627),
  hindi: sign(0x0915, 0x094d, 0x200d, 0x0937, 0x093e),
  family: `Home ${sign(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)}`,
  heart: `Loved ${sign(0x2764, 0xfe0f)}`,
  keycap: `Step ${sign(0x0031, 0xfe0f, 0x20e3)}`,
  braille: sign(0x2813, 0x2811, 0x2807, 0x2800, 0x2815, 0x2805),
}

/** A page from its paragraph of how to install on: the lines of the shapes, of the pictures and of the example. */
const fromInstall = (page: string): string => page.slice(page.indexOf('## Install'))

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-sentence-doors-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A copy of the example pack in a folder, with these words laid over its small file. */
function packIn(folder: string, over: Record<string, unknown>): string {
  fs.cpSync(HELLO, folder, { recursive: true })
  const small = path.join(folder, SMALL)
  fs.writeFileSync(small, JSON.stringify({ ...(JSON.parse(fs.readFileSync(small, 'utf8')) as Record<string, unknown>), ...over }))
  return folder
}

/** Runs the command with these words. Nothing listens on port 1, so no row finds an app that it was not pointed at. */
async function superglass(...args: string[]): Promise<{ code: number; out: string; err: string }> {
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
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

describe('the sentence of a pack at the doors of the command line', () => {
  it('catalogue --packs writes each joiner between two letters of the sentence by its number, as it writes the name on the same line', async () => {
    const workspace = path.join(root, 'ws-list')
    packIn(path.join(workspace, 'packs', 'lantern'), { name: `Lamp${NON_JOINER}light`, about: `Works off${NON_JOINER}line and is re${JOINER}used.` })
    const listed = await superglass('catalogue', '--packs', '--dir', workspace)
    expect(listed.code).toBe(EXIT.ok)
    expect(listed.err).toBe('')
    expect(listed.out).toContain('- "lantern": "Lamp\\u200clight", release "1.0.0", 2 shapes and 3 pictures. "Works off\\u200cline and is re\\u200dused."')
    expect(listed.out).not.toContain(NON_JOINER)
    expect(listed.out).not.toContain(JOINER)
  })

  it('pack check --page prints the heading and the quotation with the non-joiner itself, --json says that page letter for letter, and the card of the same folder writes the name by its number', async () => {
    const folder = packIn(path.join(root, 'lantern-page'), { name: `Lamp${NON_JOINER}light`, about: `Reads half${NON_JOINER}way.` })
    const printed = await superglass('pack', 'check', folder, '--page')
    expect(printed.code).toBe(EXIT.ok)
    expect(printed.out.split('\n\n').slice(0, 2)).toEqual([`# Lamp${NON_JOINER}light`, `> Reads half${NON_JOINER}way.`])
    const { page } = JSON.parse((await superglass('pack', 'check', folder, '--json', '--page')).out) as { page: string }
    expect(page).toBe(`${printed.out}\n`)
    const card = await superglass('pack', 'check', folder)
    expect(card.code).toBe(EXIT.ok)
    expect(card.out).toContain('"Lamp\\u200clight"')
    expect(card.out).not.toContain(NON_JOINER)
  })

  it('gives each of six honest packs its line of the list and its page as before, with the lines of the shapes and of the pictures unchanged', async () => {
    const workspace = path.join(root, 'ws-honest')
    for (const [id, name] of Object.entries(HONEST)) packIn(path.join(workspace, 'packs', id), { name })
    const listed = await superglass('catalogue', '--packs', '--dir', workspace)
    expect(listed.code).toBe(EXIT.ok)
    const ofTheExample = fromInstall((await superglass('pack', 'check', HELLO, '--page')).out)
    expect(ofTheExample).toContain('## Shapes')
    for (const id of Object.keys(HONEST)) {
      expect(listed.out.split('\n').filter((line) => line.startsWith(`- "${id}": `))).toHaveLength(1)
      const page = await superglass('pack', 'check', path.join(workspace, 'packs', id), '--page')
      expect(page.code).toBe(EXIT.ok)
      expect(page.out.startsWith('# ')).toBe(true)
      expect(fromInstall(page.out)).toBe(ofTheExample)
    }
  })
})

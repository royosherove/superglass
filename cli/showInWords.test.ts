import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { showLines } from '../src/api/fields'
import { parseDocument } from '../src/model/validate'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `show` prints a document as JSON without being asked for --json. What it prints is held as all JSON of the
 * command line is: a mark that a terminal obeys or that no person sees is written as its escape, a parser reads
 * the same document, and a document that holds no such mark is printed to the byte as its file keeps it.
 */

const folders: string[] = []

/** What a command line prints on standard output, in a folder of its own with no server to ask. */
async function printed(args: string[], folder: string): Promise<string> {
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: () => {}, outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: folder, home: folder }
  expect(await run(args, io)).toBe(EXIT.ok)
  return out.join('\n')
}

/** A diagram file with one shape, as the command line makes it: its path and its text. */
async function diagramFile(name: string, label: string): Promise<{ file: string; text: string }> {
  const folder = await mkdtemp(path.join(tmpdir(), 'arch3d-show-in-words-'))
  folders.push(folder)
  const file = path.join(folder, 'shown.superglass.json')
  await printed(['new', name, '--file', file], folder)
  await printed(['add-shape', file, '--concept', 'service', '--label', label], folder)
  return { file, text: await readFile(file, 'utf8') }
}

afterAll(async () => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true })
})

describe('"show" without --json', () => {
  it('writes a mark that turns the order of a line and a letter that no person sees as escapes: a parser reads the same document', async () => {
    const unseen = `${String.fromCodePoint(0x202e)}${String.fromCodePoint(0xe0041)}`
    const honest = await diagramFile('Orders', 'Payments')
    const text = honest.text.replace('"Orders"', JSON.stringify(`Orders${unseen}`)).replace('"Payments"', JSON.stringify(`Pay${unseen}ments`))
    expect(text.split(unseen)).toHaveLength(3)
    await writeFile(honest.file, text)
    const shown = await printed(['show', honest.file], path.dirname(honest.file))
    expect(shown).not.toContain(unseen[0])
    expect(showLines(shown)).toBe(shown)
    expect(shown).toContain('"Orders\\u202e\\udb40\\udc41"')
    expect(parseDocument(shown)).toEqual(parseDocument(text))
  })

  it('prints a document that holds no such mark to the byte as its file keeps it', async () => {
    const { file, text } = await diagramFile('Zahlung für Bücher', 'Team 👩‍💻 ❤️ سلام\nsecond line')
    expect(await printed(['show', file], path.dirname(file))).toBe(text)
  })
})

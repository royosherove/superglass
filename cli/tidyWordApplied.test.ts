import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { marketFile, TIDY_ALONE, tidiedInMemory } from '../src/api/testing/marketStalls'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `layout` with "connectorsOnly" by `apply` on the path of a file: the file that a tidy leaves is the file of
 * the same drawing tidied in memory, the command shows the sentence of the operation, a tidy that changes
 * connectors is one write and one step to undo, and a dry run and a tidy that changes nothing write no file.
 */

const FILE = `market${TECH.drawing.read[0]}`

let root: string
let made = 0

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'tidy-word-applied-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A folder of its own that holds the market's file with this text. */
function folderOf(text: string): string {
  const dir = path.join(root, `case-${++made}`)
  mkdirSync(dir)
  writeFileSync(path.join(dir, FILE), text)
  return dir
}

/** What the command answers in this folder. */
async function command(dir: string, args: string[], stdin = ''): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => stdin, env: {}, cwd: dir, home: path.join(root, 'home') }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** The sentence of a result as the command shows it in a line: without its full stop. */
const shown = (say: string | undefined): string => `${say?.slice(0, -1)}`
const tidy = (dir: string, ...flags: string[]): ReturnType<typeof command> => command(dir, ['apply', FILE, '-', ...flags], JSON.stringify([TIDY_ALONE]))
/** Every file of the folder with what it holds: a step to undo lies among them. */
const held = (dir: string): Record<string, string> => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => [entry.name, readFileSync(path.join(entry.parentPath, entry.name), 'utf8')]))

describe('apply by a path: a tidy of the connectors alone', () => {
  it('writes the file that the operation gives in memory, shows its sentence, and keeps one step that undo takes back to the bytes before', async () => {
    const text = marketFile()
    const dir = folderOf(text)
    const ran = await tidy(dir)
    expect(ran.code, ran.err).toBe(EXIT.ok)
    const inMemory = tidiedInMemory(text)
    expect(ran.out.split('\n')[0]).toBe(shown(inMemory.result.say))
    const written = readFileSync(path.join(dir, FILE), 'utf8')
    expect(written).toBe(inMemory.text)
    // The file that this door wrote, opened and written again: the same bytes.
    const again = parseDocument(written)
    expect(again.repairs).toBe(0)
    expect(serializeDocument(again.doc)).toBe(written)
    expect(Object.keys(held(dir))).toHaveLength(2)
    expect((await command(dir, ['undo', FILE])).code).toBe(EXIT.ok)
    expect(readFileSync(path.join(dir, FILE), 'utf8')).toBe(text)
  })

  it('the answer as JSON names the connectors that changed and carries the sentence', async () => {
    const text = marketFile()
    const ran = await tidy(folderOf(text), '--json')
    expect((JSON.parse(ran.out) as { results: unknown[] }).results).toEqual([tidiedInMemory(text).result])
  })

  it('a dry run shows the sentence and writes nothing', async () => {
    const text = marketFile()
    const dir = folderOf(text)
    const ran = await tidy(dir, '--dry-run')
    expect(ran.code, ran.err).toBe(EXIT.ok)
    expect(ran.out.split('\n')[0]).toBe(shown(tidiedInMemory(text).result.say))
    expect(held(dir)).toEqual({ [FILE]: text })
  })

  it('a tidy that changes nothing writes no file and says so', async () => {
    const tidyAlready = tidiedInMemory(marketFile()).text
    const dir = folderOf(tidyAlready)
    const ran = await tidy(dir)
    expect(ran.code, ran.err).toBe(EXIT.ok)
    expect(ran.out.split('\n')[0]).toBe('The connectors are tidy already: nothing changed')
    expect(held(dir)).toEqual({ [FILE]: tidyAlready })
  })
})

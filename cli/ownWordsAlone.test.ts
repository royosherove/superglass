import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { describeFactory } from '../src/api'
import { factoryTextTyped } from '../src/factory/whileQuiet'
import { createDocument } from '../src/model/defaults'
import { builtWords, builtWordsTyped } from '../src/solid/words'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/** What the command line answers names its own commands, and no tool that only an agent with MCP has. */

/** The name of a tool of the MCP server: words joined by low lines, one of them what it works on. */
const TOOL = /\b[a-z]+(?:_[a-z]+)*_(?:diagram|scenario|catalogue|factory|view|ops)\b/

let root: string

/** The folder of the diagrams, which every command here names, and so does every command that its answer names. */
const folder = (): string => path.join(root, 'diagrams')

async function typed(...args: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_PORT: '1' }, cwd: root, home: path.join(root, 'home') }
  return { code: await run([...args, '--dir', folder()], io), out: out.join('\n') }
}

const LOAF = { op: 'addShape', label: 'Loaf', parts: { superglass: 'shape/1', parts: [{ is: 'box', at: [0, 20, 0], size: [80, 40, 40] }] } }

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'own-words-'))
  await mkdir(path.join(root, 'home'))
  await writeFile(path.join(root, 'loaf.json'), JSON.stringify([LOAF]))
  await writeFile(path.join(root, 'oven.json'), JSON.stringify([{ op: 'addShape', kind: 'roundedBox', label: 'Oven' }]))
  expect((await typed('new', 'Bakery', '--id', 'bakery', '--from-ops', path.join(root, 'oven.json'))).code).toBe(EXIT.ok)
})

describe('a drawing of plain shapes', () => {
  it('is told by "factory" with the command that checks how it is drawn, in words and as JSON', async () => {
    const { code, out } = await typed('factory', 'bakery')
    expect(code).toBe(EXIT.ok)
    expect(out.split('\n')[0]).toContain(`, and ${commandName()} check "bakery" --dir "${folder()}" still checks how it is drawn. `)
    expect(out).not.toMatch(TOOL)
    expect(JSON.parse((await typed('factory', 'bakery', '--json')).out).text.trimEnd()).toBe(out)
  })
})

describe('the check of a drawing of plain shapes', () => {
  it('says in one sentence that it is not read as a factory and which command says the rest, after what it says of the picture', async () => {
    const { code, out } = await typed('check', 'bakery')
    expect(code).toBe(EXIT.ok)
    expect(out).toMatch(/^Nothing to fix: /)
    expect(out.split('\n\n').slice(1)).toEqual([`Not read as a factory: nothing in it says how work runs (${commandName()} factory "bakery" --dir "${folder()}").`])
  })
})

describe('a shape of parts', () => {
  it('is answered with the command that shows it standing, in words and as JSON', async () => {
    const seen = `To see it standing: ${commandName()} screenshot "bakery" --dir "${folder()}" --view 3d`
    const said = await typed('apply', 'bakery', path.join(root, 'loaf.json'), '--dry-run')
    expect(said.code, said.out).toBe(EXIT.ok)
    expect(said.out).toContain(seen)
    expect(said.out).not.toMatch(TOOL)
    expect(JSON.parse((await typed('apply', 'bakery', path.join(root, 'loaf.json'), '--dry-run', '--json')).out).results[0].say).toContain(`${seen}.`)
  })
})

describe('the same sentences for whoever asks by MCP or over HTTP', () => {
  it('name the tools', () => {
    const doc = createDocument('Bakery')
    expect(describeFactory(doc)).toContain(', and check_diagram still checks how it is drawn. ')
    expect(builtWords('Loaf', 1, 12, { width: 80, height: 40, depth: 40 })).toMatch(/ To see it standing: screenshot_diagram in "3d"\.$/)
  })

  it('are turned for the command line where the app wrote them, and never in a name of the drawing', () => {
    const named = builtWords('To see it standing: screenshot_diagram in "3d".', 1, 12, { width: 80, height: 40, depth: 40 })
    expect(builtWordsTyped(named, 'superglass screenshot bakery')).toBe(named.replace(/screenshot_diagram in "3d"\.$/, 'superglass screenshot bakery.'))
    const text = 'Parts\n  n1 "Nothing in this drawing says how work runs, and check_diagram still checks how it is drawn."'
    expect(factoryTextTyped(text, 'superglass check bakery')).toBe(text)
  })
})

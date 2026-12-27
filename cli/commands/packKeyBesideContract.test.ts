import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lay, SVG } from '../../server/packInstall/testing/laid'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { markWritten } from '../../src/model/formatMarks'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * A pack that says a key beside the contract under "extensions": `pack check` says one line Left out and ends
 * with 1, an install from its folder writes it as before, a second install finds it installed already, and
 * its row in the list of packs carries the sentence.
 */

const LOOM = JSON.stringify({ name: 'Loom', hint: 'Weaves what the wheel spun', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
const SENTENCE = 'Beside "contract", "brings.extensions" says "files" and 1 other key: this app reads the contract alone there, and the rest was left.'

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'weaving-beside-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A pack "weaving" with one shape and one picture; `extensions` is the word that its small file says under that key. */
function weaving(under: string, extensions: Record<string, unknown>): string {
  const brings = { shapes: { contract: 1 }, icons: { contract: 1 }, extensions }
  return lay(path.join(root, under, 'weaving'), { [PACK_FILE]: JSON.stringify({ format: markWritten('pack'), version: 1, name: 'Weaving', brings }), shapes: { 'loom.json': LOOM }, icons: { 'shuttle.svg': SVG } })
}

/** Runs `pack` with these arguments, with nobody at a terminal. */
async function ran(args: string[]): Promise<{ code: number; out: string[] }> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(text), err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
  const code = await run(['pack', ...args], io)
  return { code, out: said.join('\n').split('\n') }
}

/** Every name under a folder, with the bytes of each file. */
const written = (folder: string): string[] => (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => (fs.statSync(path.join(folder, name)).isFile() ? `${name} ${fs.readFileSync(path.join(folder, name)).toString('hex')}` : name))

describe('a pack that says a key beside the contract under "extensions"', () => {
  it('pack check says one line Left out and ends with 1', async () => {
    const { code, out } = await ran(['check', weaving('check', { contract: 1, files: ['x-threads'], order: 2 })])
    expect(out.filter((line) => line.startsWith('  Left out: ') && line.includes('Beside'))).toEqual([`  Left out: ${SENTENCE}`])
    expect(code).toBe(EXIT.failed)
  })

  it('is installed from its folder as the same pack without the key is, and a second install finds it installed already', async () => {
    const [plain, beside] = ['ws-plain', 'ws-beside'].map((name) => path.join(root, name))
    for (const workspace of [plain, beside]) fs.mkdirSync(workspace)
    expect((await ran(['install', weaving('plain', { contract: 1 }), '--dir', plain, '--yes'])).code).toBe(EXIT.ok)
    const from = weaving('beside', { contract: 1, files: ['x-threads'], order: 2 })
    const first = await ran(['install', from, '--dir', beside, '--yes'])
    expect(first.code).toBe(EXIT.ok)
    expect(first.out).toContain(`  Left out: ${SENTENCE}`)
    const names = (folder: string): string[] => written(path.join(folder, 'packs')).map((line) => line.split(' ')[0])
    expect(names(beside)).toEqual(names(plain))
    const before = written(path.join(beside, 'packs'))
    const again = await ran(['install', from, '--dir', beside, '--yes'])
    expect(again.code).toBe(EXIT.ok)
    expect(again.out.join('\n')).toContain('Installed already')
    expect(written(path.join(beside, 'packs'))).toEqual(before)
    const listed = await ran(['list', '--dir', beside])
    expect(listed.out).toContain(`  Left out: ${SENTENCE}`)
  })
})

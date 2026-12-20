import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/** `superglass pack check` of a pack that brings an icon set: the card says the set and what it holds, or why it was left. */

const HELLO = path.resolve(__dirname, '../../examples/packs/hello')
const SLATE = path.resolve(__dirname, '../../builtin/slate/iconSet')
const SMALL = 'superglass-pack.json'
const GRAMMAR = JSON.stringify({ paper: '#ffffff', ink: '#1b2a4a' })

let root: string
let agent: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pack-check-set-'))
  agent = await readFile(path.join(SLATE, 'agent.svg'), 'utf8')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

async function check(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
  const code = await run(['pack', 'check', ...args], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** A copy of the example pack that also says it brings an icon set, with the files of the set laid into its folder `iconSet`. */
async function helloWithSet(name: string, files: Record<string, string>): Promise<string> {
  const folder = path.join(root, name)
  await cp(HELLO, folder, { recursive: true })
  const small = JSON.parse(await readFile(path.join(folder, SMALL), 'utf8')) as { brings: Record<string, unknown> }
  await writeFile(path.join(folder, SMALL), JSON.stringify({ ...small, brings: { ...small.brings, iconSet: { contract: 1 } } }))
  await mkdir(path.join(folder, 'iconSet'))
  for (const [file, text] of Object.entries(files)) await writeFile(path.join(folder, 'iconSet', file), text)
  return folder
}

describe('superglass pack check of a pack with an icon set', () => {
  it('says that the pack brings an icon set and what the set holds, and that the app takes the pack, exit 0', async () => {
    const folder = await helloWithSet('with-set', { 'agent.svg': agent, 'grammar.json': GRAMMAR })
    const said = await check(folder)
    const lines = said.out.split('\n')
    expect(lines).toContain('  Brings 2 shapes, 1 with its own picture, 3 more pictures and an icon set.')
    expect(lines.filter((line) => line.startsWith('  Icon set: '))).toEqual([expect.stringMatching(/^ {2}Icon set: 1 picture of its own, [0-9]+ from its grammar\.$/)])
    expect(lines.at(-1)).toBe('Superglass takes this pack.')
    expect(said).toMatchObject({ code: EXIT.ok, err: '' })
    const json = JSON.parse((await check(folder, '--json')).out) as { taken: boolean; packs: { iconSet?: string; shapes: number; icons: number; left: string[] }[] }
    expect(json).toMatchObject({ taken: true, packs: [{ shapes: 2, icons: 3, left: [], iconSet: expect.stringMatching(/^1 picture of its own/) }] })
  })

  it('takes a pack that brings an icon set alone', async () => {
    const folder = path.join(root, 'set-alone')
    await mkdir(path.join(folder, 'iconSet'), { recursive: true })
    await writeFile(path.join(folder, SMALL), JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Blueprint', brings: { iconSet: { contract: 1 } } }))
    await writeFile(path.join(folder, 'iconSet/grammar.json'), GRAMMAR)
    const said = await check(folder)
    expect(said.out.split('\n')).toEqual(['"set-alone": "Blueprint"', '  Brings 0 shapes, 0 pictures and an icon set.', expect.stringMatching(/^ {2}Icon set: 0 pictures of its own, [0-9]+ from its grammar\.$/), 'Superglass takes this pack.'])
    expect(said.code).toBe(EXIT.ok)
  })

  it('says under Left out why a set was left, takes the rest of the pack and ends 1', async () => {
    const grouped = agent.replace('<path', '<g><path').replace('</svg>', '</g></svg>')
    const folder = await helloWithSet('set-left', { 'agent.svg': grouped })
    const said = await check(folder)
    const lines = said.out.split('\n')
    expect(lines).toContain('  Brings 2 shapes, 1 with its own picture, and 3 more pictures.')
    const leftOut = lines.filter((line) => line.startsWith('  Left out: '))
    expect(leftOut[0]).toBe(`  Left out: The icon set of this pack was left: a set is taken whole or not at all, and no picture of it is redrawn: each must be written in the artwork format. The check of an icon set found 1 fault.`)
    expect(leftOut.slice(1)).toEqual([expect.stringMatching(/^ {2}Left out: Icon set: "iconSet\/agent\.svg" is not written as a set keeps a picture: /)])
    expect(lines.join('\n')).not.toMatch(/ {2}Icon set:|and an icon set/)
    expect(lines.at(-1)).toBe(`Superglass takes this pack, but not everything in it: see the ${leftOut.length} lines that begin with Left out.`)
    expect(said.code).toBe(EXIT.failed)
    const json = JSON.parse((await check(folder, '--json')).out) as { packs: Record<string, unknown>[] }
    expect(Object.hasOwn(json.packs[0], 'iconSet')).toBe(false)
    expect(json).toMatchObject({ taken: true, packs: [{ shapes: 2, icons: 3 }] })
  })

  it('writes a mark that is drawn as nothing in the name of a file of a set by its number, on the card and in --json', async () => {
    // The joiner, the blank of braille and the selector of an emoji.
    const marks = [0x200d, 0x2800, 0xfe0f].map((mark) => String.fromCodePoint(mark))
    const folder = await helloWithSet('set-marks', { [`a${marks.join('b')}c.svg`]: agent })
    const sentence = 'Icon set: There is no concept "a\\u200db\\u2800b\\ufe0fc".'
    const plain = await check(folder)
    const json = await check(folder, '--json')
    expect(plain.out.split('\n')).toContain(`  Left out: ${sentence}`)
    expect((JSON.parse(json.out) as { packs: { left: string[] }[] }).packs[0].left).toContain(sentence)
    for (const mark of marks) expect(plain.out + json.out).not.toContain(mark)
  })

  it('counts the keys of grammar.json that no grammar has, and names none of them on the card or in --json', async () => {
    const folder = await helloWithSet('set-keys', { 'grammar.json': JSON.stringify({ paper: '#ffffff', ink: '#1b2a4a', madeupone: 1, madeuptwo: 2, madeupthree: 3 }) })
    const plain = await check(folder)
    const json = await check(folder, '--json')
    expect(plain.out.split('\n')).toContain('  Left out: Icon set: The grammar says 3 fields that a grammar does not have. Its fields: paper, ink, pen, dash, corner, frames, sign.')
    expect((JSON.parse(json.out) as { packs: { left: string[] }[] }).packs[0].left.at(-1)).toBe('Icon set: The grammar says 3 fields that a grammar does not have. Its fields: paper, ink, pen, dash, corner, frames, sign.')
    expect([plain.out, plain.err, json.out, json.err].join('\n')).not.toContain('madeup')
  })
})

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `superglass pack check` and `superglass pack install` of packs whose pictures hold a word: both say in one
 * line of the card how many words became paths, an install writes the pictures without a text element, and a
 * picture whose word is not kept whole is one line to look at. Asked by the command line and its output alone.
 * Held with the packs of a made-up bindery.
 */

const XMLNS = 'xmlns="http://www.w3.org/2000/svg"'
const worded = (letters: string): string => `<svg ${XMLNS} viewBox="0 0 120 80"><rect x="4" y="4" width="112" height="72" fill="#ece3d2" data-role="body"/><text x="12" y="48" font-size="14" fill="#2c2a35" data-raise="1">${letters}</text></svg>`
const PLAIN = `<svg ${XMLNS} viewBox="0 0 8 8"><rect width="8" height="8" fill="#2f6fde"/></svg>`
const small = (name: string): string => JSON.stringify({ format: 'superglass-pack', version: 1, name, about: 'Made up for a row.', brings: { icons: { contract: 1 }, shapes: { contract: 1 } } })
const QUIRE = JSON.stringify({ name: 'Quire', hint: 'One quire of a book', group: 'Work and code', kind: 'box' })
const WORDS_LINE = /^ {2}Words in pictures: 2 <text> elements were laid as \d+ paths of the outlines of 9 letters in the app's monospace font; the words are not kept as text\.$/m

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pack-worded-pictures-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** Lays a pack of one shape with its picture and one picture to place. */
async function pack(folder: string, name: string, shapePicture: string, icon: string): Promise<string> {
  const files = { 'superglass-pack.json': small(name), 'shapes/quire.json': QUIRE, 'shapes/quire.svg': shapePicture, 'icons/spine.svg': icon }
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(folder, file)), { recursive: true })
    await writeFile(path.join(folder, file), text)
  }
  return folder
}

async function command(...args: string[]): Promise<{ code: number; out: string }> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(text), err: (text) => said.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
  return { code: await run(['pack', ...args], io), out: said.join('\n') }
}

async function workspace(name: string): Promise<string> {
  const dir = path.join(root, name)
  await mkdir(dir, { recursive: true })
  return dir
}

describe('pack check of a pack whose pictures hold a word', () => {
  it('says in one line under the line of what the pack brings how many words became paths, and exits with 0', async () => {
    const { code, out } = await command('check', await pack(path.join(root, 'checked', 'bindery'), 'Bindery', worded('Quire'), worded('Glue')))
    expect(code).toBe(EXIT.ok)
    expect(out).toMatch(WORDS_LINE)
    const lines = out.split('\n')
    expect(lines[lines.findIndex((line) => WORDS_LINE.test(line)) - 1]).toMatch(/^ {2}Brings /)
    expect(out).not.toMatch(/Left out|To look at|Quire<|Glue</)
  })

  it('says one line to look at for a picture whose word has 41 letters, and one that an install does not write it, never that it is left out, and exits with 0', async () => {
    const { code, out } = await command('check', await pack(path.join(root, 'long', 'bindery'), 'Bindery', worded('q'.repeat(41)), PLAIN))
    expect(code).toBe(EXIT.ok)
    expect(out.split('\n').filter((line) => line.includes('quire.svg'))).toEqual([`  ${LEFT_SAYS.notWritten([{ file: '"shapes/quire.svg"', why: 'words' }])}`, '  To look at: "shapes/quire.svg" is drawn without its words: a picture keeps a word only as paths of its letters. A <text> element was left out: it has more than 40 letters.'])
    expect(out).not.toContain('Left out')
    expect(out).not.toContain('q'.repeat(41))
  })

  it('says one line to look at for a picture that is too heavy once its word is paths, and none for one that is not', async () => {
    const full = (letters: string, bytes: number): string => { const picture = worded(letters); return picture.replace('<text', `${' '.repeat(bytes - picture.length)}<text`) }
    const { code, out } = await command('check', await pack(path.join(root, 'heavy', 'bindery'), 'Bindery', full('Quire', 199_900), full('Glue', 190_000)))
    expect(code).toBe(EXIT.ok)
    expect(out.split('\n').filter((line) => /To look at|Left out/.test(line))).toEqual(['  To look at: "shapes/quire.svg" is drawn without its words: a picture keeps a word only as paths of its letters. With those paths it is more than 200,000 bytes, the most a picture may be.'])
    expect(out).toContain('Words in pictures: 1 <text> element was laid')
  })

  it('says no line of words for a pack without a text element', async () => {
    const { code, out } = await command('check', await pack(path.join(root, 'plain', 'bindery'), 'Bindery', PLAIN, PLAIN))
    expect(code).toBe(EXIT.ok)
    expect(out).not.toContain('Words in pictures')
  })
})

describe('pack install of a pack whose pictures hold a word', () => {
  it('says the line of the words in its list, writes both pictures without a text element, and says at a second install that the pack is installed already', async () => {
    const from = await pack(path.join(root, 'from', 'bindery'), 'Bindery', worded('Quire'), worded('Glue'))
    const dir = await workspace('ws-one')
    const first = await command('install', from, '--dir', dir, '--yes')
    expect(first.code).toBe(EXIT.ok)
    expect(first.out).toMatch(WORDS_LINE)
    for (const file of ['shapes/quire.svg', 'icons/spine.svg']) {
      const written = await readFile(path.join(dir, 'packs', 'bindery', file), 'utf8')
      expect(written).toContain('<path d="')
      expect(written.replace(/<(svg|rect|path)\b[^<>]*>|\s/g, '')).toBe('</svg>')
    }
    const second = await command('install', from, '--dir', dir, '--yes')
    expect(second.code).toBe(EXIT.ok)
    expect(second.out).toContain('installed already')
  })

  it('installs three packs of one folder, the one in the middle with a word', async () => {
    const several = path.join(root, 'several')
    await pack(path.join(several, 'awl'), 'Awl', PLAIN, PLAIN)
    await pack(path.join(several, 'bone-folder'), 'Bone folder', worded('Quire'), worded('Glue'))
    await pack(path.join(several, 'press'), 'Press', PLAIN, PLAIN)
    const dir = await workspace('ws-three')
    const { code, out } = await command('install', several, '--dir', dir, '--yes')
    expect(code).toBe(EXIT.ok)
    expect(out.match(/Words in pictures/g)).toHaveLength(1)
    for (const id of ['awl', 'bone-folder', 'press']) expect(await readFile(path.join(dir, 'packs', id, 'shapes/quire.svg'), 'utf8')).toContain('<svg')
    expect(await readFile(path.join(dir, 'packs', 'bone-folder', 'shapes/quire.svg'), 'utf8')).not.toContain('<text')
  })

  it('leaves a picture whose word has 41 letters out by the reason of the words', async () => {
    const from = await pack(path.join(root, 'from-long', 'bindery'), 'Bindery', worded('q'.repeat(41)), PLAIN)
    const { out } = await command('install', from, '--dir', await workspace('ws-long'), '--dry-run')
    expect(out).toContain('1 picture was left: "shapes/quire.svg" holds a word that cannot be kept: one line of plain letters, in no group, 40 at most, 200 a picture.')
    expect(out).not.toContain('q'.repeat(41))
  })
})

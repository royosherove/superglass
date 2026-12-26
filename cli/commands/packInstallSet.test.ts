import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { openExtensionShelf } from '../../server/extensions'
import { WRITE_SAYS } from '../../server/packInstall/write'
import grammarSet from '../../src/extend/icons/examples/blueprint-grammar.superglass-ext.json'
import { typedLine } from '../ask'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `superglass pack install` and `pack remove` of a pack that brings an icon set: the card over the question names
 * the set, a set that is left is said there in the words of `pack check`, and a remove says that the set goes too.
 */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))

const SMALL = 'superglass-pack.json'
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>'
const GRAMMAR = JSON.stringify({ paper: '#ffffff', ink: '#1b2a4a' })
const AGENT = fs.readFileSync(path.resolve(__dirname, '../../builtin/slate/iconSet/agent.svg'), 'utf8')
const WAITS = 'It changes no drawing until you choose it.'
const GOES_TOO = 'Its icon set goes with it: a drawing that uses the set is drawn with Icon tiles until the pack is back.'
const SHARED = '  Left out: The icon set of this pack was left: File, Extensions keeps an icon set under the id "x-mine" (added, offered or taken out), and two icon sets cannot share an id. Give this pack\'s folder another name to use its icon set.'

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-install-set-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

beforeEach(() => {
  vi.mocked(typedLine).mockReset()
  vi.mocked(typedLine).mockResolvedValue('')
})

function fresh(name: string): string {
  made += 1
  const folder = path.join(root, `${name}-${made}`)
  fs.mkdirSync(folder)
  return folder
}

/** A pack "mine" with one picture to place and these files in its folder of an icon set; with `set` null it says no set. */
function pack(set: Record<string, string> | null, folder = path.join(fresh('from'), 'mine')): string {
  const brings = { icons: { contract: 1 }, ...(set && { iconSet: { contract: 1 } }) }
  fs.mkdirSync(path.join(folder, 'icons'), { recursive: true })
  fs.writeFileSync(path.join(folder, SMALL), JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Mine', brings }))
  fs.writeFileSync(path.join(folder, 'icons', 'crate.svg'), SVG)
  for (const [file, text] of Object.entries(set ?? {})) {
    fs.mkdirSync(path.join(folder, 'iconSet'), { recursive: true })
    fs.writeFileSync(path.join(folder, 'iconSet', file), text)
  }
  return folder
}

interface Ran {
  code: number
  out: string[]
  err: string
  /** What was said, in the order it was said: `out` or `err` before each text. */
  said: string[]
}

/** Runs `pack` with these arguments; `typed` is the line of a person at a terminal, and without it nobody is there to ask. */
async function ran(args: string[], typed?: string): Promise<Ran> {
  const said: string[] = []
  if (typed !== undefined) vi.mocked(typedLine).mockResolvedValueOnce(typed)
  const io: Io = { out: (text) => said.push(`out ${text}`), err: (text) => said.push(`err ${text}`), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root, ...(typed !== undefined && { inIsTerminal: true, errIsTerminal: true }) }
  const code = await run(['pack', ...args], io)
  const of = (stream: string): string => said.filter((text) => text.startsWith(stream)).map((text) => text.slice(4)).join('\n')
  return { code, out: of('out').split('\n'), err: of('err'), said }
}

/** Runs another command of the app with nobody at a terminal: the lines that it printed. */
async function ranCommand(args: string[]): Promise<string[]> {
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
  await run(args, io)
  return out.join('\n').split('\n')
}

/** The lines that a card says of an icon set: what it holds, or why it was left. */
const ofTheSet = (lines: readonly string[]): string[] => lines.filter((line) => line.startsWith('  Icon set: ') || line.startsWith('  Left out: ')).map((line) => line.trim())

describe('superglass pack install of a pack that brings an icon set', () => {
  it('names the set on the card over the question and says that it changes no drawing, then writes the set', async () => {
    const folder = pack({ 'agent.svg': AGENT, 'grammar.json': GRAMMAR })
    const workspace = fresh('ws')
    const asked = await ran(['install', folder, '--dir', workspace], 'y')
    const [set] = ofTheSet(asked.out)

    expect(asked.code).toBe(EXIT.ok)
    expect(asked.out).toContain('  Brings 0 shapes, 1 picture and an icon set.')
    expect(set).toMatch(new RegExp(`^Icon set: 1 picture of its own, [0-9]+ from its grammar\\. ${WAITS.replace(/\./g, '\\.')}$`))
    expect(asked.out).toContain('  Writes 4 files into "packs/mine".')
    // The card stands before the question.
    expect(asked.said.findIndex((text) => text.includes(WAITS))).toBeLessThan(asked.said.findIndex((text) => text.startsWith('err Install this pack into')))
    expect(fs.readdirSync(path.join(workspace, 'packs', 'mine', 'iconSet')).sort()).toEqual(['agent.svg', 'grammar.json'])
  })

  it('says of a pack what pack check says of it: the same sentence of a set that is taken, and the same lines of one that is left', async () => {
    const sets: Record<string, string>[] = [{ 'agent.svg': AGENT, 'grammar.json': GRAMMAR }, { 'agent.svg': SVG }, { 'grammar.json': '{ not a grammar' }]
    for (const set of sets) {
      const folder = pack(set)
      const checked = ofTheSet((await ran(['check', folder, '--dir', fresh('ws')])).out)
      const installed = ofTheSet((await ran(['install', folder, '--dir', fresh('ws'), '--dry-run'])).out)

      expect(checked.length).toBeGreaterThan(0)
      expect(installed.map((line) => line.replace(` ${WAITS}`, ''))).toEqual(checked)
    }
  })

  it('writes no file of a set that was left, says why on the card, and installs the rest', async () => {
    const workspace = fresh('ws')
    const done = await ran(['install', pack({ 'agent.svg': SVG }), '--dir', workspace, '--yes'])

    expect(done.code).toBe(EXIT.ok)
    expect(done.out.join('\n')).toContain('  Left out: The icon set of this pack was left: a set is taken whole or not at all')
    expect(done.out.join('\n')).not.toContain(WAITS)
    expect(done.out).toContain('  Writes 2 files into "packs/mine".')
    expect(fs.readdirSync(path.join(workspace, 'packs', 'mine')).sort()).toEqual(['icons', SMALL])
  })

  it('says before the question that the set is left where the shelf of the workspace holds its id, and installs the rest', async () => {
    const workspace = fresh('ws')
    expect((await openExtensionShelf(workspace)).put({ ...grammarSet, id: 'x-mine', name: 'Set of the shelf' }, 'person', { accept: true })).toMatchObject({ ok: true })
    const asked = await ran(['install', pack({ 'agent.svg': AGENT, 'grammar.json': GRAMMAR }), '--dir', workspace], 'y')

    expect(asked.code).toBe(EXIT.ok)
    expect(asked.out).toContain(SHARED)
    expect(asked.out.join('\n')).not.toContain(WAITS)
    expect(asked.said.findIndex((text) => text.includes(SHARED))).toBeLessThan(asked.said.findIndex((text) => text.startsWith('err Install this pack into')))
    expect(asked.out).toContain('  Writes 2 files into "packs/mine".')
    expect(fs.readdirSync(path.join(workspace, 'packs', 'mine')).sort()).toEqual(['icons', SMALL])
  })
})

describe('superglass pack remove of a pack that brings an icon set', () => {
  it('says in the question that the set goes with the pack; where nobody is asked, with what was removed', async () => {
    const workspace = fresh('ws')
    const folder = pack({ 'grammar.json': GRAMMAR })
    await ran(['install', folder, '--dir', workspace, '--yes'])
    const asked = await ran(['remove', 'mine', '--dir', workspace], 'y')

    expect(asked.code).toBe(EXIT.ok)
    expect(asked.err.split('\n')).toContain(GOES_TOO)
    expect(asked.out).not.toContain(GOES_TOO)

    await ran(['install', folder, '--dir', workspace, '--yes'])
    const unasked = await ran(['remove', 'mine', '--dir', workspace, '--yes'])
    expect(unasked.code).toBe(EXIT.ok)
    expect(unasked.out).toContain(GOES_TOO)
  })

  it('says no word of a set of a pack that brings none, and of one whose set was left', async () => {
    for (const set of [null, { 'agent.svg': SVG }]) {
      const workspace = fresh('ws')
      await ran(['install', pack(set), '--dir', workspace, '--yes'])
      const asked = await ran(['remove', 'mine', '--dir', workspace], 'y')
      const again = await ran(['install', pack(set), '--dir', workspace, '--yes'])
      const unasked = await ran(['remove', 'mine', '--dir', workspace, '--yes'])

      expect([asked.code, again.code, unasked.code]).toEqual([EXIT.ok, EXIT.ok, EXIT.ok])
      expect([...asked.said, ...unasked.said].join('\n')).not.toContain('icon set goes')
    }
  })
})

describe('superglass pack install --replace over a pack that brings an icon set', () => {
  const REPLACES = '  Replaces the pack "mine" in packs/. That one is moved to packs/.removed.'

  it('says under the line of the replace that the icon set goes, where the new pack brings none or its set is left', async () => {
    for (const set of [null, { 'agent.svg': SVG }]) {
      const workspace = fresh('ws')
      await ran(['install', pack({ 'grammar.json': GRAMMAR }), '--dir', workspace, '--yes'])
      const replaced = await ran(['install', pack(set), '--dir', workspace, '--yes', '--replace'])

      expect(replaced.code).toBe(EXIT.ok)
      expect(replaced.out.slice(replaced.out.indexOf(REPLACES)).slice(0, 2)).toEqual([REPLACES, `  ${GOES_TOO}`])
      expect(fs.existsSync(path.join(workspace, 'packs', 'mine', 'iconSet'))).toBe(false)
    }
  })

  it('says no word of a set that goes where the new pack brings one too, where the pack that stood had none, and where nothing is replaced', async () => {
    const withSet = fresh('ws')
    await ran(['install', pack({ 'grammar.json': GRAMMAR }), '--dir', withSet, '--yes'])
    const another = await ran(['install', pack({ 'agent.svg': AGENT, 'grammar.json': GRAMMAR }), '--dir', withSet, '--yes', '--replace'])
    const notReplaced = await ran(['install', pack(null), '--dir', withSet, '--yes'])
    const without = fresh('ws')
    await ran(['install', pack(null), '--dir', without, '--yes'])
    const plain = await ran(['install', pack({ 'grammar.json': GRAMMAR }), '--dir', without, '--yes', '--replace'])

    expect([another.code, plain.code, notReplaced.code]).toEqual([EXIT.ok, EXIT.ok, EXIT.refused])
    expect([another.out, plain.out].map((out) => out.includes(REPLACES))).toEqual([true, true])
    expect([...another.said, ...plain.said, ...notReplaced.said].join('\n')).not.toContain('icon set goes')
  })
})

describe('superglass pack list of a pack that brings an icon set', () => {
  const THEME = '  Its icon set is the shape theme x-mine.'

  it('names the shape theme that the set is in a line under the pack, as the catalogue of packs names it', async () => {
    const workspace = fresh('ws')
    await ran(['install', pack({ 'agent.svg': AGENT, 'grammar.json': GRAMMAR }), '--dir', workspace, '--yes'])
    const listed = await ran(['list', '--dir', workspace])
    const catalogue = await ranCommand(['catalogue', '--packs', '--dir', workspace])

    expect(listed.code).toBe(EXIT.ok)
    expect(listed.out.slice(1)).toEqual(['"mine": "Mine", 0 shapes and 1 picture', THEME])
    expect(catalogue.join('\n')).toContain(`${THEME.trim()}`)
  })

  it('says no such line of a pack that brings no set, and of one whose set was left', async () => {
    for (const set of [null, { 'agent.svg': SVG }]) {
      const workspace = fresh('ws')
      await ran(['install', pack(set), '--dir', workspace, '--yes'])
      expect((await ran(['list', '--dir', workspace])).out.join('\n')).not.toContain('shape theme')
    }
  })
})

describe('superglass pack install of a pack whose icon set holds a word', () => {
  /** The picture with a short word in it, made up here. */
  const worded = (word: string): string => AGENT.replace('</svg>', `<text x="52" y="60" font-size="12" fill="#ffffff" text-anchor="middle">${word}</text></svg>`)
  const WORDS = "1 <text> element was laid as 1 path of the outlines of 7 letters in the app's monospace font; the words are not kept as text."
  const tagsOf = (svg: string): string[] => [...new Set(svg.match(/<[a-zA-Z][^ >/]*/g))].sort()

  it('installs the pack with exit 0, says first on the card what became of the word, and writes a picture of svg and path alone', async () => {
    const folder = pack({ 'agent.svg': worded('Made up') })
    const workspace = fresh('ws')
    const installed = await ran(['install', folder, '--dir', workspace, '--yes'])

    expect(installed.code).toBe(EXIT.ok)
    expect(ofTheSet(installed.out)).toEqual([expect.stringMatching(/^Icon set: 1 <text> element was laid as 1 path of the outlines of 7 letters in the app's monospace font; the words are not kept as text\. 1 picture of its own, [0-9]+ from Icon tiles\. /)])
    expect(installed.out.slice(-2)).toEqual(['Installed "mine".', '1 pack installed. If the app is open, go back to its window: it shows the pack.'])
    expect(tagsOf(fs.readFileSync(path.join(workspace, 'packs', 'mine', 'iconSet', 'agent.svg'), 'utf8'))).toEqual(['<path', '<svg'])
    // The pictures that stand hold no word, so the pack that stands says none.
    expect(ofTheSet((await ran(['check', path.join(workspace, 'packs', 'mine'), '--dir', workspace])).out)).toEqual([expect.stringMatching(/^Icon set: 1 picture of its own, [0-9]+ from Icon tiles\.$/)])
  })

  it('says of a second install of the same folder that the pack is installed already', async () => {
    const folder = pack({ 'agent.svg': worded('Made up') })
    const workspace = fresh('ws')
    await ran(['install', folder, '--dir', workspace, '--yes'])
    const again = await ran(['install', folder, '--dir', workspace, '--yes'])

    expect(again.code).toBe(EXIT.ok)
    expect(again.out).toContain('  Installed already: nothing would change.')
    expect(again.out.at(-1)).toBe('Nothing to install: every pack is installed already.')
  })

  it('installs all three packs of a folder whose second pack holds a word', async () => {
    const several = fresh('from')
    pack({ 'agent.svg': AGENT }, path.join(several, 'a'))
    pack({ 'agent.svg': worded('Made up') }, path.join(several, 'b'))
    pack({ 'agent.svg': AGENT }, path.join(several, 'c'))
    const workspace = fresh('ws')
    const installed = await ran(['install', several, '--dir', workspace, '--yes'])

    expect(installed.code).toBe(EXIT.ok)
    expect(installed.out.slice(-4)).toEqual(['Installed "a".', 'Installed "b".', 'Installed "c".', '3 packs installed. If the app is open, go back to its window: it shows the packs.'])
    expect(fs.readdirSync(path.join(workspace, 'packs')).sort()).toEqual(['a', 'b', 'c'])
  })

  it('still refuses a pack whose picture with the word changed after it was shown, and ends 1', async () => {
    const folder = pack({ 'agent.svg': worded('Made up') })
    const workspace = fresh('ws')
    // The question is answered after the picture has changed: what was shown is no longer what lies there.
    vi.mocked(typedLine).mockImplementationOnce(async () => {
      fs.writeFileSync(path.join(folder, 'iconSet', 'agent.svg'), worded('Other'))
      return 'y'
    })
    const asked = await ran(['install', folder, '--dir', workspace], 'y')

    expect(asked.code).toBe(EXIT.failed)
    expect(asked.out.at(-1)).toBe(`"mine" was not installed: ${WRITE_SAYS.changed}`)
    expect(fs.readdirSync(path.join(workspace, 'packs'))).toEqual([])
  })

  it('says what became of the words under a key of its own in --json of pack check and pack list, and no such key of a set without a word', async () => {
    const workspace = fresh('ws')
    const checked = async (folder: string) => (JSON.parse((await ran(['check', folder, '--dir', workspace, '--json'])).out.join('\n')) as { packs: Record<string, unknown>[] }).packs[0]
    const withWord = await checked(pack({ 'agent.svg': worded('Made up') }))
    const without = await checked(pack({ 'agent.svg': AGENT }))

    expect(withWord.iconSetWords).toBe(WORDS)
    expect(withWord.iconSet).toBe(without.iconSet)
    expect(Object.hasOwn(without, 'iconSetWords')).toBe(false)
    // A pack that a person copied into packs/ keeps its files as they came: the list says of it what the check says.
    fs.cpSync(pack({ 'agent.svg': worded('Made up') }), path.join(workspace, 'packs', 'mine'), { recursive: true })
    const listed = JSON.parse((await ran(['list', '--dir', workspace, '--json'])).out.join('\n')) as { packs: Record<string, unknown>[] }
    expect(listed.packs.map((row) => row.iconSetWords)).toEqual([WORDS])
  })
})

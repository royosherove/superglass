import { chmod, cp, lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../../server/app'
import { PACK_PAGE } from '../../server/packInstall/testing/trees'
import { showLines } from '../../src/api/fields'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import type { PackListing } from '../../src/extend/packs/manifest'
import type { PictureLeft } from '../../src/extend/packs/writtenByInstall'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/** `superglass pack check`: the card of a pack in a folder, and whether the app takes it. */

const HELLO = path.resolve(__dirname, '../../examples/packs/hello')
const SMALL = 'superglass-pack.json'
/** Nobody writes the page of the example pack by hand: it is what `pack check --page` prints, and one command writes it anew. */
const HELLO_PAGE_OLD = `examples/packs/hello/${PACK_PAGE} no longer says what the pack's files say. Its words are the files' (${SMALL}, shapes/): change them there, then write the page anew with "npx vitest run --config server/vitest.config.ts cli/commands/pack.test.ts -u" and read the difference before you commit it.`
/** The folder of the example packs: a pack that is added there is held to its page with no new line here. */
const EXAMPLE_PACKS = path.dirname(HELLO)
const examplePageOld = (pack: string): string =>
  `examples/packs/${pack}/${PACK_PAGE} is not the page that the files of the pack make: write what "superglass pack check examples/packs/${pack} --page" prints into it, and read the difference before you commit it.`

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pack-check-'))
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

/** A copy of the example pack under a name, with what a case changes laid over its small file. */
async function copyOfHello(name: string, over: Record<string, unknown> = {}): Promise<string> {
  const folder = path.join(root, name)
  await cp(HELLO, folder, { recursive: true })
  const small = JSON.parse(await readFile(path.join(folder, SMALL), 'utf8')) as Record<string, unknown>
  await writeFile(path.join(folder, SMALL), JSON.stringify({ ...small, ...over }))
  return folder
}

/** Every name under a folder with its size and the moment it was last written. */
async function asItLies(folder: string): Promise<string[]> {
  const names = await readdir(folder, { recursive: true })
  return Promise.all(names.sort().map(async (name) => {
    const { size, mtimeMs, mode } = await lstat(path.join(folder, name))
    return `${name} ${size} ${mtimeMs} ${mode}`
  }))
}

/** Whoever runs as root reads every folder, so a folder without rights shows nothing there. */
const readsEverything = process.getuid?.() === 0
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>'

/** Lays a picture under the root of these cases, with the folders on its way. */
async function layPicture(file: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true })
  await writeFile(path.join(root, file), SVG)
}

/** The lines of a card that begin at the margin: a pack's head, what is said of the folder, and the last line. */
const atTheMargin = (out: string): string[] => out.split('\n').filter((line) => !line.startsWith(' '))

const HELLO_CARD = `"hello": "Hello pack", release "1.0.0"
  About: "Three pictures and two shapes to try a pack with."
  Says its author is "Superglass".
  Says its license is "MIT".
  Brings 2 shapes, 1 with its own picture, and 3 more pictures.
  Samples: "Router", "Crate".`

/** What the last line says after a pack's own name where something was left out, by how many lines say so. */
const NOT_ALL = (lines: number, them = 'it'): string => `, but not everything in ${them}: see the ${lines} ${lines === 1 ? 'line that begins' : 'lines that begin'} with Left out.`

describe('superglass pack check', () => {
  it('prints the card of a folder that is one pack and says that the app takes it, exit 0', async () => {
    const said = await check(HELLO)
    expect(said.out).toBe(`${HELLO_CARD}\nSuperglass takes this pack.`)
    expect(said).toMatchObject({ code: EXIT.ok, err: '' })
  })

  it('writes nothing: the folder lies as it lay', async () => {
    const folder = await copyOfHello('untouched')
    const before = await asItLies(root)
    await check(folder)
    await check(folder, '--json')
    expect(await asItLies(root)).toEqual(before)
  })

  it('prints a pack after a pack, by the folders\' names, for a folder that holds several', async () => {
    await copyOfHello('two/beta', { name: 'Beta' })
    await copyOfHello('two/alpha', { name: 'Alpha', samples: ['crate', 'gone'] })
    await mkdir(path.join(root, 'two/.hidden'))
    const said = await check('two')
    const lines = said.out.split('\n')
    expect(lines.filter((line) => !line.startsWith(' '))).toEqual(['"alpha": "Alpha", release "1.0.0"', '"beta": "Beta", release "1.0.0"', '1 folder was passed over: a name that begins with a dot, or that cannot be said on one line, is not read as a pack.', `Superglass takes these 2 packs${NOT_ALL(1, 'them')}`])
    expect(lines).toContain('  Samples: "Crate".')
    expect(lines).toContain('  Left out: 1 id under "samples" is not a shape of this pack.')
    // The app takes both, and one not whole: the exit code is 0 only where nothing was left out.
    expect(said.code).toBe(EXIT.failed)
  })

  it('says a fault of the small file as the app says it, exit 1', async () => {
    const folder = await copyOfHello('broken', { version: '1', name: 7 })
    const said = await check(folder)
    expect(said.out).toBe('"broken": "broken"\n  Fault: "version" must be 1; it is "1".\n  Fault: "name" must be a text; it is 7.\nSuperglass does not take this pack: 2 faults.')
    expect(said.code).toBe(EXIT.failed)
    const named = await check(await copyOfHello('named', { name: 'Super Glass' }))
    expect(named).toMatchObject({ code: EXIT.failed, out: '"named": "Super Glass", release "1.0.0"\n  Fault: Superglass is the app\'s own name. Give your pack another name.\nSuperglass does not take this pack: 1 fault.' })
    await copyOfHello('some/a-good')
    await copyOfHello('some/aux')
    expect((await check('some')).out.split('\n').slice(-3)).toEqual(['"aux": "Hello pack", release "1.0.0"', '  Fault: Windows keeps this folder\'s name for a device, so a pack cannot have it.', 'Superglass does not take 1 of these 2 packs.'])
  })

  it('ends 1 for an empty folder and for a pack whose every shape was left, and says why each was left', async () => {
    await mkdir(path.join(root, 'empty'))
    expect(await check('empty')).toMatchObject({ code: EXIT.failed, out: '"empty": "empty"\n  Fault: This pack brings no shape and no picture.\nSuperglass does not take this pack: 1 fault.' })
    const folder = await copyOfHello('all-left')
    await rm(path.join(folder, 'icons'), { recursive: true })
    for (const shape of ['router', 'crate']) await writeFile(path.join(folder, 'shapes', `${shape}.json`), '{')
    const said = await check(folder)
    expect(said.code).toBe(EXIT.failed)
    expect(said.out.split('\n').filter((line) => line.startsWith('  Fault:'))).toEqual(['  Fault: This pack brings no shape and no picture.'])
    expect(said.out.split('\n').filter((line) => line.startsWith('  Left out:')).length).toBeGreaterThan(1)
  })

  it('refuses a link, a file and a path that is not there, each with a sentence', async () => {
    await symlink(HELLO, path.join(root, 'linked'))
    await writeFile(path.join(root, 'plain.txt'), 'no pack')
    expect(await check('linked')).toMatchObject({ code: EXIT.failed, out: '', err: 'superglass: "linked" is a link. Give the path of the real folder.' })
    expect(await check('plain.txt')).toMatchObject({ code: EXIT.failed, out: '', err: 'superglass: "plain.txt" is a file, and a pack is a folder.' })
    expect(await check('nowhere')).toMatchObject({ code: EXIT.notFound, out: '', err: 'superglass: There is no folder "nowhere".' })
    expect((await check()).code).toBe(EXIT.usage)
  })

  it('needs a folder: check with nothing after it is refused as a wrong command line, with what to type', async () => {
    const said = await check()
    expect([said.code, said.out]).toEqual([EXIT.usage, ''])
    expect(said.err.replaceAll('\\"', '"')).toContain('"pack check" needs the folder of a pack, or a folder of packs: superglass pack check ./my-pack')
  })

  it('lets no control character, escape sequence or mark of direction of a pack reach the terminal', async () => {
    const [escape, bell, turn, noWidth] = [0x1b, 0x07, 0x202e, 0x200b].map((code) => String.fromCharCode(code))
    const hostile = `${escape}[31mred${bell}${turn}${noWidth}\nnext`
    const folder = await copyOfHello(`odd${escape}[2J${turn}`, { name: hostile, about: hostile, author: hostile, license: hostile, release: hostile, use: hostile, together: hostile })
    await writeFile(path.join(folder, 'shapes/router.json'), JSON.stringify({ ...JSON.parse(await readFile(path.join(folder, 'shapes/router.json'), 'utf8')), name: hostile }))
    for (const said of [await check(folder), await check(folder, '--json'), await check(root)]) {
      const text = `${said.out}${said.err}`
      expect(text.length).toBeGreaterThan(100)
      expect([...text].filter((letter) => letter !== '\n' && (letter.charCodeAt(0) < 0x20 || (letter.charCodeAt(0) >= 0x7f && letter.charCodeAt(0) <= 0x9f) || [turn, noWidth].includes(letter)))).toEqual([])
    }
    // A text of the pack stands on one line of the card: what follows its line break begins no line.
    expect((await check(await copyOfHello('odd-words', { about: hostile }))).out).toMatch(/^ {2}About: "\[31mred next"$/m)
  })

  it('looks at the first 20 packs of a folder by name, says how many more it did not look at and gives the folder no yes, and names a fault among the 20', async () => {
    const named = (index: number): string => `many/p${String(index).padStart(2, '0')}`
    for (let index = 0; index < 20; index += 1) await copyOfHello(named(index))
    for (let index = 20; index < 25; index += 1) await copyOfHello(named(index), { version: 'broken' })
    // The five that were not looked at are past the packs of one install too.
    const together = 'One install has room for 12 of these 20 packs. 13 more folders were not read: one install takes 12 packs. Install them from their own folders.'
    const said = await check('many')
    expect(atTheMargin(said.out).slice(-4)).toEqual(['"p19": "Hello pack", release "1.0.0"', '5 more folders were not looked at: a workspace holds 20 packs.', together, 'Superglass takes the 20 packs it looked at, not the whole folder: 5 more were not looked at.'])
    expect(said.out).not.toContain('"p20"')
    expect(said.code).toBe(EXIT.failed)
    expect(JSON.parse((await check('many', '--json')).out)).toMatchObject({ taken: false, notLookedAt: 5, said: ['5 more folders were not looked at: a workspace holds 20 packs.', together] })
    await copyOfHello(named(3), { version: 'broken' })
    expect(await check('many')).toMatchObject({ code: EXIT.failed, out: expect.stringMatching(/\nSuperglass does not take 1 of these 20 packs\.$/) })
  })

  it('says a link and a long name among the folders as the app\'s list says them, counts them, and says how many folders it passed over', async () => {
    await copyOfHello('mixed/good')
    await symlink(HELLO, path.join(root, 'mixed/linked'))
    await layPicture(`mixed/${'x'.repeat(81)}/router.svg`)
    await layPicture('mixed/.hidden/router.svg')
    await layPicture(`mixed/unseen${String.fromCodePoint(0x200b)}name/router.svg`)
    const said = await check('mixed')
    expect(said.out.split('\n')).toEqual(expect.arrayContaining([
      '  Fault: "linked" is a link, and a pack is a folder of its own: copy the folder itself into "packs".',
      '  Fault: This folder\'s name has 81 characters; 80 is the most a pack\'s folder may have.',
      '2 folders were passed over: a name that begins with a dot, or that cannot be said on one line, is not read as a pack.',
      'Superglass does not take 2 of these 3 packs.',
    ]))
    expect(said.code).toBe(EXIT.failed)
  })

  it('reads a folder as packs only where a folder inside holds a pack file, or brings a picture while no picture lies at the top', async () => {
    await layPicture('pics-and-folder/crate.svg')
    await layPicture('pics-and-folder/sub/inner.svg')
    expect((await check('pics-and-folder')).out).toBe('"pics-and-folder": "pics-and-folder"\n  No superglass-pack.json here: read as a folder of pictures.\n  Brings 0 shapes and 1 picture.\n  Samples: "crate".\n  Left out: 1 folder inside was passed over: pictures are taken from the folder itself, not from folders inside it.\nSuperglass takes this pack, but not everything in it: see the 1 line that begins with Left out.')
    await layPicture('con/crate.svg')
    await layPicture('con/fine/inner.svg')
    expect(await check('con')).toMatchObject({ code: EXIT.failed, out: expect.stringContaining('Windows keeps this folder\'s name for a device') })
    await layPicture('sets/first/a.svg')
    await layPicture('sets/second/b.svg')
    expect(atTheMargin((await check('sets')).out)).toEqual(['"first": "first"', '"second": "second"', 'Superglass takes these 2 packs.'])
    await layPicture('loose-and-pack/crate.svg')
    await copyOfHello('loose-and-pack/inner')
    expect(atTheMargin((await check('loose-and-pack')).out)).toEqual([
      '"inner": "Hello pack", release "1.0.0"',
      '1 picture lies loose in "packs". Put it in a folder of its own: the folder\'s name is the pack\'s name.',
      'Superglass takes the 1 pack in this folder.',
    ])
    await mkdir(path.join(root, 'no-pack/src/deep'), { recursive: true })
    await writeFile(path.join(root, 'no-pack/src/notes.txt'), 'no pack')
    expect(await check('no-pack')).toMatchObject({ code: EXIT.failed, out: '"no-pack": "no-pack"\n  Fault: This pack brings no shape and no picture.\n  Left out: 1 folder inside was passed over: pictures are taken from the folder itself, not from folders inside it.\nSuperglass does not take this pack: 1 fault.' })
  })

  it.skipIf(readsEverything)('says in its own words that a folder cannot be read, exit 1, typed alone and among others', async () => {
    await layPicture('shut/locked/router.svg')
    await layPicture('shut/open/router.svg')
    const locked = path.join(root, 'shut/locked')
    await chmod(locked, 0o000)
    try {
      const fault = ['  Fault: This pack brings no shape and no picture.', '  Left out: This folder cannot be listed: give yourself the right to read it.']
      expect(await check(locked)).toMatchObject({ code: EXIT.failed, err: '', out: ['"locked": "locked"', ...fault, 'Superglass does not take this pack: 1 fault.'].join('\n') })
      const among = await check('shut')
      expect(among.out.split('\n')).toEqual(expect.arrayContaining([...fault, 'Superglass does not take 1 of these 2 packs.']))
      expect(among.code).toBe(EXIT.failed)
    } finally {
      await chmod(locked, 0o755)
    }
  })

  it('takes one folder, and remove one id: a second word is refused as one too many, said cut and in letters alone', async () => {
    const escape = String.fromCharCode(27)
    const ran = await check('./a', `second${escape}[2J${'x'.repeat(60)}`)
    expect([ran.code, ran.out, ran.err.includes(escape)]).toEqual([EXIT.usage, '', false])
    expect(ran.err.replaceAll('\\"', '"')).toMatch(/"pack check" takes one folder: ".*second.*" is one too many\./)

    const said: string[] = []
    const io: Io = { out: () => undefined, err: (text) => said.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
    expect(await run(['pack', 'remove', 'hello', 'more', '--dir', root, '--yes'], io)).toBe(EXIT.usage)
    expect(said.join('\n').replaceAll('\\"', '"')).toContain('"pack remove" takes one id: "more" is one too many.')
  })

  it('shows the end of a long path in a refusal: the folder that is meant', async () => {
    const long = `${'far/'.repeat(12)}the-one-that-is-meant`
    expect((await check(long)).err).toBe('superglass: There is no folder "…/the-one-that-is-meant".')
  })

  it('says of every folder what the app\'s list says of it: the same rows, faults and counts, and a yes alone only where the list takes the folder', async () => {
    const dir = path.join(root, 'workspace')
    const packs = path.join(dir, 'packs')
    const mark = (code: number): string => String.fromCodePoint(code)
    const passedOver = ['.hidden', `line${mark(0x0a)}break`, `zero${mark(0x200b)}width`]
    for (const name of [...passedOver, 'aux', 'con.txt', 'COM1', 'x'.repeat(81), 'pictures']) await layPicture(`workspace/packs/${name}/router.svg`)
    await copyOfHello('workspace/packs/good')
    await copyOfHello('workspace/packs/app-named', { name: 'Superglass' })
    await copyOfHello('workspace/packs/app-joined', { name: `Super${mark(0x200d)}glass` })
    await mkdir(path.join(packs, 'empty'))
    await mkdir(path.join(packs, 'no-pack/notes'), { recursive: true })
    await symlink(HELLO, path.join(packs, 'linked'))
    await mkdir(path.join(root, 'app'))
    await writeFile(path.join(root, 'app/index.html'), '<!doctype html><title>Superglass test app</title>')
    const running = await startServer({ dir, port: 0, appDir: path.join(root, 'app') })
    try {
      const { packs: rows } = (await (await fetch(`${running.url}/api/packs`)).json()) as PackListing
      const checked = JSON.parse((await check(packs, '--json')).out) as { packs: Array<{ id: string; faults: string[]; shapes: number; icons: number }> }
      expect(checked.packs.map(({ id, faults, shapes, icons }) => [id, faults, shapes, icons])).toEqual(rows.map((row) => [row.id, row.faults, row.shapes.length, row.icons.length]))
      expect(rows.filter((row) => row.faults.length === 0).map((row) => row.id)).toEqual(['good', 'pictures'])
      expect(rows).toHaveLength(11)
      for (const name of [...passedOver, ...rows.map((row) => row.id)]) {
        const alone = await check(path.join(packs, name))
        expect(alone.code === EXIT.ok, JSON.stringify(name)).toBe(['good', 'pictures'].includes(name))
      }
    } finally {
      await running.close()
    }
  })

  it('says the same as JSON with --json', async () => {
    const said = await check(HELLO, '--json')
    expect(JSON.parse(said.out)).toEqual({
      folder: HELLO,
      taken: true,
      said: [],
      packs: [{
        id: 'hello', name: 'Hello pack', about: 'Three pictures and two shapes to try a pack with.', release: '1.0.0',
        author: 'Superglass', license: 'MIT', shapes: 2, icons: 3, ownPictures: 1, samples: [{ id: 'router', name: 'Router' }, { id: 'crate', name: 'Crate' }], left: [], notes: [], faults: [], taken: true,
      }],
    })
    const broken = await check(await copyOfHello('broken-json', { brings: 7 }), '--json')
    expect(broken.code).toBe(EXIT.failed)
    expect(JSON.parse(broken.out)).toMatchObject({ taken: false, packs: [{ id: 'broken-json', taken: false, faults: [expect.stringContaining('"brings" must say what the pack brings')] }] })
  })

  it('prints the page of a pack with --page: Markdown made from the pack\'s files, in place of its card, exit 0; the README.md of the example pack is that page', async () => {
    const said = await check(HELLO, '--page')
    expect(said).toMatchObject({ code: EXIT.ok, err: '' })
    await expect(`${said.out}\n`, HELLO_PAGE_OLD).toMatchFileSnapshot(path.join(HELLO, PACK_PAGE))
    expect(said.out).not.toContain(HELLO_CARD.split('\n')[0])
  })

  it('holds every example pack to the page of its files: the README.md of each folder under examples/packs is what --page prints for it', async () => {
    const packs = (await readdir(EXAMPLE_PACKS, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    expect(packs.length).toBeGreaterThan(1)
    for (const pack of packs) {
      const said = await check(path.join(EXAMPLE_PACKS, pack), '--page')
      expect.soft(said, pack).toMatchObject({ code: EXIT.ok, err: '' })
      const lies = await readFile(path.join(EXAMPLE_PACKS, pack, PACK_PAGE), 'utf8').catch(() => '')
      // A file ends with a line break; on a terminal it comes after the last line that is printed.
      expect.soft(lies, examplePageOld(pack)).toBe(`${said.out}\n`)
    }
  })

  it('heads the page of a folder of pictures that has no pack file by the name of the folder, written as code', async () => {
    // Made from their numbers: a dollar sign, a bracket, the letter c and the bracket that closes.
    const name = String.fromCodePoint(0x24, 0x28, 0x63, 0x29)
    for (const [folder, heading] of [[name, `# \` ${name} \``], ['my-icons', '# `my-icons`']]) {
      await layPicture(`${folder}/bell.svg`)
      const said = await check(path.join(root, folder), '--page')
      expect(said.code, folder).toBe(EXIT.ok)
      expect(said.out.split('\n')[0], folder).toBe(heading)
    }
  })

  it('writes nothing with --page: the folder lies as it lay', async () => {
    const folder = await copyOfHello('page-looked-at')
    const before = await asItLies(folder)
    await check(folder, '--page')
    await check(folder, '--page', '--json')
    expect(await asItLies(folder)).toEqual(before)
  })

  it('makes no page of a pack with a fault: --page says the fault and ends 1, as without it', async () => {
    const folder = await copyOfHello('page-broken', { brings: 7 })
    expect(await check(folder, '--page')).toEqual(await check(folder))
    expect((await check(folder, '--page')).code).toBe(EXIT.failed)
  })

  it('makes no page of a folder that holds several packs: --page asks for the folder of one', async () => {
    const several = path.join(root, 'page-several')
    await mkdir(several)
    for (const name of ['one', 'two']) await cp(HELLO, path.join(several, name), { recursive: true })
    const said = await check(several, '--page')
    expect(said).toMatchObject({ code: EXIT.failed, out: '' })
    expect(said.err).toContain('"--page" makes the page of one pack, and this folder holds 2. Give the folder of one of them.')
  })

  it('says what the card notes and what was left out on standard error with --page: a page short of shapes is not made without a word', async () => {
    const said = await check(await copyOfHello('Page-Left-Out'), '--page')
    // The page is made, and the exit code says as without --page that something was left out.
    expect(said.code).toBe(EXIT.failed)
    expect(said.err).toContain('Left out: ')
    expect(said.out).not.toContain('Left out')
    expect(said.out).toContain('# Hello pack')
  })

  it('adds the page to what --json says, and changes nothing else of it', async () => {
    const plain = JSON.parse((await check(HELLO, '--json')).out) as Record<string, unknown>
    const paged = JSON.parse((await check(HELLO, '--json', '--page')).out) as Record<string, unknown>
    expect(paged).toEqual({ ...plain, page: `${(await check(HELLO, '--page')).out}\n` })
  })

  it('says with --json the page that --page prints, letter for letter, of a pack that has marks that nobody sees in its name, its author and the name of an icon: written out in the author and the icon, left out of the name', async () => {
    // Made from their numbers: a selector of a variant, two fillers of Hangul and the mark that begins a note between lines.
    const unseen = [0xe0100, 0x115f, 0x3164, 0xfff9].map((code) => String.fromCodePoint(code)).join('')
    const folder = await copyOfHello('page-unseen', { name: `Un${unseen}seen`, author: `Some${unseen}one` })
    await writeFile(path.join(folder, 'icons', `be${unseen}ll.svg`), SVG)
    const printed = (await check(folder, '--page')).out
    const { page } = JSON.parse((await check(folder, '--json', '--page')).out) as { page: string }
    expect(page).toBe(`${printed}\n`)
    expect(showLines(page)).toBe(page)
    expect(page.split(showLines(unseen))).toHaveLength(3)
    expect(page).toContain('Unseen')
  })

  it('says a name with its non-joiner by its number, ends a sentence that was cut with the mark of a cut, and calls a pack whose name draws nothing by its folder', async () => {
    const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
    // A Persian word of two parts with the non-joiner between them, and a filler of Hangul, which draws nothing.
    const [persian, filler] = [sign(0x06a9, 0x062a, 0x0627, 0x0628, 0x200c, 0x0647, 0x0627), sign(0x3164)]
    const shelf = await check(await copyOfHello('shelf', { name: persian, about: 'w'.repeat(130) }))
    expect(shelf.code).toBe(EXIT.ok)
    expect(shelf.out).toContain(`"shelf": "${persian.replace(sign(0x200c), '\\u200c')}"`)
    expect((await check(await copyOfHello('latin', { name: `Kiln${sign(0x200c)}yard` }))).out).toContain('"latin": "Kiln\\u200cyard"')
    expect(shelf.out).toContain(`${'w'.repeat(119)}…`)
    expect(shelf.out).not.toContain('w'.repeat(120))
    const bare = await check(await copyOfHello('bare', { name: filler.repeat(12) }))
    expect(bare.code).toBe(EXIT.ok)
    expect(bare.out).toContain('"bare": "bare"')
  })

  it('refuses a pack whose name reads as the name of the app once the signs that draw nothing are out of it', async () => {
    const named = await check(await copyOfHello('filled', { name: `Super${String.fromCodePoint(0x3164)}glass` }))
    expect(named).toMatchObject({ code: EXIT.failed, out: '"filled": "Superglass", release "1.0.0"\n  Fault: Superglass is the app\'s own name. Give your pack another name.\nSuperglass does not take this pack: 1 fault.' })
  })

  it('says on the page how to open the example drawing only where a file of that name lies in the folder, and not where it is a link', async () => {
    const example = 'example.superglass.json'
    const folder = await copyOfHello('page-example')
    expect((await check(folder, '--page')).out).not.toContain('## Example')
    await writeFile(path.join(folder, example), '{}')
    expect((await check(folder, '--page')).out).toMatch(new RegExp(`## Example\\n\\nThis folder holds ${example.replaceAll('.', '\\.')}\\. Open it in `))
    const linked = await copyOfHello('page-example-link')
    await symlink(path.join(folder, example), path.join(linked, example))
    expect((await check(linked, '--page')).out).not.toContain('## Example')
  })

  it('lets no control character or mark of direction of a pack reach the terminal with --page, and no text of it begin a line', async () => {
    const [escape, bell, turn, noWidth] = [0x1b, 0x07, 0x202e, 0x200b].map((code) => String.fromCharCode(code))
    const hostile = `${escape}[31mred${bell}${turn}${noWidth}\n# next | <b>`
    const folder = await copyOfHello('page-odd', { name: hostile, about: hostile, author: hostile, license: hostile, release: hostile, use: hostile, together: hostile })
    await writeFile(path.join(folder, 'shapes/router.json'), JSON.stringify({ ...JSON.parse(await readFile(path.join(folder, 'shapes/router.json'), 'utf8')), name: hostile, hint: hostile }))
    const { out, code } = await check(folder, '--page')
    expect(code).toBe(EXIT.ok)
    expect([...out].filter((letter) => letter !== '\n' && (letter.charCodeAt(0) < 0x20 || (letter.charCodeAt(0) >= 0x7f && letter.charCodeAt(0) <= 0x9f) || [turn, noWidth].includes(letter)))).toEqual([])
    expect(out).not.toMatch(/^#? ?next/m)
    expect(out).not.toMatch(/(?<!\\)<b>|(?<!\\)\| <|(?<!\\)# next/)
    expect(out.split('\n').filter((line) => line.startsWith('|'))).toHaveLength(4)
  })

  describe('opens every picture and says of it only what is sure without a browser', () => {
    /** A word that a picture may not hold, by the numbers of its letters. */
    const word = (...codes: number[]): string => String.fromCodePoint(...codes)
    const SCRIPT = word(115, 99, 114, 105, 112, 116)
    const ONCLICK = word(111, 110, 99, 108, 105, 99, 107)
    const picture = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${inside}</svg>`
    const DRAWN = '<rect x="8" y="8" width="48" height="48" fill="#2f6fde"/>'
    const why = 'It has no element that draws: no path, rect, circle, ellipse, line, polyline or polygon.'
    const redrawnSays = (file: string): string => `"${file}" is not written in the artwork format: the app redraws such a picture if it can. Open the pack in My shapes to see it.`
    /** Pictures of which the app makes no shape, which is sure without a browser: none begins an element that draws. */
    const NOT_DRAWN: [what: string, text: string | Uint8Array][] = [
      ['a script element', picture(`<${SCRIPT}>1</${SCRIPT}>`)],
      ['an image', picture('<image width="8" height="8" href="data:image/png;base64,AAAA"/>')],
      ['text', picture('<text x="1" y="9">words</text>')],
      ['bytes that are no text', Uint8Array.from([0x3c, 0x73, 0x76, 0x67, 0x00, 0xff, 0xfe])],
    ]
    /** Pictures that are not in the artwork format and that the page redraws if it can: what comes of them only a browser knows. */
    const REDRAWN: [what: string, text: string, leftAtInstall?: PictureLeft][] = [
      ['an outline with a stroke of currentColor', picture('<path d="M8 8L56 56" fill="none" stroke="currentColor"/>')],
      ['an attribute that begins with on', picture(`<rect width="8" height="8" fill="none" ${ONCLICK}="1"/>`), 'event'],
      ['a path of 195,000 bytes', picture(`<path d="${'M0 0L9 9'.repeat(24_375)}" fill="#2f6fde"/>`)],
      ['a link around a rectangle', picture(`<a href="http://127.0.0.1:9/">${DRAWN}</a>`), 'anchor'],
      ['a script element beside a rectangle', picture(`${DRAWN}<${SCRIPT}>1</${SCRIPT}>`), 'script'],
    ]

    it.each(REDRAWN)('says of the picture of a shape that holds %s to look at it in the app, counts it where an install writes it, and ends 0', async (what, text, leftAtInstall) => {
      const folder = await copyOfHello(`shape-redrawn-${REDRAWN.findIndex(([name]) => name === what)}`)
      await writeFile(path.join(folder, 'shapes/router.svg'), text)
      const said = await check(folder)
      const card = HELLO_CARD.replace('"hello"', `"${path.basename(folder)}"`)
      const left = leftAtInstall === undefined ? null : LEFT_SAYS.notWritten([{ file: '"shapes/router.svg"', why: leftAtInstall }])
      expect(said.out).toBe(`${left === null ? card : `${card.replace(', 1 with its own picture, and 3 more pictures', ' and 3 pictures')}\n  ${left}`}\n  To look at: ${redrawnSays('shapes/router.svg')}\nSuperglass takes this pack.`)
      expect(said).toMatchObject({ code: EXIT.ok, err: '' })
      const json = await check(folder, '--json')
      expect(JSON.parse(json.out)).toMatchObject({ taken: true, packs: [{ shapes: 2, icons: 3, ...(left === null && { ownPictures: 1 }), left: [], redrawn: [redrawnSays('shapes/router.svg')], faults: [] }] })
      expect(json.code).toBe(EXIT.ok)
    })

    /** A kind of what such a picture says: why it may not show as it is written, and what the app does with it. */
    type Kind = readonly [because: string, then: string]
    const ROOT_SETS_MORE: Kind = ['its svg element sets more than the artwork format reads', 'the app redraws such a picture if it can.']
    const saysMore = (file: string, [because, then]: Kind): string => `"${file}" may not show as it is written, because ${because}: ${then} Open the pack in My shapes to see it.`
    /** A picture of the format whose root says more than the format reads. */
    const ROOT_SAYS_MORE = picture(DRAWN).replace('<svg ', '<svg opacity="0" ')
    /** Pictures that are written in the artwork format and say something past it. */
    const SAYS_MORE: [what: string, text: string, kind: Kind][] = [
      ['whose root says an opacity', ROOT_SAYS_MORE, ROOT_SETS_MORE],
      ['that holds an svg element inside', picture(`<svg>${DRAWN}</svg>`), ['it has an svg element inside its own', 'the app reads such a picture its own way, and what that element holds may be drawn or left out.']],
      ['that holds a CDATA section', picture(`<![CDATA[${DRAWN}]]>`), ['it has a CDATA section', 'the app reads such a picture its own way. What the section holds may be drawn or left out, or no shape may come of it.']],
    ]

    it.each(SAYS_MORE)('says of the picture of a shape %s to look at it, with the reason: on the card, as JSON and beside the page; counts it, and ends 0', async (what, text, kind) => {
      const folder = await copyOfHello(`shape-says-more-${SAYS_MORE.findIndex(([name]) => name === what)}`)
      await writeFile(path.join(folder, 'shapes/router.svg'), text)
      const line = saysMore('shapes/router.svg', kind)
      const said = await check(folder)
      expect(said.out).toBe(`${HELLO_CARD.replace('"hello"', `"${path.basename(folder)}"`)}\n  To look at: ${line}\nSuperglass takes this pack.`)
      expect(said).toMatchObject({ code: EXIT.ok, err: '' })
      const json = await check(folder, '--json')
      expect(JSON.parse(json.out)).toMatchObject({ taken: true, packs: [{ shapes: 2, icons: 3, ownPictures: 1, left: [], redrawn: [line], faults: [] }] })
      expect(json.code).toBe(EXIT.ok)
      const page = await check(folder, '--page')
      expect(page.err).toContain(`To look at: ${line}`)
      expect(page.out).toContain('2 shapes and 3 pictures.')
      expect(page.code).toBe(EXIT.ok)
    })

    it('takes a pack whose every picture says something past the format: a line for each, all counted, and ends 0', async () => {
      await mkdir(path.join(root, 'all-say-more'), { recursive: true })
      for (const name of ['one', 'two']) await writeFile(path.join(root, `all-say-more/${name}.svg`), ROOT_SAYS_MORE)
      const said = await check('all-say-more')
      expect(said.out).toBe(
        `"all-say-more": "all-say-more"\n  No superglass-pack.json here: read as a folder of pictures.\n  Brings 0 shapes and 2 pictures.\n  Samples: "one", "two".\n${['one', 'two'].map((name) => `  To look at: ${saysMore(`${name}.svg`, ROOT_SETS_MORE)}\n`).join('')}Superglass takes this pack.`,
      )
      expect(said.code).toBe(EXIT.ok)
    })

    it('says twelve of the pictures to look at and how many more there are, and ends 0', async () => {
      const folder = await copyOfHello('many-redrawn')
      for (let at = 0; at < 20; at++) await writeFile(path.join(folder, `icons/odd-${String(at).padStart(2, '0')}.svg`), REDRAWN[0][1])
      const said = await check(folder)
      const lines = said.out.split('\n').filter((line) => line.startsWith('  To look at:'))
      expect(lines).toHaveLength(13)
      expect(lines[0]).toBe(`  To look at: ${redrawnSays('icons/odd-00.svg')}`)
      expect(lines[12]).toMatch(/8 more/)
      expect(said.out).toContain('and 23 more pictures.')
      expect(said.code).toBe(EXIT.ok)
    })

    it('makes the page of the card of the check, and writes a mark of a name that a terminal draws as nothing by its number on standard error too', async () => {
      const folder = await copyOfHello('page-checked')
      const joiner = String.fromCodePoint(0x200d)
      await writeFile(path.join(folder, `icons/a${joiner}b.svg`), NOT_DRAWN[0][1])
      await writeFile(path.join(folder, 'icons/crate.svg'), REDRAWN[0][1])
      const { out, err, code } = await check(folder, '--page')
      expect(code).toBe(EXIT.failed)
      expect(err).toContain(`Left out: "icons/a\\u200db.svg" is not drawn: ${why}`)
      expect(err).toContain(`To look at: ${redrawnSays('icons/crate.svg')}`)
      expect(`${out}${err}`).not.toContain(joiner)
      expect(out).toContain('2 shapes and 3 pictures.')
    })

    it('says in its help what exit code 0 of a check means, and no option beside the question of an install', async () => {
      const help = (await check('--help')).out.replace(/\s+/g, ' ')
      expect(help).toContain('Exit code of check: 0 when the app takes everything of every pack that the check can judge, 1 when one has a fault or something was left out,')
      expect(help).not.toContain('act only with --yes')
    })

    it.each(NOT_DRAWN)('names the picture of a shape that holds %s alone as not drawn, with why, and ends 1', async (what, text) => {
      const folder = await copyOfHello(`shape-picture-${NOT_DRAWN.findIndex(([name]) => name === what)}`)
      await writeFile(path.join(folder, 'shapes/router.svg'), text)
      const said = await check(folder)
      const lines = said.out.split('\n')
      expect(lines.slice(-2)).toEqual([`  Left out: "shapes/router.svg" is not drawn: ${why}`, `Superglass takes this pack${NOT_ALL(1)}`])
      // No shape of the pack has a picture of its own that is drawn now: the card counts none.
      expect(lines).toContain('  Brings 2 shapes and 3 pictures.')
      expect(said).toMatchObject({ code: EXIT.failed, err: '' })
      const json = await check(folder, '--json')
      expect(JSON.parse(json.out)).toMatchObject({ taken: true, packs: [{ shapes: 2, icons: 3, left: [`"shapes/router.svg" is not drawn: ${why}`], faults: [] }] })
      expect(json.code).toBe(EXIT.failed)
    })

    it('names a picture of "icons" that is not drawn, and does not count it', async () => {
      const folder = await copyOfHello('icon-not-drawn')
      const [, text] = NOT_DRAWN[0]
      await writeFile(path.join(folder, 'icons/crate.svg'), text)
      const said = await check(folder)
      expect(said.out.split('\n').slice(-4)).toEqual([
        '  Brings 2 shapes, 1 with its own picture, and 2 more pictures.',
        '  Samples: "Router", "Crate".',
        `  Left out: "icons/crate.svg" is not drawn: ${why}`,
        `Superglass takes this pack${NOT_ALL(1)}`,
      ])
      expect(said.code).toBe(EXIT.failed)
    })

    it('says a picture of a folder with no small file by its name alone, and shows it as no sample', async () => {
      await layPicture('loose-pictures/fine.svg')
      await writeFile(path.join(root, 'loose-pictures/odd.svg'), NOT_DRAWN[2][1])
      expect((await check('loose-pictures')).out).toBe(
        `"loose-pictures": "loose-pictures"\n  No superglass-pack.json here: read as a folder of pictures.\n  Brings 0 shapes and 1 picture.\n  Samples: "fine".\n  Left out: "odd.svg" is not drawn: ${why}\nSuperglass takes this pack${NOT_ALL(1)}`,
      )
    })

    it('has no line for a picture in the artwork format, whatever a comment of it holds', async () => {
      const folder = await copyOfHello('hello-with-comments')
      await writeFile(path.join(folder, 'shapes/router.svg'), picture(`<!-- <${SCRIPT}>1</${SCRIPT}> -->${DRAWN}`))
      const said = await check(folder)
      expect(said.out).toBe(`${HELLO_CARD.replace('"hello"', '"hello-with-comments"')}\nSuperglass takes this pack.`)
      expect(said.code).toBe(EXIT.ok)
    })

    it('says twelve of the pictures that are not drawn and how many more there are', async () => {
      const folder = await copyOfHello('many-not-drawn')
      for (let at = 0; at < 20; at++) await writeFile(path.join(folder, `icons/odd-${String(at).padStart(2, '0')}.svg`), NOT_DRAWN[1][1])
      const left = (await check(folder)).out.split('\n').filter((line) => line.startsWith('  Left out:'))
      expect(left).toHaveLength(13)
      expect(left[0]).toBe(`  Left out: "icons/odd-00.svg" is not drawn: ${why}`)
      expect(left[12]).toMatch(/8 more/)
    })

    it('says a name of a shape that was cut, and ends 1', async () => {
      const folder = await copyOfHello('long-name')
      const file = path.join(folder, 'shapes/crate.json')
      await writeFile(file, JSON.stringify({ ...(JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>), name: 'N'.repeat(5_000) }))
      const said = await check(folder)
      expect(said.out.split('\n').slice(-2)).toEqual(['  Left out: "shapes/crate.json": "name" has 5,000 characters and was cut to the first 40.', `Superglass takes this pack${NOT_ALL(1)}`])
      expect(said.code).toBe(EXIT.failed)
    })
  })
})

describe('superglass pack check --page of a pack that brings an icon set', () => {
  const CHALK = path.resolve(__dirname, '../../examples/packs/chalk')
  const PAPER_AND_INK = JSON.stringify({ paper: '#f6efe2', ink: '#3b2a1a' })
  const BRINGS_A_SET = { iconSet: { contract: 1 } }

  /** A pack named Kiln under the root of these cases that brings an icon set alone: the files of the set, each by its name. */
  async function kiln(name: string, files: Record<string, string>): Promise<string> {
    const folder = path.join(root, name)
    await mkdir(path.join(folder, 'iconSet'), { recursive: true })
    await writeFile(path.join(folder, SMALL), JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Kiln', brings: BRINGS_A_SET }))
    for (const [file, text] of Object.entries(files)) await writeFile(path.join(folder, 'iconSet', file), text)
    return folder
  }

  /** The paragraphs of a page under its heading "Icon set": none where the page has no such part. */
  function setSaid(page: string): string[] {
    const blocks = page.split('\n\n')
    return blocks.includes('## Icon set') ? blocks.slice(blocks.indexOf('## Icon set') + 1, blocks.indexOf('## Icon set') + 3) : []
  }

  /** A picture of the example set, as a set keeps one. */
  const picture = (concept: string): Promise<string> => readFile(path.join(CHALK, 'iconSet', `${concept}.svg`), 'utf8')

  it('says of a set that is a grammar alone that it has no picture of its own, and the id that the folder makes', async () => {
    const said = await check(await kiln('kiln-grammar', { 'grammar.json': PAPER_AND_INK }), '--page')
    expect(said).toMatchObject({ code: EXIT.ok, err: '' })
    expect(said.out.split('\n\n').slice(0, 2)).toEqual(['# Kiln', '0 shapes and an icon set.'])
    const [holds, chosen] = setSaid(said.out)
    expect(holds).toContain(' It has no pictures of its own: its grammar draws every picture. ')
    expect(chosen.endsWith(' A script or an agent chooses it with the operation `setSettings` and `"shapeTheme": "x-kiln-grammar"`.')).toBe(true)
  })

  it('counts the pictures of a set that has no grammar, and says that Icon tiles draw the rest', async () => {
    const said = await check(await kiln('kiln-pictures', { 'computer.svg': await picture('computer'), 'checkpoint.svg': await picture('checkpoint') }), '--page')
    expect(said).toMatchObject({ code: EXIT.ok, err: '' })
    expect(setSaid(said.out)[0]).toContain(' It has 2 pictures of its own: Icon tiles draw the rest. ')
  })

  it('says nothing of a set that was left out: the page has the shapes and the icons alone, standard error says what was left, and the exit code is 1', async () => {
    const folder = await copyOfHello('kiln-stray', { brings: { icons: { contract: 1 }, shapes: { contract: 1 }, ...BRINGS_A_SET } })
    await mkdir(path.join(folder, 'iconSet'))
    await writeFile(path.join(folder, 'iconSet', 'grammar.json'), PAPER_AND_INK)
    await writeFile(path.join(folder, 'iconSet', 'notes.txt'), 'fire at dawn')
    const said = await check(folder, '--page')
    expect(said.code).toBe(EXIT.failed)
    expect(said.err).toContain('Left out: The icon set of this pack was left')
    expect(said.out).toBe((await check(await copyOfHello('kiln-none'), '--page')).out)
    expect(said.out).not.toMatch(/icon set/i)
  })

  it('says with --json the page that --page prints of a pack with a set, letter for letter', async () => {
    const folder = await kiln('kiln-json', { 'grammar.json': PAPER_AND_INK, 'conversation.svg': await picture('conversation') })
    const { page } = JSON.parse((await check(folder, '--json', '--page')).out) as { page: string }
    expect(page).toBe(`${(await check(folder, '--page')).out}\n`)
    expect(setSaid(page)[0]).toContain(' It has 1 picture of its own: its grammar draws the rest. ')
  })

  it('counts the pictures of the example pack that brings a set as its folder holds them, and writes nothing there', async () => {
    const pictures = (await readdir(path.join(CHALK, 'iconSet'))).filter((file) => file.endsWith('.svg')).length
    expect(pictures).toBeGreaterThan(1)
    const before = await asItLies(CHALK)
    const said = await check(CHALK, '--page')
    expect(said).toMatchObject({ code: EXIT.ok, err: '' })
    expect(said.out).toContain('\n\n0 shapes and an icon set.\n\n')
    expect(setSaid(said.out)[0]).toContain(` It has ${pictures} pictures of its own: its grammar draws the rest. `)
    expect(setSaid(said.out)[1]).toContain('`"shapeTheme": "x-chalk"`')
    expect(await asItLies(CHALK)).toEqual(before)
  })
})

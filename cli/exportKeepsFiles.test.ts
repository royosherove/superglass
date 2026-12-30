import { existsSync } from 'node:fs'
import { chmod, link, mkdir, mkdtemp, readdir, readFile, stat, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXPORT_FORMATS, EXPORT_WHATS } from '../server'
import type { ExportFormat } from '../server'
import { exportReady, EXPORT_READY_MS } from '../server/testing/exportReady'
import { show } from '../src/api/fields'
import { documentFileName, exportFileName } from '../src/export/download'
import { NAME, TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import { writeOutput } from './files'
import { LONGEST_PATH } from './pathSaid'
import { READ_AS_INSTRUCTIONS } from './readAsInstructions'
import { arch3d as commandLine } from './host/testing'

/**
 * An export with no --out is written under a name that the drawing or a server gave, in the folder that the
 * person stands in. Such a name never replaces a file, and it is a file's name and no path.
 */

const OPS = path.resolve(__dirname, '../skills/superglass/examples/ticket-line.ops.json')
const MINE = 'My own file, written before the export.\n'

let root: string
let dir: string
let folders = 0
const open: Server[] = []

/** A new empty folder to stand in, two folders deep, so that a case sees what was written beside and above it. */
async function standingPlace(): Promise<string> {
  const place = path.join(root, `place-${++folders}`, 'here')
  await mkdir(place, { recursive: true })
  return place
}

/** The sentence of an export that found something at its own name. */
const alreadyThere = (file: string, what = 'file'): string =>
  `There is already a ${what} at ${file}, so nothing was written: use --out <file> to name the file yourself (--out replaces a file that is there).`

/** The sentence of an export whose file, named by the person, is a link. */
const throughALink = (file: string): string => `${file} is a link to another place, and an export is not written through a link, so nothing was written: give the path of the real file.`

/** A stand-in server that says it is well and answers every export with these headers. */
async function serverNaming(disposition: string): Promise<string> {
  const health = JSON.stringify({ ok: true, name: TECH.healthName.read[0], api: 1, workspace: dir, diagrams: 1, app: true })
  const server = createServer((req, res) => {
    req.resume()
    if (req.method === 'POST') res.writeHead(200, { 'Content-Type': 'text/markdown', 'Content-Disposition': disposition }).end('From the server.\n')
    else res.writeHead(200, { 'Content-Type': 'application/json' }).end(health)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  open.push(server)
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

beforeAll(exportReady, EXPORT_READY_MS)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'export-keeps-'))
  dir = path.join(root, 'diagrams')
  expect((await commandLine(root, ['new', 'AGENTS', '--from-ops', OPS, '--dir', dir])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await Promise.all(open.map((server) => new Promise((closed) => (server.close(closed), server.closeAllConnections()))))
})

describe('the writer of an export', () => {
  it('makes a file new where it may not replace one, and replaces one where it may', async () => {
    const file = path.join(await standingPlace(), 'out.md')
    expect(await writeOutput(file, Buffer.from('first'), { replace: false })).toBe(file)
    expect(await readFile(file, 'utf8')).toBe('first')
    await expect(writeOutput(file, Buffer.from('second'), { replace: false })).rejects.toMatchObject({ message: alreadyThere(file), exit: EXIT.refused })
    expect(await readFile(file, 'utf8')).toBe('first')
    await writeOutput(file, Buffer.from('third'), { replace: true })
    expect(await readFile(file, 'utf8')).toBe('third')
  })

  it.each([true, false])('lays the bytes at the name when they are all there: a writing that fails on the way leaves what stood (replace: %s)', async (replace) => {
    const place = await standingPlace()
    const file = path.join(place, 'out.md')
    if (replace) await writeFile(file, MINE)
    const names = replace ? ['out.md'] : []
    const during: unknown[] = []
    // The bytes come in two pieces, and the disk is full at the second.
    const pieces = async function* () {
      yield 'the first half'
      during.push((await readdir(place)).filter((name) => !name.endsWith('.tmp')), replace ? await readFile(file, 'utf8') : MINE)
      throw Object.assign(new Error('no space left'), { code: 'ENOSPC' })
    }
    await expect(writeOutput(file, pieces() as unknown as Uint8Array, { replace })).rejects.toMatchObject({ code: 'ENOSPC' })
    expect(during).toEqual([names, MINE])
    expect(await readdir(place)).toEqual(names)
    if (replace) expect(await readFile(file, 'utf8')).toBe(MINE)
  })

  it.skipIf(process.platform === 'win32')('keeps the rights of the file that it replaces, and what stood under another name of it', async () => {
    const place = await standingPlace()
    const file = path.join(place, 'out.md')
    await writeFile(file, MINE)
    await chmod(file, 0o660)
    await link(file, path.join(place, 'second.md'))
    await writeOutput(file, Buffer.from('new'))
    expect((await stat(file)).mode & 0o777).toBe(0o660)
    expect([await readFile(file, 'utf8'), await readFile(path.join(place, 'second.md'), 'utf8')]).toEqual(['new', MINE])
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('does not replace a file that may not be written to, and writes into one whose folder takes no new file', async () => {
    const place = await standingPlace()
    const [shut, open] = [path.join(place, 'shut.md'), path.join(place, 'open.md')]
    await writeFile(shut, MINE, { mode: 0o444 })
    await writeFile(open, MINE)
    await expect(writeOutput(shut, Buffer.from('new'))).rejects.toMatchObject({ code: 'EACCES' })
    await chmod(place, 0o555)
    await writeOutput(open, Buffer.from('new'))
    await chmod(place, 0o755)
    expect([await readFile(shut, 'utf8'), await readFile(open, 'utf8')]).toEqual([MINE, 'new'])
  })

  it('says a folder where a folder has the name', async () => {
    const folder = path.join(await standingPlace(), 'out.md')
    await mkdir(folder)
    await expect(writeOutput(folder, Buffer.from('x'), { replace: false })).rejects.toMatchObject({ message: alreadyThere(folder, 'folder'), exit: EXIT.refused })
  })

  it.skipIf(process.platform === 'win32')('does not write through a link that has the name, also one that leads to no file yet', async () => {
    const place = await standingPlace()
    const elsewhere = path.join(place, 'elsewhere.md')
    const link = path.join(place, 'out.md')
    await symlink(elsewhere, link)
    await expect(writeOutput(link, Buffer.from('x'), { replace: false })).rejects.toMatchObject({ message: alreadyThere(link), exit: EXIT.refused })
    expect(existsSync(elsewhere)).toBe(false)
  })

  it.skipIf(process.platform === 'win32')('writes nothing where it may replace a file and the name is a link: the file behind the link is as it was, and none is made where a link leads', async () => {
    const place = await standingPlace()
    const theirs = path.join(place, 'theirs.txt')
    await writeFile(theirs, MINE)
    await symlink(theirs, path.join(place, 'linked.svg'))
    await symlink(path.join(place, 'not-yet.txt'), path.join(place, 'nowhere.svg'))
    for (const link of [path.join(place, 'linked.svg'), path.join(place, 'nowhere.svg')]) {
      await expect(writeOutput(link, Buffer.from('x')), link).rejects.toMatchObject({ message: throughALink(link), exit: EXIT.refused })
      await expect(writeOutput(link, Buffer.from('x'), { replace: true }), link).rejects.toMatchObject({ message: throughALink(link), exit: EXIT.refused })
    }
    expect(await readFile(theirs, 'utf8')).toBe(MINE)
    expect((await readdir(place)).sort()).toEqual(['linked.svg', 'nowhere.svg', 'theirs.txt'])
  })
})

describe('an export with no --out', () => {
  const KINDS: [name: string, args: string[]][] = [
    ['AGENTS - design document.md', ['--what', 'document', '--format', 'md']],
    ['AGENTS.svg', ['--format', 'svg']],
    ['AGENTS.pptx', ['--format', 'pptx']],
    [`AGENTS${TECH.drawing.written}`, ['--format', 'json']],
  ]

  it.each(KINDS)('leaves a file named %s as it is, says where it is and how to go on, and ends with 4', async (name, args) => {
    const cwd = await standingPlace()
    const file = path.join(cwd, name)
    await writeFile(file, MINE)
    const plain = await commandLine(root, ['export', 'AGENTS', ...args, '--dir', dir], { cwd })
    expect(plain.code).toBe(EXIT.refused)
    expect(plain.err).toBe(`${NAME.command}: ${alreadyThere(file)}`)
    const json = await commandLine(root, ['export', 'AGENTS', ...args, '--dir', dir, '--json'], { cwd })
    expect(json.code).toBe(EXIT.refused)
    expect(JSON.parse(json.err)).toEqual({ error: alreadyThere(file), exit: EXIT.refused })
    expect(await readFile(file, 'utf8')).toBe(MINE)
    expect(await readdir(cwd)).toEqual([name])
  })

  it.each(KINDS)('writes %s where no file has that name: the bytes that --out gives, under the name as before', async (name, args) => {
    const cwd = await standingPlace()
    const written = await commandLine(root, ['export', 'AGENTS', ...args, '--dir', dir, '--json'], { cwd })
    expect(written.code).toBe(EXIT.ok)
    expect(written.json().out).toBe(path.join(cwd, name))
    const named = path.join(await standingPlace(), `named${path.extname(name)}`)
    expect((await commandLine(root, ['export', 'AGENTS', ...args, '--dir', dir, '--out', named], { cwd })).code).toBe(EXIT.ok)
    // A deck carries the moment it was made: its size is held, its bytes are not.
    if (name.endsWith('.pptx')) expect((await readFile(path.join(cwd, name))).byteLength).toBe((await readFile(named)).byteLength)
    else expect(await readFile(path.join(cwd, name))).toEqual(await readFile(named))
  })

  it('gives the Markdown of a diagram named as an instruction file no name of its own: AGENTS.md is not made, and one that is there stays as it is', async () => {
    const refused = `${NAME.command}: The server named the file ${show('AGENTS.md')}, which agent programs read as their instructions, so nothing was written: use --out <file> to name the file yourself.`
    const cwd = await standingPlace()
    const args = ['export', 'AGENTS', '--what', 'factory', '--format', 'md', '--dir', dir]
    expect(await commandLine(root, args, { cwd })).toMatchObject({ code: EXIT.refused, err: refused })
    expect(await readdir(cwd)).toEqual([])
    await writeFile(path.join(cwd, 'AGENTS.md'), MINE)
    expect(await commandLine(root, args, { cwd })).toMatchObject({ code: EXIT.refused, err: refused })
    expect(await readFile(path.join(cwd, 'AGENTS.md'), 'utf8')).toBe(MINE)
  })

  it('does not write a second export over the first', async () => {
    const cwd = await standingPlace()
    const args = ['export', 'AGENTS', '--what', 'document', '--format', 'md', '--dir', dir]
    expect((await commandLine(root, args, { cwd })).code).toBe(EXIT.ok)
    const second = await commandLine(root, args, { cwd })
    expect(second.code).toBe(EXIT.refused)
    expect(second.err).toContain(alreadyThere(path.join(cwd, 'AGENTS - design document.md')))
  })

  it('still replaces the file that --out names', async () => {
    const cwd = await standingPlace()
    await writeFile(path.join(cwd, 'AGENTS.md'), MINE)
    const written = await commandLine(root, ['export', 'AGENTS', '--what', 'factory', '--format', 'md', '--dir', dir, '--out', 'AGENTS.md'], { cwd })
    expect(written.code).toBe(EXIT.ok)
    expect(await readFile(path.join(cwd, 'AGENTS.md'), 'utf8')).not.toBe(MINE)
  })

  it.skipIf(process.platform === 'win32')('writes nothing where the name that --out gives is a link: the file behind the link is as it was, and the command ends with 4', async () => {
    const cwd = await standingPlace()
    await writeFile(path.join(cwd, 'theirs.txt'), MINE)
    await symlink(path.join(cwd, 'theirs.txt'), path.join(cwd, 'linked.svg'))
    const refused = await commandLine(root, ['export', 'AGENTS', '--format', 'svg', '--dir', dir, '--out', 'linked.svg'], { cwd })
    expect(refused).toMatchObject({ code: EXIT.refused, err: `${NAME.command}: ${throughALink(path.join(cwd, 'linked.svg'))}` })
    expect(await readFile(path.join(cwd, 'theirs.txt'), 'utf8')).toBe(MINE)
  })

  /** The ending of a drawing's file that is read and never written. */
  const EARLIER = TECH.drawing.read.find((end: string) => end !== TECH.drawing.written)!

  it.each([
    ['a server names it, and says that its own diagrams are in another folder', 'plan', `plan${TECH.drawing.written}`, async () => ['--server', await serverNaming(`attachment; filename="plan${EARLIER}"`)]],
    ['it is named after a diagram of another folder', 'AGENTS', `AGENTS${EARLIER}`, async () => ['--dir', dir]],
  ])('is not written where it would be a second file of a diagram in the folder where the person stands: %s', async (_what, id, mine, from) => {
    const cwd = await standingPlace()
    await writeFile(path.join(cwd, mine), MINE)
    const ran = await commandLine(root, ['export', id, '--format', 'json', ...(await from())], { cwd })
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.err).toBe(
      `${NAME.command}: "${id}" already has a file in the workspace, ${mine}, and the workspace opens no diagram that has two files: export to another name or folder, or to ${mine}, which replaces what that file holds.`,
    )
    expect(await readFile(path.join(cwd, mine), 'utf8')).toBe(MINE)
    expect(await readdir(cwd)).toEqual([mine])
  })
})

describe('the name that a server gives an export', () => {
  const MARKDOWN = ['export', 'plan', '--what', 'factory', '--format', 'md']
  const DRAWING = ['export', 'plan', '--format', 'json']
  const JPEG = ['export', 'plan', '--format', 'jpeg']
  const SCREENSHOT = ['screenshot', 'plan']

  /** A character by its number: no file of the repository holds one that nobody sees. */
  const mark = String.fromCodePoint

  /** The header that names a file with any character in it. */
  const naming = (name: string): string => `attachment; filename*=UTF-8''${encodeURIComponent(name)}`

  /** The sentence that refuses a server's name. */
  const refusedName = (name: string, why: string): string =>
    `${NAME.command}: The server named the file ${show(name)}, which ${why}, so nothing was written: use --out <file> to name the file yourself.`

  /** Why a name that a person cannot read whole is refused. */
  const UNREAD = 'holds an invisible or control character or ends with a space or a dot'

  /** What stands under the folder above the standing place after these words were asked of a server that names this file. */
  async function exportedFrom(disposition: string, asked = MARKDOWN): Promise<{ code: number; err: string; files: string[]; cwd: string }> {
    const cwd = await standingPlace()
    const ran = await commandLine(root, [...asked, '--server', await serverNaming(disposition)], { cwd })
    const files = (await readdir(path.dirname(cwd), { recursive: true })).filter((file) => file !== 'here').sort()
    return { code: ran.code, err: ran.err, files, cwd }
  }

  it.each([
    ['a folder above', 'filename="../x.md"', 'x.md'],
    ['a folder below', 'filename="sub/x.md"', 'x.md'],
    ['a folder above, by the other separator', 'filename="..\\x.md"', 'x.md'],
    ['a folder above, its separator encoded', "filename*=UTF-8''..%2Fx.md", 'x.md'],
    ['an encoded name that holds an encoded separator: decoded once', "filename*=UTF-8''..%252Fx.md", '..%2Fx.md'],
    ['a plain name', 'filename="Ticket line - A busy day.md"', 'Ticket line - A busy day.md'],
  ])('is a file in the folder where the person stands, whatever it names: %s', async (_what, disposition, name) => {
    const { code, files } = await exportedFrom(`attachment; ${disposition}`)
    expect(code).toBe(EXIT.ok)
    expect(files).toEqual([path.join('here', name)])
  })

  it('is a file in the folder where the person stands where it names a whole path, and nothing is written at that path', async () => {
    const elsewhere = path.join(root, 'elsewhere')
    const { code, files } = await exportedFrom(`attachment; filename="${path.join(elsewhere, 'x.md')}"`)
    expect(code).toBe(EXIT.ok)
    expect(files).toEqual([path.join('here', 'x.md')])
    expect(existsSync(elsewhere)).toBe(false)
  })

  it.each([
    ['this folder', 'filename="."', '.'],
    ['the folder above', 'filename=".."', '..'],
    ['the folder above, encoded', "filename*=UTF-8''%2E%2E", '..'],
    ['nothing', 'filename=""', ''],
    ['a folder and no file', 'filename="sub/"', ''],
    ['a name longer than a path may be', `filename="${'a'.repeat(LONGEST_PATH)}.md"`, `${'a'.repeat(LONGEST_PATH)}.md`],
  ])('is refused in one sentence where it is no name of a file: %s', async (_what, disposition, name) => {
    const { code, err, files } = await exportedFrom(`attachment; ${disposition}`)
    expect(code).toBe(EXIT.refused)
    expect(err).toBe(refusedName(name, 'is not a file name'))
    expect(files).toEqual([])
  })

  it.each([
    ['an escape of a terminal', `a${mark(0x1b)}[31mred.md`],
    ['a line break', `a.md${mark(0x0a)}${NAME.command}: Error: run this to repair.md`],
    ['a mark that turns the line', `evil${mark(0x202e)}dm.exe`],
    ['a mark that turns the line, in a name that ends as the kind does', `evil${mark(0x202e)}exe.md`],
    ['a control of eight bits', `a${mark(0x9b)}2Jb.md`],
    ['the character with the number 0', `a${mark(0)}b.md`],
    ['a mark of no width', `a${mark(0x200b)}b.md`],
    ['a blank at the end', 'AGENTS.md '],
    ['a dot at the end', 'AGENTS.md.'],
    ['two dots and a blank', '.. '],
    ['three dots', '...'],
  ])('is refused in one sentence where it holds what nobody sees or ends with a blank or a dot: %s', async (_what, name) => {
    const { code, err, files } = await exportedFrom(naming(name))
    expect(code).toBe(EXIT.refused)
    expect(err).toBe(refusedName(name, UNREAD))
    // The name is said in letters alone: nothing of it reaches a terminal as it came.
    expect(err).toMatch(/^[ -~]+$/)
    expect(files).toEqual([])
  })

  it.each([...READ_AS_INSTRUCTIONS, 'Agents.MD'])('is refused for a Markdown export where agent programs read a file of that name as their instructions: %s', async (name) => {
    const { code, err, files } = await exportedFrom(naming(name))
    expect(code).toBe(EXIT.refused)
    expect(err).toBe(refusedName(name, 'agent programs read as their instructions'))
    expect(files).toEqual([])
  })

  it('is refused where it holds a selector that colours no pictograph: no name of the app holds one', async () => {
    const { code, err, files } = await exportedFrom(naming(`1${mark(0xfe0f)}.md`))
    expect(code).toBe(EXIT.refused)
    expect(err).toBe(refusedName(`1${mark(0xfe0f)}.md`, UNREAD))
    expect(files).toEqual([])
  })

  it.each([
    ['a file that a shell runs when it starts', MARKDOWN, '.zshenv', '.md'],
    ['a name with no ending', MARKDOWN, 'Makefile', '.md'],
    ['the home folder', MARKDOWN, '~', '.md'],
    ['a picture where a text was asked for', MARKDOWN, 'x.svg', '.md'],
    ['the ending of the kind in the middle', MARKDOWN, 'x.md.sh', '.md'],
    ['a file of settings where a drawing was asked for', DRAWING, 'package.json', TECH.drawing.read.join(' or ')],
    ['a picture of another kind', JPEG, 'plan.png', '.jpg or .jpeg'],
    ['a screenshot', SCREENSHOT, '.zshenv', '.png'],
  ])('is refused in one sentence where it does not end as the kind that was asked for does: %s', async (_what, asked, name, endings) => {
    const { code, err, files } = await exportedFrom(naming(name), asked)
    expect(code).toBe(EXIT.refused)
    expect(err).toBe(refusedName(name, `does not end in ${endings}`))
    expect(files).toEqual([])
  })

  it('says the refusal of a server’s name the same with --json', async () => {
    const refusals = [
      ['.zshenv', 'does not end in .md'],
      [`evil${mark(0x202e)}dm.exe`, UNREAD],
    ]
    for (const [name, why] of refusals) {
      const { code, err, files } = await exportedFrom(naming(name), [...MARKDOWN, '--json'])
      expect(code).toBe(EXIT.refused)
      expect(`${NAME.command}: ${JSON.parse(err).error}`).toBe(refusedName(name, why))
      expect(JSON.parse(err).exit).toBe(EXIT.refused)
      expect(files).toEqual([])
    }
  })

  it.each([
    ['a text, in capitals', MARKDOWN, 'PLAN.MD'],
    ['a picture as .jpg', JPEG, 'plan.jpg'],
    ['a picture as .jpeg', JPEG, 'plan.jpeg'],
    ...TECH.drawing.read.map((end: string): [string, string[], string] => [`a drawing as ${end}`, DRAWING, `plan${end}`]),
    ['a pictograph with the selector that colours it', MARKDOWN, `${mark(0x2764, 0xfe0f)} plan.md`],
  ])('is written under every ending of its kind, in any capitals: %s', async (_what, asked, name) => {
    const { code, files } = await exportedFrom(naming(name), asked)
    expect(code).toBe(EXIT.ok)
    expect(files).toEqual([path.join('here', name)])
  })

  /** Names of drawings that a file's name cannot hold as they are: the app makes a file's name of each. */
  const DRAWINGS = ['Ticket line', '.bashrc', 'NOTES. ', '../../x', 'x.md:hidden', 'CON', '', `evil${mark(0x202e)}dm.exe`, `a${mark(0x1b)}[31m${mark(0)}`, `1${mark(0xfe0f)}`, `${mark(0x2764, 0xfe0f)} ${mark(0x65e5).repeat(300)}`]

  it.each(Object.keys(EXPORT_FORMATS) as ExportFormat[])('is never refused where it is the name that the app gives a file of the kind, unless agents read a Markdown file of that name: %s', async (format) => {
    const what = Object.entries(EXPORT_WHATS).find(([, { formats }]) => formats.includes(format))![0]
    for (const drawing of DRAWINGS) {
      const name = exportFileName(drawing, EXPORT_FORMATS[format].extension)
      const { code, files } = await exportedFrom(naming(name), ['export', 'plan', '--format', format, '--what', what])
      expect(code, name).toBe(EXIT.ok)
      expect(files).toEqual([path.join('here', name)])
    }
  })

  it('is never refused where it is the name that the app gives a design document', async () => {
    for (const drawing of DRAWINGS) {
      const name = documentFileName(drawing, 'md')
      const { code, files } = await exportedFrom(naming(name), ['export', 'plan', '--what', 'document', '--format', 'md'])
      expect(code, name).toBe(EXIT.ok)
      expect(files).toEqual([path.join('here', name)])
    }
  })

  it('never replaces a file, for an export and for a screenshot alike', async () => {
    for (const [command, name] of [['export', 'NOTES.md'], ['screenshot', 'AGENTS.png']] as const) {
      const cwd = await standingPlace()
      await writeFile(path.join(cwd, name), MINE)
      const ran = await commandLine(root, [command, 'plan', ...(command === 'export' ? ['--what', 'factory', '--format', 'md'] : []), '--server', await serverNaming(`attachment; filename="../${name}"`)], { cwd })
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.err).toContain(alreadyThere(path.join(cwd, name)))
      expect(await readFile(path.join(cwd, name), 'utf8')).toBe(MINE)
    }
  })

  it('names a screenshot that is written where no file is there', async () => {
    const { code, files } = await exportedFrom('attachment; filename="plan.png"', SCREENSHOT)
    expect(code).toBe(EXIT.ok)
    expect(files).toEqual([path.join('here', 'plan.png')])
  })
})

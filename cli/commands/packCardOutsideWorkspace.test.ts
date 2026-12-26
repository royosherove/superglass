import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { fileEndWritten } from '../../src/model/fileEnds'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/** `superglass pack install` of a folder, typed where the workspace folder does not stand: the list first, then the sentence. */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))

const HELLO = path.resolve(__dirname, '../../examples/packs/hello')
const HELLO_CARD = ['"hello": "Hello pack", release "1.0.0"', '  About: "Three pictures and two shapes to try a pack with."', '  Says its author is "Superglass".', '  Says its license is "MIT".', '  Brings 2 shapes and 3 pictures.', '  Samples: "Router", "Crate".']
const TWO_FILES = '  Fault: This folder holds 2 extension files and no pack: add each with File, Extensions, "Add from a file", or with superglass extension add <file>.'

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-card-outside-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A folder to install, filled by the row, and beside it the path of a workspace folder that is not made. */
function laid(name: string, fill: (folder: string) => void = () => undefined): { folder: string; gone: string } {
  made += 1
  const folder = path.join(root, `from-${made}`, name)
  fs.mkdirSync(folder, { recursive: true })
  fill(folder)
  return { folder, gone: path.join(root, `ws-${made}`) }
}

const withPack = (folder: string): void => fs.cpSync(HELLO, folder, { recursive: true })
const withExtensionFiles = (folder: string): void => { for (const name of ['costs', 'reviews']) fs.writeFileSync(path.join(folder, `${name}${fileEndWritten('extension')}`), '{}') }

async function install(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const [out, err]: string[][] = [[], []]
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => 'y\n', env: {}, cwd: root, home: root }
  const code = await run(['pack', 'install', ...args], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const noWorkspace = (gone: string): string => `There is no workspace folder "${gone}".`
/** A failure as a person reads it on standard error: the command's name stands before it. */
const failed = (said: string): string => `${NAME.command}: ${said}`

describe('pack install of a folder where the workspace folder does not stand', () => {
  it('prints the folder and the card of its pack, then says that there is no workspace folder, and ends as for a thing that is not there', async () => {
    const { folder, gone } = laid('hello', withPack)
    expect(await install(folder, '--dir', gone)).toEqual({ code: EXIT.notFound, out: [`From "${folder}":`, ...HELLO_CARD].join('\n'), err: failed(noWorkspace(gone)) })
  })

  it('prints of a folder that holds the files of extensions and no pack where they go, then the same sentence', async () => {
    const { folder, gone } = laid('views', withExtensionFiles)
    expect(await install(folder, '--dir', gone)).toEqual({ code: EXIT.notFound, out: [`From "${folder}":`, '"views": "views"', TWO_FILES].join('\n'), err: failed(noWorkspace(gone)) })
  })

  it('prints the same list of an empty folder, of a dry run and after --yes', async () => {
    const { folder, gone } = laid('empty')
    const out = [`From "${folder}":`, '"empty": "empty"', '  Fault: This pack brings no shape and no picture.'].join('\n')
    for (const option of [[], ['--dry-run'], ['--yes']]) expect(await install(folder, '--dir', gone, ...option)).toEqual({ code: EXIT.notFound, out, err: failed(noWorkspace(gone)) })
  })

  it('lists the lines of a dry run in a workspace but those that are said of the workspace', async () => {
    const { folder, gone } = laid('hello', withPack)
    const workspace = path.join(path.dirname(folder), 'ws')
    fs.mkdirSync(workspace)
    const inside = (await install(folder, '--dir', workspace, '--dry-run')).out.split('\n')
    const outside = (await install(folder, '--dir', gone)).out.split('\n')
    expect(inside.filter((line) => !outside.includes(line))).toEqual([expect.stringMatching(/^ {2}Writes \d+ files into "packs\/hello"\.$/), 'Nothing was installed: this was a dry run.'])
    expect(outside.filter((line) => !inside.includes(line))).toEqual([])
  })

  it('lists only the packs that --only names, and refuses an id that the folder does not hold as in a workspace', async () => {
    const { folder, gone } = laid('several', (several) => { for (const id of ['hello', 'other']) fs.cpSync(HELLO, path.join(several, id), { recursive: true }) })
    const one = await install(folder, '--dir', gone, '--only', 'other')
    expect([one.code, one.out.split('\n').filter((line) => !line.startsWith('  ')), one.err]).toEqual([EXIT.notFound, [`From "${folder}":`, '"other": "Hello pack", release "1.0.0"'], failed(noWorkspace(gone))])
    const unknown = await install(folder, '--dir', gone, '--only', 'absent')
    expect([unknown.code, unknown.out, unknown.err]).toEqual([EXIT.notFound, '', expect.stringContaining('no pack "absent"')])
  })

  it('with --json prints nothing on standard output and the failure alone as one object', async () => {
    const { folder, gone } = laid('hello', withPack)
    for (const option of ['--dry-run', '--yes']) expect(await install(folder, '--dir', gone, '--json', option)).toEqual({ code: EXIT.notFound, out: '', err: JSON.stringify({ error: noWorkspace(gone), exit: EXIT.notFound }) })
  })

  it('makes no workspace folder and changes nothing of the folder that it read', async () => {
    const { folder, gone } = laid('hello', withPack)
    const stood = fs.readdirSync(path.dirname(folder), { recursive: true }).sort()
    await install(folder, '--dir', gone, '--yes')
    expect([fs.existsSync(gone), fs.readdirSync(path.dirname(folder), { recursive: true }).sort()]).toEqual([false, stood])
  })
})

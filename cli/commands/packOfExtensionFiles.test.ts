import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { fileEndWritten } from '../../src/model/fileEnds'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/** `superglass pack check`, `pack install` and `pack list` of a folder that holds the files of extensions and no pack. */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))

const END = fileEndWritten('extension')
const TWO = '  Fault: This folder holds 2 extension files and no pack: add each with File, Extensions, "Add from a file", or with superglass extension add <file>.'
const ONE = '  Fault: This folder holds 1 extension file and no pack: add it with File, Extensions, "Add from a file", or with superglass extension add <file>.'

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-of-extension-files-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A folder "views" that holds so many files of extensions, and a workspace whose packs/ holds a copy of it. */
function laid(many: number): { folder: string; workspace: string } {
  made += 1
  const folder = path.join(root, `from-${made}`, 'views')
  const workspace = path.join(root, `ws-${made}`)
  for (const to of [folder, path.join(workspace, 'packs', 'views')]) {
    fs.mkdirSync(to, { recursive: true })
    for (const name of ['costs', 'reviews'].slice(0, many)) fs.writeFileSync(path.join(to, `${name}${END}`), '{}')
  }
  return { folder, workspace }
}

async function pack(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const [out, err]: string[][] = [[], []]
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => 'y\n', env: {}, cwd: root, home: root }
  const code = await run(['pack', ...args], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** The keys of an answer, each by its path: a list stands as `[]`. */
function keysOf(value: unknown, at = ''): string[] {
  if (Array.isArray(value)) return [...new Set(value.flatMap((one) => keysOf(one, `${at}[]`)))]
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, one]) => [`${at}.${key}`, ...keysOf(one, `${at}.${key}`)])
}

describe('a folder that holds the files of extensions and no pack, at the command', () => {
  it('pack check prints the card with the one sentence and ends as for a pack that is not taken', async () => {
    const { folder } = laid(2)
    expect(await pack('check', folder)).toEqual({ code: 1, out: ['"views": "views"', TWO, 'Superglass does not take this pack: 1 fault.'].join('\n'), err: '' })
  })

  it('pack check says one file in the singular', async () => {
    const { folder } = laid(1)
    expect((await pack('check', folder)).out.split('\n')[1]).toBe(ONE)
  })

  it('pack install prints it, installs nothing and ends as for a pack that is not taken', async () => {
    const { folder, workspace } = laid(2)
    const stood = fs.readdirSync(workspace, { recursive: true }).sort()
    expect(await pack('install', folder, '--dir', workspace)).toEqual({ code: EXIT.refused, out: [`From "${folder}":`, '"views": "views"', TWO, 'Nothing was installed.'].join('\n'), err: '' })
    expect(fs.readdirSync(workspace, { recursive: true }).sort()).toEqual(stood)
  })

  it('pack list says it of such a folder that stands in packs/', async () => {
    const { workspace } = laid(2)
    expect(await pack('list', '--dir', workspace)).toEqual({ code: 0, out: [`Packs in "${path.join(workspace, 'packs')}":`, '"views": "views"', TWO].join('\n'), err: '' })
  })

  it('the answers of --json keep their keys: the sentence stands among the faults', async () => {
    const { folder, workspace } = laid(2)
    const checked = JSON.parse((await pack('check', folder, '--json')).out) as { packs: { faults: string[] }[] }
    expect(keysOf(checked)).toEqual(['.folder', '.taken', '.said', '.packs', '.packs[].id', '.packs[].name', '.packs[].about', '.packs[].release', '.packs[].shapes', '.packs[].icons', '.packs[].samples', '.packs[].left', '.packs[].notes', '.packs[].faults', '.packs[].taken'])
    expect(checked.packs.map(({ faults }) => faults)).toEqual([[TWO.slice('  Fault: '.length)]])
    const listed = JSON.parse((await pack('list', '--dir', workspace, '--json')).out) as { packs: { faults: string[] }[] }
    expect(keysOf(listed)).toEqual(['.folder', '.packs', '.packs[].id', '.packs[].name', '.packs[].about', '.packs[].release', '.packs[].from', '.packs[].mark', '.packs[].icons', '.packs[].shapes', '.packs[].left', '.packs[].faults', '.left', '.unread'])
    expect(listed.packs.map(({ faults }) => faults)).toEqual([[TWO.slice('  Fault: '.length)]])
    const planned = await pack('install', folder, '--dir', workspace, '--dry-run', '--json')
    const plan = JSON.parse(planned.out) as { packs: { faults: string[] }[] }
    expect(keysOf(plan)).toEqual(['.from', '.folder', '.asked', '.said', '.packs', '.packs[].id', '.packs[].name', '.packs[].about', '.packs[].release', '.packs[].shapes', '.packs[].icons', '.packs[].samples', '.packs[].left', '.packs[].notes', '.packs[].faults', '.packs[].does', '.packs[].why', '.packs[].files', '.installed', '.replaced', '.notInstalled', '.notInstalled[].id', '.notInstalled[].why', '.originNotKept'])
    expect(plan.packs.map(({ faults }) => faults)).toEqual([[TWO.slice('  Fault: '.length)]])
  })
})

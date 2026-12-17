import { execFileSync } from 'node:child_process'
import { closeSync, constants, openSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { box, drawn } from '../src/drawio/testing/file'
import { NAME } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `superglass new --from <file>`: a draw.io file with a long head is read as --from-drawio reads it, and a name
 * that is no plain file by the time it is opened is not waited on. Every file and pipe is of the rows' own make.
 */

/** Which path the look takes for the plain file beside it. */
const disk = vi.hoisted(() => ({ lookedAtAs: new Map<string, string>() }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  type Asked = (...all: unknown[]) => Promise<unknown>
  const stat: Asked = (where, ...rest) => (real.stat as Asked)(disk.lookedAtAs.get(String(where)) ?? where, ...rest)
  const stood = { ...real, stat }
  return { ...stood, default: stood }
})

const folders: string[] = []
afterAll(async () => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true })
})

/** A file in a folder of its own, with the text that its row wrote. */
async function fileOf(text: string, name: string): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), 'new-from-file-held-'))
  folders.push(folder)
  const file = path.join(folder, name)
  await writeFile(file, text)
  return file
}

/** What `new` with these arguments prints on each stream, run in the folder of the file with no server to ask. */
async function said(file: string, args: string[]): Promise<{ exit: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const cwd = path.dirname(file)
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd, home: cwd, pipeWithin: 50 }
  const exit = await run(['new', ...args], io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}

const ONE = drawn(box('a', 'Alpha', 0, 0))

describe('superglass new --from: a draw.io file whose first element begins after the bytes by which a file is told', () => {
  const LONG_HEADS: ReadonlyArray<[string, string]> = [
    ['a comment of 1,100 letters', `<!--${'c'.repeat(1100)}-->${ONE}`],
    ['2,000 blanks', `${' '.repeat(2000)}${ONE}`],
    ['a declaration and a comment of 1,500 letters', `<?xml version="1.0" encoding="UTF-8"?><!--${'c'.repeat(1500)}-->${ONE}`],
    ['a byte order mark and 1,030 line feeds', `${String.fromCodePoint(0xfeff)}${'\n'.repeat(1030)}${ONE}`],
    ['a processing instruction of 1,100 letters', `<?note ${'p'.repeat(1100)}?>${ONE}`],
  ]

  it.each(LONG_HEADS)('after %s: says what --from-drawio says of it', async (_, text) => {
    const file = await fileOf(text, 'plan.drawio')
    const byItsOption = await said(file, ['--from-drawio', 'plan.drawio', '--dry-run'])
    expect([byItsOption.exit, byItsOption.err]).toEqual([EXIT.ok, ''])
    expect(byItsOption.out.split('\n')[0]).toBe('Read “plan.drawio”: 1 page, 1 shape, 0 connectors.')
    expect(await said(file, ['--from', 'plan.drawio', '--dry-run'])).toEqual(byItsOption)
  })
})

describe.skipIf(process.platform === 'win32')('superglass new --from: a name that is a pipe by the time it is opened', () => {
  const pipes: string[] = []
  afterEach(() => {
    // A reading that waits on a pipe is let go, so that a red row leaves nothing waiting: a writer opens only where a reader waits.
    for (const pipe of pipes.splice(0)) {
      try {
        closeSync(openSync(pipe, constants.O_WRONLY | constants.O_NONBLOCK))
      } catch {
        // Nobody waits on this pipe.
      }
    }
    disk.lookedAtAs.clear()
  })

  it.each(['--from', '--from-drawio'])('%s does not wait on it and does not read it as a pipe: it is said to be one, not a file', async (option) => {
    const plain = await fileOf(ONE, 'plain.drawio')
    const pipe = path.join(path.dirname(plain), 'plan.drawio')
    execFileSync('mkfifo', [pipe])
    pipes.push(pipe)
    disk.lookedAtAs.set(pipe, plain)
    expect(await said(pipe, [option, 'plan.drawio', '--dry-run'])).toEqual({ exit: EXIT.notFound, out: '', err: `${NAME.command}: ${pipe} is a pipe, not a file.` })
  })
})

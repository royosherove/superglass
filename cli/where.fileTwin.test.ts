import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { serializeDocument } from '../src/model/validate'
import { NAME, TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/*
 * A drawing in a file whose folder holds it under the other ending too: a change of it by its path is refused,
 * and a dry run of that change says what the change would say.
 */

/** The endings of a drawing's file, today's first: they are the declaration's. */
const [TODAYS, EARLIER] = TECH.drawing.read
const [FILE, TWIN] = [`stands${TODAYS}`, `stands${EARLIER}`]
const LIES_TWICE = `"stands" has 2 files in the workspace, ${FILE} and ${TWIN}: rename all but one, and each is then a diagram of its own.`

let dir: string

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'arch3d-cli-file-twin-'))
  for (const name of [FILE, TWIN]) writeFileSync(path.join(dir, name), serializeDocument(createDocument('Stands')))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** The drawing in the file given a name by `apply`: what the command answers. */
async function named(name: string, ...flags: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => JSON.stringify([{ op: 'rename', name }]), env: {}, cwd: dir, home: dir }
  const code = await run(['apply', FILE, '-', ...flags], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** Every file of the folder with what it holds. */
const held = (): Record<string, string> => Object.fromEntries(readdirSync(dir).map((name) => [name, readFileSync(path.join(dir, name), 'utf8')]))

describe('a change of a drawing in a file that lies in its folder under two endings', () => {
  it('is refused in a dry run with the sentence and the exit code of the call in earnest, and neither writes', async () => {
    const stood = held()
    const earnest = await named('Taken')
    expect(earnest).toEqual({ code: EXIT.refused, out: '', err: `${NAME.failure}${LIES_TWICE} Nothing was changed.` })
    expect(await named('Taken', '--dry-run')).toEqual(earnest)
    expect(held()).toEqual(stood)
  })

  it('that changes nothing is answered in a dry run as in earnest: neither is refused', async () => {
    expect((await named('Stands')).code).toBe(EXIT.ok)
    expect((await named('Stands', '--dry-run')).code).toBe(EXIT.ok)
  })
})

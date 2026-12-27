import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appliedText } from '../mcp/text'
import { summarize } from '../src/api'
import { variableWritten } from '../src/api/variables.mjs'
import { parseDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { QUOTED_TRIES } from '../src/testing/quotedTries'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * A sentence of the reader of a file goes out as it is: on the terminal after "Warning: ", and in the text of a
 * tool after "- ". A text of the file that the sentence quotes stands between one pair of marks at both.
 */

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-quoted-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** What one command line prints on standard error, run in-process. Nothing listens on port 1, so no row finds a server that it was not pointed at. */
async function warned(args: string[]): Promise<{ code: number; err: string[] }> {
  const err: string[] = []
  const io: Io = {
    out: () => undefined,
    err: (text) => err.push(text),
    outBytes: () => undefined,
    readStdin: async () => '',
    env: { [variableWritten('NO_BROWSER')]: '1', [variableWritten('PORT')]: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  return { code: await run(args, io), err }
}

describe.each(QUOTED_TRIES.map((tried, at) => ({ ...tried, at })))('a text of a file with a mark of quotation inside, quoted by the reader: $what', ({ drawing, said, at }) => {
  it('stands between one pair of marks on the terminal', async () => {
    const file = path.join(root, `quoted-${at + 1}${TECH.drawing.written}`)
    await writeFile(file, JSON.stringify(drawing))
    const shown = await warned(['show', file])
    expect([shown.code, shown.err]).toEqual([EXIT.ok, [`Warning: ${said}`]])
  })

  it('stands between one pair of marks in the text that a tool answers with', () => {
    const read = parseDocument(drawing)
    const text = appliedText({ id: 'quoted', revision: 1, results: [], warnings: read.warnings, summary: summarize(read.doc) })
    expect(text.split('\n')).toContain(`- ${said}`)
  })
})

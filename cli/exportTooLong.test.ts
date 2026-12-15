import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { fileTooLong } from '../src/api/tooLongSaid'
import { createDocument } from '../src/model/defaults'
import { LIMITS, serializeDocument, writtenTooLong } from '../src/model/validate'
import { EXIT } from './errors'
import { arch3d as commandLine } from './host/testing'

/*
 * `superglass export --format json` of a drawing whose file would be longer than a drawing file may be: nothing
 * is written. The drawing is small and lies in its file in one line: the length of a drawing file is lowered in
 * memory to one character under the file as it would be written, which the file as it lies stays within.
 */

const REAL = LIMITS.text
const bound = (most: number): void => {
  ;(LIMITS as { text: number }).text = most
}
const MINE = 'My own file, written before the export.\n'

let root: string
let file: string
let refusal: string
let written: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'export-too-long-'))
  file = path.join(root, 'line.superglass.json')
  const doc = createDocument('Line')
  written = serializeDocument(doc)
  await writeFile(file, JSON.stringify(JSON.parse(written)))
  bound(written.length - 1)
  const found = writtenTooLong(doc)
  if (found === undefined) throw new Error('The drawing fits the lowered bound.')
  // Worded while the bound is lowered: the sentence says the bound as it is when the command runs.
  refusal = `superglass: ${fileTooLong(found, 'exported')}`
  bound(REAL)
})

afterEach(() => bound(REAL))

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('superglass export --format json of a drawing whose file would be longer than a drawing file may be', () => {
  it('is refused with exit 4 in the sentence of the export of the app, and makes no file', async () => {
    bound(written.length - 1)
    const out = path.join(root, 'new.superglass.json')
    const ran = await commandLine(root, ['export', file, '--format', 'json', '--out', out])
    expect([ran.code, ran.err, existsSync(out)]).toEqual([EXIT.refused, refusal, false])
  })

  it('leaves a file that stands at --out as it was, to the byte', async () => {
    const out = path.join(root, 'mine.superglass.json')
    await writeFile(out, MINE)
    bound(written.length - 1)
    const ran = await commandLine(root, ['export', file, '--format', 'json', '--out', out])
    expect([ran.code, ran.err, await readFile(out, 'utf8')]).toEqual([EXIT.refused, refusal, MINE])
  })

  it('writes the file of a drawing that fits', async () => {
    bound(written.length)
    const out = path.join(root, 'fits.superglass.json')
    const ran = await commandLine(root, ['export', file, '--format', 'json', '--out', out])
    expect([ran.code, await readFile(out, 'utf8')]).toEqual([EXIT.ok, written])
  })
})

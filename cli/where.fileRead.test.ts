import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { serializeDocument } from '../src/model/validate'
import { CliError, EXIT } from './errors'
import type { Io } from './io'
import { openDiagram } from './where'

/*
 * Operations applied to a drawing in a file: what they leave is read as its file will be before anything is
 * written. The reader of a file is a stand-in here that refuses a drawing called "Refused", as the reader refuses
 * a drawing past one of its bounds, and reads every other drawing as it does.
 */

const { REFUSED } = vi.hoisted(() => ({ REFUSED: 'This diagram is called Refused, which the stand-in of the reader does not open.' }))

vi.mock('../src/model/validate', async (original) => {
  const real = await original<typeof import('../src/model/validate')>()
  return {
    ...real,
    parseDocument: (text: string) => {
      if ((JSON.parse(text) as { name?: unknown }).name === 'Refused') throw new real.DocumentError(REFUSED, 'too-large')
      return real.parseDocument(text)
    },
  }
})

const FILE = 'stands.superglass.json'

let dir: string
let written: Buffer

const io = (): Io => ({ out: () => undefined, err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: dir, home: dir })

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'arch3d-cli-file-read-'))
  writeFileSync(path.join(dir, FILE), serializeDocument(createDocument('Stands')))
  written = readFileSync(path.join(dir, FILE))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** The drawing in the file, renamed by one operation: what the command answers, or what it is refused with. */
async function renamed(name: string, options: { dryRun?: boolean } = {}): Promise<{ refused?: CliError }> {
  const drawing = await openDiagram(path.join(dir, FILE), {}, io())
  try {
    await drawing.apply([{ op: 'rename', name }], options)
  } catch (error) {
    if (error instanceof CliError) return { refused: error }
    throw error
  }
  return {}
}

describe('operations applied to a drawing in a file', () => {
  it('are refused where the reader of a file would not open what they leave: its sentence, and nothing written', async () => {
    const { refused } = await renamed('Refused')
    expect(refused?.message).toBe(`${REFUSED} Nothing was written.`)
    expect(refused?.exit).toBe(EXIT.refused)
    expect(readdirSync(dir)).toEqual([FILE])
    expect(readFileSync(path.join(dir, FILE)).equals(written)).toBe(true)
  })

  it('are refused in a dry run with the sentence of the call in earnest, and a dry run that the reader takes writes nothing', async () => {
    const { refused } = await renamed('Refused', { dryRun: true })
    expect([refused?.message, refused?.exit]).toEqual([`${REFUSED} Nothing was written.`, EXIT.refused])
    expect((await renamed('Taken', { dryRun: true })).refused).toBeUndefined()
    expect(readdirSync(dir)).toEqual([FILE])
    expect(readFileSync(path.join(dir, FILE)).equals(written)).toBe(true)
  })

  it('are written where the reader opens what they leave, with the earlier state kept', async () => {
    expect((await renamed('Taken')).refused).toBeUndefined()
    expect(readdirSync(dir).sort()).toEqual(['.history', FILE])
    expect((JSON.parse(readFileSync(path.join(dir, FILE), 'utf8')) as { name: string }).name).toBe('Taken')
  })
})

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { marksRead, markWritten } from '../src/model/formatMarks'
import { serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { Workspace } from './workspace'

/**
 * A diagram's file says inside what it is with the technical word. A file is read under today's word and under
 * every earlier one; reading it writes nothing, and the next change writes it again with the mark that the
 * declaration writes.
 */

let dir: string
let workspace: Workspace

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'workspace-marks-'))
  workspace = new Workspace(dir)
})

afterEach(async () => {
  workspace.close()
  await rm(dir, { recursive: true, force: true })
})

const fileOf = (id: string): string => path.join(dir, `${id}${TECH.drawing.written}`)

/** Lays a diagram's file as a copy of the app that writes this mark would. */
async function lay(id: string, mark: string): Promise<string> {
  const text = serializeDocument({ ...createDocument(`Made under ${mark}`), format: mark })
  await writeFile(fileOf(id), text)
  return text
}

/** The mark that a file on the disk says inside. */
const markIn = async (id: string): Promise<unknown> => JSON.parse(await readFile(fileOf(id), 'utf8')).format

describe('the mark inside a diagram’s file', () => {
  it('opens a file that says today’s word or an earlier one, and leaves its bytes as they are: listing it and reading it write nothing', async () => {
    for (const mark of marksRead('drawing')) {
      const laid = await lay('checkout', mark)
      expect((await workspace.list()).map(({ id, name, error }) => ({ id, name, error }))).toEqual([{ id: 'checkout', name: `Made under ${mark}`, error: undefined }])
      expect((await workspace.get('checkout')).document.name).toBe(`Made under ${mark}`)
      expect(await readFile(fileOf('checkout'), 'utf8')).toBe(laid)
    }
  })

  it('writes a file again with the mark that is written, at its next change, whatever word it said', async () => {
    for (const mark of marksRead('drawing')) {
      await lay('checkout', mark)
      await workspace.applyOps('checkout', [{ op: 'addLayer', name: 'Agents' }])
      expect(await markIn('checkout')).toBe(markWritten('drawing'))
      // What it held is all there under the new mark.
      expect((await new Workspace(dir).get('checkout')).document).toMatchObject({ name: `Made under ${mark}`, layers: [{ name: 'Layer 1' }, { name: 'Agents' }] })
    }
  })

  it('a new diagram’s file says today’s word inside', async () => {
    await workspace.create({ name: 'Checkout' })
    expect(await markIn('checkout')).toBe(TECH.word)
  })
})

import { readdirSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NONE_MADE, withoutEnd } from '../src/api/refusedEnds'
import { shapesNamed } from '../src/api/testing/large'
import { createDocument } from '../src/model/defaults'
import { LIMITS } from '../src/model/validate'
import { Workspace, WorkspaceError } from './workspace'

/*
 * A whole drawing that would be written longer than a drawing file may be is not saved: the folder is what it
 * was, and no earlier state is kept. The drawing is sent as an object and no file of it is written.
 */

const TOO_LONG = /^This drawing would be ([\d,]+) characters long as its file is written, and a drawing file holds 104,857,600 at the most, so it was not saved\. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing\.$/

/** A drawing of 5,300 shapes whose names are 10,000 backslashes, by their number: a file writes each with two characters. */
const tooLong = (): unknown => shapesNamed(5_300, String.fromCharCode(92).repeat(LIMITS.label))

let dir: string
let workspace: Workspace

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-workspace-long-'))
  workspace = new Workspace(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** What a save is refused with: its code and its sentence. */
async function refused(save: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await save
  } catch (error) {
    return { code: error instanceof WorkspaceError ? error.code : undefined, message: (error as Error).message }
  }
  return { message: 'SAVED' }
}

describe('a whole drawing that would be written longer than a drawing file may be', () => {
  it('is not made: the folder holds no file and no earlier state', async () => {
    const { code, message } = await refused(workspace.create({ id: 'long', document: tooLong() }))
    expect([code, message.endsWith(` ${NONE_MADE}`)]).toEqual(['invalid', true])
    expect(withoutEnd(message)).toMatch(TOO_LONG)
    expect(Number(TOO_LONG.exec(withoutEnd(message))?.[1].replaceAll(',', ''))).toBeGreaterThan(LIMITS.text)
    expect(readdirSync(dir)).toEqual([])
  })

  it('does not replace a drawing that is not there yet', async () => {
    const { code, message } = await refused(workspace.replace('long', tooLong()))
    expect(code).toBe('invalid')
    expect(message).toMatch(TOO_LONG)
    expect(readdirSync(dir)).toEqual([])
  })

  it('does not replace a drawing that stands: its file is to the byte what it was, at its revision, with no earlier state kept', async () => {
    const made = await workspace.create({ id: 'stands', document: createDocument('Stands') })
    const names = readdirSync(dir)
    const file = readFileSync(path.join(dir, names[0]))
    const { code, message } = await refused(workspace.replace('stands', tooLong()))
    expect(code).toBe('invalid')
    expect(message).toMatch(TOO_LONG)
    expect(readdirSync(dir)).toEqual(names)
    expect(readFileSync(path.join(dir, names[0])).equals(file)).toBe(true)
    expect((await workspace.get('stands')).revision).toBe(made.revision)
    await expect(workspace.undo('stands')).rejects.toThrow(/nothing to undo/)
  })
})

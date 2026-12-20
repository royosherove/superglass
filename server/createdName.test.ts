import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LIMITS } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { Workspace } from './workspace'

/**
 * The name that a new diagram is asked with is written into its file as a file keeps a name: the file that the
 * server writes holds what every reader of it keeps, so reading it again repairs nothing.
 */

let dir: string
let workspace: Workspace

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'created-name-'))
  workspace = new Workspace(dir)
})

afterEach(async () => {
  workspace.close()
  await rm(dir, { recursive: true, force: true })
})

const mark = (point: number): string => String.fromCodePoint(point)

/** The name that the file of a diagram holds on the disk. */
const nameInFile = async (id: string): Promise<unknown> => JSON.parse(await readFile(path.join(dir, `${id}${TECH.drawing.written}`), 'utf8')).name

/** The same folder read by a server that was started anew: what the file says, and what reading it had to repair. */
async function readAnew(id: string): Promise<{ name: string; warnings: string[] }> {
  const anew = new Workspace(dir)
  try {
    const { document, warnings } = await anew.get(id)
    return { name: document.name, warnings }
  } finally {
    anew.close()
  }
}

/** A name with marks that nobody sees: a word joiner, two letters of the tag block, an escape; and a mark of direction, which a name keeps. */
const UNSEEN = `Pay${mark(0x2060)}ments${mark(0xe0041)}${mark(0xe0042)}${mark(0x1b)}[31m${mark(0x202e)}x`
const SEEN = `Payments[31m${mark(0x202e)}x`

describe('the name of a new diagram', () => {
  it('is written into the file without the marks that nobody sees, and the answer says no repair', async () => {
    const made = await workspace.create({ name: UNSEEN })
    expect(made.document.name).toBe(SEEN)
    expect(made.warnings).toEqual([])
    expect(await nameInFile(made.id)).toBe(SEEN)
    expect(await readAnew(made.id)).toEqual({ name: SEEN, warnings: [] })
  })

  it('is cleaned the same way where the diagram is made of operations or of a whole document', async () => {
    const ofOps = await workspace.create({ name: UNSEEN, ops: [{ op: 'addShape', concept: 'orchestrator', label: 'Planner' }] })
    expect(await nameInFile(ofOps.id)).toBe(SEEN)
    const ofDocument = await workspace.create({ name: UNSEEN, document: ofOps.document })
    expect(await nameInFile(ofDocument.id)).toBe(SEEN)
    expect((await readAnew(ofDocument.id)).warnings).toEqual([])
  })

  it('is cut at a whole letter: a picture that would stand across the bound is left out', async () => {
    const letters = 'a'.repeat(LIMITS.name - 1)
    const made = await workspace.create({ id: 'long', name: `${letters}${mark(0x1f600)}` })
    expect(await nameInFile(made.id)).toBe(letters)
    expect(await readAnew(made.id)).toEqual({ name: letters, warnings: [] })
  })

  it('is kept as it was for a name that a person can read: blanks made one, none at either end', async () => {
    const made = await workspace.create({ name: `  Ticket   line${mark(0x09)}of${mark(0x0b)}the ${mark(0x1f600)} day ` })
    expect(await nameInFile(made.id)).toBe(`Ticket line of the ${mark(0x1f600)} day`)
    const long = 'word'.repeat(60)
    expect(await nameInFile((await workspace.create({ name: long })).id)).toBe(long.slice(0, LIMITS.name))
  })

  it('is the name of a diagram that was asked with none, where nothing of it is left', async () => {
    const unnamed = await workspace.create({ id: 'unnamed' })
    const unseen = await workspace.create({ id: 'unseen', name: ` ${mark(0x2060)}${mark(0xe0041)} ` })
    expect(await nameInFile(unseen.id)).toBe(unnamed.document.name)
    const ofDocument = await workspace.create({ id: 'kept', name: mark(0x2060), document: { ...unnamed.document, name: 'Orders' } })
    expect(await nameInFile(ofDocument.id)).toBe('Orders')
  })
})

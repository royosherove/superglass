import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import { arch3d } from './host/testing'

/**
 * "fromPhase" of updateShape on the command line: `superglass apply` writes the word of the phase in a file and says
 * so, `--dry-run` writes nothing, and the help names the field. Run in-process on files of a folder of its own.
 */

let root: string

const START = [
  { op: 'setPhase', name: 'Spring' }, { op: 'setPhase', name: 'Summer' },
  { op: 'addShape', id: 'press', label: 'Press', kind: 'box', position: { x: 0, z: 0 } }, { op: 'addShape', id: 'field', label: 'Field', kind: 'zone', position: { x: 0, z: 900 } },
]
const FROM_SUMMER = [{ op: 'updateShape', shape: 'Press', fromPhase: 'Summer', label: 'Still', position: { x: 60 }, size: { width: 300 }, kind: 'ellipse' }]
const REFUSED = [{ op: 'updateShape', shape: 'Press', fromPhase: 'Summer', style: { fill: 'teal' }, label: 'Still' }]
const SAID = 'The kind, size, name and place of "Still" (press) count from p2 “Summer” on. Earlier phases keep the shape as it was'
const LATER = [{ from: 'p2', kind: 'ellipse', position: { x: 60, z: 0 }, label: 'Still', size: { width: 300 } }]

const press = async (file: string): Promise<Record<string, unknown>> => (JSON.parse(await readFile(file, 'utf8')) as { nodes: Record<string, Record<string, unknown>> }).nodes.press

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-from-phase-'))
  await writeFile(path.join(root, 'start.ops.json'), JSON.stringify(START))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('a change from a phase on by superglass apply', () => {
  it('is said by a dry run, which writes nothing, and then written; a field that counts in every phase is refused with the file as it was', async () => {
    const file = path.join(root, 'orchard.superglass.json')
    expect((await arch3d(root, ['new', 'Orchard', '--file', file, '--from-ops', path.join(root, 'start.ops.json')])).code).toBe(EXIT.ok)
    const [before, was] = [await readFile(file), await press(file)]
    const dry = await arch3d(root, ['apply', file, '-', '--dry-run'], { stdin: JSON.stringify(FROM_SUMMER) })
    expect(dry.code, dry.err).toBe(EXIT.ok)
    expect(dry.out).toContain(SAID)
    expect((await readFile(file)).equals(before)).toBe(true)
    const done = await arch3d(root, ['apply', file, '-'], { stdin: JSON.stringify(FROM_SUMMER) })
    expect(done.code, done.err).toBe(EXIT.ok)
    expect(done.out).toContain(SAID)
    expect(await press(file)).toEqual({ ...was, later: LATER })
    const after = await readFile(file)
    const refused = await arch3d(root, ['apply', file, '-'], { stdin: JSON.stringify(REFUSED) })
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('"style" counts in every phase: send "style" in an operation without "fromPhase".')
    expect((await readFile(file)).equals(after)).toBe(true)
  })

  it('the help of the operation names the field and what goes with it', async () => {
    expect((await arch3d(root, ['apply', '--help', 'all'])).out).toContain('fromPhase (a later phase, by id or name: the label, position, size and concept or kind sent here count from it on')
  })
})

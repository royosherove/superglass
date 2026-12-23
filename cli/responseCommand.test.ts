import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { closeThreeDoors, DIAGRAM, freshWorkspace } from '../mcp/threeDoors'
import type { ArchDocument } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { RESPONSE_NOT_READ, RESPONSE_STEPS_BOUND } from '../src/response/responseRead'
import { LISTED, RESPONSE_LETTERS_MOST, responseTold } from '../src/response/responseSaid'
import { drawn, laundry } from '../src/response/responseTesting'
import { stolenAccessKey } from '../src/samples/response/stolenKey'
import { responseCommand } from './commands/response'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/*
 * "superglass response": what a diagram shows when it is read as an incident response, from the command line.
 * The reading and its lines are held by src/response; here, that the command says what the writer says for the
 * same drawing, from a file and from a folder, its --json, its exit codes and its help.
 */

afterAll(closeThreeDoors)

/** A workspace whose diagram is the drawing given, and the file it lies in. */
async function workspaceOf(doc: ArchDocument): Promise<{ dir: string; file: string }> {
  const dir = await freshWorkspace()
  const file = path.join(dir, `${DIAGRAM}.superglass.json`)
  await writeFile(file, serializeDocument(doc))
  return { dir, file }
}

/** The command in this process, beside the workspace given: the exit code with what it printed. No server is looked for, as in mcp/threeDoors. */
async function response(dir: string, ...args: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: () => {},
    outBytes: () => {},
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: path.join(dir, '..'),
    home: path.join(dir, '..', 'home'),
  }
  return { code: await run(['response', ...args], io), out: out.join('\n') }
}

/** So many Response phases at one place with so many shapes that all of them hold: past the bound of steps. */
function pile(): ArchDocument {
  const d = drawn()
  for (let at = 0; at < 500; at++) d.phase(`phase ${at}`, 'ground', [0, 0, 1000, 1000])
  for (let at = 0; at < 5_000; at++) d.thing(`shape ${at}`, 'ground', 0, 0)
  return d.doc
}

/** A drawing of two plain shapes. */
function plain(): ArchDocument {
  const d = drawn()
  d.thing('one', 'ground', 0, 0)
  d.thing('two', 'ground', 200, 0)
  return d.doc
}

describe('superglass response', () => {
  it.each([
    ['a small drawing', laundry().doc],
    ['the example of a stolen access key', stolenAccessKey()],
  ])('prints for %s what the writer says for the same drawing, from a file by its path and from a folder', async (_, doc) => {
    const { dir, file } = await workspaceOf(doc)
    const said = responseTold(doc).text.trimEnd()
    expect(said.split('\n').length).toBeGreaterThan(5)
    expect(await response(dir, file)).toEqual({ code: EXIT.ok, out: said })
    expect(await response(dir, DIAGRAM, '--dir', dir)).toEqual({ code: EXIT.ok, out: said })
  })

  it('answers with --json the same as lists, with the identity of the diagram', async () => {
    const { doc } = laundry()
    const { dir, file } = await workspaceOf(doc)
    const { text, ...lists } = responseTold(doc)
    const fromFile = JSON.parse((await response(dir, file, '--json')).out)
    const fromFolder = JSON.parse((await response(dir, DIAGRAM, '--dir', dir, '--json')).out)
    expect(text).toContain('"Water on the floor"')
    expect(fromFile).toMatchObject({ file, ...lists })
    expect(fromFolder).toMatchObject({ id: DIAGRAM, ...lists })
    expect(fromFile.text).toBeUndefined()
  })

  it('exits with 0 and one line for a drawing with no shape of the pack', async () => {
    const { dir, file } = await workspaceOf(plain())
    expect(await response(dir, file)).toEqual({ code: EXIT.ok, out: 'No shape of the pack Incident response is drawn in this diagram, so nothing is listed.' })
  })

  it('exits with 4 and says the one sentence of a drawing past the bound of steps, with no list', async () => {
    const { dir, file } = await workspaceOf(pile())
    expect(await response(dir, file)).toEqual({ code: EXIT.refused, out: RESPONSE_NOT_READ })
    const json = JSON.parse((await response(dir, file, '--json')).out)
    expect([json.notRead, json.responsePhases, json.incidents]).toEqual([RESPONSE_NOT_READ, undefined, undefined])
  })

  it('says in its help what is read, the two orders, every bound, that the words of the drawing stand in quotes and that nothing is judged', async () => {
    const { dir } = await workspaceOf(plain())
    const { code, out } = await response(dir, '--help')
    const help = out.replace(/\s+/g, ' ')
    const [most] = LISTED
    expect(code).toBe(EXIT.ok)
    expect(responseCommand.summary.startsWith('read the diagram as an incident response')).toBe(true)
    for (const words of [
      'Incidents, Response phases, steps, forks and Evidence',
      'the Response phases from west to east',
      'from north to south, then from west to east',
      `At the most ${most.incidents} Incidents, ${most.phases} Response phases, ${most.shapes} shapes of one Response phase, ${most.ways} ways out of one fork and ${most.evidence} Evidence are listed`,
      `${RESPONSE_LETTERS_MOST.toLocaleString('en-US')} letters at the most`,
      `more than ${RESPONSE_STEPS_BOUND.toLocaleString('en-US')} steps is not read`,
      'stands in quotes, on one line, cut',
      'Nothing is judged',
      'Exits with 0 for every drawing that was read',
      'exits with 4',
    ])
      expect(help).toContain(words)
    // The word alone is the app's word for a version of a drawing: here it is always a Response phase.
    const before = [...help.matchAll(/(\S+)\s+phases?\b/gi)].map(([, word]) => word)
    expect([before.length > 10, before.filter((word) => word !== 'Response')]).toEqual([true, []])
  })
})

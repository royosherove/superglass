import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { byApi, closeThreeDoors, DIAGRAM, freshWorkspace } from '../mcp/threeDoors'
import type { ArchDocument } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { threatsByTrust } from '../src/samples/bikeShare/threatsByTrust'
import { NOT_READ } from '../src/threats/bound'
import { knot } from '../src/threats/largeDrawings'
import { kindsLines } from '../src/threats/kindsTold'
import { seededInLayers } from '../src/threats/seededTesting'
import { made, markedLibrary, notesOverLevels, STRAYS_OF_THREE, withStrayLayer } from '../src/threats/testing'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/*
 * "superglass threats": what a diagram shows when it is read as a threat model, from the command line. The
 * reading and its sentences are held by src/threats and the address by server/threatModel.test.ts; here, that
 * the command says what the address says, its exit code, its --json and its help.
 */

afterAll(closeThreeDoors)

const LAST = 'Read from the drawing. It says nothing about the system as built.'

/** The boundary "dc" with "api" in it and "shop" outside, and one flow from "shop" to "api" with the words given. */
function shopToApi(words: string): string {
  const d = made()
  d.zone('dc', 'ground', [0, 0, 1000, 1000], 'boundary')
  d.shape('api', 'ground', 0, 0)
  d.shape('shop', 'ground', 2000, 0)
  d.doc.edges[d.flow('shop', 'api')].label = words
  return serializeDocument(d.doc)
}

/** A workspace whose diagram is the drawing given, and the file it lies in. */
async function workspaceOf(drawing: string): Promise<{ dir: string; file: string }> {
  const dir = await freshWorkspace()
  const file = path.join(dir, `${DIAGRAM}.superglass.json`)
  await writeFile(file, drawing)
  return { dir, file }
}

/** The command in this process, beside the workspace given: the exit code with what it printed. No server is looked for, as in mcp/threeDoors. */
async function threats(dir: string, ...args: string[]): Promise<{ code: number; out: string }> {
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
  return { code: await run(['threats', ...args], io), out: out.join('\n') }
}

describe('superglass threats', () => {
  it('prints what the address answers as text, from a workspace and from a file', async () => {
    const { dir, file } = await workspaceOf(serializeDocument(threatsByTrust()))
    const said = (await byApi(dir, { method: 'GET', route: '/threat-model' })).text.trimEnd()
    expect(said.split('\n').at(-1)).toBe(LAST)
    expect((await threats(dir, DIAGRAM, '--dir', dir)).out.trimEnd()).toBe(said)
    expect((await threats(dir, file)).out.trimEnd()).toBe(said)
  })

  it.each([
    ['4 where something is worth fixing', 'HTTP', EXIT.refused, 'Worth fixing'],
    ['0 where there are ideas alone', 'orders', EXIT.ok, 'Ideas'],
    ['0 where there is nothing to look at', 'HTTPS', EXIT.ok, 'Nothing to look at.'],
  ])('exits with %s', async (_, words, code, heading) => {
    const { dir, file } = await workspaceOf(shopToApi(words))
    const answered = await threats(dir, file)
    expect(answered.code).toBe(code)
    expect(answered.out.split('\n')).toContain(heading)
  })

  it('exits with 4 and lists the flow that skips a level with one shape alone on a new layer without a trust boundary: on top, at the bottom or in between, shown or hidden', async () => {
    for (const { place, hidden } of STRAYS_OF_THREE) {
      const { dir, file } = await workspaceOf(serializeDocument(withStrayLayer(threatsByTrust(), place, hidden)))
      const answered = await threats(dir, file)
      expect(answered.code, `at ${place}, hidden ${hidden}`).toBe(EXIT.refused)
      expect(answered.out.split('\n').filter((line) => line.includes('Skips a level'))).toEqual(['- Skips a level: "Dock" to "Rentals database" goes from "Outside" straight to "Data tier", past "Bike share cloud".'])
    }
  })

  it('of 500 drawings in layers made by chance, one more layer without a trust boundary, on top, at the bottom or in between, shown or hidden, changes no row Skips a level and no exit code', async () => {
    // One file, written anew for each drawing.
    const { dir, file } = await workspaceOf('')
    const answered = async (doc: ArchDocument): Promise<{ code: number; skips: string }> => {
      await writeFile(file, serializeDocument(doc))
      const { code, out } = await threats(dir, file, '--json')
      return { code, skips: JSON.stringify(JSON.parse(out).rows.filter((row: { code: string }) => row.code === 'level-skipped')) }
    }
    const changed: number[] = []
    let withSkip = 0
    for (let seed = 1; seed <= 500; seed++) {
      const doc = seededInLayers(seed)
      // Each flow says how it travels: a flow that skips a level is all that is worth fixing.
      for (const flow of Object.values(doc.edges)) flow.label = 'HTTPS'
      const alone = await answered(doc)
      const withStray = await answered(withStrayLayer(doc, (seed >> 1) % (doc.layers.length + 1), seed % 2 === 0))
      if (withStray.code !== alone.code || withStray.skips !== alone.skips) changed.push(seed)
      if (alone.code === EXIT.refused && alone.skips !== '[]') withSkip++
    }
    expect(changed).toEqual([])
    // Many of them hold a flow that skips a level, and exit with 4.
    expect(withSkip).toBeGreaterThanOrEqual(50)
  })

  it('exits with 0 where a flow goes past a layer from a layer without a trust boundary, and with 4 where the same flow skips a level of trust', async () => {
    const d = notesOverLevels()
    for (const flow of Object.values(d.doc.edges)) flow.label = 'HTTPS'
    const notes = await workspaceOf(serializeDocument(d.doc))
    expect((await threats(notes.dir, notes.file)).code).toBe(EXIT.ok)
    d.zone('desk', 'notes', [8000, 0, 1000, 1000])
    const levels = await workspaceOf(serializeDocument(d.doc))
    const answered = await threats(levels.dir, levels.file)
    expect(answered.code).toBe(EXIT.refused)
    expect(answered.out).toContain('Skips a level: "note" to "store" goes from "notes" straight to "data", past "cloud".')
  })

  it('with --json gives the list as data, without the text', async () => {
    const { dir, file } = await workspaceOf(shopToApi('HTTP'))
    const { code, out } = await threats(dir, file, '--json')
    const { read, crossings, rows, unlisted, text } = JSON.parse(out)
    expect(code).toBe(EXIT.refused)
    expect([read, unlisted, text]).toEqual([{ boundaries: ['"dc"'], shapes: 2, flows: 1, crossing: 1 }, 0, undefined])
    expect(rows.map((row: { code: string; level: string }) => [row.code, row.level])).toEqual([['crossing-plain', 'warning']])
    expect(crossings).toEqual([{ diagramId: null, flow: rows[0].flows[0], sentence: '"shop" to "api" says "HTTP": into "dc".' }])
  })

  it('says the STRIDE kinds before its last line where marks stand, with --json as the key "kinds", and exits as it would without them', async () => {
    const marked = markedLibrary().doc
    const { dir, file } = await workspaceOf(serializeDocument(marked))
    expect(await threats(dir, file)).toEqual({
      code: EXIT.ok,
      out: [
        'Read from the drawing: no trust boundary, 8 shapes, 0 flows. No flow crosses a boundary.',
        'No zone of the drawing was read as a trust boundary.',
        'Nothing to look at.',
        'Kinds of threat that STRIDE marks name',
        '- Spoofing: named at "desk"; has a response at "Cards copied".',
        '- Tampering: named at "desk".',
        'Named with no response in this document: Tampering.',
        'A kind has a response where a mark of that kind is grouped with an Incident in this document: by kind alone, not threat by threat.',
        '1 STRIDE mark stands in no group with another shape and says nothing: "D".',
        '1 STRIDE mark has a label that names no kind: "SE".',
        LAST,
      ].join('\n'),
    })
    const json = await threats(dir, file, '--json')
    expect(json.code).toBe(EXIT.ok)
    expect(JSON.parse(json.out)).toMatchObject({ kinds: kindsLines(marked), rows: [], unlisted: 0 })
    const plain = await workspaceOf(shopToApi('TLS'))
    expect(JSON.parse((await threats(plain.dir, plain.file, '--json')).out)).not.toHaveProperty('kinds')
  })

  it('says a drawing whose reading passes its bound in one sentence and exits with 4, with --json too', async () => {
    const { dir, file } = await workspaceOf(serializeDocument(knot(1_217)))
    expect(await threats(dir, file)).toEqual({ code: EXIT.refused, out: NOT_READ })
    const { code, out } = await threats(dir, file, '--json')
    expect(code).toBe(EXIT.refused)
    expect(JSON.parse(out)).toEqual({ file, notRead: NOT_READ })
  })

  it('says in its help what a trust boundary is, the bound of each list and the exit codes', async () => {
    const { code, out } = await threats(await freshWorkspace(), '--help')
    expect(code).toBe(EXIT.ok)
    expect(out).toContain('A trust\nboundary is a zone of the kind "Trust boundary" or "Boundary"')
    expect(out).toContain('100 flows are\nlisted at the most')
    expect(out).toContain('a third line names the levels, the least trusted first')
    expect(out).toContain('"It falls into more trust." or "It climbs out."')
    expect(out).toContain('A diagram inside a shape that\nshows levels has a line of its own, with its name.')
    expect(out).toContain('A flow that crosses a trust boundary skips a level where the two layers it joins\nand a layer it passes each hold a trust boundary; a layer without one is no level.')
    expect(out).toContain('with read.levels where the drawing shows levels of trust')
    expect(out).toContain('read.levelsInside where a diagram inside a shape does')
    expect(out).toContain('Exits with 0 when nothing is worth fixing and with 4 when something is')
    expect(out).toContain('is not\nread: one sentence says so, nothing is listed, and the command exits with 4.')
    expect(out).toContain('Where the drawing holds STRIDE marks, the lines before the last say what the marks say')
    expect(out).toContain('These lines are no rows to look at and change no exit code')
    expect(out).toContain('and kinds, the lines about the STRIDE kinds, where a STRIDE mark stands')
  })
})

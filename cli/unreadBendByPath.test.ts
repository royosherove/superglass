import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BENT, CANNERY, CRANE, GOOD_BEND, LEFT_OUT, SAID_PAST_THE_READING, STEAM, STRAIGHT, bendOff, cannery, edgesIn, fileWith, fileWithBend, fileWithBendAnd, pipe } from '../src/api/testing/canneryFile'
import { bendClearedSaid, bendStaysSaid, bendWouldClearSaid } from '../src/api/unreadBend'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { NAME, TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * A bend that only the file of a drawing says, by `apply` on the path of the file: `bow: null` of
 * `updateConnector` clears it from the file where the bends that the batch takes off are all that the reading
 * left out, and the answer says so; where one stays the answer says that; nothing else writes the file, and
 * the clearing is refused beside a file of the same drawing under the other ending.
 */

const [TODAYS, EARLIER] = TECH.drawing.read
const FILE = `cannery${TODAYS}`
const TWIN = `cannery${EARLIER}`
const LIES_TWICE = `"cannery" has 2 files in the workspace, ${FILE} and ${TWIN}: rename all but one, and each is then a diagram of its own.`

let root: string
let made = 0

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'unread-bend-by-path-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A folder of its own that holds the cannery's file with this text, and a twin beside it where one is asked. */
function folderOf(text: string, twin = false): string {
  const dir = path.join(root, `case-${++made}`)
  mkdirSync(dir)
  writeFileSync(path.join(dir, FILE), text)
  if (twin) writeFileSync(path.join(dir, TWIN), text)
  return dir
}

/** What the command answers in this folder. */
async function superglass(dir: string, args: string[], stdin = ''): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => stdin, env: {}, cwd: dir, home: path.join(root, 'home') }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const apply = (dir: string, ops: unknown[], ...flags: string[]): ReturnType<typeof superglass> => superglass(dir, ['apply', FILE, '-', ...flags], JSON.stringify(ops))
/** Every file of the folder with what it holds: a step to undo would lie among them. */
const held = (dir: string): Record<string, string> => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => [entry.name, readFileSync(path.join(entry.parentPath, entry.name), 'utf8')]))
const times = (text: string, part: string): number => text.split(part).length - 1
const sentence = (said: string): string => said.slice(0, -1)
const OF_A_BEND = 'the app did not read'
const withBends = (count: number): string => fileWith((file) => Array.from({ length: count }, (_, at) => (file.edges[pipe(at + 1)].bow = 12)), cannery(count))

describe('apply by a path: null clears a bend that only the file says', () => {
  it.each(LEFT_OUT)('%s: the file says it no more, the answer says so once, and the same batch again writes nothing', async (_name, connector, bend) => {
    const dir = folderOf(fileWithBend(connector, bend))
    const ran = await apply(dir, [bendOff(connector), bendOff(connector)])
    expect(ran.code, ran.err).toBe(EXIT.ok)
    expect(times(ran.out, sentence(bendClearedSaid(connector)))).toBe(1)
    expect(times(ran.out, OF_A_BEND)).toBe(1)
    const text = readFileSync(path.join(dir, FILE), 'utf8')
    expect(Object.keys(held(dir))).toEqual([FILE])
    expect(Object.hasOwn(edgesIn(text)[connector], 'bow')).toBe(false)
    expect(edgesIn(text)[BENT].bow).toBe(GOOD_BEND)
    const again = parseDocument(text)
    expect(again.repairs).toBe(0)
    // The file that this door wrote, opened and written again: the same bytes.
    expect(serializeDocument(again.doc)).toBe(text)
    const second = await apply(dir, [bendOff(connector), bendOff(connector)])
    expect(second.code).toBe(EXIT.ok)
    expect(second.out).not.toContain(OF_A_BEND)
    expect(held(dir)).toEqual({ [FILE]: text })
  })

  it('the answer as JSON carries the sentence on the first result alone', async () => {
    const ran = await apply(folderOf(fileWithBend(STRAIGHT, 50000)), [bendOff(STRAIGHT), bendOff(STRAIGHT)], '--json')
    expect((JSON.parse(ran.out) as { results: unknown[] }).results).toEqual([{ op: 'updateConnector', id: STRAIGHT, say: bendClearedSaid(STRAIGHT) }, { op: 'updateConnector', id: STRAIGHT }])
  })

  it('a batch of 500 nulls says the sentence once and leaves the file as one null does', async () => {
    const [one, many] = [folderOf(fileWithBend(STRAIGHT, 50000)), folderOf(fileWithBend(STRAIGHT, 50000))]
    await apply(one, [bendOff(STRAIGHT)])
    const ran = await apply(many, Array.from({ length: 500 }, () => bendOff(STRAIGHT)))
    expect(times(ran.out, OF_A_BEND)).toBe(1)
    expect(held(many)).toEqual(held(one))
  })

  it('no step to undo is kept for it: undo behind it takes back the change before it, and the bend stays out of the file', async () => {
    const dir = folderOf(fileWithBend(STRAIGHT, 50000))
    await apply(dir, [{ op: 'updateConnector', connector: STEAM, label: 'rinse' }])
    const labelled = parseDocument(readFileSync(path.join(dir, FILE), 'utf8')).doc
    // The write of the label wrote the drawing as it was read: the bend is laid into the file again by a hand.
    writeFileSync(path.join(dir, FILE), fileWith((file) => (file.edges[STRAIGHT].bow = 50000), labelled))
    const steps = Object.keys(held(dir)).length
    expect(times((await apply(dir, [bendOff(STRAIGHT)])).out, OF_A_BEND)).toBe(1)
    expect(Object.keys(held(dir))).toHaveLength(steps)
    expect((await superglass(dir, ['undo', FILE])).code).toBe(EXIT.ok)
    const edges = edgesIn(readFileSync(path.join(dir, FILE), 'utf8'))
    expect(edges[STEAM].label).toBe('')
    expect(Object.hasOwn(edges[STRAIGHT], 'bow')).toBe(false)
  })

  it('a property that this build does not know stays in the cleared file as it was written', async () => {
    const dir = folderOf(fileWith((file) => Object.assign(file.edges[STRAIGHT], { bow: 50000, later: 'soon' })))
    await apply(dir, [bendOff(STRAIGHT)])
    const edge = edgesIn(readFileSync(path.join(dir, FILE), 'utf8'))[STRAIGHT]
    expect(Object.hasOwn(edge, 'bow')).toBe(false)
    expect(edge.later).toBe('soon')
  })

  it('null beside a real change goes the standing road: one step to undo and no word of a bend', async () => {
    const dir = folderOf(fileWithBend(STRAIGHT, 50000))
    const ran = await apply(dir, [bendOff(STRAIGHT), { op: 'updateConnector', connector: STEAM, label: 'rinse' }])
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out).not.toContain(OF_A_BEND)
    expect(Object.keys(held(dir))).toHaveLength(2)
    expect(Object.hasOwn(edgesIn(readFileSync(path.join(dir, FILE), 'utf8'))[STRAIGHT], 'bow')).toBe(false)
  })
})

describe('apply by a path: what writes nothing', () => {
  /** The batch leaves every file of the folder as it was; what the command printed. */
  async function writesNothing(text: string, ops: unknown[], ...flags: string[]): Promise<string> {
    const dir = folderOf(text)
    const ran = await apply(dir, ops, ...flags)
    expect(ran.code, ran.err).toBe(EXIT.ok)
    expect(held(dir)).toEqual({ [FILE]: text })
    return ran.out
  }

  it.each([
    ['a bend left out and one other repair', fileWith((file) => Object.assign(file.edges[STRAIGHT], { bow: 50000 }) && (file.nodes.boiler.todo = 'ask the fitter')), [bendOff(STRAIGHT), bendOff(STRAIGHT)], bendStaysSaid(STRAIGHT, '1 other thing in the file was not read as written')],
    ['two bends left out and one named', fileWith((file) => Object.assign(file.edges[STRAIGHT], { bow: 50000 }) && (file.edges[STEAM].bow = 12)), [bendOff(STEAM)], bendStaysSaid(STEAM, '1 more such bend is in the file and this batch does not name it with null')],
    ['thirteen left out and all named', withBends(13), Array.from({ length: 13 }, (_, at) => bendOff(pipe(at + 1))), bendStaysSaid(pipe(1), 'the file says more than 12 such bends, and one batch clears 12 at the most')],
    ['one of 300 left out', withBends(300), [bendOff(pipe(13))], bendStaysSaid(pipe(13), 'the file says more than 12 such bends, and one batch clears 12 at the most')],
  ] as [string, string, unknown[], string][])('%s: the answer says once that the bend stays', async (_name, text, ops, said) => {
    const out = await writesNothing(text, ops)
    expect(times(out, sentence(said))).toBe(1)
    expect(times(out, OF_A_BEND)).toBe(1)
  })

  it.each(SAID_PAST_THE_READING)('%s beside the bend: the bend stays and the folder holds what it held', async (_, lay) => {
    const dir = folderOf(fileWithBendAnd(lay))
    const before = held(dir)
    const { code, out } = await apply(dir, [bendOff(STEAM)])
    expect([code, times(out, sentence(bendStaysSaid(STEAM, '1 other thing in the file was not read as written')))]).toEqual([EXIT.ok, 1])
    expect(held(dir)).toEqual(before)
  })

  it('a dry run says that the bend would be cleared', async () => {
    const said = await writesNothing(fileWithBend(STRAIGHT, 50000), [bendOff(STRAIGHT)], '--dry-run')
    expect(times(said, sentence(bendWouldClearSaid(STRAIGHT)))).toBe(1)
    expect(times(said, sentence(bendClearedSaid(STRAIGHT)))).toBe(0)
  })

  it.each([
    ['null on another connector of a file whose one repair is a connector to a shape that is none', fileWith((file) => void (file.edges.lost = { ...file.edges[STEAM], id: 'lost', target: { nodeId: 'biler', side: 'auto' } })), [bendOff(STEAM)]],
    ['null on a file whose one repair is a note of a hand on a shape', fileWith((file) => (file.nodes.boiler.todo = 'ask the fitter')), [bendOff(STRAIGHT)]],
    ['null on a connector of a diagram inside a shape whose bend was left out', fileWith((file) => (Object.values(file.diagrams)[0].edges[CRANE].bow = 12)), [{ ...bendOff(CRANE), diagram: 'Inside the bay' }]],
    ['null on a connector whose bend went with the name of a Sankey', fileWith((file) => Object.assign(file.edges[STEAM], { sankey: 'nowhere', bow: 12 })), [bendOff(STEAM)]],
    ['nought in the place of null', fileWithBend(STRAIGHT, 50000), [{ ...bendOff(STRAIGHT), bow: 0 }]],
    ['null on one of 300 that the reading does not name', withBends(300), [bendOff(pipe(300))]],
    ['null on a file that was read with no repair', serializeDocument(CANNERY), [bendOff(STRAIGHT)]],
  ] as [string, string, unknown[]][])('%s: no word of a bend', async (_name, text, ops) => {
    expect(await writesNothing(text, ops)).not.toContain(OF_A_BEND)
  })

  it('a batch whose second operation is refused behind a good null is refused whole', async () => {
    const text = fileWithBend(STRAIGHT, 50000)
    const dir = folderOf(text)
    const ran = await apply(dir, [bendOff(STRAIGHT), { op: 'updateConnector', connector: 'nowhere', bow: null }])
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.out).toBe('')
    expect(held(dir)).toEqual({ [FILE]: text })
  })
})

describe('apply by a path beside a file of the same drawing under the other ending', () => {
  it('the clearing is refused in earnest and in a dry run with the sentence and the exit code of a change, and neither file is written', async () => {
    const text = fileWithBend(STRAIGHT, 50000)
    const dir = folderOf(text, true)
    for (const flags of [[], ['--dry-run']]) {
      const ran = await apply(dir, [bendOff(STRAIGHT)], ...flags)
      expect({ code: ran.code, out: ran.out }).toEqual({ code: EXIT.refused, out: '' })
      expect(ran.err.split('\n').at(-1)).toBe(`${NAME.failure}${LIES_TWICE} Nothing was changed.`)
      expect(held(dir)).toEqual({ [FILE]: text, [TWIN]: text })
    }
  })

  it('a null that clears nothing is answered and neither file is written: a bend that stays, and no bend at all', async () => {
    for (const text of [fileWith((file) => Object.assign(file.edges[STRAIGHT], { bow: 50000 }) && (file.edges[STEAM].bow = 12)), serializeDocument(CANNERY)]) {
      const dir = folderOf(text, true)
      expect((await apply(dir, [bendOff(STRAIGHT)])).code).toBe(EXIT.ok)
      expect(held(dir)).toEqual({ [FILE]: text, [TWIN]: text })
    }
  })
})

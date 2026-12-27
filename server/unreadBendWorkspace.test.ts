import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyOps } from '../src/api'
import { BENT, CANNERY, CRANE, GOOD_BEND, LEFT_OUT, SAID_PAST_THE_READING, STEAM, STRAIGHT, bendOff, cannery, edgesIn, fileWith, fileWithBend, fileWithBendAnd, innerEdgesIn, pipe } from '../src/api/testing/canneryFile'
import type { WrittenDrawing } from '../src/api/testing/canneryFile'
import { bendClearedSaid, bendStaysSaid, bendWouldClearSaid } from '../src/api/unreadBend'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { Workspace, WorkspaceError } from './workspace'

/**
 * A bend that only the file of a drawing says, in a workspace: `bow: null` of `updateConnector` clears it from
 * the file where the bends that the batch takes off are all that the reading of the file left out, and the
 * result says so; where one stays the result says that; every other batch that changes nothing writes no file.
 */

let root: string
let made = 0

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'unread-bend-workspace-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A workspace of its own whose drawing `cannery` lies in a file with this text, and the changes that it announces. */
async function workspaceOf(text: string): Promise<{ workspace: Workspace; file: string; announced: number[] }> {
  const dir = path.join(root, `ws-${++made}`)
  await new Workspace(dir).create({ name: 'Cannery', id: 'cannery' })
  const file = path.join(dir, 'cannery.superglass.json')
  await writeFile(file, text)
  const workspace = new Workspace(dir)
  const announced: number[] = []
  workspace.onChange((event) => announced.push(event.revision ?? -1))
  return { workspace, file, announced }
}

/** The batch on a file with this text writes nothing: the same bytes, the same revision, no change announced. What it answered. */
async function writesNothing(text: string, ops: unknown[], options: { dryRun?: boolean } = {}): Promise<{ say: (string | undefined)[]; asToday: boolean }> {
  const { workspace, file, announced } = await workspaceOf(text)
  const before = await workspace.get('cannery')
  const { ino } = await stat(file)
  const after = await workspace.applyOps('cannery', ops, options)
  expect(after.revision).toBe(before.revision)
  expect(await readFile(file, 'utf8')).toBe(text)
  expect((await stat(file)).ino).toBe(ino)
  expect(announced).toEqual([])
  return { say: after.results.map((result) => result.say), asToday: JSON.stringify(after.results) === JSON.stringify(applyOps(before.document, ops).results) }
}

const withBends = (count: number): string => fileWith((file) => Array.from({ length: count }, (_, at) => (file.edges[pipe(at + 1)].bow = 12)), cannery(count))
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/

describe('null clears a bend that only the file says, where such bends are all that its reading left out', () => {
  it.each(LEFT_OUT)('%s: the file says it no more, the result says so once, and the same batch again is answered as before', async (_name, connector, bend) => {
    const { workspace, file, announced } = await workspaceOf(fileWithBend(connector, bend))
    const before = await workspace.get('cannery')
    expect(before.warnings).toHaveLength(1)
    const after = await workspace.applyOps('cannery', [bendOff(connector), bendOff(connector)])
    expect(after.results).toEqual([{ op: 'updateConnector', id: connector, say: bendClearedSaid(connector) }, { op: 'updateConnector', id: connector }])
    expect(after.revision).toBe(before.revision + 1)
    expect(announced).toEqual([before.revision + 1])
    const text = await readFile(file, 'utf8')
    expect(Object.hasOwn(edgesIn(text)[connector], 'bow')).toBe(false)
    expect(edgesIn(text)[BENT].bow).toBe(GOOD_BEND)
    const again = parseDocument(text)
    expect(again.repairs).toBe(0)
    // The file that this door wrote, opened and written again: the same bytes.
    expect(serializeDocument(again.doc)).toBe(text)
    const second = await workspace.applyOps('cannery', [bendOff(connector), bendOff(connector)])
    expect(second.results).toEqual([{ op: 'updateConnector', id: connector }, { op: 'updateConnector', id: connector }])
    expect(second.revision).toBe(after.revision)
    expect(await readFile(file, 'utf8')).toBe(text)
    expect(announced).toHaveLength(1)
  })

  it('twelve bends named in one batch are cleared together, each said once', async () => {
    const { workspace, file } = await workspaceOf(withBends(12))
    const ids = Array.from({ length: 12 }, (_, at) => pipe(at + 1))
    const after = await workspace.applyOps('cannery', ids.map(bendOff))
    expect(after.results.map((result) => result.say)).toEqual(ids.map(bendClearedSaid))
    expect(Object.values(edgesIn(await readFile(file, 'utf8'))).filter((edge) => Object.hasOwn(edge, 'bow'))).toHaveLength(1)
  })

  it('a batch of 500 nulls writes once: one change is announced, the revision moves by one and one result says the sentence', async () => {
    const { workspace, announced } = await workspaceOf(fileWithBend(STRAIGHT, 50000))
    const before = await workspace.get('cannery')
    const after = await workspace.applyOps('cannery', Array.from({ length: 500 }, () => bendOff(STRAIGHT)))
    expect(after.results.filter((result) => result.say !== undefined)).toHaveLength(1)
    expect(after.revision).toBe(before.revision + 1)
    expect(announced).toEqual([before.revision + 1])
  })

  it('forty batches sent together write once', async () => {
    const { workspace, announced } = await workspaceOf(fileWithBend(STRAIGHT, 50000))
    const before = await workspace.get('cannery')
    const answers = await Promise.all(Array.from({ length: 40 }, () => workspace.applyOps('cannery', [bendOff(STRAIGHT)])))
    expect(answers.filter((answer) => answer.results[0].say !== undefined)).toHaveLength(1)
    expect(answers.map((answer) => answer.revision)).toEqual(Array.from({ length: 40 }, () => before.revision + 1))
    expect(announced).toEqual([before.revision + 1])
  })

  it('no step to undo is kept for it: Undo behind it takes back the change before it, and the bend stays out of the file', async () => {
    const { workspace, file } = await workspaceOf(fileWithBend(STRAIGHT, 50000))
    await workspace.applyOps('cannery', [{ op: 'updateConnector', connector: STEAM, label: 'rinse' }])
    // The write of the label wrote the drawing as it was read: the bend is laid into the file again by a hand.
    await writeFile(file, fileWith((written) => (written.edges[STRAIGHT].bow = 50000), (await workspace.get('cannery')).document))
    expect((await workspace.applyOps('cannery', [bendOff(STRAIGHT)])).results[0].say).toBe(bendClearedSaid(STRAIGHT))
    const undone = await workspace.undo('cannery')
    expect(undone.document.edges[STEAM].label).toBe('')
    expect(undone.remaining).toBe(0)
    expect(Object.hasOwn(edgesIn(await readFile(file, 'utf8'))[STRAIGHT], 'bow')).toBe(false)
  })

  it('a property that this build does not know stays in the cleared file as it was written', async () => {
    const { workspace, file } = await workspaceOf(fileWith((written) => Object.assign(written.edges[STRAIGHT], { bow: 50000, later: 'soon' })))
    expect((await workspace.applyOps('cannery', [bendOff(STRAIGHT)])).results[0].say).toBe(bendClearedSaid(STRAIGHT))
    const edge = edgesIn(await readFile(file, 'utf8'))[STRAIGHT]
    expect(Object.hasOwn(edge, 'bow')).toBe(false)
    expect(edge.later).toBe('soon')
  })
})

describe('null beside a real change goes the standing road', () => {
  it('one write, one step to undo, and the answer of a batch on a drawing that says no such bend', async () => {
    const { workspace, file, announced } = await workspaceOf(fileWithBend(STRAIGHT, 50000))
    const before = await workspace.get('cannery')
    const ops = [bendOff(STRAIGHT), { op: 'updateConnector', connector: STEAM, label: 'rinse' }]
    const after = await workspace.applyOps('cannery', ops)
    expect(after.results).toEqual(applyOps(CANNERY, ops).results)
    expect(after.revision).toBe(before.revision + 1)
    expect(announced).toEqual([before.revision + 1])
    expect(Object.hasOwn(edgesIn(await readFile(file, 'utf8'))[STRAIGHT], 'bow')).toBe(false)
    const undone = await workspace.undo('cannery')
    expect(undone.document.edges[STEAM].label).toBe('')
    expect(undone.remaining).toBe(0)
  })
})

describe('where a bend that the batch names stays, nothing is written and the first such result says why', () => {
  it('a bend left out and one other repair', async () => {
    const text = fileWith((file) => Object.assign(file.edges[STRAIGHT], { bow: 50000 }) && (file.nodes.boiler.todo = 'ask the fitter'))
    const { say } = await writesNothing(text, [bendOff(STRAIGHT), bendOff(STRAIGHT)])
    expect(say).toEqual([bendStaysSaid(STRAIGHT, '1 other thing in the file was not read as written'), undefined])
  })

  it.each(SAID_PAST_THE_READING)('%s beside the bend: a write would not say it again', async (_, lay) => {
    const { say } = await writesNothing(fileWithBendAnd(lay), [bendOff(STEAM)])
    expect(say).toEqual([bendStaysSaid(STEAM, '1 other thing in the file was not read as written')])
  })

  it('a change of a label on such a file is written by the standing road, with its step to undo', async () => {
    const { workspace } = await workspaceOf(fileWithBendAnd(SAID_PAST_THE_READING[1][1]))
    const { revision } = await workspace.get('cannery')
    const after = await workspace.applyOps('cannery', [{ op: 'updateShape', shape: 'boiler', label: 'Kettle' }, bendOff(STEAM)])
    expect([after.revision, after.results.map((result) => result.say)]).toEqual([revision + 1, [undefined, undefined]])
    expect((await workspace.undo('cannery')).revision).toBe(revision + 2)
  })

  it('two bends left out and one named', async () => {
    const text = fileWith((file) => Object.assign(file.edges[STRAIGHT], { bow: 50000 }) && (file.edges[STEAM].bow = 12))
    const { say } = await writesNothing(text, [bendOff(STEAM)])
    expect(say).toEqual([bendStaysSaid(STEAM, '1 more such bend is in the file and this batch does not name it with null')])
  })

  it('thirteen left out and all named', async () => {
    const { say } = await writesNothing(withBends(13), Array.from({ length: 13 }, (_, at) => bendOff(pipe(at + 1))))
    expect(say).toEqual([bendStaysSaid(pipe(1), 'the file says more than 12 such bends, and one batch clears 12 at the most'), ...Array.from({ length: 12 }, () => undefined)])
  })

  it('of 300 left out, one that the reading names says that it stays, and one beyond is answered as before', async () => {
    expect((await writesNothing(withBends(300), [bendOff(pipe(13))])).say).toEqual([bendStaysSaid(pipe(13), 'the file says more than 12 such bends, and one batch clears 12 at the most')])
    expect((await writesNothing(withBends(300), [bendOff(pipe(300))])).asToday).toBe(true)
  })

  it('a dry run says that the bend would be cleared and writes nothing', async () => {
    const { say } = await writesNothing(fileWithBend(STRAIGHT, 50000), [bendOff(STRAIGHT)], { dryRun: true })
    expect(say).toEqual([bendWouldClearSaid(STRAIGHT)])
  })

  it('a connector whose id in the file holds hidden marks is renamed by the reading: a repair that is no bend', async () => {
    const marked = `e${String.fromCodePoint(0x202e)}${String.fromCodePoint(0x1b)}[31m${String.fromCodePoint(0x2066)}`
    const text = fileWith((file) => {
      file.edges[marked] = { ...file.edges[STRAIGHT], id: marked, bow: 50000 }
      delete file.edges[STRAIGHT]
    })
    const renamed = parseDocument(text).bendsLeftOut as string[]
    expect(renamed).toHaveLength(1)
    const { say } = await writesNothing(text, [bendOff(renamed[0])])
    expect(say[0]).toMatch(/^The file still says a bend on the connector "[A-Za-z0-9_.:-]+" that the app did not read\. It was not cleared/)
    expect(say[0]).not.toMatch(HIDDEN)
    expect((say[0] as string).length).toBeLessThanOrEqual(300)
  })

  it('connectors that the file calls __proto__ and constructor are not read: repairs that are no bend', async () => {
    const text = fileWith((file) => {
      file.edges[STRAIGHT].bow = 50000
      for (const name of ['__proto__', 'constructor']) Object.defineProperty(file.edges, name, { value: { ...file.edges[STEAM], id: name, bow: 12 }, enumerable: true })
    })
    expect(Object.keys(edgesIn(text))).toEqual(expect.arrayContaining(['__proto__', 'constructor']))
    const { say } = await writesNothing(text, [bendOff(STRAIGHT)])
    expect(say[0]).toMatch(/It was not cleared and the file was not written: \d+ other things? in the file w(as|ere) not read as written\.$/)
  })
})

describe('what is answered as before and writes nothing', () => {
  const lost = (file: WrittenDrawing): void => void (file.edges.lost = { ...file.edges[STEAM], id: 'lost', target: { ...(file.edges[STEAM].target as object), nodeId: 'biler' } })

  it.each([
    ['null on another connector of a file whose one repair is a connector to a shape that is none', fileWith(lost), [bendOff(STEAM)]],
    ['null on a file whose one repair is a note of a hand on a shape', fileWith((file) => (file.nodes.boiler.todo = 'ask the fitter')), [bendOff(STRAIGHT)]],
    ['null on a connector of a diagram inside a shape whose bend was left out', fileWith((file) => (Object.values(file.diagrams)[0].edges[CRANE].bow = 12)), [{ ...bendOff(CRANE), diagram: 'Inside the bay' }]],
    ['null on a connector whose bend went with the name of a Sankey', fileWith((file) => Object.assign(file.edges[STEAM], { sankey: 'nowhere', bow: 12 })), [bendOff(STEAM)]],
    ['nought in the place of null', fileWithBend(STRAIGHT, 50000), [{ ...bendOff(STRAIGHT), bow: 0 }]],
    ['a batch with no updateConnector', fileWithBend(STRAIGHT, 50000), [{ op: 'updateShape', shape: 'boiler', label: 'Boiler' }]],
    ['null on a file that was read with no repair', serializeDocument(CANNERY), [bendOff(STRAIGHT)]],
  ] as [string, string, unknown[]][])('%s', async (_name, text, ops) => {
    expect(parseDocument(text).repairs > 0).toBe(text !== serializeDocument(CANNERY))
    expect((await writesNothing(text, ops)).asToday).toBe(true)
  })

  it('the bend of the diagram inside a shape stays in the file', async () => {
    const text = fileWith((file) => (Object.values(file.diagrams)[0].edges[CRANE].bow = 12))
    await writesNothing(text, [{ ...bendOff(CRANE), diagram: 'Inside the bay' }, bendOff(STRAIGHT)])
    expect(innerEdgesIn(text)[CRANE].bow).toBe(12)
  })

  it.each([
    ['a revision that is stale', [bendOff(STRAIGHT)], { ifRevision: 99 }],
    ['a batch whose second operation is refused behind a good null', [bendOff(STRAIGHT), { op: 'updateConnector', connector: 'nowhere', bow: null }], {}],
  ] as [string, unknown[], { ifRevision?: number }][])('%s is refused whole', async (_name, ops, options) => {
    const text = fileWithBend(STRAIGHT, 50000)
    const { workspace, file, announced } = await workspaceOf(text)
    const before = await workspace.get('cannery')
    await expect(workspace.applyOps('cannery', ops, options)).rejects.toBeInstanceOf(WorkspaceError)
    expect(await readFile(file, 'utf8')).toBe(text)
    expect((await workspace.get('cannery')).revision).toBe(before.revision)
    expect(announced).toEqual([])
  })
})

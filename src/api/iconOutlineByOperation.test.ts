// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, IconMode, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../remote/sync'
import { Stream } from '../remote/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { roomFor } from '../testing/time'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import type { Op } from './ops'
import { describeDocument } from './outline'

/**
 * `"style": { "iconMode": "outline" }` of an operation: an agent draws an icon as an outline by the word that a
 * person's "Icons as outlines" writes, in addShape, in updateShape and in the set of updateWhere; "none" takes
 * it off again.
 */

const OUTLINE = { iconMode: 'outline' } as const
const MONO = { iconMode: 'mono' } as const
const AS_MADE = { iconMode: 'none' } as const
const INSIDE = 'g1'
const NOT_AN_ICON = '"iconMode" is for a shape that is drawn as an icon (a tile of the shape theme, a maker\'s picture, a picture of its own): it was not set on'
const THE_THREE = 'must be one of "mono", "outline", "none", not '

/** A harbour: a crane and a ferry (a maker's picture) as icon tiles, a quay as a box with a buoy in the diagram inside it, and a sign of words. */
const HARBOUR: Op[] = [
  { op: 'setSettings', shapeTheme: 'tiles' },
  { op: 'addShape', id: 'crane', concept: 'database' },
  { op: 'addShape', id: 'ferry', concept: 'aws-lambda' },
  { op: 'addShape', id: 'quay', kind: 'roundedBox', label: 'Quay' },
  { op: 'addShape', id: 'sign', kind: 'text', label: 'Sign' },
  { op: 'createSubDiagram', shape: 'quay', name: 'Under the quay' },
  { op: 'addShape', id: 'buoy', concept: 'service', diagram: INSIDE },
]
const harbour = (): ArchDocument => applyOps(createDocument('Harbour'), HARBOUR).doc
const after = (...ops: Op[]): { doc: ArchDocument; warnings: string[] } => applyOps(harbour(), ops)
const shape = (doc: ArchDocument, id: string): NodeItem => doc.nodes[id] ?? subDiagramsOf(doc)[INSIDE].nodes[id]
const modes = (doc: ArchDocument, ...ids: string[]): Array<IconMode | undefined> => ids.map((id) => shape(doc, id).style.iconMode)
const keyed = (doc: ArchDocument, ...ids: string[]): boolean[] => ids.map((id) => 'iconMode' in shape(doc, id).style)
/** The rule for every shape of every diagram of the drawing. */
const everywhere = (style: Record<string, unknown>): Op => ({ op: 'updateWhere', shapes: {}, everywhere: true, set: { style } }) as Op
/** A drawing of so many shapes of one sort, named by their number. */
const fleet = (count: number, sort: Record<string, string>): ArchDocument =>
  applyOps(createDocument('Fleet'), [{ op: 'setSettings', shapeTheme: 'tiles' }, ...Array.from({ length: count }, (_, at) => ({ op: 'addShape', id: `hull${at}`, label: `Hull ${at}`, ...sort }) as Op)]).doc

function refusal(doc: ArchDocument, ops: Op[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}

describe('"style": { "iconMode": "outline" }: an icon as an outline, by an operation', () => {
  it('the drawing it is tried on has three shapes that are drawn as an icon and two that are not', () => {
    const doc = harbour()
    expect(['crane', 'ferry', 'buoy', 'quay', 'sign'].map((id) => shape(doc, id).kind)).toEqual(['art', 'art', 'art', 'roundedBox', 'text'])
  })

  it('updateShape sets it on an icon tile, on a maker\'s picture and on a tile inside a shape, and says nothing', () => {
    const { doc, warnings } = after(
      { op: 'updateShape', shape: 'crane', style: OUTLINE },
      { op: 'updateShape', shape: 'ferry', style: OUTLINE },
      { op: 'updateShape', shape: 'buoy', diagram: INSIDE, style: OUTLINE },
    )
    expect(modes(doc, 'crane', 'ferry', 'buoy')).toEqual(['outline', 'outline', 'outline'])
    expect(warnings).toEqual([])
  })

  it('addShape makes a new tile, a new maker\'s picture and a new tile inside a shape with it, and says nothing', () => {
    const { doc, warnings } = after(
      { op: 'addShape', id: 'tug', concept: 'queue', style: OUTLINE },
      { op: 'addShape', id: 'barge', concept: 'aws-lambda', label: 'Barge', style: OUTLINE },
      { op: 'addShape', id: 'anchor', concept: 'queue', diagram: INSIDE, style: OUTLINE },
    )
    expect(modes(doc, 'tug', 'barge', 'anchor')).toEqual(['outline', 'outline', 'outline'])
    expect(warnings).toEqual([])
  })

  it('updateWhere with everywhere sets it on every icon of every diagram, on no other shape, in one line that counts the others', () => {
    const { doc, warnings } = after(everywhere(OUTLINE))
    expect(modes(doc, 'crane', 'ferry', 'buoy')).toEqual(['outline', 'outline', 'outline'])
    expect(keyed(doc, 'quay', 'sign')).toEqual([false, false])
    expect(warnings).toEqual([`ops[0] (updateWhere): ${NOT_AN_ICON} 2 other shapes.`])
  })

  it('"none" takes it off and leaves no key, by each of the three', () => {
    const outlined = after(everywhere(OUTLINE)).doc
    const back = applyOps(outlined, [{ op: 'updateShape', shape: 'crane', style: AS_MADE }, { op: 'addShape', id: 'tug', concept: 'queue', style: AS_MADE }])
    expect(keyed(back.doc, 'crane', 'tug')).toEqual([false, false])
    expect(modes(back.doc, 'ferry', 'buoy')).toEqual(['outline', 'outline'])
    expect(keyed(applyOps(outlined, [everywhere(AS_MADE)]).doc, 'crane', 'ferry', 'buoy', 'quay', 'sign')).toEqual([false, false, false, false, false])
  })

  it('null leaves an outline as it is', () => {
    const { doc, warnings } = after({ op: 'updateShape', shape: 'crane', style: OUTLINE }, { op: 'updateShape', shape: 'crane', style: { iconMode: null, bold: true } as never })
    expect(modes(doc, 'crane')).toEqual(['outline'])
    expect(warnings).toEqual([])
  })

  it('takes the place of one colour, and one colour takes its place', () => {
    const { doc } = after({ op: 'updateShape', shape: 'crane', style: MONO }, { op: 'updateShape', shape: 'crane', style: OUTLINE }, { op: 'updateShape', shape: 'ferry', style: OUTLINE }, { op: 'updateShape', shape: 'ferry', style: MONO })
    expect(modes(doc, 'crane', 'ferry')).toEqual(['outline', 'mono'])
  })

  it('is not set on a shape that is not drawn as an icon, and the answer says so, as for one colour', () => {
    const { doc, warnings } = after({ op: 'updateShape', shape: 'quay', style: OUTLINE }, { op: 'addShape', id: 'pier', label: 'Pier', style: OUTLINE })
    expect(keyed(doc, 'quay', 'pier')).toEqual([false, false])
    expect(warnings).toEqual([`ops[0] (updateShape): ${NOT_AN_ICON} 2 other shapes.`])
  })

  // Measured: under two seconds for each of the two rows of 2,000 shapes.
  it('2,000 boxes that one rule names are left as they are and said in ONE line', () => {
    const { doc, warnings } = applyOps(fleet(2000, { kind: 'box' }), [everywhere(OUTLINE)])
    expect(Object.values(doc.nodes).filter((node) => 'iconMode' in node.style)).toHaveLength(0)
    expect(warnings).toHaveLength(1)
    expect(warnings[0].startsWith(`ops[0] (updateWhere): ${NOT_AN_ICON} `)).toBe(true)
    expect(warnings[0].replace(/\D/g, '')).toBe('02000')
  }, roomFor(8))

  it('2,000 icon tiles are outlines after ONE updateWhere with everywhere, in one answer with no line', () => {
    const { doc, warnings } = applyOps(fleet(2000, { concept: 'queue' }), [everywhere(OUTLINE)])
    expect(Object.values(doc.nodes).filter((node) => node.style.iconMode === 'outline')).toHaveLength(2000)
    expect(warnings).toEqual([])
  }, roomFor(8))

  it('the file after the operation, opened and written again, is the same to the letter with nothing said', () => {
    const written = serializeDocument(after(everywhere(OUTLINE), { op: 'addShape', id: 'tug', concept: 'queue', style: OUTLINE }).doc)
    const read = parseDocument(JSON.parse(written))
    expect(read.warnings).toEqual([])
    expect(modes(read.doc, 'crane', 'ferry', 'buoy', 'tug')).toEqual(['outline', 'outline', 'outline', 'outline'])
    expect(serializeDocument(read.doc)).toBe(written)
  })

  it('one of AWS\'s icons as an outline with a fill says nothing of AWS\'s colours, as in one colour', () => {
    const INK = { fill: 'ink' } as const
    expect(after({ op: 'updateShape', shape: 'ferry', style: { ...INK, ...OUTLINE } }).warnings).toEqual([])
    expect(after({ op: 'updateShape', shape: 'ferry', style: OUTLINE }, { op: 'updateShape', shape: 'ferry', style: INK }).warnings).toEqual([])
    expect(after({ op: 'addShape', id: 'barge', concept: 'aws-lambda', label: 'Barge', style: { ...INK, ...OUTLINE } }).warnings).toEqual([])
  })
})

describe('a word that is no way to draw an icon', () => {
  const of = (...codes: number[]): string => String.fromCharCode(...codes)
  const WRONG: Array<[string, unknown]> = [
    ['a capital', 'Outline'],
    ['a space before', `${of(32)}outline`],
    ['a line break after', `outline${of(10)}`],
    ['a number', 7],
    ['a list', ['outline']],
    ['an object', { outline: true }],
    ['300 letters', 'o'.repeat(300)],
    ['the name of every object\'s parent', of(95, 95, 112, 114, 111, 116, 111, 95, 95)],
  ]
  const DOORS: Array<[string, string, (wrong: unknown) => Op]> = [
    ['addShape', '"style.iconMode"', (wrong) => ({ op: 'addShape', id: 'tug', concept: 'queue', style: { iconMode: wrong } }) as Op],
    ['updateShape', '"style.iconMode"', (wrong) => ({ op: 'updateShape', shape: 'crane', style: { iconMode: wrong } }) as Op],
    ['updateWhere', '"set.style.iconMode"', (wrong) => everywhere({ iconMode: wrong })],
  ]

  it.each(WRONG)('%s is refused by each of the three in the sentence that names the three words, and nothing changes', (_what, wrong) => {
    for (const [op, field, door] of DOORS) {
      const before = harbour()
      const kept = serializeDocument(before)
      const said = refusal(before, [{ op: 'updateShape', shape: 'ferry', style: OUTLINE }, door(wrong)])
      expect(said.startsWith(`ops[1] (${op}): ${field} ${THE_THREE}`), `${op}: ${said.slice(0, 160)}`).toBe(true)
      expect(serializeDocument(before)).toBe(kept)
    }
  })
})

describe('what is said of an icon that an operation drew as an outline', () => {
  it('the outline of the drawing says icon outline on its line, and nothing on the line of an icon as it was made', () => {
    const doc = after({ op: 'updateShape', shape: 'crane', style: OUTLINE }, { op: 'updateShape', shape: 'buoy', diagram: INSIDE, style: OUTLINE }).doc
    const line = (id: string): string => describeDocument(doc).split('\n').find((one) => one.trimStart().startsWith(`${id} "`)) ?? ''
    expect(line('crane')).toContain(', icon outline')
    expect(line('buoy')).toContain(', icon outline')
    expect(line('ferry')).not.toContain('icon ')
  })

  it('the comparison of two drawings says the icon mode to outline, from an outline to one colour, and from an outline to none', () => {
    const plain = harbour()
    const outlined = applyOps(plain, [{ op: 'updateShape', shape: 'crane', style: OUTLINE }]).doc
    const mono = applyOps(outlined, [{ op: 'updateShape', shape: 'crane', style: MONO }]).doc
    const back = applyOps(outlined, [{ op: 'updateShape', shape: 'crane', style: AS_MADE }]).doc
    expect(describeChanges(plain, outlined)).toContain('changed the icon mode of crane "Database" to outline')
    expect(describeChanges(outlined, mono)).toContain('changed the icon mode of crane "Database" to mono')
    expect(describeChanges(outlined, back)).toContain('changed the icon mode of crane "Database" to none')
  })
})

/** A stand-in for the server that holds the harbour as "harbour": an agent changes the file by a batch, and the tabs are told. */
function fakeServer(doc: ArchDocument): { agentSends: (ops: readonly unknown[]) => void } {
  let held = doc
  let revision = 1
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  Stream.open = []
  vi.stubGlobal('EventSource', Stream)
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    const method = init?.method ?? 'GET'
    if (path === '/api/health') return answer({ name: 'arch3d' })
    if (path === '/api/diagrams/harbour' && method === 'GET') return answer({ document: JSON.parse(serializeDocument(held)) as unknown, revision })
    if (path === '/api/diagrams/harbour' && method === 'PUT') {
      held = JSON.parse(String(init?.body)) as ArchDocument
      revision += 1
      return answer({ revision })
    }
    if (path === '/api/diagrams/harbour/ui') return answer({})
    return answer({ error: 'Not here.' }, 404)
  })
  return {
    agentSends: (ops) => {
      held = applyOps(held, ops).doc
      revision += 1
      for (const stream of Stream.open) stream.emit('change', { kind: 'updated', revision, by: 'mcp' })
    },
  }
}

describe('an agent\'s batch that draws icons as outlines, in the page', () => {
  const steps = (): number => useDoc.getState().past.length
  function shown(): Array<IconMode | undefined> {
    const doc = flattenToRoot(useDoc.getState().doc)
    return modes(doc, 'crane', 'ferry', 'buoy')
  }

  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is one undo step: one Undo brings every icon back as it was made', async () => {
    const server = fakeServer(harbour())
    expect(await openWorkspaceDiagram('harbour')).toBe(true)
    const before = steps()
    expect(shown()).toEqual([undefined, undefined, undefined])

    server.agentSends([{ op: 'updateShape', shape: 'crane', style: OUTLINE }, everywhere(OUTLINE)])
    await vi.advanceTimersByTimeAsync(2000)
    expect(shown()).toEqual(['outline', 'outline', 'outline'])
    expect(steps()).toBe(before + 1)

    useDoc.getState().undo()
    expect(shown()).toEqual([undefined, undefined, undefined])
  })
})

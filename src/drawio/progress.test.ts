import { describe, expect, it } from 'vitest'
import type { DrawioProgress, DrawioRead } from './index'
import { readDrawio } from './index'
import { DRAWIO_LIMITS } from './limits'
import { arrow, box, bytesOf, drawn, file } from './testing/file'

/** What a listener was told of a file, report by report, and what the file was read into. */
async function told(text: string): Promise<{ reports: DrawioProgress[]; answer: DrawioRead }> {
  const reports: DrawioProgress[] = []
  const answer = await readDrawio(bytesOf(text), 'plan.drawio', { progress: (at) => void reports.push(at) })
  return { reports, answer }
}

/** The most that a file may hold: so many boxes in a row, each joined to the first by a connector. */
const full = (): string => {
  const most = DRAWIO_LIMITS.ofEach
  const boxes = Array.from({ length: most }, (_, n) => box(`b${n}`, `Box ${n}`, n * 140, 0))
  const arrows = Array.from({ length: most }, (_, n) => arrow(`a${n}`, 'b0', `b${n}`))
  return drawn(...boxes, ...arrows)
}

const FIXTURES: ReadonlyArray<[what: string, text: string]> = [
  ['one box', drawn(box('a', 'Alpha', 40, 20))],
  ['three boxes and two arrows', drawn(box('a', 'Orders', 40, 40), box('b', 'Billing', 300, 40), box('c', 'Ledger', 560, 40), arrow('d', 'a', 'b'), arrow('e', 'b', 'c'))],
  ['an arrow that ends on no shape', drawn(box('a', 'Alpha', 0, 0), arrow('c', 'a', 'nowhere'))],
  ['two pages', file('<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel>'.replace('</root>', `${box('a', 'Alpha', 0, 0)}</root>`), '<mxGraphModel><root><mxCell id="0"/></root></mxGraphModel>')],
  ['nothing drawn', drawn()],
  ['a compressed page that is damaged', '<mxfile><diagram>7VhNc5swEP01HN0BBMQ</diagram></mxfile>'],
  ['a file that ends early', drawn(box('a', 'Alpha', 0, 0)).slice(0, -20)],
  ['a text that is no such file', '<notes><note>Call back</note></notes>'],
]

describe('a listener of how far the reading of a draw.io file is', () => {
  it('is told before the first byte and once when the diagram stands: twice for a file of one cell', async () => {
    const { reports, answer } = await told(drawn(box('a', 'Alpha', 40, 20)))
    expect('refused' in answer).toBe(false)
    expect(reports[0]).toEqual({ read: 0, of: reports[0].of, shapes: 0, connectors: 0 })
    expect(reports.at(-1)).toEqual({ read: reports[0].of, of: reports[0].of, shapes: 1, connectors: 0 })
    expect(reports.filter((at) => at.read === at.of)).toHaveLength(1)
    expect(reports.length).toBeLessThanOrEqual(DRAWIO_LIMITS.parts + 2)
  })

  it('is told once for each part of the bytes of the largest file that is opened, and what it is told never falls', { timeout: 120_000 }, async () => {
    const { reports, answer } = await told(full())
    expect('refused' in answer).toBe(false)
    expect(reports).toHaveLength(DRAWIO_LIMITS.parts + 1)
    expect(reports.length).toBeLessThanOrEqual(DRAWIO_LIMITS.parts + 2)
    for (const key of ['read', 'shapes', 'connectors'] as const) {
      const row = reports.map((at) => at[key])
      expect(row).toEqual([...row].sort((a, b) => a - b))
      expect(Math.max(...row)).toBeLessThanOrEqual(key === 'read' ? reports[0].of : DRAWIO_LIMITS.ofEach)
    }
    expect(reports.filter((at) => at.read === at.of)).toHaveLength(1)
    expect(reports.at(-1)).toMatchObject({ shapes: DRAWIO_LIMITS.ofEach, connectors: DRAWIO_LIMITS.ofEach })
    // Half way through the bytes some of the shapes were read and not all.
    const half = reports[DRAWIO_LIMITS.parts / 2]
    expect(half.shapes).toBeGreaterThan(0)
    expect(half.connectors).toBeLessThan(DRAWIO_LIMITS.ofEach)
  })

  it('is waited for: the reading walks on only once the listener has answered', { timeout: 120_000 }, async () => {
    const order: string[] = []
    await readDrawio(bytesOf(full()), 'plan.drawio', {
      progress: async ({ read }) => {
        order.push(`told ${read}`)
        await Promise.resolve()
        await Promise.resolve()
        order.push(`answered ${read}`)
      },
    })
    expect(order).toHaveLength(2 * (DRAWIO_LIMITS.parts + 1))
    order.forEach((line, n) => expect(line.startsWith(n % 2 === 0 ? 'told' : 'answered')).toBe(true))
  })

  it('is not told the end of a file that is refused', async () => {
    for (const [, text] of FIXTURES) {
      const { reports, answer } = await told(text)
      if ('refused' in answer) expect(reports.filter((at) => at.read === at.of)).toEqual([])
    }
  })

  it.each([
    ['throws', () => { throw new Error('no') }],
    ['rejects', () => Promise.reject(new Error('no'))],
  ] as const)('that %s is told no more, and the file is read as without it', async (_what, fails) => {
    const text = FIXTURES[1][1]
    let calls = 0
    const answer = await readDrawio(bytesOf(text), 'plan.drawio', { progress: () => (calls++, fails()) })
    const plain = await readDrawio(bytesOf(text), 'plan.drawio')
    expect(calls).toBe(1)
    if ('refused' in answer || 'refused' in plain) throw new Error('refused')
    expect({ ...answer, doc: { ...answer.doc, id: plain.doc.id } }).toEqual(plain)
  })
})

describe('a draw.io file read with a listener and with none', () => {
  it.each(FIXTURES)('%s: the same diagram, its own id aside, the same counts, the same refusal', async (_what, text) => {
    const plain = await readDrawio(bytesOf(text), 'plan.drawio')
    const { answer } = await told(text)
    if ('refused' in plain || 'refused' in answer) expect(answer).toEqual(plain)
    else expect({ ...answer, doc: { ...answer.doc, id: plain.doc.id } }).toEqual(plain)
  })

  it('with none the reading never waits: its answer stands at once', async () => {
    let stands = false
    void readDrawio(bytesOf(FIXTURES[1][1]), 'plan.drawio').then(() => (stands = true))
    await Promise.resolve()
    expect(stands).toBe(true)
  })
})

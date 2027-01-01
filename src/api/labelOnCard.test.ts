import { describe, expect, it, vi } from 'vitest'
import { marksOfBlocks } from '../model/explanationMarks'
import type { ArchDocument, ExplanationBlock } from '../model/types'
import { checkDocument, describeCheck } from './check'
import { checkAnswer, operationWritten } from './checkCures'
import { checkSteps } from './checkBound'
import { saidTo } from './checkShared'
import { labelsOnCards } from './labelOnCard'
import { applyOps, createFromOps } from './ops'

/** The way out of a label that has no room: its words on the card of its connector, under what the card says already. */

// Every writing of an explanation goes through this one function, so its calls count them.
vi.mock('../model/explanationMarks', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/explanationMarks')>()
  return { ...real, marksOfBlocks: vi.fn(real.marksOfBlocks) }
})

type Raw = Record<string, unknown>

const SACKS = [-3, -2, -1, 0, 1, 2, 3]
/** A store packed with sacks, a hand's breadth between them, and in the middle of it a connector with these words: whichever way it goes, they lie on a sack. */
const packed = (label: string, more: Raw = {}, inside: Raw = {}): Raw[] => [
  ...SACKS.flatMap((x) => SACKS.map((z) => ({ op: 'addShape', id: `s${x + 3}${z + 3}`, kind: 'roundedBox', label: 'rye', position: { x: x * 140, z: z * 100 }, size: { width: 120, depth: 80 }, ...inside }))),
  { op: 'connect', id: 'flour', from: 's23', to: 's33', label, ...more, ...inside },
]
const close = (label: string, more: Raw = {}): ArchDocument => createFromOps('Bakery', packed(label, more)).doc
const LONG = 'carries the flour until the dough has risen twice and the ovens are hot'
const shown = (doc: ArchDocument): unknown => doc.explanations![doc.edges.flour.explainedBy!].blocks

describe('a label that no way cures', () => {
  it('is told with the operation that keeps the words on the card, which is not counted and not sent by fix', () => {
    const doc = close(LONG)
    const { findings, fixable, operations } = checkAnswer(doc)
    expect(findings).toMatchObject([{ kind: 'label', why: 'no-way', cures: [{ sure: false }] }])
    const [operation] = findings[0].cures![0].operations
    expect(operation).toEqual({ op: 'updateConnector', connector: 'flour', label: '', explanation: LONG })
    expect(findings[0].message.endsWith(` Or keep the words on its card alone: ${operationWritten(operation)}.`)).toBe(true)
    expect([fixable, operations]).toEqual([0, []])
    expect(applyOps(doc, [{ op: 'fix' }]).doc.edges.flour.label).toBe(LONG)
    const after = applyOps(doc, [operation]).doc
    expect(checkDocument(after)).toEqual([])
    expect(shown(after)).toEqual([{ block: 'text', runs: [{ text: LONG }] }])
  })

  it('keeps what the card says already, with its marks, and puts the words under it', () => {
    const doc = close(LONG, { explanation: 'The **miller** brings it.\n\n- by cart\n- by hand' })
    const [{ cures = [] }] = checkAnswer(doc).findings
    const { doc: after, warnings } = applyOps(doc, cures[0].operations)
    // No word of the card is gone, and nothing says so.
    expect(warnings).toEqual([])
    expect(shown(after)).toEqual([...(shown(doc) as unknown[]), { block: 'text', runs: [{ text: LONG }] }])
  })

  it('is not told where an operation cannot write both: a link of a person, too many letters, words that read as something else', () => {
    const linked = close(LONG, { explanation: 'by cart' })
    linked.explanations![linked.edges.flour.explainedBy!].blocks = [{ block: 'text', runs: [{ text: 'by cart', link: 'https://example.com/' }] }]
    const full = close(LONG, { explanation: 'x'.repeat(3990) })
    for (const doc of [linked, full]) {
      expect(labelsOnCards(doc)(doc.edges.flour, undefined)).toBeUndefined()
      const [{ cures, message }] = checkAnswer(doc).findings
      expect(cures).toBeUndefined()
      expect(message).not.toContain('card alone')
    }
    const typed = close(LONG)
    expect(labelsOnCards(typed)({ ...typed.edges.flour, label: 'see [the oven](https://example.com/)' }, undefined)).toBeUndefined()
  })

  it('names the diagram inside a shape, and a long operation only in the fields', () => {
    const doc = createFromOps('Bakery', [
      { op: 'addShape', id: 'hall', kind: 'roundedBox', label: 'hall', position: { x: 0, z: 0 } },
      { op: 'createSubDiagram', shape: 'hall' },
      ...packed(`${LONG} `.repeat(8).trim(), {}, { diagram: 'g1' }),
    ]).doc
    const answer = checkAnswer(doc)
    const [{ cures = [], message }] = answer.findings
    expect(cures[0].operations).toMatchObject([{ diagram: 'g1', connector: 'flour' }])
    expect(message).toMatch(/Or keep the words on its card alone: the operation is in its "cures"\.$/)
    expect(describeCheck(answer)).toContain(message)
    expect(saidTo('command', message)).toMatch(/alone: the operation is in its "cures", with --json\.$/)
    expect(saidTo('tool', message)).toMatch(/alone: in updateConnector send "label": "" and add the words to its "explanation"\.$/)
    expect(checkDocument(applyOps(doc, cures[0].operations).doc)).toEqual([])
  })
})

describe('the words of a card and of a label', () => {
  /** The connector with this label on a card of these blocks, as a script or a file may hold them. */
  const offered = (blocks: ExplanationBlock[], label = 'by cart'): string | undefined => {
    const doc = close(LONG, { explanation: 'rye' })
    doc.explanations![doc.edges.flour.explainedBy!].blocks = blocks
    return labelsOnCards(doc)({ ...doc.edges.flour, label }, undefined)?.explanation
  }
  const text = (words: string): ExplanationBlock => ({ block: 'text', runs: [{ text: words }] })

  it('both stand as they stood, or no operation is made', () => {
    expect(offered([text('two sacks')])).toBe('two sacks\n\nby cart')
    expect(offered([{ block: 'text', runs: [{ text: 'two sacks: ', strong: true }, { text: 'rye ' }] }])).toBeDefined()
    for (const words of ['two *full* sacks', '# 5 is the oven', '- by hand', '[the oven](https://example.com/)', '`rye`']) {
      expect(offered([text(words)])).toBeUndefined()
      expect(offered([text('two sacks')], words)).toBeUndefined()
    }
    expect(offered([text('two sacks')], '2 * 3 sacks (rye)')).toBe('two sacks\n\n2 * 3 sacks (rye)')
  })

  it('make no mark together that neither has alone', () => {
    expect(offered([text('see [1]')])).toBe('see [1]\n\nby cart')
    expect(offered([text('see [1]')], '(https://example.com/)')).toBeUndefined()
    expect(offered([text('see [1](the')])).toBeUndefined()
  })

  it('are no more than an explanation holds', () => {
    expect(offered(Array.from({ length: 39 }, () => text('rye')))).toBeDefined()
    expect(offered(Array.from({ length: 40 }, () => text('rye')))).toBeUndefined()
  })
})

describe('many labels', () => {
  const doc = close(LONG, { explanation: 'The **miller** brings it.' })
  const id = doc.edges.flour.explainedBy!
  const { blocks } = doc.explanations![id]

  it('write and read the card that they share once', () => {
    const writings = (labels: number): number => {
      vi.mocked(marksOfBlocks).mockClear()
      const labelOnCard = labelsOnCards(doc)
      for (let at = 0; at < labels; at++) expect(labelOnCard(doc.edges.flour, undefined)).toBeDefined()
      return vi.mocked(marksOfBlocks).mock.calls.filter(([written]) => JSON.stringify(written) === JSON.stringify(blocks)).length
    }
    expect(writings(40)).toBe(writings(1))
  })

  it('on a card each are read until the steps are spent, and one card more', () => {
    const letters = 'word '.repeat(780).trim()
    const many = { ...doc, explanations: Object.fromEntries(Array.from({ length: 60 }, (_, at) => [`x${at}`, { ...doc.explanations![id], id: `x${at}`, blocks: [{ block: 'text' as const, runs: [{ text: letters }] }] }])) }
    const [bound, one] = [10_000_000, 5_000_000]
    const steps = checkSteps(bound)
    const labelOnCard = labelsOnCards(many, steps)
    const made = Array.from({ length: 60 }, (_, at) => labelOnCard({ ...doc.edges.flour, label: 'by cart', explainedBy: `x${at}` }, undefined)).filter(Boolean)
    expect(made.length).toBeGreaterThan(0)
    expect(made.length).toBeLessThan(10)
    expect(steps.taken).toBeLessThan(bound + one)
  })
})

import { describe, expect, it } from 'vitest'
import { appliedText } from '../../mcp/text'
import { applyOps } from '../../src/api/ops'
import { summarize } from '../../src/api/outline'
import { removedBySankeySentence, sankeyChangedSaid, unnamedRemovedSaid } from '../../src/api/sankeySaid'
import { budget } from '../../src/model/testing/sankeys'
import type { ArchDocument } from '../../src/model/types'
import { TECH } from '../../src/name.mjs'
import { describeOps, describeToolCall } from './activity'
import { createParser } from './streams'
import type { Sink } from './streams'

/*
 * The line that the chat writes for a `setSankey` with "replace": such an operation takes away the bands that
 * its links leave out and the bars left without one. The line says so: by the counts of the tool's answer
 * where there is one, in fixed words where there is none; and one whose answer says that nothing went wrote
 * a Sankey.
 */

const APPLY = `mcp__${TECH.mcpKey.written}__apply_ops`

/** The answer that the tool gives for a batch on a drawing, as the agent's program hands it on. */
function answered(doc: ArchDocument, ops: object[], dryRun = false): string {
  const { doc: after, results, warnings } = applyOps(doc, ops)
  return appliedText({ id: 'd1', revision: 2, results, warnings, summary: summarize(after), ...(dryRun ? { dryRun: true as const } : {}) })
}

/** The line that says where the diagram stands, which the tool writes after the lines of the operations. */
const STANDS = appliedText({ id: 'd1', revision: 2, results: [], warnings: [], summary: summarize(budget()) })

/** The links of the budget's Sankey that keep one band of it: three bars and their bands go. */
const ONE_LINK = [{ from: 'Salary', to: 'Budget', value: 80 }]
const replaceByOne = { op: 'setSankey', sankey: 'sk1', replace: true, links: ONE_LINK }

/** Every band of the drawing's first Sankey as a link: a replace by them leaves nothing out. */
function everyLink(doc: ArchDocument): object[] {
  return Object.values(doc.edges)
    .filter((edge) => edge.sankey === 'sk1')
    .map((edge) => ({ from: edge.source.nodeId, to: edge.target.nodeId, value: edge.value }))
}

/** The lines that the chat is given for one call of a tool and its answer. */
function chatLines(input: object, answer: string, parent: string | null = null): Array<{ line: string; kind: string }> {
  const lines: Array<{ line: string; kind: string }> = []
  const sink: Sink = { text: () => undefined, activity: (line, kind) => void lines.push({ line, kind }), session: () => undefined, result: () => undefined }
  const parser = createParser('claude-stream-json', sink)
  parser.push(`${JSON.stringify({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'tool_use', id: 't1', name: APPLY, input }] } })}\n`)
  parser.push(`${JSON.stringify({ type: 'user', parent_tool_use_id: parent, message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: answer }] }] } })}\n`)
  parser.end()
  return lines
}

describe('the line of a setSankey with "replace"', () => {
  it('says a removal in fixed words where no answer is at hand', () => {
    expect(describeOps([replaceByOne])).toEqual({ line: 'Removed what the new links of 1 Sankey leave out', kind: 'remove' })
    expect(describeToolCall(APPLY, { id: 'd1', ops: [replaceByOne] })).toEqual({ line: 'Removed what the new links of 1 Sankey leave out', kind: 'remove' })
    expect(describeOps([replaceByOne, { ...replaceByOne, sankey: 'sk2' }, { op: 'setSankey', links: ONE_LINK }]).line).toBe('Removed what the new links of 2 Sankeys leave out and wrote 1 Sankey')
    expect(describeOps([{ op: 'addShape' }, replaceByOne])).toEqual({ line: 'Added 1 shape and removed what the new links of 1 Sankey leave out', kind: 'add' })
  })

  it('stays a Sankey written where "replace" is not true', () => {
    for (const replace of [undefined, false, null, 'true', 1, 'yes']) {
      expect(describeOps([{ op: 'setSankey', sankey: 'sk1', replace, links: ONE_LINK }])).toEqual({ line: 'Wrote 1 Sankey', kind: 'change' })
    }
    expect(describeOps([{ op: 'removeSankey', sankey: 'sk1' }])).toEqual({ line: 'Removed 1 Sankey', kind: 'remove' })
  })

  it('counts the shapes and the connectors that went, as the answer of the batch says them', () => {
    const { results } = applyOps(budget(), [replaceByOne])
    const [shapes, connectors] = [results[0].removedShapes!.length, results[0].removedConnectors!.length]
    expect(shapes).toBeGreaterThan(0)
    expect(connectors).toBeGreaterThan(0)
    const line = `Removed ${shapes} shapes and ${connectors} connectors that the new links of 1 Sankey leave out`
    expect(describeOps([replaceByOne], answered(budget(), [replaceByOne]))).toEqual({ line, kind: 'remove' })
    expect(chatLines({ id: 'd1', ops: [replaceByOne] }, answered(budget(), [replaceByOne]))).toEqual([{ line, kind: 'remove' }])
    expect(chatLines({ id: 'd1', ops: [replaceByOne] }, answered(budget(), [replaceByOne]), 'parent')).toEqual([{ line: `A sub-agent: r${line.slice(1)}`, kind: 'remove' }])
  })

  it('counts the connectors at a bar that went with it, and the removals of two operations together', () => {
    const start = applyOps(budget(), [{ op: 'addShape', label: 'Outside' }, { op: 'connect', from: 'Outside', to: 'Rent' }, { op: 'setSankey', links: [{ from: 'A', to: 'B', value: 1 }, { from: 'B', to: 'C', value: 1 }] }]).doc
    const second = Object.keys(start.sankeys ?? {}).find((id) => id !== 'sk1')!
    const ops = [replaceByOne, { op: 'setSankey', sankey: second, replace: true, links: [{ from: 'A', to: 'B', value: 1 }] }]
    const { results } = applyOps(start, ops)
    const shapes = results.reduce((sum, result) => sum + (result.removedShapes?.length ?? 0), 0)
    const connectors = results.reduce((sum, result) => sum + (result.removedConnectors?.length ?? 0), 0)
    expect(results[0].say).toContain('other connector')
    expect(describeOps(ops, answered(start, ops)).line).toBe(`Removed ${shapes} shapes and ${connectors} connectors that the new links of 2 Sankeys leave out`)
  })

  it('says a Sankey written where the answer says that nothing went', () => {
    const all = { op: 'setSankey', sankey: 'sk1', replace: true, links: everyLink(budget()) }
    expect(applyOps(budget(), [all]).results[0].removedShapes).toBeUndefined()
    expect(describeOps([all], answered(budget(), [all]))).toEqual({ line: 'Wrote 1 Sankey', kind: 'change' })
    expect(chatLines({ id: 'd1', ops: [all] }, answered(budget(), [all]))).toEqual([{ line: 'Wrote 1 Sankey', kind: 'change' }])
    // One that took something beside one that took nothing: each is said as what it did.
    const both = [replaceByOne, { op: 'setSankey', links: ONE_LINK }]
    expect(describeOps(both, answered(budget(), both)).line).toMatch(/^Removed \d+ shapes and \d+ connectors that the new links of 1 Sankey leave out, wrote 1 Sankey$/)
  })

  it('says a dry run as a dry run, with the counts of what would go', () => {
    const dry = describeToolCall(APPLY, { id: 'd1', ops: [replaceByOne], dryRun: true })
    expect(dry).toEqual({ line: 'Tried without changing anything: removed what the new links of 1 Sankey leave out', kind: 'read' })
    const [said] = chatLines({ id: 'd1', ops: [replaceByOne], dryRun: true }, answered(budget(), [replaceByOne], true))
    expect(said.line).toMatch(/^Tried without changing anything: removed \d+ shapes and \d+ connectors that the new links of 1 Sankey leave out$/)
    expect(said.kind).toBe('read')
  })

  it('falls back to the fixed words where the answer has no one line of the operation, or another sentence there', () => {
    const fixed = { line: 'Removed what the new links of 1 Sankey leave out', kind: 'remove' }
    const true1 = answered(budget(), [replaceByOne])
    expect(describeOps([replaceByOne], '')).toEqual(fixed)
    expect(describeOps([replaceByOne], 'The answer was too long and is kept in a file.')).toEqual(fixed)
    expect(describeOps([replaceByOne], `1. Changed the Sankey sk1: 1 bar removed\n${true1}`)).toEqual(fixed)
    expect(describeOps([replaceByOne], '1. added shape n1 at 0,0')).toEqual(fixed)
    expect(describeOps([replaceByOne], '1. Changed the Sankey sk1: something new removed')).toEqual(fixed)
    // A line is whole where the line of the next operation or the line where the diagram stands follows it.
    expect(describeOps([replaceByOne], '1. Changed the Sankey sk1: 1 bar removed')).toEqual(fixed)
    expect(describeOps([replaceByOne], '1. Changed the Sankey sk1: 1 bar removed\n')).toEqual(fixed)
    expect(describeOps([replaceByOne], '1. Changed the Sankey sk1: 1 bar removed\n[output truncated]')).toEqual(fixed)
    expect(describeOps([replaceByOne], '1. Changed the Sankey sk1: 1 bar removed\n3. Added a shape.\n')).toEqual(fixed)
    expect(describeOps([replaceByOne], `1. Changed the Sankey sk1: 1 bar removed\n${STANDS}`).line).toBe('Removed 1 shape that the new links of 1 Sankey leave out')
    expect(describeOps([replaceByOne, { op: 'addShape' }], '1. Changed the Sankey sk1: 1 bar removed\n2. Added a shape.').line).toBe('Added 1 shape and removed 1 shape that the new links of 1 Sankey leave out')
  })

  it('says the true counts or the fixed words where an answer was cut inside the line and something follows the cut', () => {
    const start = applyOps(budget(), [{ op: 'addShape', label: 'Outside' }, { op: 'connect', from: 'Outside', to: 'Rent' }]).doc
    const ops = [{ op: 'addShape', label: 'Before' }, replaceByOne, ...Array.from({ length: 6 }, (_, at) => ({ op: 'addShape', label: `After ${at}` }))]
    const answer = answered(start, ops)
    const counted = describeOps(ops, answer).line
    expect(counted).toMatch(/^Added 7 shapes, removed \d+ shapes and \d+ connectors that the new links of 1 Sankey leave out$/)
    const fixed = describeOps(ops).line
    const lineStart = answer.indexOf('2. ')
    const lineEnd = answer.indexOf('\n', lineStart)
    // The tail of an answer whose middle is gone: the end of the line of its last operation and the line where the diagram stands.
    const tail = answer.slice(-70)
    expect(tail).toContain('\n')
    const dots = String.fromCodePoint(0x2026)
    const forms: Array<(cut: number) => string> = [
      (cut) => answer.slice(0, cut),
      (cut) => `${answer.slice(0, cut)}\n`,
      (cut) => `${answer.slice(0, cut)}\n[output truncated]`,
      (cut) => `${answer.slice(0, cut)}\n\n... [${answer.length - cut - 70} characters truncated] ...\n\n${tail}`,
      (cut) => `${answer.slice(0, cut)}${dots}${answer.length - cut - 70} tokens truncated${dots}${tail}`,
      (cut) => `${answer.slice(0, cut)}...`,
      (cut) => `${answer.slice(0, cut)}${tail}`,
      (cut) => `${answer.slice(0, cut)}${answer.slice(answer.indexOf('\n', lineEnd + 1) + 1)}`,
    ]
    for (const [form, cutAt] of forms.entries()) {
      const said = new Set<string>()
      for (let cut = lineStart + 3; cut <= lineEnd; cut += 1) said.add(describeOps(ops, cutAt(cut)).line)
      expect([...said], `form ${form}`).toEqual([fixed])
    }
  })

  it('reads no count out of a text that somebody else wrote into the answer', () => {
    // A unit and a name stand in quotes, after the counts of the sentence: what a quote opens is not read.
    const forged = `1. Changed the Sankey sk1: 1 band added, unit "x", 9 bands and 9 bars removed, "\n${STANDS}`
    expect(describeOps([replaceByOne], forged)).toEqual({ line: 'Wrote 1 Sankey', kind: 'change' })
    const second = `1. The Sankey sk1 is as it was: it holds all of that already. Removed the look of "a, 7 bars removed, b"\n${STANDS}`
    expect(describeOps([replaceByOne], second)).toEqual({ line: 'Wrote 1 Sankey', kind: 'change' })
  })

  it('says the counts of the whole answer or the fixed words for an answer that ends at any length', () => {
    const start = applyOps(budget(), [{ op: 'addShape', label: 'Outside' }, { op: 'connect', from: 'Outside', to: 'Rent' }]).doc
    const ops = [{ ...replaceByOne, links: [...ONE_LINK, { from: 'Salary', to: 'Savings plan', value: 5 }], unit: 'kg', fall: 12.5 }]
    const { results } = applyOps(start, ops)
    expect(results[0].say).toMatch(/: 1 bar and 1 band added, \d+ bands and \d+ bars removed with 1 other connector at them, unit "kg", fall 12\.5\.$/)
    const whole = answered(start, ops)
    const counted = `Removed ${results[0].removedShapes!.length} shapes and ${results[0].removedConnectors!.length} connectors that the new links of 1 Sankey leave out`
    const said = new Map<string, number>()
    for (let length = 0; length <= whole.length; length += 1) {
      const { line } = describeOps(ops, whole.slice(0, length))
      said.set(line, (said.get(line) ?? 0) + 1)
    }
    expect([...said.keys()].sort()).toEqual([counted, 'Removed what the new links of 1 Sankey leave out'].sort())
    expect(describeOps(ops, whole).line).toBe(counted)
  })

  it('reads the sentence of a Sankey whose id holds a full stop or a colon', () => {
    const links = [{ from: 'A', to: 'B', value: 1 }, { from: 'B', to: 'C', value: 1 }]
    for (const id of ['flow.v2', 'year:2027.q1']) {
      const start = applyOps(budget(), [{ op: 'setSankey', id, links }]).doc
      const one = { op: 'setSankey', sankey: id, replace: true, links: links.slice(0, 1) }
      expect(applyOps(start, [one]).results[0].say).toContain(`Changed the Sankey ${id}: `)
      expect(describeOps([one], answered(start, [one])).line, id).toBe('Removed 1 shape and 1 connector that the new links of 1 Sankey leave out')
      const all = { ...one, links }
      expect(describeOps([all], answered(start, [all])), id).toEqual({ line: 'Wrote 1 Sankey', kind: 'change' })
    }
  })
})

describe('the counts of a replace read back from its sentence', () => {
  it('are the counts that the sentence was made of', () => {
    for (const bands of [0, 1, 2, 2000]) {
      for (const bars of [0, 1, 3, 2270]) {
        for (const others of bars === 0 ? [0] : [0, 1, 40]) {
          const gone = { bands, bars, others }
          const sentence = sankeyChangedSaid('sk1', ['2 bars and 1 band added', ...unnamedRemovedSaid(gone), 'unit "TWh"', 'at (8, 0.5)'], false)
          expect(removedBySankeySentence(sentence), sentence).toEqual(bands + bars === 0 ? { bands: 0, bars: 0, others: 0 } : gone)
        }
      }
    }
  })

  it('are read from every sentence that the operation writes of a Sankey that it changed and took nothing from', () => {
    const start = budget()
    const [first, second] = Object.values(start.nodes).filter((node) => Object.values(start.edges).some((edge) => edge.sankey === 'sk1' && edge.source.nodeId === node.id))
    const [link] = everyLink(start) as Array<{ from: string; to: string; value: number }>
    const said: string[] = []
    let doc = start
    for (const fields of [
      { unit: '$', style: 'paper', theme: 'one', fall: 12.5, at: { x: 10.5, z: -0.25 }, size: { width: 800, depth: 300 } },
      { unit: 'kg' },
      { unit: null },
      { links: [{ from: first.id, to: 'A new bar', value: 3 }] },
      { links: [{ ...link, value: link.value + 1 }] },
      { columns: { [first.id]: 5, [second.id]: 6 } },
      { columns: { [first.id]: null } },
      { order: 'tidy' },
    ]) {
      const applied = applyOps(doc, [{ op: 'setSankey', sankey: 'sk1', ...fields }])
      doc = applied.doc
      const sentence = applied.results[0].say!.replace(/\.$/, '')
      said.push(sentence)
      expect(removedBySankeySentence(sentence), sentence).toEqual({ bands: 0, bars: 0, others: 0 })
    }
    for (const part of ['unit $', 'style paper', 'theme one', 'fall 12.5', 'at (10.5, -0.25)', 'size 800 by 300', 'unit "kg"', 'no unit', '1 bar and 1 band added', '1 amount changed', '2 bars given a column', '1 bar back in the column of its flows']) {
      expect(said.some((sentence) => sentence.includes(part)), part).toBe(true)
    }
  })

  it('are unread where a part of the sentence is none that the operation writes', () => {
    expect(removedBySankeySentence('Changed the Sankey sk1: 1 bar and 1 band added, 3 ba')).toBeUndefined()
    expect(removedBySankeySentence('Changed the Sankey sk1: 1 bar and 1 band addedfter 5')).toBeUndefined()
    expect(removedBySankeySentence('Changed the Sankey sk1: fall 12, something else')).toBeUndefined()
    expect(removedBySankeySentence('Changed the Sankey sk1: 1 bar and 1 band added, 2 bands and 1 bar removed, fall 12')).toEqual({ bands: 2, bars: 1, others: 0 })
  })

  it('are nought for a Sankey that is as it was, and unread for any other sentence', () => {
    expect(removedBySankeySentence(sankeyChangedSaid('sk1', [], true))).toEqual({ bands: 0, bars: 0, others: 0 })
    expect(removedBySankeySentence(sankeyChangedSaid('sk1', [], false))).toEqual({ bands: 0, bars: 0, others: 0 })
    expect(removedBySankeySentence('Made the Sankey sk1: 2 bars, 1 band, 2 columns.')).toBeUndefined()
    expect(removedBySankeySentence('Changed the Sankey sk1: 3 somethings removed.')).toBeUndefined()
    expect(removedBySankeySentence('')).toBeUndefined()
  })

  it('are unread for a count of more than seven digits', () => {
    expect(removedBySankeySentence('Changed the Sankey sk1: 1234567 bars removed.')).toEqual({ bands: 0, bars: 1234567, others: 0 })
    expect(removedBySankeySentence('Changed the Sankey sk1: 12345678 bars removed.')).toBeUndefined()
    expect(removedBySankeySentence('Changed the Sankey sk1: 2 bands and 1 bar removed with 12345678 other connectors at it.')).toBeUndefined()
  })
})

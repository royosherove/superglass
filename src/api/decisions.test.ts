import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DECISION_LIMITS, HIGHEST_NUMBER, TABLE_FULL, addDecision } from '../model/decisions'
import type { DecisionTable } from '../model/decisions'
import { readDecisionFields } from '../model/decisionsRead'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { OpError, show } from './fields'
import { applyOps } from './ops'
import type { Op } from './ops'
import { describeDocument } from './outline'

/**
 * "setDecision" and "removeDecision": an agent writes a decision at a shape or a connector, changes one and takes
 * one away, through the model's own edits and its one reader; and the outline lists the decisions with their tags.
 */

const DRAWN: Op[] = [
  { op: 'addShape', id: 'gateway', label: 'LLM gateway' },
  { op: 'addShape', id: 'queue', label: 'Work queue' },
  { op: 'connect', id: 'calls', from: 'gateway', to: 'queue', label: 'hands over' },
  { op: 'createSubDiagram', shape: 'queue', name: 'Inside the queue' },
  { op: 'addShape', id: 'worker', label: 'Worker', diagram: 'g1' },
]
const TITLE = 'Every model is reached through one gateway'
const WHOLE = {
  title: TITLE,
  why: 'One place for keys and limits.\nNobody keeps a key of their own.',
  considered: ['A key in every agent', { what: 'A proxy for each team', why: 'Four of them to run.' }],
  follows: 'A new model is one line of the gateway.',
  by: 'The platform team',
  on: '2026-12-07',
}
const WRITTEN: Op = { op: 'setDecision', ...WHOLE, shapes: ['LLM gateway'], connectors: ['calls'] }

const drawn = (): ArchDocument => applyOps(createDocument('Drawing'), DRAWN).doc
const after = (...ops: Op[]) => applyOps(drawn(), ops)
const table = (doc: ArchDocument): DecisionTable | undefined => doc.decisions
const titles = (doc: ArchDocument): string[] => (table(doc)?.records ?? []).map((record) => `D${record.number} ${record.title}`)

/** A drawing as the file's own reader reads it, with this table of decisions in its file. */
function fileWith(decisions: Record<string, unknown>): ArchDocument {
  const raw = JSON.parse(serializeDocument(drawn())) as Record<string, unknown>
  raw.decisions = decisions
  return parseDocument(raw).doc
}

function refusal(ops: unknown[], from: ArchDocument = drawn()): string {
  try {
    applyOps(from, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}

describe('setDecision: a decision written by an operation', () => {
  it('records it at a shape and a connector under the next number, each part as the record keeps it, and says so', () => {
    const { doc, results, warnings } = after(WRITTEN)
    expect(table(doc)).toEqual({
      given: 1,
      records: [
        {
          id: 'dec1',
          number: 1,
          title: TITLE,
          state: 'decided',
          why: WHOLE.why,
          considered: [{ what: 'A key in every agent' }, { what: 'A proxy for each team', why: 'Four of them to run.' }],
          follows: WHOLE.follows,
          about: [
            { node: 'gateway', name: 'LLM gateway' },
            { edge: 'calls', name: 'hands over' },
          ],
          by: WHOLE.by,
          on: WHOLE.on,
        },
      ],
    })
    expect(results).toEqual([{ op: 'setDecision', id: 'dec1', created: true, say: `D1 "${TITLE}" is recorded.` }])
    expect(warnings).toEqual([])
  })

  it('keeps what the dialog keeps of the same words: the model\'s one reader and its own edit', () => {
    const byHand = drawn()
    const read = readDecisionFields({ ...WHOLE, about: [{ node: 'gateway', name: 'LLM gateway' }, { edge: 'calls', name: 'hands over' }] })
    addDecision(byHand, 'dec1', read.fields!)
    expect(table(after(WRITTEN).doc)).toEqual(table(byHand))
  })

  it('with no shape and no connector it is about the whole drawing; of a diagram inside, the entry says which', () => {
    const { doc } = after({ op: 'setDecision', title: 'Nothing is kept for more than a day' }, { op: 'setDecision', title: 'One worker a ticket', diagram: 'g1', shapes: ['Worker'] })
    expect(table(doc)?.records.map((record) => record.about)).toEqual([[], [{ node: 'worker', diagram: 'g1', name: 'Worker' }]])
    expect(titles(doc)).toEqual(['D1 Nothing is kept for more than a day', 'D2 One worker a ticket'])
  })

  it('changes the decision that a tag or an id names: a part that is left out stays, "" takes a part off, the number stays', () => {
    const { doc, results } = after(WRITTEN, { op: 'setDecision', decision: 'D1', state: 'proposed', by: '', follows: 'A new model is two lines.' }, { op: 'setDecision', decision: 'dec1', shapes: ['Work queue'] })
    const [record] = table(doc)!.records
    expect(record).toMatchObject({ id: 'dec1', number: 1, title: TITLE, state: 'proposed', why: WHOLE.why, follows: 'A new model is two lines.', on: WHOLE.on, about: [{ node: 'queue', name: 'Work queue' }] })
    expect('by' in record).toBe(false)
    expect(results.slice(1)).toEqual([
      { op: 'setDecision', id: 'dec1', created: false, say: `D1 "${TITLE}" is changed.` },
      { op: 'setDecision', id: 'dec1', created: false, say: `D1 "${TITLE}" is changed.` },
    ])
  })

  it('names the decision that took one\'s place by its tag, with the state "replaced"', () => {
    const { doc } = after(WRITTEN, { op: 'setDecision', title: 'Two gateways, one a region' }, { op: 'setDecision', decision: 'D1', state: 'replaced', replacedBy: 'D2' })
    expect(table(doc)?.records.map((record) => [record.state, record.replacedBy])).toEqual([
      ['replaced', 'dec2'],
      ['decided', undefined],
    ])
  })

  it('writes a file that reads back with nothing said, to the letter', () => {
    const { doc } = after(WRITTEN, { op: 'setDecision', title: 'One worker a ticket', diagram: 'g1', shapes: ['Worker'] })
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.warnings).toEqual([])
    expect(table(read.doc)).toEqual(table(doc))
  })

  it('lays the words in as words: the marks of a page, of a table and of a list are letters of the title', () => {
    const marks = '<img src=x onerror=alert(1)> | # * [x](y) & "quoted"'
    const { doc } = after({ op: 'setDecision', title: marks })
    expect(titles(doc)).toEqual([`D1 ${marks}`])
    expect(describeDocument(doc)).toContain(`  D1 decided ${JSON.stringify(marks)}, about the whole drawing`)
  })

  it('keeps the two joiners and the selector of an emoji, with which words are written', () => {
    const written = '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645 \u{1f469}\u200d\u{1f4bb} \u2705\ufe0f'
    expect(titles(after({ op: 'setDecision', title: written }).doc)).toEqual([`D1 ${written}`])
  })
})

describe('setDecision: what is refused, and nothing is written', () => {
  const long = (letters: number): string => 'x'.repeat(letters)

  it.each([
    ['title', { title: long(DECISION_LIMITS.title + 1) }, `"title" is too long (141 characters; the limit is 140).`],
    ['why', { title: 'T', why: long(DECISION_LIMITS.why + 1) }, `"why" is too long (1201 characters; the limit is 1200).`],
    ['what follows', { title: 'T', follows: long(DECISION_LIMITS.follows + 1) }, `"follows" is too long (1201 characters; the limit is 1200).`],
    ['who decided', { title: 'T', by: long(DECISION_LIMITS.by + 1) }, `"by" is too long (81 characters; the limit is 80).`],
    ['an option', { title: 'T', considered: [long(DECISION_LIMITS.what + 1)] }, `"considered[0].what" is too long (141 characters; the limit is 140).`],
    ['a why not', { title: 'T', considered: [{ what: 'O', why: long(DECISION_LIMITS.whyNot + 1) }] }, `"considered[0].why" is too long (401 characters; the limit is 400).`],
    ['the options', { title: 'T', considered: Array.from({ length: DECISION_LIMITS.considered + 1 }, (_, i) => `Option ${i}`) }, `"considered" has 8 options at the most; this has 9.`],
  ])('%s longer than a record keeps: refused, where a file would be shortened', (_part, parts, said) => {
    const before = drawn()
    expect(refusal([{ op: 'setDecision', ...parts }], before)).toBe(`ops[0] (setDecision): ${said}`)
    expect(table(before)).toBeUndefined()
  })

  it('more shapes and connectors than a record is about: refused', () => {
    const shapes: Op[] = Array.from({ length: DECISION_LIMITS.about + 1 }, (_, i) => ({ op: 'addShape', id: `s${i}`, label: `Shape ${i}` }) as Op)
    const said = refusal([...shapes, { op: 'setDecision', title: 'T', shapes: shapes.map((_, i) => `s${i}`) }])
    expect(said).toBe('ops[25] (setDecision): a decision is about 24 shapes and connectors at the most; this names 25.')
  })

  it.each([
    ['a zero-width space', '\u200b', '\\u200b'],
    ['a mark that turns the writing', '\u202e', '\\u202e'],
    ['a soft hyphen', '\u00ad', '\\u00ad'],
    ['a selector of a variant', '\u{e0100}', '\\udb40\\udd00'],
    ['half of a pair', '\ud83d', '\\ud83d'],
    ['a separator of lines', '\u2028', '\\u2028'],
    ['a separator of paragraphs', '\u2029', '\\u2029'],
  ])('%s, which nobody sees, in any part: refused with the part named and the mark written out', (_what, mark, writtenOut) => {
    const words = `Ship${mark}it`
    const holds = (path: string): string => `ops[0] (setDecision): "${path}" holds a mark that nobody sees (${writtenOut}): send the words without it.`
    expect(refusal([{ op: 'setDecision', title: words }])).toBe(holds('title'))
    expect(refusal([{ op: 'setDecision', title: 'T', why: words }])).toBe(holds('why'))
    expect(refusal([{ op: 'setDecision', title: 'T', follows: words }])).toBe(holds('follows'))
    expect(refusal([{ op: 'setDecision', title: 'T', by: words }])).toBe(holds('by'))
    expect(refusal([{ op: 'setDecision', title: 'T', considered: [words] }])).toBe(holds('considered[0].what'))
    expect(refusal([{ op: 'setDecision', title: 'T', considered: [{ what: 'O', why: words }] }])).toBe(holds('considered[0].why'))
  })

  it('a new decision with no title, an empty one, and a change that changes nothing', () => {
    expect(refusal([{ op: 'setDecision', why: 'Because.' }])).toBe(
      'ops[0] (setDecision): "title" is required: what was decided, in a sentence. To change a decision that is there, name it in "decision" by its tag, as in "D2".',
    )
    expect(refusal([WRITTEN, { op: 'setDecision', decision: 'D1', title: '  ' }])).toBe('ops[1] (setDecision): "title" must not be empty: it is what was decided.')
    expect(refusal([WRITTEN, { op: 'setDecision', decision: 'D1' }])).toBe(
      'ops[1] (setDecision): "decision" names D1 and nothing of it is changed: give the part to change (title, state, replacedBy, why, considered, follows, by, on, shapes, connectors).',
    )
  })

  it('a decision that the drawing has not, a state and a day that are none, a shape that is not there', () => {
    expect(refusal([WRITTEN, { op: 'setDecision', decision: 'D7', why: 'x' }])).toBe(
      'ops[1] (setDecision): "decision" "D7" is neither the tag of a decision of this drawing, as in "D2", nor the id of one. This drawing has D1.',
    )
    expect(refusal([{ op: 'removeDecision', decision: 'D1' }])).toBe(
      'ops[0] (removeDecision): "decision" "D1" is neither the tag of a decision of this drawing, as in "D2", nor the id of one. This drawing has no decision.',
    )
    expect(refusal([{ op: 'setDecision', title: 'T', state: 'agreed' }])).toBe('ops[0] (setDecision): "state" must be one of "decided", "proposed", "replaced", not "agreed".')
    expect(refusal([{ op: 'setDecision', title: 'T', on: '7 December' }])).toBe('ops[0] (setDecision): "on" must be a day written as 2026-11-27, not "7 December".')
    expect(refusal([{ op: 'setDecision', title: 'T', shapes: ['Nobody'] }])).toContain('"shapes[0]" "Nobody" is not the id or the label of a shape')
    expect(refusal([WRITTEN, { op: 'setDecision', title: 'Second', replacedBy: 'D1' }])).toBe(
      'ops[1] (setDecision): "replacedBy" names the decision that took this one\'s place: it goes with "state": "replaced".',
    )
  })

  it('one more than a drawing holds: refused in the model\'s own sentence', () => {
    const full: Op[] = Array.from({ length: DECISION_LIMITS.records }, (_, i) => ({ op: 'setDecision', title: `Decision ${i + 1}` }) as Op)
    expect(refusal([...full, { op: 'setDecision', title: 'One too many' }])).toBe(`ops[200] (setDecision): ${TABLE_FULL}`)
  })
})

describe('removeDecision', () => {
  it('takes the decision away by its tag, says so, and its number is not given again', () => {
    const { doc, results } = after(WRITTEN, { op: 'setDecision', title: 'Second' }, { op: 'removeDecision', decision: 'D1' }, { op: 'setDecision', title: 'Third' })
    expect(titles(doc)).toEqual(['D2 Second', 'D3 Third'])
    expect(table(doc)?.given).toBe(3)
    expect(results[2]).toEqual({ op: 'removeDecision', id: 'dec1', say: `D1 "${TITLE}" is removed.` })
  })
})

describe('the outline lists the decisions with their tags', () => {
  it('a line a record: its tag, its state, what was decided, what it is about; none where a drawing has no decision', () => {
    expect(describeDocument(drawn())).not.toContain('Decisions')
    const { doc } = after(
      WRITTEN,
      { op: 'setDecision', title: 'One worker a ticket', state: 'proposed', diagram: 'g1', shapes: ['Worker'] },
      { op: 'setDecision', title: 'Nothing is kept for more than a day' },
      { op: 'setDecision', decision: 'D2', state: 'replaced', replacedBy: 'D3' },
      { op: 'removeShape', shape: 'gateway' },
    )
    expect(describeDocument(doc)).toContain(
      [
        '',
        'Decisions (3; a decision is named by its tag, as in "decision": "D1"):',
        `  D1 decided "${TITLE}", about gateway "LLM gateway" (a shape that is no longer in the drawing), calls "hands over" (a connector that is no longer in the drawing)`,
        '  D2 replaced by D3 "One worker a ticket", about worker "Worker" in g1',
        '  D3 decided "Nothing is kept for more than a day", about the whole drawing',
        '',
      ].join('\n'),
    )
  })
})

describe('what reads as a tag is the tag, and never an id', () => {
  /** A drawing as the file's own reader reads it, with these decisions: the reader keeps any id of plain letters. */
  function fromFile(...records: Array<[id: string, number: number, title: string]>): ArchDocument {
    return fileWith({ records: records.map(([id, number, title]) => ({ id, number, title, state: 'decided', about: [] })) })
  }
  /** Ids that read as each other's tags. */
  const crossed = (): ArchDocument => fromFile(['D2', 1, 'first'], ['D1', 2, 'second'])
  /** The plainer file: ids counted from one on the records numbered 2 and 3. */
  const shifted = (): ArchDocument => fromFile(['D1', 2, 'was the second'], ['D2', 3, 'was the third'])
  /** The refusal of a word that means two things. */
  const two = (word: string, reads: string, idOf: string): string => `"${word}" is ambiguous: it reads as ${reads}, and it is the id of ${idOf} (a file gave that decision an id that reads as a tag). Nothing is changed.`

  it('refuses a word that reads as one record\'s tag and is the id of another, wherever a decision is named, and names both', () => {
    const said = two('D1', 'the tag of D1 "first"', 'D2 "second"')
    expect(describeDocument(crossed())).toContain('  D1 decided "first", about the whole drawing\n  D2 decided "second", about the whole drawing')
    expect(refusal([{ op: 'removeDecision', decision: 'D1' }], crossed())).toBe(`ops[0] (removeDecision): "decision" ${said}`)
    expect(refusal([{ op: 'setDecision', decision: 'D1', why: 'Changed.' }], crossed())).toBe(`ops[0] (setDecision): "decision" ${said}`)
    expect(refusal([{ op: 'setDecision', decision: 'd2', state: 'replaced', replacedBy: 'D1' }], crossed())).toBe(`ops[0] (setDecision): "replacedBy" ${said}`)
  })

  it('a tag written small, with blanks or with a zero is no record\'s id, and names by the tag', () => {
    for (const word of ['d1', ' D1 ', 'D01']) {
      const { doc, results } = applyOps(crossed(), [{ op: 'removeDecision', decision: word }])
      expect(results).toEqual([{ op: 'removeDecision', id: 'D2', say: 'D1 "first" is removed.' }])
      expect(titles(doc)).toEqual(['D2 second'])
    }
  })

  it('the plainer file: a tag is right where it is no other record\'s id, and the id that an answer hands out is refused where it reads as another record\'s tag', () => {
    expect(describeDocument(shifted())).toContain('  D2 decided "was the second", about the whole drawing\n  D3 decided "was the third", about the whole drawing')
    const changed = applyOps(shifted(), [{ op: 'setDecision', decision: 'D3', why: 'Changed.' }])
    expect(changed.results).toEqual([{ op: 'setDecision', id: 'D2', created: false, say: 'D3 "was the third" is changed.' }])
    expect(table(changed.doc)?.records.map((record) => record.why)).toEqual([undefined, 'Changed.'])
    const handedBack = two('D2', 'the tag of D2 "was the second"', 'D3 "was the third"')
    expect(refusal([{ op: 'removeDecision', decision: 'D2' }], shifted())).toBe(`ops[0] (removeDecision): "decision" ${handedBack}`)
    expect(refusal([{ op: 'setDecision', decision: 'D2', why: 'Changed.' }], shifted())).toBe(`ops[0] (setDecision): "decision" ${handedBack}`)
    expect(refusal([{ op: 'setDecision', decision: 'D3', state: 'replaced', replacedBy: 'D2' }], shifted())).toBe(`ops[0] (setDecision): "replacedBy" ${handedBack}`)
  })

  it('a tag that no record has is refused: with the record named whose id it is, else with the tags that the drawing has', () => {
    const gone = two('D1', 'a tag that no decision of this drawing has', 'D2 "was the second"')
    expect(refusal([{ op: 'removeDecision', decision: 'D1' }], shifted())).toBe(`ops[0] (removeDecision): "decision" ${gone}`)
    expect(refusal([{ op: 'setDecision', decision: 'D1', why: 'Changed.' }], shifted())).toBe(`ops[0] (setDecision): "decision" ${gone}`)
    expect(refusal([{ op: 'setDecision', decision: 'D3', state: 'replaced', replacedBy: 'D1' }], shifted())).toBe(`ops[0] (setDecision): "replacedBy" ${gone}`)
    expect(refusal([{ op: 'removeDecision', decision: 'D7' }], shifted())).toBe('ops[0] (removeDecision): "decision" "D7" is neither the tag of a decision of this drawing, as in "D2", nor the id of one. This drawing has D2, D3.')
  })

  it('a batch of two operations on the plainer file: the second is read on what the first left, and a refusal leaves the drawing as it was', () => {
    const { doc, results } = applyOps(shifted(), [{ op: 'removeDecision', decision: 'D3' }, { op: 'setDecision', decision: 'D2', why: 'Changed.' }])
    expect(results).toMatchObject([{ say: 'D3 "was the third" is removed.' }, { id: 'D1', say: 'D2 "was the second" is changed.' }])
    expect(table(doc)?.records).toMatchObject([{ id: 'D1', number: 2, why: 'Changed.' }])
    const from = shifted()
    const kept = serializeDocument(from)
    expect(refusal([{ op: 'removeDecision', decision: 'D3' }, { op: 'removeDecision', decision: 'D1' }], from)).toBe(`ops[1] (removeDecision): "decision" ${two('D1', 'a tag that no decision of this drawing has', 'D2 "was the second"')}`)
    expect(serializeDocument(from)).toBe(kept)
  })

  it('an id that agrees with its tag, and an id that reads as no tag, name their records', () => {
    const agreeing = fromFile(['D1', 1, 'one'], ['dec_k3x9', 2, 'two'])
    expect(applyOps(agreeing, [{ op: 'removeDecision', decision: 'D1' }]).results).toEqual([{ op: 'removeDecision', id: 'D1', say: 'D1 "one" is removed.' }])
    expect(applyOps(agreeing, [{ op: 'setDecision', decision: 'dec_k3x9', why: 'By its id.' }]).results).toEqual([{ op: 'setDecision', id: 'dec_k3x9', created: false, say: 'D2 "two" is changed.' }])
  })
})

describe('what the pages say of the two operations, held', () => {
  /** The outline's block of decisions: its head and its lines, up to the empty line under it. */
  function block(doc: ArchDocument): string[] {
    const lines = describeDocument(doc).split('\n')
    const from = lines.findIndex((line) => line.startsWith('Decisions ('))
    const end = lines.indexOf('', from)
    return lines.slice(from, end < 0 ? undefined : end)
  }
  const changeOf = (part: Record<string, unknown>): string => refusal([WRITTEN, { op: 'setDecision', decision: 'D1', ...part }])

  it('the outline says of a decision its tag, its state, what was decided and the first three things it is about: not why, what was considered, what follows, who decided or the day', () => {
    const { doc } = after(
      { op: 'addShape', id: 'third', label: 'Third' },
      { op: 'addShape', id: 'fourth', label: 'Fourth' },
      { op: 'setDecision', ...WHOLE, state: 'proposed', shapes: ['LLM gateway', 'Work queue', 'Third', 'Fourth'] },
    )
    expect(block(doc)).toEqual([
      'Decisions (1; a decision is named by its tag, as in "decision": "D1"):',
      `  D1 proposed "${TITLE}", about gateway "LLM gateway", queue "Work queue", third "Third" and 1 more`,
    ])
  })

  /** The lines of the outline's block for three decisions that show, between them, every part that such a line can hold. */
  function everyPart(): string[] {
    const { doc } = after(
      { op: 'addShape', id: 'third', label: 'Third' },
      { op: 'addShape', id: 'fourth', label: 'Fourth' },
      { op: 'setDecision', title: TITLE, shapes: ['LLM gateway', 'Work queue', 'Third', 'Fourth'] },
      { op: 'setDecision', title: 'One worker a ticket', diagram: 'g1', shapes: ['Worker'] },
      { op: 'setDecision', title: 'Nothing is kept for more than a day' },
      { op: 'setDecision', decision: 'D1', state: 'replaced', replacedBy: 'D3' },
      { op: 'removeShape', shape: 'gateway' },
    )
    return block(doc).slice(1)
  }
  /** A page of docs/, its white space made one blank. */
  const page = (name: string): string => readFileSync(new URL(`../../docs/${name}`, import.meta.url), 'utf8').replace(/\s+/g, ' ')
  /** The page says the sentence, the sentence names each part, and a line of the outline shows that part. */
  function held(pageName: string, sentence: string, parts: ReadonlyArray<readonly [named: string, shown: RegExp]>, lines: readonly string[]): void {
    expect(page(pageName)).toContain(sentence)
    for (const [named, shown] of parts) {
      expect(sentence).toContain(named)
      expect(lines.some((line) => shown.test(line)), named).toBe(true)
    }
  }

  it('the page of what leaves the machine with a message says every part of the outline\'s line of a decision, and the line holds no other', () => {
    const lines = everyPart()
    expect(lines).toEqual([
      `  D1 replaced by D3 "${TITLE}", about gateway "LLM gateway" (a shape that is no longer in the drawing), queue "Work queue", third "Third" and 1 more`,
      '  D2 decided "One worker a ticket", about worker "Worker" in g1',
      '  D3 decided "Nothing is kept for more than a day", about the whole drawing',
    ])
    // Each part that the page names, and where the lines above show it.
    held('agent.md', "its decisions: each one's tag, state and what was decided, for a replaced one the tag of the decision that took its place, and the first three things it is about, each with its id, its name, its diagram where it is inside a shape and whether it is no longer in the drawing, then how many more; not why, what was considered, what follows, who decided or the day)", [
      ["each one's tag, state and what was decided", /^ {2}D2 decided "One worker a ticket", about /],
      ['for a replaced one the tag of the decision that took its place', /^ {2}D1 replaced by D3 "/],
      ['the first three things it is about, each with its id, its name', /, about gateway "LLM gateway".*, queue "Work queue", third "Third"/],
      ['its diagram where it is inside a shape', /worker "Worker" in g1$/],
      ['whether it is no longer in the drawing', /"LLM gateway" \(a shape that is no longer in the drawing\)/],
      ['then how many more', /"Third" and 1 more$/],
    ], lines)
    // And a line is made of those parts alone.
    const thing = String.raw`\S+ "[^"]*"(?: in \S+)?(?: \(a (?:shape|connector) that is no longer in the drawing\))?`
    const whole = new RegExp(String.raw`^ {2}D\d+ (?:decided|proposed|replaced)(?: by D\d+)? "[^"]*", about (?:the whole drawing|${thing}(?:, ${thing}){0,2}(?: and \d+ more)?)$`)
    for (const line of lines) expect(line).toMatch(whole)
  })

  it('the page of the API says every part of the outline\'s line of a decision', () => {
    const sentence = 'The outline (`get_diagram`) lists the decisions under the scenarios, a line each with its tag, its state (of a replaced one with the tag of the decision that took its place), what was decided and the first three things it is about, each by its id and its name (a long name is cut, as in a sentence of an answer), with its diagram where it is inside a shape and with the words that it is no longer in the drawing where it is gone, then how many more:'
    held('api.md', sentence, [
      ['a line each with its tag, its state', /^ {2}D2 decided "/],
      ['of a replaced one with the tag of the decision that took its place', /^ {2}D1 replaced by D3 "/],
      ['what was decided', /^ {2}D2 decided "One worker a ticket", about /],
      ['the first three things it is about, each by its id and its name', /, about gateway "LLM gateway".*, queue "Work queue", third "Third"/],
      ['with its diagram where it is inside a shape', /worker "Worker" in g1$/],
      ['with the words that it is no longer in the drawing where it is gone', /"LLM gateway" \(a shape that is no longer in the drawing\)/],
      ['then how many more', /"Third" and 1 more$/],
    ], everyPart())
  })

  it('the pages say the highest number that a decision can have, as the model holds it, and what a file\'s unreadable word of it comes to', () => {
    expect(String(HIGHEST_NUMBER)).toHaveLength(15)
    expect(page('decisions.md')).toContain(`A number has fifteen digits at the most: a drawing that has given D${HIGHEST_NUMBER} takes no new decision, from the Decisions window or from an agent, and says so.`)
    expect(page('decisions.md')).toContain(`Where a file's \`given\` is no whole number up to ${HIGHEST_NUMBER}, opening the file says so and takes the highest number of a decision that it read; a record whose own number is past it is left out, and that is said too.`)
    expect(page('api.md')).toContain(`A drawing that has given the highest number that a decision can have (D${HIGHEST_NUMBER}) takes no new one: the operation is refused in a sentence that says so.`)
  })

  it('"" takes why, follows, by or on off and [] what was considered; the title, the state and replacedBy take no ""', () => {
    const { doc } = after(WRITTEN, { op: 'setDecision', decision: 'D1', why: '', follows: '', by: '', on: '', considered: [] })
    expect(Object.keys(table(doc)?.records[0] ?? {}).sort()).toEqual(['about', 'id', 'number', 'state', 'title'])
    expect(changeOf({ title: '' })).toBe('ops[1] (setDecision): "title" must not be empty: it is what was decided.')
    expect(changeOf({ state: '' })).toBe('ops[1] (setDecision): "state" must be one of "decided", "proposed", "replaced", not "".')
    expect(changeOf({ replacedBy: '' })).toBe('ops[1] (setDecision): "replacedBy" must not be empty.')
    expect(changeOf({ considered: '' })).toBe('ops[1] (setDecision): "considered" must be a list of the options that were considered, each in words or as { "what": "…", "why": "…" }, not "".')
  })

  it('counts a title as a text\'s units: 139 letters and an emoji are refused as 141', () => {
    expect(refusal([{ op: 'setDecision', title: `${'a'.repeat(139)}\u{1f600}` }])).toBe('ops[0] (setDecision): "title" is too long (141 characters; the limit is 140).')
  })

  it('takes out without a word a control, a line break or a tab in the title, in who and in an option, and the blanks at both ends of a part; both selectors of an emoji pass', () => {
    const { doc } = after({
      op: 'setDecision',
      title: '  Kept\u001b\u0007whole\nin one\tline ',
      by: ' The\nteam ',
      considered: [' A\nproxy '],
      why: '  One place.\nTwo lines.  ',
      follows: 'As text \u2764\ufe0e and as a picture \u2764\ufe0f',
    })
    expect(table(doc)?.records[0]).toMatchObject({
      title: 'Keptwhole in one line',
      by: 'The team',
      considered: [{ what: 'A proxy' }],
      why: 'One place.\nTwo lines.',
      follows: 'As text \u2764\ufe0e and as a picture \u2764\ufe0f',
    })
  })
})

describe('the door\'s small things', () => {
  const FIFTEEN = 123_456_789_012_345
  const SIXTEEN = 'D1234567890123456'

  it('reads a tag\'s number to fifteen digits, and refuses a longer one in a sentence that says so', () => {
    const doc = fileWith({ records: [{ id: 'big', number: FIFTEEN, title: 'Fifteen digits', state: 'decided', about: [] }] })
    expect(describeDocument(doc)).toContain(`  D${FIFTEEN} decided "Fifteen digits", about the whole drawing`)
    expect(applyOps(doc, [{ op: 'removeDecision', decision: `D${FIFTEEN}` }]).results).toEqual([{ op: 'removeDecision', id: 'big', say: `D${FIFTEEN} "Fifteen digits" is removed.` }])
    const said = `"${SIXTEEN}" reads as a tag, and a tag's number has 15 digits at the most; this has 16.`
    expect(refusal([{ op: 'removeDecision', decision: SIXTEEN }], doc)).toBe(`ops[0] (removeDecision): "decision" ${said}`)
    expect(refusal([{ op: 'setDecision', decision: `D${FIFTEEN}`, state: 'replaced', replacedBy: SIXTEEN }], doc)).toBe(`ops[0] (setDecision): "replacedBy" ${said}`)
  })

  it('adds no decision past the highest number that one can have: refused, and the drawing is as it was', () => {
    const doc = fileWith({ given: HIGHEST_NUMBER, records: [] })
    const kept = serializeDocument(doc)
    expect(refusal([{ op: 'setDecision', title: 'One more' }], doc)).toBe(`ops[0] (setDecision): This drawing has given the highest number that a decision can have (D${HIGHEST_NUMBER}): no decision can be added to it.`)
    expect(serializeDocument(doc)).toBe(kept)
  })

  it('a title holds a letter or a digit', () => {
    const said = '"title" must hold a letter or a digit: it is what was decided, in words.'
    for (const marks of ['—', '?!', '\u200d\u200c', '\u{1f44d}']) expect(refusal([{ op: 'setDecision', title: marks }])).toBe(`ops[0] (setDecision): ${said}`)
    expect(refusal([WRITTEN, { op: 'setDecision', decision: 'D1', title: '…' }])).toBe(`ops[1] (setDecision): ${said}`)
    expect(titles(after({ op: 'setDecision', title: '24/7' }, { op: 'setDecision', title: 'Ja' }).doc)).toEqual(['D1 24/7', 'D2 Ja'])
  })

  it('a title of signs that show nothing (the empty cell of braille, a joiner of hieroglyphs, the filler of Khitan, a note with no head) is refused: none is a letter or a digit', () => {
    for (const sign of ['\u2800', '\u{13430}', '\u{16fe4}', '\u{1d159}']) {
      expect(refusal([{ op: 'setDecision', title: sign.repeat(3) }])).toBe('ops[0] (setDecision): "title" must hold a letter or a digit: it is what was decided, in words.')
    }
  })

  it('asks each option once: two options of the same words are refused', () => {
    const twice = { op: 'setDecision', title: TITLE, considered: ['A proxy', { what: 'A sidecar' }, { what: ' A proxy ', why: 'Said twice.' }] }
    expect(refusal([twice])).toBe('ops[0] (setDecision): "considered[2]" says the option "A proxy" a second time: each option is said once.')
  })

  it.each([
    ['a joiner at its end', 'A proxy\u200d'],
    ['a non-joiner inside', 'A pro\u200cxy'],
    ['the selector of an emoji at its end', 'A proxy\ufe0f'],
    ['the selector of a text at its end', 'A proxy\ufe0e'],
    ['a no-break blank for a blank', 'A\u00a0proxy'],
    ['two blanks inside', 'A  proxy'],
  ])('refuses as said twice an option that a person reads as another: it differs by %s', (_what, again) => {
    expect(refusal([{ op: 'setDecision', title: TITLE, considered: ['A proxy', again] }])).toBe('ops[0] (setDecision): "considered[1]" says the option "A proxy" a second time: each option is said once.')
  })

  it.each([
    ['a joiner alone', '\u200d'],
    ['a non-joiner alone', '\u200c'],
    ['the selector of an emoji alone', '\ufe0f'],
    ['the selector of a text alone', '\ufe0e'],
    ['a joiner, a blank and a selector', '\u200d \ufe0f'],
  ])('refuses an option that reads as nothing (%s) in a sentence of its own, also where two such are sent', (_what, nothing) => {
    const said = 'ops[0] (setDecision): "considered[1]" reads as nothing (a joiner or a selector alone): say the option in words.'
    expect(refusal([{ op: 'setDecision', title: TITLE, considered: ['A proxy', nothing] }])).toBe(said)
    expect(refusal([{ op: 'setDecision', title: TITLE, considered: ['A proxy', nothing, nothing] }])).toBe(said)
  })

  it('refuses as said twice an accent that is written as one letter and as a letter with its mark', () => {
    expect(refusal([{ op: 'setDecision', title: TITLE, considered: ['Caf\u00e9', 'Cafe\u0301'] }])).toBe('ops[0] (setDecision): "considered[1]" says the option "Caf\u00e9" a second time: each option is said once.')
  })

  it.each([
    ['a letter of another script that looks the same', '\u0410 proxy'],
    ['a capital', 'a proxy'],
    ['a full stop', 'A proxy.'],
  ])('keeps as two the options that differ by %s, and keeps an option\'s own joiner as it was written', (_what, other) => {
    const { doc } = after({ op: 'setDecision', title: TITLE, considered: ['A proxy', other, 'A sidecar\u200d'] })
    expect(table(doc)?.records[0].considered).toEqual([{ what: 'A proxy' }, { what: other }, { what: 'A sidecar\u200d' }])
  })

  it('refuses "replacedBy" that names the decision itself, by its tag and by its id', () => {
    for (const itself of ['D1', 'dec1']) {
      expect(refusal([WRITTEN, { op: 'setDecision', decision: 'D1', state: 'replaced', replacedBy: itself }])).toBe('ops[1] (setDecision): "replacedBy" names the decision itself: a decision is replaced by another one.')
    }
  })

  it('gives a new record an id that no record of the file has', () => {
    const doc = fileWith({ records: [{ id: 'dec2', number: 1, title: 'From a file', state: 'decided', about: [] }] })
    expect(applyOps(doc, [{ op: 'setDecision', title: 'New' }]).results).toEqual([{ op: 'setDecision', id: 'dec2_2', created: true, say: 'D2 "New" is recorded.' }])
  })

  it('says a name in the outline\'s block in quotation marks that it cannot close', () => {
    const { doc } = after({ op: 'addShape', id: 'odd', label: 'Gate "A" \\ B' }, { op: 'setDecision', title: TITLE, shapes: ['odd'] })
    expect(describeDocument(doc)).toContain(`  D1 decided "${TITLE}", about odd "Gate \\"A\\" \\\\ B"\n`)
  })

  it('says the title in the answer as the house says a value: cut, and its quotation marks escaped', () => {
    const title = `"Quoted" ${'x'.repeat(100)}`
    const { results } = after({ op: 'setDecision', title })
    expect(results).toEqual([{ op: 'setDecision', id: 'dec1', created: true, say: `D1 ${show(title)} is recorded.` }])
    expect(show(title)).toContain('\\"Quoted\\"')
    expect(show(title).length).toBeLessThan(title.length)
  })

  it('removeDecision takes no "diagram"', () => {
    expect(refusal([WRITTEN, { op: 'removeDecision', decision: 'D1', diagram: 'g1' }])).toBe('ops[1] (removeDecision): decisions belong to the whole document, not to one sub-diagram: remove "diagram".')
  })
})

describe('a batch of operations lets a decision follow what it is about', () => {
  /** The outline's line of the first decision, from "about" on. */
  const about = (doc: ArchDocument): string => describeDocument(doc).split('\n').find((line) => line.startsWith('  D1 '))!.split(', about ')[1]
  const decided = (...ops: Op[]): ArchDocument => after({ op: 'addShape', id: 'cache', label: 'Cache' }, ...ops).doc

  it('into the diagram of a wrap, in the batch that records the decision and in a later one', () => {
    const wrap: Op = { op: 'wrapShapes', shapes: ['gateway', 'cache'], label: 'Front' }
    expect(about(decided({ op: 'setDecision', title: TITLE, shapes: ['LLM gateway'] }, wrap))).toBe('gateway "LLM gateway" in g2')
    expect(about(applyOps(decided({ op: 'setDecision', title: TITLE, shapes: ['LLM gateway'] }), [wrap]).doc)).toBe('gateway "LLM gateway" in g2')
  })

  it('into the diagram of a wrap where one batch adds the shape, records the decision and wraps', () => {
    const { doc } = applyOps(createDocument('Drawing'), [{ op: 'addShape', id: 'a', label: 'A' }, { op: 'addShape', id: 'b', label: 'B' }, { op: 'setDecision', title: TITLE, shapes: ['a'] }, { op: 'wrapShapes', shapes: ['a', 'b'], label: 'Both' }])
    expect(about(doc)).toBe('a "A" in g1')
  })

  it('out of the diagram of a shape that is unwrapped', () => {
    const inside = decided({ op: 'setDecision', title: TITLE, shapes: ['Worker'], diagram: 'g1' })
    expect(about(inside)).toBe('worker "Worker" in g1')
    expect(about(applyOps(inside, [{ op: 'unwrapShape', shape: 'queue' }]).doc)).toBe('worker "Worker"')
  })

  it('by the name that its shape has: a shape that is renamed and later removed is said by the name it had last', () => {
    const renamed = applyOps(decided({ op: 'setDecision', title: TITLE, shapes: ['Cache'] }), [{ op: 'updateShape', shape: 'cache', label: 'Answer cache' }]).doc
    expect(about(applyOps(renamed, [{ op: 'removeShape', shapes: ['cache'] }]).doc)).toBe('cache "Answer cache" (a shape that is no longer in the drawing)')
  })

  it('and leaves the records as they are where nothing that a decision is about moved or was renamed', () => {
    const one = decided(WRITTEN)
    const { doc, results, warnings } = applyOps(one, [{ op: 'updateShape', shape: 'cache', position: { x: 900, z: 300 } }])
    expect(table(doc)).toEqual(table(one))
    expect([results.map((result) => result.op), warnings]).toEqual([['updateShape'], []])
  })
})

describe('the outline\'s block of decisions keeps its lines short', () => {
  it('says a long name cut as a sentence cuts a name, with its id before it, and the title whole', () => {
    const long = `Gateway ${'x'.repeat(120)}`
    const title = `Every model ${'y'.repeat(128)}`
    const { doc } = after({ op: 'addShape', id: 'long', label: long }, { op: 'setDecision', title, shapes: ['long', 'LLM gateway'] })
    expect(describeDocument(doc)).toContain(`  D1 decided "${title}", about long "${long.slice(0, 48)}…", gateway "LLM gateway"\n`)
  })
})

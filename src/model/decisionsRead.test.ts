import { describe, expect, it } from 'vitest'
import { DECISION_LIMITS, HIGHEST_NUMBER, addDecision, changeDecision, decisionTable, removeDecision } from './decisions'
import { about, drawing, fields } from './decisions.testkit'
import { readDecisionFields, readDecisions } from './decisionsRead'
import { parseDocument, serializeDocument } from './validate'

const long = (n: number): string => 'x'.repeat(n)

describe('reading what is said of one decision', () => {
  it('a title alone is a decision, "decided" unless it says otherwise', () => {
    expect(readDecisionFields({ title: '  One gateway  ' })).toEqual({ fields: { title: 'One gateway', state: 'decided', about: [] }, cuts: [], notes: [] })
    expect(readDecisionFields({ title: 'x', state: 'proposed' }).fields?.state).toBe('proposed')
  })

  it('no title is no decision, and says so', () => {
    expect(readDecisionFields({ why: 'because' })).toMatchObject({ fields: null, notes: ['A decision needs "What was decided".'] })
    expect(readDecisionFields('words').fields).toBeNull()
  })

  it('keeps the line breaks of why, what follows and a "why not"; a title is one line', () => {
    const { fields: read } = readDecisionFields({ title: 'One\ngateway', why: 'First.\nSecond.', follows: 'A\nB', considered: [{ what: 'Direct\ncalls', why: 'No\nkeys' }, 'A sidecar'] })
    expect(read).toMatchObject({ title: 'One gateway', why: 'First.\nSecond.', follows: 'A\nB', considered: [{ what: 'Direct calls', why: 'No\nkeys' }, { what: 'A sidecar' }] })
  })

  it('reads a separator of lines or of paragraphs as a line break: a blank in the title, in who, in an option and in a kept name, a line break in why, what follows and a why not', () => {
    const { fields: read, cuts, notes } = readDecisionFields({
      title: 'One\u2028gateway',
      by: 'The\u2029team',
      why: 'First.\u2028Second.\u2029Third.',
      follows: 'A\u2028B',
      considered: [{ what: 'Direct\u2028calls', why: 'No\u2029keys' }],
      about: [{ node: 'a', name: 'Model\u2029gateway' }],
    })
    expect(read).toEqual({ title: 'One gateway', state: 'decided', about: [{ node: 'a', name: 'Model gateway' }], why: 'First.\nSecond.\nThird.', considered: [{ what: 'Direct calls', why: 'No\nkeys' }], follows: 'A\nB', by: 'The team' })
    expect([cuts, notes]).toEqual([[], []])
  })

  it.each([
    ['title', { title: long(141) }, '"What was decided" has 140 characters at most; this has 141.'],
    ['why', { title: 't', why: long(1201) }, '"Why" has 1,200 characters at most; this has 1,201.'],
    ['follows', { title: 't', follows: long(1201) }, '"What follows" has 1,200 characters at most; this has 1,201.'],
    ['considered', { title: 't', considered: Array.from({ length: 9 }, (_, n) => `option ${n}`) }, '"What else was considered" has 8 entries at most; this has 9.'],
    ['what', { title: 't', considered: [long(141)] }, '"What else was considered" has 140 characters at most; this has 141.'],
    ['why not', { title: 't', considered: [{ what: 'w', why: long(401) }] }, '"What else was considered, why not" has 400 characters at most; this has 401.'],
    ['about', { title: 't', about: Array.from({ length: 25 }, (_, n) => ({ node: `n${n}`, name: 'N' })) }, '"About" has 24 entries at most; this has 25.'],
    ['by', { title: 't', by: long(81) }, '"Decided by" has 80 characters at most; this has 81.'],
  ])('past the limit of %s it says what is there, and shortens', (_part, raw, sentence) => {
    const { fields: read, cuts } = readDecisionFields(raw)
    expect(cuts).toEqual([sentence])
    expect(read).not.toBeNull()
    expect(readDecisionFields(read).cuts).toEqual([])
  })

  it('shortens by whole letters: a part and a kept name of 139 letters and an emoji keep the 139 letters, with no half of a pair', () => {
    const long139 = `${'n'.repeat(139)}\u{1f600}`
    const { fields: read, cuts } = readDecisionFields({ title: long139, considered: [long139], about: [{ node: 'a', name: long139 }] })
    expect(read).toMatchObject({ title: 'n'.repeat(139), considered: [{ what: 'n'.repeat(139) }], about: [{ node: 'a', name: 'n'.repeat(139) }] })
    expect(cuts).toEqual(['"What was decided" has 140 characters at most; this has 141.', '"What else was considered" has 140 characters at most; this has 141.'])
  })

  it('a "why not" with no option is left out, and says so', () => {
    const { fields: read, notes } = readDecisionFields({ title: 't', considered: [{ why: 'Only a why not' }, { what: '' }] })
    expect(read?.considered).toBeUndefined()
    expect(notes).toEqual(['A "why not" needs the option it is about ("What else was considered").'])
  })

  it('what is at the limit is kept whole and nothing is said', () => {
    const raw = { title: long(DECISION_LIMITS.title), why: long(DECISION_LIMITS.why), by: long(DECISION_LIMITS.by) }
    expect(readDecisionFields(raw)).toMatchObject({ fields: raw, cuts: [], notes: [] })
  })

  it('a day is a real day written 2026-11-27; anything else is left out with a note', () => {
    expect(readDecisionFields({ title: 't', on: '2026-11-27' }).fields?.on).toBe('2026-11-27')
    for (const on of ['27 November', '2026-02-30', 5]) expect(readDecisionFields({ title: 't', on })).toMatchObject({ fields: { title: 't' }, notes: [expect.stringContaining('"On" is a day')] })
  })

  it('an entry of about names a shape or a connector, once; one that names neither is left out with a note', () => {
    const { fields: read, notes } = readDecisionFields({ title: 't', about: [{ node: 'a', name: 'A' }, { node: 'a', name: 'again' }, { edge: 'e', diagram: 'g', name: 'E' }, { name: 'nothing' }, { node: 'a', edge: 'e' }] })
    expect(read?.about).toEqual([{ node: 'a', name: 'A' }, { edge: 'e', diagram: 'g', name: 'E' }])
    expect(notes).toHaveLength(2)
  })

  it('a state that is none of the three is read as "proposed", with a note', () => {
    expect(readDecisionFields({ title: 't', state: 'accepted' })).toMatchObject({ fields: { state: 'proposed' }, notes: [expect.stringContaining('"State"')] })
  })
})

describe('the table of a file', () => {
  const warnings = (value: unknown): string[] => {
    const said: string[] = []
    readDecisions(value, (note) => said.push(note))
    return said
  }

  it('no table is no table; a table that never gave a number is none', () => {
    expect(readDecisions(undefined, () => undefined)).toBeUndefined()
    expect(readDecisions({ given: 0, records: [] }, () => undefined)).toBeUndefined()
    expect(warnings('words')).toEqual(['"decisions" was not an object; ignored.'])
  })

  it('an empty table that gave numbers is kept: the next record takes a new one', () => {
    expect(readDecisions({ given: 3, records: [] }, () => undefined)).toEqual({ given: 3, records: [] })
  })

  it('the highest number given is never under the highest number of a record, and the records stand in the order of their numbers', () => {
    const read = readDecisions({ given: 1, records: [{ id: 'k5', number: 5, title: 'Five' }, { id: 'k2', number: 2, title: 'Two' }] }, () => undefined)
    expect(read).toMatchObject({ given: 5, records: [{ number: 2 }, { number: 5 }] })
  })

  it('holds a record\'s number and the highest number given to fifteen digits: a record past it is left out, a table\'s word past it is not taken, and each is said', () => {
    const said: string[] = []
    const table = { given: 9_007_199_254_740_991, records: [{ id: 'k1', number: HIGHEST_NUMBER, title: 'The last' }, { id: 'k2', number: HIGHEST_NUMBER + 1, title: 'Past it' }] }
    const read = readDecisions(table, (note) => said.push(note))
    expect(read?.given).toBe(HIGHEST_NUMBER)
    expect(read?.records.map((record) => record.id)).toEqual(['k1'])
    expect(said).toEqual([
      'Left out 1 decision whose number is past the highest that a decision can have (D999999999999999).',
      'The highest number given to a decision ("given") was not a number that a decision can have: it was read as D999999999999999, the highest number of a decision that was read.',
    ])
  })

  it('a decision added to a file whose table gave the last number is not written, so the next opening leaves nothing of a person\'s out', () => {
    const raw = JSON.parse(serializeDocument(drawing())) as Record<string, unknown>
    raw.decisions = { given: HIGHEST_NUMBER, records: [] }
    const doc = structuredClone(parseDocument(raw).doc)
    expect(addDecision(doc, 'dec_person', fields('A decision that a person records in the dialog'))).toBeUndefined()
    const again = parseDocument(serializeDocument(doc))
    expect(again.warnings).toEqual([])
    expect(decisionTable(again.doc)).toEqual({ given: HIGHEST_NUMBER, records: [] })
  })

  it('says a record whose number is past the highest as that, apart from the records with no title, id or number of their own', () => {
    const past = [{ id: 'k2', number: HIGHEST_NUMBER + 1, title: 'Past it' }, { id: 'k3', number: Number.MAX_SAFE_INTEGER + 2, title: 'Far past it' }, { id: 'k4', number: 1e300, title: 'Further' }]
    expect(warnings({ given: 1, records: [{ id: 'k1', number: 1, title: 'Kept' }, past[0]] })).toEqual(['Left out 1 decision whose number is past the highest that a decision can have (D999999999999999).'])
    expect(warnings({ given: 1, records: [{ id: 'k1', number: 1, title: 'Kept' }, ...past, { id: 'k5', number: 3.5, title: 'No whole number' }, { number: HIGHEST_NUMBER + 1, title: 'No id' }] })).toEqual([
      'Left out 2 decisions that had no title, id or number of its own.',
      'Left out 3 decisions whose numbers are past the highest that a decision can have (D999999999999999).',
    ])
  })

  it.each([
    ['past the highest', HIGHEST_NUMBER + 1],
    ['far past it', 1e300],
    ['words', '7'],
    ['no whole number', 3.5],
    ['under nothing', -4],
  ])('says a table\'s word of the highest number given that is no such number (%s), and takes the highest number of a decision that it read', (_what, given) => {
    const said: string[] = []
    expect(readDecisions({ given, records: [{ id: 'k5', number: 5, title: 'Five' }] }, (note) => said.push(note))?.given).toBe(5)
    expect(said).toEqual(['The highest number given to a decision ("given") was not a number that a decision can have: it was read as D5, the highest number of a decision that was read.'])
    expect(warnings({ given, records: [] })).toEqual(['The highest number given to a decision ("given") was not a number that a decision can have: it was read as none given.'])
  })

  it('says nothing of a table that says no highest number, none given, or one under a record\'s: the highest number of a record is taken', () => {
    for (const table of [{ records: [{ id: 'k5', number: 5, title: 'Five' }] }, { given: 0, records: [{ id: 'k5', number: 5, title: 'Five' }] }, { given: 1, records: [{ id: 'k5', number: 5, title: 'Five' }] }]) {
      const said: string[] = []
      expect(readDecisions(table, (note) => said.push(note))?.given).toBe(5)
      expect(said).toEqual([])
    }
  })

  it('says ONE warning for everything that was shortened, and one for the records left out', () => {
    const said = warnings({ given: 4, records: [{ id: 'k1', number: 1, title: long(150), why: long(1300) }, { id: 'k2', number: 2 }, { id: 'k1', number: 3, title: 'same id' }, { id: 'k4', number: 1, title: 'same number' }] })
    expect(said).toEqual(['Left out 3 decisions that had no title, id or number of its own.', 'Shortened 2 parts of the decisions that were longer than a decision keeps.'])
  })

  it('"replaced by" that names no record of the file is left out', () => {
    const read = readDecisions({ given: 2, records: [{ id: 'k1', number: 1, title: 'Old', state: 'replaced', replacedBy: 'k2' }, { id: 'k2', number: 2, title: 'New' }, { id: 'k3', number: 3, title: 'Lost', state: 'replaced', replacedBy: 'nobody' }] }, () => undefined)
    expect(read?.records.map((record) => record.replacedBy)).toEqual(['k2', undefined, undefined])
  })

  it(`keeps ${DECISION_LIMITS.records} records and says how many were left out`, () => {
    const records = Array.from({ length: DECISION_LIMITS.records + 2 }, (_, n) => ({ id: `k${n}`, number: n + 1, title: `Decision ${n + 1}` }))
    const said: string[] = []
    const read = readDecisions({ given: records.length, records }, (note) => said.push(note))
    expect(read?.records).toHaveLength(DECISION_LIMITS.records)
    expect(read?.given).toBe(DECISION_LIMITS.records + 2)
    expect(said).toEqual(['A drawing holds 200 decisions at most: the 2 with the highest numbers were left out.'])
  })
})

describe('a drawing with decisions as a file', () => {
  const full = () => {
    const doc = structuredClone(drawing())
    addDecision(doc, 'k1', fields('Direct calls', { why: 'It was\nquick.', about: [about(doc, { node: 'b' })] }))
    addDecision(doc, 'k2', fields('# a | <b>', { state: 'proposed', considered: [{ what: 'A sidecar', why: 'One more thing to run' }], follows: 'Configs change', about: [about(doc, { node: 'a' }), about(doc, { edge: 'ab' })], by: 'the room', on: '2026-11-27' }))
    changeDecision(doc, 'k1', { ...doc.decisions!.records[0], state: 'replaced', replacedBy: 'k2' })
    return doc
  }

  it('is read back as it was written, with nothing repaired and nothing said', () => {
    const doc = full()
    const read = parseDocument(serializeDocument(doc))
    expect(read.repairs).toBe(0)
    expect(read.warnings).toEqual([])
    expect(decisionTable(read.doc)).toEqual(decisionTable(doc))
    expect(serializeDocument(read.doc)).toBe(serializeDocument(doc))
  })

  it('a drawing that never had a decision is written with no such field', () => {
    expect(serializeDocument(drawing())).not.toContain('decisions')
  })

  it('with every record removed the file holds the empty table, and the record added after it is read takes the next number', () => {
    const doc = full()
    removeDecision(doc, 'k1')
    removeDecision(doc, 'k2')
    const text = serializeDocument(doc)
    expect(JSON.parse(text).decisions).toEqual({ given: 2, records: [] })
    const read = structuredClone(parseDocument(text).doc)
    expect(addDecision(read, 'k3', fields('Next'))?.number).toBe(3)
  })
})

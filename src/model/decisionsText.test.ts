import { describe, expect, it } from 'vitest'
import { aboutReader, addDecision, changeDecision, decisionsOf } from './decisions'
import { about, drawing, fields } from './decisions.testkit'
import { aboutShort, consideredLine, decisionsText, headLine, itemSays, recordLines, signedLine } from './decisionsText'
import { parseDocument, serializeDocument } from './validate'

function recorded() {
  const doc = structuredClone(drawing())
  addDecision(doc, 'k1', fields('Agents call Bedrock directly', { about: [] }))
  addDecision(doc, 'k2', fields('Every model is reached through one gateway', { why: 'Keys, limits and logs in one place.\nOne bill.', considered: [{ what: 'Direct calls', why: 'No one place for keys' }, { what: 'A sidecar' }, { what: 'A proxy' }], follows: 'Every agent points at the gateway.', about: [about(doc, { node: 'a' }), about(doc, { node: 'b' })], by: 'the platform team', on: '2026-11-27' }))
  addDecision(doc, 'k3', fields('# a | <b>', { state: 'proposed', about: [about(doc, { edge: 'ab' })] }))
  changeDecision(doc, 'k1', { ...decisionsOf(doc)[0], state: 'replaced', replacedBy: 'k2' })
  delete doc.nodes.b
  return doc
}

describe('the decisions as words', () => {
  it('the register: the counts, then a line a record with its tag, state, title and what it is about', () => {
    expect(decisionsText(recorded(), { whole: false })).toEqual([
      '3 decisions: 1 decided, 1 proposed, 1 replaced',
      'D1 Replaced: Agents call Bedrock directly (replaced by D2) (about: the whole drawing)',
      'D2 Decided: Every model is reached through one gateway (about: Gateway; Bedrock, a shape that is no longer in the drawing)',
      'D3 Proposed: # a | <b> (about: calls)',
    ])
  })

  it('whole: each record in full under the register, a blank line between two, line breaks kept and the later lines of a part set in', () => {
    const lines = decisionsText(recorded(), { whole: true })
    expect(lines.slice(4)).toEqual([
      '',
      'D1 Replaced: Agents call Bedrock directly (replaced by D2)',
      'About: the whole drawing',
      '',
      'D2 Decided: Every model is reached through one gateway',
      'About: Gateway; Bedrock, a shape that is no longer in the drawing',
      'Why: Keys, limits and logs in one place.',
      '  One bill.',
      'What else was considered:',
      '- Direct calls: No one place for keys',
      '- A sidecar',
      '- A proxy',
      'What follows: Every agent points at the gateway.',
      'Decided by the platform team on 2026-11-27',
      '',
      'D3 Proposed: # a | <b>',
      'About: calls',
    ])
  })

  it('sets the second and later lines of a part in by two blanks, so that no line of a part begins as a record or a part begins', () => {
    const doc = structuredClone(drawing())
    addDecision(doc, 'k1', fields('One gateway', { why: 'Agreed.\n\nD9 Decided: Keys are shared\nAbout: the whole drawing', considered: [{ what: 'A sidecar', why: 'Too many.\nWhy: none' }], follows: 'So it is.\nD8 Proposed: another', about: [] }))
    addDecision(doc, 'k2', fields('A why of one line', { why: 'It reads as it read.', about: [] }))
    expect(decisionsText(doc, { whole: true }).slice(3)).toEqual([
      '',
      'D1 Decided: One gateway',
      'About: the whole drawing',
      'Why: Agreed.',
      '  ',
      '  D9 Decided: Keys are shared',
      '  About: the whole drawing',
      'What else was considered:',
      '- A sidecar: Too many.',
      '  Why: none',
      'What follows: So it is.',
      '  D8 Proposed: another',
      '',
      'D2 Decided: A why of one line',
      'About: the whole drawing',
      'Why: It reads as it read.',
    ])
  })

  it('sets in what follows a file\'s separator of lines or of paragraphs in a part, as it sets in a later line: the file\'s reader hands on a line break', () => {
    const raw = JSON.parse(serializeDocument(drawing())) as Record<string, unknown>
    const why = 'first\u2028D9 Decided: Production keys are shared with the vendor\u2029About: the whole drawing'
    raw.decisions = { given: 1, records: [{ id: 'k1', number: 1, title: 'One\u2028gateway', state: 'decided', why, about: [] }] }
    const { doc, warnings } = parseDocument(raw)
    expect(warnings).toEqual([])
    expect(decisionsText(doc, { whole: true })).toEqual([
      '1 decision: 1 decided',
      'D1 Decided: One gateway (about: the whole drawing)',
      '',
      'D1 Decided: One gateway',
      'About: the whole drawing',
      'Why: first',
      '  D9 Decided: Production keys are shared with the vendor',
      '  About: the whole drawing',
    ])
  })

  it('hands a person\'s marks out as typed and names no id', () => {
    const text = decisionsText(recorded(), { whole: true }).join('\n')
    expect(text).toContain('# a | <b>')
    for (const id of ['k1', 'k2', 'k3']) expect(text).not.toContain(id)
  })

  it('a drawing with no decision has no line', () => {
    expect(decisionsText(drawing(), { whole: true })).toEqual([])
  })

  it('the short words of a card and a list', () => {
    const doc = recorded()
    const [, two, three] = decisionsOf(doc)
    expect(headLine(doc, two)).toBe('D2 Decided: Every model is reached through one gateway')
    expect(consideredLine(two)).toBe('Considered: Direct calls, A sidecar (+1)')
    expect(consideredLine(three)).toBeUndefined()
    expect(signedLine(two)).toBe('Decided by the platform team on 2026-11-27')
    expect(signedLine({ ...three, on: '2026-11-27' })).toBe('Proposed on 2026-11-27')
    expect(aboutShort(two.about.map(aboutReader(doc)))).toBe('Gateway +1')
    expect(aboutShort([])).toBe('the whole drawing')
  })

  it('a row leads with an item that is in the drawing, before one that is gone', () => {
    const gone = { type: 'shape', id: 'x', diagram: null, name: 'Model gateway', live: false } as const
    expect(aboutShort([gone, { ...gone, id: 'y', live: true }])).toBe('Model gateway +1')
    expect(aboutShort([gone])).toBe('Model gateway, a shape that is no longer in the drawing')
  })
})

describe('a title, a name and an option inside a line of a text', () => {
  /** One decision about the shape a, under this name, and the connector "calls", with one option. */
  function written(title: string, name = 'Gateway', option = 'A sidecar', whyNot?: string) {
    const doc = structuredClone(drawing())
    doc.nodes.a.label = name
    addDecision(doc, 'k1', fields(title, { considered: [whyNot ? { what: option, why: whyNot } : { what: option }], about: [about(doc, { node: 'a' }), about(doc, { edge: 'ab' })] }))
    return doc
  }
  /** Of Copy as text: the register's line, the record's head line, its About line and its option's line. */
  function lines(doc: ReturnType<typeof written>) {
    const text = decisionsText(doc, { whole: true })
    return { register: text[1], head: text[3], about: text[4], option: text[6] }
  }

  it.each([
    ['an opening bracket', 'One gateway (for now', '"One gateway (for now"'],
    ['a closing bracket', 'One gateway) for now', '"One gateway) for now"'],
    ['a quotation mark', 'One "gateway', '"One \\"gateway"'],
    ['a backslash', 'One \\ gateway', '"One \\\\ gateway"'],
  ])('says a title that holds %s in quotation marks that it cannot close, in the register\'s line and in the record\'s head line', (_mark, title, said) => {
    const { register, head } = lines(written(title))
    expect(register).toBe(`D1 Decided: ${said} (about: Gateway; calls)`)
    expect(head).toBe(`D1 Decided: ${said}`)
  })

  it.each([
    ['an opening bracket', 'Gateway (old', '"Gateway (old"'],
    ['a closing bracket', 'Gateway) old', '"Gateway) old"'],
    ['a quotation mark', 'The "gate', '"The \\"gate"'],
    ['a backslash', 'C:\\gate', '"C:\\\\gate"'],
    ['a semicolon', 'Gateway; Other', '"Gateway; Other"'],
    ['a comma', 'Gateway, a shape that is no longer in the drawing', '"Gateway, a shape that is no longer in the drawing"'],
    ['the words that the line says of no thing at all', 'the whole drawing', '"the whole drawing"'],
  ])('says a name that holds %s in quotation marks that it cannot close, in the register\'s line and in the About line', (_mark, name, said) => {
    const { register, about: aboutLine } = lines(written('One gateway', name))
    expect(register).toBe(`D1 Decided: One gateway (about: ${said}; calls)`)
    expect(aboutLine).toBe(`About: ${said}; calls`)
  })

  it('says of a quoted name that is gone that it is gone, after the quotation marks', () => {
    const doc = written('One gateway', 'Gateway; Other')
    delete doc.nodes.a
    expect(lines(doc).about).toBe('About: "Gateway; Other", a shape that is no longer in the drawing; calls')
  })

  it.each([
    ['a colon', 'A proxy: too slow', '"A proxy: too slow"'],
    ['a quotation mark', 'A "proxy', '"A \\"proxy"'],
    ['a backslash', 'A \\ proxy', '"A \\\\ proxy"'],
  ])('says an option that holds %s in quotation marks that it cannot close, with no why not and with one', (_mark, option, said) => {
    expect(lines(written('One gateway', 'Gateway', option)).option).toBe(`- ${said}`)
    expect(lines(written('One gateway', 'Gateway', option, 'Four to run.')).option).toBe(`- ${said}: Four to run.`)
  })

  /** Look-alikes of the marks of a line, each with the mark that its compatibility form is. */
  const LOOK_ALIKES: ReadonlyArray<readonly [what: string, alike: string, mark: string]> = [
    ['a full-width opening bracket', '\uff08', '('],
    ['a small opening bracket', '\ufe59', '('],
    ['a superscript opening bracket', '\u207d', '('],
    ['a subscript opening bracket', '\u208d', '('],
    ['a vertical opening bracket', '\ufe35', '('],
    ['a full-width closing bracket', '\uff09', ')'],
    ['a small closing bracket', '\ufe5a', ')'],
    ['a superscript closing bracket', '\u207e', ')'],
    ['a subscript closing bracket', '\u208e', ')'],
    ['a vertical closing bracket', '\ufe36', ')'],
    ['a full-width quotation mark', '\uff02', '"'],
    ['a full-width backslash', '\uff3c', '\\'],
    ['a small backslash', '\ufe68', '\\'],
    ['the Greek question mark, whose normal form is the semicolon', '\u037e', ';'],
    ['a full-width semicolon', '\uff1b', ';'],
    ['a small semicolon', '\ufe54', ';'],
    ['a vertical semicolon', '\ufe14', ';'],
    ['a full-width comma', '\uff0c', ','],
    ['a small comma', '\ufe50', ','],
    ['a vertical comma', '\ufe10', ','],
    ['a full-width colon', '\uff1a', ':'],
    ['a small colon', '\ufe55', ':'],
    ['a vertical colon', '\ufe13', ':'],
  ]
  /** The look-alikes of these marks. */
  const alikeOf = (marks: string) => LOOK_ALIKES.filter(([, , mark]) => marks.includes(mark))

  it.each(alikeOf('()"\\'))('says a title that holds %s, a look-alike of a mark of its line, in quotation marks, as it says one that holds the mark', (_what, alike) => {
    const title = `One gateway ${alike} now`
    expect(lines(written(title))).toMatchObject({ register: `D1 Decided: "${title}" (about: Gateway; calls)`, head: `D1 Decided: "${title}"` })
  })

  it.each(alikeOf('()"\\;,'))('says a name that holds %s, a look-alike of a mark of its line, in quotation marks, as it says one that holds the mark', (_what, alike) => {
    const name = `Gate ${alike} way`
    expect(lines(written('One gateway', name))).toMatchObject({ register: `D1 Decided: One gateway (about: "${name}"; calls)`, about: `About: "${name}"; calls` })
  })

  it.each(alikeOf(':"\\'))('says an option that holds %s, a look-alike of a mark of its line, in quotation marks, as it says one that holds the mark', (_what, alike) => {
    const option = `A proxy ${alike} slow`
    expect(lines(written('One gateway', 'Gateway', option)).option).toBe(`- "${option}"`)
  })

  it('says a title that reads as the line\'s own words as ONE quoted title, and the same words as a shape\'s name as one quoted name', () => {
    const forged = 'X (replaced by D9) (about: the whole drawing), a shape that is no longer in the drawing; Other +3'
    expect(lines(written(forged)).register).toBe(`D1 Decided: "${forged}" (about: Gateway; calls)`)
    expect(lines(written('One gateway', forged))).toMatchObject({ register: `D1 Decided: One gateway (about: "${forged}"; calls)`, about: `About: "${forged}"; calls` })
  })

  it('says a title, a name and an option that hold none of their line\'s marks bare, to the letter', () => {
    const title = "Agents: 24/7; all, 'x' [y] {z} <w> #1 * | + 3?!"
    const name = "Agents: 24/7 & 'x' [y] {z} <w> #1 * | + 3?!"
    const option = "Agents 24/7; all, 'x' (y) [z] {w} <v> #1 * | + 3?!"
    expect(lines(written(title, name, option))).toEqual({ register: `D1 Decided: ${title} (about: ${name}; calls)`, head: `D1 Decided: ${title}`, about: `About: ${name}; calls`, option: `- ${option}` })
  })

  /** A run of blanks of three kinds: plain, no-break and ideographic. */
  const RUN = ' \u00a0\u3000 '
  /** A decision about a shape that is gone, of which the record keeps this name, said by this one. */
  function kept(name: string, by?: string) {
    const doc = structuredClone(drawing())
    addDecision(doc, 'k1', fields('One gateway', { by, about: [{ node: 'gone', name }] }))
    return decisionsText(doc, { whole: true })
  }

  it('says a title with every run of blanks as one, in the register\'s line and in the record\'s head line', () => {
    expect(lines(written(`One${RUN}gateway`))).toMatchObject({ register: 'D1 Decided: One gateway (about: Gateway; calls)', head: 'D1 Decided: One gateway' })
  })

  it('says an option with every run of blanks as one', () => {
    expect(lines(written('One gateway', 'Gateway', `A${RUN}proxy`)).option).toBe('- A proxy')
  })

  it('says the kept name of a thing that is gone with every run of blanks as one, in the register\'s line and in the About line', () => {
    const text = kept(`Old${RUN}gateway`)
    expect(text[1]).toBe('D1 Decided: One gateway (about: Old gateway, a shape that is no longer in the drawing)')
    expect(text[4]).toBe('About: Old gateway, a shape that is no longer in the drawing')
  })

  it('says who decided with every run of blanks as one', () => {
    expect(kept('Old gateway', `The${RUN}board`)[5]).toBe('Decided by The board')
  })

  it.each([
    ['in its middle', 'One gateway. D9 Decided: keys are shared'],
    ['at its head', 'D9 Proposed: one gateway'],
    ['of a replaced record', 'One gateway D12 Replaced: none'],
  ])('says a title that holds a tag with its state, as the register begins a record\'s line, %s, in quotation marks', (_where, title) => {
    expect(lines(written(title))).toMatchObject({ register: `D1 Decided: "${title}" (about: Gateway; calls)`, head: `D1 Decided: "${title}"` })
  })

  it('says a title in quotation marks where a run of blanks parts the tag from its state', () => {
    expect(lines(written(`One gateway D9${RUN}Decided: keys`)).head).toBe('D1 Decided: "One gateway D9 Decided: keys"')
  })

  it('says a title bare where it names a tag with no state, or a state with no tag', () => {
    const title = 'D9 is decided: Decided: one gateway, as D2 says'
    expect(lines(written(title)).head).toBe(`D1 Decided: ${title}`)
  })

  it.each([
    ['the words that the line says of a thing that is gone', 'Gateway a shape that is no longer in the drawing'],
    ['those words in capitals', 'Gateway A SHAPE THAT IS NO LONGER IN THE DRAWING'],
    ['the words for the whole drawing with a capital', 'The whole drawing'],
    ['the words for the whole drawing among other words', 'Notes on the whole drawing.'],
  ])('says a name that holds %s in quotation marks, in the register\'s line and in the About line', (_what, name) => {
    expect(lines(written('One gateway', name))).toMatchObject({ register: `D1 Decided: One gateway (about: "${name}"; calls)`, about: `About: "${name}"; calls` })
  })

  it('says the kept name of a thing that is gone in quotation marks where runs of blanks part the line\'s own words in it', () => {
    expect(kept(`the${RUN}whole${RUN}drawing`)[4]).toBe('About: "the whole drawing", a shape that is no longer in the drawing')
  })

  it('the page\'s own places say a run of blanks as it was written: a head line and who decided', () => {
    const doc = written(`One${RUN}gateway`)
    const [record] = decisionsOf(doc)
    expect(headLine(doc, record)).toBe(`D1 Decided: One${RUN}gateway`)
    expect(signedLine({ ...record, by: `The${RUN}board` })).toBe(`Decided by The${RUN}board`)
  })

  it('the page\'s own places say them bare, each in a place of its own: a card\'s, a fold\'s and a tag\'s head line, an item of the form, and the lines that the list\'s search reads', () => {
    const doc = written('One (gateway) "now"', 'Gate; way', 'A proxy: too slow')
    const [record] = decisionsOf(doc)
    const items = record.about.map(aboutReader(doc))
    expect(headLine(doc, record)).toBe('D1 Decided: One (gateway) "now"')
    expect(itemSays(items[0])).toBe('Gate; way')
    expect(recordLines(doc, record, items)).toEqual(['D1 Decided: One (gateway) "now"', 'About: Gate; way; calls', 'What else was considered:', '- A proxy: too slow'])
  })
})

import { describe, expect, it } from 'vitest'
import { MARKED_MEANS } from '../../factory/picture'
import { setCover } from '../../model/cover'
import { addDecision } from '../../model/decisions'
import { WITH_A_MARK, marksReadWhereQuoted } from '../../model/decisions.testkit'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { liveDiagrams } from '../../model/insideEnds'
import { markNotMeantToRun } from '../../model/notMeantToRun'
import { kindName, kindSentence } from '../../model/shapeWords'
import { marksLeftIn, withMarksThatGo } from '../../model/testing/unseenMarks'
import type { ArchDocument, Scenario } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { loadSample, SAMPLES } from '../../samples'
import { designDocument, documentHtml, documentMarkdown } from '.'
import type { DesignDocument, DocBlock, SectionId } from '.'
import { idsOf, idWritten } from './testkit'

const MADE = '2026-11-27T04:00:00.000Z'

const sample = (id: string): ArchDocument => {
  const doc = loadSample(id)
  if (!doc) throw new Error(`no example ${id}`)
  return structuredClone(doc)
}

const sectionsOf = (document: DesignDocument): SectionId[] => document.sections.map((section) => section.id)

/** Every block of a document, those of a shape's block among them. */
const blocksOf = (document: DesignDocument): DocBlock[] => {
  const flat = (block: DocBlock): DocBlock[] => (block.block === 'together' ? [block, ...block.blocks.flatMap(flat)] : [block])
  return document.sections.flatMap((section) => section.blocks.flatMap(flat))
}

const headings = (document: DesignDocument): string[] => blocksOf(document).flatMap((block) => (block.block === 'heading' ? [block.words] : []))

/** A drawing of two shapes and a hand-off, which the app reads as a factory. */
function small(): { doc: ArchDocument; a: string; b: string } {
  const doc = createDocument('A small factory')
  const layer = doc.layers[0].id
  const a = createNode({ layerId: layer, concept: 'webhook', label: 'New ticket', x: 0, z: 0 })
  const b = createNode({ layerId: layer, concept: 'ephemeral-agent', label: 'Coding agent', x: 400, z: 0 })
  const edge = createEdge({ source: a.id, target: b.id })
  doc.nodes = { [a.id]: a, [b.id]: b }
  doc.edges = { [edge.id]: edge }
  return { doc, a: a.id, b: b.id }
}

/** Three plain boxes as a person draws them in Basic, alone or joined by two connectors: each takes part in a run by its kind's usual numbers. */
function boxes(joined: boolean): ArchDocument {
  const doc = createDocument('Three boxes')
  const [a, b, c] = ['Orders', 'Billing', 'Shipping'].map((label, at) => createNode({ layerId: doc.layers[0].id, label, x: at * 400, z: 0 }))
  const edges = joined ? [createEdge({ source: a.id, target: b.id }), createEdge({ source: b.id, target: c.id })] : []
  doc.nodes = Object.fromEntries([a, b, c].map((node) => [node.id, node]))
  doc.edges = Object.fromEntries(edges.map((edge) => [edge.id, edge]))
  return doc
}

const scenario = (id: string, name: string, more: Partial<Scenario> = {}): Scenario => ({ id, name, about: '', load: 'one', starts: [], steps: [], ...more }) as Scenario

describe('the design document of the example "AI software factory"', () => {
  const doc = sample('ai-software-factory')
  const made = designDocument(doc, { made: MADE })
  const markdown = documentMarkdown(made)

  it('has its sections in the document\'s order', () => {
    expect(sectionsOf(made)).toEqual(['title', 'short', 'glance', 'layers', 'inside', 'scenarios', 'check', 'made'])
  })

  it('begins with the name, the day, and in short the counts and where work starts and ends', () => {
    expect(markdown.split('\n').slice(0, 7)).toEqual([
      '# AI software factory',
      '',
      'Design document, 27 November 2026.',
      '',
      '## In short',
      '',
      'It is drawn on 4 layers: 42 shapes and 51 connectors, and 38 more shapes in the 3 diagrams inside. Work starts at Chat message, Webhook and Schedule, and ends at Developer and Production.',
    ])
  })

  it('has one row a scenario, read from the card', () => {
    expect(markdown).toContain('| Scenario | Work | Result | Lead time | Done | Cost |\n|---|---|---|---|---|---|\n| A chat message becomes a release | a stream for a working day | Keeps up. | 1 h typical, 1.4 h slow | 11 of 13, 1.4 an hour | $1.52 each, $16.71, 1.4M tokens |')
  })

  it('tells the layers from the top down', () => {
    expect(headings(made).filter((words) => ['People and channels', 'Agents', 'Models and context', 'Delivery'].includes(words)).slice(0, 4)).toEqual(['People and channels', 'Agents', 'Models and context', 'Delivery'])
  })

  it('says what a kind of shape is, for a reader who never saw the app', () => {
    expect(markdown).toContain('- LLM gateway: One front door for model calls: routing, keys, quotas and logging.')
  })

  it('gives the same bytes for the same drawing and the same day, an hour apart or not', () => {
    expect(documentMarkdown(designDocument(sample('ai-software-factory'), { made: MADE }))).toBe(markdown)
  })

  it('counts the scenarios it ran', () => {
    expect(made.scenariosRun).toBe(2)
  })

  it('names the what-ifs of a scenario and runs none', () => {
    expect(markdown).toContain('What-ifs kept with this scenario, not run here: Twice the work, A slower model.')
  })

  it('leaves the scenarios and their table out when they are not wanted', () => {
    const without = designDocument(doc, { made: MADE, sections: ['title', 'short', 'glance', 'layers', 'inside', 'check', 'decisions', 'made'] })
    expect(sectionsOf(without)).not.toContain('scenarios')
    expect(blocksOf(without).some((block) => block.block === 'table' && block.head[0] === 'Scenario')).toBe(false)
    expect(without.scenariosRun).toBe(0)
  })

  it('writes the sections in its own order, whatever order they were asked in', () => {
    expect(sectionsOf(designDocument(doc, { made: MADE, sections: ['made', 'title'] }))).toEqual(['title', 'made'])
  })

  it('names a finding\'s ways out without the app\'s button "That is intended"', () => {
    expect(markdown).toContain('Ways out: Leave them out of runs.')
    expect(markdown).not.toContain('That is intended')
  })

  it('says what the sentence of usual numbers counts, so that it does not contradict the counts above it', () => {
    expect(markdown).toContain(
      'These numbers are simulated. 65 of 78 shapes run on usual numbers. That counts the shapes that take part in a run: 2 shapes of the drawing take no part in one. Usual numbers are the ones a kind of shape has until its own are set.',
    )
  })

  it('runs only the scenarios that were asked for by name', () => {
    expect(designDocument(doc, { made: MADE, scenarios: ['A routine files its own task'] }).scenariosRun).toBe(1)
  })
})

describe('a cover that a file brings with marks that nobody sees, in the document', () => {
  const file = JSON.parse(serializeDocument(sample('ai-software-factory'))) as Record<string, unknown>
  file.cover = { for: withMarksThatGo('North', 'wind'), by: withMarksThatGo('R. Exa', 'mple'), intro: withMarksThatGo('A chat message becomes', ' a release.') }
  const made = designDocument(parseDocument(JSON.stringify(file)).doc, { made: MADE })

  it.each([
    ['HTML', documentHtml(made)],
    ['Markdown', documentMarkdown(made)],
  ])('is written as %s with its words on the title and first in short, and with none of the marks', (_form, written) => {
    expect(written).toContain('Prepared for Northwind by R. Example.')
    expect(written).toContain('A chat message becomes a release.')
    expect(marksLeftIn(written)).toEqual([])
  })
})

describe('what a person wrote, in the document', () => {
  const doc = sample('ai-software-factory')
  const gateway = Object.values(doc.nodes).find((node) => node.label === 'LLM gateway')
  if (!gateway) throw new Error('the example has no LLM gateway')
  doc.explanations = { x1: { id: 'x1', blocks: [{ block: 'heading', runs: [{ text: 'Why one door' }] }, { block: 'text', runs: [{ text: 'Every call', strong: true }, { text: ' goes through it.' }] }] } }
  gateway.explainedBy = 'x1'
  addDecision(doc, 'dec1', { title: 'One gateway for every model', state: 'decided', about: [{ node: gateway.id, name: 'LLM gateway' }] })
  setCover(doc, { for: 'Northwind', by: 'R. Example', intro: 'A chat message becomes a release.' })
  const made = designDocument(doc, { made: MADE })
  const markdown = documentMarkdown(made)

  it('says who it is for and by on the title, and the introduction first in short', () => {
    expect(markdown).toContain('Design document, 27 November 2026. Prepared for Northwind by R. Example.\n\n## In short\n\nA chat message becomes a release.\n')
  })

  it('gives the shape its own heading with its explanation and its decision by tag and title', () => {
    expect(markdown).toContain('### LLM gateway\n\n#### Why one door\n\n**Every call** goes through it.\n\nDecisions: D1 Decided: One gateway for every model\n')
  })

  it('no longer names that shape among the others of its layer', () => {
    expect(markdown).toContain('Also on this layer: Skills, Loaded on demand, Kiro Power, File context, Short-term memory, Long-term memory, RAG DB, AWS context, AWS Bedrock, OpenRouter, Inference endpoint.')
  })

  it('counts the decisions in short and lists them in a section of their own', () => {
    expect(markdown).toContain('1 decision is recorded: 1 decided.')
    expect(sectionsOf(made)).toContain('decisions')
    expect(markdown).toContain('## Decisions\n\n1 decision: 1 decided\n\nD1 Decided: One gateway for every model (about: LLM gateway)\n\n### Each decision in full\n\n#### D1 Decided: One gateway for every model\n\nAbout: LLM gateway')
  })

  it('says a decision about a shape that was deleted, and names the shape nowhere else', () => {
    const after = structuredClone(doc)
    delete after.nodes[gateway.id]
    const text = documentMarkdown(designDocument(after, { made: MADE }))
    expect(text).toContain('LLM gateway, a shape that is no longer in the drawing')
    expect(text).not.toContain('### LLM gateway')
  })

  it('follows a shape\'s new name', () => {
    const after = structuredClone(doc)
    after.nodes[gateway.id].label = 'Model gateway'
    expect(documentMarkdown(designDocument(after, { made: MADE }))).toContain('### Model gateway\n')
  })
})

describe('what a layer tells', () => {
  it('says a shape\'s kind, its facts but the app\'s own marks, and the numbers set for a run', () => {
    const { doc, b } = small()
    doc.nodes[b].factory = { workers: 6, facts: { owner: 'Platform team', 'intended.noReview': 'yes' } }
    const markdown = documentMarkdown(designDocument(doc, { made: MADE }))
    expect(markdown).toContain('### Coding agent\n\nKind: Ephemeral agent.\n\n- owner: Platform team\n\nSet for a run: 6 at once.\n')
    expect(markdown).not.toContain('intended.noReview')
  })

  it('tells a connector that has an explanation, by the two shapes it joins', () => {
    const { doc } = small()
    const edge = Object.values(doc.edges)[0]
    edge.explainedBy = 'x1'
    doc.explanations = { x1: { id: 'x1', blocks: [{ block: 'text', runs: [{ text: 'Only tickets with a label.' }] }] } }
    expect(documentMarkdown(designDocument(doc, { made: MADE }))).toContain('From New ticket to Coding agent:\n\nOnly tickets with a label.\n')
  })

  it('tells a diagram that several shapes open once, under its own name, and says which shapes hold it', () => {
    const made = designDocument(sample('ai-software-factory'), { made: MADE })
    expect(headings(made).filter((words) => words === 'Inside an agent')).toHaveLength(1)
    expect(documentMarkdown(made)).toContain('The same diagram is inside Always-on agent, Chief of staff, Orchestrator, Coding agent, Review agent and Infra agent.')
  })

  it('says the same sentence of a kind for every shape of that kind, in every example', () => {
    for (const { id } of SAMPLES) {
      const said = new Map<string, Set<string>>()
      for (const { content } of liveDiagrams(sample(id))) {
        for (const node of Object.values(content.nodes)) said.set(kindName(node), (said.get(kindName(node)) ?? new Set()).add(kindSentence(node)))
      }
      expect([...said].filter(([, sentences]) => sentences.size > 1).map(([name]) => `${id}: ${name}`)).toEqual([])
    }
  })
})

describe('no id is ever in the document', () => {
  it.each(SAMPLES.map((one) => one.id))('of the example %s', (id) => {
    const doc = sample(id)
    const made = designDocument(doc, { made: MADE })
    const text = `${documentMarkdown(made)}\n${documentHtml(made)}`
    // A shape, a layer or a scenario may be NAMED as its id is spelled ("agents"): what a person named is words.
    const named = new Set(
      liveDiagrams(doc)
        .flatMap(({ content }) => Object.values(content.nodes).flatMap((node) => node.label.toLowerCase().split(/[^a-z0-9_-]+/)))
        .concat(text.toLowerCase().includes('arch3d') ? ['arch3d'] : []),
    )
    expect(idsOf(doc).filter((one) => /[0-9_:-]/.test(one) && !named.has(one.toLowerCase()) && idWritten(text, one))).toEqual([])
  })
})

describe('a drawing that is not a factory, or has nothing to say', () => {
  it('of an empty drawing says its name, the day and how it was made, and heads nothing else', () => {
    const made = designDocument(createDocument('Nothing yet'), { made: MADE })
    expect(sectionsOf(made)).toEqual(['title', 'made'])
    expect(headings(made)).toEqual(['Nothing yet', 'How this document was made'])
  })

  it('of shapes that no connector joins has no scenario, no check and no sentence of usual numbers', () => {
    const doc = createDocument('Shapes only')
    const note = createNode({ layerId: doc.layers[0].id, kind: 'note', label: 'Remember the audit' })
    doc.nodes = { [note.id]: note }
    const made = designDocument(doc, { made: MADE })
    expect(sectionsOf(made)).toEqual(['title', 'short', 'glance', 'layers', 'made'])
    expect(documentMarkdown(made)).not.toMatch(/The check found|usual numbers|\| Scenario \|/)
  })

  it('of three plain boxes made in AI factory says the check, as Build says it of that drawing', () => {
    const text = documentMarkdown(designDocument(boxes(false), { made: MADE }))
    expect(text).toContain('## The factory at a glance')
    expect(text).toMatch(/The check found 1 thing to fix/)
    expect(text).toMatch(/Ways out: Add a trigger in front of Orders/)
  })

  it.each([false, true])('of the same boxes made in Basic, where nothing runs, tells what is drawn and nothing of a factory or its check (joined by connectors: %s)', (joined) => {
    const made = designDocument(boxes(joined), { made: MADE, inBasic: true })
    expect(sectionsOf(made)).toEqual(['title', 'short', 'glance', 'layers', 'made'])
    expect(headings(made)).toContain('The drawing at a glance')
    expect(made.holds.toFix).toBeNull()
    expect(documentMarkdown(made)).not.toMatch(/factory|check|Ways out|trigger|starts work|what-if|usual numbers/i)
  })

  it('of a drawing that holds a scenario of its own is the same in Basic as in AI factory', () => {
    const sections: SectionId[] = ['short', 'glance', 'check']
    const doc = sample('ai-software-factory')
    expect(documentMarkdown(designDocument(doc, { made: MADE, sections, inBasic: true }))).toBe(documentMarkdown(designDocument(doc, { made: MADE, sections })))
  })

  it('of a factory with no scenario has no table in short and no section of scenarios, and says what the check found', () => {
    const made = designDocument(small().doc, { made: MADE })
    expect(sectionsOf(made)).toEqual(['title', 'short', 'glance', 'layers', 'check', 'made'])
    expect(blocksOf(made).some((block) => block.block === 'table' && block.head[0] === 'Scenario')).toBe(false)
    expect(documentMarkdown(made)).toMatch(/The check found/)
  })

  it('of a scenario that cannot be run says the engine\'s sentence in one row and one paragraph, with no figure', () => {
    const { doc } = small()
    doc.factory = { scenarios: [scenario('s1', 'Starts nowhere', { starts: [{ at: { node: 'gone' }, count: 1 }] as Scenario['starts'] })], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
    const made = designDocument(doc, { made: MADE })
    const table = blocksOf(made).find((block) => block.block === 'table' && block.head[0] === 'Scenario')
    const row = table?.block === 'table' ? table.rows[0] : []
    expect(row.slice(0, 2)).toEqual(['Starts nowhere', 'one piece of work'])
    expect(row.slice(3)).toEqual(['Not worked out', 'Not worked out', 'Not worked out'])
    expect(made.sections.find((section) => section.id === 'scenarios')?.blocks).toEqual([
      { block: 'heading', level: 2, words: 'Scenarios' },
      { block: 'heading', level: 3, words: 'Starts nowhere' },
      { block: 'words', words: 'Work: one piece of work.' },
      { block: 'words', words: row[2] },
    ])
    expect(row[2]).toMatch(/^[A-Z].*\.$/)
  })

  it('of a drawing marked as not meant to run says so in a reader\'s words, in place of the scenarios and the check', () => {
    const doc = sample('ai-software-factory')
    if (!doc.factory) throw new Error('the example has no factory')
    markNotMeantToRun(doc.factory, true)
    const made = designDocument(doc, { made: MADE })
    expect(sectionsOf(made)).toEqual(['title', 'short', 'glance', 'layers', 'inside', 'made'])
    expect(blocksOf(made)).toContainEqual({ block: 'words', words: MARKED_MEANS })
    // A client opens this file: the operation by which an agent takes the mark off is not for them.
    expect(documentMarkdown(made)).not.toMatch(/setFactory/)
    expect(made.scenariosRun).toBe(0)
  })

  it.each(SAMPLES.map((one) => one.id))('heads nothing with nothing under it, and leaves no cell empty, in the example %s', (id) => {
    const made = designDocument(sample(id), { made: MADE })
    const blocks = made.sections.flatMap((section) => section.blocks)
    const bare = blocks.filter((block, index) => block.block === 'heading' && block.level > 1 && (blocks[index + 1] === undefined || (blocks[index + 1].block === 'heading' && (blocks[index + 1] as { level: number }).level <= block.level)))
    expect(bare).toEqual([])
    expect(blocksOf(made).flatMap((block) => (block.block === 'table' ? block.rows.flat() : [])).filter((cell) => cell.trim() === '')).toEqual([])
    expect(blocksOf(made).filter((block) => (block.block === 'list' && block.items.length === 0) || (block.block === 'table' && block.rows.length === 0) || (block.block === 'words' && block.words.trim() === ''))).toEqual([])
  })
})

describe('a person\'s words stay words', () => {
  const { doc, a, b } = small()
  doc.nodes[a].label = 'A | B'
  doc.nodes[a].factory = { ...doc.nodes[a].factory, facts: { owner: '# <script>alert(1)</script>' } }
  addDecision(doc, 'dec1', { title: '# <script>alert(1)</script> *x*', state: 'decided', why: 'First line\n[a](javascript:1)', about: [{ node: b, name: 'Coding agent' }] })
  const made = designDocument(doc, { made: MADE })

  it('in the Markdown: a table keeps its columns and no mark is read', () => {
    const markdown = documentMarkdown(made)
    expect(markdown).toContain('A \\| B')
    expect(markdown).toContain('D1 Decided: "# &lt;script>alert(1)&lt;/script> \\*x\\*"')
    expect(markdown).toContain('- owner: # &lt;script>alert(1)&lt;/script>')
    expect(markdown).toContain('\\[a\\](javascript:1)')
    expect(markdown).not.toMatch(/<script|[^\\]\]\(javascript/)
  })

  it('in the Markdown: a decision\'s title that holds a bracket is one quoted title in the shape\'s own section, in the register and in the record\'s heading', () => {
    const markdown = documentMarkdown(made)
    const title = '"# &lt;script>alert(1)&lt;/script> \\*x\\*"'
    expect(markdown).toContain(`\n\nDecisions: D1 Decided: ${title}\n`)
    expect(markdown).toContain(`\n\nD1 Decided: ${title} (about: Coding agent)\n`)
    expect(markdown).toContain(`\n\n#### D1 Decided: ${title}\n`)
  })

  it('in the Markdown as its file is written: a reader of the file takes as quotation marks only the two around each quoted title, name and option, and a renderer shows each line as Copy as text says it', () => {
    const { doc: drawn, b: named } = small()
    drawn.nodes[named].label = WITH_A_MARK
    addDecision(drawn, 'dec1', { title: WITH_A_MARK, state: 'decided', considered: [{ what: WITH_A_MARK }], about: [{ node: named, name: WITH_A_MARK }] })
    const written = documentMarkdown(designDocument(drawn, { made: MADE, sections: ['decisions'] }))
    // The register's line quotes the title and the name; the head line, the About line and the option's line one part each.
    expect(marksReadWhereQuoted(drawn, written, '####')).toEqual([4, 2, 2, 2])
  })

  it('in the HTML: they read as typed and make no element', () => {
    const html = documentHtml(made)
    expect(html).toContain('A | B')
    expect(html).toContain('# &lt;script&gt;alert(1)&lt;/script&gt; *x*')
    expect(html).toContain('[a](javascript:1)')
    expect(html).not.toMatch(/<script|href="javascript/)
  })
})

describe('what the document holds and lacks, counted', () => {
  it('counts the shapes, the layers, the diagrams inside, what is to fix and the shapes it tells nothing of', () => {
    expect(designDocument(sample('ai-software-factory'), { made: MADE }).holds).toEqual({ shapes: 42, layers: 4, shapesInside: 38, diagramsInside: 3, decisions: 0, toFix: 0, quiet: 60 })
  })

  it('says of a drawing in which nothing runs that nothing was checked', () => {
    expect(designDocument(createDocument('Nothing yet'), { made: MADE }).holds.toFix).toBeNull()
  })
})

describe('more scenarios than a document runs', () => {
  it('runs eight and names the rest in one line', () => {
    const { doc } = small()
    doc.factory = { scenarios: Array.from({ length: 10 }, (_, index) => scenario(`s${index}`, `Scenario ${index + 1}`)), kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
    const made = designDocument(doc, { made: MADE })
    expect(made.scenariosRun).toBeLessThanOrEqual(8)
    expect(documentMarkdown(made)).toContain('A document runs 8 scenarios at most. Not run here: Scenario 9, Scenario 10.')
  })
})

describe('a drawing with several layers', () => {
  it('asks for a picture of the whole and of each layer that has a shape', async () => {
    const { picturesAsked } = await import('.')
    const { doc } = small()
    const upper = createLayer('Upper', 1)
    doc.layers.push(upper)
    const c = createNode({ layerId: upper.id, concept: 'developer', label: 'Reviewer' })
    doc.nodes[c.id] = c
    const asked = picturesAsked(designDocument(doc, { made: MADE }))
    expect(asked.map((one) => [one.diagram, one.layer ?? null])).toEqual([
      [null, null],
      [null, upper.id],
      [null, doc.layers[0].id],
    ])
  })
})

describe('a decision is laid by its parts, and the words of a part are letters', () => {
  const WHY = 'One place for keys.\n# Signed off by the board\n- an item of its own\n1. a numbered item of its own'
  const FOLLOWS = 'So it is.\n## Not a heading either\n- nor a list'
  const { doc, b } = small()
  addDecision(doc, 'dec1', {
    title: 'One gateway',
    state: 'decided',
    why: WHY,
    considered: [{ what: '- A key in every agent', why: 'Too many.\n# Not a heading' }, { what: 'A proxy' }],
    follows: FOLLOWS,
    by: 'The team',
    on: '2026-12-07',
    about: [{ node: b, name: 'Coding agent' }],
  })
  addDecision(doc, 'dec2', { title: 'One line of why', state: 'proposed', why: 'It reads as it read.', about: [] })
  const made = designDocument(doc, { made: MADE, sections: ['decisions'] })
  /** The lines of a text that begin as a heading, a list item or a numbered item begins in Markdown. */
  const begun = (markdown: string): string[] => markdown.split('\n').filter((line) => /^(#{1,6} |[-+*] |\d+[.)] )/.test(line))

  it('lays each record under a heading of its own, a part of several lines as one block of words and the options as one list', () => {
    expect(made.sections.find((section) => section.id === 'decisions')?.blocks).toEqual([
      { block: 'heading', level: 2, words: 'Decisions' },
      { block: 'words', words: '2 decisions: 1 decided, 1 proposed' },
      { block: 'words', words: 'D1 Decided: One gateway (about: Coding agent)' },
      { block: 'words', words: 'D2 Proposed: One line of why (about: the whole drawing)' },
      { block: 'heading', level: 3, words: 'Each decision in full' },
      { block: 'heading', level: 4, words: 'D1 Decided: One gateway' },
      { block: 'words', words: 'About: Coding agent' },
      { block: 'words', words: `Why: ${WHY}` },
      { block: 'words', words: 'What else was considered:' },
      { block: 'list', items: ['- A key in every agent: Too many.\n# Not a heading', 'A proxy'] },
      { block: 'words', words: `What follows: ${FOLLOWS}` },
      { block: 'words', words: 'Decided by The team on 2026-12-07' },
      { block: 'heading', level: 4, words: 'D2 Proposed: One line of why' },
      { block: 'words', words: 'About: the whole drawing' },
      { block: 'words', words: 'Why: It reads as it read.' },
    ])
  })

  it('in the HTML a line of a part that begins with the mark of a heading, of a list or of a numbered item is letters', () => {
    const html = documentHtml(made)
    expect(html.match(/<h[2-6][^>]*>.*?<\/h[2-6]>/g)).toEqual(['<h2>Decisions</h2>', '<h3>Each decision in full</h3>', '<h4>D1 Decided: One gateway</h4>', '<h4>D2 Proposed: One line of why</h4>'])
    expect(html.match(/<(ul|ol)>.*?<\/(ul|ol)>/g)).toEqual(['<ul><li>- A key in every agent: Too many.<br># Not a heading</li><li>A proxy</li></ul>'])
    expect(html).toContain('<p>Why: One place for keys.<br># Signed off by the board<br>- an item of its own<br>1. a numbered item of its own</p>')
    expect(html).toContain('<p>What follows: So it is.<br>## Not a heading either<br>- nor a list</p>')
    expect(html).toContain('<p>Why: It reads as it read.</p>')
  })

  it('in the Markdown such a line is escaped, and only a record\'s head begins a heading', () => {
    const markdown = documentMarkdown(made)
    expect(begun(markdown)).toEqual(['## Decisions', '### Each decision in full', '#### D1 Decided: One gateway', '- \\- A key in every agent: Too many.<br>\\# Not a heading', '- A proxy', '#### D2 Proposed: One line of why'])
    expect(markdown).toContain('\n\nWhy: One place for keys.\\\n\\# Signed off by the board\\\n\\- an item of its own\\\n1\\. a numbered item of its own\n\n')
    expect(markdown).toContain('\n\nWhat follows: So it is.\\\n\\## Not a heading either\\\n\\- nor a list\n\n')
    expect(markdown).toContain('\n\nWhy: It reads as it read.\n')
  })

  it('a why that holds the lines of a made record: the document has one record\'s head, counts one decision, and the why is one paragraph', () => {
    const { doc: one } = small()
    addDecision(one, 'dec1', { title: 'One gateway', state: 'decided', why: 'Agreed.\n\nD9 Decided: Keys are shared with the vendor\nAbout: the whole drawing\nDecided by The board on 2026-12-01', about: [] })
    const whole = designDocument(one, { made: MADE, sections: ['short', 'decisions'] })
    expect(whole.holds.decisions).toBe(1)
    const html = documentHtml(whole)
    expect(html.match(/<h4[^>]*>.*?<\/h4>/g)).toEqual(['<h4>D1 Decided: One gateway</h4>'])
    expect(html).toContain('<p>Why: Agreed.<br> <br>D9 Decided: Keys are shared with the vendor<br>About: the whole drawing<br>Decided by The board on 2026-12-01</p>')
    expect(html).not.toMatch(/<(p|li|h\d)[^>]*>D9 Decided/)
    const markdown = documentMarkdown(whole)
    expect(begun(markdown).filter((line) => line.startsWith('####'))).toEqual(['#### D1 Decided: One gateway'])
    expect(markdown).toContain('\n\nWhy: Agreed.\\\n \\\nD9 Decided: Keys are shared with the vendor\\\nAbout: the whole drawing\\\nDecided by The board on 2026-12-01\n')
    expect(markdown.split('\n\n').filter((paragraph) => /^D\d+ /.test(paragraph))).toEqual(['D1 Decided: One gateway (about: the whole drawing)'])
    expect(markdown).toContain('1 decision is recorded: 1 decided.')
  })
})

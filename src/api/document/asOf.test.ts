import { describe, expect, it } from 'vitest'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { phasesOf } from '../../model/phases'
import { loadSample } from '../../samples'
import { readRoadmap } from '../roadmap'
import { newsCounted, numberSaid } from '../roadmapText'
import { designDocument, documentHtml, documentMarkdown, picturesAsked } from '.'
import type { DesignDocument, DocBlock } from '.'

const MADE = '2026-11-27T10:00:00.000Z'

function blocksOf(document: DesignDocument, section: string): DocBlock[] {
  return document.sections.find((one) => one.id === section)?.blocks ?? []
}

function scenariosTable(document: DesignDocument): Extract<DocBlock, { block: 'table' }> {
  const table = blocksOf(document, 'short').find((block) => block.block === 'table')
  if (table?.block !== 'table') throw new Error('"In short" has no table of scenarios')
  return table
}

function wordsOf(document: DesignDocument, section: string): string[] {
  return blocksOf(document, section).flatMap((block) => (block.block === 'words' ? [block.words] : block.block === 'list' ? block.items : []))
}

/** The roadmap's own words of a scenario as of each phase: what it did a day and how long a piece of work took. */
function roadmapSays(scenario: string): Array<{ phase: string; done: string; leadTime: string }> {
  return readRoadmap(phasesFixture(), { scenario }).rows.map((row) => {
    const done = numberSaid(row, 'done')?.now
    const leadTime = numberSaid(row, 'leadTime')?.now
    if (done === undefined || leadTime === undefined) throw new Error(`the roadmap has no numbers for ${row.phase.name}`)
    return { phase: row.phase.name, done, leadTime }
  })
}

describe('the design document of a drawing with phases', () => {
  const doc = phasesFixture()
  const scenarios = doc.factory?.scenarios ?? []
  const all = designDocument(doc, { made: MADE })

  it('with every phase at once gives each scenario a row a phase, and each row the roadmap\'s figures of that phase', () => {
    const table = scenariosTable(all)
    expect(table.head).toEqual(['Scenario', 'As of', 'Work', 'Result', 'Lead time', 'Done', 'Cost'])
    const expected = scenarios.flatMap((scenario) => roadmapSays(scenario.id).map((said) => ({ name: scenario.name, ...said })))
    expect(table.rows.map(([name, phase]) => [name, phase])).toEqual(expected.map(({ name, phase }) => [name, phase]))
    for (const [index, said] of expected.entries()) {
      expect(table.rows[index][4], `${said.name} as of ${said.phase}: lead time`).toContain(said.leadTime)
      expect(table.rows[index][5], `${said.name} as of ${said.phase}: done`).toContain(said.done)
    }
  })

  it('says of Scale what the roadmap says of it: 42 a day and 6 h, never the 16 a day of every phase at once', () => {
    const scale = scenariosTable(all).rows.filter(([, phase]) => phase === 'Scale')
    expect(scale).toHaveLength(3)
    for (const row of scale) {
      expect(row[5]).toContain('42 a day')
      expect(row[4]).toContain('6 h')
      expect(row[3]).not.toContain('Falls behind')
    }
  })

  it.each(Object.values(FIXTURE_PHASES))('with the phase %s in hand gives each scenario one row, with the roadmap\'s figures of that phase', (phaseId) => {
    const phase = phasesOf(doc).find((one) => one.id === phaseId)
    if (!phase) throw new Error('no such phase')
    const table = scenariosTable(designDocument(doc, { made: MADE, phase: phaseId }))
    expect(table.head).toEqual(['Scenario', 'Work', 'Result', 'Lead time', 'Done', 'Cost'])
    expect(table.rows.map(([name]) => name)).toEqual(scenarios.map((scenario) => scenario.name))
    for (const [index, scenario] of scenarios.entries()) {
      const said = roadmapSays(scenario.id).find((one) => one.phase === phase.name)
      expect(table.rows[index][3]).toContain(said?.leadTime)
      expect(table.rows[index][4]).toContain(said?.done)
    }
  })

  it('says at its head and in short that it is of every phase at once, and what each phase brings in the roadmap\'s count', () => {
    expect(wordsOf(all, 'title')[0]).toMatch(/ All phases at once\.$/)
    const short = wordsOf(all, 'short')
    expect(short.some((line) => line.startsWith('All phases at once: '))).toBe(true)
    for (const row of readRoadmap(doc).rows) expect(short).toContain(`${row.phase.name}: ${newsCounted(row)}`)
    expect(short).toContain('Scale: 5 new, 5 taken away, 1 changed')
    expect(short.some((line) => line.includes('7 shapes and 8 connectors'))).toBe(true)
  })

  it('with a phase in hand says "As of" it at its head and in short, and counts the drawing as of that phase', () => {
    const today = designDocument(doc, { made: MADE, phase: FIXTURE_PHASES.today })
    expect(wordsOf(today, 'title')[0]).toMatch(/ As of Today\.$/)
    const short = wordsOf(today, 'short')
    expect(short.some((line) => line.startsWith('As of Today: '))).toBe(true)
    expect(short.some((line) => line.includes('5 shapes and 4 connectors'))).toBe(true)
    expect(today.holds.shapes).toBe(5)
    expect(documentMarkdown(today)).not.toContain('Deploy pipeline')
  })

  it('names the phase of every scenario it tells and of every run it lists', () => {
    const scale = designDocument(doc, { made: MADE, phase: FIXTURE_PHASES.scale })
    const headings = blocksOf(scale, 'scenarios').flatMap((block) => (block.block === 'heading' && block.level === 3 ? [block.words] : []))
    expect(headings).toEqual(scenarios.map((scenario) => `${scenario.name}, as of Scale`))
    expect(wordsOf(scale, 'made').filter((line) => line.includes(', as of Scale: run '))).toHaveLength(3)
    expect(scale.scenariosRun).toBe(3)
    expect(all.scenariosRun).toBe(3)
  })

  it('says under a scenario what of it cannot happen as of the phase, in the roadmap\'s words', () => {
    const problems = readRoadmap(doc, { scenario: scenarios[0].id }).rows[1].problems
    expect(problems.length).toBeGreaterThan(0)
    expect(wordsOf(designDocument(doc, { made: MADE, phase: FIXTURE_PHASES.pilot }), 'scenarios')).toContain(`As of Pilot: ${problems.join(' ')}`)
  })

  it('says which phase the picture from above draws, in the page and in the text', () => {
    const scale = designDocument(doc, { made: MADE, phase: FIXTURE_PHASES.scale })
    expect(picturesAsked(scale)[0].shows).toContain('as of Scale, from above')
    expect(picturesAsked(all)[0].shows).toContain('with every phase at once, from above')
    expect(documentHtml(scale, {})).toContain('As of Scale')
  })

  it('reads a phase that is not the drawing\'s as every phase at once', () => {
    expect(documentMarkdown(designDocument(doc, { made: MADE, phase: 'p_no_such' }))).toBe(documentMarkdown(all))
  })
})

describe('the design document of a drawing with no phases', () => {
  it('is the same to the byte whatever phase is told, and names no phase', () => {
    const doc = loadSample('ai-software-factory')
    if (!doc) throw new Error('the example is not there')
    const plain = designDocument(doc, { made: MADE })
    const told = designDocument(doc, { made: MADE, phase: FIXTURE_PHASES.scale })
    expect(documentMarkdown(told)).toBe(documentMarkdown(plain))
    expect(documentHtml(told, {})).toBe(documentHtml(plain, {}))
    expect(documentMarkdown(plain)).not.toMatch(/As of |All phases at once|as of /)
    expect(scenariosTable(plain).head).toEqual(['Scenario', 'Work', 'Result', 'Lead time', 'Done', 'Cost'])
  })
})

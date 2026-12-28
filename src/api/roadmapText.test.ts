import { describe, expect, it } from 'vitest'
import { simulate } from '../factory/engine'
import { donePerDay } from '../factory/words/perDay'
import { createDocument } from '../model/defaults'
import { saysNoWork } from '../model/saysNoWork'
import { madeToSayNothing } from '../model/testing/madeToSayNothing'
import { FIXTURE_PHASES, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from '../model/phasesFixture'
import { scenariosOf } from '../model/factory'
import { newsOf } from '../model/phases'
import { expectNameSaidSafely } from '../testing/namesSaid'
import { planRoadmap, readRoadmap } from './roadmap'
import { changedTo, newsCounted, newsSaid, noNumbersSaid, numberSaid, phaseBrings, phaseFactSaid, problemsSaid, ROADMAP_NUMBERS, roadmapHead, roadmapHtml, roadmapMarkdown, thingsSaid, workingOutSaid } from './roadmapText'

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const roadmap = readRoadmap(phasesFixture())
const [today, pilot, scale] = roadmap.rows

describe('what a phase brings, said', () => {
  it('has the three heads, each with how many and every name', () => {
    expect(newsSaid(pilot)).toEqual([
      { head: 'New', count: '3 shapes and 3 connectors', names: ['Reviewer agent', 'Read the change', 'Checklist', 'Build to Reviewer agent', 'Reviewer agent to Review', 'Read the change to Checklist'] },
      { head: 'Changed', count: 'Nothing', names: [] },
      { head: 'Taken away', count: '1 connector', names: ['Build to Review'] },
    ])
    expect(newsSaid(scale)[1]).toEqual({ head: 'Changed', count: '1 change', names: ['Review: 6 at once (drawn: 1)'] })
  })

  it('lists a shape that changes shape in the phase under "Changed", after the numbers of the phase, and counts both in the cell', () => {
    expect(newsSaid(readRoadmap(phasesFixtureTurned()).rows[1])[1]).toEqual({ head: 'Changed', count: '1 change', names: ['Review: changed to Database'] })
    const three = phasesFixture()
    three.nodes.n_ticket.later = [{ from: SCALE, concept: 'human-step' }]
    three.nodes.n_build.later = [{ from: SCALE, concept: 'database' }]
    expect(newsSaid(readRoadmap(three).rows[2])[1]).toEqual({ head: 'Changed', count: '3 changes', names: ['Review: 6 at once (drawn: 1)', 'Ticket: changed to Human step', 'Build: changed to Database'] })
  })

  it('lists no shape that only stands elsewhere, and none again in a later phase in which a shape stays the shape it became', () => {
    expect(readRoadmap(phasesFixtureMoved()).rows.map((row) => newsSaid(row)[1])).toEqual(roadmap.rows.map((row) => newsSaid(row)[1]))
    expect(newsSaid(readRoadmap(phasesFixtureTurned()).rows[2])[1].names.filter((name) => name.includes(changedTo('')))).toEqual([])
  })

  it('says the sort that a shape changes to in one half sentence, a mark that is not seen never as it came', () => {
    expect(changedTo('Database')).toBe('changed to Database')
    const turns = String.fromCodePoint(0x202e)
    expect(changedTo(`Data${turns}base`)).not.toContain(turns)
  })
})

describe('what a phase brings, in short: the one reader of the bar, the table before a room and the design document', () => {
  it('says of the first phase what the drawing starts with, and of a later one what is new, taken away and changed', () => {
    expect(roadmap.rows.map(newsCounted)).toEqual(['5 shapes and 4 connectors', '6 new, 1 taken away', '5 new, 5 taken away, 1 changed'])
  })

  it('says "nothing yet" of a first phase that holds nothing and "nothing new" of a later one that brings nothing', () => {
    const none = { comes: { shapes: [], connectors: [] }, leaves: { shapes: [], connectors: [] }, changes: [], reshaped: [], resized: [], renamed: [] }
    expect(phaseBrings(none, true)).toBe('nothing yet')
    expect(phaseBrings(none, false)).toBe('nothing new')
    expect(phaseBrings(newsOf(phasesFixture(), PILOT), false)).toBe('6 new, 1 taken away')
  })

  it('counts a shape that changes shape in the phase under "changed", together with the numbers of the phase', () => {
    expect(readRoadmap(phasesFixtureTurned()).rows.map(newsCounted)).toEqual(['5 shapes and 4 connectors', '6 new, 1 taken away, 1 changed', '5 new, 5 taken away, 1 changed'])
    const atScale = phasesFixture()
    atScale.nodes.n_build.later = [{ from: SCALE, concept: 'database' }]
    expect(phaseBrings(newsOf(atScale, SCALE), false)).toBe('5 new, 5 taken away, 2 changed')
    const alone = { comes: { shapes: [], connectors: [] }, leaves: { shapes: [], connectors: [] }, changes: [], reshaped: newsOf(phasesFixtureTurned(), PILOT).reshaped, resized: [], renamed: [] }
    expect(phaseBrings(alone, false)).toBe('1 changed')
  })

  it('counts a shape that has another size from the phase on under "changed", once where it changes shape too, and says each on a line', () => {
    const doc = phasesFixture()
    doc.nodes.n_build.later = [{ from: PILOT, size: { width: 222 } }]
    doc.nodes.n_review.later = [{ from: PILOT, concept: 'database', size: { width: 222 } }]
    const rows = readRoadmap(doc).rows
    expect(rows.map(newsCounted)).toEqual(['5 shapes and 4 connectors', '6 new, 1 taken away, 2 changed', '5 new, 5 taken away, 1 changed'])
    expect(newsSaid(rows[1])[1]).toEqual({ head: 'Changed', count: '2 changes', names: ['Review: changed to Database and resized', 'Build: resized'] })
    expect(newsSaid(rows[2])[1].names).not.toContain('Build: resized')
  })

  it('counts a shape that bears another name from the phase on under "changed", once whatever else it changes there, and says each on a line in one order', () => {
    const doc = phasesFixture()
    doc.nodes.n_build.later = [{ from: PILOT, label: 'Assemble' }]
    const alone = readRoadmap(doc).rows
    expect(alone.map(newsCounted)).toEqual(['5 shapes and 4 connectors', '6 new, 1 taken away, 1 changed', '5 new, 5 taken away, 1 changed'])
    expect(newsSaid(alone[1])[1]).toEqual({ head: 'Changed', count: '1 change', names: ['Build: renamed'] })
    expect(newsSaid(alone[2])[1].names).not.toContain('Build: renamed')
    doc.nodes.n_build.later = [{ from: PILOT, label: 'Assemble', size: { width: 222 } }]
    doc.nodes.n_review.later = [{ from: PILOT, concept: 'database', label: 'Kept', size: { width: 222 } }]
    const [, both] = readRoadmap(doc).rows
    expect(newsCounted(both)).toBe('6 new, 1 taken away, 2 changed')
    expect(newsSaid(both)[1].names).toEqual(['Review: changed to Database, resized and renamed', 'Build: resized and renamed'])
    doc.nodes.n_review.later = [{ from: PILOT, concept: 'database', label: 'Kept' }]
    expect(newsSaid(readRoadmap(doc).rows[1])[1].names).toContain('Review: changed to Database and renamed')
  })

  it('counts no shape that only stands elsewhere', () => {
    expect(readRoadmap(phasesFixtureMoved()).rows.map(newsCounted)).toEqual(roadmap.rows.map(newsCounted))
    const moved = newsOf(phasesFixtureMoved(), PILOT)
    expect(phaseBrings({ ...moved, comes: { shapes: [], connectors: [] }, leaves: { shapes: [], connectors: [] } }, false)).toBe('nothing new')
  })
})

describe('one number of a phase', () => {
  it('is said as a run’s headline says it, with what it was and a word for better or worse', () => {
    expect(numberSaid(today, 'leadTime')).toEqual({ now: '1.5 days', was: null, judged: null })
    expect(numberSaid(pilot, 'leadTime')).toEqual({ now: '1.5 days', was: '1.5 days', judged: 'the same' })
    expect(numberSaid(scale, 'leadTime')).toEqual({ now: '6 h', was: '1.5 days', judged: 'better' })
    expect(numberSaid(pilot, 'costEach')).toEqual({ now: '$3.58', was: '$2.69', judged: 'worse' })
    expect(phaseFactSaid(roadmap, TODAY, 'leadTime')?.say).toBe('Lead time 1.5 days')
    expect(phaseFactSaid(roadmap, PILOT, 'leadTime')?.say).toBe('Lead time 1.5 days, was 1.5 days (the same)')
  })

  it('says how much was done by the working day', () => {
    expect(numberSaid(scale, 'done')).toEqual({ now: '42 a day', was: '16 a day', judged: 'better' })
    const [, , day] = readRoadmap(phasesFixture(), { scenario: 'A working day' }).rows
    expect(numberSaid(day, 'done')).toEqual({ now: '13 a day', was: '12 a day', judged: 'better' })
  })

  it('says what a run got done a day as the business case says it, for every scenario as of every phase', () => {
    const doc = phasesFixture()
    for (const scenario of scenariosOf(doc)) {
      const plan = planRoadmap(doc, { scenario: scenario.id })
      const rows = readRoadmap(doc, { scenario: scenario.id }).rows
      plan.phases.forEach((ask, index) => expect(numberSaid(rows[index], 'done')?.now).toBe(donePerDay(simulate(ask.graph, ask.scenario, ask.options), ask.graph.office)))
    }
  })

  it('never calls two figures that read the same better or worse', () => {
    expect(scale.compared.leadTime?.better).toBe(true)
    expect(numberSaid({ ...scale, was: scale.ran }, 'leadTime')).toEqual({ now: '6 h', was: '6 h', judged: 'the same' })
    expect(numberSaid({ ...scale, was: scale.ran }, 'done')?.judged).toBe('the same')
  })

  it('judges what was done by the day, not by the count: a longer run that did more is not the better for it', () => {
    const longer = { ...scale, ran: { totals: { ...scale.ran!.totals, done: 250 }, days: 10 } }
    expect(numberSaid(longer, 'done')).toEqual({ now: '25 a day', was: '16 a day', judged: 'better' })
    expect(numberSaid({ ...longer, was: scale.ran }, 'done')).toEqual({ now: '25 a day', was: '42 a day', judged: 'worse' })
  })

  it('says shapes and connectors by their two counts, and nothing for none', () => {
    expect([thingsSaid(3, 1), thingsSaid(1, 0), thingsSaid(0, 2), thingsSaid(0, 0)]).toEqual(['3 shapes and 1 connector', '1 shape', '2 connectors', ''])
  })

  it('offers done a day first', () => {
    expect(ROADMAP_NUMBERS.map((one) => one.name)).toEqual(['Done', 'Lead time', 'Cost each'])
  })

  it('is the fact of the phase, with what the number is from', () => {
    expect(phaseFactSaid(roadmap, SCALE, 'leadTime')).toEqual({ say: 'Lead time 6 h, was 1.5 days (better)', from: 'from “A ticket, from the board to production”, simulated' })
    expect(phaseFactSaid(roadmap, TODAY, 'done')?.say).toBe('Done 16 a day')
    expect(phaseFactSaid(roadmap, PILOT, 'costEach')?.say).toBe('Cost each $3.58, was $2.69 (worse)')
  })

  it('is a sentence while the roadmap is being worked out, and nothing for a phase that is not there', () => {
    expect(phaseFactSaid(null, SCALE, 'leadTime')).toEqual({ say: 'Working out…' })
    expect(phaseFactSaid(roadmap, 'p_none', 'leadTime')).toBeNull()
  })

  it('names what the numbers will be from while a plan is worked out, and nothing of a picture or where no plan is known', () => {
    const plan = planRoadmap(phasesFixture(), {})
    expect(workingOutSaid(plan)).toEqual({ say: 'Working out…', from: 'from “A ticket, from the board to production”, simulated' })
    expect(workingOutSaid({ ...plan, picture: true }).from).toBeUndefined()
    expect(workingOutSaid(null).from).toBeUndefined()
  })
})

describe('a phase with no numbers, said', () => {
  const empty = phasesFixture()
  for (const node of Object.values(empty.nodes)) node.phase ??= PILOT
  const nothingStarts = readRoadmap(empty)

  it('says why in short on the bar, never nothing', () => {
    expect(phaseFactSaid(nothingStarts, TODAY, 'leadTime')?.say).toBe('No number: nothing can start in “Today”.')
    const short = phasesFixture()
    short.factory!.scenarios[0].clock = { day: 0, hour: 9, lasts: 60, seed: 1 }
    expect(phaseFactSaid(readRoadmap(short), TODAY, 'leadTime')?.say).toBe('No number: nothing was done in “Today”.')
    expect(phaseFactSaid(readRoadmap(phasesFixture(), { scenario: 'No such story' }), TODAY, 'leadTime')?.say).toBe('No number: the scenario asked is not there.')
  })

  it('names no scenario under the sentence of a drawing in which nothing says how work runs: nothing of it is simulated', () => {
    const quiet = madeToSayNothing(phasesFixture())
    expect(saysNoWork(quiet)).toBe(true)
    expect(phaseFactSaid(readRoadmap(quiet), PILOT, 'done')?.from).toBeUndefined()
  })

  it('says one sentence in its row: the first problem of the run’s own report, else that nothing was done', () => {
    const row = nothingStarts.rows[0]
    expect(row.problems.length).toBeGreaterThan(0)
    expect(noNumbersSaid(row)).toBe('Nothing was done in this phase.')
    expect(noNumbersSaid({ ...row, reason: 'The story has no steps.' })).toBe('The story has no steps.')
    expect(noNumbersSaid(pilot)).toBe('')
    expect(roadmapMarkdown(nothingStarts).split('\n')).toContain(noNumbersSaid(row))
  })

  it('says once that a drawing in which nothing says how work runs is not simulated', () => {
    const quiet = madeToSayNothing(phasesFixture())
    const picture = readRoadmap(quiet)
    expect(roadmapHead(picture)).toBe('Roadmap of Ticket to pull request in three phases: 3 phases. Nothing in this drawing says how work runs: nothing is simulated.')
    expect(phaseFactSaid(picture, PILOT, 'leadTime')?.say).toBe('No number: nothing in this drawing says how work runs.')
    const text = roadmapMarkdown(picture)
    expect(text.split('nothing is simulated').length - 1).toBe(1)
    expect(text).toContain('| Phase | New | Changed | Taken away |\n')
    expect(text).not.toContain('Simulated.')
    expect(text).toContain('- Taken away: Build to Review')
  })
})

describe('the roadmap as it leaves the app', () => {
  it('ends every line of numbers with “Simulated.”', () => {
    const lines = roadmapMarkdown(roadmap).split('\n')
    expect(lines).toContain('Done 42 a day, was 16 a day (better). Lead time 6 h, was 1.5 days (better). Cost each $1.36, was $3.58 (better). Waits most: Review. Simulated.')
    expect(lines).toContain('Done 16 a day. Lead time 1.5 days. Cost each $2.69. Waits most: Review. Simulated.')
  })

  it('has a head that names the drawing, the phases and the scenario', () => {
    expect(roadmapHead(roadmap)).toBe('Roadmap of Ticket to pull request in three phases: 3 phases. Numbers from “A ticket, from the board to production”, simulated.')
  })

  it('is Markdown: the title, the table, then each phase with its lists and its numbers', () => {
    expect(roadmapMarkdown(roadmap)).toMatchInlineSnapshot(`
      "# Ticket to pull request in three phases: roadmap

      Roadmap of Ticket to pull request in three phases: 3 phases. Numbers from “A ticket, from the board to production”, simulated.

      | Phase | New | Changed | Taken away | Done | Lead time | Cost each | Waits most |
      | --- | --- | --- | --- | --- | --- | --- | --- |
      | Today | 5 shapes and 4 connectors | Nothing | Nothing | 16 a day | 1.5 days | $2.69 | Review |
      | Pilot | 3 shapes and 3 connectors | Nothing | 1 connector | 16 a day, was 16 a day (the same) | 1.5 days, was 1.5 days (the same) | $3.58, was $2.69 (worse) | Review |
      | Scale | 2 shapes and 3 connectors | 1 change | 2 shapes and 3 connectors | 42 a day, was 16 a day (better) | 6 h, was 1.5 days (better) | $1.36, was $3.58 (better) | Review |

      ## Today

      A person reviews every change and deploys it by hand.

      - New: Ticket, Build, Review, Manual deploy, Production, Ticket to Build, Build to Review, Review to Manual deploy, Manual deploy to Production
      - Changed: nothing
      - Taken away: nothing

      Done 16 a day. Lead time 1.5 days. Cost each $2.69. Waits most: Review. Simulated.

      ## Pilot

      A reviewer agent reads every change before a person does.

      - New: Reviewer agent, Read the change, Checklist, Build to Reviewer agent, Reviewer agent to Review, Read the change to Checklist
      - Changed: nothing
      - Taken away: Build to Review

      Done 16 a day, was 16 a day (the same). Lead time 1.5 days, was 1.5 days (the same). Cost each $3.58, was $2.69 (worse). Waits most: Review. Simulated.

      “A ticket, from the board to production” does not fit “Pilot” in 3 places.

      ## Scale

      Six reviewers at once, and a pipeline deploys what they approve.

      - New: Deploy pipeline, Learned rules, Review to Deploy pipeline, Deploy pipeline to Production, Read the change to Learned rules
      - Changed: Review: 6 at once (drawn: 1)
      - Taken away: Manual deploy, Checklist, Review to Manual deploy, Manual deploy to Production, Read the change to Checklist

      Done 42 a day, was 16 a day (better). Lead time 6 h, was 1.5 days (better). Cost each $1.36, was $3.58 (better). Waits most: Review. Simulated.

      “A ticket, from the board to production” does not fit “Scale” in 3 places.
      "
    `)
  })

  it('is a real table for a mail, with the same rows, every word escaped', () => {
    expect(roadmapHtml(roadmap)).toMatchInlineSnapshot(`
      "<h1>Ticket to pull request in three phases: roadmap</h1>
      <p>Roadmap of Ticket to pull request in three phases: 3 phases. Numbers from “A ticket, from the board to production”, simulated.</p>
      <table border="1" cellpadding="6" cellspacing="0"><thead><tr><th>Phase</th><th>New</th><th>Changed</th><th>Taken away</th><th>Done</th><th>Lead time</th><th>Cost each</th><th>Waits most</th></tr></thead><tbody><tr><td>Today</td><td>5 shapes and 4 connectors</td><td>Nothing</td><td>Nothing</td><td>16 a day</td><td>1.5 days</td><td>$2.69</td><td>Review</td></tr><tr><td>Pilot</td><td>3 shapes and 3 connectors</td><td>Nothing</td><td>1 connector</td><td>16 a day, was 16 a day (the same)</td><td>1.5 days, was 1.5 days (the same)</td><td>$3.58, was $2.69 (worse)</td><td>Review</td></tr><tr><td>Scale</td><td>2 shapes and 3 connectors</td><td>1 change</td><td>2 shapes and 3 connectors</td><td>42 a day, was 16 a day (better)</td><td>6 h, was 1.5 days (better)</td><td>$1.36, was $3.58 (better)</td><td>Review</td></tr></tbody></table>
      <h2>Today</h2>
      <p>A person reviews every change and deploys it by hand.</p>
      <ul><li>New: Ticket, Build, Review, Manual deploy, Production, Ticket to Build, Build to Review, Review to Manual deploy, Manual deploy to Production</li><li>Changed: nothing</li><li>Taken away: nothing</li></ul>
      <p>Done 16 a day. Lead time 1.5 days. Cost each $2.69. Waits most: Review. Simulated.</p>
      <h2>Pilot</h2>
      <p>A reviewer agent reads every change before a person does.</p>
      <ul><li>New: Reviewer agent, Read the change, Checklist, Build to Reviewer agent, Reviewer agent to Review, Read the change to Checklist</li><li>Changed: nothing</li><li>Taken away: Build to Review</li></ul>
      <p>Done 16 a day, was 16 a day (the same). Lead time 1.5 days, was 1.5 days (the same). Cost each $3.58, was $2.69 (worse). Waits most: Review. Simulated.</p>
      <p>“A ticket, from the board to production” does not fit “Pilot” in 3 places.</p>
      <h2>Scale</h2>
      <p>Six reviewers at once, and a pipeline deploys what they approve.</p>
      <ul><li>New: Deploy pipeline, Learned rules, Review to Deploy pipeline, Deploy pipeline to Production, Read the change to Learned rules</li><li>Changed: Review: 6 at once (drawn: 1)</li><li>Taken away: Manual deploy, Checklist, Review to Manual deploy, Manual deploy to Production, Read the change to Checklist</li></ul>
      <p>Done 42 a day, was 16 a day (better). Lead time 6 h, was 1.5 days (better). Cost each $1.36, was $3.58 (better). Waits most: Review. Simulated.</p>
      <p>“A ticket, from the board to production” does not fit “Scale” in 3 places.</p>"
    `)
    const named = phasesFixture()
    named.name = 'A <b> & co'
    named.phases![0].name = 'To|day'
    const odd = readRoadmap(named)
    expect(roadmapHtml(odd)).toContain('<h1>A &lt;b&gt; &amp; co: roadmap</h1>')
    expect(roadmapMarkdown(odd)).toContain('| To\\|day |')
  })

  it('carries a shape that changes shape under "Changed" in the Markdown and in the table for a mail, its name escaped as a name under "New" is', () => {
    const turned = readRoadmap(phasesFixtureTurned())
    expect(roadmapMarkdown(turned)).toContain('\n- Changed: Review: changed to Database\n')
    expect(roadmapMarkdown(turned)).toContain('| Pilot | 3 shapes and 3 connectors | 1 change |')
    expect(roadmapHtml(turned)).toContain('<li>Changed: Review: changed to Database</li>')
    expect(roadmapHtml(turned)).toContain('<td>Pilot</td><td>3 shapes and 3 connectors</td><td>1 change</td>')
    const named = phasesFixtureTurned()
    const turns = String.fromCodePoint(0x202e)
    named.nodes.n_review.label = `${String.fromCodePoint(0x3c, 0x62, 0x3e, 0x26)}${turns}R`
    const said = `&lt;b&gt;&amp;${turns}R`
    const odd = roadmapHtml(readRoadmap(named))
    expect(odd).toContain(`<li>New: Ticket, Build, ${said}, `)
    expect(odd).toContain(`<li>Changed: ${said}: changed to Database</li>`)
    expect(odd).not.toContain(String.fromCodePoint(0x3c, 0x62, 0x3e))
  })

  it('writes a mark of Markdown in a name as it was typed: in the title, the table, the headings, the lists and what a phase is about', () => {
    const named = phasesFixture()
    named.name = 'Shop ![plan](a.png)'
    named.phases![0].name = '*To* <img src="b.png">'
    named.phases![0].about = '# Not a heading\n[more](c.html)'
    named.nodes.n_review.label = 'Review_1 ![x](d.png)'
    const text = roadmapMarkdown(readRoadmap(named))
    const lines = text.split('\n')
    expect(lines[0]).toBe('# Shop !\\[plan\\](a.png): roadmap')
    expect(lines).toContain('## \\*To\\* &lt;img src="b.png">')
    expect(lines.some((line) => line.startsWith('| \\*To\\* &lt;img src="b.png"> | '))).toBe(true)
    expect(text).toContain('\n\\# Not a heading\\\n\\[more\\](c.html)\n')
    expect(text).toContain('- New: Ticket, Build, Review\\_1 !\\[x\\](d.png), ')
    expect(text).toContain('\n| --- | --- |')
    expect(text).not.toMatch(/(?<!\\)\[|<img/)
  })

  it('says that a drawing with no phases has none', () => {
    const plain = readRoadmap(createDocument('Plain'))
    expect(roadmapMarkdown(plain)).toBe('# Plain: roadmap\n\nThis drawing has no phases yet.\n')
    expect(roadmapHtml(plain)).toBe('<h1>Plain: roadmap</h1>\n<p>This drawing has no phases yet.</p>')
  })
})

describe('a name of the drawing in the facts of a phase', () => {
  const roadmap = readRoadmap(phasesFixture())
  const empty = phasesFixture()
  for (const node of Object.values(empty.nodes)) node.phase ??= PILOT
  const nothingStarts = readRoadmap(empty)
  const withPhase = (of: typeof roadmap, name: string): typeof roadmap => ({ ...of, rows: of.rows.map((row) => (row.phase.id === TODAY ? { ...row, phase: { ...row.phase, name } } : row)) })
  const withScenario = (name: string): typeof roadmap => ({ ...roadmap, scenario: { ...roadmap.scenario!, name } })
  const problem = { ...roadmap.rows[0], problems: ['One place'] } as (typeof roadmap.rows)[number]

  it('says a phase on one line between one pair of marks that it cannot close, by its first 48 characters, a mark that is not seen by its number', () => {
    expectNameSaidSafely((name) => phaseFactSaid(withPhase(nothingStarts, name), TODAY, 'leadTime')?.say ?? '')
    expectNameSaidSafely((name) => problemsSaid(roadmap, { ...problem, phase: { ...problem.phase, name } }).join(' '))
  })

  it('says a scenario the same way and whole, so that the head of the roadmap loses no letter', () => {
    expectNameSaidSafely((name) => roadmapHead(withScenario(name)), { whole: true })
    expectNameSaidSafely((name) => phaseFactSaid(withScenario(name), SCALE, 'leadTime')?.from ?? '', { whole: true })
    expectNameSaidSafely((name) => problemsSaid(withScenario(name), problem).join(' '), { whole: true })
  })
})

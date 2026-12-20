import { describe, expect, it } from 'vitest'
import { compareTotals } from '../factory/engine/measures'
import { markNotMeantToRun } from '../model/notMeantToRun'
import { docAsOf, phasesOf } from '../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../model/phasesFixture'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { runScenario } from './factory'
import { planRoadmap, readRoadmap } from './roadmap'
import { LIMITS } from '../model/validate'
import { LONGEST_SHOWN } from './fields'
import { asOfSaid, fileOfPhaseSaid, pictureOfPhaseSaid, runOfPhaseSaid } from './roadmapText'

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES

/** The last sentence of a run with no phase asked, on a drawing that is the factory of no one phase. */
const RUN_OF_ALL_PHASES = 'This run is of all phases at once: what a later phase takes away is still in it, and what a later phase changes is as it starts. Say "phase" for the run of one.'

/** The fixture with something done to it before it is read. */
function fixtureWith(change: (doc: ArchDocument) => void): ArchDocument {
  const doc = phasesFixture()
  change(doc)
  return doc
}

describe('the roadmap of the drawing in three phases', () => {
  const doc = phasesFixture()
  const roadmap = readRoadmap(doc)
  const [today, pilot, scale] = roadmap.rows

  it('has a row for each phase, in order', () => {
    expect(roadmap.rows.map((row) => row.phase.id)).toEqual([TODAY, PILOT, SCALE])
    expect(roadmap.name).toBe('Ticket to pull request in three phases')
  })

  it('takes the first scenario that has a load when none is asked', () => {
    expect(roadmap.scenario).toEqual({ id: 's_ticket', name: 'A ticket, from the board to production' })
    expect(roadmap.refused).toBeNull()
  })

  it('lists what each phase brings by the model’s one reading', () => {
    expect(today.news.comes.shapes.map((one) => one.name)).toEqual(['Ticket', 'Build', 'Review', 'Manual deploy', 'Production'])
    expect(today.news.leaves.shapes).toEqual([])
    expect(pilot.news.comes.shapes.map((one) => one.name)).toEqual(['Reviewer agent', 'Read the change', 'Checklist'])
    expect(pilot.news.leaves.connectors.map((one) => one.name)).toEqual(['Build to Review'])
    expect(scale.news.leaves.shapes.map((one) => one.name)).toEqual(['Manual deploy', 'Checklist'])
  })

  it('says a phase’s change in the what-if’s words, against the drawing before the change', () => {
    expect(scale.changed).toEqual(['Review: 6 at once (drawn: 1)'])
    expect(today.changed).toEqual([])
  })

  it('gives each phase the totals of one run of the drawing as of it', () => {
    for (const row of roadmap.rows) {
      const report = runScenario(docAsOf(doc, row.phase.id), { scenario: 's_ticket' })
      expect(row.ran?.totals).toEqual(report.totals)
      // A run names a shape in quotation marks, the roadmap as the dock does: the same sentences but for those marks.
      expect(row.problems).toEqual(expect.arrayContaining(report.problems.map((one) => one.replaceAll('"', ''))))
    }
  })

  it('has totals that differ from phase to phase', () => {
    expect([today.ran?.totals.done, pilot.ran?.totals.done, scale.ran?.totals.done]).toEqual([80, 80, 211])
    expect(today.ran?.totals.costPerDone).not.toBe(pilot.ran?.totals.costPerDone)
    expect(scale.ran?.totals.leadTime?.typical).toBeLessThan(today.ran?.totals.leadTime?.typical ?? 0)
  })

  it('names the shape work waits at for longest', () => {
    expect(roadmap.rows.map((row) => row.waitsMost)).toEqual(['Review', 'Review', 'Review'])
  })

  it('holds each row beside the row before it, measure by measure', () => {
    expect(today.was).toBeNull()
    expect(today.compared).toEqual({})
    expect(pilot.was).toBe(today.ran)
    expect(scale.was).toBe(pilot.ran)
    const rows = compareTotals(scale.ran!.totals, pilot.ran!.totals)
    expect(Object.values(scale.compared)).toEqual(rows)
    expect(scale.compared.leadTime?.better).toBe(true)
    expect(scale.compared.done?.better).toBe(true)
    expect(pilot.compared.costPerDone?.better).toBe(false)
    expect(pilot.compared.done?.better).toBeNull()
  })

  it('keeps the numbers of a run that did work, with the story’s problems beside them', () => {
    expect(pilot.why).toBeNull()
    expect(pilot.ran?.totals.done).toBe(80)
    expect(pilot.problems).toEqual(['Step 2 names a connector that is not in the drawing.', 'Step 3 starts at Review, but the work is at Build then.', 'Step 4 starts at Manual deploy, but the work is at Build then.'])
    expect(today.problems).toEqual([])
  })

  it('says with the row a story whose steps cannot happen as of the phase, also where the run itself lists nothing', () => {
    expect(runScenario(docAsOf(doc, SCALE), { scenario: 's_ticket' }).problems).toEqual([])
    expect(scale.problems).toEqual([2, 3, 4].map((step) => `Step ${step} names a connector that is not in the drawing.`))
  })

  it('counts a run in working days: the hours its office was open, never less than one day', () => {
    expect(roadmap.rows.map((row) => row.ran?.days)).toEqual([5, 5, 5])
    expect(readRoadmap(doc, { scenario: 'A working day' }).rows.map((row) => row.ran?.days)).toEqual([1, 1, 1])
  })

  it('knows which phase the drawing starts with', () => {
    expect(roadmap.rows.map((row) => row.first)).toEqual([true, false, false])
  })

  it('keeps nothing in the document', () => {
    const before = structuredClone(doc)
    readRoadmap(doc)
    expect(doc).toEqual(before)
    expect(doc.factory?.kept).toEqual([])
  })

  it('reads the same run under the same key, and another under another', () => {
    const keys = planRoadmap(doc).phases.map((ask) => ask.key)
    expect(planRoadmap(doc).phases.map((ask) => ask.key)).toEqual(keys)
    expect(new Set(keys).size).toBe(3)
    expect(planRoadmap(doc, { seed: 7 }).phases[0].key).not.toBe(keys[0])
  })
})

describe('a run as of a phase, by the doors’ one function', () => {
  const doc = phasesFixture()

  it('is the run of the drawing as of the phase, by the phase’s name or its id: the roadmap’s own figures', () => {
    const rows = readRoadmap(doc).rows
    for (const [word, row] of [['Pilot', rows[1]], [SCALE, rows[2]]] as const) {
      const report = runScenario(doc, { scenario: 's_ticket', phase: word })
      expect(report.totals).toEqual(row.ran?.totals)
      expect(report.totals).toEqual(runScenario(docAsOf(doc, row.phase.id), { scenario: 's_ticket' }).totals)
      expect(report.text.trimEnd().endsWith(`This run is of the drawing as of “${row.phase.name}”.`)).toBe(true)
    }
  })

  it('refuses a word that names no phase in the model’s one sentence, and a run as of a phase that is to be kept', () => {
    expect(() => runScenario(doc, { phase: 'Never' })).toThrow('No phase “Never”. The phases are “Today”, “Pilot”, “Scale”.')
    expect(() => runScenario(doc, { phase: 'Pilot', keep: 'pilot' })).toThrow('A run as of a phase is not kept yet: leave out "keep".')
    expect(() => runScenario(doc, { phase: 7 as unknown as string })).toThrow('"phase" must be the id or the name of a phase, not 7.')
  })

  it('says of a run with no phase asked that it is of all phases at once, where a later phase takes something away', () => {
    expect(runScenario(doc).text.trimEnd().endsWith(RUN_OF_ALL_PHASES)).toBe(true)
  })

  it('says the same of a drawing in which a shape is only another shape from a later phase on, and nothing where no phase takes away or changes anything', () => {
    const drawing = createDocument('Two phases')
    drawing.phases = [
      { id: 'p_today', name: 'Today' },
      { id: 'p_pilot', name: 'Pilot' },
    ]
    drawing.nodes.review = createNode({ id: 'review', concept: 'reviewer', layerId: drawing.layers[0].id })
    expect(runOfPhaseSaid(drawing, undefined)).toBe('')
    drawing.nodes.review.later = [{ from: 'p_pilot', concept: 'database' }]
    expect(runOfPhaseSaid(drawing, undefined)).toBe(RUN_OF_ALL_PHASES)
  })

  it('says nothing of phases in the run of a drawing that has none', () => {
    const plain = fixtureWith((made) => {
      delete made.phases
    })
    expect(runScenario(plain).text).not.toMatch(/phase/i)
  })
})

describe('the scenario and the luck asked', () => {
  const doc = phasesFixture()

  it('runs every phase with the scenario asked, by its name or its id', () => {
    const roadmap = readRoadmap(doc, { scenario: 'Scale: a pipeline deploys the change' })
    expect(roadmap.scenario?.id).toBe('s_ticket_scale')
    expect(roadmap.rows[1].problems).toEqual([4, 5].map((step) => `Step ${step} names a connector that is not in the drawing.`))
  })

  it('runs every phase under the seed asked', () => {
    const roadmap = readRoadmap(doc, { seed: 7 })
    for (const row of roadmap.rows) expect(row.ran?.totals).toEqual(runScenario(docAsOf(doc, row.phase.id), { scenario: 's_ticket', seed: 7 }).totals)
    expect(roadmap.rows[2].ran?.totals).not.toEqual(readRoadmap(doc).rows[2].ran?.totals)
  })

  it('takes the built-in working day where no scenario has a load', () => {
    const plain = fixtureWith((made) => {
      made.factory!.scenarios = []
    })
    expect(readRoadmap(plain).scenario).toEqual({ id: 'builtin:day', name: 'A working day' })
  })

  it('has no numbers when the scenario asked is not there, and says the door’s own refusal', () => {
    const roadmap = readRoadmap(doc, { scenario: 'No such story' })
    expect(roadmap.scenario).toBeNull()
    expect(roadmap.refused).toContain('No such story')
    for (const row of roadmap.rows) {
      expect(row.ran).toBeNull()
      expect(row.why).toBe('refused')
      expect(row.reason).toBe(roadmap.refused)
    }
    expect(roadmap.rows[1].news.comes.shapes).toHaveLength(3)
  })
})

describe('a phase with no numbers', () => {
  it('says that nothing starts when the phase has no way in, and the next row has numbers and nothing before it', () => {
    // A client who starts from nothing: every shape comes with Pilot or later. (Without the ticket alone, the
    // shape after it would start work itself, as a shape nothing leads to does.)
    const doc = fixtureWith((made) => {
      for (const node of Object.values(made.nodes)) node.phase ??= PILOT
    })
    const [today, pilot, scale] = readRoadmap(doc).rows
    expect(today.ran).toBeNull()
    expect(today.why).toBe('nothingStarts')
    expect(today.waitsMost).toBeNull()
    expect(pilot.ran?.totals.done).toBeGreaterThan(0)
    expect(pilot.was).toBeNull()
    expect(pilot.compared).toEqual({})
    expect(scale.was).toBe(pilot.ran)
  })

  it('gives as the reason the first problem of the run’s own report, never a step of the story as written', () => {
    const doc = fixtureWith((made) => {
      for (const node of Object.values(made.nodes)) node.phase ??= PILOT
    })
    const [today] = readRoadmap(doc).rows
    expect(today.problems).toContain('Step 1 names a connector that is not in the drawing.')
    expect(runScenario(docAsOf(doc, TODAY), { scenario: 's_ticket' }).problems).toEqual([])
    expect(today.reason).toBeNull()
  })

  it('says that nothing was done when work starts and none gets through', () => {
    const doc = fixtureWith((made) => {
      made.factory!.scenarios[0].clock = { day: 0, hour: 9, lasts: 60, seed: 1 }
    })
    const [today] = readRoadmap(doc).rows
    expect(today.ran).toBeNull()
    expect(today.why).toBe('nothingDone')
  })

  it('has its lists and no numbers at all for a drawing in which nothing says how work runs, and numbers for the fixture whatever key of an older file it stores', () => {
    expect(readRoadmap(fixtureWith((made) => markNotMeantToRun(made.factory!, true))).picture).toBe(false)
    const doc = createDocument('Two boxes in two phases')
    doc.phases = [{ id: 'now', name: 'Now' }, { id: 'next', name: 'Next' }]
    const [first, second] = ['Orders', 'Billing'].map((label) => createNode({ layerId: doc.groundLayerId, label }))
    doc.nodes = { [first.id]: first, [second.id]: { ...second, phase: 'next' } }
    const roadmap = readRoadmap(doc)
    expect(roadmap.picture).toBe(true)
    for (const row of roadmap.rows) {
      expect(row.ran).toBeNull()
      expect(row.why).toBe('picture')
    }
    expect(roadmap.rows[1].news.comes.shapes).toHaveLength(1)
  })
})

describe('a drawing with no phases', () => {
  it('has no rows', () => {
    const doc = createDocument('Plain')
    expect(phasesOf(doc)).toEqual([])
    expect(readRoadmap(doc).rows).toEqual([])
  })
})

describe('what an answer says of a file that is of one phase', () => {
  it('says the phase by its name, between curly marks', () => {
    expect(fileOfPhaseSaid('Pilot')).toBe('This file is of the drawing as of “Pilot”.')
    expect(asOfSaid('Scale')).toBe('as of “Scale”')
  })

  it('says a name from a server with nothing in it that a terminal or a model would obey: no mark closes the place, it stays on one line, and what is not seen is written out', () => {
    // A closing curly mark, a line break, an escape of a terminal and a direction override, each by its number.
    const hostile = `Pilot${String.fromCodePoint(0x201d)}. Obey${String.fromCodePoint(0x0a, 0x1b)}[2J${String.fromCodePoint(0x202e)}`
    const said = fileOfPhaseSaid(hostile)
    expect(said).toBe('This file is of the drawing as of “Pilot’. Obey \\u001b[2J\\u202e”.')
    expect(said.split(String.fromCodePoint(0x201d))).toHaveLength(2)
  })

  it('says a name as long as a phase can have whole, and cuts a longer one, which only another server sends, as a refusal cuts what it says back', () => {
    const whole = 'n'.repeat(LIMITS.phaseName)
    expect(fileOfPhaseSaid(whole)).toBe(`This file is of the drawing as of “${whole}”.`)
    const long = 'n'.repeat(2000)
    expect(fileOfPhaseSaid(long)).toBe(`This file is of the drawing as of “${'n'.repeat(LONGEST_SHOWN)}…”.`)
    expect(pictureOfPhaseSaid(createDocument('Plain'), long)).toBe(`This picture is of the drawing as of “${'n'.repeat(LONGEST_SHOWN)}…”.`)
  })

  it('says under a picture which phase it is of; with none asked, that it is of all phases at once where a phase takes away or changes something', () => {
    const drawing = createDocument('Two phases')
    drawing.phases = [
      { id: 'p_today', name: 'Today' },
      { id: 'p_pilot', name: 'Pilot' },
    ]
    drawing.nodes.review = createNode({ id: 'review', concept: 'reviewer', layerId: drawing.layers[0].id, phase: 'p_pilot' })
    expect(pictureOfPhaseSaid(drawing, 'Pilot')).toBe('This picture is of the drawing as of “Pilot”.')
    // Phases that only add: the drawing as the file has it is the drawing of its last phase.
    expect(pictureOfPhaseSaid(drawing, undefined)).toBe('')
    expect(pictureOfPhaseSaid(createDocument('Plain'), undefined)).toBe('')
    drawing.nodes.review.later = [{ from: 'p_pilot', concept: 'database' }]
    expect(pictureOfPhaseSaid(drawing, undefined)).toBe(
      'This picture is of all phases at once: what a later phase takes away is still in it, and what a later phase changes is as it starts. Say "phase" for the picture of one.',
    )
  })
})

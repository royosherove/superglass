import { describe, expect, it } from 'vitest'
import type { FactoryRun, RunSummary } from '../model/types'
import { parseDocument, parseRun, readSummary, RunError, serializeDocument, serializeRun } from '../model/validate'
import { at, clone, expectSound, full, FULL, paths } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * What the model's first revision (docs/design/ai-factory-spec.md, 3.1 and 3.4) asks of a file: the new fields are
 * read and written as they are, and what was written before them still opens. The limits of 3.3 are tested where
 * the other limits are (`validate.factory.test.ts`).
 */

/** The camera of the complete fixture's step: a pose, as a saved view keeps one. */
const SHOT = { position: [120, 90, 160], target: [0, 0, 0], projection: 'orthographic', zoom: 1.5 }
const scenario = (input: Raw): Raw => at(input, 'factory', 'scenarios', 0)
const step = (input: Raw): Raw => at(scenario(input), 'steps', 0)
const kept = (input: Raw): Raw => at(input, 'factory', 'kept', 0)

/**
 * A kept run as it was written before the seven parts of its time: four parts, and none of the fields that came
 * with them or after them (`sent`). The four were then added up over the pieces of work that were done (seven, in
 * the fixture): for each one done 900 s of work, 200 of them a person's and 700 a machine's, and 300 s in line.
 */
function keptBefore(input: Raw): Raw {
  const run = kept(input)
  for (const key of ['version', 'part', 'whatIf', 'sent']) delete run[key]
  const totals = at(run, 'totals')
  delete totals.escaped
  totals.time = { working: 7 * 900, inLine: 7 * 300, onPeople: 7 * 200, onMachines: 7 * 700 }
  const row = at(run, 'stations', 'n_b')
  for (const key of ['waitedClosed', 'held', 'caught']) delete row[key]
  return run
}

describe('the fields of the first revision in a file', () => {
  it('are read as they are and written back as they were', () => {
    const { doc, repairs } = expectSound(full())
    expect(repairs).toBe(0)
    expect(doc.nodes.n_a.factory).toMatchObject({ flaws: 0.1, catches: 0.6 })
    expect(doc.edges.e_ab.factory).toMatchObject({ only: 'pull-request' })
    const read = doc.factory?.scenarios[0]
    expect(read?.starts[0].label).toBe('Acme, March close')
    expect(read?.steps[0]).toMatchObject({
      notes: 'Say why the ticket was opened.',
      shows: [{ node: 'n_a', diagram: 'g_inside' }],
      shot: { position: [120, 90, 160], target: [0, 0, 0], projection: 'orthographic', zoom: 1.5 },
    })
    expect(doc.factory?.kept[0]).toMatchObject({ version: 2, part: 'load', whatIf: { id: 'w_reviewers', name: 'A second reviewer' } })
    expect(doc.factory?.kept[0].totals).toMatchObject({ escaped: 1, time: FULL.factory.kept[0].totals.time })
    expect(doc.factory?.kept[0].stations.n_b).toMatchObject({ waitedClosed: 60, held: 10, caught: 1 })
    // In the file each stands where the key order puts it, whatever order it was set in.
    const text = serializeDocument(doc)
    expect(text).toContain('"resumes": true,\n        "flaws": 0.1,\n        "catches": 0.6,\n        "budget": 40,')
    expect(text).toContain('"on": "failed",\n        "only": "pull-request",\n        "share": 0.4,')
    expect(parseDocument(text).doc).toEqual(doc)
  })

  it('a step’s camera may be the whole diagram', () => {
    const input = full()
    step(input).shot = 'whole'
    const { doc, repairs } = expectSound(input)
    expect(repairs).toBe(0)
    expect(doc.factory?.scenarios[0].steps[0].shot).toBe('whole')
  })

  it('a camera written with negative zero is read with zero, a step’s and a saved view’s alike: what is in memory is what its file gives back', () => {
    // A file writes -0 as "0", so a pose that kept -0 was not the pose its own file gave back (the one reader
    // of a pose, `readPose`, read each of its numbers as it stood). Valid JSON, and nothing to repair.
    const input = full()
    step(input).shot = JSON.parse('{ "position": [-0, 5, 5], "target": [0, 0, -0], "projection": "perspective", "zoom": 1 }')
    at(input, 'views', 0).pose = JSON.parse('{ "position": [-0, 5, -0], "target": [0, -0, 0], "projection": "perspective", "zoom": 1 }')
    expect(Object.is(at(step(input), 'shot', 'position')[0], -0)).toBe(true)
    const { doc, repairs } = expectSound(input)
    expect(repairs).toBe(0)
    const shot = doc.factory?.scenarios[0].steps[0].shot
    if (shot === undefined || shot === 'whole') throw new Error('The step lost its camera.')
    for (const n of [...shot.position, ...shot.target, ...doc.views[0].pose.position, ...doc.views[0].pose.target]) expect(Object.is(n, -0)).toBe(false)
    expect(shot).toEqual({ position: [0, 5, 5], target: [0, 0, 0], projection: 'perspective', zoom: 1 })
    expect(doc.views[0].pose).toEqual({ position: [0, 5, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1 })
    // The document itself, not a copy of it through JSON: `toEqual` tells -0 from 0.
    expect(parseDocument(serializeDocument(doc)).doc).toEqual(doc)
  })

  it('a step’s camera that cannot be used is left out, and said', () => {
    const unusable = [
      // Nothing to look at: the camera stands where it looks.
      { position: [0, 0, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1 },
      { position: [1, 2], target: [0, 0, 0] },
      { position: [Number.NaN, 2, 3], target: [0, 0, 0], projection: 'perspective', zoom: 1 },
      { position: [1e9, 2, 3], target: [0, 0, 0] },
      { position: ['1', 2, 3], target: [0, 0, 0] },
      { target: [0, 0, 0] },
      {},
    ]
    for (const shot of unusable) {
      const input = full()
      step(input).shot = shot
      const { doc, warnings } = expectSound(input)
      expect('shot' in (doc.factory?.scenarios[0].steps[0] ?? {})).toBe(false)
      expect(warnings).toEqual(['Scenario "s_main", step "st_1": "shot" was ignored: its camera position is not usable.'])
    }
    const noPose: Array<[shot: unknown, said: string]> = [
      ['close', '"close"'],
      [7, '7'],
      [true, 'true'],
      [['whole'], 'a list'],
      ['WHOLE', '"WHOLE"'],
    ]
    for (const [shot, said] of noPose) {
      const input = full()
      step(input).shot = shot
      const { doc, warnings } = expectSound(input)
      expect('shot' in (doc.factory?.scenarios[0].steps[0] ?? {})).toBe(false)
      expect(warnings).toEqual([`Scenario "s_main", step "st_1": "shot" was ${said}, not "whole" or the pose of a camera; ignored.`])
    }
  })

  it('a step’s camera is read by the reader of a saved view’s: the same limits, the same words', () => {
    // What is wrong in the same way with the pose of a saved view and with the shot of a step.
    const damage: Array<[change: (pose: Raw) => void, said: (where: string, path: string) => string, kept: Partial<Record<'projection' | 'zoom', unknown>>]> = [
      [(pose) => (pose.zoom = 0), (where, path) => `${where}: "${path}.zoom" was 0, raised to 0.0001.`, { zoom: 0.0001 }],
      [(pose) => (pose.zoom = 1e9), (where, path) => `${where}: "${path}.zoom" was 1000000000, limited to 1000000.`, { zoom: 1_000_000 }],
      [(pose) => (pose.zoom = 'far'), (where, path) => `${where}: "${path}.zoom" was "far", not a usable number; used 1.`, { zoom: 1 }],
      [(pose) => (pose.projection = 'fisheye'), (where, path) => `${where}: "${path}.projection" was "fisheye", which is not allowed; used "perspective".`, { projection: 'perspective' }],
      [(pose) => delete pose.projection, (where, path) => `${where}: filled in the missing "${path}.projection".`, { projection: 'perspective' }],
      [(pose) => (pose.tilt = 3), () => 'Ignored the unknown property "tilt" on the camera of a step.', {}],
    ]
    for (const [change, said, kept] of damage) {
      const input = full()
      change(at(step(input), 'shot'))
      const shot = expectSound(input)
      expect(shot.warnings).toEqual([said('Scenario "s_main", step "st_1"', 'shot')])
      expect(shot.doc.factory?.scenarios[0].steps[0].shot).toEqual({ ...SHOT, ...kept })

      const other = full()
      change(at(other, 'views', 0, 'pose'))
      const view = expectSound(other)
      expect(view.warnings).toEqual([said('Saved view "v_1"', 'pose').replace('the camera of a step', 'the camera of a saved view')])
      expect(view.doc.views[0].pose).toEqual({ ...FULL.views[0].pose, ...kept })
    }
  })

  it('a shape that is not there leaves a step’s shows, with a warning; the list stays', () => {
    const input = full()
    step(input).shows = [{ node: 'n_a', diagram: 'g_inside' }, { node: 'n_gone', diagram: 'g_inside' }, 'n_a', { node: 'n_a' }]
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.scenarios[0].steps[0].shows).toEqual([{ node: 'n_a', diagram: 'g_inside' }, { node: 'n_a' }])
    expect(warnings).toEqual([
      'Scenario "s_main", step "st_1": shape 2 of "shows" was removed: the shape "n_gone" in diagram "g_inside" does not exist.',
      'Scenario "s_main", step "st_1": shape 3 of "shows" was removed: it was "n_a", not a reference to a shape.',
    ])
    const none = full()
    step(none).shows = [{ node: 'n_gone' }]
    expect(expectSound(none).doc.factory?.scenarios[0].steps[0].shows).toEqual([])
    const wrong = full()
    step(wrong).shows = 'n_a'
    const read = expectSound(wrong)
    expect('shows' in (read.doc.factory?.scenarios[0].steps[0] ?? {})).toBe(false)
    expect(read.warnings).toEqual(['Scenario "s_main", step "st_1": "shows" was "n_a", not a list of shapes; ignored.'])
  })

  it('an expectation may measure the longest wait, the share that was done and what escaped', () => {
    for (const measure of ['longestWait', 'doneShare', 'escaped']) {
      const input = full()
      at(scenario(input), 'expects', 0).measure = measure
      const { doc, repairs } = expectSound(input)
      expect(repairs).toBe(0)
      expect(doc.factory?.scenarios[0].expects[0].measure).toBe(measure)
    }
  })
})

describe('a file written with hours "never"', () => {
  it('opens, read as "closed", with nothing said and no repair counted', () => {
    const input = full()
    at(input, 'nodes', 'n_a', 'factory').hours = 'never'
    at(scenario(input), 'changes', 0, 'set').hours = 'never'
    at(scenario(input), 'whatIfs', 0, 'changes', 0, 'set').hours = 'never'
    const { doc, warnings, repairs } = expectSound(input)
    expect(warnings).toEqual([])
    expect(repairs).toBe(0)
    expect(doc.nodes.n_a.factory?.hours).toBe('closed')
    expect(doc.factory?.scenarios[0].changes[0].set).toMatchObject({ hours: 'closed' })
    expect(doc.factory?.scenarios[0].whatIfs?.[0].changes[0].set).toMatchObject({ hours: 'closed' })
    expect(serializeDocument(doc)).not.toContain('never')
  })

  it('any other word for the hours is still left out, and said', () => {
    const input = full()
    at(input, 'nodes', 'n_a', 'factory').hours = 'sometimes'
    const { doc, repairs } = expectSound(input)
    expect(repairs).toBe(1)
    expect('hours' in (doc.nodes.n_a.factory ?? {})).toBe(false)
  })
})

describe('a kept run of before the seven parts of its time', () => {
  it('opens with no repair: what machines worked is working, what people worked is with people, the rest 0', () => {
    const input = full()
    keptBefore(input)
    const { doc, warnings, repairs } = expectSound(input)
    expect(warnings).toEqual([])
    expect(repairs).toBe(0)
    const run = doc.factory?.kept[0] as RunSummary
    expect(run.version).toBe(2)
    expect(run.part).toBe('load')
    expect('whatIf' in run).toBe(false)
    // Each part is the average for one piece of work done, as a record of now has it: the sum of then over the 7 done.
    expect(run.totals.done).toBe(7)
    expect(run.totals.time).toEqual({ working: 700, withPeople: 200, forPeople: 0, closed: 0, inLine: 300, forMachines: 0, held: 0 })
    // The parts add up to what working and waiting in line came to before, for one piece of work.
    expect(Object.values(run.totals.time).reduce((sum, part) => sum + part, 0)).toBe(900 + 300)
    expect(run.totals.escaped).toBe(0)
    expect(run.stations.n_b).toMatchObject({ waitedClosed: 0, held: 0, caught: 0 })
    // What it came to otherwise stands as it was written.
    expect(run.totals.leadTime).toEqual(FULL.factory.kept[0].totals.leadTime)
    expect(run.totals.peopleTime).toBe(FULL.factory.kept[0].totals.peopleTime)
    expect(run.name).toBe('Before')
    expect(run.seed).toBe(7)
    // Its fingerprint is emptied: the factory's rules have changed since, so it cannot be worked out again (3.4).
    expect(run.basis).toBe('')
  })

  it('its time was a sum over the work that was done and is read as the average for one piece of it', () => {
    /** The time of the kept run of before, with `done` pieces of work done and these four sums. */
    const timeOf = (done: unknown, time: Raw): RunSummary['totals']['time'] | undefined => {
      const input = full()
      const totals = at(keptBefore(input), 'totals')
      Object.assign(totals, { done, time })
      return expectSound(input).doc.factory?.kept[0]?.totals.time
    }
    const none = { forPeople: 0, closed: 0, forMachines: 0, held: 0 }
    // 113 done: a run of today says the time of one, and so does this one now.
    expect(timeOf(113, { working: 113 * 60, inLine: 113 * 30, onPeople: 113 * 20, onMachines: 113 * 40 })).toEqual({ ...none, working: 40, withPeople: 20, inLine: 30 })
    // One done: the sum is the average.
    expect(timeOf(1, { working: 60, inLine: 30, onPeople: 20, onMachines: 40 })).toEqual({ ...none, working: 40, withPeople: 20, inLine: 30 })
    // A sum that does not divide evenly is the number it is, and a file gives it back as it was read.
    const uneven = full()
    Object.assign(at(keptBefore(uneven), 'totals'), { done: 3, time: { working: 100, inLine: 10, onPeople: 0, onMachines: 100 } })
    const read = expectSound(uneven).doc
    expect(read.factory?.kept[0].totals.time).toEqual({ ...none, working: 100 / 3, withPeople: 0, inLine: 10 / 3 })
    expect(parseDocument(serializeDocument(read)).doc).toEqual(read)
    // Nothing done: nothing was added up, and nothing is divided (never by 0). A file that says nothing was done
    // and has sums all the same keeps them as they were written.
    expect(timeOf(0, { working: 0, inLine: 0, onPeople: 0, onMachines: 0 })).toEqual({ ...none, working: 0, withPeople: 0, inLine: 0 })
    expect(timeOf(0, { working: 60, inLine: 30, onPeople: 20, onMachines: 40 })).toEqual({ ...none, working: 40, withPeople: 20, inLine: 30 })
    // A count that is no count of pieces of work (the engine never wrote one): the parts stand as written, and
    // every one of them is still a number a record may hold.
    expect(timeOf(0.001, { working: 1e15, inLine: 1e15, onPeople: 0, onMachines: 1e15 })).toEqual({ ...none, working: 1e15, withPeople: 0, inLine: 1e15 })
    // A count that is not a number leaves the record out, as it always did, with that as the reason.
    const odd = full()
    at(keptBefore(odd), 'totals').done = 'seven'
    expect(expectSound(odd).warnings).toEqual(['Kept run "r_1" was removed: "totals.done" was "seven", not a number from 0 to 1000000000000000. A record of a run is kept as it was or not at all.'])
  })

  it('is held to what a record was then: what version 2 added is a property it does not know', () => {
    const input = full()
    const run = keptBefore(input)
    Object.assign(run, { part: 'lead', whatIf: { id: 'w_reviewers', name: 'A second reviewer' } })
    at(run, 'totals').escaped = 3
    at(run, 'stations', 'n_b').caught = 2
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.kept[0]).toMatchObject({ version: 2, part: 'load', totals: { escaped: 0 }, stations: { n_b: { caught: 0 } } })
    expect('whatIf' in (doc.factory?.kept[0] ?? {})).toBe(false)
    expect(warnings).toEqual([
      'Ignored the unknown property "escaped" on the totals of a kept run of version 1.',
      'Ignored the unknown property "caught" on the totals of a shape in a kept run of version 1.',
      'Ignored the unknown property "part" on a kept run of version 1.',
      'Ignored the unknown property "whatIf" on a kept run of version 1.',
    ])
  })

  it('a record is of one version or of the other: seven parts with no version, or four parts in version 2, is no record', () => {
    const REST = 'A record of a run is kept as it was or not at all.'
    // No version, and the seven parts of version 2: the four parts of version 1 are missing.
    const seven = full()
    delete kept(seven).version
    expect(expectSound(seven).warnings).toEqual([`Kept run "r_1" was removed: "totals.time.onMachines" is missing. ${REST}`])
    // Version 2, and the four parts of version 1.
    const four = full()
    at(kept(four), 'totals').time = { working: 900, inLine: 300, onPeople: 200, onMachines: 700 }
    expect(expectSound(four).warnings).toEqual([`Kept run "r_1" was removed: "totals.time.withPeople" is missing. ${REST}`])
    // An old record's fingerprint is still held to be one before it is emptied, and its four parts to be numbers.
    const basis = full()
    keptBefore(basis).basis = 12
    expect(expectSound(basis).warnings).toEqual([`Kept run "r_1" was removed: "basis" was 12, not the fingerprint of a factory. ${REST}`])
    const sum = full()
    at(keptBefore(sum), 'totals', 'time').working = 'all of it'
    expect(expectSound(sum).warnings).toEqual([`Kept run "r_1" was removed: "totals.time.working" was "all of it", not a number from 0 to 1000000000000000. ${REST}`])
  })

  it('a kept run of version 2 says everything version 2 has, or is left out with what is missing', () => {
    const REST = 'A record of a run is kept as it was or not at all.'
    const missing: Array<[path: string[], said: string]> = [
      [['part'], '"part" is missing'],
      [['totals', 'escaped'], '"totals.escaped" is missing'],
      [['stations', 'n_b', 'waitedClosed'], '"stations.n_b.waitedClosed" is missing'],
      [['stations', 'n_b', 'held'], '"stations.n_b.held" is missing'],
      [['stations', 'n_b', 'caught'], '"stations.n_b.caught" is missing'],
      [['totals', 'time', 'forPeople'], '"totals.time.forPeople" is missing'],
    ]
    for (const [path, said] of missing) {
      const input = full()
      delete at(kept(input), ...path.slice(0, -1))[path[path.length - 1]]
      const { doc, warnings } = expectSound(input)
      expect(doc.factory?.kept).toEqual([])
      expect(warnings).toEqual([`Kept run "r_1" was removed: ${said}. ${REST}`])
    }
    const wrong: Array<[path: string[], value: unknown, said: string]> = [
      [['totals', 'escaped'], -1, '"totals.escaped" was -1, not a number from 0 to 1000000000000000'],
      [['totals', 'escaped'], '1', '"totals.escaped" was "1", not a number from 0 to 1000000000000000'],
      [['stations', 'n_b', 'caught'], Number.NaN, '"stations.n_b.caught" was NaN, not a number from 0 to 1000000000000000'],
      [['stations', 'n_b', 'held'], [], '"stations.n_b.held" was a list, not a number from 0 to 1000000000000000'],
      [['totals', 'time', 'closed'], true, '"totals.time.closed" was true, not a number from 0 to 1000000000000000'],
      [['part'], 'half', '"part" was "half", which is not allowed'],
      [['version'], 3, '"version" was 3, not 2'],
      [['version'], '2', '"version" was "2", not 2'],
      [['version'], 1, '"version" was 1, not 2'],
      [['whatIf'], 'faster', '"whatIf" was "faster", not an object'],
      [['whatIf', 'id'], 'no id!', '"whatIf.id" was "no id!", not an id'],
    ]
    for (const [path, value, said] of wrong) {
      const input = full()
      at(kept(input), ...path.slice(0, -1))[path[path.length - 1]] = value
      const { doc, warnings } = expectSound(input)
      expect(doc.factory?.kept).toEqual([])
      expect(warnings).toEqual([`Kept run "r_1" was removed: ${said}. ${REST}`])
    }
  })

  it('is written back with the seven parts, and reads the same again', () => {
    const input = full()
    keptBefore(input)
    const { doc } = parseDocument(input)
    const text = serializeDocument(doc)
    expect(text).not.toContain('onPeople')
    expect(text).toContain('"version": 2')
    expect(parseDocument(text).doc).toEqual(doc)
  })

  it('is left out, as any record that cannot be read is, when one of its four parts is not a number', () => {
    const input = full()
    at(keptBefore(input), 'totals', 'time').onMachines = 'a lot'
    const { doc, warnings } = expectSound(input)
    expect(doc.factory?.kept).toEqual([])
    expect(warnings).toEqual(['Kept run "r_1" was removed: "totals.time.onMachines" was "a lot", not a number from 0 to 1000000000000000. A record of a run is kept as it was or not at all.'])
  })

  it('a kept run may say how many starts a person sent while watching, and nothing is said of one that does not', () => {
    type Sent = RunSummary & { sent?: number }
    // The complete fixture says it (2), so the sweeps go through it. One that does not: nothing is read, nothing
    // is written, nothing is said.
    expect((expectSound(full()).doc.factory?.kept[0] as Sent | undefined)?.sent).toBe(2)
    const silent = full()
    delete kept(silent).sent
    const without = expectSound(silent)
    expect(without.repairs).toBe(0)
    expect('sent' in (without.doc.factory?.kept[0] ?? {})).toBe(false)
    expect(serializeDocument(without.doc)).not.toContain('"sent"')
    // One that says it keeps it, after the what-if in the file, and reads the same again.
    for (const sent of [0, 2]) {
      const input = full()
      kept(input).sent = sent
      const { doc, warnings } = expectSound(input)
      expect(warnings).toEqual([])
      const read: Sent | undefined = doc.factory?.kept[0]
      expect(read?.sent).toBe(sent)
      const text = serializeDocument(doc)
      expect(text).toMatch(new RegExp(`"whatIf": \\{ "id": "w_reviewers", "name": "A second reviewer" \\},\\n\\s+"sent": ${sent},\\n\\s+"keptAt": `))
      expect(parseDocument(text).doc).toEqual(doc)
      // `readSummary` is the same reader.
      expect((readSummary(kept(input)) as Sent).sent).toBe(sent)
    }
    // Negative zero is zero, as a file would give it back.
    const zero = full()
    kept(zero).sent = -0
    const none: Sent | undefined = expectSound(zero).doc.factory?.kept[0]
    expect(Object.is(none?.sent, 0)).toBe(true)
    // A record is kept as it was or not at all: what is no whole number from 0 up leaves the run out, and says why.
    const wrong: Array<[value: unknown, said: string]> = [[-1, '-1'], [0.5, '0.5'], ['2', '"2"'], [false, 'false'], [[], 'a list']]
    for (const [value, said] of wrong) {
      const input = full()
      kept(input).sent = value
      const { doc, warnings } = expectSound(input)
      expect(doc.factory?.kept).toEqual([])
      expect(warnings).toEqual([`Kept run "r_1" was removed: "sent" was ${said}, not a whole number from 0 up. A record of a run is kept as it was or not at all.`])
      expect(() => readSummary(kept(input))).toThrow(`This kept run cannot be read: "sent" was ${said}, not a whole number from 0 up. A record of a run is kept as it was or not at all.`)
    }
    // A kept run of before the first revision is held to what a record was then: it does not know the word.
    const old = full()
    keptBefore(old).sent = 2
    const read = expectSound(old)
    expect('sent' in (read.doc.factory?.kept[0] ?? {})).toBe(false)
    expect(read.warnings).toEqual(['Ignored the unknown property "sent" on a kept run of version 1.'])
  })

  it('a kept run says a part and a version it knows, or is left out', () => {
    const lead = full()
    kept(lead).part = 'lead'
    expect(expectSound(lead).doc.factory?.kept[0].part).toBe('lead')
    const odd = full()
    kept(odd).part = 'half'
    expect(expectSound(odd).doc.factory?.kept).toEqual([])
    const later = full()
    kept(later).version = 3
    expect(expectSound(later).doc.factory?.kept).toEqual([])
  })
})

describe('a run file of before the first revision', () => {
  /** A small run as the engine wrote one before: no `engine`, `part` or `names`, four parts of time. */
  function before(): Raw {
    const run: FactoryRun = {
      format: 'superglass-run',
      version: 1,
      id: 'r_old',
      source: 'simulated',
      scenario: clone(FULL.factory.scenarios[0]),
      seed: 7,
      asDrawn: false,
      basis: 'f1-0123456789abcdef',
      engine: 2,
      part: 'lead',
      names: {},
      ended: 600,
      stopped: 'finished',
      items: [{ id: 0, case: 0, parent: null, call: false, kinds: [[0, 'task']], born: 0, ended: 600, fate: 'done', into: null, outcome: 'done', count: 1, cost: 1, tokens: 10 }],
      spans: [
        { id: 0, item: 0, case: 0, kind: 'hold', at: 'n_b', start: 0, end: 60, reason: 'timer' },
        { id: 1, item: 0, case: 0, kind: 'work', at: 'n_b', start: 60, end: 600, outcome: 'done', lap: 1, by: 'agent' },
      ],
      marks: [],
      totals: { ...clone(FULL.factory.kept[0].totals), started: 1, done: 1, failed: 0, dropped: 0, open: 0 },
      stations: clone(FULL.factory.kept[0].stations),
      checks: [],
    }
    const raw = clone(run) as unknown as Raw
    for (const key of ['engine', 'part', 'names']) delete raw[key]
    const totals = at(raw, 'totals')
    delete totals.escaped
    totals.time = { working: 540, inLine: 60, onPeople: 0, onMachines: 540 }
    for (const key of ['waitedClosed', 'held', 'caught']) delete at(raw, 'stations', 'n_b')[key]
    return raw
  }

  it('opens: worked out under the first rules, the whole load, no names, its time in seven parts', () => {
    const run = parseRun(before())
    expect(run.engine).toBe(1)
    expect(run.part).toBe('load')
    expect(run.names).toEqual({})
    expect('whatIf' in run).toBe(false)
    expect(run.totals.time).toEqual({ working: 540, withPeople: 0, forPeople: 0, closed: 0, inLine: 60, forMachines: 0, held: 0 })
    expect(run.totals.escaped).toBe(0)
    expect(run.stations.n_b).toMatchObject({ waitedClosed: 0, held: 0, caught: 0 })
    // Written again it has what it lacked, and reads the same.
    const text = serializeRun(run)
    expect(text).toContain('"engine": 1,\n  "part": "load",\n')
    expect(text).toContain('\n  "names": {},\n')
    expect(parseRun(text)).toEqual(run)
  })

  it('its time, too, was a sum over the work that was done and is read as the average for one piece of it', () => {
    const raw = before()
    // A second piece of work, done as the first was: the four parts of then are the sums over the two.
    const items = raw.items as Raw[]
    items.push({ ...clone(items[0]), id: 1, case: 1 })
    ;(raw.spans as Raw[]).push({ id: 2, item: 1, case: 1, kind: 'work', at: 'n_b', start: 60, end: 600, outcome: 'done', lap: 1, by: 'agent' })
    Object.assign(at(raw, 'totals'), { started: 2, done: 2, time: { working: 1080, inLine: 120, onPeople: 80, onMachines: 1000 } })
    const run = parseRun(raw)
    expect(run.totals.done).toBe(2)
    expect(run.totals.time).toEqual({ working: 500, withPeople: 40, forPeople: 0, closed: 0, inLine: 60, forMachines: 0, held: 0 })
    // The same mapping as a kept run of then gets (`readSummary`): one reader of what a record came to.
    const summary = clone(FULL.factory.kept[0]) as unknown as Raw
    for (const key of ['version', 'part', 'whatIf']) delete summary[key]
    summary.totals = clone(raw.totals)
    for (const key of ['waitedClosed', 'held', 'caught']) delete at(summary, 'stations', 'n_b')[key]
    expect(readSummary(summary).totals).toEqual(run.totals)
    // Written again it is a record of now, and reads the same.
    expect(parseRun(serializeRun(run))).toEqual(run)
  })

  it('a hold by a timer is read and written as one', () => {
    const run = parseRun(before())
    expect(run.spans[0]).toMatchObject({ kind: 'hold', reason: 'timer' })
    expect(serializeRun(run)).toContain('"reason":"timer"')
  })

  it('is held to what a run file was then: a part and names it says without the engine\'s version are not read', () => {
    const odd = before()
    Object.assign(odd, { part: 'lead', names: { n_b: 'Reviewer' }, whatIf: { id: 'w_1', name: 'Faster' }, sent: 1 })
    at(odd, 'totals').escaped = 1
    const run = parseRun(odd)
    expect(run).toMatchObject({ engine: 1, part: 'load', names: {}, totals: { escaped: 0 } })
    expect('whatIf' in run).toBe(false)
    expect('sent' in run).toBe(false)
    // The seven parts with no engine's version are not the four a file of then has.
    const seven = before()
    at(seven, 'totals').time = clone(FULL.factory.kept[0].totals.time)
    expect(() => parseRun(seven)).toThrow('This run cannot be opened: its "totals.time.onMachines" is missing. A record of a run is opened as it was written or not at all.')
  })
})

describe('a run file of the first revision', () => {
  /** The same small run as the engine writes one now. */
  function now(): Raw {
    const run = parseRun(serializeRun(parseRun(clone(RUN_NOW))))
    return clone(run) as unknown as Raw
  }
  const RUN_NOW: FactoryRun = {
    format: 'superglass-run',
    version: 1,
    id: 'r_now',
    source: 'simulated',
    scenario: clone(FULL.factory.scenarios[0]),
    seed: 7,
    asDrawn: false,
    basis: 'f2-0123456789abcdef',
    engine: 2,
    part: 'lead',
    whatIf: { id: 'w_reviewers', name: 'A second reviewer' },
    names: { n_b: 'Reviewer', 'n_a/e_ab': 'to review' },
    ended: 600,
    stopped: 'finished',
    items: [{ id: 0, case: 0, parent: null, call: false, kinds: [[0, 'task']], born: 0, ended: 600, fate: 'done', into: null, outcome: 'done', count: 1, cost: 1, tokens: 10, flawed: true }],
    spans: [
      { id: 0, item: 0, case: 0, kind: 'hold', at: 'n_b', start: 0, end: 60, reason: 'timer' },
      { id: 1, item: 0, case: 0, kind: 'work', at: 'n_b', start: 60, end: 600, outcome: 'done', lap: 1, by: 'agent' },
    ],
    marks: [],
    totals: { ...clone(FULL.factory.kept[0].totals), started: 1, done: 1, failed: 0, dropped: 0, open: 0, escaped: 1 },
    stations: clone(FULL.factory.kept[0].stations),
    checks: [],
  }
  const REST = 'A record of a run is opened as it was written or not at all.'

  it('reads back as it was written: the rules, the part, the what-if, the names, what is flawed, a hold by a timer', () => {
    const run = parseRun(serializeRun(RUN_NOW))
    expect(run).toEqual(RUN_NOW)
    expect(run.items[0].flawed).toBe(true)
    expect(run.totals.escaped).toBe(1)
    expect(run.stations.n_b).toMatchObject({ waitedClosed: 60, held: 10, caught: 1 })
  })

  it('says a part it knows, the rules it was worked out under and names by the ids of a run, or is refused with the sentence', () => {
    const refusals: Array<[damage: (run: Raw) => void, said: string]> = [
      [(run) => (run.part = 'half'), 'its "part" was "half", which is not allowed'],
      [(run) => delete run.part, 'its "part" is missing'],
      [(run) => (run.engine = 'two'), 'its "engine" was "two", not the version of the engine\'s rules (a whole number from 1 up)'],
      [(run) => (run.engine = 0), 'its "engine" was 0, not the version of the engine\'s rules (a whole number from 1 up)'],
      [(run) => (run.engine = 1.5), 'its "engine" was 1.5, not the version of the engine\'s rules (a whole number from 1 up)'],
      [(run) => delete run.names, 'its "names" is missing'],
      [(run) => (run.names = ['Reviewer']), 'its "names" was a list, not an object'],
      [(run) => (run.names = { 'n b': 'Reviewer' }), 'its "names" names "n b", which is not the id of a shape or a connector of a run'],
      [(run) => (run.names = JSON.parse('{ "__proto__": "Reviewer" }')), 'its "names" names "__proto__", which is not the id of a shape or a connector of a run'],
      [(run) => (at(run, 'names').n_b = 7), 'its "names.n_b" was 7, not text'],
      [(run) => (at(run, 'names').n_b = { label: 'Reviewer' }), 'its "names.n_b" was an object, not text'],
      [(run) => (at(run, 'names').n_b = null), 'its "names.n_b" was empty, not text'],
      [(run) => (run.whatIf = 'faster'), 'its "whatIf" was "faster", not an object'],
      [(run) => (at(run, 'whatIf').id = ''), 'its "whatIf.id" was "", not an id'],
      [(run) => (at(run, 'items', 0).flawed = 'yes'), 'its "items.0.flawed" was "yes", not true or false'],
      [(run) => (at(run, 'spans', 0).reason = 'nap'), 'its "spans.0.reason" was "nap", which is not allowed'],
      [(run) => delete at(run, 'totals').escaped, 'its "totals.escaped" is missing'],
      [(run) => (at(run, 'totals').escaped = -1), 'its "totals.escaped" was -1, not a number from 0 to 1000000000000000'],
      [(run) => delete at(run, 'stations', 'n_b').caught, 'its "stations.n_b.caught" is missing'],
      [(run) => (at(run, 'stations', 'n_b').held = '10'), 'its "stations.n_b.held" was "10", not a number from 0 to 1000000000000000'],
      [(run) => (at(run, 'stations', 'n_b').waitedClosed = Number.NaN), 'its "stations.n_b.waitedClosed" was NaN, not a number from 0 to 1000000000000000'],
      [(run) => (at(run, 'totals', 'time').held = null), 'its "totals.time.held" is missing'],
      // More flawed work escaped than work was done: the parts do not agree.
      [(run) => (at(run, 'totals').escaped = 2), 'its totals say 2 pieces of work escaped flawed, and only 1 was done'],
    ]
    for (const [damage, said] of refusals) {
      const input = now()
      damage(input)
      let error: unknown
      try {
        parseRun(input)
      } catch (thrown) {
        error = thrown
      }
      expect(error, said).toBeInstanceOf(RunError)
      expect((error as RunError).kind).toBe('unsound')
      expect((error as RunError).message).toBe(`This run cannot be opened: ${said}. ${REST}`)
    }
  })

  it('may say how many of its starts a person sent while watching, and says nothing when it does not', () => {
    type Sent = FactoryRun & { sent?: number }
    // A record that does not say it: none is read, and none is written.
    const none: Sent = parseRun(now())
    expect('sent' in none).toBe(false)
    expect(serializeRun(none)).not.toContain('"sent"')
    // One that does: kept as it was written, after the what-if, and read back the same.
    for (const sent of [0, 1, 3, 10_000]) {
      const input = now()
      input.sent = sent
      const run: Sent = parseRun(input)
      expect(run.sent).toBe(sent)
      const text = serializeRun(run)
      expect(text).toContain(`"whatIf": { "id": "w_reviewers", "name": "A second reviewer" },\n  "sent": ${sent},\n  "seed": 7,`)
      expect(parseRun(text)).toEqual(run)
    }
    // JSON null says "not there", as in every optional place.
    const empty = now()
    empty.sent = null
    expect('sent' in parseRun(empty)).toBe(false)
    // What is no whole number from 0 up refuses the file, with the sentence.
    const wrong: Array<[value: unknown, said: string]> = [[-1, '-1'], [1.5, '1.5'], ['2', '"2"'], [true, 'true'], [[2], 'a list'], [{ count: 2 }, 'an object'], [Number.NaN, 'NaN'], [1e300, '1e+300']]
    for (const [value, said] of wrong) {
      const input = now()
      input.sent = value
      expect(() => parseRun(input), said).toThrow(`This run cannot be opened: its "sent" was ${said}, not a whole number from 0 up. ${REST}`)
    }
    // Only an own property is read.
    expect('sent' in parseRun(Object.assign(Object.create({ sent: 4 }) as Raw, now()))).toBe(false)
  })

  it('keeps a name as one line of text, cleaned as words are and never refused for what it says', () => {
    const input = now()
    const long = 'x'.repeat(10_001)
    at(input, 'names').n_b = 'Review\nboard\u0000 \ttwo'
    at(input, 'names')['n_a/e_ab'] = long
    at(input, 'names').n_c = ''
    const run = parseRun(input)
    // Line breaks and tabs become a space, what has no place in text goes, and a name is no longer than a label.
    expect(run.names).toEqual({ n_b: 'Review board  two', 'n_a/e_ab': 'x'.repeat(10_000), n_c: '' })
    // Written and read again it is the same.
    expect(parseRun(serializeRun(run))).toEqual(run)
  })
})

describe('readSummary reads the summary of a run strictly (docs/design/ai-factory-spec.md, 3.4)', () => {
  const summary = (): Raw => clone(FULL.factory.kept[0]) as unknown as Raw
  const REST = 'A record of a run is kept as it was or not at all.'

  /** What `readSummary` makes of the input: the summary, or the refusal. Anything else thrown fails the test. */
  function reading(input: unknown): { summary: RunSummary } | { refused: RunError } {
    try {
      return { summary: readSummary(input) }
    } catch (error) {
      if (!(error instanceof RunError)) throw error
      expect(error.message).toMatch(/^This /)
      expect(error.message.length).toBeLessThan(500)
      expect(error.message).not.toMatch(/[\n\r]/)
      return { refused: error }
    }
  }
  function refusal(input: unknown): RunError {
    const result = reading(input)
    if (!('refused' in result)) throw new Error('The summary was read.')
    return result.refused
  }

  it('with version 2: as it is, in a fresh object', () => {
    const input = summary()
    const read = readSummary(input)
    expect(read).toEqual(FULL.factory.kept[0])
    expect(read).not.toBe(input)
    expect(read.totals).not.toBe(input.totals)
    // It is the reader of a document's kept runs: both give the same.
    expect(read).toEqual(parseDocument(full()).doc.factory?.kept[0])
    // A summary that ran the lead, with no what-if, of a scenario this build does not have.
    const lead = summary()
    Object.assign(lead, { part: 'lead', scenarioId: 'builtin:day' })
    delete lead.whatIf
    expect(readSummary(lead)).toMatchObject({ part: 'lead', scenarioId: 'builtin:day' })
    expect('whatIf' in readSummary(lead)).toBe(false)
  })

  it('without version: made version 2, the load, nothing escaped, each shape\'s three new numbers 0, its basis emptied, its time by the one mapping', () => {
    const input = full()
    const old = keptBefore(input)
    const read = readSummary(old)
    expect(read).toMatchObject({ id: 'r_1', name: 'Before', version: 2, part: 'load', basis: '', seed: 7, asDrawn: true, keptAt: '2026-11-22T10:00:00.000Z' })
    expect('whatIf' in read).toBe(false)
    expect(read.totals.escaped).toBe(0)
    // What agents, code and systems worked is `working`, what people worked `withPeople`, in line as it was, the
    // rest 0; and each the average for one of the 7 pieces of work done, where the record of then had their sum.
    expect(read.totals.time).toEqual({ working: 700, withPeople: 200, forPeople: 0, closed: 0, inLine: 300, forMachines: 0, held: 0 })
    expect(Object.values(read.totals.time).reduce((sum, part) => sum + part, 0)).toBe(900 + 300)
    expect(read.stations.n_b).toMatchObject({ arrived: 10, finished: 9, waited: 400, waitedClosed: 0, held: 0, caught: 0 })
    // The same mapping as a document's kept run gets, and as a run file of then gets.
    expect(read).toEqual(parseDocument(input).doc.factory?.kept[0])
    // Read again as version 2 it is itself.
    expect(readSummary(clone(read))).toEqual(read)
  })

  it('refuses what is not the summary of a run, with a sentence', () => {
    for (const [input, found] of [[null, 'empty'], ['{}', '"{}"'], [7, '7'], [[], 'a list'], [undefined, 'empty']] as const) {
      const error = refusal(input)
      expect(error.kind).toBe('not-a-run')
      expect(error.message).toBe(`This is not a kept run of a Superglass diagram: expected the summary of a run, found ${found}.`)
    }
    const flaws: Array<[damage: (input: Raw) => void, said: string]> = [
      [(input) => delete input.id, '"id" is missing'],
      [(input) => (input.id = 'no id!'), '"id" was "no id!", not an id'],
      [(input) => (input.version = 3), '"version" was 3, not 2'],
      [(input) => (input.part = 'half'), '"part" was "half", which is not allowed'],
      [(input) => (input.seed = 0.5e300), '"seed" was 5e+299, not a number from -9007199254740991 to 9007199254740991'],
      [(input) => (input.keptAt = 'yesterday'), '"keptAt" was "yesterday", not a date and time like "2026-11-23T09:00:00.000Z"'],
      [(input) => (at(input, 'totals').cost = Number.NaN), '"totals.cost" was NaN, not a number from 0 to 1000000000000000'],
      [(input) => (at(input, 'totals').escaped = '1'), '"totals.escaped" was "1", not a number from 0 to 1000000000000000'],
      [(input) => delete at(input, 'totals', 'time').forMachines, '"totals.time.forMachines" is missing'],
      [(input) => (at(input, 'stations', 'n_b').caught = -1), '"stations.n_b.caught" was -1, not a number from 0 to 1000000000000000'],
      [(input) => (input.stations = JSON.parse('{ "__proto__": {} }')), '"stations" names "__proto__", which is not the id of a shape of a run'],
      [(input) => (input.checks = 'none'), '"checks" was "none", not a list'],
      [(input) => (input.whatIf = []), '"whatIf" was a list, not an object'],
      [(input) => (input.scenarioId = 'no such id!'), '"scenarioId" was "no such id!", not an id'],
    ]
    for (const [damage, said] of flaws) {
      const input = summary()
      damage(input)
      const error = refusal(input)
      expect(error.kind, said).toBe('unsound')
      expect(error.message).toBe(`This kept run cannot be read: ${said}. ${REST}`)
    }
  })

  it('cleans its words and leaves out what nobody knows, without a word', () => {
    const input = summary()
    Object.assign(input, { name: 'Be\u0000fore\nlunch', extra: { deep: true }, scenarioName: 12 })
    at(input, 'totals').average = 3
    delete (input.checks as Raw[])[0].say
    const read = readSummary(input)
    expect(read.name).toBe('Before lunch')
    expect(read.scenarioName).toBe('12')
    expect(read.checks[0].say).toBe('')
    expect(read).not.toHaveProperty('extra')
    expect(read.totals).not.toHaveProperty('average')
    // A summary with no name of its own is "Run".
    const nameless = summary()
    delete nameless.name
    expect(readSummary(nameless).name).toBe('Run')
  })

  it('whatever replaces a single value, the answer is a sound summary or a refusal, never anything else', () => {
    const WRONG: unknown[] = [null, 'garbage', '', 12345, -1, 0.5, Number.NaN, true, [], [1, 'two'], {}, { nested: { deep: 1 } }, '__proto__']
    let read = 0
    let refused = 0
    for (const base of [summary(), keptBefore(full())]) {
      for (const path of paths(base)) {
        for (const wrong of WRONG) {
          const input = clone(base)
          at(input, ...path.slice(0, -1))[path[path.length - 1]] = wrong
          const result = reading(input)
          if ('refused' in result) refused++
          else {
            read++
            // What was read is a fixed point, and one a document keeps as it is.
            expect(readSummary(clone(result.summary))).toEqual(clone(result.summary))
            const doc = full()
            at(doc, 'factory').kept = [clone(result.summary)]
            expect(expectSound(doc).doc.factory?.kept).toHaveLength(1)
          }
        }
      }
    }
    expect(refused).toBeGreaterThan(600)
    expect(read).toBeGreaterThan(40)
  })

  it('is not fooled by what is only inherited, nor by a getter that throws', () => {
    expect(refusal(Object.create(summary())).kind).toBe('unsound')
    const trap = Object.defineProperty(summary(), 'totals', {
      enumerable: true,
      get: () => {
        throw new Error('boom')
      },
    })
    const error = refusal(trap)
    expect(error.kind).toBe('unreadable')
    expect(error.message).toBe('This kept run could not be read (boom).')
    expect(({} as Raw).polluted).toBeUndefined()
  })
})

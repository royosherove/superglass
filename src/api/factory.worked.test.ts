import { beforeAll, describe, expect, it } from 'vitest'
import type { Tried } from '../factory/bottleneck'
import { readFactory } from '../factory/engine'
import { changedShape } from '../factory/waits'
import { FREE_ITS_PLACE } from '../factory/words'
import { scenariosOf } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { runScenario } from '../testing/workedRun'
import type { RunReport } from './factory'

/*
 * The worked example of "Prove it" (ai-factory-toc.md, T5.5), as a run request answers it: "Review becomes the
 * bottleneck", the busy week, run 1, asked with "prove". The figures are those of T5.5's table, which the seats
 * pin once the engine's numbers are pinned (the chapter's order of work, 5); what `superglass run … --prove` prints
 * (T12, check 10) is this answer's text, and the card says the same sentence. Each trial is worked out here with
 * the engine alone and nothing is written. Which trials are asked, what they are called and how the sentence is
 * worded are the playbook's and its writers' (src/factory/bottleneck), read here as they stand.
 */

const NOW = '2026-11-23T12:00:00.000Z'
const WEEK = 'One pull request in a busy week'

/** A sum of money as T5.5's table writes it. */
const money = (sum: number | undefined): string => (sum === undefined ? '' : `$${sum.toFixed(2)}`)

describe('the worked example of T5.5, as a run request with "prove" answers it', () => {
  let example: ArchDocument
  let before: string
  let report: RunReport
  let trials: Tried[]
  /** The row of that name: what the run with it came to. */
  const row = (name: string): Tried => {
    const found = trials.find((one) => one.name === name)
    if (!found) throw new Error(`No row "${name}" among: ${trials.map((one) => one.name).join(', ')}`)
    return found
  }
  /** Done in the week and what it cost, as the table has them. */
  const figures = (name: string): [number | undefined, string] => [row(name).totals?.done, money(row(name).totals?.cost)]

  beforeAll(() => {
    const sample = loadSample('review-bottleneck')
    if (!sample) throw new Error('The example "Review becomes the bottleneck" is not among the examples.')
    example = sample
    before = JSON.stringify(example)
    report = runScenario(example, { scenario: WEEK, prove: true }, NOW)
    trials = report.trials ?? []
  })

  it('as drawn: 108 of 704 done, 596 open with $517.50 of the $639.00 in them, and the bottleneck is Reviewers, its hours first', () => {
    expect([report.totals.done, report.totals.started, report.totals.open, money(report.totals.cost)]).toEqual([108, 704, 596, '$639.00'])
    expect(figures('No what-if')).toEqual([108, '$639.00'])
    expect(report.text).toContain('$517.50 of the $639')
    expect(report.bottleneck).toMatchObject({ at: 'Reviewers', kind: 'hours', say: 'The bottleneck is Reviewers. Its hours first: 72% of the waiting for it fell outside them.' })
  })

  it('tries the bottleneck’s own lever first, then one more at once at the bottleneck, at the second line, and at the other shapes with a limit, the busiest first', () => {
    // The rows that are in no file, in the order they were tried: eight at the most (T5.5).
    const tried = trials.filter((one) => one.whatIf === null && one.name !== 'No what-if')
    expect(tried.length).toBeLessThanOrEqual(8)
    expect(tried.slice(0, 5).map((one) => [one.name, one.play, one.trial])).toEqual([
      ['Open when work is waiting', 'allHours', false],
      ['Trial: Reviewers 3 at once', null, true],
      ['Trial: Coding agents 7 at once', null, true],
      ['Trial: CI pipeline 5 at once', null, true],
      ['Trial: Merge queue 2 at once', null, true],
    ])
    // Every one of them is a run of the whole week with one thing changed: the same 704 pieces of work entered.
    for (const one of tried) expect(one.totals?.started, one.name).toBe(704)
  })

  it('has the figures of T5.5’s table, row by row', () => {
    // Reviewers: works all hours (drawn: office hours).
    expect(figures('Open when work is waiting')).toEqual([308, '$637.20'])
    // Reviewers: 3 at once (drawn: 2).
    expect(figures('Trial: Reviewers 3 at once')).toEqual([149, '$642.60'])
    // CI pipeline: 5 at once · Merge queue: 2 at once: 108 each, at the cost of the factory as drawn.
    expect(figures('Trial: CI pipeline 5 at once')).toEqual([108, '$639.00'])
    expect(figures('Trial: Merge queue 2 at once')).toEqual([108, '$639.00'])
    // Coding agents: 7 at once (drawn: 6), as busy as Reviewers: less gets done, for $108.90 more.
    expect(figures('Trial: Coding agents 7 at once')).toEqual([107, '$747.90'])
    // Coding agents: 2 at once, the example's own what-if "Two agents at once".
    expect(figures('Two agents at once')).toEqual([97, '$222.30'])
    // Where the bottleneck is after each: still Reviewers (the last column), too few at once once it works all hours.
    for (const name of ['Open when work is waiting', 'Trial: Reviewers 3 at once', 'Trial: CI pipeline 5 at once', 'Trial: Merge queue 2 at once', 'Trial: Coding agents 7 at once', 'Two agents at once']) {
      expect(row(name).constraint?.at, name).toBe(row('No what-if').constraint?.at)
    }
    expect([row('No what-if').constraint?.kind, row('Open when work is waiting').constraint?.kind]).toEqual(['hours', 'tooFew'])
  })

  it('says T5.5’s sentence, and prints a line for each shape tried with the figure of its row', () => {
    const lines = report.text.split('\n')
    const said = 'Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first. One more at once at Coding agents gets 107 and costs $108.90 more.'
    expect(lines.filter((line) => line.startsWith(said))).toHaveLength(1)
    for (const one of trials.filter((each) => each.trial)) {
      expect(lines.filter((line) => line.startsWith(`- ${one.name}: ${one.totals?.done} done, was 108.`)), one.name).toHaveLength(1)
    }
    // The last line is still the one that says it is simulated, with the luck.
    expect(report.text.trimEnd().split('\n').pop()).toMatch(/^Simulated in Superglass, run 1\./)
  })

  it('lists what is worth a look once: the findings about the bottleneck follow the others under the one heading, before the expectations (T6.2)', () => {
    const lines = report.text.split('\n')
    const at = (start: string): number => lines.findIndex((line) => line.startsWith(start))
    expect(lines.filter((line) => line.trim() === 'Worth a look:')).toHaveLength(1)
    // The results' own, then the three about the bottleneck that hold on this run, then what the results go on with.
    const order = ['Worth a look:', '- 596 pieces of work were still in the factory', '- Merge queue has room:', '- The factory got 2.7 pull requests done for each hour Reviewers was open.', '- $517.50 of the $639', 'Expected:', 'Waited most:', 'The bottleneck: Reviewers.']
    expect(order.map(at)).toEqual([...order.map(at)].sort((a, b) => a - b))
    for (const start of order) expect(at(start), start).toBeGreaterThanOrEqual(0)
    // The second line is named by the block ("A second line: …"), so it is no finding of the list above it.
    expect(lines.some((line) => line.includes('A second line: Coding agents'))).toBe(true)
    expect(lines.some((line) => line.startsWith('- A second line grows at'))).toBe(false)
  })

  it('each row of a what-if of the file says the one shape it changes, as the runtime’s trail says it', () => {
    const graph = readFactory(example)
    const whatIfs = scenariosOf(example).find((one) => one.name === WEEK)?.whatIfs ?? []
    expect(whatIfs.length).toBeGreaterThan(0)
    for (const whatIf of whatIfs) expect(row(whatIf.name).at, whatIf.name).toBe(changedShape(whatIf, graph))
    const label = (name: string): string | undefined => graph.stations.get(row(name).at ?? '')?.label
    expect([label('Six reviewers'), label('Two agents at once')]).toEqual(['Reviewers', 'Coding agents'])
    // The run with no what-if changes no shape; a trial says the shape it was made at.
    expect('at' in row('No what-if')).toBe(false)
    expect([label('Trial: Reviewers 3 at once'), label('Trial: Coding agents 7 at once')]).toEqual(['Reviewers', 'Coding agents'])
  })

  it('writes nothing: the example is as it was, and no trial is among its what-ifs', () => {
    expect(JSON.stringify(example)).toBe(before)
    expect(JSON.stringify(example)).not.toContain('Trial:')
  })
})

describe('the same example, run with a what-if', () => {
  it('a line that moved is said with how many stood in it at the end of each run, as the card says it (T12, check 9)', () => {
    const example = loadSample('review-bottleneck')!
    const report = runScenario(example, { scenario: WEEK, whatIf: 'Two agents at once' }, NOW)
    expect(report.totals.done).toBe(97)
    const said = report.text.split('\n').find((line) => line.startsWith('Less gets done: 97, was 108.'))
    expect(said).toMatch(/^Less gets done: 97, was 108\. The line moved to Coding agents: \d+ in line, was \d+\.$/)
    // The line is longer with two agents than with six: the two counts are of the two runs, this one first.
    const [now, was] = (/: (\d+) in line, was (\d+)\.$/.exec(said ?? '') ?? []).slice(1).map(Number)
    expect(now).toBeGreaterThan(was)
  })

  it('finds a what-if the app has renamed by the name it had before, however it is typed', () => {
    const mail = loadSample('emails-filtered')!
    const asked = (whatIf: string): RunReport => runScenario(mail, { scenario: 'Every email, filtered, answered', part: 'lead', whatIf }, NOW)
    expect(asked('  LET go while   it waits ').whatIf).toBe(FREE_ITS_PLACE)
    expect(asked('Let go while it waits').text).toBe(asked(FREE_ITS_PLACE).text)
  })

  it('"at" is a moment of the run: one after its end is refused with how long the run is, and its last moment is answered', () => {
    const example = loadSample('review-bottleneck')!
    for (const at of [432001, 500000, 9e9]) {
      expect(() => runScenario(example, { scenario: WEEK, at }, NOW)).toThrow(`"at" ${at} is after the end of this run, which lasts 432000 s: send a moment of the run in seconds (0 to 432000) or "worst".`)
    }
    const last = runScenario(example, { scenario: WEEK, at: 432000 }, NOW)
    expect(last.ended).toBe(432000)
    expect(last.text).toContain('Waiting at Sat 09:00 (432,000 s in):')
    expect((last.waiting ?? []).length).toBeGreaterThan(0)
    // The lines under it stand at the margin, as the block's other lists do (T8.1), and are the data's lines.
    const lines = last.text.split('\n')
    const from = lines.findIndex((line) => line.startsWith('Waiting at '))
    expect(lines.slice(from + 1, from + 1 + (last.waiting ?? []).length)).toEqual((last.waiting ?? []).map((line) => `- ${line}`))
  })

  it('"plays" of a lead lists nothing to try, as data and in the text: one piece of work shows what holds it', () => {
    const example = loadSample('review-bottleneck')!
    const lead = runScenario(example, { scenario: WEEK, part: 'lead', plays: true }, NOW)
    expect(lead.plays).toEqual([])
    expect(lead.text).toContain('One piece of work shows what holds it, not what holds the factory back.')
    expect(lead.text).not.toMatch(/ of 5, |Does not fit:/)
    // Of the load the list is whole, as it was.
    expect((runScenario(example, { scenario: WEEK, plays: true }, NOW).plays ?? []).length).toBe(30)
  })

  it('"at" of a lead says the wait’s own sentences for a shape that waits with its place kept (T8.4: "Why is the lead agent stuck right now?")', () => {
    const reference = loadSample('agent-platform-2027')!
    const report = runScenario(reference, { scenario: 'An approval that waits over a weekend', part: 'lead', at: 86400 }, NOW)
    const kept = 'Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00. Meanwhile it keeps its place and a Cloud computer.'
    const line = (report.waiting ?? []).find((one) => one.startsWith('Lead agent waits for an answer'))
    expect(line).toContain(kept)
    expect(report.text.split('\n')).toContain(`- ${line}`)
    // After the line of the shape that holds it up, under the one heading.
    const lines = report.text.split('\n')
    const from = lines.findIndex((one) => one.startsWith('Waiting at Sat 18:00 (86,400 s in):'))
    expect(from).toBeGreaterThan(0)
    expect(lines[from + 1]).toMatch(/^- Reviewer holds up 1: closed until Mon 09:00\./)
    expect(lines[from + 2]).toBe(`- ${line}`)
    // A line in which work only stands in line is said by the shape that holds it up, and not a second time.
    expect((report.waiting ?? []).filter((one) => one.includes('waits in Inbox')).length).toBe(1)
  })

  it('"at" of a load says the wait as the hover does, with how long so far (T6.3)', () => {
    const reference = loadSample('agent-platform-2027')!
    const weekend = 'An approval that waits over a weekend'
    // A day in: the title of the stage's card for that wait, which is asked with the reader's answer in hand.
    expect(runScenario(reference, { scenario: weekend, part: 'load', at: 86400 }, NOW).waiting).toEqual([
      'Reviewer holds up 1: closed until Mon 09:00. 1 request waits in Inbox for 1 day.',
      'Lead agent waits for an answer: 1 day so far. Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00. Meanwhile it keeps its place and a Cloud computer.',
    ])
    // An hour in the same wait has lasted 52 minutes: the length is of the moment asked.
    const early = runScenario(reference, { scenario: weekend, part: 'load', at: 3600 }, NOW)
    expect(early.waiting?.[1]).toBe('Lead agent waits for an answer: 52 min so far. Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00. Meanwhile it keeps its place and a Cloud computer.')
    expect(early.text.split('\n')).toContain(`- ${early.waiting?.[1]}`)
    // Of the lead alone the title says the whole wait, as its sign does, and no "so far".
    expect(runScenario(reference, { scenario: weekend, part: 'lead', at: 86400 }, NOW).waiting?.[1]).toMatch(/^Lead agent waits for an answer: 2\.6 days\. Its ask stands in Inbox/)
    // Several that wait at one shape: how long the first has waited, as the card says it.
    const mail = runScenario(loadSample('emails-filtered')!, { scenario: 'Every email, filtered, answered', part: 'load', whatIf: 'The filter keeps half', at: 14400 }, NOW)
    const asks = (mail.waiting ?? []).filter((line) => line.startsWith('2 wait at Email agent for an answer.'))
    expect(asks).toHaveLength(1)
    expect(asks[0]).toMatch(/Their asks stand in Inbox, for Account owner, .*The first for 4\.1 min: Signal 74 and Signal 79\. Meanwhile they keep their places and a Cloud computer each\.$/)
  })

  it('"at" says one wait once: work that waits for a machine is said by the shape that lends it', () => {
    const reference = loadSample('agent-platform-2027')!
    const swarm = runScenario(reference, { scenario: 'A thousand agents on a hundred computers', part: 'load', at: 1500 }, NOW)
    // T6.3's row for a lender, and the line of the machines that only start: no third line says the 731 again.
    expect(swarm.waiting).toEqual([
      'Cloud computers holds up 731: all 100 machines are out; Swarm has them. The next comes free in about 1.9 s. 731 tasks at Swarm wait for one, the first for 25 min.',
      '2 wait at Swarm for a machine. A Cloud computer is starting for Task 268 and Task 269: about 1.8 s more. Meanwhile they keep their places.',
    ])
    expect(swarm.text.match(/all 100 machines are out/g)).toHaveLength(1)
    // Where the shape holds work up itself and waits for a machine too, its own line and the lender's say it.
    const stopped = runScenario(reference, { scenario: 'A kill switch stops the swarm', part: 'load', at: 450 }, NOW)
    expect(stopped.waiting).toHaveLength(2)
    expect(stopped.waiting?.[0]).toMatch(/^Swarm holds up 23\. .*It waits too: 6 tasks are held here for a machine\.$/)
    expect(stopped.waiting?.[1]).toMatch(/^Cloud computers holds up 6: all 10 machines are out; Swarm has them\. .*6 tasks at Swarm wait for one, the first for 7\.5 min\.$/)
  })

  it('"prove" of a lead tries nothing and says why, as "plays" of a lead does (T4.1, row 1; T6.1)', () => {
    const example = loadSample('review-bottleneck')!
    const why = 'One piece of work shows what holds it, not what holds the factory back.'
    const lead = runScenario(example, { scenario: WEEK, part: 'lead', prove: true }, NOW)
    expect(lead.trials).toEqual([])
    expect(lead.text.split('\n').filter((line) => line === why)).toHaveLength(1)
    expect(lead.text).not.toMatch(/^Tried: /m)
    // Unasked, a lead's text has no block, as it was.
    expect(runScenario(example, { scenario: WEEK, part: 'lead' }, NOW).text).not.toContain(why)
  })

  it('"prove" beside a what-if is refused: the trials are of the scenario with no what-if, and one answer never says them in the text of another run', () => {
    const example = loadSample('review-bottleneck')!
    expect(() => runScenario(example, { scenario: WEEK, whatIf: 'Six reviewers', prove: true }, NOW)).toThrow(
      '"prove" tries the scenario with no what-if (each trial is one change alone, set beside the run with no what-if), so it is not answered together with "whatIf": "Six reviewers". Ask the two one at a time: the trials with no what-if, and the run with that what-if without the trials.',
    )
    // Each by itself is answered: the what-if's run has no trial in it, and the trials are said of the run with no what-if.
    const withSix = runScenario(example, { scenario: WEEK, whatIf: 'Six reviewers' }, NOW)
    expect(withSix.totals.done).toBe(318)
    expect(withSix.text).not.toMatch(/one more at once here|^- Trial: /m)
    expect('trials' in withSix).toBe(false)
    // "none" is no what-if: the trials are answered.
    const proved = runScenario(example, { scenario: WEEK, whatIf: 'none', prove: true }, NOW)
    expect(proved.totals.done).toBe(108)
    expect(proved.text).toContain('Tried: works all hours gets 308 done, one more at once here 149, was 108. The hours first.')
  })
})

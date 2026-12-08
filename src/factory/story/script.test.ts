import { describe, expect, it } from 'vitest'
import { factoryOf } from '../../model/factory'
import type { Scenario } from '../../model/types'
import { readFactory, readRun, simulate } from '../engine'
import { ticketToPr, toldTicketSteps } from '../engine/testcases'
import { factoryDoc, scenario as scenarioOf } from '../engine/testkit'
import { endLine, journeyOf } from './facts'
import { storyScript } from './script'
import { buildStoryboard } from './storyboard'
import type { Storyboard, StoryFrame } from './storyboard'

/** A frame as the storyboard makes one: the words of a page (9.9). */
const frame = (kind: StoryFrame['kind'], number: number | null, title: string, say: string, moves = '', facts = ''): StoryFrame => ({
  kind,
  beat: kind === 'title' ? -1 : (number ?? 1) - 1,
  number,
  title,
  say,
  notes: '',
  moves,
  tone: 'plain',
  facts,
})
const step = (number: number, title: string, say: string, moves = '') => frame('step', number, title, say, moves)
/** The title frame of a story called "A story", with where its lead starts as its line of facts. */
const titled = (facts: string) => frame('title', null, 'A story', '', '', facts)

const board = (input: Partial<Storyboard>): Storyboard => ({
  scenarioId: 's',
  name: 'A story',
  about: '',
  lead: '',
  frames: [],
  endLine: '',
  seconds: 0,
  ...input,
})

describe('storyScript', () => {
  it('writes a story line for line: the name, what it shows, the lead and where it starts, the stops, how it went', () => {
    const script = storyScript(
      board({
        name: 'A chat message becomes a release',
        about: 'One request, from a chat message to production. Watch what it becomes and who touches it.',
        lead: 'Dark mode for the dashboard',
        frames: [
          frame('title', null, 'A chat message becomes a release', 'One request, from a chat message to production.', '', 'Starts Monday 09:00 at Chat message.'),
          step(1, 'Someone asks', 'Someone in product wants dark mode for the dashboard, and says so in chat.'),
          step(2, 'Through Slack', 'The message goes through Slack. A request is now in the factory.', 'Chat message to Slack'),
          frame('end', null, 'How it went', 'Done in 33 min, $0.54, no person touched it.', '', '33 min, $0.54, 12,000 tokens, no person touched it'),
        ],
        endLine: 'done in 33 min, $0.54, no person touched it',
      }),
    )
    expect(script).toBe(
      [
        '# A chat message becomes a release',
        'One request, from a chat message to production. Watch what it becomes and who touches it.',
        'One piece of work: Dark mode for the dashboard. Starts Monday 09:00 at Chat message.',
        '',
        '1. **Someone asks.** Someone in product wants dark mode for the dashboard, and says so in chat.',
        '2. **Through Slack.** The message goes through Slack. A request is now in the factory. (Chat message to Slack)',
        '',
        'How it went: done in 33 min, $0.54, no person touched it.',
        '',
      ].join('\n'),
    )
  })

  it('is made from the board alone: the lead is the board’s, where it starts is the title frame’s line of facts', () => {
    // Nothing of a step’s or the last frame’s facts, notes or tone is in the text.
    const noted: StoryFrame = { ...step(1, 'One', 'First.'), notes: 'For the presenter.', facts: 'Mon 09:00, takes 2 min, by an agent', tone: 'bad' }
    const script = storyScript(board({ lead: 'A refund', frames: [titled('Starts Friday 16:30 at Inbox.'), noted, frame('end', null, 'How it went', 'Done.', '', '2 min')] }))
    expect(script).toBe('# A story\nOne piece of work: A refund. Starts Friday 16:30 at Inbox.\n\n1. **One.** First.\n')
  })

  it('lists the steps by their own numbers, and nothing but the steps', () => {
    const script = storyScript(board({ frames: [frame('title', null, 'A story', ''), step(3, 'Third', 'Three.'), step(4, 'Fourth', 'Four.'), frame('end', null, 'How it went', '')] }))
    expect(script).toBe('# A story\n\n3. **Third.** Three.\n4. **Fourth.** Four.\n')
  })

  it('leaves out what a story does not have: each sentence of the line about the lead, and the line when it has neither', () => {
    expect(storyScript(board({ name: '  ' }))).toBe('# Story\n')
    expect(storyScript(board({ lead: 'A refund' }))).toBe('# A story\nOne piece of work: A refund.\n')
    expect(storyScript(board({ lead: 'A refund', frames: [titled('')] }))).toBe('# A story\nOne piece of work: A refund.\n')
    expect(storyScript(board({ frames: [titled('Starts Friday 16:30 at Inbox.')] }))).toBe('# A story\nStarts Friday 16:30 at Inbox.\n')
    expect(storyScript(board({ frames: [titled('')] }))).toBe('# A story\n')
    expect(storyScript(board({ endLine: 'failed after 2 h, $3' }))).toBe('# A story\n\nHow it went: failed after 2 h, $3.\n')
    // A name that ends its own sentence, and a start that lacks its stop, each end once.
    expect(storyScript(board({ lead: 'Why is CI red?', frames: [titled('Starts Monday 09:00 at Acme Inc.')] }))).toBe('# A story\nOne piece of work: Why is CI red? Starts Monday 09:00 at Acme Inc.\n')
    expect(storyScript(board({ frames: [titled('Starts Monday 09:00 at Inbox')] }))).toBe('# A story\nStarts Monday 09:00 at Inbox.\n')
  })

  it('says the words of a title once where the caption opens with them, and keeps a title that ends its own sentence', () => {
    const script = storyScript(
      board({
        frames: [
          step(1, 'CI runs.', 'CI runs.', 'Pull request to CI'),
          step(2, 'The agent posts a pickup note and…', 'The agent posts a pickup note and a short plan.'),
          step(3, 'All green?', 'CI decides.'),
          step(4, 'A title alone', ''),
          step(5, '', 'A caption alone.'),
          step(6, '', '', 'Queue to Worker'),
          step(7, 'Green', 'Green. A reviewer agent takes the first pass.'),
          step(8, 'CI runs', 'CI runs on the pull request.'),
          step(9, 'Approved', 'Approved: it merges.'),
          step(10, 'CI runs again', 'CI runs again.'),
          step(11, 'CI', 'CIRCLE is a word of its own.'),
        ],
      }),
    )
    expect(script.split('\n').slice(2, -1)).toEqual([
      '1. CI runs. (Pull request to CI)',
      '2. The agent posts a pickup note and a short plan.',
      '3. **All green?** CI decides.',
      '4. **A title alone.**',
      '5. A caption alone.',
      '6. (Queue to Worker)',
      '7. **Green.** A reviewer agent takes the first pass.',
      '8. **CI runs** on the pull request.',
      '9. **Approved:** it merges.',
      '10. CI runs again.',
      '11. **CI.** CIRCLE is a word of its own.',
    ])
  })

  it('keeps words that Markdown would read as marks, and a caption of several lines on one', () => {
    const script = storyScript(
      board({
        name: '#1 priority',
        about: 'Two\nlines   of words.',
        lead: 'The *urgent* one',
        frames: [
          frame('title', null, '#1 priority', 'Two\nlines   of words.', '', 'Starts Monday 09:00 at <Inbox>.'),
          step(1, 'Run *all* tests', 'It runs `npm test` on main_branch, then <deploy> _now_.', 'CI_runner to *Deploy*'),
          step(2, '', '- not a list'),
        ],
      }),
    )
    expect(script).toBe(
      [
        '# \\#1 priority',
        'Two lines of words.',
        'One piece of work: The \\*urgent\\* one. Starts Monday 09:00 at \\<Inbox>.',
        '',
        '1. **Run \\*all\\* tests.** It runs \\`npm test\\` on main_branch, then \\<deploy> \\_now\\_. (CI_runner to \\*Deploy\\*)',
        '2. \\- not a list',
        '',
      ].join('\n'),
    )
  })

  it('keeps a line that opens with a number as a line of words: it starts no list, and the stops stay one list', () => {
    const script = storyScript(
      board({
        about: '2027. The year of the agents.',
        frames: [
          titled('Starts Monday 09:00 at Inbox.'),
          step(1, '', '1. The caption opens with a number.'),
          step(2, '2027', '2027. Agents close the books.'),
          step(3, '1. one', 'First of all.', 'Queue to Worker'),
          step(4, '', '3) with a bracket'),
          step(5, '', '3.5 days pass. Nothing moves.'),
          step(6, '', '7.'),
        ],
      }),
    )
    expect(script.split('\n')).toEqual([
      '# A story',
      '2027\\. The year of the agents.',
      'Starts Monday 09:00 at Inbox.',
      '',
      '1. 1\\. The caption opens with a number.',
      // A title in bold opens its line with a star, and a number with no space after its mark opens no list.
      '2. **2027.** Agents close the books.',
      '3. **1. one.** First of all. (Queue to Worker)',
      '4. 3\\) with a bracket',
      '5. 3.5 days pass. Nothing moves.',
      '6. 7\\.',
      '',
    ])
    // The line of the lead opens with words of its own; where the start is all it says, that line is held too.
    expect(storyScript(board({ about: '1) First things first.', lead: '2 tickets' }))).toBe('# A story\n1\\) First things first.\nOne piece of work: 2 tickets.\n')
    expect(storyScript(board({ frames: [titled('9. Monday 09:00 at Inbox.')] }))).toBe('# A story\n9\\. Monday 09:00 at Inbox.\n')
    // Three tildes at the head of a line would open a block of code down to the end of the script.
    expect(storyScript(board({ about: '~~~ about', frames: [step(1, '', '~~~~ four'), step(2, '', '~5 min later.')] }))).toBe('# A story\n\\~~~ about\n\n1. \\~~~~ four\n2. ~5 min later.\n')
  })

  it('keeps a link, a picture and an entity as they were typed', () => {
    const script = storyScript(
      board({
        name: 'Q&A [draft]',
        about: 'See [the docs](http://example.com) &amp; more.',
        lead: 'AT&T, &copy; 2027',
        frames: [
          titled('Starts Monday 09:00 at Inbox.'),
          step(1, '[link](http://x.y) here', 'See ![a picture](http://example.com/a.png).', 'Queue[1] to Worker'),
          step(2, '&lt;', 'AT&T and &amp; and &#35; and &#x1F600; typed as they are, a & b.'),
          step(3, '', '[x] done'),
        ],
      }),
    )
    expect(script.split('\n')).toEqual([
      '# Q&A \\[draft]',
      'See \\[the docs](http://example.com) \\&amp; more.',
      'One piece of work: AT&T, \\&copy; 2027. Starts Monday 09:00 at Inbox.',
      '',
      '1. **\\[link](http://x.y) here.** See !\\[a picture](http://example.com/a.png). (Queue\\[1] to Worker)',
      // An ampersand that opens no entity is left alone.
      '2. **\\&lt;.** AT&T and \\&amp; and \\&#35; and \\&#x1F600; typed as they are, a & b.',
      '3. \\[x] done',
      '',
    ])
  })
})

describe('the script of a story the engine ran', () => {
  /** A story on the engine’s told ticket (15.3): the document holds the scenario, the lead is run alone. */
  function scriptOf(told: Scenario) {
    const spec = ticketToPr()
    const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    doc.factory = { ...factoryOf(doc), scenarios: [told] }
    const graph = readFactory(doc)
    const run = simulate(graph, told, { part: 'lead' })
    const reader = readRun(run, graph)
    const made = buildStoryboard(doc, graph, run, reader, reader.beats())
    return { run, reader, board: made, script: storyScript(made) }
  }

  it('is the told ticket, compared whole: every time and sum in it is read from the run', () => {
    const told = scenarioOf({
      id: 'told',
      name: 'A ticket becomes a pull request',
      about: 'One ticket, and CI goes red once.',
      starts: [{ at: { node: 'ticket' }, when: 0, label: 'Fix the login page' }],
      steps: toldTicketSteps.map((one) => (one.id === 's1' ? { ...one, title: 'A ticket comes in' } : one.id === 's11' ? { ...one, title: 'Green' } : one)),
    })
    const { run, reader, script } = scriptOf(told)
    const journey = journeyOf(run, reader, reader.cases().find((one) => one.lead)?.case ?? -1)
    expect(journey.fate).toBe('done')
    expect(script).toBe(
      [
        '# A ticket becomes a pull request',
        'One ticket, and CI goes red once.',
        'One piece of work: Fix the login page. Starts Monday 09:00 at ticket.',
        '',
        '1. **A ticket comes in.** A ticket is assigned to the agent. (ticket to agent)',
        '2. It posts a pickup note in the thread. (agent to conversation)',
        '3. It asks the model, through the gateway. (agent to gateway)',
        '4. The gateway passes the call to the model. (gateway to model)',
        '5. It runs the tests with a tool. (agent to tools)',
        '6. It opens a pull request. (agent to pr)',
        '7. CI runs. (pr to ci)',
        '8. CI is red: the failure goes back to the agent. (ci to agent)',
        '9. The agent pushes a fix. (agent to pr)',
        '10. CI runs again. (pr to ci)',
        '11. **Green.** A reviewer agent takes the first pass. (ci to reviewerAgent)',
        '12. A person reads it. (reviewerAgent to reviewer)',
        '13. Approved: it merges. (reviewer to merge)',
        '14. And ships. (merge to production)',
        '',
        `How it went: done in ${endLine(journey.totals, 'done', journey.people)}.`,
        '',
      ].join('\n'),
    )
  })

  it('reads as Markdown: a heading, a paragraph, a numbered list, a last line', () => {
    const { script, board: made } = scriptOf(scenarioOf({ id: 'told', name: 'A ticket', about: 'What it shows.', steps: toldTicketSteps }))
    const [head, list, last, ...rest] = script.trimEnd().split('\n\n')
    expect(rest).toEqual([])
    expect(head.split('\n')).toEqual(['# A ticket', 'What it shows.', 'Starts Monday 09:00 at ticket.'])
    const stops = made.frames.filter((one) => one.kind === 'step')
    expect(list.split('\n')).toHaveLength(stops.length)
    list.split('\n').forEach((line, i) => expect(line.startsWith(`${i + 1}. `)).toBe(true))
    expect(last).toBe(`How it went: ${made.endLine}.`)
    expect(script.endsWith('\n')).toBe(true)
  })

  it('has no lead and no "How it went" for a tour: its name, what it shows, and its captions', () => {
    const tour = scenarioOf({
      id: 'tour',
      name: 'The line, part by part',
      about: 'Three parts of one line.',
      steps: [
        { id: 'c1', hops: [], say: 'Tickets come in here.', at: { node: 'ticket' } },
        { id: 'c2', hops: [], title: 'The agent', say: 'It does the work.', at: { node: 'agent' } },
        { id: 'c3', hops: [], say: 'A person has the last word.' },
      ],
    })
    expect(scriptOf(tour).script).toBe(
      ['# The line, part by part', 'Three parts of one line.', '', '1. Tickets come in here.', '2. **The agent.** It does the work.', '3. A person has the last word.', ''].join('\n'),
    )
  })
})

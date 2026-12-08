import { describe, expect, it } from 'vitest'
import type { WaitSign } from '../../factory/stage'
import { sayInOne } from '../../factory/waits'
import type { WaitCard } from '../../factory/waits'
import { waitVoice } from './waitHint'
import type { WaitPlace, WaitStage } from './waitHint'

/*
 * What the status bar and the live region say of what work waits for (docs/design/ai-factory-toc.md, T2.5,
 * T2.6 and T6.3): whose card it is, for the selected shape that carries a sign and for the step that rests in
 * Build. The one sentence of a card is made by the reader's own writer (`sayInOne`, held in
 * src/factory/waits/say.test.ts); the cards here are rows of T6.3's table, and the stage that answers is a
 * table of this file's, so every case is tried without a run.
 */

const card = (title: string, ...lines: string[]): WaitCard => ({ title, lines })

const sign = (over: Partial<WaitSign> = {}): WaitSign => ({
  sign: 'holds',
  cause: 'closed',
  line: true,
  text: 'closed · 403 wait',
  count: 403,
  keeps: false,
  never: false,
  tone: 'plain',
  pace: false,
  beat: 1,
  past: false,
  ...over,
})

/** A stage that carries these signs and ties, each with a card that names what it is asked for. */
function stageOf(signs: Record<string, WaitSign>, ties: string[] = [], cards: Record<string, WaitCard | null> = {}): WaitStage & { asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    sign: (node) => signs[node],
    tied: (edge) => ties.includes(edge),
    card: (at) => {
      const id = 'node' in at ? at.node : at.edge
      asked.push(id)
      return id in cards ? cards[id] : card(`${id} holds up 3`, 'Closed until Mon 09:00.')
    },
  }
}

const place = (over: Partial<WaitPlace> = {}): WaitPlace => ({
  factory: true,
  view: 'simulate',
  waits: true,
  run: true,
  selection: { nodeIds: [], edgeIds: [] },
  shapes: ['lead', 'ask', 'inbox', 'reviewer'],
  ...over,
})
const selected = (...nodeIds: string[]): WaitPlace['selection'] => ({ nodeIds, edgeIds: [] })

describe('the one sentence of a card is the reader’s own (`sayInOne`)', () => {
  it('says the chapter’s example word for word, through the stage’s card', () => {
    const closed = card(
      'Reviewers holds up 403',
      'Closed until Mon 09:00.',
      '403 pull requests wait in line, the first for 3.6 days: Pull request 12, Pull request 15, Pull request 19 and 400 more.',
    )
    const stage = stageOf({ reviewers: sign() }, [], { reviewers: closed })
    expect(waitVoice(place({ selection: selected('reviewers') }), stage)?.sentence).toBe('Reviewers holds up 403: closed until Mon 09:00.')
  })

  it('is whatever that writer makes of the card, put on one line: nothing is joined here', () => {
    const cards = [
      card('33 wait in Inbox', 'For Reviewer, which is closed until Mon 09:00, then Reviewer takes them.'),
      card('Lead agent waits for an answer: 2.6 days so far', 'Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.', 'Meanwhile it keeps its place and a Cloud computer.'),
      card('Coding agents holds up 186', 'All 6 places are taken: Ticket 310, Ticket 312, Ticket 313 and 3 more have them. The next comes free in about 20 min.'),
      card('Monthly budget has spent its whole budget of $500', 'Mail agent starts no more work.'),
      card('Reviewers holds up 403'),
    ]
    for (const one of cards) {
      const stage = stageOf({ at: sign() }, [], { at: one })
      expect(waitVoice(place({ selection: selected('at') }), stage)?.sentence, one.title).toBe(sayInOne(one))
    }
    const spaced = stageOf({ at: sign() }, [], { at: card('Reviewers  holds up 403', 'Closed until\n Mon 09:00.') })
    expect(waitVoice(place({ selection: selected('at') }), spaced)?.sentence).toBe('Reviewers holds up 403: closed until Mon 09:00.')
  })
})

describe('whose wait the bar speaks for', () => {
  it('a selected shape that carries a sign: its card, in every view', () => {
    const stage = stageOf({ reviewer: sign() })
    for (const view of ['build', 'story', 'simulate', 'observe', 'bottleneck'] as const) {
      expect(waitVoice(place({ view, selection: selected('reviewer') }), stage), view).toEqual({
        key: 'node reviewer holds closed',
        sentence: 'reviewer holds up 3: closed until Mon 09:00.',
      })
    }
    expect(stage.asked).toEqual(Array(5).fill('reviewer'))
  })

  it('a selected shape that carries none says nothing, and its card is not asked for', () => {
    const stage = stageOf({ reviewer: sign() })
    expect(waitVoice(place({ selection: selected('lead') }), stage)).toBeNull()
    expect(stage.asked).toEqual([])
    // Nor a shape whose card the stage does not have, or has empty.
    expect(waitVoice(place({ selection: selected('reviewer') }), stageOf({ reviewer: sign() }, [], { reviewer: null }))).toBeNull()
    expect(waitVoice(place({ selection: selected('reviewer') }), stageOf({ reviewer: sign() }, [], { reviewer: card('') }))).toBeNull()
  })

  it('a selected connector that carries a tie: the tie’s card', () => {
    const stage = stageOf({}, ['e1'], { e1: card('Lead agent waits for Reviewer', 'By way of Ask a person and Inbox. Until Mon 09:00, then Reviewer.') })
    expect(waitVoice(place({ selection: { nodeIds: [], edgeIds: ['e1'] } }), stage)).toEqual({
      key: 'edge e1',
      sentence: sayInOne(card('Lead agent waits for Reviewer', 'By way of Ask a person and Inbox. Until Mon 09:00, then Reviewer.')),
    })
    expect(waitVoice(place({ selection: { nodeIds: [], edgeIds: ['e2'] } }), stage)).toBeNull()
  })

  it('several things selected say nothing: the bar speaks for one', () => {
    const stage = stageOf({ reviewer: sign(), lead: sign({ sign: 'waits' }) }, ['e1'])
    expect(waitVoice(place({ selection: selected('reviewer', 'lead') }), stage)).toBeNull()
    expect(waitVoice(place({ selection: { nodeIds: ['reviewer'], edgeIds: ['e1'] } }), stage)).toBeNull()
    expect(waitVoice(place({ view: 'build', selection: selected('reviewer', 'lead') }), stage)).toBeNull()
    expect(stage.asked).toEqual([])
  })

  it('the key tells a cause from a cause and a shape from a shape, never a count from a count', () => {
    const at = (over: Partial<WaitSign>, node = 'reviewer') => waitVoice(place({ selection: selected(node) }), stageOf({ [node]: sign(over) }))!.key
    expect(at({ count: 403, text: 'closed · 403 wait' })).toBe(at({ count: 404, text: 'closed · 404 wait', beat: 0.3, tone: 'warn' }))
    expect(at({ cause: 'full' })).not.toBe(at({ cause: 'closed' }))
    expect(at({ sign: 'waits' })).not.toBe(at({ sign: 'holds' }))
    expect(at({ past: true })).not.toBe(at({ past: false }))
    expect(at({}, 'inbox')).not.toBe(at({}, 'reviewer'))
  })
})

describe('the step that rests in Build, with nothing selected', () => {
  /** The owner's case (T12, check 3): the ask of Lead agent stands in Inbox for Reviewer, who is closed. */
  const owners = {
    lead: sign({ sign: 'waits', cause: 'answer', line: false, keeps: true, text: 'waits 2.6 days', count: 1 }),
    inbox: sign({ sign: 'waits', cause: 'closed', line: true, text: null, count: 1 }),
    reviewer: sign({ sign: 'holds', cause: 'closed', text: 'closed · 1 waits', count: 1 }),
  }
  const cards = {
    lead: card('Lead agent waits for an answer: 2.6 days so far', 'Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.', 'Meanwhile it keeps its place and a Cloud computer.'),
  }

  it('says the wait of the shape the one piece of work stands still at: held there before in line, before what holds it', () => {
    const stage = stageOf(owners, [], cards)
    expect(waitVoice(place({ view: 'build' }), stage)).toEqual({
      key: 'step lead waits answer',
      sentence: 'Lead agent waits for an answer: 2.6 days so far. Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.',
    })
    expect(stage.asked).toEqual(['lead'])
    // In line somewhere with nothing held: that shape.
    expect(waitVoice(place({ view: 'build' }), stageOf({ inbox: owners.inbox, reviewer: owners.reviewer }))?.key).toBe('step inbox waits closed')
    // It stands in the line of the shape that holds it (a person's hours, a timer, a crash): that shape.
    expect(waitVoice(place({ view: 'build' }), stageOf({ reviewer: owners.reviewer }))?.key).toBe('step reviewer holds closed')
    expect(waitVoice(place({ view: 'build' }), stageOf({ reviewer: sign({ cause: 'timer' }) }))?.key).toBe('step reviewer holds timer')
  })

  it('a wait the lead has passed is not where it rests: the signs left on the drawing say nothing in the bar', () => {
    const passed = { lead: { ...owners.lead, past: true }, inbox: { ...owners.inbox, past: true }, reviewer: { ...owners.reviewer, past: true } }
    expect(waitVoice(place({ view: 'build' }), stageOf(passed))).toBeNull()
    // A wait it has passed and the one it rests at now: the one it rests at.
    expect(waitVoice(place({ view: 'build' }), stageOf({ ...passed, ask: sign({ cause: 'timer' }) }))?.key).toBe('step ask holds timer')
    // Selected, a shape with a sign it has passed still says its card: the person asked.
    expect(waitVoice(place({ view: 'build', selection: selected('lead') }), stageOf(passed))?.key).toBe('node lead waits answer past')
  })

  it('is Build’s alone: Story says it in its caption, and the views that play the load speak for the selection', () => {
    const stage = stageOf(owners, [], cards)
    for (const view of ['story', 'simulate', 'observe', 'bottleneck'] as const) expect(waitVoice(place({ view }), stage), view).toBeNull()
    expect(stage.asked).toEqual([])
    // A step at which nothing stands still says nothing.
    expect(waitVoice(place({ view: 'build' }), stageOf({}))).toBeNull()
  })
})

describe('where nothing of a run is said', () => {
  it('in Basic, with the signs off and with no run on the stage: nothing, and the stage is not asked', () => {
    const stage = stageOf({ reviewer: sign() }, ['e1'])
    const at = selected('reviewer')
    expect(waitVoice(place({ factory: false, selection: at }), stage)).toBeNull()
    expect(waitVoice(place({ waits: false, selection: at }), stage)).toBeNull()
    expect(waitVoice(place({ run: false, selection: at }), stage)).toBeNull()
    expect(waitVoice(place({ view: 'build', waits: false }), stage)).toBeNull()
    expect(stage.asked).toEqual([])
  })
})

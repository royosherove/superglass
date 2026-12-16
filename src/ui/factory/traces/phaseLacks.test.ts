import { describe, expect, it } from 'vitest'
import { readFactory } from '../../../factory/engine'
import { agentSays, otlpOf } from '../../../factory/traces/fixtures'
import { drawing, recorded } from '../../../factory/traces/testkit'
import { docAsOf } from '../../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../../model/phasesFixture'
import type { ArchDocument, ID } from '../../../model/types'
import { nameInRoom } from '../../phases/words'
import { notThereNames, phaseLacks, sayPhaseLacks } from './phaseLacks'

/**
 * What the phase in hand lacks of a recorded run, on the drawing in three phases: Ticket, Build, Review and
 * Production are always there, the reviewer agent comes in with Pilot, the manual deploy is gone from Scale and
 * the deploy pipeline comes in with Scale. Every record is MADE UP.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES

/** A record of one call from the first shape to each of the others, placed by the shapes' names on the whole drawing. */
function recordOn(doc: ArchDocument, ...shapes: string[]) {
  const spans = shapes.map((name, at) => ({ name: `invoke_agent ${name}`, from: at * 10, to: 900 - at * 10, ...(at > 0 ? { parent: 0 } : {}), says: agentSays(name) }))
  return recorded(otlpOf(spans), 'made-up.otlp.json', doc).reading.run
}

/** The sentence for a record on these shapes while the phase holds the stage; `drawn`: the drawing as it is by then. */
function said(phase: ID | null, shapes: string[], drawn: (doc: ArchDocument) => void = () => {}): string {
  const doc = phasesFixture()
  const run = recordOn(doc, ...shapes)
  drawn(doc)
  const found = phaseLacks(run, doc, phase, { whole: readFactory(doc), inHand: readFactory(docAsOf(doc, phase)) })
  return found === null ? '' : sayPhaseLacks(found)
}

describe('what the phase in hand lacks of a recorded run', () => {
  it('every shape comes later: the first phase that has them all is the one to press, also where they come in with two phases', () => {
    expect(said(TODAY, ['Reviewer agent'])).toBe('None of its shapes is there yet in “Today”: press “Pilot” to see the run.')
    expect(said(TODAY, ['Reviewer agent', 'Deploy pipeline'])).toBe('None of its shapes is there yet in “Today”: press “Scale” to see the run.')
  })

  it('some shapes come later: how many of how many, and one reads as one', () => {
    expect(said(TODAY, ['Build', 'Reviewer agent'])).toBe('1 of its 2 shapes is not there yet in “Today”: press “Pilot” to see the whole run.')
    expect(said(TODAY, ['Build', 'Reviewer agent', 'Deploy pipeline'])).toBe('2 of its 3 shapes are not there yet in “Today”: press “Scale” to see the whole run.')
    expect(said(PILOT, ['Build', 'Reviewer agent', 'Deploy pipeline'])).toBe('1 of its 3 shapes is not there yet in “Pilot”: press “Scale” to see the whole run.')
  })

  it('a shape has left before the phase in hand: no later phase has it, so all phases at once is named', () => {
    expect(said(SCALE, ['Build', 'Manual deploy'])).toBe('1 of its 2 shapes is not there in “Scale”: “Show all phases at once” shows the whole run.')
    expect(said(SCALE, ['Manual deploy'])).toBe('None of its shapes is there in “Scale”: “Show all phases at once” shows the run.')
  })

  it('no one phase has every shape: all phases at once is named', () => {
    expect(said(TODAY, ['Manual deploy', 'Deploy pipeline'])).toBe('1 of its 2 shapes is not there in “Today”: “Show all phases at once” shows the whole run.')
  })

  it('says nothing where the phase has every shape, with all phases at once, and on a drawing with no phases', () => {
    expect(said(TODAY, ['Build', 'Review'])).toBe('')
    expect(said(PILOT, ['Build', 'Reviewer agent'])).toBe('')
    expect(said(null, ['Build', 'Reviewer agent'])).toBe('')
    const plain = drawing()
    const run = recordOn(plain, 'Support agent')
    expect(phaseLacks(run, plain, 'p_today', { whole: readFactory(plain), inHand: readFactory(plain) })).toBeNull()
  })

  it('a shape that the whole drawing no longer has is not counted', () => {
    const without = (id: ID) => (doc: ArchDocument) => void delete doc.nodes[id]
    expect(said(TODAY, ['Build', 'Reviewer agent'], without('n_build'))).toBe('None of its shapes is there yet in “Today”: press “Pilot” to see the run.')
    expect(said(TODAY, ['Build', 'Reviewer agent'], without('n_reviewer_agent'))).toBe('')
  })

  it('a shape inside another diagram is counted by the phase it comes in with there', () => {
    expect(said(TODAY, ['Build', 'Read the change'])).toBe('1 of its 2 shapes is not there yet in “Today”: press “Pilot” to see the whole run.')
  })

  it('the name of a phase is said on one line, in its room, with a mark that is not seen written out by its number', () => {
    const hostile = String.fromCodePoint(0x50, 0x0a, 0x1b, 0x202e) + '<b>x</b>' + 'n'.repeat(300)
    const doc = phasesFixture()
    doc.phases![0].name = hostile
    doc.phases![1].name = hostile
    const run = recordOn(doc, 'Reviewer agent')
    const sentence = sayPhaseLacks(phaseLacks(run, doc, TODAY, { whole: readFactory(doc), inHand: readFactory(docAsOf(doc, TODAY)) })!)
    expect(sentence).toBe(`None of its shapes is there yet in ${nameInRoom(hostile)}: press ${nameInRoom(hostile)} to see the run.`)
    for (const mark of [0x0a, 0x1b, 0x202e]) expect(sentence).not.toContain(String.fromCodePoint(mark))
    expect(sentence.length).toBeLessThan(140)
  })
})

/** What the card and "Worth a look" call the shapes of a record on these shapes while the phase holds the stage. */
function called(phase: ID | null, shapes: string[], drawn: (doc: ArchDocument) => void = () => {}): string[] {
  const doc = phasesFixture()
  const run = recordOn(doc, ...shapes)
  drawn(doc)
  return [...notThereNames(run, doc, phase, { whole: readFactory(doc), inHand: readFactory(docAsOf(doc, phase)) }).values()]
}

describe('what a shape of a recorded run is called while the phase in hand lacks it', () => {
  it('a shape that a later phase has is not there yet in the phase in hand, by its name', () => {
    expect(called(TODAY, ['Build', 'Reviewer agent', 'Deploy pipeline'])).toEqual(['Reviewer agent (not there yet in “Today”)', 'Deploy pipeline (not there yet in “Today”)'])
    expect(called(PILOT, ['Build', 'Reviewer agent', 'Deploy pipeline'])).toEqual(['Deploy pipeline (not there yet in “Pilot”)'])
  })

  it('a shape that has left before the phase in hand is not there, with no word of yet', () => {
    expect(called(SCALE, ['Build', 'Manual deploy'])).toEqual(['Manual deploy (not there in “Scale”)'])
  })

  it('names no shape that the phase has, none that the whole drawing lacks, and none with all phases at once', () => {
    expect(called(TODAY, ['Build', 'Review'])).toEqual([])
    expect(called(null, ['Build', 'Reviewer agent'])).toEqual([])
    const gone = (doc: ArchDocument): void => {
      for (const [id, shape] of Object.entries(doc.nodes)) if (shape.label === 'Reviewer agent') delete doc.nodes[id]
    }
    expect(called(TODAY, ['Build', 'Reviewer agent'], gone)).toEqual([])
  })
})

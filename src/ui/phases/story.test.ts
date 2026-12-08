import { describe, expect, it } from 'vitest'
import { scenariosOf } from '../../model/factory'
import { phasesOf } from '../../model/phases'
import { phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument } from '../../model/types'
import { storyMisfit } from './story'

/* The fixture holds a story for each phase ("Today: …", "Pilot: …", "Scale: …"), each told with no step that cannot happen as of its phase. */

const doc = phasesFixture()
const [today, pilot, scale] = phasesOf(doc)
const storyLine = (...asked: Parameters<typeof storyMisfit>): string | null => storyMisfit(...asked)?.says ?? null

describe('the story in hand as of the phase on the stage', () => {
  it('says nothing while the story can be told as of the phase', () => {
    expect(storyLine(doc, today, 's_ticket')).toBeNull()
    expect(storyLine(doc, pilot, 's_ticket_pilot')).toBeNull()
    expect(storyLine(doc, scale, 's_ticket_scale')).toBeNull()
  })

  it('says in one line that Today’s story cannot be told as of Pilot, and names Pilot’s', () => {
    expect(storyLine(doc, pilot, 's_ticket')).toBe('The story “A ticket, from the board to production” has steps that cannot happen in “Pilot”. “Pilot: a reviewer agent reads it first” fits.')
  })

  it('names the story of the phase shown, not the first that happens to fit', () => {
    expect(storyLine(doc, scale, 's_ticket')).toContain('“Scale: a pipeline deploys the change” fits.')
    expect(storyLine(doc, today, 's_ticket_scale')).toContain('“A ticket, from the board to production” fits.')
  })

  it('names the story that fits by its id, for the one press that takes it in hand', () => {
    expect(storyMisfit(doc, pilot, 's_ticket')?.fits).toBe('s_ticket_pilot')
    expect(storyMisfit(doc, today, 's_ticket_scale')?.fits).toBe('s_ticket')
  })

  it('says whether no other story could be meant: the one named after the phase, or the only one that can be told', () => {
    const another = { ...scenariosOf(doc).find((story) => story.id === 's_ticket_pilot')!, id: 's_another', name: 'Another way' }
    const two: ArchDocument = { ...doc, factory: { ...doc.factory!, scenarios: [...scenariosOf(doc), another] } }
    const unnamed = { ...pilot, name: 'Second' }
    expect(storyMisfit(two, pilot, 's_ticket')?.meant).toBe(true)
    expect(storyMisfit(two, unnamed, 's_ticket')?.meant).toBe(false)
    expect(storyMisfit(doc, unnamed, 's_ticket_scale')?.fits).toBeDefined()
  })

  it('says nothing of a story the drawing has not', () => {
    expect(storyLine(doc, pilot, 's_none')).toBeNull()
  })
})

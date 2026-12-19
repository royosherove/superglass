import { describe, expect, it } from 'vitest'
import { noteRow } from '../../extend/testKind'
import { viewKind } from '../../extend/view/kind'
import { iconsKind } from '../../extend/icons/kind'
import { addedToast, headOf, madeBy, noticeSaid, offeredSaid, offerHead, PAGE_ONLY, takenOutSaid, troubleSaid } from './words'

/** What File, Extensions and the card say. */

const NOW = new Date(2026, 10, 24, 9, 30, 0)
const at = (h: number, m: number, day = 24) => new Date(2026, 10, day, h, m, 0).toISOString()

describe('the words of extensions', () => {
  it('the head is made of the registered kinds: the app offers no kind it cannot read', () => {
    expect(headOf([viewKind])).toBe('What this app is made of, and what you added. Ask the agent for more: "make me a view that ...".')
    expect(headOf([viewKind, iconsKind])).toBe('What this app is made of, and what you added. Ask the agent for more: "make me a view that ...", "make me a set of icons like ...".')
    expect(headOf([])).toBe('What this app is made of, and what you added.')
  })

  it('says a time as a person does', () => {
    const when = (changed: string) => madeBy({ by: 'agent', changed }, NOW)
    expect(when(at(9, 29, 24))).toBe('the agent, 09:29')
    expect(when(new Date(NOW.getTime() - 20_000).toISOString())).toBe('the agent, just now')
    expect(when(at(7, 10))).toBe('the agent, 07:10')
    expect(when(at(7, 10, 3))).toBe('the agent, 3 Nov')
    expect(when('')).toBe('the agent')
    expect(when('yesterday')).toBe('the agent')
  })

  it('says who made it and when, on the card and in the list', () => {
    expect(offerHead(viewKind, { by: 'agent', changed: new Date(NOW.getTime() - 5_000).toISOString() }, NOW)).toBe('A view, made by the agent just now')
    expect(offerHead(viewKind, { by: 'person', changed: at(7, 10) }, NOW)).toBe('A view, from a file 07:10')
    expect(offerHead(iconsKind, { by: 'agent', changed: '' }, NOW)).toBe('An icon set, made by the agent')
    expect(offerHead(undefined, { by: 'agent', changed: '' }, NOW)).toBe('An extension, made by the agent')
    expect(offeredSaid(iconsKind, { by: 'agent' })).toBe('An icon set, made by the agent.')
    expect(offeredSaid(noteRow, { by: 'person' })).toBe('A note, from a file.')
    expect(madeBy({ by: 'agent', changed: at(7, 10) }, NOW)).toBe('the agent, 07:10')
    expect(madeBy({ by: 'person', changed: '' }, NOW)).toBe('from a file')
  })

  it('says a member that could not be shown in one sentence, with one full stop', () => {
    expect(troubleSaid('Costs', 'could not be shown: no room on the strip')).toBe('Costs could not be shown: no room on the strip.')
    expect(troubleSaid('Costs', 'could not be shown: There is no room for it.')).toBe('Costs could not be shown: There is no room for it.')
    expect(troubleSaid('Costs', 'could not be shown: Where would it go?')).toBe('Costs could not be shown: Where would it go?')
  })

  it('says where to take it out, and that a page keeps it only as long as it lives', () => {
    expect(addedToast('Costs')).toBe('Costs is added. File, Extensions switches it off or takes it out.')
    expect(PAGE_ONLY).toBe('Kept until this page closes: there is no workspace here.')
  })

  it('says what an agent did to something that was added', () => {
    expect(noticeSaid({ name: 'Costs', what: 'changed' })).toBe('Updated by an agent: Costs.')
    // An agent's put back of an earlier state is a change to the person who looks at it.
    expect(noticeSaid({ name: 'Costs', what: 'back' })).toBe('Updated by an agent: Costs.')
    expect(noticeSaid({ name: 'Costs', what: 'removed' })).toBe('Taken out by an agent: Costs.')
    expect(noticeSaid({ name: 'Costs', what: 'off' })).toBe('Switched off by an agent: Costs.')
    expect(noticeSaid({ name: 'Costs', what: 'on' })).toBe('Switched on by an agent: Costs.')
  })

  it('says of a row under "Taken out" what is true of it: it was part of the app, or it was only offered', () => {
    expect(takenOutSaid({ accepted: true })).toBe('Taken out of this app.')
    expect(takenOutSaid({ accepted: false })).toBe('An offer that was withdrawn.')
  })
})

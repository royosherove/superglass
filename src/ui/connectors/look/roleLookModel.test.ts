import { beforeEach, describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../../model/types'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import type { Following } from './follows'
import { roleLookOf, roleLookSentence, takeLookOfRole } from './roleLookModel'

/**
 * What the bar and the panel say of a connector's look in AI factory: one sentence for each state, and it says
 * what the connector does when a later connector changes what it is in a run.
 */
describe('the sentence about a look and its role', () => {
  const say = (...following: Following[]): string => roleLookSentence(following)

  it('says of one connector what follows and what stays', () => {
    expect(say('all')).toBe('Dashes, width and ends follow what this connector is in a run until you change one here.')
    expect(say('butEnd')).toBe(
      'The end you chose stays. Dashes, width and the other end follow what this connector is in a run. Look of its role makes that end follow again.',
    )
    expect(say('butEnds')).toBe('The ends you chose stay. Dashes and width follow what this connector is in a run. Look of its role makes the ends follow again.')
    expect(say('none')).toBe('This connector keeps the look you gave it.')
  })

  it('says of several that are alike what it says of one', () => {
    expect(say('all', 'all')).toBe('Dashes, width and ends follow what these connectors are in a run until you change one here.')
    expect(say('butEnd', 'butEnds')).toBe(
      'The ends you chose stay. The rest of the look follows what these connectors are in a run. Look of their roles makes the ends follow again.',
    )
    expect(say('none', 'none')).toBe('These connectors keep the look you gave them.')
  })

  it('counts those that keep a look of their own, and those that keep an end, among several', () => {
    expect(say('none', 'all', 'all')).toBe('1 of these 3 connectors keeps the look you gave it.')
    expect(say('none', 'all', 'none')).toBe('2 of these 3 connectors keep the look you gave them.')
    expect(say('all', 'butEnd', 'all')).toBe('1 of these 3 connectors keeps an end you chose.')
    expect(say('butEnds', 'butEnd', 'all')).toBe('2 of these 3 connectors keep an end you chose.')
    expect(say('none', 'butEnd', 'all')).toBe('1 of these 3 connectors keeps the look you gave it. 1 keeps an end you chose.')
    expect(say('none', 'butEnd')).toBe('1 of these 2 connectors keeps the look you gave it. 1 keeps an end you chose.')
    expect(say('none', 'none', 'butEnd', 'butEnds')).toBe('2 of these 4 connectors keep the look you gave them. 2 keep an end you chose.')
  })
})

describe('"Look of its role"', () => {
  const HAND_OFF = 'e_new_ticket_to_agent'
  const store = () => useDoc.getState()
  const looks = () => roleLookOf(store().doc, [HAND_OFF, 'gone'])

  beforeEach(() => store().setDocument(loadSample('ticket-to-pull-request') as ArchDocument))

  it('is offered for a connector whose chosen end is the role’s own, and gives the end back to the role in one step', () => {
    expect(looks()).toEqual({ following: ['all'], own: [] })
    store().sayEdgeHeads([HAND_OFF], { arrowEnd: 'arrow' })
    expect(store().doc.edges[HAND_OFF].headsSaid).toBe('end')
    expect(looks()).toEqual({ following: ['butEnd'], own: [HAND_OFF] })

    const steps = store().past.length
    takeLookOfRole([HAND_OFF])
    expect('headsSaid' in store().doc.edges[HAND_OFF]).toBe(false)
    expect(looks()).toEqual({ following: ['all'], own: [] })
    expect(store().past.length).toBe(steps + 1)
    store().undo()
    expect(store().doc.edges[HAND_OFF].headsSaid).toBe('end')
  })

  it('files nothing for a connector that follows whole', () => {
    const steps = store().past.length
    takeLookOfRole([HAND_OFF])
    expect(store().past.length).toBe(steps)
  })
})

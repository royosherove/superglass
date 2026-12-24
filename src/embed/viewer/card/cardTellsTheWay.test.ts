import { describe, expect, it } from 'vitest'
import { flowingPlace } from '../../../hoverFlow/flowing'
import type { Flowing } from '../../../hoverFlow/flowing'
import { DOTS_UP_TO } from '../../../hoverFlow/large'
import { drawing, wire } from '../../../model/testing/drawing'
import type { ArchDocument, ID } from '../../../model/types'
import { cardSays } from './cardSays'
import { cardTellsTheWay } from './cardTellsTheWay'
import type { CardUp } from './cardTellsTheWay'

/** A place with a clock that counts its own asks, and every answer that its listener heard, in order. */
function madePlace() {
  let asked = 0
  const place = flowingPlace(() => (asked += 1))
  const heard: (Flowing | null)[] = []
  place.onFlowing(() => heard.push(place.flowingNow()))
  return { place, heard }
}

/** A dairy: milk goes to the churn and the churn to the press; the scale is planned and nothing joins it. With `connectors` in all, the rest between pails. */
function dairy(connectors = 2): ArchDocument {
  const pails = Array.from({ length: connectors }, (_, at) => `pail ${at}`)
  const doc = drawing(['milk', 'churn', 'press', 'scale', ...pails], [wire('m', 'milk', 'churn'), wire('c', 'churn', 'press'), ...pails.slice(2).map((pail, at) => wire(`p${at}`, pails[at], pail))])
  doc.nodes.scale = { ...doc.nodes.scale, state: 'planned' }
  return doc
}

/** The card of a shape of that dairy as it stands drawn in a corner, with no less motion asked; `other` says what differs. */
const cardOf = (shape: ID, other: Partial<CardUp> = {}): CardUp => {
  const drawn = other.drawing ?? dairy()
  return { shape, says: cardSays(drawn as ArchDocument, shape)!, placed: true, lessMotion: false, drawing: drawn, ...other }
}

describe('what the card of an embedded diagram tells the place that shows the way of connectors', () => {
  it('counts the connectors of the made dairy as the rows say', () => {
    expect([dairy(), dairy(DOTS_UP_TO), dairy(DOTS_UP_TO + 1)].map((doc) => Object.keys(doc.edges).length)).toEqual([2, DOTS_UP_TO, DOTS_UP_TO + 1])
  })

  it('tells of less motion and of a large drawing before the shape: one answer names the shape, with dots that travel, and one says that the card is gone', () => {
    const { place, heard } = madePlace()
    const gone = cardTellsTheWay(place, cardOf('milk'))
    expect(heard).toEqual([{ of: { shape: 'milk' }, since: 1, travel: true }])
    gone?.()
    expect(heard).toEqual([{ of: { shape: 'milk' }, since: 1, travel: true }, null])
  })

  it('where less motion is asked the one answer that names the shape says that nothing travels, and no answer ever says that dots do', () => {
    const { place, heard } = madePlace()
    cardTellsTheWay(place, cardOf('milk', { lessMotion: true }))?.()
    expect(heard).toEqual([{ of: { shape: 'milk' }, since: 1, travel: false }, null])
  })

  it('on a drawing of one connector more than the dots move on nothing travels, and at the most that they move on they do', () => {
    const large = madePlace()
    cardTellsTheWay(large.place, cardOf('milk', { drawing: dairy(DOTS_UP_TO + 1) }))?.()
    expect(large.heard).toEqual([{ of: { shape: 'milk' }, since: 1, travel: false }, null])
    const atTheMost = madePlace()
    cardTellsTheWay(atTheMost.place, cardOf('milk', { drawing: dairy(DOTS_UP_TO) }))
    expect(atTheMost.heard).toEqual([{ of: { shape: 'milk' }, since: 1, travel: true }])
  })

  it('tells nothing for a card that says a state and lists no neighbour', () => {
    const { place, heard } = madePlace()
    expect(cardOf('scale').says.state).not.toBe('')
    expect(cardTellsTheWay(place, cardOf('scale'))).toBeUndefined()
    expect(heard).toEqual([])
  })

  it('tells nothing for a card that found no corner to stand in', () => {
    const { place, heard } = madePlace()
    expect(cardTellsTheWay(place, cardOf('milk', { placed: false }))).toBeUndefined()
    expect(heard).toEqual([])
  })

  it('a second card, of another shape, is named with a later moment', () => {
    const { place, heard } = madePlace()
    cardTellsTheWay(place, cardOf('milk'))?.()
    cardTellsTheWay(place, cardOf('churn'))
    expect(heard).toEqual([{ of: { shape: 'milk' }, since: 1, travel: true }, null, { of: { shape: 'churn' }, since: 2, travel: true }])
    expect(place.flowingNow()).toEqual({ of: { shape: 'churn' }, since: 2, travel: true })
  })
})

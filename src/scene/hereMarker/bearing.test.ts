import { afterEach, describe, expect, it, vi } from 'vitest'

// The finder's module brings the list of commands and the card with it: what it says of a going is the test's to say.
const going = vi.hoisted(() => ({ ringed: null as string | null }))
vi.mock('../../ui/find/go', () => ({ ringedForTheRoom: () => going.ringed }))
vi.mock('../bridge', () => ({ invalidate: vi.fn() }))

import { goingSelected } from '../../commands/selectedByGoing'
import type { FilmCardLaid } from '../../store/filmCardLaid'
import { useUI } from '../../store/uiStore'
import type { GestureKind } from '../../store/uiStore'
import { chooseMarker, resetMarker } from '../../ui/settings/markerChoices'
import { bearerNow, STANDS_BACK, strengthNow } from './bearing'
import { pointOut } from './pointOut'

const select = (nodeIds: string[], edgeIds: string[] = []): void => useUI.setState({ selection: { nodeIds, edgeIds } })

afterEach(() => {
  going.ringed = null
  pointOut(null)
  resetMarker()
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, gesture: null, editing: null, exporting: false, filmShowsHover: false, filmCard: null })
})

describe('the item that bears the marker now', () => {
  it('is none while nothing is selected', () => {
    expect(bearerNow()).toBeNull()
  })

  it('is the shape selected last, and the connector selected last where no shape is', () => {
    select(['a', 'b'], ['e'])
    expect(bearerNow()).toEqual({ id: 'b', kind: 'shape', by: 'selected' })
    select([], ['e', 'f'])
    expect(bearerNow()).toEqual({ id: 'f', kind: 'connector', by: 'selected' })
  })

  it('is the shape a going has just shown, though another is still selected, and the selected one again when the going\'s mark ends', () => {
    select(['bedrock'])
    going.ringed = 'task-board'
    expect(bearerNow()).toEqual({ id: 'task-board', kind: 'shape', by: 'ringed' })
    going.ringed = null
    expect(bearerNow()).toEqual({ id: 'bedrock', kind: 'shape', by: 'selected' })
  })

  it('is the shape pointed out through the door, before both, until the door is told null', () => {
    select(['bedrock'])
    going.ringed = 'task-board'
    pointOut('neighbour')
    expect(bearerNow()).toEqual({ id: 'neighbour', kind: 'shape', by: 'pointed' })
    pointOut(null)
    expect(bearerNow()?.id).toBe('task-board')
  })

  it('is what is selected only while a going selected it, where a person chose that the marker appears after going to an item', () => {
    chooseMarker('appears', 'going')
    select(['bedrock'])
    expect(bearerNow()).toBeNull()
    goingSelected(useUI.getState().selection)
    expect(bearerNow()).toEqual({ id: 'bedrock', kind: 'shape', by: 'selected' })
    select(['bedrock'])
    expect(bearerNow()).toBeNull()
  })

  it('is a shape that a going shows without selecting it, or that is pointed out, also where the marker appears after going to an item', () => {
    chooseMarker('appears', 'going')
    select(['bedrock'])
    going.ringed = 'task-board'
    expect(bearerNow()).toEqual({ id: 'task-board', kind: 'shape', by: 'ringed' })
    pointOut('neighbour')
    expect(bearerNow()).toEqual({ id: 'neighbour', kind: 'shape', by: 'pointed' })
  })
})

describe('the item that bears the marker in a film', () => {
  const card: FilmCardLaid = { item: { node: 'a' }, came: 500, stands: 'corner', pointer: { x: 0.5, y: 0.5 }, neighbour: 'c', viewMayBeOut: true, arrow: null, theme: 'dark', seen: false }

  it('is the neighbour that was pointed at in the card of a recording that shows its hover, and none where it shows none or the hand pointed at none', () => {
    useUI.setState({ exporting: true, filmShowsHover: true, filmCard: card })
    expect(bearerNow()).toEqual({ id: 'c', kind: 'shape', by: 'pointed' })
    useUI.setState({ filmShowsHover: false })
    expect(bearerNow()).toBeNull()
    useUI.setState({ filmShowsHover: true, filmCard: { ...card, neighbour: null } })
    expect(bearerNow()).toBeNull()
  })

  it('is nothing of the person at the page: not what they selected, went to or point at; and their hand at work leaves the marker whole', () => {
    select(['a'])
    going.ringed = 'b'
    pointOut('b')
    useUI.setState({ exporting: true, filmShowsHover: true, filmCard: null, gesture: 'connect', editing: { type: 'node', id: 'a' } })
    expect(bearerNow()).toBeNull()
    useUI.setState({ filmCard: card })
    expect([bearerNow()?.id, strengthNow()]).toEqual(['c', 1])
  })
})

describe('how strongly the marker is drawn', () => {
  it('is whole at rest', () => {
    expect(strengthNow()).toBe(1)
  })

  it('is a third while a loop is drawn out of the item', () => {
    useUI.setState({ gesture: 'homeLoop' })
    expect(strengthNow()).toBe(STANDS_BACK)
    useUI.setState({ gesture: null })
    expect(strengthNow()).toBe(1)
  })

  it('is a third while a connector is drawn from the item, or a handle resizes or turns it', () => {
    for (const gesture of ['connect', 'resize', 'rotate'] as const) {
      useUI.setState({ gesture })
      expect(strengthNow()).toBe(STANDS_BACK)
    }
    expect(STANDS_BACK).toBeCloseTo(1 / 3)
  })

  it('stays whole while the shape itself is moved or carried to another layer, and for what is not at the item: a box drawn, a pan, a turn of the view', () => {
    for (const gesture of ['move', 'lift', 'marquee', 'pan', 'orbit'] satisfies GestureKind[]) {
      useUI.setState({ gesture })
      expect(strengthNow()).toBe(1)
    }
  })

  it('is a third while a name is typed, and whole again when the typing ends', () => {
    useUI.setState({ editing: { kind: 'node', id: 'a' } as never })
    expect(strengthNow()).toBe(STANDS_BACK)
    useUI.setState({ editing: null })
    expect(strengthNow()).toBe(1)
  })
})

// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DRAG_A_DOT } from '../../../pointer/words'
import { useUI } from '../../../store/uiStore'
import { HOVER_DELAY } from '../../../ui/kit/Tooltip'
import { DOT_SIDES } from '../dots'
import { useVisuals } from '../visuals'
import { sayHeldBack, useDotsWords, useDotsWordsOf } from './dotsHeldBack'

/** Whether this person has pulled a dot twice (dotsLearned.ts), and who is told when they have: a case says. */
const dots = vi.hoisted(() => ({ learned: true, readers: new Set<() => void>() }))
vi.mock('./dotsLearned', () => ({
  dotsAreLearned: () => dots.learned,
  onDotsLearned: (reader: () => void) => (dots.readers.add(reader), () => dots.readers.delete(reader)),
}))

/**
 * When the word of the held-back dots is said, with a clock in hand: the status line
 * hears it once the pointer has rested on the shape for as long as the shape's card waits, and not while it
 * crosses; the card of a shape hears it at once and keeps it while the shape's dots are not on the stage. And
 * when both say how a line is pulled from a shape that offers every dot.
 */
const SOME = 'Zoom in to connect from the other sides.'

let host: HTMLElement
let root: Root

function Says({ of, teaches = false }: { of?: string; teaches?: boolean }) {
  const bar = useDotsWords(teaches)
  const card = useDotsWordsOf(of ?? 'a')
  return (
    <>
      <p id="bar">{bar}</p>
      <p id="card">{card}</p>
    </>
  )
}

const bar = () => document.getElementById('bar')!.textContent
const card = () => document.getElementById('card')!.textContent
const pointAt = (nodeId: string | null) => act(() => (useVisuals.setState({ dotHostId: nodeId }), void useUI.setState({ hoveredNodeId: nodeId })))
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const held = (nodeId: string, is: boolean) => act(() => sayHeldBack(nodeId, 'e', is))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Says />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const nodeId of ['a', 'b', 'c']) for (const side of DOT_SIDES) sayHeldBack(nodeId, side, false)
  useVisuals.setState({ dotHostId: null, carriedTo: null, hotDot: null })
  useUI.setState({ hoveredNodeId: null })
  useUI.getState().select({ nodeIds: [] })
  dots.learned = true
  vi.useRealTimers()
})

describe('the status line hears of the held-back dots when the pointer rests on their shape', () => {
  it('is silent while the pointer crosses three shapes, each for less than the card’s rest', () => {
    for (const nodeId of ['a', 'b', 'c']) {
      pointAt(nodeId)
      held(nodeId, true)
      wait(HOVER_DELAY - 1)
      expect(bar(), nodeId).toBe('')
    }
  })

  it('says the sentence once the pointer has rested on the shape for the card’s own delay', () => {
    pointAt('a')
    held('a', true)
    wait(HOVER_DELAY - 1)
    expect(bar()).toBe('')
    wait(1)
    expect(bar()).toBe(SOME)
  })

  it('is gone the moment the pointer leaves the shape’s face, and a return to the shape rests anew', () => {
    pointAt('a')
    held('a', true)
    wait(HOVER_DELAY)
    pointAt(null)
    expect(bar()).toBe('')
    pointAt('a')
    expect(bar()).toBe('')
    wait(HOVER_DELAY)
    expect(bar()).toBe(SOME)
  })

  it('is silent on the way from the face to a dot, where the dots still stand, and speaks on the dot without a second rest', () => {
    pointAt('a')
    held('a', true)
    wait(HOVER_DELAY)
    act(() => void useUI.setState({ hoveredNodeId: null }))
    expect(bar()).toBe('')
    act(() => useVisuals.setState({ hotDot: { nodeId: 'a', side: 'n' } }))
    expect(bar()).toBe(SOME)
  })
})

describe('the card of a shape hears of its held-back dots', () => {
  it('says the sentence as the dots say it, with no rest of its own, and follows them', () => {
    pointAt('a')
    held('a', true)
    expect(card()).toBe(SOME)
    held('a', false)
    expect(card()).toBe('')
  })

  it('keeps what the dots said last while they are not on the stage: the hand has gone into the card', () => {
    pointAt('a')
    held('a', true)
    pointAt(null)
    held('a', false)
    expect(card()).toBe(SOME)
  })

  it('says nothing of another shape’s dots', () => {
    pointAt('b')
    held('b', true)
    expect(card()).toBe('')
  })
})

describe('how a line is pulled from a shape that offers every dot, until this person has pulled a dot twice', () => {
  /** A person who has not learned the dots yet, on a bar that teaches (Build's) or one that does not. */
  const newPerson = (teaches: boolean) => {
    dots.learned = false
    act(() => root.render(<Says teaches={teaches} />))
  }
  const learn = () => act(() => ((dots.learned = true), dots.readers.forEach((reader) => reader())))
  const select = (nodeIds: string[]) => act(() => useUI.getState().select({ nodeIds }))

  it('the card says it the moment the shape’s dots are up, and the bar that teaches once the pointer has rested', () => {
    newPerson(true)
    pointAt('a')
    expect(card()).toBe(DRAG_A_DOT)
    expect(bar()).toBe('')
    wait(HOVER_DELAY)
    expect(bar()).toBe(DRAG_A_DOT)
  })

  it('a bar that does not teach never says it: Basic’s, and every view’s but Build’s', () => {
    newPerson(false)
    pointAt('a')
    wait(HOVER_DELAY)
    expect(bar()).toBe('')
    expect(card()).toBe(DRAG_A_DOT)
  })

  it('where a dot is held back the sentence of zooming in stands in its place, in the card and in the bar', () => {
    newPerson(true)
    held('a', true)
    pointAt('a')
    wait(HOVER_DELAY)
    expect(card()).toBe(SOME)
    expect(bar()).toBe(SOME)
    held('a', false)
    expect(card()).toBe(DRAG_A_DOT)
    expect(bar()).toBe(DRAG_A_DOT)
  })

  it('says nothing of a selected shape: its dots came with the press', () => {
    newPerson(true)
    select(['a'])
    pointAt('a')
    wait(HOVER_DELAY)
    expect(card()).toBe('')
    expect(bar()).toBe('')
    select([])
    expect(card()).toBe(DRAG_A_DOT)
    expect(bar()).toBe(DRAG_A_DOT)
  })

  it('falls silent in both the moment the second pull is counted', () => {
    newPerson(true)
    pointAt('a')
    wait(HOVER_DELAY)
    expect(bar()).toBe(DRAG_A_DOT)
    learn()
    expect(bar()).toBe('')
    expect(card()).toBe('')
  })

  it('the card keeps it while the shape’s dots are not on the stage: the hand has gone into the card', () => {
    newPerson(true)
    pointAt('a')
    pointAt(null)
    expect(card()).toBe(DRAG_A_DOT)
    expect(bar()).toBe('')
  })
})

import { describe, expect, it } from 'vitest'
import { AROUND, drawnRound } from './ringBox'

describe('where the ring is drawn round a box', () => {
  const WINDOW = { width: 900, height: 700 }

  it('stands 3 px outside a control, and 3 px inside a part of the window', () => {
    expect(drawnRound({ left: 100, top: 50, right: 140, bottom: 80 }, AROUND, WINDOW)).toEqual({ left: 97, top: 47, right: 143, bottom: 83 })
    expect(drawnRound({ left: 100, top: 50, right: 140, bottom: 80 }, -AROUND, WINDOW)).toEqual({ left: 103, top: 53, right: 137, bottom: 77 })
  })

  it('is whole in the window round a thing that reaches the window’s edge: the list of layers at the right, a shape the stage cuts at its foot', () => {
    expect(drawnRound({ left: 604, top: 137, right: 900, bottom: 230 }, AROUND, WINDOW)).toEqual({ left: 601, top: 134, right: 897, bottom: 233 })
    expect(drawnRound({ left: -40, top: 660, right: 300, bottom: 700 }, AROUND, WINDOW)).toEqual({ left: 3, top: 657, right: 303, bottom: 697 })
  })
})

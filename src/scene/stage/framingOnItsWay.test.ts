import { describe, expect, it } from 'vitest'
import { fitPercentOfDrawing, framingOnItsWay, registerRig } from './Rig'
import type { Rig } from './Rig'

describe('whether a framing is still on its way, for what an act begins on the stage beside it', () => {
  it('is what the rig of the mounted stage says of the move under way', () => {
    let moves = true
    const forget = registerRig({ framingMoves: () => moves } as unknown as Rig)
    try {
      expect(framingOnItsWay()).toBe(true)
      moves = false
      expect(framingOnItsWay()).toBe(false)
    } finally {
      forget()
    }
  })

  it('is no where no stage is mounted', () => {
    expect(framingOnItsWay()).toBe(false)
  })
})

describe('the per cent the drawing itself would stand at, fitted into a part of the stage', () => {
  const PART = { x: 0, y: 174, width: 932, height: 168 }

  it('is what the rig of the mounted stage answers for that part', () => {
    const asked: unknown[] = []
    const forget = registerRig({ percentOfDrawingIn: (part: unknown) => (asked.push(part), 12.5) } as unknown as Rig)
    try {
      expect(fitPercentOfDrawing(PART)).toBe(12.5)
      expect(asked).toEqual([PART])
    } finally {
      forget()
    }
  })

  it('is null where no stage is mounted', () => {
    expect(fitPercentOfDrawing(PART)).toBeNull()
  })
})

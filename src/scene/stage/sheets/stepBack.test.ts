import { afterEach, describe, expect, it } from 'vitest'
import { DIMMED_OPACITY } from '../../nodes/constants'
import { stageView } from '../viewState'
import { endStepBack, isSteppingBack, keepStepBackFor, startStepBack, STEP_BACK, STEP_BACK_MS, stepBackDepth, stepBackShare } from './stepBack'

describe('the other layers step back for a layer that was asked for in the flat view', () => {
  afterEach(() => {
    endStepBack()
    stageView.flat = 1
  })

  it('goes in 150 ms, stays 900 ms and comes back in 300 ms', () => {
    expect(STEP_BACK).toEqual({ goes: 150, stays: 900, returns: 300 })
    expect(STEP_BACK_MS).toBe(1350)
  })

  it('goes back evenly, stays all the way back, comes again evenly, and is over when its time is up', () => {
    expect(stepBackDepth(0)).toBe(0)
    expect(stepBackDepth(75)).toBeCloseTo(0.5, 5)
    expect(stepBackDepth(150)).toBe(1)
    expect(stepBackDepth(600)).toBe(1)
    expect(stepBackDepth(1050)).toBe(1)
    expect(stepBackDepth(1200)).toBeCloseTo(0.5, 5)
    expect(stepBackDepth(1350)).toBe(0)
    expect(stepBackDepth(5000)).toBe(0)
    expect(stepBackDepth(-5)).toBe(0)
  })

  it('is at once, there and back, for a person who asked for reduced motion', () => {
    expect(stepBackDepth(0, true)).toBe(1)
    expect(stepBackDepth(1349, true)).toBe(1)
    expect(stepBackDepth(1350, true)).toBe(0)
  })

  it('takes every layer but the one in hand to the share of a layer out of focus, and gives it back', () => {
    startStepBack('upper', false, 1000)
    expect(stepBackShare('upper', 1600)).toBe(1)
    expect(stepBackShare('lower', 1000)).toBe(1)
    expect(stepBackShare('lower', 1075)).toBeCloseTo(1 - (1 - DIMMED_OPACITY) / 2, 5)
    expect(stepBackShare('lower', 1600)).toBeCloseTo(DIMMED_OPACITY, 5)
    expect(stepBackShare('other', 1600)).toBeCloseTo(DIMMED_OPACITY, 5)
    expect(stepBackShare('lower', 1000 + STEP_BACK_MS)).toBe(1)
    // over: it does not start again by itself
    expect(stepBackShare('lower', 1600)).toBe(1)
  })

  it('is one step: a second layer asked for takes it over', () => {
    startStepBack('upper', false, 1000)
    startStepBack('lower', false, 1500)
    expect(stepBackShare('lower', 1700)).toBe(1)
    expect(stepBackShare('upper', 1700)).toBeCloseTo(DIMMED_OPACITY, 5)
  })

  it('is kept for the layer in hand alone: once another layer is in hand every layer is whole at once', () => {
    startStepBack('upper', false, 1000)
    keepStepBackFor('upper')
    expect(stepBackShare('lower', 1600)).toBeCloseTo(DIMMED_OPACITY, 5)
    keepStepBackFor('lower')
    expect(stepBackShare('lower', 1600)).toBe(1)
    expect(stepBackShare('other', 1600)).toBe(1)
    expect(isSteppingBack(1600)).toBe(false)
  })

  it('says for how long frames are wanted, and ends at once when it is ended', () => {
    expect(isSteppingBack(1000)).toBe(false)
    startStepBack('upper', false, 1000)
    expect(isSteppingBack(1000)).toBe(true)
    expect(isSteppingBack(2349)).toBe(true)
    expect(isSteppingBack(2350)).toBe(false)
    startStepBack('upper', true, 3000)
    expect(stepBackShare('lower', 3000)).toBeCloseTo(DIMMED_OPACITY, 5)
    endStepBack()
    expect(isSteppingBack(3001)).toBe(false)
    expect(stepBackShare('lower', 3001)).toBe(1)
  })

  it('is nothing in 3D, where the sheet of the layer speaks, and less as the view tilts', () => {
    startStepBack('upper', false, 1000)
    stageView.flat = 0
    expect(stepBackShare('lower', 1600)).toBe(1)
    stageView.flat = 0.5
    expect(stepBackShare('lower', 1600)).toBeCloseTo(1 - (1 - DIMMED_OPACITY) / 2, 5)
  })
})

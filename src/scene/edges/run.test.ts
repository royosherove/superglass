import { beforeEach, describe, expect, it, vi } from 'vitest'

// The stage contract is tested where it lives (src/factory/stage.test.ts); here it says what the test tells it to.
const contract = vi.hoisted(() => ({
  look: (_id: string): unknown => ({ emphasis: 1, role: 'flow', glow: 0, now: null }),
  picture: (): unknown => null,
  asked: [] as string[],
}))
vi.mock('../../factory', () => ({
  connectorLook: (id: string) => {
    contract.asked.push(id)
    return contract.look(id)
  },
  stagePicture: () => contract.picture(),
}))

import { fadeNow } from './fade'
import { edgeAsItLeft, edgeEmphasis, edgeGlow, edgeSpot, edgeTint, forgetEdgeLeft, noteEdgeLeft, runOnStage } from './run'

describe('a connector in a run', () => {
  beforeEach(() => {
    contract.asked = []
    contract.look = () => ({ emphasis: 1, role: 'flow', glow: 0, now: null })
    contract.picture = () => null
  })

  it('is drawn as usual when the run says so: Basic, and no run on the stage', () => {
    expect(edgeEmphasis('e1')).toBe(1)
    expect(edgeGlow('e1')).toBe(0)
    // And with that its opacity is the very number it is without the run.
    const layers = { source: 'a', target: 'b' }
    expect(fadeNow({ layers, opacity: 0.22, emphasis: () => edgeEmphasis('e1') })).toBe(fadeNow({ layers, opacity: 0.22 }))
  })

  it('asks the stage contract about its own connector, every time it is read', () => {
    contract.look = (id) => (id === 'lit' ? { emphasis: 1, glow: 1 } : { emphasis: 0.25, glow: 0 })
    expect(edgeEmphasis('lit')).toBe(1)
    expect(edgeGlow('lit')).toBe(1)
    expect(edgeEmphasis('other')).toBe(0.25)
    expect(edgeGlow('other')).toBe(0)
    expect(contract.asked).toEqual(['lit', 'lit', 'other', 'other'])
    // Read afresh: the easing of what is lit and the fading of a glow are seen frame by frame.
    contract.look = () => ({ emphasis: 0.6, glow: 0.3 })
    expect(edgeEmphasis('other')).toBe(0.6)
    expect(edgeGlow('other')).toBe(0.3)
  })

  it('steps a connector back to a quarter of whatever it would be drawn at', () => {
    contract.look = () => ({ emphasis: 0.25, glow: 0 })
    const layers = { source: 'a', target: 'b' }
    expect(fadeNow({ layers, opacity: 1, emphasis: () => edgeEmphasis('e1') })).toBe(0.25)
    expect(fadeNow({ layers, opacity: 0.22, emphasis: () => edgeEmphasis('e1') })).toBeCloseTo(0.055, 9)
  })

  it('keeps to 0 … 1 and takes an answer that is not a number for "as usual"', () => {
    contract.look = () => ({ emphasis: 3, glow: 9 })
    expect(edgeEmphasis('e1')).toBe(1)
    expect(edgeGlow('e1')).toBe(1)
    for (const odd of [Number.NaN, -1, undefined, null, 'half']) {
      contract.look = () => ({ emphasis: odd, glow: odd })
      expect(edgeEmphasis('e1')).toBe(1)
      expect(edgeGlow('e1')).toBe(0)
    }
    contract.look = () => ({ emphasis: 0, glow: 0 })
    expect(edgeEmphasis('e1')).toBe(0)
  })

  it('knows a run is on the stage by its picture: none in Basic, none before the first run, none when it fails', () => {
    expect(runOnStage()).toBe(false)
    contract.picture = () => ({ time: 0, stations: new Map(), links: new Map() })
    expect(runOnStage()).toBe(true)
    contract.picture = () => {
      throw new Error('not built yet')
    }
    expect(runOnStage()).toBe(false)
  })

  it('leaves the drawing whole when the contract fails or answers nothing', () => {
    contract.look = () => {
      throw new Error('not built yet')
    }
    expect(edgeEmphasis('e1')).toBe(1)
    expect(edgeGlow('e1')).toBe(0)
    expect(edgeTint('e1')).toBeNull()
    contract.look = () => undefined
    expect(edgeEmphasis('e1')).toBe(1)
    expect(edgeGlow('e1')).toBe(0)
    expect(edgeTint('e1')).toBeNull()
  })
})

describe('a connector that is lit while someone presents (2.8)', () => {
  beforeEach(() => {
    contract.asked = []
    contract.look = () => ({ emphasis: 1, role: 'flow', glow: 0, now: null })
    contract.picture = () => null
  })

  it('is not lit when the run says nothing of it: Basic, no room, a look from before the field was there', () => {
    expect(edgeSpot('e1')).toBe(0)
    expect(contract.asked).toEqual(['e1'])
  })

  it('is as far lit as the run says, kept to 0 … 1, and what is no share is "not lit"', () => {
    contract.look = () => ({ emphasis: 1, glow: 0, lit: 0.4 })
    expect(edgeSpot('e1')).toBe(0.4)
    contract.look = () => ({ emphasis: 1, glow: 0, lit: 7 })
    expect(edgeSpot('e1')).toBe(1)
    for (const odd of [Number.NaN, -1, undefined, null, 'half']) {
      contract.look = () => ({ emphasis: 1, glow: 0, lit: odd })
      expect(edgeSpot('e1')).toBe(0)
    }
  })

  it('is read by itself: the glow of work that travelled is not made of it, and a contract that fails lights nothing', () => {
    contract.look = () => ({ emphasis: 1, glow: 0, lit: 1 })
    expect(edgeGlow('e1')).toBe(0)
    expect(edgeSpot('e1')).toBe(1)
    contract.look = () => {
      throw new Error('no run')
    }
    expect(edgeSpot('e1')).toBe(0)
  })
})

describe('a connector in a lens', () => {
  beforeEach(() => {
    contract.asked = []
    contract.look = () => ({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
    contract.picture = () => null
  })

  it('has no colour of a lens when the contract says none: Basic, the lens Nothing, a connector outside every group', () => {
    expect(edgeTint('e1')).toBeNull()
    // A look from before the lens was part of the contract says nothing about it at all.
    contract.look = () => ({ emphasis: 1, role: 'flow', glow: 0, now: null })
    expect(edgeTint('e1')).toBeNull()
  })

  it('is in the colour of its own group, asked afresh every time it is read', () => {
    contract.look = (id) => ({ emphasis: 1, glow: 0, tint: id === 'reads' ? '#7fd6e8' : id === 'writes' ? '#3d6dff' : null })
    expect(edgeTint('reads')).toBe('#7fd6e8')
    expect(edgeTint('writes')).toBe('#3d6dff')
    expect(edgeTint('other')).toBeNull()
    expect(contract.asked).toEqual(['reads', 'writes', 'other'])
    // The next lens, or the lens Nothing: the colour is gone the next time it is read.
    contract.look = () => ({ emphasis: 1, glow: 0, tint: null })
    expect(edgeTint('reads')).toBeNull()
  })

  it('takes what is not a colour for no colour, and a colour written short or with room round it for the colour', () => {
    for (const odd of [undefined, 0, 1, true, '', 'blue', 'rgb(0, 0, 255)', '#7fd6e', '#7fd6e8ff', '7fd6e8', {}, ['#7fd6e8'], Number.NaN]) {
      contract.look = () => ({ emphasis: 1, glow: 0, tint: odd })
      expect(edgeTint('e1')).toBeNull()
    }
    contract.look = () => ({ emphasis: 1, glow: 0, tint: '#ABC' })
    expect(edgeTint('e1')).toBe('#ABC')
    contract.look = () => ({ emphasis: 1, glow: 0, tint: ' #3d6dff ' })
    expect(edgeTint('e1')).toBe('#3d6dff')
  })

  it('reads the colour by itself: a look whose other answers are not numbers still has its colour', () => {
    contract.look = () => ({ emphasis: 'half', glow: null, tint: '#2fc55e' })
    expect(edgeTint('e1')).toBe('#2fc55e')
    expect(edgeEmphasis('e1')).toBe(1)
    expect(edgeGlow('e1')).toBe(0)
  })
})

describe('a connector that was taken out of the diagram', () => {
  it('is not known to have left until it is said to have', () => {
    expect(edgeAsItLeft('gone')).toBeNull()
  })

  it('is remembered as it was last drawn: the colour of its lens and how far it had stepped back', () => {
    const drawn = { tint: '#7fd6e8', emphasis: 0.25 }
    noteEdgeLeft('gone', drawn)
    expect(edgeAsItLeft('gone')).toEqual({ tint: '#7fd6e8', emphasis: 0.25 })
    // What was said is kept, not the thing it was said with: that goes on changing frame by frame.
    drawn.tint = '#3d6dff'
    drawn.emphasis = 1
    expect(edgeAsItLeft('gone')).toEqual({ tint: '#7fd6e8', emphasis: 0.25 })
    // It asks the contract nothing: the contract knows nothing of it any more.
    contract.asked = []
    edgeAsItLeft('gone')
    expect(contract.asked).toEqual([])
    noteEdgeLeft('plain', { tint: null, emphasis: 1 })
    expect(edgeAsItLeft('plain')).toEqual({ tint: null, emphasis: 1 })
    forgetEdgeLeft('gone')
    forgetEdgeLeft('plain')
  })

  it('reads how far it had stepped back as it reads the contract: what is no share is "as usual"', () => {
    noteEdgeLeft('gone', { tint: null, emphasis: Number.NaN })
    expect(edgeAsItLeft('gone')?.emphasis).toBe(1)
    noteEdgeLeft('gone', { tint: null, emphasis: 3 })
    expect(edgeAsItLeft('gone')?.emphasis).toBe(1)
    forgetEdgeLeft('gone')
  })

  it('is forgotten when it is back, and the last to leave are the ones kept: nothing stays for good', () => {
    noteEdgeLeft('gone', { tint: '#3d6dff', emphasis: 1 })
    forgetEdgeLeft('gone')
    expect(edgeAsItLeft('gone')).toBeNull()
    for (let i = 0; i < 200; i++) noteEdgeLeft(`e${i}`, { tint: null, emphasis: 1 })
    expect(edgeAsItLeft('e0')).toBeNull()
    expect(edgeAsItLeft('e135')).toBeNull()
    expect(edgeAsItLeft('e136')).not.toBeNull()
    expect(edgeAsItLeft('e199')).not.toBeNull()
    // One that leaves again is the latest again.
    noteEdgeLeft('e136', { tint: '#7fd6e8', emphasis: 1 })
    noteEdgeLeft('one more', { tint: null, emphasis: 1 })
    expect(edgeAsItLeft('e136')).toEqual({ tint: '#7fd6e8', emphasis: 1 })
    expect(edgeAsItLeft('e137')).toBeNull()
    for (let i = 0; i < 200; i++) forgetEdgeLeft(`e${i}`)
    forgetEdgeLeft('one more')
  })
})

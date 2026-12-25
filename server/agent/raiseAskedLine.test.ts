import { describe, expect, it } from 'vitest'
import { describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of focus_layers that raises a layer, lets it down or puts all layers
 * back, before the tool has answered: what was asked, in fixed words, and never the name of a layer.
 */

const line = (call: Record<string, unknown>): string => describeToolCall('mcp__superglass__focus_layers', { id: 'orchard', ...call }).line

describe('the line of the chat for a raise that was asked', () => {
  it('says each of the three in fixed words', () => {
    expect(line({ raise: 'Trunks' })).toBe('Asked to raise a layer')
    expect(line({ letDown: 'Trunks' })).toBe('Asked to let a layer down')
    expect(line({ putAllBack: true })).toBe('Asked to put all layers back')
  })

  it('never says the name of the layer, whatever it holds', () => {
    const marks = String.fromCodePoint(0x1b, 0x5b, 0x33, 0x31, 0x6d, 0x202e, 0x200b, 0)
    for (const name of [marks, 'k'.repeat(10_000), '__proto__', 'Trunks']) {
      expect(line({ raise: name })).toBe('Asked to raise a layer')
      expect(line({ letDown: name })).toBe('Asked to let a layer down')
    }
  })

  it('says a form that the tool refuses as the call with none of them', () => {
    const none = line({})
    expect(line({ raise: ['Trunks'] })).toBe(none)
    expect(line({ letDown: 7 })).toBe(none)
    expect(line({ putAllBack: false })).toBe(none)
    expect(line({ putAllBack: 'true' })).toBe(none)
  })

  it('leaves the lines of a focus, a hide and a show as they were', () => {
    expect(line({ layers: ['Roots', 'Trunks'] })).toBe('Focused 2 layers')
    expect(line({ hide: ['Crowns'] })).toBe('Hid 1 layer from view')
    expect(line({ show: ['Crowns'] })).toBe('Brought 1 layer back into view')
    expect(line({})).toBe('Brought every layer back into focus')
  })

  it('keeps the longest of them short', () => {
    expect(Math.max(...[{ raise: 'x' }, { letDown: 'x' }, { putAllBack: true }].map((call) => line(call).length))).toBe(28)
  })
})

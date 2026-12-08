import { describe, expect, it } from 'vitest'
import { isLightColor, normalizeHex, sameColor } from './color'

describe('normalizeHex', () => {
  it('accepts #rgb and #rrggbb, with or without the #, in any case', () => {
    expect(normalizeHex('#FFB627')).toBe('#ffb627')
    expect(normalizeHex('ffb627')).toBe('#ffb627')
    expect(normalizeHex('#0af')).toBe('#00aaff')
    expect(normalizeHex(' 0AF ')).toBe('#00aaff')
  })

  it('rejects everything else', () => {
    for (const bad of ['', '#', 'auto', '#ffff', '#12345', '#1234567', 'zzz', 'rgb(0,0,0)', '#ggg']) {
      expect(normalizeHex(bad), bad).toBeNull()
    }
  })
})

describe('isLightColor', () => {
  it('says which ink a mark on the colour needs', () => {
    expect(isLightColor('#ffffff')).toBe(true)
    expect(isLightColor('#ffd23f')).toBe(true)
    expect(isLightColor('#dfe5ee')).toBe(true)
    expect(isLightColor('#1d1f24')).toBe(false)
    expect(isLightColor('#3d6dff')).toBe(false)
    expect(isLightColor('#000')).toBe(false)
  })

  it('treats an unknown colour as dark', () => {
    expect(isLightColor('auto')).toBe(false)
    expect(isLightColor('rebeccapurple')).toBe(false)
  })
})

describe('sameColor', () => {
  it('ignores case and shorthand', () => {
    expect(sameColor('#FFF', '#ffffff')).toBe(true)
    expect(sameColor('3D6DFF', '#3d6dff')).toBe(true)
    expect(sameColor('#fff', '#000')).toBe(false)
    expect(sameColor('auto', 'auto')).toBe(false)
  })
})

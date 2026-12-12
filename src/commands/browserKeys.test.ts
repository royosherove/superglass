import { describe, expect, it } from 'vitest'
import { BROWSER_KEYS } from './browserKeys'
import type { BrowserKey } from './browserKeys'
import { canonicalChord } from './registry'
import type { Platform } from './registry'

const PLATFORMS: Platform[] = ['mac', 'other']
const rowsOf = (platform: Platform, chord: string): BrowserKey[] => BROWSER_KEYS[platform].filter((row) => row.chord === chord)

describe('the table of the keys that a browser or the system uses itself', () => {
  it('writes every chord as the registry writes it, once for a platform and a place', () => {
    for (const platform of PLATFORMS) {
      const chords = [...new Set(BROWSER_KEYS[platform].map((row) => row.chord))]
      expect(chords.filter((chord) => canonicalChord(chord) !== chord), platform).toEqual([])
      const twice = chords.filter((chord) => {
        const places = rowsOf(platform, chord).map((row) => row.where)
        return places.length > 1 && (places.includes(undefined) || new Set(places).size < places.length)
      })
      expect(twice, platform).toEqual([])
    }
  })

  it('names the commands that accept a loss on every loss row and on no other', () => {
    for (const platform of PLATFORMS) {
      const wrong = BROWSER_KEYS[platform].filter((row) => (row.page === 'loss') !== Boolean(row.only?.length))
      expect(wrong.map((row) => row.chord), platform).toEqual([])
    }
  })

  it('holds nine chords of every browser (a new window, a new tab, close, each with Shift too, the address bar, reload, quit) as never heard or left to the browser, on a Mac and off it', () => {
    const nine = ['Mod+N', 'Mod+T', 'Mod+W', 'Shift+Mod+N', 'Shift+Mod+T', 'Shift+Mod+W', 'Mod+L', 'Mod+R', 'Mod+Q']
    for (const platform of PLATFORMS) {
      const free = nine.filter((chord) => !rowsOf(platform, chord).some((row) => row.page === 'never' || row.page === 'leave'))
      expect(free, platform).toEqual([])
    }
  })
})

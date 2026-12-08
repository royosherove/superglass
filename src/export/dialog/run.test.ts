import { describe, expect, it } from 'vitest'
import { runAnnouncement } from './run'

describe('runAnnouncement', () => {
  it('says that the export started, then each quarter of the way, and nothing in between', () => {
    expect(runAnnouncement('GIF', 0, false)).toBe('Exporting GIF')
    expect(runAnnouncement('GIF', 0.24, false)).toBe('Exporting GIF')
    expect(runAnnouncement('GIF', 0.25, false)).toBe('Exporting GIF, 25% done')
    expect(runAnnouncement('GIF', 0.49, false)).toBe('Exporting GIF, 25% done')
    expect(runAnnouncement('GIF', 0.5, false)).toBe('Exporting GIF, 50% done')
    expect(runAnnouncement('GIF', 0.76, false)).toBe('Exporting GIF, 75% done')
    // "Writing the file" and "Done" are not a fourth announcement: the toast says the export is there.
    expect(runAnnouncement('GIF', 1, false)).toBe('Exporting GIF, 75% done')
  })

  it('changes at most five times over a clip of any length', () => {
    const said = new Set<string>()
    for (let frame = 0; frame <= 900; frame++) said.add(runAnnouncement('MP4', frame / 900, false))
    said.add(runAnnouncement('MP4', 0.4, true))
    expect(said.size).toBe(5)
  })

  it('says so when the export is being cancelled, and survives a progress that is not a number', () => {
    expect(runAnnouncement('MP4', 0.6, true)).toBe('Cancelling the export')
    expect(runAnnouncement('PNG', Number.NaN, false)).toBe('Exporting PNG')
    expect(runAnnouncement('PNG', -1, false)).toBe('Exporting PNG')
  })
})

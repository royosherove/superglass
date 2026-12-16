import { describe, expect, it } from 'vitest'
import { barLabel, runAnnouncement, useExportRun } from './run'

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

describe('while several formats are made', () => {
  it('tells a screen reader the format that is being made and its place, then each quarter of the way', () => {
    expect(runAnnouncement('PDF', 0, false, 2, 3)).toBe('Exporting PDF, 2 of 3')
    expect(runAnnouncement('PDF', 0.5, false, 2, 3)).toBe('Exporting PDF, 2 of 3, 50% done')
    expect(runAnnouncement('PDF', 0.5, true, 2, 3)).toBe('Cancelling the export')
  })

  it('says the format and its place on the line over the bar, before the words of the format alone', () => {
    expect(barLabel('Getting ready', 'PDF', 2, 3)).toBe('PDF, 2 of 3: Getting ready')
    expect(barLabel('Rendering frame 30 of 245, about 6 s left', 'GIF', 2, 2)).toBe('GIF, 2 of 2: Rendering frame 30 of 245, about 6 s left')
    expect(barLabel('', 'PNG', 1, 2)).toBe('PNG, 1 of 2: Exporting')
  })

  it('says one format alone as it always was, on the bar and to a screen reader', () => {
    expect(barLabel('Getting ready', 'PDF', 1, 1)).toBe('Getting ready')
    expect(barLabel('', 'PDF', 1, 1)).toBe('Exporting')
    expect(runAnnouncement('PDF', 0.5, false, 1, 1)).toBe(runAnnouncement('PDF', 0.5, false))
  })
})

describe('a run of several formats', () => {
  it('says which format of how many is being made: a run started with no count is a run of one', () => {
    const run = useExportRun.getState()
    expect(useExportRun.getState()).toMatchObject({ at: 0, of: 0 })
    run.start('png', 'diagram', 3)
    expect(useExportRun.getState()).toMatchObject({ format: 'png', at: 1, of: 3 })
    run.next('pdf')
    run.next('glb')
    expect(useExportRun.getState()).toMatchObject({ format: 'glb', at: 3, of: 3 })
    run.finish()
    expect(useExportRun.getState()).toMatchObject({ at: 0, of: 0 })
    run.start('png')
    expect(useExportRun.getState()).toMatchObject({ at: 1, of: 1 })
    run.finish()
  })

  it('goes on to its next format without ever being idle: the same signal, the bar from the start', () => {
    const run = useExportRun.getState()
    const signal = run.start('png')
    run.report(0.8, 'Writing the file')
    run.next('pdf', 'story')
    expect(useExportRun.getState()).toMatchObject({ phase: 'running', format: 'pdf', what: 'story', progress: 0, message: 'Getting ready' })
    expect(signal.aborted).toBe(false)
    run.cancel()
    expect(signal.aborted).toBe(true)
    run.finish()
  })

  it('names no next format while nothing is running', () => {
    useExportRun.getState().next('pdf')
    expect(useExportRun.getState()).toMatchObject({ phase: 'idle', format: null })
  })
})

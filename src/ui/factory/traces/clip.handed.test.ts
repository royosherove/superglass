// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportDiagram } from '../../../export'
import { outputFileName, useExportSettings } from '../../../export/dialog/settings'
import { openScenario, useRun } from '../../../factory'
import { drawing, sample } from '../../../factory/traces/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { closeRecordedRun, finish, openText } from './open'
import { isOnStage, resetTraces, useTraces } from './store'

/**
 * A clip or a picture of the view made while a recorded run is on the stage (docs/traces.md):
 * the clip records the playback of the run on the stage, which is then the record, so where the scenario's
 * name would stand in the file's name the record's stands, in the dialog's line and in the file that is written.
 * With none handed in both are named as they always were. What draws stands in here (the recorder, the picture);
 * the stores, the door and the export's own naming are the real things. The sample is MADE UP.
 */

vi.mock('../../../export/video', async (original) => ({
  ...(await original<typeof import('../../../export/video')>()),
  recordVideo: vi.fn(async () => new Blob(['clip'], { type: 'video/mp4' })),
}))
vi.mock('../../../export/image', async (original) => ({
  ...(await original<typeof import('../../../export/image')>()),
  captureImage: vi.fn(async () => ({ blob: new Blob(['picture'], { type: 'image/png' }), dataUrl: 'data:image/png;base64,AA==', width: 8, height: 8 })),
}))

const FIRST = 'agent-3-model-2-tool.otlp.json'
/** The record's own name: the trace file's, without its ending. */
const RECORD = 'agent-3-model-2-tool.otlp'

/** The first sample on the stage. */
function opened(): void {
  expect(openText(sample(FIRST), FIRST)).toBe('asked')
  const asking = useTraces.getState().asking!
  expect(finish(asking.file, asking.choices, { keep: false }).outcome).toBe('opened')
  expect(isOnStage()).toBe(true)
}

beforeEach(() => {
  localStorage.clear()
  resetTraces()
  useRun.getState().unload()
  useUI.setState({ appMode: 'factory', factoryView: 'observe', scenarioId: null, toasts: [], dialog: null, exporting: false })
  useDoc.getState().setDocument(drawing())
})

afterEach(() => {
  resetTraces()
  useRun.getState().unload()
})

describe('a clip or a picture of the view, with a recorded run on the stage', () => {
  it('the dialog’s line: where the scenario’s name would stand, the record’s stands; with none handed in, and where no scenario is named, the line is what it was', () => {
    const scenario = openScenario().name
    const settings = useExportSettings.getState()
    const clip = { ...settings, what: 'diagram' as const, format: 'mp4' as const }
    const picture = { ...clip, format: 'png' as const }
    const asked = { name: 'Small drawing', documentName: 'Small drawing', factory: { scenario, motion: 'time' as const, playback: null } }
    const withRecord = { ...asked, factory: { ...asked.factory, recorded: RECORD } }
    // The scenario's own run: a clip records its playback and says whose it is; a picture names it only when asked.
    expect(outputFileName(clip, asked)).toBe(`Small drawing - ${scenario}.mp4`)
    expect(outputFileName(picture, asked)).toBe('Small drawing.png')
    expect(outputFileName({ ...picture, run: { ...settings.run, pictureName: true } }, asked)).toBe(`Small drawing - ${scenario}.png`)
    // A record on the stage: the clip is of that record.
    expect(outputFileName(clip, withRecord)).toBe(`Small drawing - ${RECORD}.mp4`)
    expect(outputFileName(picture, withRecord)).toBe('Small drawing.png')
    expect(outputFileName({ ...picture, run: { ...settings.run, pictureName: true } }, withRecord)).toBe(`Small drawing - ${RECORD}.png`)
    // Taken out of the name by the person, and a file that shows nothing of a run: no name of either.
    expect(outputFileName({ ...clip, run: { ...settings.run, clipName: false } }, withRecord)).toBe('Small drawing.mp4')
    expect(outputFileName({ ...clip, format: 'svg' }, withRecord)).toBe(outputFileName({ ...clip, format: 'svg' }, asked))
    expect(outputFileName({ ...clip, format: 'json' }, withRecord)).toBe(outputFileName({ ...clip, format: 'json' }, asked))
    // In Basic there is no run, and no name of one.
    expect(outputFileName(clip, { name: 'Small drawing', documentName: 'Small drawing', factory: null })).toBe('Small drawing.mp4')
  })

  it('the file that is written: a clip of the view is named after the record while it is on the stage, a picture when the name is asked for; closed, both are the scenario’s again', async () => {
    const scenario = openScenario().name
    const name = useDoc.getState().doc.name
    // The scenario's own run, as it always was.
    const before = (await exportDiagram('mp4')).filename
    expect(before).toBe(`${name} - ${scenario}.mp4`)
    expect((await exportDiagram('png')).filename).toBe(`${name}.png`)
    expect((await exportDiagram('png', { scenarioName: true })).filename).toBe(`${name} - ${scenario}.png`)
    // The first sample on the stage.
    opened()
    expect(useRun.getState().run!.scenario.name).toBe(RECORD)
    expect((await exportDiagram('mp4')).filename).toBe(`${name} - ${RECORD}.mp4`)
    expect((await exportDiagram('png')).filename).toBe(`${name}.png`)
    expect((await exportDiagram('png', { scenarioName: true })).filename).toBe(`${name} - ${RECORD}.png`)
    // A clip that is asked to name no scenario names no record either.
    expect((await exportDiagram('mp4', { scenarioName: false })).filename).toBe(`${name}.mp4`)
    // The record stayed on the stage through all of it.
    expect(isOnStage()).toBe(true)
    // Closed: the scenario's again.
    closeRecordedRun()
    expect((await exportDiagram('mp4')).filename).toBe(before)
    // Basic shows no run: no name of one, as before.
    useUI.setState({ appMode: 'basic' })
    expect((await exportDiagram('mp4')).filename).toBe(`${name}.mp4`)
  })
})

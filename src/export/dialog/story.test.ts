import { beforeEach, describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { openScenario, useRun } from '../../factory'
import { isTour, scenariosOf } from '../../model/factory'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { exportText, storyBoard } from '../index'
import { planPlayback, storyLimit } from '../video'
import { clipLength, DEFAULT_SETTINGS, exportOptions, outputFileName, outputSummary, stepRanges, storyFacts, storyPlan } from './settings'
import type { ExportContext, ExportSettings, StoryFacts } from './settings'

/*
 * What the dialog says of a story before it makes it (docs/design/ai-factory-spec.md, 13, the fourth rule; check
 * 15 of section 16), on the examples as they ship: nothing stands in here. The board is the one `exportDiagram`
 * makes, from the lead as the product's engine works it out; the length is the recorder's own plan.
 */

function open(sample: string, scenario: string | ((names: string[]) => string)): string {
  const doc = loadSample(sample, CLASSIC_THEME)
  if (!doc) throw new Error(`The example "${sample}" did not load`)
  useUI.getState().setAppMode('factory')
  useUI.getState().setFactoryView('story')
  useDoc.getState().setDocument(doc)
  useRun.getState().setWhatIf(null)
  const all = scenariosOf(useDoc.getState().doc)
  const name = typeof scenario === 'string' ? scenario : scenario(all.map((one) => one.name))
  const found = all.find((one) => one.name === name)
  if (!found) throw new Error(`"${sample}" has no scenario "${name}": ${all.map((one) => one.name).join(', ')}`)
  useUI.getState().setScenario(found.id)
  expect(openScenario().id).toBe(found.id)
  return found.name
}

const chosen = (format: ExportSettings['format']): ExportSettings => ({ ...structuredClone(DEFAULT_SETTINGS), what: 'story', format })

/** The dialog's context in Story, with the story as the dialog's hook reads it from the board. */
function telling(story: StoryFacts): ExportContext {
  const doc = useDoc.getState().doc
  return {
    name: doc.name,
    documentName: doc.name,
    stage: { width: 1000, height: 800 },
    viewMode: '3d',
    hasFlow: false,
    visibleLayers: doc.layers.length,
    canDive: true,
    reveal: false,
    outOfSight: 0,
    diagramsInside: 0,
    factory: { scenario: openScenario().name, motion: 'beats', playback: null, view: 'story', story },
  }
}

describe('the story of "Month-end close", said before it is made', () => {
  let story: StoryFacts

  beforeEach(() => {
    open('agent-platform-2027', 'Month-end close')
    story = storyFacts(storyBoard(), openScenario())
  })

  it('is twelve stops on fourteen frames: a title, a frame for each stop, how it went', () => {
    const board = storyBoard()
    expect(board.frames.map((frame) => frame.kind)).toEqual(['title', ...Array.from({ length: 12 }, () => 'step'), 'end'])
    expect(board.frames.filter((frame) => frame.kind === 'step').map((frame) => frame.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(story).toMatchObject({ steps: 12, frames: 14 })
    expect(story.captions).toHaveLength(12)
    for (const caption of story.captions) expect(caption.trim()).not.toBe('')
    // The words a clip holds at its title are the ones Story has on the stage there: the scenario's "about".
    expect(story.title).toBe(openScenario().about)
    expect(story.title).toBe(board.frames[0].say)
    expect(story.title?.trim()).not.toBe('')
  })

  it('says "14 slides" for PowerPoint, the same fourteen as pages for a PDF, and a numbered list of 12 steps as text', () => {
    expect(outputSummary(chosen('pptx'), telling(story))).toBe('14 slides')
    expect(outputSummary(chosen('pdf'), telling(story))).toBe('14 pages')
    expect(outputSummary(chosen('md'), telling(story))).toBe('A numbered list of 12 steps')
    for (const format of ['pptx', 'pdf', 'md'] as const) {
      expect(exportOptions(chosen(format), telling(story))).toEqual({ what: 'story' })
      expect(outputFileName(chosen(format), telling(story))).toBe(`Agent platform 2027 - Month-end close.${format}`)
    }
  })

  it('says "12 steps, about …" for a clip, and the length is the one the recorder plans: every stop, never faster', () => {
    const recorded = planPlayback({ playback: 'story' }, { motion: 'beats', beats: 12, captions: story.captions, title: story.title, ended: 0, time: 0 }, 'mp4')
    expect(recorded).toMatchObject({ speed: 1, steps: 12, cut: false, story: { first: 1, last: 12 } })
    if (!recorded) throw new Error('The recorder has no plan for the story')
    // Longer than a minute and far from ten: one clip as MP4 and WebM.
    expect(recorded.seconds).toBeGreaterThan(60)
    expect(recorded.seconds).toBeLessThan(storyLimit('mp4'))
    for (const format of ['mp4', 'webm'] as const) {
      expect(storyPlan(format, story)).toEqual({ seconds: recorded.seconds, steps: 12, cut: false })
      expect(outputSummary(chosen(format), telling(story))).toBe(`12 steps, about ${clipLength(recorded.seconds)}, 1920 × 1080`)
      expect(outputSummary(chosen(format), telling(story))).toMatch(/^12 steps, about 1 min \d+ s, 1920 × 1080$/)
      expect(exportOptions(chosen(format), telling(story))).toEqual({ what: 'story', width: 1920, height: 1080 })
      expect(stepRanges(format, story)).toEqual([])
    }
    // What is said is within a second of what is recorded.
    const said = /about (?:(\d+) min )?(\d+) s/.exec(outputSummary(chosen('mp4'), telling(story)))
    expect(Math.abs(Number(said?.[1] ?? 0) * 60 + Number(said?.[2] ?? 0) - recorded.seconds)).toBeLessThanOrEqual(0.5)
  })

  it('offers a GIF, which is a minute at most, in ranges of steps: each fits, and together they are the whole story', () => {
    const ranges = stepRanges('gif', story)
    expect(ranges.length).toBeGreaterThan(1)
    expect(ranges[0][0]).toBe(1)
    expect(ranges[ranges.length - 1][1]).toBe(12)
    for (const [index, range] of ranges.entries()) {
      if (index > 0) expect(range[0]).toBe(ranges[index - 1][1] + 1)
      const plan = storyPlan('gif', story, range)
      expect(plan).toMatchObject({ cut: false, steps: range[1] - range[0] + 1 })
      expect(plan?.seconds).toBeLessThanOrEqual(storyLimit('gif'))
    }
    // Until one is chosen it is the first range, said as a range, and that range is what is asked of the exporter.
    const first = storyPlan('gif', story, ranges[0])
    expect(outputSummary(chosen('gif'), telling(story))).toBe(`Steps 1 to ${ranges[0][1]}, about ${clipLength(first?.seconds ?? 0)}, 960 × 540`)
    expect(exportOptions(chosen('gif'), telling(story))).toEqual({ what: 'story', width: 960, height: 540, steps: ranges[0] })
    const last = ranges[ranges.length - 1]
    expect(exportOptions({ ...chosen('gif'), steps: last }, telling(story)).steps).toEqual(last)
  })

  it('names the GIF of each range after its steps, so that the parts of the story are files of their own; what is of the whole story names no range', () => {
    const ranges = stepRanges('gif', story)
    const names = ranges.map((range) => outputFileName({ ...chosen('gif'), steps: range }, telling(story)))
    expect(names).toEqual(ranges.map((range) => `Agent platform 2027 - Month-end close, steps ${range[0]} to ${range[1]}.gif`))
    expect(names[0]).toMatch(/^Agent platform 2027 - Month-end close, steps 1 to \d+\.gif$/)
    expect(names[names.length - 1]).toMatch(/^Agent platform 2027 - Month-end close, steps \d+ to 12\.gif$/)
    expect(new Set(names).size).toBe(ranges.length)
    // Until a range is chosen the clip is the first range, and its file says so.
    expect(outputFileName(chosen('gif'), telling(story))).toBe(names[0])
    // The whole story fits one MP4 or WebM, and slides and text are always of the whole story: their names say
    // no range, whatever was chosen for the GIF.
    const last = ranges[ranges.length - 1]
    for (const format of ['mp4', 'webm', 'pptx', 'pdf', 'md'] as const) {
      expect(exportOptions({ ...chosen(format), steps: last }, telling(story))).not.toHaveProperty('steps')
      expect(outputFileName({ ...chosen(format), steps: last }, telling(story))).toBe(`Agent platform 2027 - Month-end close.${format}`)
    }
  })

  it('writes the story as text: its name, a numbered line for each of the twelve stops, and how it went', () => {
    const text = exportText('story')
    const lines = text.split('\n')
    expect(lines[0]).toBe('# Month-end close')
    expect(lines.filter((line) => /^\d+\. /.test(line))).toHaveLength(12)
    expect(lines.filter((line) => /^\d+\. /.test(line)).map((line) => Number(line.split('.')[0]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(text).toMatch(/How it went/)
    // A range keeps its own stops, under the same name.
    const part = exportText('story', [3, 5]).split('\n')
    expect(part[0]).toBe('# Month-end close')
    expect(part.filter((line) => /^\d+\. /.test(line)).map((line) => Number(line.split('.')[0]))).toEqual([3, 4, 5])
  })
})

describe('a tour and a scenario with no steps, said before they are made', () => {
  it('has nine slides for "The platform, part by part": a title and its eight captions, no lead and no end', () => {
    open('agent-platform-2027', 'The platform, part by part')
    expect(isTour(openScenario())).toBe(true)
    const board = storyBoard()
    expect(board.frames.map((frame) => frame.kind)).toEqual(['title', ...Array.from({ length: 8 }, () => 'step')])
    const story = storyFacts(board, openScenario())
    expect(story).toMatchObject({ steps: 8, frames: 9 })
    expect(outputSummary(chosen('pptx'), telling(story))).toBe('9 slides')
    expect(outputSummary(chosen('pdf'), telling(story))).toBe('9 pages')
    expect(outputSummary(chosen('md'), telling(story))).toBe('A numbered list of 8 steps')
    expect(outputSummary(chosen('mp4'), telling(story))).toMatch(/^8 steps, about (\d+ min )?\d+ s, 1920 × 1080$/)
  })

  it('tells a scenario that has no steps of its own along the path the lead finds, in written sentences', () => {
    const name = open('ticket-to-pull-request', (names) => {
      const untold = scenariosOf(useDoc.getState().doc).find((one) => (one.steps?.length ?? 0) === 0 && !isTour(one))
      if (!untold) throw new Error(`No scenario without steps among ${names.join(', ')}`)
      return untold.name
    })
    const board = storyBoard()
    const stops = board.frames.filter((frame) => frame.kind === 'step')
    expect(board.name).toBe(name)
    expect(stops.length).toBeGreaterThan(2)
    for (const stop of stops) expect(stop.say.trim()).not.toBe('')
    const story = storyFacts(board, openScenario())
    expect(outputSummary(chosen('pptx'), telling(story))).toBe(`${board.frames.length} slides`)
    expect(outputSummary(chosen('mp4'), telling(story))).toMatch(new RegExp(`^${stops.length} steps, about (\\d+ min )?\\d+ s, 1920 × 1080$`))
    expect(exportText('story').split('\n').filter((line) => /^\d+\. /.test(line))).toHaveLength(stops.length)
  })

  it('counts the title of a story with no "about" as the words a capture of the stage has there, so that the dialog, the board and the clip say one length', () => {
    open('agent-platform-2027', 'Month-end close')
    // With an "about" the title says it, and the dialog's plan of the whole story is the board's `seconds`.
    const told = storyBoard()
    expect(storyFacts(told, openScenario()).title).toBe(openScenario().about)
    expect(storyPlan('mp4', storyFacts(told, openScenario()))?.seconds).toBeCloseTo(told.seconds, 6)
    // With none the title says how many steps there are, and in a capture, where no key can be pressed, that alone.
    useDoc.getState().updateScenario(openScenario().id, { about: '' })
    expect(openScenario().about ?? '').toBe('')
    const board = storyBoard()
    const bare = storyFacts(board, openScenario())
    expect(bare.title).toBe('12 steps.')
    const worded = storyPlan('mp4', bare)
    expect(worded?.seconds).toBeCloseTo(board.seconds, 6)
    expect(outputSummary(chosen('mp4'), telling(bare))).toBe(`12 steps, about ${clipLength(board.seconds)}, 1920 × 1080`)
    // Read from the board alone there are no words at the title, and the clip would be said shorter than it is.
    expect(storyFacts({ ...board, frames: board.frames.map((frame) => (frame.kind === 'title' ? { ...frame, say: '' } : frame)) }).title).toBe('')
    const wordless = storyPlan('mp4', { ...bare, title: '' })
    expect(worded?.seconds).toBeGreaterThan((wordless?.seconds ?? 0) + 0.3)
  })
})

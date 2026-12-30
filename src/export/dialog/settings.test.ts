import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { blocked } from '../../store/doorTestkit'
import { memoryStorage } from '../../store/testkit'
import { NAME } from '../../name.mjs'
import { itByTheClock } from '../../testing/time'
import { registerFactoryView } from '../../ui/factory/slots'
import {
  backgroundChoice,
  backgroundChoices,
  backgroundOption,
  cameraMove,
  cameraMoveChoice,
  cameraTurn,
  clipLength,
  countDiagramsInside,
  DEFAULT_SETTINGS,
  DIVE_MOVE,
  diveHint,
  divesLayers,
  entryChoice,
  entryListed,
  entryOnOpen,
  entryTitle,
  exportOptions,
  firstLines,
  formatOf,
  formatsToExport,
  NONE_TICKED,
  hiddenHereNote,
  includesView,
  kindOf,
  leadSentence,
  nameChoice,
  namesFile,
  outOfSightNote,
  outputFileName,
  outputSummary,
  PICTURE_SHAPES,
  pictureSize,
  playbackMotion,
  previewPlan,
  rangeWords,
  rateNote,
  RECORD_SPEEDS,
  recordedRate,
  recordedSpeed,
  recordingPlan,
  recordingWords,
  recordKind,
  recordsPlayback,
  restsBecause,
  showsFlow,
  showsRun,
  speedFits,
  stepRanges,
  storyPlan,
  storySteps,
  takenInHand,
  transparentNote,
  unfoldsLayers,
  useExportSettings,
  videoSizePreset,
  whatOf,
} from './settings'
import type { ExportContext, ExportSettings, FactoryContext, StoryFacts } from './settings'
import { KEPT_FIELDS } from './kept'
import { entriesListed, firstFormat, FORMAT_GROUPS, FORMAT_LIST, formatEntry, formatGroups, formatList, neighbourFormat, WHAT_ORDER, whatName } from './formats'
import { EXPORT_FORMATS, EXPORT_WHAT } from '../index'
import type { ExportFormat, ExportWhat } from '../index'
import { planPlayback, planVideo, storyLimit } from '../video'
import type { PlaybackFacts, PlaybackPlan, VideoFormat, VideoMotion } from '../video'
import { waitForCard } from '../../ui/factory/viewsTestkit'

// `needsCard` has left the table of views: the fifth view is in the first paint, as the
// four are. This file holds the switch's sixth entry coming and going
// with the fifth view's tab, so it makes the view wait for its card itself.
waitForCard('bottleneck')

/*
 * The recorder's plan for a story stands in where a test says so (`storyPlanner.plan`), and is the real one
 * everywhere else: the rules of a range are tried against a recorder that follows 9.9 to the letter (a story is
 * never played faster, a clip is ten minutes at most), whatever the recorder in the tree does today.
 */
const storyPlanner = vi.hoisted(() => ({ plan: null as null | ((motion: { steps?: [number, number] }, facts: { beats: number }, format: string) => unknown) }))
vi.mock('../video', async (original) => {
  const real = await original<typeof import('../video')>()
  return {
    ...real,
    planPlayback: (motion: VideoMotion | undefined, facts: PlaybackFacts | null, format: VideoFormat = 'mp4'): PlaybackPlan | null =>
      motion?.playback === 'story' && storyPlanner.plan && facts ? (storyPlanner.plan(motion, facts, format) as PlaybackPlan) : real.planPlayback(motion, facts, format),
  }
})

const context: ExportContext = {
  name: 'Order flow',
  documentName: 'Order flow',
  stage: { width: 1000, height: 800 },
  viewMode: '3d',
  hasFlow: true,
  visibleLayers: 2,
  canDive: true,
  reveal: false,
  outOfSight: 0,
  diagramsInside: 0,
  maxSide: 16384,
}

function settings(patch: Partial<ExportSettings> = {}): ExportSettings {
  return { ...structuredClone(DEFAULT_SETTINGS), ...patch }
}

/** The longest line under a format's name, in letters; and the longest beside the product's name, whose length is not the line's to choose. */
const LONGEST_LINE = 44
const LONGEST_BESIDE_THE_NAME = 38

/** Holds a format's line to one short line: by its whole length, or, where it says the product's name, by its own words beside the name. */
function expectOneShortLine(description: string): void {
  const own = description.replaceAll(NAME.display, '')
  expect(own.length, description).toBeLessThanOrEqual(own === description ? LONGEST_LINE : LONGEST_BESIDE_THE_NAME)
}

describe('the format list', () => {
  it('offers every format once, each one the exporter knows', () => {
    const ids = FORMAT_LIST.map((entry) => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(EXPORT_FORMATS[id]).toBeDefined()
    expect(FORMAT_GROUPS.map((group) => group.title)).toEqual(['Image', 'Document', 'Video', '3D model', 'Data'])
  })

  it('describes each format in one short line, in sentence case, without a full stop', () => {
    for (const entry of FORMAT_LIST) {
      expectOneShortLine(entry.description)
      expect(entry.description).toMatch(/^[A-Z]/)
      expect(entry.description).not.toMatch(/\.$/)
    }
  })

  it('walks up and down with the arrow keys and stops at the ends', () => {
    expect(neighbourFormat('png', 1)).toBe('jpeg')
    expect(neighbourFormat('svg', 1)).toBe('pptx')
    expect(neighbourFormat('png', -1)).toBe('png')
    expect(neighbourFormat('json', 1)).toBe('json')
    expect(neighbourFormat('json', -1)).toBe('glb')
  })

  it('falls back to the first format for one it does not list', () => {
    expect(formatEntry('webp').id).toBe('png')
  })
})

describe('background', () => {
  it('offers transparency only where the file can carry it', () => {
    expect(backgroundChoices('png')).toContain('transparent')
    expect(backgroundChoices('svg')).toContain('transparent')
    expect(backgroundChoices('gif')).toContain('transparent')
    expect(backgroundChoices('webm')).toContain('transparent')
    expect(backgroundChoices('jpeg')).not.toContain('transparent')
    expect(backgroundChoices('mp4')).not.toContain('transparent')
    expect(backgroundChoices('pptx')).not.toContain('transparent')
    expect(backgroundChoices('glb')).toEqual([])
    expect(backgroundChoices('json')).toEqual([])
  })

  it('shows "as shown" for a format that cannot have the remembered choice, without forgetting it', () => {
    const chosen = settings({ background: 'transparent' })
    expect(backgroundChoice(chosen, 'png')).toBe('transparent')
    expect(backgroundChoice(chosen, 'jpeg')).toBe('shown')
    expect(backgroundOption(chosen, 'jpeg')).toBe('document')
    expect(chosen.background).toBe('transparent')
  })

  it('speaks the exporters’ language', () => {
    expect(backgroundOption(settings({ background: 'shown' }), 'png')).toBe('document')
    expect(backgroundOption(settings({ background: 'transparent' }), 'png')).toBe('transparent')
    expect(backgroundOption(settings({ background: 'white' }), 'png')).toBe('#ffffff')
    expect(backgroundOption(settings({ background: 'custom', backgroundColor: '#123456' }), 'png')).toBe('#123456')
  })
})

describe('picture size', () => {
  it('multiplies the stage for "same shape as the view"', () => {
    expect(pictureSize({ ...DEFAULT_SETTINGS.picture, shape: 'view', scale: 3 }, context)).toEqual({ width: 3000, height: 2400, limited: false })
  })

  it('uses 1080 lines as the base of the fixed shapes', () => {
    expect(pictureSize({ ...DEFAULT_SETTINGS.picture, shape: 'wide', scale: 2 }, context)).toMatchObject({ width: 3840, height: 2160 })
    expect(pictureSize({ ...DEFAULT_SETTINGS.picture, shape: 'classic', scale: 1 }, context)).toMatchObject({ width: 1440, height: 1080 })
    expect(pictureSize({ ...DEFAULT_SETTINGS.picture, shape: 'square', scale: 1 }, context)).toMatchObject({ width: 1080, height: 1080 })
  })

  it('takes a custom size as typed and ignores the scale', () => {
    const picture = { ...DEFAULT_SETTINGS.picture, shape: 'custom' as const, width: 1234, height: 567, scale: 4 }
    expect(pictureSize(picture, context)).toEqual({ width: 1234, height: 567, limited: false })
  })

  it('says so when the graphics card cannot draw that much', () => {
    const size = pictureSize({ ...DEFAULT_SETTINGS.picture, shape: 'wide', scale: 4 }, { ...context, maxSide: 4096 })
    expect(size).toEqual({ width: 4096, height: 2304, limited: true })
  })

  it('still has a size before the stage exists', () => {
    const size = pictureSize(DEFAULT_SETTINGS.picture, { stage: null })
    expect(size.width).toBeGreaterThan(0)
    expect(size.height).toBeGreaterThan(0)
  })
})

describe('video choices', () => {
  it('turns a full circle in 3D unless told otherwise, and never in 2D', () => {
    expect(cameraTurn(DEFAULT_SETTINGS.video, { viewMode: '3d' })).toBe(360)
    expect(cameraTurn({ ...DEFAULT_SETTINGS.video, turn: 90 }, { viewMode: '3d' })).toBe(90)
    expect(cameraTurn({ ...DEFAULT_SETTINGS.video, turn: 0 }, { viewMode: '3d' })).toBe(0)
    expect(cameraTurn({ ...DEFAULT_SETTINGS.video, turn: 180 }, { viewMode: '2d' })).toBe(0)
  })

  it('shows data flow when there is some, unless switched off', () => {
    expect(showsFlow(DEFAULT_SETTINGS.video, { hasFlow: true })).toBe(true)
    expect(showsFlow(DEFAULT_SETTINGS.video, { hasFlow: false })).toBe(false)
    expect(showsFlow({ ...DEFAULT_SETTINGS.video, flow: false }, { hasFlow: true })).toBe(false)
    expect(showsFlow({ ...DEFAULT_SETTINGS.video, flow: true }, { hasFlow: false })).toBe(false)
  })

  it('unfolds only a stack of at least two layers, and only where it can be seen', () => {
    expect(unfoldsLayers({ ...DEFAULT_SETTINGS.video, spread: true }, { visibleLayers: 2, viewMode: '3d', canDive: true })).toBe(true)
    expect(unfoldsLayers({ ...DEFAULT_SETTINGS.video, spread: true }, { visibleLayers: 1, viewMode: '3d', canDive: false })).toBe(false)
    expect(unfoldsLayers({ ...DEFAULT_SETTINGS.video, spread: true }, { visibleLayers: 2, viewMode: '2d', canDive: true })).toBe(false)
    expect(unfoldsLayers(DEFAULT_SETTINGS.video, { visibleLayers: 3, viewMode: '3d', canDive: true })).toBe(false)
  })

  it('dives only when asked, in the 3D view, through a stack that is there', () => {
    const dive = { ...DEFAULT_SETTINGS.video, dive: true }
    expect(divesLayers(DEFAULT_SETTINGS.video, { viewMode: '3d', canDive: true })).toBe(false)
    expect(divesLayers(dive, { viewMode: '3d', canDive: true })).toBe(true)
    expect(divesLayers(dive, { viewMode: '2d', canDive: true })).toBe(false)
    expect(divesLayers(dive, { viewMode: '3d', canDive: false })).toBe(false)
  })

  it('offers the dive as one of the camera moves: it replaces the turn and comes back to it', () => {
    const in3d = { viewMode: '3d' as const, canDive: true }
    expect(cameraMove(DEFAULT_SETTINGS.video, in3d)).toBe('360')
    expect(cameraMove({ ...DEFAULT_SETTINGS.video, turn: 90 }, in3d)).toBe('90')
    expect(cameraMove({ ...DEFAULT_SETTINGS.video, turn: 90, dive: true }, in3d)).toBe(DIVE_MOVE)
    // Where a dive cannot happen the list shows what the camera will really do.
    expect(cameraMove({ ...DEFAULT_SETTINGS.video, turn: 90, dive: true }, { viewMode: '3d', canDive: false })).toBe('90')
    expect(cameraMove({ ...DEFAULT_SETTINGS.video, dive: true }, { viewMode: '2d', canDive: true })).toBe('0')

    expect(cameraMoveChoice(DIVE_MOVE)).toEqual({ dive: true })
    expect(cameraMoveChoice('180')).toEqual({ dive: false, turn: 180 })
    expect(cameraMoveChoice('0')).toEqual({ dive: false, turn: 0 })
    expect(cameraMoveChoice('sideways')).toEqual({ dive: false, turn: 0 })
  })

  it('keeps the stack open for a dive, without forgetting that unfolding was chosen', () => {
    const both = { ...DEFAULT_SETTINGS.video, spread: true, dive: true }
    expect(unfoldsLayers(both, { visibleLayers: 3, viewMode: '3d', canDive: true })).toBe(false)
    expect(both.spread).toBe(true)
    expect(unfoldsLayers({ ...both, dive: false }, { visibleLayers: 3, viewMode: '3d', canDive: true })).toBe(true)
  })

  it('keeps separate sizes for video and GIF', () => {
    expect(videoSizePreset('mp4', DEFAULT_SETTINGS.video)).toMatchObject({ width: 1920, height: 1080 })
    expect(videoSizePreset('gif', DEFAULT_SETTINGS.video)).toMatchObject({ width: 960, height: 540 })
    expect(videoSizePreset('webm', { ...DEFAULT_SETTINGS.video, size: 'nonsense' })).toMatchObject({ width: 1920, height: 1080 })
  })
})

describe('exportOptions', () => {
  it('leaves "same shape as the view" to the exporter, which measures the stage when it renders', () => {
    expect(exportOptions(settings({ format: 'png' }), context)).toEqual({ scale: 2, background: 'document' })
  })

  it('sends pixels for the fixed shapes, and quality for JPEG only', () => {
    const wide = settings({ format: 'jpeg', picture: { ...DEFAULT_SETTINGS.picture, shape: 'wide', scale: 1, quality: 0.8 } })
    expect(exportOptions(wide, context)).toEqual({ width: 1920, height: 1080, background: 'document', quality: 0.8 })
    expect(exportOptions({ ...wide, format: 'png' }, context)).toEqual({ width: 1920, height: 1080, background: 'document' })
  })

  it('asks for a fitted frame only when that was chosen', () => {
    const fitted = settings({ format: 'png', picture: { ...DEFAULT_SETTINGS.picture, framing: 'fit' } })
    expect(exportOptions(fitted, context)).toEqual({ scale: 2, background: 'document', framing: 'fit' })
    expect(exportOptions({ ...fitted, format: 'jpeg' }, context)).toEqual({ scale: 2, background: 'document', framing: 'fit', quality: 0.92 })
  })

  it('describes a video completely, so the dialog and the file agree', () => {
    const chosen = settings({ format: 'gif', video: { ...DEFAULT_SETTINGS.video, duration: 5, gifFps: 20, spread: true, turn: 90 } })
    expect(exportOptions(chosen, context)).toEqual({
      width: 960,
      height: 540,
      fps: 20,
      duration: 5,
      background: 'document',
      motion: { orbit: 90, flow: true, spread: true, dive: false },
    })
    expect(exportOptions({ ...chosen, format: 'mp4' }, { ...context, viewMode: '2d', hasFlow: false, visibleLayers: 1 })).toMatchObject({
      width: 1920,
      height: 1080,
      fps: 30,
      motion: { orbit: 0, flow: false, spread: false, dive: false },
    })
  })

  it('asks for a dive as the camera’s whole move: no turn, and the stack stays open', () => {
    const chosen = settings({ format: 'mp4', video: { ...DEFAULT_SETTINGS.video, turn: 180, spread: true, dive: true } })
    expect(exportOptions(chosen, context).motion).toEqual({ orbit: 0, flow: true, spread: false, dive: true })
    // The same choices where there is nothing to dive through fall back to the turn.
    expect(exportOptions(chosen, { ...context, canDive: false }).motion).toEqual({ orbit: 180, flow: true, spread: true, dive: false })
    expect(exportOptions(chosen, { ...context, viewMode: '2d' }).motion).toEqual({ orbit: 0, flow: true, spread: false, dive: false })
  })

  it('passes the page choices, and the page size to PDF only', () => {
    const chosen = settings({ format: 'pdf', pages: { includeView: false, perLayer: true, includeSubDiagrams: true, pageSize: 'a4' } })
    expect(exportOptions(chosen, context)).toEqual({
      background: 'document',
      includeView: false,
      perLayer: true,
      includeSubDiagrams: true,
      pageSize: 'a4',
    })
    expect(exportOptions({ ...chosen, format: 'pptx' }, context)).toEqual({
      background: 'document',
      includeView: false,
      perLayer: true,
      includeSubDiagrams: true,
    })
  })

  it('opens a deck or a PDF with a picture of the view in the 3D view only, until someone chooses', () => {
    expect(DEFAULT_SETTINGS.pages.includeView).toBeNull()
    // In the 2D view the picture would be the drawing on the page after it, under the same title.
    expect(includesView(DEFAULT_SETTINGS.pages, { viewMode: '3d' })).toBe(true)
    expect(includesView(DEFAULT_SETTINGS.pages, { viewMode: '2d' })).toBe(false)
    expect(exportOptions(settings({ format: 'pdf' }), { ...context, viewMode: '3d' }).includeView).toBe(true)
    expect(exportOptions(settings({ format: 'pptx' }), { ...context, viewMode: '2d' }).includeView).toBe(false)
    // A choice is a choice, in either view.
    const on = settings({ format: 'pdf', pages: { ...DEFAULT_SETTINGS.pages, includeView: true } })
    const off = settings({ format: 'pdf', pages: { ...DEFAULT_SETTINGS.pages, includeView: false } })
    expect(exportOptions(on, { ...context, viewMode: '2d' }).includeView).toBe(true)
    expect(exportOptions(off, { ...context, viewMode: '3d' }).includeView).toBe(false)
    // The preview is of the first page: the flat drawing when there is no picture of the view.
    expect(previewPlan(settings({ format: 'pdf' }), { ...context, viewMode: '2d' })?.source).toBe('flat')
    expect(previewPlan(on, { ...context, viewMode: '2d' })?.source).toBe('view')
  })

  it('says what a see-through background does that the word does not', () => {
    expect(transparentNote('png', false)).toBeUndefined()
    expect(transparentNote('png', true)).toMatch(/drawn dark, for a light page/)
    expect(transparentNote('gif', false)).toMatch(/cannot be partly see-through/)
    expect(transparentNote('gif', true)).toMatch(/light page.*cannot be partly see-through/)
    expect(transparentNote('webm', false)).toBeUndefined()
  })

  it('calls the proportions of a picture by that name, not "shape", which is a thing in the diagram', () => {
    expect(PICTURE_SHAPES.map((shape) => shape.label).join(' ')).not.toMatch(/shape/i)
    expect(PICTURE_SHAPES[0].label).toBe('Same as the view')
  })

  it('includes the diagrams inside shapes in a deck or a PDF unless switched off', () => {
    expect(DEFAULT_SETTINGS.pages.includeSubDiagrams).toBe(true)
    expect(exportOptions(settings({ format: 'pptx' }), context).includeSubDiagrams).toBe(true)
    const without = settings({ format: 'pdf', pages: { ...DEFAULT_SETTINGS.pages, includeSubDiagrams: false } })
    expect(exportOptions(without, context).includeSubDiagrams).toBe(false)
    // Nothing else has sections to add.
    expect(exportOptions(settings({ format: 'png' }), context)).not.toHaveProperty('includeSubDiagrams')
    expect(exportOptions(settings({ format: 'svg' }), context)).not.toHaveProperty('includeSubDiagrams')
  })

  it('lets the model follow the stage for sheets until someone decides', () => {
    expect(exportOptions(settings({ format: 'glb' }), context)).toEqual({ labels: true, base: true })
    const chosen = settings({ format: 'glb', model: { sheets: false, labels: false, base: true } })
    expect(exportOptions(chosen, context)).toEqual({ sheets: false, labels: false, base: true })
  })

  it('has nothing to say about the diagram file itself', () => {
    expect(exportOptions(settings({ format: 'json' }), context)).toEqual({})
  })

  it('embeds the font in a drawing unless switched off', () => {
    expect(exportOptions(settings({ format: 'svg' }), context)).toEqual({ background: 'document', embedFont: true })
  })
})

describe('what the footer says', () => {
  it('names the file after the diagram', () => {
    expect(outputFileName(settings({ format: 'png' }), context)).toBe('Order flow.png')
    expect(outputFileName(settings({ format: 'jpeg' }), context)).toBe('Order flow.jpg')
    expect(outputFileName(settings({ format: 'json' }), { name: 'a/b', documentName: 'a/b' })).toBe('a b.superglass.json')
  })

  it('names the file after the diagram that is open, except the JSON file, which is the whole document', () => {
    const inside = { name: 'Inside Checkout', documentName: 'Order flow' }
    expect(outputFileName(settings({ format: 'png' }), inside)).toBe('Inside Checkout.png')
    expect(outputFileName(settings({ format: 'mp4' }), inside)).toBe('Inside Checkout.mp4')
    expect(outputFileName(settings({ format: 'pptx' }), inside)).toBe('Inside Checkout.pptx')
    expect(outputFileName(settings({ format: 'glb' }), inside)).toBe('Inside Checkout.glb')
    expect(outputFileName(settings({ format: 'json' }), inside)).toBe('Order flow.superglass.json')
  })

  it('gives the size of pictures and the size and length of video, and stays quiet otherwise', () => {
    expect(outputSummary(settings({ format: 'png' }), context)).toBe('2000 × 1600 pixels')
    expect(outputSummary(settings({ format: 'mp4' }), context)).toBe('1920 × 1080, 8 seconds at 30 frames a second')
    expect(outputSummary(settings({ format: 'gif' }), context)).toBe('960 × 540, 8 seconds at 15 frames a second')
    expect(outputSummary(settings({ format: 'pptx' }), context)).toBe('')
    expect(outputSummary(settings({ format: 'glb' }), context)).toBe('')
  })
})

describe('previewPlan', () => {
  it('shows the view in the shape of the picture or video', () => {
    expect(previewPlan(settings({ format: 'png' }), context)).toEqual({ source: 'view', aspect: 1.25, background: 'document', framing: 'view', run: true })
    expect(previewPlan(settings({ format: 'mp4' }), context)).toMatchObject({ source: 'view', aspect: 16 / 9 })
    const vertical = settings({ format: 'webm', video: { ...DEFAULT_SETTINGS.video, size: 'vertical' } })
    expect(previewPlan(vertical, context)?.aspect).toBeCloseTo(9 / 16, 6)
  })

  it('shows the flat drawing for vector formats, and for pages that do not open with the view', () => {
    expect(previewPlan(settings({ format: 'svg' }), context)?.source).toBe('flat')
    expect(previewPlan(settings({ format: 'pdf' }), context)?.source).toBe('view')
    const plain = settings({ format: 'pdf', pages: { ...DEFAULT_SETTINGS.pages, includeView: false } })
    expect(previewPlan(plain, context)?.source).toBe('flat')
  })

  it('says that the file is a PDF or slides, and of no other format', () => {
    const pagesOf = (format: 'pdf' | 'pptx') => settings({ format, pages: { ...DEFAULT_SETTINGS.pages, includeView: false } })
    expect(previewPlan(pagesOf('pdf'), context)).toEqual({ source: 'flat', aspect: 16 / 9, background: 'document', framing: 'fit', run: true, pdf: true })
    expect(previewPlan(pagesOf('pptx'), context)).toEqual({ source: 'flat', aspect: 16 / 9, background: 'document', framing: 'fit', run: true, slides: true })
    expect(previewPlan(settings({ format: 'svg' }), context)).toEqual({ source: 'flat', aspect: 16 / 9, background: 'document', framing: 'view', run: true })
  })

  it('frames the preview the way the file will be framed', () => {
    const fitted = settings({ format: 'png', picture: { ...DEFAULT_SETTINGS.picture, framing: 'fit' } })
    expect(previewPlan(fitted, context)?.framing).toBe('fit')
    // The picture that opens a document is always fitted to its page; a video always shows the view.
    expect(previewPlan(settings({ format: 'pptx' }), context)?.framing).toBe('fit')
    expect(previewPlan({ ...fitted, format: 'mp4' }, context)?.framing).toBe('view')
  })

  it('has nothing to show for a 3D model or the diagram file', () => {
    expect(previewPlan(settings({ format: 'glb' }), context)).toBeNull()
    expect(previewPlan(settings({ format: 'json' }), context)).toBeNull()
  })

  it('follows the background, which is what makes the preview worth looking at', () => {
    expect(previewPlan(settings({ format: 'png', background: 'transparent' }), context)?.background).toBe('transparent')
    expect(previewPlan(settings({ format: 'jpeg', background: 'transparent' }), context)?.background).toBe('document')
  })
})

describe('countDiagramsInside', () => {
  /** A root with two shapes: `a` opens diagram A, whose own shape opens diagram B; `plain` opens nothing. */
  function nested(): { doc: ArchDocument; a: string; inner: string } {
    const doc = createDocument('Nested')
    const layerId = doc.layers[0].id
    const a = createNode({ kind: 'box', layerId, label: 'A' })
    const plain = createNode({ kind: 'box', layerId, label: 'Plain' })
    const diagramA = newSubDiagram('Inside A', 'dA')
    const diagramB = newSubDiagram('Inside B', 'dB')
    const inner = createNode({ kind: 'box', layerId: diagramA.layers[0].id, label: 'Inner' })
    inner.explodesTo = diagramB.id
    diagramA.nodes[inner.id] = inner
    a.explodesTo = diagramA.id
    doc.nodes[a.id] = a
    doc.nodes[plain.id] = plain
    doc.diagrams = { [diagramA.id]: diagramA, [diagramB.id]: diagramB }
    return { doc, a: a.id, inner: inner.id }
  }

  it('is zero for a diagram whose shapes open nothing', () => {
    expect(countDiagramsInside(createDocument('Plain'))).toBe(0)
  })

  it('counts every diagram that can be reached, however deep, once', () => {
    const { doc, a } = nested()
    expect(countDiagramsInside(doc)).toBe(2)
    // A second shape that opens the same diagram adds nothing.
    const twin = createNode({ kind: 'box', layerId: doc.layers[0].id, label: 'Twin' })
    twin.explodesTo = doc.nodes[a].explodesTo
    expect(countDiagramsInside({ ...doc, nodes: { ...doc.nodes, [twin.id]: twin } })).toBe(2)
  })

  /** The same document with diagram A open on the stage, the way the store leaves it after `enterDiagram`. */
  function withAOpen(doc: ArchDocument, via: string): ArchDocument {
    const { id: _id, name: _name, ...content } = doc.diagrams!.dA
    const { layers, groundLayerId, nodes, edges, views } = doc
    return { ...doc, ...content, openDiagramId: 'dA', trail: [{ diagramId: null, viaNodeId: via, layers, groundLayerId, nodes, edges, views }] }
  }

  it('counts from the diagram that is open, not from the root', () => {
    const { doc, a } = nested()
    expect(countDiagramsInside(withAOpen(doc, a))).toBe(1)
  })

  it('is not led round in circles by a diagram that opens the one it came from', () => {
    const { doc, a } = nested()
    const looped = structuredClone(doc)
    // B's only shape opens A again: A → B → A.
    const back = createNode({ kind: 'box', layerId: createLayer('L', 0).id, label: 'Back' })
    back.explodesTo = 'dA'
    looped.diagrams!.dB.nodes[back.id] = back
    expect(countDiagramsInside(looped)).toBe(2)
    // With A open, B is inside it; A itself is the diagram being exported, not one inside it.
    expect(countDiagramsInside(withAOpen(looped, a))).toBe(1)
  })

  it('ignores a link to a diagram that no longer exists', () => {
    const { doc, inner } = nested()
    const broken = structuredClone(doc)
    broken.diagrams!.dA.nodes[inner].explodesTo = 'gone'
    expect(countDiagramsInside(broken)).toBe(1)
  })
})

describe('the remembered settings', () => {
  it('start from the defaults and keep what is changed', () => {
    const store = useExportSettings.getState()
    expect(store.format).toBe('png')
    store.setFormat('mp4')
    store.patchVideo({ duration: 12 })
    store.patchPicture({ scale: 3 })
    store.setBackground('white')
    const now = useExportSettings.getState()
    expect(now.format).toBe('mp4')
    expect(now.video.duration).toBe(12)
    expect(now.video.fps).toBe(30)
    expect(now.picture.scale).toBe(3)
    expect(now.picture.shape).toBe('view')
    expect(now.background).toBe('white')
  })
})

describe('layers that are hidden in this window', () => {
  it('says nothing while no layer is hidden here, whatever the format', () => {
    expect(hiddenHereNote(context, 'picture')).toBeUndefined()
    expect(hiddenHereNote({ hiddenHere: 0 }, 'video')).toBeUndefined()
  })

  it('says how many layers the picture, the clip or the file leaves out, by the kind of the format', () => {
    expect(hiddenHereNote({ hiddenHere: 1 }, 'picture')).toBe('One layer hidden here is not in the picture.')
    expect(hiddenHereNote({ hiddenHere: 2 }, 'picture')).toBe('2 layers hidden here are not in the picture.')
    expect(hiddenHereNote({ hiddenHere: 1 }, 'video')).toBe('One layer hidden here is not in the clip.')
    expect((['drawing', 'pages', 'model'] as const).map((kind) => hiddenHereNote({ hiddenHere: 3 }, kind))).toEqual(Array(3).fill('3 layers hidden here are not in the file.'))
  })

  it('says nothing for JSON, which holds the whole drawing, and nothing for a text', () => {
    expect(hiddenHereNote({ hiddenHere: 2 }, 'data')).toBeUndefined()
    expect(hiddenHereNote({ hiddenHere: 2 }, 'text')).toBeUndefined()
  })
})

describe('layers the stage keeps out of sight', () => {
  it('says nothing while every visible layer is in view', () => {
    expect(outOfSightNote(context, 'picture')).toBeUndefined()
    expect(outOfSightNote({ outOfSight: 0 }, 'clip')).toBeUndefined()
  })

  it('says how many layers a picture or a clip will lack, and how to get them back', () => {
    const one = outOfSightNote({ outOfSight: 1 }, 'picture')
    expect(one).toContain('One lower layer is out of sight')
    expect(one).toContain('in the picture')
    expect(one).toContain('bring it back')
    const three = outOfSightNote({ outOfSight: 3 }, 'clip')
    expect(three).toContain('3 lower layers are out of sight')
    expect(three).toContain('in the clip')
    expect(three).toContain('"Reveal lower layers as you zoom in"')
  })

  it('describes a dive as a hand-over from layer to layer when layers are revealed on the way down', () => {
    expect(diveHint({ reveal: false })).toContain('fade to ghosts')
    expect(diveHint({ reveal: false })).not.toContain('comes into view')
    expect(diveHint({ reveal: true })).toContain('comes into view as the camera reaches it')
    expect(diveHint({ reveal: true })).toContain('fade to ghosts')
  })

  it('does not change what is asked of the exporter: the stage decides what is in view', () => {
    const hidden = { ...context, reveal: true, outOfSight: 2 }
    for (const format of ['png', 'mp4', 'gif', 'pdf', 'glb'] as const) {
      expect(exportOptions(settings({ format }), hidden)).toEqual(exportOptions(settings({ format }), context))
    }
  })
})

/* The AI factory interface: what a clip records, what is said about it, the run left out, the scenario in the name. */

/** A told story of three steps, two of them with words, in a run of an hour; the playback goes from step to step. */
const TOLD: FactoryContext = {
  scenario: 'A late invoice',
  motion: 'beats',
  playback: { motion: 'beats', beats: 3, captions: ['An invoice arrives.', 'The agent reads it and files it under the right supplier.'], ended: 3600, time: 900 },
}
/** The same run in a view where the playback goes in time. */
const IN_TIME: FactoryContext = { ...TOLD, motion: 'time', playback: TOLD.playback && { ...TOLD.playback, motion: 'time' } }
/** AI factory with no run on the stage yet. */
const NO_RUN: FactoryContext = { scenario: 'A late invoice', motion: 'beats', playback: null }

const inFactory = (factory: FactoryContext): ExportContext => ({ ...context, factory })
const withRun = (patch: Partial<ExportSettings['run']>, more: Partial<ExportSettings> = {}): ExportSettings =>
  settings({ ...more, run: { ...DEFAULT_SETTINGS.run, ...patch } })

describe('the run, in the AI factory interface', () => {
  it('is in what is drawn from the stage, there only, unless it is left out', () => {
    for (const format of ['png', 'jpeg', 'pdf', 'pptx', 'mp4', 'webm', 'gif'] as const) {
      expect(showsRun(settings({ format }), inFactory(TOLD))).toBe(true)
      expect(showsRun(withRun({ hidden: true }, { format }), inFactory(TOLD))).toBe(false)
      expect(showsRun(settings({ format }), context)).toBe(false)
    }
    for (const format of ['svg', 'glb', 'json'] as const) expect(showsRun(settings({ format }), inFactory(TOLD))).toBe(false)
  })

  it('records what Play shows in the view that is open, until someone chooses', () => {
    expect(recordKind(settings(), inFactory(TOLD))).toBe('steps')
    expect(recordKind(settings(), inFactory(IN_TIME))).toBe('time')
    expect(recordKind(settings(), inFactory(NO_RUN))).toBe('steps')
    expect(recordKind(withRun({ record: 'time' }), inFactory(TOLD))).toBe('time')
    expect(recordKind(withRun({ record: 'steps' }), inFactory(IN_TIME))).toBe('steps')
    expect(recordKind(withRun({ record: 'still' }), inFactory(TOLD))).toBe('still')
    // Nothing of a run that is left out, and nothing in Basic.
    expect(recordKind(withRun({ hidden: true }), inFactory(TOLD))).toBe('none')
    expect(recordKind(settings(), context)).toBe('none')
    expect(recordsPlayback(settings(), inFactory(TOLD))).toBe(true)
    expect(recordsPlayback(withRun({ record: 'still' }), inFactory(TOLD))).toBe(false)
    expect(recordsPlayback(settings(), context)).toBe(false)
  })

  it('says what will be recorded in its own words, with its length when a run is on the stage', () => {
    const steps = recordingWords(settings(), inFactory(TOLD))
    const seconds = Math.round(recordingPlan(settings(), inFactory(TOLD))?.seconds ?? 0)
    expect(steps).toBe(`The scenario, step by step: 3 steps, ${seconds} seconds.`)
    expect(recordingWords(settings(), inFactory(IN_TIME))).toBe('The run, 45 seconds.')
    expect(recordingWords(withRun({ stretch: 'playhead' }), inFactory(IN_TIME))).toBe('The run from the playhead, 34 seconds.')
    expect(recordingWords(withRun({ speed: 4 }), inFactory(IN_TIME))).toBe('The run, 11 seconds.')
    expect(recordingWords(withRun({ record: 'still' }), inFactory(TOLD))).toBe('Nothing moves: the run stands as it is on the stage.')
    expect(recordingWords(withRun({ hidden: true }), inFactory(TOLD))).toBe('Nothing of the run: the diagram alone.')
    // No run on the stage yet: one is made when the clip is, so its length is not promised.
    expect(recordingWords(settings(), inFactory(NO_RUN))).toBe('The scenario, step by step, with the words of each step.')
    expect(recordingWords(withRun({ record: 'time' }), inFactory(NO_RUN))).toBe('The run, from its start to its end.')
    expect(recordingWords(settings(), context)).toBe('')
  })

  it('says what is left out when a story is too long for one clip at any speed, and gives no advice that cannot be followed', () => {
    const long: FactoryContext = { scenario: 'Everything', motion: 'beats', playback: { motion: 'beats', beats: 200, ended: 60, time: 0 } }
    for (const speed of [1, 4]) {
      const chosen = withRun({ speed })
      const plan = recordingPlan(chosen, inFactory(long))
      expect(plan).toMatchObject({ cut: true, speed: 16 })
      const left = 200 - (plan?.steps ?? 0)
      expect(recordingWords(chosen, inFactory(long))).toBe(
        `The scenario, step by step: the first ${plan?.steps} of 200 steps, 120 seconds. A clip is two minutes at most: the last ${left} steps are left out, even at 16×, the highest speed.`,
      )
      expect(recordingWords(chosen, inFactory(long))).not.toContain('choose')
    }
  })

  it('says the speed the clip is played at when the one chosen does not fit two minutes, and does not offer that one', () => {
    // Fourteen steps with a sentence each: 76 s at 1×, twice that at 0.5×, which is more than a clip can be.
    const words = Array.from({ length: 14 }, () => 'A ticket is assigned to the coding agent. The agent takes a cloud computer.')
    const story: FactoryContext = { scenario: 'A ticket', motion: 'beats', playback: { motion: 'beats', beats: 14, captions: words, ended: 3600, time: 0 } }
    const slow = withRun({ speed: 0.5 })
    const plan = recordingPlan(slow, inFactory(story))
    expect(plan?.speed).toBe(1)
    expect(recordedSpeed(slow, inFactory(story))).toBe(1)
    expect(speedFits(0.5, slow, inFactory(story))).toBe(false)
    expect(RECORD_SPEEDS.filter((speed) => speedFits(speed, slow, inFactory(story)))).toEqual([1, 2, 4])
    const seconds = Math.round(plan?.seconds ?? 0)
    expect(recordingWords(slow, inFactory(story))).toBe(`The scenario, step by step: 14 steps, ${seconds} seconds. Played at 1×, not 0.5×: a clip is two minutes at most.`)
    // The same clip as at 1×, and now the dialog says the same of both.
    expect(recordingPlan(settings(), inFactory(story))?.seconds).toBe(plan?.seconds)
    expect(recordingWords(settings(), inFactory(story))).toBe(`The scenario, step by step: 14 steps, ${seconds} seconds.`)
    // A speed that fits is the one played, and nothing is said about it.
    expect(recordedSpeed(withRun({ speed: 0.5 }), inFactory(TOLD))).toBe(0.5)
    expect(RECORD_SPEEDS.every((speed) => speedFits(speed, settings(), inFactory(TOLD)))).toBe(true)
    expect(recordingWords(withRun({ speed: 0.5 }), inFactory(IN_TIME))).toBe('The run, 90 seconds.')
    // With no run on the stage there is nothing to measure a speed against: every one can be chosen.
    expect(RECORD_SPEEDS.every((speed) => speedFits(speed, settings(), inFactory(NO_RUN)))).toBe(true)
    expect(recordedSpeed(withRun({ speed: 2 }), inFactory(NO_RUN))).toBe(2)
  })

  it('says the frame rate the file will have, which gives way in a clip longer than its frames allow', () => {
    const day: FactoryContext = { scenario: 'A busy day', motion: 'time', playback: { motion: 'time', beats: 0, ended: 28800, time: 0 } }
    const sixty = (run: Partial<ExportSettings['run']> = {}) => withRun(run, { format: 'mp4', video: { ...DEFAULT_SETTINGS.video, fps: 60 } })
    // 45 s at 60 frames a second is 2,700 frames: as chosen, and nothing to say.
    expect(recordedRate(sixty(), inFactory(day))).toBe(60)
    expect(rateNote(sixty(), inFactory(day))).toBeUndefined()
    expect(outputSummary(sixty(), inFactory(day))).toBe('1920 × 1080, 45 seconds at 60 frames a second')
    // 90 s would be 5,400: the clip is recorded at 40, and the footer and the note say 40.
    const slow = sixty({ speed: 0.5 })
    expect(recordedRate(slow, inFactory(day))).toBe(40)
    expect(outputSummary(slow, inFactory(day))).toBe('1920 × 1080, 90 seconds at 40 frames a second')
    expect(rateNote(slow, inFactory(day))).toBe('This clip is recorded at 40 frames a second: at 60 it would have more frames than a clip can hold (3,600).')
    // What is said is what the recorder plans, for every rate and speed the dialog offers.
    for (const fps of [24, 30, 60]) {
      for (const speed of RECORD_SPEEDS) {
        const chosen = withRun({ speed }, { format: 'mp4', video: { ...DEFAULT_SETTINGS.video, fps } })
        const options = exportOptions(chosen, inFactory(day))
        const plan = planVideo({ format: 'mp4', ...options, quality: undefined }, { viewMode: '3d', hasFlow: true, factory: true, playback: planPlayback(options.motion, day.playback) })
        expect(recordedRate(chosen, inFactory(day))).toBe(plan.fps)
        expect(outputSummary(chosen, inFactory(day))).toBe(`1920 × 1080, ${Math.round(plan.duration)} seconds at ${plan.fps} frames a second`)
      }
    }
    // Nothing of the run moving, Basic, or no run to measure: the rate chosen.
    expect(recordedRate(sixty({ record: 'still', speed: 0.5 }), inFactory(day))).toBe(60)
    expect(recordedRate(sixty({ speed: 0.5 }), context)).toBe(60)
    expect(recordedRate(sixty({ speed: 0.5 }), inFactory(NO_RUN))).toBe(60)
    expect(rateNote(sixty({ speed: 0.5 }), context)).toBeUndefined()
  })

  it('never speaks of data flow there, in any sentence it has', () => {
    for (const factory of [TOLD, IN_TIME, NO_RUN]) {
      for (const run of [{}, { record: 'time' as const }, { record: 'still' as const }, { hidden: true }, { stretch: 'playhead' as const }]) {
        expect(recordingWords(withRun(run), inFactory(factory)).toLowerCase()).not.toContain('flow')
      }
    }
  })

  it('asks the exporter for the playback and not for the data flow', () => {
    const options = exportOptions(settings({ format: 'mp4' }), inFactory(TOLD))
    expect(options.motion).toEqual({ orbit: 0, spread: false, dive: false, from: 'start', speed: 1 })
    expect(options).not.toHaveProperty('run')
    expect(options.scenarioName).toBe(true)
    expect(exportOptions(withRun({ record: 'time', stretch: 'playhead', speed: 2 }, { format: 'gif' }), inFactory(TOLD)).motion).toEqual({
      orbit: 0,
      spread: false,
      dive: false,
      playback: 'time',
      from: 'playhead',
      speed: 2,
    })
    expect(playbackMotion(DEFAULT_SETTINGS.run)).toEqual({ from: 'start', speed: 1 })
  })

  it('keeps the camera still in a clip of the playback until a turn is chosen, and turns it when nothing else moves', () => {
    expect(cameraTurn(DEFAULT_SETTINGS.video, context, true)).toBe(0)
    expect(cameraTurn({ ...DEFAULT_SETTINGS.video, turn: 180 }, context, true)).toBe(180)
    expect(cameraMove(DEFAULT_SETTINGS.video, context, true)).toBe('0')
    expect(exportOptions(withRun({ record: 'still' }, { format: 'mp4' }), inFactory(TOLD)).motion).toMatchObject({ orbit: 360, playback: 'still' })
    expect(exportOptions(withRun({ hidden: true }, { format: 'mp4' }), inFactory(TOLD))).toMatchObject({ run: false, scenarioName: false, motion: { orbit: 360 } })
  })

  it('leaves the run out of pictures, pages and clips when asked', () => {
    for (const format of ['png', 'jpeg', 'pdf', 'pptx', 'mp4', 'gif'] as const) {
      expect(exportOptions(withRun({ hidden: true }, { format }), inFactory(TOLD)).run).toBe(false)
      expect(exportOptions(settings({ format }), inFactory(TOLD))).not.toHaveProperty('run')
    }
    expect(previewPlan(withRun({ hidden: true }, { format: 'png' }), inFactory(TOLD))?.run).toBe(false)
    expect(previewPlan(settings({ format: 'png' }), inFactory(TOLD))?.run).toBe(true)
    // Basic has no run to leave out, whatever the remembered choice says.
    expect(previewPlan(withRun({ hidden: true }, { format: 'png' }), context)?.run).toBe(true)
  })

  it('offers the scenario\'s name in the file\'s name: in a clip of the playback by itself, anywhere else when chosen', () => {
    const factory = inFactory(TOLD)
    expect(namesFile(settings({ format: 'mp4' }), factory)).toBe(true)
    expect(outputFileName(settings({ format: 'mp4' }), factory)).toBe('Order flow - A late invoice.mp4')
    expect(outputFileName(settings({ format: 'gif' }), factory)).toBe('Order flow - A late invoice.gif')
    expect(outputFileName(settings({ format: 'png' }), factory)).toBe('Order flow.png')
    expect(outputFileName(withRun({ pictureName: true }, { format: 'png' }), factory)).toBe('Order flow - A late invoice.png')
    expect(outputFileName(withRun({ pictureName: true }, { format: 'pdf' }), factory)).toBe('Order flow - A late invoice.pdf')
    expect(outputFileName(withRun({ clipName: false }, { format: 'mp4' }), factory)).toBe('Order flow.mp4')
    // Not in a clip in which nothing of the scenario plays, nor with the run left out, nor in what shows no run.
    expect(outputFileName(withRun({ record: 'still' }, { format: 'mp4' }), factory)).toBe('Order flow.mp4')
    expect(outputFileName(withRun({ hidden: true, clipName: true }, { format: 'mp4' }), factory)).toBe('Order flow.mp4')
    expect(outputFileName(withRun({ pictureName: true, clipName: true }, { format: 'svg' }), factory)).toBe('Order flow.svg')
    expect(outputFileName(withRun({ pictureName: true, clipName: true }, { format: 'json' }), factory)).toBe('Order flow.superglass.json')
    // And what `exportDiagram` is asked for agrees with the name the footer shows.
    expect(exportOptions(withRun({ pictureName: true }, { format: 'png' }), factory).scenarioName).toBe(true)
    expect(exportOptions(settings({ format: 'png' }), factory).scenarioName).toBe(false)
  })

  it('keeps the choice of a name for a clip apart from the one for a picture, and forgets a switch that is back at its default', () => {
    const factory = inFactory(TOLD)
    // The checker's walk: in MP4 the switch off, then on again, where it started. Nothing is remembered…
    let run = { ...DEFAULT_SETTINGS.run, ...nameChoice('mp4', false, settings(), factory) }
    expect(run.clipName).toBe(false)
    run = { ...run, ...nameChoice('mp4', true, settings({ run }), factory) }
    expect(run).toEqual(DEFAULT_SETTINGS.run)
    // …so a picture and a PDF are named as on a fresh load.
    expect(outputFileName(settings({ format: 'png', run }), factory)).toBe('Order flow.png')
    expect(outputFileName(settings({ format: 'pdf', run }), factory)).toBe('Order flow.pdf')
    // A name left out of a clip is not a choice about pictures, and one put into a picture is not about clips.
    run = { ...DEFAULT_SETTINGS.run, ...nameChoice('mp4', false, settings(), factory), ...nameChoice('png', true, settings(), factory) }
    expect(run).toMatchObject({ clipName: false, pictureName: true })
    expect(outputFileName(settings({ format: 'gif', run }), factory)).toBe('Order flow.gif')
    expect(outputFileName(settings({ format: 'pptx', run }), factory)).toBe('Order flow - A late invoice.pptx')
    // Back at its default, the name of a clip follows what the clip records again: not in one where nothing plays.
    run = { ...run, ...nameChoice('mp4', true, settings({ run }), factory), ...nameChoice('png', false, settings({ run }), factory) }
    expect(run).toEqual(DEFAULT_SETTINGS.run)
    expect(namesFile(settings({ format: 'mp4', run: { ...run, record: 'still' } }), factory)).toBe(false)
    // In a clip of the run standing still the default is off, so switching it on there is a choice.
    const still = settings({ format: 'mp4', run: { ...DEFAULT_SETTINGS.run, record: 'still' } })
    expect(nameChoice('mp4', true, still, factory)).toEqual({ clipName: true })
    expect(nameChoice('mp4', false, still, factory)).toEqual({ clipName: null })
  })

  it('goes back to recording what the view plays when that is chosen again', () => {
    // "The scenario, step by step" chosen in Build is not what a fresh Simulate offers; "auto" is the way back.
    expect(recordingWords(withRun({ record: 'steps' }), inFactory(IN_TIME))).toMatch(/^The scenario, step by step: 3 steps/)
    expect(recordKind(withRun({ record: 'auto' }), inFactory(IN_TIME))).toBe('time')
    expect(recordingWords(withRun({ record: 'auto' }), inFactory(IN_TIME))).toBe('The run, 45 seconds.')
    expect(playbackMotion({ ...DEFAULT_SETTINGS.run, record: 'auto' })).not.toHaveProperty('playback')
  })

  it('says how long a clip of the playback will be in the footer, and nothing it does not know', () => {
    const seconds = Math.round(recordingPlan(settings(), inFactory(TOLD))?.seconds ?? 0)
    expect(outputSummary(settings({ format: 'mp4' }), inFactory(TOLD))).toBe(`1920 × 1080, ${seconds} seconds at 30 frames a second`)
    expect(outputSummary(settings({ format: 'gif' }), inFactory(IN_TIME))).toBe('960 × 540, 45 seconds at 15 frames a second')
    expect(outputSummary(settings({ format: 'mp4' }), inFactory(NO_RUN))).toBe('1920 × 1080, 30 frames a second')
    // With nothing of the run moving, the length is the slider's again.
    expect(outputSummary(withRun({ record: 'still' }, { format: 'mp4' }), inFactory(TOLD))).toBe('1920 × 1080, 8 seconds at 30 frames a second')
  })

  it('remembers the choices about the run like the others', () => {
    useExportSettings.getState().patchRun({ hidden: true, speed: 2 })
    expect(useExportSettings.getState().run).toEqual({ ...DEFAULT_SETTINGS.run, hidden: true, speed: 2 })
    useExportSettings.getState().patchRun({ ...DEFAULT_SETTINGS.run })
    expect(useExportSettings.getState().run).toEqual(DEFAULT_SETTINGS.run)
  })
})

describe('Basic, with the AI factory choices remembered', () => {
  it('asks the exporter for exactly what it always did, whatever was chosen about a run', () => {
    const chosen = { hidden: true, record: 'time' as const, stretch: 'playhead' as const, speed: 4, clipName: true, pictureName: true }
    for (const format of ['png', 'jpeg', 'svg', 'pdf', 'pptx', 'mp4', 'webm', 'gif', 'glb', 'json'] as const) {
      expect(exportOptions(withRun(chosen, { format }), context)).toEqual(exportOptions(settings({ format }), context))
      expect(exportOptions(withRun(chosen, { format }), { ...context, factory: null })).toEqual(exportOptions(settings({ format }), context))
      expect(outputFileName(withRun(chosen, { format }), context)).toBe(outputFileName(settings({ format }), context))
      expect(outputSummary(withRun(chosen, { format }), context)).toBe(outputSummary(settings({ format }), context))
    }
    const video = exportOptions(settings({ format: 'mp4' }), context)
    expect(video.motion).toEqual({ orbit: 360, flow: true, spread: false, dive: false })
    expect(video).not.toHaveProperty('run')
    expect(video).not.toHaveProperty('scenarioName')
    expect(cameraTurn(DEFAULT_SETTINGS.video, context)).toBe(360)
  })
})


/* What to export (docs/design/ai-factory-spec.md, 13): the switch, the formats of each entry, what is said before it is made. */

const sentence = 'A step in code fetches the ledgers. No model, no tokens, the same result every time.'
/** "Month-end close" as the board has it: twelve stops with a sentence each, fourteen frames with the title and the end. */
const STORY: StoryFacts = { steps: 12, frames: 14, seconds: 80, captions: Array.from({ length: 12 }, () => sentence), title: 'On the first of the month a workflow closes the books for each client.' }
const telling = (story: StoryFacts | null = STORY, more: Partial<FactoryContext> = {}): ExportContext => inFactory({ ...TOLD, view: 'story', story, ...more })
const chosen = (what: ExportWhat, format: ExportSettings['format'], more: Partial<ExportSettings> = {}): ExportSettings => settings({ what, format, ...more })

/**
 * A recorder that follows 9.9 with round numbers: three seconds on the title, `per` on each stop, never faster,
 * ten minutes at most and one for a GIF; the first stop asked for is in the clip whatever it takes.
 */
function recorder(per: number) {
  return (motion: { steps?: [number, number] }, facts: { beats: number }, format: string) => {
    const limit = format === 'gif' ? 60 : 600
    const [first, asked] = motion.steps ?? [1, facts.beats]
    const title = first === 1 ? 3 : 0
    let seconds = title + per
    let last = first
    while (last < asked && seconds + per <= limit) {
      last += 1
      seconds += per
    }
    return { kind: 'steps', speed: 1, from: 0, fromPlayhead: false, seconds, steps: last - first + 1, cut: last < asked, travels: false, story: { first, last, title } }
  }
}

afterEach(() => {
  storyPlanner.plan = null
})

describe('what to export: the switch', () => {
  it('opens on the entry of the view that is open, and on the diagram in Basic', () => {
    expect(entryOnOpen('build')).toBe('diagram')
    expect(entryOnOpen('story')).toBe('story')
    expect(entryOnOpen('simulate')).toBe('results')
    expect(entryOnOpen('observe')).toBe('trace')
    // Bottleneck opens it on its own entry, the sixth (ai-factory-toc.md, T3.7 and T8.2).
    expect(entryOnOpen('bottleneck')).toBe('bottleneck')
    expect(entryOnOpen(null)).toBe('diagram')
  })

  it('has seven entries, named as the specification and its chapter name them, in its order: the movie after the story, the bottleneck last', () => {
    expect(WHAT_ORDER.map(whatName)).toEqual(['The diagram', 'The story', 'The movie', 'The results', 'The trace', 'The factory as text', 'The bottleneck'])
  })

  it('lists "The bottleneck" only while the Bottleneck view is on the strip; the five others always (ai-factory-toc.md, T9.8, item 4)', () => {
    const five = ['The diagram', 'The story', 'The results', 'The trace', 'The factory as text']
    expect(entriesListed(['build', 'story', 'simulate', 'observe']).map(whatName)).toEqual(five)
    expect(entriesListed([]).map(whatName)).toEqual(five)
    expect(entriesListed(['build', 'story', 'simulate', 'observe', 'bottleneck']).map(whatName)).toEqual([...five, 'The bottleneck'])
    // And "The movie" in a document that has a movie, in no other.
    expect(entriesListed(['build', 'story', 'simulate', 'observe', 'bottleneck'], true)).toEqual(WHAT_ORDER)
  })

  it('asks the views that have a tab: no sixth entry until Bottleneck has registered a card, then it, and none again when the card is taken back', () => {
    const listed = () => WHAT_ORDER.filter(entryListed)
    const five = ['diagram', 'story', 'results', 'trace', 'factory']
    // Nothing registered, and the view as the foundation registers it: what it plays, and no card.
    expect(listed()).toEqual(five)
    const takeBack = [registerFactoryView('bottleneck', { part: 'load', needsRun: true })]
    try {
      expect(listed()).toEqual(five)
      expect(entryListed('bottleneck')).toBe(false)
      takeBack.push(registerFactoryView('bottleneck', { part: 'load', needsRun: true, Card: () => null }))
      expect(listed()).toEqual([...five, 'bottleneck'])
      expect(entryListed('bottleneck')).toBe(true)
      takeBack.pop()?.()
      expect(listed()).toEqual(five)
      expect(entryListed('bottleneck')).toBe(false)
    } finally {
      for (const back of takeBack) back()
    }
  })

  it('lists the formats of each entry in the groups of the picture', () => {
    const listed = (what: ExportWhat) => formatGroups(what).map((group) => `${group.title}: ${group.formats.map((entry) => entry.name).join(', ')}`)
    expect(formatGroups('diagram')).toBe(FORMAT_GROUPS)
    expect(formatGroups()).toBe(FORMAT_GROUPS)
    expect(listed('story')).toEqual(['Video: MP4, WebM, GIF', 'Document: PowerPoint, PDF', 'Text: Markdown'])
    expect(listed('results')).toEqual(['Image: PNG', 'Video: MP4', 'Text: Markdown'])
    expect(listed('trace')).toEqual(['Text: Markdown'])
    expect(listed('factory')).toEqual(['Text: Markdown'])
    expect(listed('bottleneck')).toEqual(['Text: Markdown'])
    // Each list is what the exporter makes of that entry, in its order; the diagram's lacks only WebP, as it always did.
    for (const what of WHAT_ORDER) {
      const made = EXPORT_WHAT[what].formats.filter((format) => what !== 'diagram' || format !== 'webp')
      expect([...formatList(what).map((entry) => entry.id)].sort()).toEqual([...made].sort())
    }
    expect(formatList('story').map((entry) => entry.id)).toEqual(EXPORT_WHAT.story.formats)
    expect(formatList('results').map((entry) => entry.id)).toEqual(EXPORT_WHAT.results.formats)
  })

  it('has Markdown as text, with no options, under every entry but the diagram', () => {
    expect(FORMAT_LIST.some((entry) => entry.id === 'md')).toBe(false)
    expect(FORMAT_LIST.some((entry) => entry.kind === 'text')).toBe(false)
    for (const what of ['story', 'results', 'trace', 'factory', 'bottleneck'] as const) {
      expect(formatEntry('md', what)).toMatchObject({ id: 'md', name: 'Markdown', kind: 'text' })
      expect(kindOf(chosen(what, 'md'), telling())).toBe('text')
    }
  })

  it('describes each format of each entry in one short line, in sentence case, without a full stop', () => {
    for (const what of WHAT_ORDER) {
      for (const entry of formatList(what)) {
        expectOneShortLine(entry.description)
        expect(entry.description).toMatch(/^[A-Z]/)
        expect(entry.description).not.toMatch(/\.$/)
      }
    }
  })

  it('walks the list of the entry with the arrow keys, and starts each entry on its first format', () => {
    expect(WHAT_ORDER.map((what) => firstFormat(what))).toEqual(['png', 'mp4', 'mp4', 'png', 'md', 'md', 'md'])
    expect(neighbourFormat('mp4', 1, 'story')).toBe('webm')
    expect(neighbourFormat('gif', 1, 'story')).toBe('pptx')
    expect(neighbourFormat('md', 1, 'story')).toBe('md')
    expect(neighbourFormat('png', 1, 'results')).toBe('mp4')
    expect(neighbourFormat('md', -1, 'trace')).toBe('md')
    // A format the entry does not list reads as its first.
    expect(formatEntry('png', 'story').id).toBe('mp4')
    expect(formatOf(chosen('trace', 'png'), telling())).toBe('md')
    expect(formatOf(chosen('story', 'pdf'), telling())).toBe('pdf')
  })

  it('remembers the format last chosen for each entry, else the entry\'s first', () => {
    let state: Pick<ExportSettings, 'what' | 'format' | 'lastFormat'> = { what: 'diagram', format: 'svg', lastFormat: {} }
    state = entryChoice(state, 'story')
    expect(state).toEqual({ what: 'story', format: 'mp4', lastFormat: { diagram: 'svg' } })
    state = entryChoice({ ...state, format: 'pdf' }, 'trace')
    expect(state).toEqual({ what: 'trace', format: 'md', lastFormat: { diagram: 'svg', story: 'pdf' } })
    expect(entryChoice(state, 'story')).toMatchObject({ what: 'story', format: 'pdf' })
    expect(entryChoice(state, 'diagram')).toMatchObject({ what: 'diagram', format: 'svg' })
    expect(entryChoice(state, 'results')).toMatchObject({ what: 'results', format: 'png' })
  })

  it('is chosen in the store as the dialog opens and by the switch, with a range of steps not carried over', () => {
    const store = useExportSettings.getState()
    store.openOn('diagram')
    store.setFormat('jpeg')
    store.openOn('story')
    expect(useExportSettings.getState()).toMatchObject({ what: 'story', format: 'mp4', steps: null })
    store.setFormat('pptx')
    store.setSteps([1, 20])
    store.setWhat('trace')
    expect(useExportSettings.getState()).toMatchObject({ what: 'trace', format: 'md', steps: null })
    store.setWhat('story')
    expect(useExportSettings.getState()).toMatchObject({ what: 'story', format: 'pptx' })
    // Opening again in Build is the diagram with the format it had; in Story the story with the one it had.
    store.openOn('diagram')
    expect(useExportSettings.getState()).toMatchObject({ what: 'diagram', format: 'jpeg' })
    store.openOn('story')
    expect(useExportSettings.getState()).toMatchObject({ what: 'story', format: 'pptx' })
    store.openOn('diagram')
    store.setFormat('png')
  })
})

describe('an export that was begun outside the dialog', () => {
  it('takes the format of a quick export in hand, and the entry of a run where AI factory has another in hand', () => {
    expect(takenInHand({ what: 'diagram', format: 'mp4' }, { what: 'diagram', format: 'png' }, true)).toEqual({ format: 'mp4' })
    expect(takenInHand({ what: 'diagram', format: 'mp4' }, { what: 'diagram', format: 'png' }, false)).toEqual({ format: 'mp4' })
    expect(takenInHand({ what: 'story', format: 'gif' }, { what: 'diagram', format: 'png' }, true)).toEqual({ what: 'story' })
    expect(takenInHand({ what: 'diagram', format: 'mp4' }, { what: 'diagram', format: 'mp4' }, true)).toBeUndefined()
  })

  it('takes nothing of a run whose format the entry in hand does not have', () => {
    expect(takenInHand({ what: 'diagram', format: 'md' }, { what: 'diagram', format: 'png' }, true)).toBeUndefined()
    // Basic has the diagram alone: the Markdown of a story is nothing it can take in hand.
    expect(takenInHand({ what: 'story', format: 'md' }, { what: 'diagram', format: 'png' }, false)).toBeUndefined()
  })

  it('asks for nothing more once what it asked for is in hand, for every run and every entry', () => {
    const formats = Object.keys(EXPORT_FORMATS) as ExportFormat[]
    const most: number[] = []
    for (const factory of [true, false]) {
      for (const run of WHAT_ORDER.flatMap((what) => formats.map((format) => ({ what, format })))) {
        for (const entry of factory ? WHAT_ORDER : (['diagram'] as const)) {
          let inHand = { what: entry, format: firstFormat(entry) }
          let asked = 0
          for (let taken = takenInHand(run, inHand, factory); taken && asked < 4; taken = takenInHand(run, inHand, factory)) {
            asked += 1
            // What the store then has in hand: the entry with its first format, or the format as the entry has it.
            inHand = 'what' in taken ? { what: taken.what, format: firstFormat(taken.what) } : { what: inHand.what, format: formatOf({ ...inHand, format: taken.format }, factory ? telling() : context) }
          }
          most.push(asked)
        }
      }
    }
    // An entry, then a format: two at the most.
    expect(Math.max(...most)).toBe(2)
  })
})

describe('what to export: it says what it will make', () => {
  it('says a length of clip in minutes and seconds', () => {
    expect(clipLength(45)).toBe('45 s')
    expect(clipLength(80)).toBe('1 min 20 s')
    expect(clipLength(580)).toBe('9 min 40 s')
    expect(clipLength(120)).toBe('2 min')
    expect(clipLength(59.6)).toBe('1 min')
    expect(clipLength(0.2)).toBe('1 s')
    expect(clipLength(Number.NaN)).toBe('1 s')
  })

  it('says the story as a clip in steps, length and size, by the recorder\'s own plan', () => {
    const plan = storyPlan('mp4', STORY)
    expect(plan).toMatchObject({ steps: 12, cut: false })
    // The length is the one the recorder plans for a story of this title and these captions, which it never plays faster.
    const recorded = planPlayback({ playback: 'story' }, { motion: 'beats', beats: 12, captions: STORY.captions, title: STORY.title, ended: 0, time: 0 }, 'mp4')
    expect(recorded).toMatchObject({ speed: 1, steps: 12, cut: false, story: { first: 1, last: 12 } })
    expect(plan?.seconds).toBe(recorded?.seconds)
    // The title's words are part of it: a story with a title of no words is shorter.
    expect(storyPlan('mp4', { ...STORY, title: '' })?.seconds).toBeLessThan(plan?.seconds ?? 0)
    expect(outputSummary(chosen('story', 'mp4'), telling())).toBe(`12 steps, about ${clipLength(plan?.seconds ?? 0)}, 1920 × 1080`)
    expect(outputSummary(chosen('story', 'webm'), telling())).toBe(`12 steps, about ${clipLength(plan?.seconds ?? 0)}, 1920 × 1080`)
    // With a recorder that takes 3 s for the title and 6.4 s a stop: "12 steps, about 1 min 20 s".
    storyPlanner.plan = recorder(77 / 12)
    expect(outputSummary(chosen('story', 'mp4'), telling())).toBe('12 steps, about 1 min 20 s, 1920 × 1080')
    expect(outputSummary(chosen('story', 'mp4', { video: { ...DEFAULT_SETTINGS.video, size: 'hd' } }), telling())).toBe('12 steps, about 1 min 20 s, 1280 × 720')
    expect(outputSummary(chosen('story', 'mp4'), telling({ ...STORY, steps: 1, frames: 3, captions: [sentence] }))).toMatch(/^1 step, about \d+ s, 1920 × 1080$/)
  })

  it('says the story as slides in slides, as pages in pages, and as text as a numbered list', () => {
    expect(outputSummary(chosen('story', 'pptx'), telling())).toBe('14 slides')
    expect(outputSummary(chosen('story', 'pdf'), telling())).toBe('14 pages')
    expect(outputSummary(chosen('story', 'md'), telling())).toBe('A numbered list of 12 steps')
    expect(outputSummary(chosen('story', 'pptx'), telling({ ...STORY, frames: 1, steps: 0, captions: [] }))).toBe('1 slide')
    expect(outputSummary(chosen('story', 'md'), telling({ ...STORY, steps: 1, captions: [sentence] }))).toBe('A numbered list of 1 step')
    // A tour: nine frames, eight stops, no end.
    expect(outputSummary(chosen('story', 'pptx'), telling({ steps: 8, frames: 9, seconds: 60, captions: Array.from({ length: 8 }, () => sentence) }))).toBe('9 slides')
  })

  it('promises nothing it does not know: a story that could not be worked out, and one with no steps', () => {
    expect(outputSummary(chosen('story', 'mp4'), telling(null))).toBe('1920 × 1080')
    expect(outputSummary(chosen('story', 'pptx'), telling(null))).toBe('')
    expect(outputSummary(chosen('story', 'md'), telling(null))).toBe('')
    const empty: StoryFacts = { steps: 0, frames: 1, seconds: 0, captions: [] }
    expect(storyPlan('mp4', empty)).toBeNull()
    expect(outputSummary(chosen('story', 'mp4'), telling(empty))).toBe('No steps to tell, 1920 × 1080')
    expect(outputSummary(chosen('story', 'md'), telling(empty))).toBe('The story has no steps yet')
  })

  it('offers a range of steps when the clip would pass ten minutes, and exports the range', () => {
    storyPlanner.plan = recorder(9)
    const long: StoryFacts = { steps: 80, frames: 82, seconds: 723, captions: Array.from({ length: 80 }, () => sentence) }
    // 3 s of title and 66 stops of 9 s are 597 s: the 67th would pass ten minutes.
    expect(storyPlan('mp4', long)).toEqual({ seconds: 597, steps: 66, cut: true })
    expect(stepRanges('mp4', long)).toEqual([[1, 66], [67, 80]])
    expect(stepRanges('mp4', long).map(rangeWords)).toEqual(['Steps 1 to 66', 'Steps 67 to 80'])
    // Until one is chosen it is the first range: the story is neither cut silently nor played faster.
    expect(storySteps(chosen('story', 'mp4'), 'mp4', long)).toEqual([1, 66])
    expect(outputSummary(chosen('story', 'mp4'), telling(long))).toBe('Steps 1 to 66, about 9 min 57 s, 1920 × 1080')
    expect(exportOptions(chosen('story', 'mp4'), telling(long))).toEqual({ what: 'story', width: 1920, height: 1080, steps: [1, 66] })
    // The second range, chosen: no title, fourteen stops.
    const second = chosen('story', 'mp4', { steps: [67, 80] })
    expect(storySteps(second, 'mp4', long)).toEqual([67, 80])
    expect(outputSummary(second, telling(long))).toBe('Steps 67 to 80, about 2 min 6 s, 1920 × 1080')
    expect(exportOptions(second, telling(long)).steps).toEqual([67, 80])
    // A range that is not one of those offered (chosen for another story, or for a GIF) reads as the first.
    expect(storySteps(chosen('story', 'mp4', { steps: [5, 9] }), 'mp4', long)).toEqual([1, 66])
    // Every stop is in exactly one range, in order.
    const ranges = stepRanges('mp4', long)
    expect(ranges.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, index) => from + index))).toEqual(Array.from({ length: 80 }, (_, index) => index + 1))
  })

  it('offers a GIF in ranges of a minute, and a story that fits whole in none', () => {
    storyPlanner.plan = recorder(9)
    expect([storyLimit('mp4'), storyLimit('webm'), storyLimit('gif')]).toEqual([600, 600, 60])
    // Twelve stops of 9 s after 3 s of title are 111 s: an MP4 has them all, a GIF six at a time.
    expect(stepRanges('mp4', STORY)).toEqual([])
    expect(storySteps(chosen('story', 'mp4', { steps: [1, 6] }), 'mp4', STORY)).toBeNull()
    expect(exportOptions(chosen('story', 'mp4', { steps: [1, 6] }), telling())).toEqual({ what: 'story', width: 1920, height: 1080 })
    expect(storyPlan('gif', STORY)).toEqual({ seconds: 57, steps: 6, cut: true })
    expect(stepRanges('gif', STORY)).toEqual([[1, 6], [7, 12]])
    expect(outputSummary(chosen('story', 'gif'), telling())).toBe('Steps 1 to 6, about 57 s, 960 × 540')
    expect(exportOptions(chosen('story', 'gif'), telling())).toEqual({ what: 'story', width: 960, height: 540, steps: [1, 6] })
    // With the recorder as it is in the tree: every range it is offered in fits a clip, and together they are the whole story.
    storyPlanner.plan = null
    const wordy: StoryFacts = { steps: 30, frames: 32, seconds: 0, captions: Array.from({ length: 30 }, () => `${sentence} ${sentence}`), title: sentence }
    const real = stepRanges('gif', wordy)
    expect(real.length).toBeGreaterThan(1)
    expect(real[0][0]).toBe(1)
    expect(real[real.length - 1][1]).toBe(30)
    for (const [index, range] of real.entries()) {
      if (index > 0) expect(range[0]).toBe(real[index - 1][1] + 1)
      expect(storyPlan('gif', wordy, range)).toMatchObject({ cut: false, steps: range[1] - range[0] + 1 })
      expect(storyPlan('gif', wordy, range)?.seconds).toBeLessThanOrEqual(storyLimit('gif'))
    }
    expect(storySteps(chosen('story', 'gif'), 'gif', wordy)).toEqual(real[0])
    // A stop that alone is longer than a clip still gets a range of its own: nothing is left out.
    storyPlanner.plan = recorder(70)
    expect(stepRanges('gif', { ...STORY, steps: 3, captions: STORY.captions.slice(0, 3) })).toEqual([[1, 1], [2, 2], [3, 3]])
    expect(rangeWords([2, 2])).toBe('Step 2')
    expect(stepRanges('mp4', null)).toEqual([])
  })

  it('asks the exporter for the entry and for nothing of the first wave\'s choices about the run', () => {
    const run = { ...DEFAULT_SETTINGS.run, hidden: true, record: 'time' as const, speed: 4, clipName: true, pictureName: true }
    expect(exportOptions(chosen('story', 'mp4', { run }), telling())).toEqual({ what: 'story', width: 1920, height: 1080 })
    expect(exportOptions(chosen('story', 'pptx', { run }), telling())).toEqual({ what: 'story' })
    expect(exportOptions(chosen('story', 'pdf', { run }), telling())).toEqual({ what: 'story' })
    expect(exportOptions(chosen('story', 'md', { run }), telling())).toEqual({ what: 'story' })
    expect(exportOptions(chosen('results', 'png', { run }), telling())).toEqual({ what: 'results', scale: 2, background: 'document' })
    expect(exportOptions(chosen('results', 'png', { picture: { ...DEFAULT_SETTINGS.picture, shape: 'wide', scale: 1, framing: 'fit' } }), telling())).toEqual({ what: 'results', width: 1920, height: 1080, background: 'document', framing: 'fit' })
    expect(exportOptions(chosen('results', 'mp4', { run }), telling())).toEqual({ what: 'results', width: 1920, height: 1080, fps: 30, background: 'document' })
    expect(exportOptions(chosen('results', 'md', { run }), telling())).toEqual({ what: 'results' })
    expect(exportOptions(chosen('trace', 'md', { run }), telling())).toEqual({ what: 'trace' })
    expect(exportOptions(chosen('factory', 'md', { run }), telling())).toEqual({ what: 'factory' })
    expect(exportOptions(chosen('bottleneck', 'md', { run }), telling())).toEqual({ what: 'bottleneck' })
    // The diagram, in AI factory, is asked for as it always was: no `what` at all.
    expect(exportOptions(chosen('diagram', 'png'), telling())).not.toHaveProperty('what')
    expect(exportOptions(chosen('diagram', 'mp4'), telling())).toEqual(exportOptions(settings({ format: 'mp4' }), inFactory(TOLD)))
  })

  it('names the file after the scenario, and the factory as text after the document', () => {
    const inside = { ...telling(), name: 'Inside Checkout' }
    expect(outputFileName(chosen('story', 'mp4'), telling())).toBe('Order flow - A late invoice.mp4')
    expect(outputFileName(chosen('story', 'pptx'), telling())).toBe('Order flow - A late invoice.pptx')
    expect(outputFileName(chosen('story', 'md'), telling())).toBe('Order flow - A late invoice.md')
    expect(outputFileName(chosen('results', 'png'), telling())).toBe('Order flow - A late invoice - results.png')
    expect(outputFileName(chosen('results', 'md'), telling())).toBe('Order flow - A late invoice - results.md')
    expect(outputFileName(chosen('trace', 'md'), inside)).toBe('Inside Checkout - A late invoice - trace.md')
    expect(outputFileName(chosen('factory', 'md'), inside)).toBe('Order flow.md')
    expect(outputFileName(chosen('bottleneck', 'md'), inside)).toBe('Inside Checkout - A late invoice - bottleneck.md')
    // The first wave's switch about the name is not asked here.
    const off = { ...DEFAULT_SETTINGS.run, clipName: false, pictureName: false }
    expect(outputFileName(chosen('story', 'mp4', { run: off }), telling())).toBe('Order flow - A late invoice.mp4')
  })

  it('says the range in the name of a clip that is one range of a story, so that each range is a file of its own', () => {
    storyPlanner.plan = recorder(9)
    const long: StoryFacts = { steps: 80, frames: 82, seconds: 723, captions: Array.from({ length: 80 }, () => sentence) }
    // Until a range is chosen the clip is the first range, and its file says so.
    expect(outputFileName(chosen('story', 'mp4'), telling(long))).toBe('Order flow - A late invoice, steps 1 to 66.mp4')
    expect(outputFileName(chosen('story', 'mp4', { steps: [67, 80] }), telling(long))).toBe('Order flow - A late invoice, steps 67 to 80.mp4')
    // A range that is not one of those offered reads as the first, in the name as in what is asked of the exporter.
    expect(outputFileName(chosen('story', 'mp4', { steps: [5, 9] }), telling(long))).toBe('Order flow - A late invoice, steps 1 to 66.mp4')
    // For every format and every range offered the name says the range the exporter is asked for, and no two are the same.
    for (const format of ['mp4', 'webm', 'gif'] as const) {
      const ranges = stepRanges(format, long)
      expect(ranges.length).toBeGreaterThan(1)
      const names = ranges.map((range) => {
        const asked = chosen('story', format, { steps: range })
        expect(exportOptions(asked, telling(long)).steps).toEqual(range)
        const name = outputFileName(asked, telling(long))
        expect(name).toBe(`Order flow - A late invoice, steps ${range[0]} to ${range[1]}.${format}`)
        return name
      })
      expect(new Set(names).size).toBe(ranges.length)
    }
    // A stop that has a clip to itself is a step.
    storyPlanner.plan = recorder(70)
    const three = { ...STORY, steps: 3, captions: STORY.captions.slice(0, 3) }
    expect(outputFileName(chosen('story', 'gif', { steps: [2, 2] }), telling(three))).toBe('Order flow - A late invoice, step 2.gif')
    // Slides and text are of the whole story whatever range was chosen for a clip, and a story that fits one clip has no range.
    storyPlanner.plan = recorder(9)
    for (const format of ['pptx', 'pdf', 'md'] as const) {
      expect(exportOptions(chosen('story', format, { steps: [67, 80] }), telling(long))).toEqual({ what: 'story' })
      expect(outputFileName(chosen('story', format, { steps: [67, 80] }), telling(long))).toBe(`Order flow - A late invoice.${format}`)
    }
    expect(outputFileName(chosen('story', 'mp4', { steps: [1, 6] }), telling())).toBe('Order flow - A late invoice.mp4')
    // Nothing else is ever of a range: not the results, not the diagram's own clip of the playback.
    expect(outputFileName(chosen('results', 'mp4', { steps: [67, 80] }), telling(long))).toBe('Order flow - A late invoice - results.mp4')
    expect(outputFileName(chosen('diagram', 'mp4', { steps: [67, 80] }), telling(long))).toBe('Order flow - A late invoice.mp4')
    // A story that was not worked out has no range to say.
    expect(outputFileName(chosen('story', 'mp4', { steps: [67, 80] }), telling(null))).toBe('Order flow - A late invoice.mp4')
  })

  it('heads the right-hand side with what the export is of, and a sentence for each format whose row leaves something to say', () => {
    expect(entryTitle(chosen('story', 'mp4'), telling())).toBe('A late invoice')
    expect(entryTitle(chosen('results', 'png'), telling())).toBe('A late invoice')
    expect(entryTitle(chosen('trace', 'md'), telling())).toBe('A late invoice')
    expect(entryTitle(chosen('factory', 'md'), telling())).toBe('Order flow')
    expect(entryTitle(chosen('bottleneck', 'md'), telling())).toBe('A late invoice')
    expect(entryTitle(chosen('diagram', 'png'), telling())).toBe('')
    expect(leadSentence(chosen('diagram', 'png'), telling())).toBe('')
    // The bottleneck's is the list of T8.2, in the product's words: never "constraint", "throughput" or "play".
    expect(leadSentence(chosen('bottleneck', 'md'), telling())).toBe(
      'The scenario and its load, the verdict, the bottleneck, the things to try and what was tried, the findings and what this cannot say.',
    )
    // A story's WebM and PDF have none: their rows in the list say what they are.
    const rowSaysIt = (what: ExportWhat, format: ExportFormat): boolean => what === 'story' && (format === 'webm' || format === 'pdf')
    for (const what of ['story', 'results', 'trace', 'factory', 'bottleneck'] as const) {
      for (const format of EXPORT_WHAT[what].formats) {
        const lead = leadSentence(chosen(what, format), telling())
        if (rowSaysIt(what, format)) {
          expect(lead).toBe('')
          continue
        }
        expect(lead.length).toBeGreaterThan(40)
        expect(lead).toMatch(/[.”]$/)
        expect(lead.toLowerCase()).not.toContain('data flow')
      }
    }
  })

  it('previews the stage for what is drawn from it, in the shape of the file, and nothing for text', () => {
    expect(previewPlan(chosen('story', 'mp4'), telling())).toEqual({ source: 'view', aspect: 16 / 9, background: 'document', framing: 'view', run: true })
    expect(previewPlan(chosen('story', 'pptx'), telling())).toEqual({ source: 'view', aspect: 16 / 9, background: 'document', framing: 'view', run: true })
    expect(previewPlan(chosen('results', 'png'), telling())).toMatchObject({ source: 'view', aspect: 1000 / 800, run: true })
    expect(previewPlan(chosen('results', 'mp4'), telling())).toMatchObject({ source: 'view', aspect: 16 / 9, run: true })
    // "Without the run", remembered from the diagram, takes the run out of no story and no results.
    expect(previewPlan(chosen('story', 'mp4', { run: { ...DEFAULT_SETTINGS.run, hidden: true } }), telling())?.run).toBe(true)
    for (const what of ['story', 'results', 'trace', 'factory'] as const) expect(previewPlan(chosen(what, 'md'), telling())).toBeNull()
  })

  it('says the size of a picture of the results, and of their clip the length when the load is on the stage', () => {
    expect(outputSummary(chosen('results', 'png'), telling())).toBe('2000 × 1600 pixels')
    expect(outputSummary(chosen('results', 'mp4'), telling())).toBe('1920 × 1080, 30 frames a second')
    const load = telling(STORY, { motion: 'time', part: 'load', playback: { motion: 'time', beats: 0, ended: 28800, time: 0 } })
    expect(outputSummary(chosen('results', 'mp4'), load)).toBe('1920 × 1080, about 45 s at 30 frames a second')
    expect(outputSummary(chosen('results', 'md'), load)).toBe('')
    expect(outputSummary(chosen('trace', 'md'), load)).toBe('')
    expect(outputSummary(chosen('factory', 'md'), load)).toBe('')
    expect(outputSummary(chosen('bottleneck', 'md'), load)).toBe('')
  })

  it('shows the first lines of a text and says how many follow', () => {
    expect(firstLines('one\ntwo\nthree\n', 2)).toEqual({ lines: 'one\ntwo', more: 1 })
    expect(firstLines('one\ntwo\n\n\n')).toEqual({ lines: 'one\ntwo', more: 0 })
    expect(firstLines('')).toEqual({ lines: '', more: 0 })
    expect(firstLines('  \n\n')).toEqual({ lines: '', more: 0 })
    expect(firstLines(Array.from({ length: 100 }, (_, index) => `line ${index + 1}`).join('\n')).more).toBe(40)
  })

  itByTheClock('reads a line with 100,000 blanks inside in one go', () => {
    const blanks = `a${' '.repeat(100_000)}b`
    const from = performance.now()
    expect(firstLines(`${blanks}\n`)).toEqual({ lines: blanks, more: 0 })
    expect(performance.now() - from).toBeLessThan(2_000)
  })

  it('says of a movie what its file will hold: the captions in the picture, or "without captions" for a movie that leaves them out; its small picture has no legend, as the file has none', () => {
    const movie = { id: 'mv_1', name: 'Launch film', size: null }
    const shown = telling(STORY, { movie })
    expect(leadSentence(chosen('movie', 'mp4'), shown)).toContain('with the captions in the picture, no interface and no sound.')
    const without = leadSentence(chosen('movie', 'mp4'), telling(STORY, { movie: { ...movie, captions: false } }))
    expect(without).toContain('without captions, with no interface and no sound.')
    expect(without).not.toContain('captions in the picture')
    expect(leadSentence(chosen('movie', 'mp4'), shown)).toBe('The movie as Play shows it: the camera follows its marks while the story is told, with the captions in the picture, no interface and no sound. MP4 is the format slides take.')
    const ofARun = telling(STORY, { movie: { ...movie, run: true } })
    expect(leadSentence(chosen('movie', 'mp4'), ofARun)).toBe('The movie as Play shows it: the camera follows its marks while the run plays, with the captions in the picture, no interface and no sound. MP4 is the format slides take.')
    expect(previewPlan(chosen('movie', 'mp4'), shown)?.legend).toBe(false)
    expect(previewPlan(chosen('story', 'mp4'), shown)).not.toHaveProperty('legend')
  })
})

describe('what to export: nothing of it in Basic', () => {
  it('is the diagram there, whatever entry, format or range was chosen in AI factory', () => {
    const remembered = chosen('story', 'md', { steps: [1, 6], lastFormat: { story: 'md', trace: 'md' } })
    for (const basic of [context, { ...context, factory: null }]) {
      expect(whatOf(remembered, basic)).toBe('diagram')
      // Markdown is nothing the diagram can be: the format reads as the diagram's first.
      expect(formatOf(remembered, basic)).toBe('png')
      expect(kindOf(remembered, basic)).toBe('picture')
      expect(exportOptions(remembered, basic)).toEqual(exportOptions(settings({ format: 'png' }), context))
      expect(exportOptions(remembered, basic)).not.toHaveProperty('what')
      expect(exportOptions(remembered, basic)).not.toHaveProperty('steps')
      expect(outputFileName(remembered, basic)).toBe('Order flow.png')
      expect(outputSummary(remembered, basic)).toBe(outputSummary(settings({ format: 'png' }), context))
      expect(previewPlan(remembered, basic)).toEqual(previewPlan(settings({ format: 'png' }), context))
      expect(leadSentence(remembered, basic)).toBe('')
      expect(entryTitle(remembered, basic)).toBe('')
    }
    // Every format Basic lists is asked for exactly as before, with an entry remembered.
    for (const format of ['png', 'jpeg', 'svg', 'pdf', 'pptx', 'mp4', 'webm', 'gif', 'glb', 'json'] as const) {
      expect(exportOptions(chosen('results', format), context)).toEqual(exportOptions(settings({ format }), context))
      expect(outputFileName(chosen('trace', format), context)).toBe(outputFileName(settings({ format }), context))
      expect(outputSummary(chosen('story', format), context)).toBe(outputSummary(settings({ format }), context))
    }
  })

  it('lists no Markdown there: the list of the dialog without a switch is the diagram\'s ten', () => {
    expect(FORMAT_LIST.map((entry) => entry.id)).toEqual(['png', 'jpeg', 'svg', 'pptx', 'pdf', 'mp4', 'webm', 'gif', 'glb', 'json'])
    expect(formatList().map((entry) => entry.id)).toEqual(FORMAT_LIST.map((entry) => entry.id))
  })
})

describe('the tick boxes: which formats Export makes', () => {
  const ticked = (formats: ExportSettings['ticked'], more: Partial<ExportSettings> = {}): ExportSettings => settings({ ticked: formats, ...more })

  it('makes the ticked formats in the order of the list, the clips last, however they were ticked', () => {
    expect(formatsToExport(ticked(['json', 'gif', 'pdf', 'mp4', 'png', 'glb']), context)).toEqual(['png', 'pdf', 'glb', 'json', 'mp4', 'gif'])
    expect(formatsToExport(ticked(['webm']), context)).toEqual(['webm'])
  })

  it('makes nothing while no box is ticked, whatever format is in hand', () => {
    expect(formatsToExport(ticked([], { format: 'pdf' }), context)).toEqual([])
    expect(DEFAULT_SETTINGS.ticked).toEqual([])
  })

  it('leaves out a ticked format that the entry does not have', () => {
    expect(formatsToExport(ticked(['md', 'png']), context)).toEqual(['png'])
    expect(formatsToExport(ticked(['md', 'png', 'pdf'], { what: 'story' }), telling())).toEqual(formatList('story').map((entry) => entry.id).filter((format) => ['md', 'png', 'pdf'].includes(format)))
  })

  it('names every file of one press differently: no two formats share an ending', () => {
    const all = formatList().map((entry) => entry.id)
    const names = formatsToExport(ticked(all), context).map((format) => outputFileName(settings({ format }), context))
    expect(names).toHaveLength(all.length)
    expect(new Set(names).size).toBe(names.length)
  })

  it('rests Export while no box is ticked, and while a ticked format cannot be made here: one that is not in hand is named', () => {
    const cannot = { webm: 'This browser cannot record WebM.' }
    expect(restsBecause([], 'png', {}, 'diagram')).toBe(NONE_TICKED)
    expect(restsBecause(['png', 'pdf'], 'webm', cannot, 'diagram')).toBeUndefined()
    expect(restsBecause(['png', 'webm'], 'webm', cannot, 'diagram')).toBe(cannot.webm)
    expect(restsBecause(['png', 'webm'], 'png', cannot, 'diagram')).toBe(`WebM: ${cannot.webm} Untick WebM to export the rest.`)
  })

  it('names a format that a movie is too long for while another format is in hand, says the reason alone while it is in hand, and rests nothing once it is unticked', () => {
    const cannot = { gif: 'This movie is longer than a GIF can be (1 minute). Steps 1 to 9 fit. Export it as MP4 or WebM, or make a shorter movie.' }
    expect(restsBecause(['mp4', 'gif'], 'mp4', cannot, 'movie')).toBe(`GIF: ${cannot.gif} Untick GIF to export the rest.`)
    expect(restsBecause(['mp4', 'gif'], 'gif', cannot, 'movie')).toBe(cannot.gif)
    expect(restsBecause(['mp4'], 'mp4', cannot, 'movie')).toBeUndefined()
  })

  it('says which format to untick only where another ticked format can be made', () => {
    const cannot = { webm: 'This browser cannot record WebM.', gif: 'This browser cannot record GIF.' }
    expect(restsBecause(['png', 'webm', 'gif'], 'png', cannot, 'diagram')).toBe(`WebM: ${cannot.webm} Untick WebM to export the rest.`)
    expect(restsBecause(['webm', 'gif'], 'png', cannot, 'diagram')).toBe(`WebM: ${cannot.webm}`)
    expect(restsBecause(['png', 'webm'], 'webm', cannot, 'diagram')).toBe(cannot.webm)
  })

  it('says a reason that the format in hand has as well without the name of a format', () => {
    const nothing = 'The story of the movie "Launch film" has no steps yet: there is nothing to film.'
    const cannot = { mp4: nothing, webm: nothing, gif: nothing }
    expect(restsBecause(['mp4', 'webm'], 'webm', cannot, 'movie')).toBe(nothing)
    expect(restsBecause(['mp4'], 'webm', cannot, 'movie')).toBe(nothing)
  })

  it('makes each ticked format with the options it has when it is the one in hand', () => {
    const held = ticked(['png', 'pdf'], { format: 'glb' })
    for (const format of formatsToExport(held, context)) expect(exportOptions({ ...held, format }, context)).toEqual(exportOptions(settings({ format }), context))
  })
})

describe('the tick boxes: the store', () => {
  const store = () => useExportSettings.getState()
  const reset = () => useExportSettings.setState({ ...DEFAULT_SETTINGS })
  afterEach(reset)

  it('opens with the format in hand ticked, and no other', () => {
    reset()
    store().openOn('diagram')
    expect(store().ticked).toEqual([store().format])
  })

  it('moves the tick with a press on a name while no more than one box is ticked', () => {
    reset()
    store().openOn('diagram')
    store().pickFormat('pdf')
    expect([store().format, store().ticked]).toEqual(['pdf', ['pdf']])
    store().turnTick('pdf')
    expect(store().ticked).toEqual([])
    store().pickFormat('svg')
    expect([store().format, store().ticked]).toEqual(['svg', ['svg']])
  })

  it('turns no box when a format is taken in hand by the keyboard', () => {
    reset()
    store().openOn('diagram')
    const before = store().ticked
    store().setFormat('glb')
    expect([store().format, store().ticked]).toEqual(['glb', before])
  })

  it('turns one box at a time, and a press on a name turns none once two are ticked', () => {
    reset()
    store().openOn('diagram')
    store().turnTick('pdf')
    store().turnTick('json')
    expect(formatsToExport(store(), context)).toEqual(['png', 'pdf', 'json'])
    store().pickFormat('glb')
    expect([store().format, formatsToExport(store(), context)]).toEqual(['glb', ['png', 'pdf', 'json']])
    store().turnTick('pdf')
    expect(formatsToExport(store(), context)).toEqual(['png', 'json'])
  })

  it('keeps the ticks for the dialog that opens again on the same entry, and ticks the format in hand where none is left', () => {
    reset()
    store().openOn('diagram')
    store().turnTick('svg')
    store().openOn('diagram')
    expect(store().ticked).toEqual(['png', 'svg'])
    store().turnTick('png')
    store().turnTick('svg')
    store().openOn('diagram')
    expect(store().ticked).toEqual([store().format])
  })

  it('keeps the ticks of each entry while another is chosen, and gives them back by the switch', () => {
    reset()
    store().openOn('diagram')
    store().turnTick('svg')
    store().setWhat('story')
    expect(store().ticked).toEqual(['mp4'])
    store().turnTick('pptx')
    store().setWhat('diagram')
    expect([store().format, store().ticked]).toEqual(['png', ['png', 'svg']])
    store().setWhat('story')
    expect([store().format, store().ticked]).toEqual(['mp4', ['mp4', 'pptx']])
  })

  it('opens anew on another entry with the format in hand ticked alone, and keeps no ticks of the dialog that was closed', () => {
    reset()
    store().openOn('diagram')
    store().turnTick('svg')
    store().setWhat('story')
    store().turnTick('pptx')
    store().openOn('diagram')
    expect([store().format, store().ticked]).toEqual(['png', ['png']])
    store().setWhat('story')
    expect([store().format, store().ticked]).toEqual(['mp4', ['mp4']])
    store().setWhat('diagram')
    expect(store().ticked).toEqual(['png'])
  })

  it('ticks a format that two entries have in each of them on its own', () => {
    reset()
    store().openOn('diagram')
    store().setWhat('results')
    store().turnTick('md')
    store().turnTick('png')
    expect(store().ticked).toEqual(['md'])
    store().setWhat('diagram')
    expect(store().ticked).toEqual(['png'])
    store().setWhat('results')
    expect(store().ticked).toEqual(['md'])
  })

  it('comes to an entry that was left with no box ticked with its format in hand ticked alone', () => {
    reset()
    store().openOn('diagram')
    store().pickFormat('svg')
    store().turnTick('svg')
    store().setWhat('story')
    store().setWhat('diagram')
    expect([store().format, store().ticked]).toEqual(['svg', ['svg']])
  })

  it('comes back to one tick that is not on the format in hand as it was left', () => {
    reset()
    store().openOn('diagram')
    store().setFormat('glb')
    store().setWhat('story')
    store().setWhat('diagram')
    expect([store().format, store().ticked]).toEqual(['glb', ['png']])
  })
})

describe('the choices kept in the browser: the store', () => {
  const KEY = 'superglass.export'
  let memory: ReturnType<typeof memoryStorage>

  /** The store as a page that has just loaded has it. */
  async function loaded() {
    vi.resetModules()
    return (await import('./settings')).useExportSettings
  }

  /** Every kept choice at a value that is not its default. */
  const CHANGED: ExportSettings = {
    ...DEFAULT_SETTINGS,
    what: 'story',
    format: 'pptx',
    lastFormat: { diagram: 'svg', story: 'pptx', movie: 'gif' },
    ticked: ['pptx'],
    background: 'custom',
    backgroundColor: '#12ab9f',
    picture: { shape: 'custom', scale: 3, width: 640, height: 480, quality: 0.6, framing: 'fit' },
    drawing: { embedFont: false },
    pages: { includeView: true, perLayer: false, includeSubDiagrams: false, pageSize: 'a4' },
    video: { size: '4k', gifSize: 'small', duration: 12, fps: 60, gifFps: 10, turn: 90, flow: false, spread: true, dive: true },
    model: { sheets: true, labels: false, base: false },
    run: { hidden: true, record: 'still', stretch: 'playhead', speed: 2, clipName: true, pictureName: false },
    recording: { kind: 'gif', size: 'fullHd' },
  }
  const LEFT: Record<string, ExportSettings> = {
    'every choice changed': CHANGED,
    'two ticks on the entry in hand': { ...CHANGED, what: 'diagram', format: 'svg', ticked: ['png', 'svg'] },
    'one tick that is not on the format in hand': { ...DEFAULT_SETTINGS, format: 'svg', ticked: ['pdf'] },
    'no tick': { ...CHANGED, ticked: [] },
    'another entry in hand': { ...DEFAULT_SETTINGS, what: 'trace', format: 'md', lastFormat: { story: 'gif' }, ticked: ['md'] },
  }

  beforeEach(() => {
    memory = memoryStorage()
    vi.stubGlobal('localStorage', memory)
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each(Object.entries(LEFT))('a window left with %s opens after the page is loaded again as it would have with no load between, on every entry, with the format in hand ticked alone', async (_, left) => {
    for (const field of KEPT_FIELDS) expect(CHANGED[field], field).not.toEqual(DEFAULT_SETTINGS[field])
    for (const what of WHAT_ORDER) {
      memory.items.clear()
      const page = await loaded()
      page.getState().openOn(DEFAULT_SETTINGS.what)
      page.setState(left)
      const kept = memory.items.get(KEY) ?? ''
      page.getState().openOn(what)
      const notLoaded = page.getState()

      memory.items.clear()
      memory.items.set(KEY, kept)
      const again = await loaded()
      again.getState().openOn(what)
      const state = again.getState()
      for (const field of KEPT_FIELDS) expect(state[field], `${what}: ${field}`).toEqual(notLoaded[field])
      expect([state.ticked, state.steps, state.lastTicked], what).toEqual([[state.format], null, {}])
    }
  })

  it('neither reads what was kept nor writes anything as the page loads, and reads it at every opening', async () => {
    memory.items.set(KEY, JSON.stringify({ background: 'white' }))
    const reads = vi.spyOn(memory, 'getItem')
    const writes = vi.spyOn(memory, 'setItem')
    const asked = () => reads.mock.calls.filter(([key]) => key === KEY).length

    const page = await loaded()
    expect([asked(), writes.mock.calls.length, page.getState().background]).toEqual([0, 0, 'shown'])
    page.getState().openOn('diagram')
    expect([asked(), page.getState().background]).toEqual([1, 'white'])
    page.getState().setBackground('transparent')
    page.getState().openOn('story')
    expect([asked(), page.getState().background]).toEqual([2, 'transparent'])
  })

  it.each([
    ['holds nothing', null],
    ['holds the choices of an earlier visit', JSON.stringify({ background: 'white', lastFormat: { story: 'gif' } })],
  ])('an opening with nothing chosen writes nothing where the browser %s: the first, the next, and one on another entry', async (_, kept) => {
    if (kept !== null) memory.items.set(KEY, kept)
    const writes = vi.spyOn(memory, 'setItem')
    const page = await loaded()
    for (const what of ['diagram', 'diagram', 'story', 'diagram'] as const) page.getState().openOn(what)
    expect(writes).not.toHaveBeenCalled()
    expect(memory.items.get(KEY) ?? null).toBe(kept)
  })

  it('a choice made in a second tab is still there after the first tab opened its window, which opens with it', async () => {
    const first = await loaded()
    first.getState().openOn('diagram')
    first.getState().setBackground('transparent')
    const second = await loaded()
    second.getState().openOn('diagram')
    expect(second.getState().background).toBe('transparent')
    second.getState().setBackground('white')
    const keptBySecond = memory.items.get(KEY)

    first.getState().openOn('story')
    expect(memory.items.get(KEY)).toBe(keptBySecond)
    expect(first.getState().background).toBe('white')

    first.getState().patchPicture({ scale: 3 })
    const kept = JSON.parse(memory.items.get(KEY) ?? 'null') as ExportSettings
    expect([kept.background, kept.picture.scale]).toEqual(['white', 3])
  })

  it('keeps no key until the window first opens, and from then on the eleven choices whenever one changes', async () => {
    const page = await loaded()
    page.getState().setBackground('white')
    expect(memory.items.size).toBe(0)
    page.getState().openOn('diagram')
    page.getState().patchPicture({ scale: 3 })
    page.getState().turnTick('svg')
    const kept = JSON.parse(memory.items.get(KEY) ?? 'null') as ExportSettings
    expect(Object.keys(kept).sort()).toEqual([...KEPT_FIELDS].sort())
    expect([kept.background, kept.picture.scale]).toEqual(['white', 3])
  })

  it('takes a kept field only as the window could have laid it, and the fields beside it as they were kept', async () => {
    memory.items.set(KEY, JSON.stringify({ background: 'custom', backgroundColor: 'red', picture: { width: 1e9, scale: 3 }, ticked: ['png', 'svg', 'pdf'] }))
    const page = await loaded()
    page.getState().openOn('diagram')
    const { background, backgroundColor, picture, ticked } = page.getState()
    expect([background, backgroundColor, picture.width, picture.scale, ticked]).toEqual(['custom', DEFAULT_SETTINGS.backgroundColor, DEFAULT_SETTINGS.picture.width, 3, ['png']])
  })

  it('works as before where the browser keeps nothing for the site: the choices last until the page is closed', async () => {
    blocked('localStorage')
    const page = await loaded()
    page.getState().openOn('diagram')
    page.getState().setBackground('white')
    page.getState().openOn('diagram')
    expect(page.getState().background).toBe('white')
  })
})

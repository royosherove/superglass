import { beforeEach, describe, expect, it, vi } from 'vitest'
import { describeFactory } from '../api/factoryText'
import { shapesNamed, shapesUnderTheBound } from '../api/testing/large'
import { CLASSIC_THEME } from '../art/registry'
import { fileCommands } from '../commands/defs/file'
import { engine, factoryGraph, openScenario, useRun } from '../factory'
import { bottleneckDocument, inLineAt, triedRows } from '../factory/bottleneck'
import type { Beat, FactoryGraph, RunReader } from '../factory/engine'
import { traceText } from '../factory/observe'
import { resultsText, verdict } from '../factory/simulate'
import { buildStoryboard, storyScript } from '../factory/story'
import type { Storyboard, StoryFrame } from '../factory/story'
import { constraintOf } from '../factory/waits'
import { createDocument, createNode } from '../model/defaults'
import { flattenToRoot, newSubDiagram } from '../model/diagrams'
import { LIMITS, mostFileBytes, parseDocument } from '../model/validate'
import type { ArchDocument, FactoryRun } from '../model/types'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useExportRun } from './dialog/run'
import { DEFAULT_SETTINGS, exportOptions, outputFileName, stepRanges } from './dialog/settings'
import type { ExportContext, ExportSettings, StoryFacts } from './dialog/settings'
import { withCaptureLock } from './capture'
import { exportFileName } from './download'
import { captureImage } from './image'
import {
  entryBaseName,
  EXPORT_FORMATS,
  EXPORT_WHAT,
  exportBaseName,
  exportDiagram,
  exportsAs,
  exportText,
  isExportFormat,
  isExportWhat,
  namesScenario,
  notExportedAs,
  quickExport,
  saveExport,
  shownShapes,
  showsStage,
  stepsInWords,
  storyBoard,
  withScenarioName,
} from './index'
import type { ExportFormat, ExportWhat } from './index'
import { captureStory, stageFor } from './story/capture'
import { buildStoryPdf, buildStoryPptx } from './story/slides'
import { recordVideo } from './video'

/*
 * What an export other than the diagram is made by stands in here, so that each row of the routing can be seen
 * for itself: the recorder, the picture, what puts a story or the results on the stage, the builders of the
 * slides and the five writers of text. Everything else is the real thing: the stores, the engine, the example.
 */
const order = vi.hoisted(() => ({ calls: [] as string[] }))

vi.mock('./video', async (original) => ({
  ...(await original<typeof import('./video')>()),
  recordVideo: vi.fn(async () => {
    order.calls.push('record')
    return new Blob(['clip'], { type: 'video/mp4' })
  }),
}))
vi.mock('./image', async (original) => ({
  ...(await original<typeof import('./image')>()),
  captureImage: vi.fn(async () => {
    order.calls.push('picture')
    return { blob: new Blob(['picture'], { type: 'image/png' }), dataUrl: 'data:image/png;base64,AA==', width: 8, height: 8 }
  }),
}))
vi.mock('./story/capture', () => ({
  stageFor: vi.fn(async (what: string) => {
    order.calls.push(`stage ${what}`)
    return async () => {
      order.calls.push(`back ${what}`)
    }
  }),
  captureStory: vi.fn(async (board: { frames: unknown[] }, _opts?: unknown, onProgress?: (fraction: number, message?: string) => void) => {
    order.calls.push('pictures')
    onProgress?.(0.5, 'Step 1 of 2')
    return board.frames.map((_, frame) => ({ frame, dataUrl: 'data:image/jpeg;base64,AA==', width: 2560, height: 1440 }))
  }),
}))
vi.mock('./story/slides', () => ({
  buildStoryPptx: vi.fn(async () => new Blob(['deck'])),
  buildStoryPdf: vi.fn(async () => new Blob(['pages'])),
}))
vi.mock('../factory/story', async (original) => ({
  ...(await original<typeof import('../factory/story')>()),
  // A board as 9.9 has it, made from what it is given: a title, a frame for each beat, the end.
  buildStoryboard: vi.fn((_doc: unknown, _graph: unknown, run: FactoryRun, _reader: unknown, beats: readonly Beat[]): Storyboard => {
    const frame = (kind: StoryFrame['kind'], beat: number, number: number | null, title: string): StoryFrame => ({ kind, beat, number, title, say: `${title}.`, notes: '', moves: '', tone: 'plain', facts: '' })
    return {
      scenarioId: run.scenario.id,
      name: run.scenario.name,
      about: run.scenario.about,
      lead: 'The lead',
      frames: [frame('title', -1, null, run.scenario.name), ...beats.map((beat, index) => frame('step', beat.index, index + 1, `Step ${index + 1}`)), frame('end', beats.length - 1, null, 'How it went')],
      endLine: 'done',
      seconds: 10 * beats.length,
    }
  }),
  storyScript: vi.fn((board: Storyboard) => `# ${board.name}\n${board.frames.filter((frame) => frame.kind === 'step').map((frame) => `${frame.number}. ${frame.title}`).join('\n')}\n`),
}))
vi.mock('../factory/simulate', async (original) => ({ ...(await original<typeof import('../factory/simulate')>()), resultsText: vi.fn(() => 'The results, as text.\n') }))
vi.mock('../factory/observe', async (original) => ({ ...(await original<typeof import('../factory/observe')>()), traceText: vi.fn(() => 'The trace, as text.\n') }))
vi.mock('../api/factoryText', async (original) => ({ ...(await original<typeof import('../api/factoryText')>()), describeFactory: vi.fn(() => 'The factory, as text.\n') }))
/** The file of the factory as text: what the stand-in for `describeFactory` says, in one fenced block of plain text. */
const FACTORY_FILE = '```text\nThe factory, as text.\n```\n'
/** The file of the trace: what the stand-in for `traceText` says, in one fenced block of plain text. */
const TRACE_FILE = '```text\nThe trace, as text.\n```\n'
/** The file of the results: what the stand-in for `resultsText` says, in one fenced block of plain text. */
const RESULTS_FILE = '```text\nThe results, as text.\n```\n'
/** The file of the bottleneck: what the stand-in for `bottleneckDocument` says, in one fenced block of plain text. */
const BOTTLENECK_FILE = '```text\nThe bottleneck, as text.\n```\n'
// The bottleneck's one writer, and the rows of what was tried it is handed: a row for each record of the trail, by its name.
vi.mock('../factory/bottleneck', async (original) => ({
  ...(await original<typeof import('../factory/bottleneck')>()),
  bottleneckDocument: vi.fn(() => 'The bottleneck, as text.\n'),
  triedRows: vi.fn((_scenario: unknown, trail: ReadonlyArray<{ name: string }>) => trail.map((row) => ({ row: row.name }))),
}))

/** "Shop" with one shape, Checkout, that explodes into a diagram of its own holding one shape, Cart. */
function shop(): { doc: ArchDocument; checkout: string } {
  const doc = createDocument('Shop')
  const checkout = createNode({ kind: 'box', layerId: doc.layers[0].id, label: 'Checkout' })
  const inside = newSubDiagram('Inside Checkout', 'dCheckout')
  const cart = createNode({ kind: 'box', layerId: inside.layers[0].id, label: 'Cart' })
  inside.nodes[cart.id] = cart
  checkout.explodesTo = inside.id
  doc.nodes[checkout.id] = checkout
  doc.diagrams = { [inside.id]: inside }
  return { doc, checkout: checkout.id }
}

describe('exportBaseName', () => {
  const formats = Object.keys(EXPORT_FORMATS).filter(isExportFormat)

  it('is the document’s name for every format while the root diagram is open', () => {
    const { doc } = shop()
    for (const format of formats) expect(exportBaseName(doc, format)).toBe('Shop')
  })

  it('is the open diagram’s name inside a shape, except for the JSON file, which is the whole document', () => {
    const { doc, checkout } = shop()
    useDoc.getState().setDocument(doc)
    expect(useDoc.getState().enterDiagram(checkout)).toBe(true)
    const open = useDoc.getState().doc
    for (const format of formats) {
      expect(exportBaseName(open, format)).toBe(format === 'json' ? 'Shop' : 'Inside Checkout')
    }
  })
})

describe('exportDiagram', () => {
  async function exportJson(): Promise<{ filename: string; text: string }> {
    const { blob, filename } = await exportDiagram('json')
    return { filename, text: await blob.text() }
  }

  it('does not export as JSON a drawing whose file would be longer than a drawing file may be: it says how long, and nothing is downloaded', async () => {
    const said =
      /^This drawing is too long to be exported as one file: its file would be more than [\d,]+ characters long, and a drawing file holds 104,857,600 at the most, so nothing was exported\. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing\.$/
    useDoc.getState().setDocument(shapesNamed(shapesUnderTheBound() + 2))
    await expect(exportDiagram('json')).rejects.toThrow(said)

    const handed = vi.spyOn(URL, 'createObjectURL')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const before = useUI.getState().toasts.length
    expect(await saveExport('json')).toBe('failed')
    expect(useUI.getState().toasts.slice(before)).toEqual([expect.objectContaining({ message: expect.stringMatching(said), tone: 'error' })])
    expect(handed).not.toHaveBeenCalled()
    handed.mockRestore()
    logged.mockRestore()
  })

  it('does not export as JSON a drawing that the reader of a file would not open again: it says what the reader would say', async () => {
    useDoc.getState().setDocument(shapesNamed(LIMITS.nodes + 1, 'a'))
    await expect(exportDiagram('json')).rejects.toThrow('This diagram has 20,001 shapes, more than the 20,000 Superglass can open. Nothing was exported.')

    useDoc.getState().removeNodes(Object.keys(useDoc.getState().doc.nodes).slice(0, 1))
    expect(Object.keys(parseDocument((await exportJson()).text).doc.nodes)).toHaveLength(LIMITS.nodes)
  })

  it('exports as JSON a drawing of letters of three bytes that fills the bound of characters: a file of more bytes than characters, which is read again', async () => {
    const bound = (most: number): void => {
      ;(LIMITS as { text: number }).text = most
    }
    const real = LIMITS.text
    // Letters of three bytes each, written from their number: the file is more bytes than characters.
    const name = String.fromCodePoint(0x4e2d).repeat(40)
    useDoc.getState().setDocument(shapesNamed(3, name))
    const characters = (await (await exportDiagram('json')).blob.text()).length
    try {
      bound(characters)
      const { blob } = await exportDiagram('json')
      expect([blob.size, blob.size > LIMITS.text, blob.size <= mostFileBytes(LIMITS.text)]).toEqual([characters + 2 * 3 * name.length, true, true])
      expect(Object.values(parseDocument(await blob.text()).doc.nodes).map((node) => node.label)).toEqual([name, name, name])
    } finally {
      bound(real)
    }
  })

  it('writes the whole document as JSON with the root open, whichever diagram is on the stage', async () => {
    const { doc, checkout } = shop()
    useDoc.getState().setDocument(doc)
    const atRoot = await exportJson()

    useDoc.getState().enterDiagram(checkout)
    // An edit made inside the shape's diagram, which its stored copy does not have until the diagram is closed.
    useDoc.getState().addNode({ kind: 'box', layerId: useDoc.getState().doc.layers[0].id, label: 'Payment' })
    const inside = await exportJson()

    expect(atRoot.filename).toBe('Shop.superglass.json')
    expect(inside.filename).toBe('Shop.superglass.json')
    const saved = JSON.parse(inside.text) as ArchDocument
    expect(saved.name).toBe('Shop')
    expect(Object.values(saved.nodes).map((node) => node.label)).toEqual(['Checkout'])
    expect(saved.openDiagramId ?? null).toBeNull()
    expect(saved.trail ?? []).toEqual([])
    // Whether the diagrams inside shapes reach the file is the serializer's side of the contract (model/validate.ts).
    const live = flattenToRoot(useDoc.getState().doc)
    expect(Object.values(live.diagrams!.dCheckout.nodes).map((node) => node.label).sort()).toEqual(['Cart', 'Payment'])
    // The file opens again as the same document.
    expect(parseDocument(saved).doc.name).toBe('Shop')
  })

  it('hands the shapes "show only" has left on the stage to the exporters that draw from the document', async () => {
    const doc = createDocument('Three')
    for (const label of ['Alpha', 'Beta', 'Gamma']) {
      const node = createNode({ id: `n_${label}`, kind: 'box', layerId: doc.layers[0].id, label, x: label.length * 300 })
      doc.nodes[node.id] = node
    }
    useDoc.getState().setDocument(doc)
    try {
      expect(shownShapes()).toEqual({ shownNodeIds: null })
      const whole = await (await exportDiagram('svg', { embedFont: false })).blob.text()
      expect(whole).toContain('Alpha')
      expect(whole).toContain('Gamma')

      useUI.getState().showOnly(['n_Alpha', 'n_Beta'])
      expect(shownShapes()).toEqual({ shownNodeIds: ['n_Alpha', 'n_Beta'] })
      const some = await (await exportDiagram('svg', { embedFont: false })).blob.text()
      expect(some).toContain('Alpha')
      expect(some).toContain('Beta')
      expect(some).not.toContain('Gamma')
      // The JSON file is the document itself: a way of looking at it changes nothing in it.
      const saved = JSON.parse(await (await exportDiagram('json')).blob.text()) as { nodes: Record<string, unknown> }
      expect(Object.keys(saved.nodes).sort()).toEqual(['n_Alpha', 'n_Beta', 'n_Gamma'])
    } finally {
      useUI.getState().showOnly(null)
    }
  })

  it('refuses a format it does not know, by name', async () => {
    await expect(exportDiagram('bmp' as ExportFormat)).rejects.toThrow(/"bmp" is not a format/)
  })
})

describe('the scenario in a file\'s name (AI factory)', () => {
  const formats = Object.keys(EXPORT_FORMATS).filter(isExportFormat)

  it('knows which formats are drawn from the stage, and so can have a run in them', () => {
    expect(formats.filter(showsStage)).toEqual(['png', 'jpeg', 'webp', 'pdf', 'pptx', 'mp4', 'webm', 'gif'])
  })

  it('is never there in Basic, in a format that shows no run, or with the run left out', () => {
    for (const format of formats) {
      expect(namesScenario(format, { scenarioName: true }, false)).toBe(false)
      expect(namesScenario(format, { scenarioName: true, run: false }, true)).toBe(false)
    }
    for (const format of ['svg', 'glb', 'json'] as const) expect(namesScenario(format, { scenarioName: true }, true)).toBe(false)
  })

  it('is there by itself in a clip that records the playback, and anywhere else only when asked for', () => {
    for (const format of ['mp4', 'webm', 'gif'] as const) {
      expect(namesScenario(format, {}, true)).toBe(true)
      expect(namesScenario(format, { motion: { playback: 'time' } }, true)).toBe(true)
      expect(namesScenario(format, { motion: { playback: 'still' } }, true)).toBe(false)
      expect(namesScenario(format, { scenarioName: false }, true)).toBe(false)
      expect(namesScenario(format, { scenarioName: true, motion: { playback: 'still' } }, true)).toBe(true)
    }
    for (const format of ['png', 'jpeg', 'webp', 'pdf', 'pptx'] as const) {
      expect(namesScenario(format, {}, true)).toBe(false)
      expect(namesScenario(format, { scenarioName: true }, true)).toBe(true)
    }
  })

  it('comes after the diagram\'s name, and is not said twice when the two are the same', () => {
    expect(withScenarioName('Month-end close', 'A late invoice')).toBe('Month-end close - A late invoice')
    expect(withScenarioName('Month-end close', '  A late invoice ')).toBe('Month-end close - A late invoice')
    expect(withScenarioName('Ticket to merged pull request', 'ticket to merged pull request')).toBe('Ticket to merged pull request')
    expect(withScenarioName('Month-end close', '   ')).toBe('Month-end close')
  })
})


/* What to export (docs/design/ai-factory-spec.md, 13): the entries, their formats and how each is made. */

describe('what can be exported, and as what', () => {
  it('has the seven entries of the switch, each with the formats of the table, in the order they are offered: the sixth is the bottleneck (ai-factory-toc.md, T8.2), the seventh the movie', () => {
    expect(Object.keys(EXPORT_WHAT)).toEqual(['diagram', 'story', 'results', 'trace', 'factory', 'bottleneck', 'movie'])
    expect(Object.values(EXPORT_WHAT).map((entry) => entry.name)).toEqual(['The diagram', 'The story', 'The results', 'The trace', 'The factory as text', 'The bottleneck', 'The movie'])
    expect(EXPORT_WHAT.movie.formats).toEqual(['mp4', 'webm', 'gif'])
    expect(EXPORT_WHAT.story.formats).toEqual(['mp4', 'webm', 'gif', 'pptx', 'pdf', 'md'])
    expect(EXPORT_WHAT.results.formats).toEqual(['png', 'mp4', 'md'])
    expect(EXPORT_WHAT.trace.formats).toEqual(['md'])
    expect(EXPORT_WHAT.factory.formats).toEqual(['md'])
    expect(EXPORT_WHAT.bottleneck.formats).toEqual(['md'])
    expect(isExportWhat('story')).toBe(true)
    expect(isExportWhat('bottleneck')).toBe(true)
    expect(isExportWhat('slides')).toBe(false)
    expect(isExportWhat(undefined)).toBe(false)
  })

  it('knows Markdown as a format, with its extension and its type', () => {
    expect(isExportFormat('md')).toBe(true)
    expect(EXPORT_FORMATS.md).toEqual({ name: 'Markdown', extension: 'md', mime: 'text/markdown' })
  })

  it('has Markdown in no list of the diagram\'s formats: not in the entry, not among the commands made for every format', () => {
    expect(EXPORT_WHAT.diagram.formats).toEqual(['png', 'jpeg', 'webp', 'svg', 'pdf', 'pptx', 'mp4', 'webm', 'gif', 'glb', 'json'])
    expect(exportsAs('diagram', 'md')).toBe(false)
    const commands = fileCommands().map((command) => command.id).filter((id) => id.startsWith('file.export.'))
    expect(commands).toHaveLength(11)
    expect(commands).not.toContain('file.export.md')
    expect(commands.sort()).toEqual(EXPORT_WHAT.diagram.formats.map((format) => `file.export.${format}`).sort())
    // Every other entry has it, and it is drawn from no stage.
    for (const what of ['story', 'results', 'trace', 'factory', 'bottleneck'] as const) expect(exportsAs(what, 'md')).toBe(true)
    expect(showsStage('md')).toBe(false)
  })

  it('says in a sentence why an entry is not exported in a format it does not have, and names the ones it has', () => {
    expect(notExportedAs('diagram', 'md')).toBe(
      'The diagram can be exported as PNG, JPEG, WebP, SVG, PDF, PowerPoint, MP4, WebM, GIF, GLB or JSON, not as Markdown. Markdown is for the story, the results, the trace, the factory as text and the bottleneck.',
    )
    expect(notExportedAs('story', 'svg')).toBe('The story can be exported as MP4, WebM, GIF, PowerPoint, PDF or Markdown, not as SVG.')
    expect(notExportedAs('results', 'pptx')).toBe('The results can be exported as PNG, MP4 or Markdown, not as PowerPoint.')
    expect(notExportedAs('trace', 'png')).toBe('The trace can be exported as Markdown, not as PNG.')
    expect(notExportedAs('factory', 'pdf')).toBe('The factory as text can be exported as Markdown, not as PDF.')
    expect(notExportedAs('bottleneck', 'png')).toBe('The bottleneck can be exported as Markdown, not as PNG.')
  })

  it('names a file after the scenario: the story plainly, the results, the trace and the bottleneck with what they are, the factory after the document', () => {
    const names = { diagram: 'Inside CI pipeline', document: 'Ticket to merged pull request', scenario: 'A late ticket' }
    expect(entryBaseName('story', names)).toBe('Inside CI pipeline - A late ticket')
    expect(entryBaseName('results', names)).toBe('Inside CI pipeline - A late ticket - results')
    expect(entryBaseName('trace', names)).toBe('Inside CI pipeline - A late ticket - trace')
    expect(entryBaseName('bottleneck', names)).toBe('Inside CI pipeline - A late ticket - bottleneck')
    expect(entryBaseName('factory', names)).toBe('Ticket to merged pull request')
    // A scenario named as the diagram is not said twice.
    expect(entryBaseName('results', { diagram: 'Month-end close', document: 'Month-end close', scenario: 'Month-end close' })).toBe('Month-end close - results')
  })

  it('keeps the word that says what a text is whole in a name too long for a file: the names before it give way, so the texts of one scenario stay files of their own', () => {
    // 70 characters of names: with " - results" exactly the 80 a file keeps, with " - bottleneck" three more.
    const names = { diagram: 'Ticket to merged pull request', document: 'x', scenario: 'A ticket becomes a merged pull request' }
    expect(exportFileName(entryBaseName('results', names), 'md')).toBe('Ticket to merged pull request - A ticket becomes a merged pull request - results.md')
    expect(exportFileName(entryBaseName('bottleneck', names), 'md')).toBe('Ticket to merged pull request - A ticket becomes a merged pull requ - bottleneck.md')
    // Longer still: each text keeps its word, where the cut once fell inside it and made two of them one file.
    const long = { diagram: 'Ticket to merged pull request, as the platform team runs it', document: 'x', scenario: 'Friday, late in the afternoon' }
    const files = (['results', 'trace', 'bottleneck'] as const).map((what) => exportFileName(entryBaseName(what, long), 'md'))
    expect(files).toEqual([
      // What a cut leaves at the end of the names (a comma, a space, the dash between two names) does not stay there.
      'Ticket to merged pull request, as the platform team runs it - Friday - results.md',
      'Ticket to merged pull request, as the platform team runs it - Friday, la - trace.md',
      'Ticket to merged pull request, as the platform team runs it - Frida - bottleneck.md',
    ])
    for (const file of files) expect(Array.from(file).length).toBeLessThanOrEqual(80 + '.md'.length)
    expect(new Set(files).size).toBe(3)
    // A name that fits is as it always was, to the character.
    expect(entryBaseName('trace', { diagram: 'Payments: v2/draft', document: 'x', scenario: '' })).toBe('Payments: v2/draft - trace')
  })

  it('says the range after the scenario in the name of a story that is a range of its steps, so that each range is a file of its own', () => {
    const names = { diagram: 'Agent platform 2027', document: 'Agent platform 2027', scenario: 'Month-end close' }
    expect(entryBaseName('story', names, [1, 8])).toBe('Agent platform 2027 - Month-end close, steps 1 to 8')
    expect(entryBaseName('story', names, [9, 12])).toBe('Agent platform 2027 - Month-end close, steps 9 to 12')
    // One stop alone is a step.
    expect(entryBaseName('story', names, [21, 21])).toBe('Agent platform 2027 - Month-end close, step 21')
    expect(stepsInWords([9, 12])).toBe('steps 9 to 12')
    expect(stepsInWords([21, 21])).toBe('step 21')
    // With no range the name is the one it always was.
    expect(entryBaseName('story', names)).toBe('Agent platform 2027 - Month-end close')
    expect(entryBaseName('story', names, null)).toBe('Agent platform 2027 - Month-end close')
    // A scenario named as the diagram is said once, and the range after it.
    expect(entryBaseName('story', { diagram: 'Month-end close', document: 'Month-end close', scenario: 'Month-end close' }, [9, 12])).toBe('Month-end close, steps 9 to 12')
    // Only a story is told in ranges: nothing else is ever named after one.
    expect(entryBaseName('results', names, [9, 12])).toBe('Agent platform 2027 - Month-end close - results')
    expect(entryBaseName('trace', names, [9, 12])).toBe('Agent platform 2027 - Month-end close - trace')
    expect(entryBaseName('factory', names, [9, 12])).toBe('Agent platform 2027')
  })

  it('names a movie\'s film after the diagram and the movie, and says "movie" once where the movie\'s name ends in the word', () => {
    const names = { diagram: 'AI software factory', document: 'AI software factory', scenario: 'Launch film' }
    expect(entryBaseName('movie', names)).toBe('AI software factory - Launch film - movie')
    expect(entryBaseName('movie', { ...names, scenario: 'A chat message becomes a release, movie' })).toBe('AI software factory - A chat message becomes a release, movie')
  })

  it('keeps the range whole in a name too long for a file: the names before it give way, never the range', () => {
    // A file keeps 80 characters of its name (`safeFileName`); these two names with the dash between them are 91.
    const names = { diagram: 'Ticket to merged pull request, as the platform team runs it', document: 'Ticket', scenario: 'Friday, late in the afternoon' }
    expect(`${names.diagram} - ${names.scenario}`).toHaveLength(91)
    const files = ([[1, 60], [61, 80]] as const).map((range) => exportFileName(entryBaseName('story', names, range), 'mp4'))
    expect(files[0]).toBe('Ticket to merged pull request, as the platform team runs it - Fri, steps 1 to 60.mp4')
    expect(files[1]).toBe('Ticket to merged pull request, as the platform team runs it - Fr, steps 61 to 80.mp4')
    for (const file of files) expect(Array.from(file)).toHaveLength(80 + '.mp4'.length)
    // Where the cut falls on the dash between the two names, the dash does not stay at the end.
    const dash = { diagram: 'x'.repeat(63), document: 'x', scenario: 'A late ticket' }
    expect(exportFileName(entryBaseName('story', dash, [61, 80]), 'gif')).toBe(`${'x'.repeat(63)}, steps 61 to 80.gif`)
    // Without a range such a name is cut where it always was.
    expect(exportFileName(entryBaseName('story', names), 'mp4')).toBe('Ticket to merged pull request, as the platform team runs it - Friday, late in th.mp4')
    // A name that cannot be a file's name is made one, with the range after it.
    expect(exportFileName(entryBaseName('story', { diagram: 'Payments: v2/draft', document: 'x', scenario: '' }, [2, 3]), 'gif')).toBe('Payments v2 draft, steps 2 to 3.gif')
    expect(exportFileName(entryBaseName('story', { diagram: '', document: 'x', scenario: '' }, [2, 3]), 'gif')).toBe('Untitled diagram, steps 2 to 3.gif')
  })
})

describe('exportDiagram, what it is asked to export', () => {
  const calls = (mock: unknown) => vi.mocked(mock as (...args: never[]) => unknown).mock.calls as unknown[][]
  const textOf = async (format: ExportFormat, what: ExportWhat, more: object = {}) => {
    const { blob, filename } = await exportDiagram(format, { what, ...more })
    return { filename, type: blob.type, text: await blob.text() }
  }
  /** Puts a part of the scenario in hand on the stage and answers its run once that is whole. */
  const stageHolds = async (part: 'lead' | 'load'): Promise<FactoryRun> => {
    useRun.getState().setPart(part)
    useRun.getState().rerun()
    await vi.waitFor(() => expect(useRun.getState().status).toBe('ready'), { timeout: 25_000, interval: 50 })
    const { run } = useRun.getState()
    if (!run) throw new Error('The stage holds no run')
    return run
  }
  /** A part of the scenario in hand as the engine works it out with nothing changed: a record of its own, never the stage's. */
  const workedOut = (part: 'lead' | 'load'): FactoryRun => engine.simulate(factoryGraph(), openScenario(), { part })
  /** Lays a record beside the run on the stage as a record in hand, which the run store leaves as it was given. */
  const layBeside = (record: FactoryRun): void => {
    const name = 'Kept before lunch'
    useRun.setState({ comparing: { what: 'run', name, summary: engine.summarize(record, name, '2026-03-02T10:00:00.000Z'), run: record } })
  }
  let doc: ArchDocument

  beforeEach(() => {
    const sample = loadSample('ticket-to-pull-request', CLASSIC_THEME)
    if (!sample) throw new Error('The example did not load')
    useUI.getState().setAppMode('factory')
    useUI.getState().setFactoryView('build')
    useDoc.getState().setDocument(sample)
    useUI.getState().setScenario(null)
    useRun.getState().setWhatIf(null)
    useRun.getState().follow(null)
    doc = useDoc.getState().doc
    vi.clearAllMocks()
    order.calls.length = 0
  })

  it('leaves the diagram exactly as it was when nothing is said, and when the diagram is said', async () => {
    const plain = await exportDiagram('json')
    const said = await exportDiagram('json', { what: 'diagram' })
    expect(said.filename).toBe(plain.filename)
    expect(await said.blob.text()).toBe(await plain.blob.text())
    expect(order.calls).toEqual([])
  })

  it('refuses Markdown of the diagram, a format an entry does not have and an entry it does not know, before anything is made', async () => {
    await expect(exportDiagram('md')).rejects.toThrow(notExportedAs('diagram', 'md'))
    await expect(exportDiagram('md', { what: 'diagram' })).rejects.toThrow(/not as Markdown/)
    await expect(exportDiagram('png', { what: 'trace' })).rejects.toThrow('The trace can be exported as Markdown, not as PNG.')
    await expect(exportDiagram('svg', { what: 'story' })).rejects.toThrow(/The story can be exported as MP4, WebM, GIF, PowerPoint, PDF or Markdown, not as SVG/)
    await expect(exportDiagram('gif', { what: 'results' })).rejects.toThrow(/The results can be exported as PNG, MP4 or Markdown, not as GIF/)
    await expect(exportDiagram('md', { what: 'slides' as ExportWhat })).rejects.toThrow(/"slides" is not something Superglass can export. "what" is one of diagram, story, results, trace, factory, bottleneck or movie/)
    await expect(exportDiagram('png', { what: 'bottleneck' })).rejects.toThrow('The bottleneck can be exported as Markdown, not as PNG.')
    expect(order.calls).toEqual([])
    expect(calls(storyScript)).toHaveLength(0)
  })

  it('does not give a quick export Markdown: it says why and starts nothing', async () => {
    const before = useUI.getState().toasts.length
    await quickExport('md')
    expect(useUI.getState().toasts.slice(before).map((toast) => toast.message)).toEqual([notExportedAs('diagram', 'md')])
    expect(useExportRun.getState().phase).toBe('idle')
    expect(useUI.getState().dialog).not.toBe('export')
  })

  it('records the story as a clip that tells it: the recorder is asked for the story, and for the stops of a range', async () => {
    for (const format of ['mp4', 'webm', 'gif'] as const) {
      vi.clearAllMocks()
      const { filename } = await exportDiagram(format, { what: 'story', width: 640, height: 360 })
      expect(calls(recordVideo)).toHaveLength(1)
      expect(calls(recordVideo)[0][0]).toMatchObject({ format, width: 640, height: 360, motion: { playback: 'story' } })
      expect((calls(recordVideo)[0][0] as { motion: object }).motion).not.toHaveProperty('steps')
      expect(filename).toBe(`${withScenarioName(doc.name, openScenario().name)}.${format}`)
    }
    // The story puts itself on the stage inside the recorder: nothing is staged here, and no run is left out of it.
    expect(calls(stageFor)).toHaveLength(0)
    vi.clearAllMocks()
    await exportDiagram('mp4', { what: 'story', steps: [3, 7], run: false, motion: { orbit: 90, playback: 'time', speed: 4 } })
    expect((calls(recordVideo)[0][0] as { motion: object; run?: boolean }).motion).toEqual({ orbit: 90, speed: 4, playback: 'story', steps: [3, 7] })
    expect(calls(recordVideo)[0][0]).not.toHaveProperty('run')
    // A range that is not one is not passed on.
    vi.clearAllMocks()
    await exportDiagram('mp4', { what: 'story', steps: ['a', 2] as unknown as [number, number] })
    expect((calls(recordVideo)[0][0] as { motion: object }).motion).toEqual({ playback: 'story' })
  })

  it('makes the story\'s slides from the board: the lead\'s run from the engine, a picture for each frame, then the builder', async () => {
    const controller = new AbortController()
    const progress: Array<[number, string | undefined]> = []
    const deck = await exportDiagram('pptx', { what: 'story', signal: controller.signal }, (fraction, message) => progress.push([fraction, message]))
    // The board: made once, from the lead of the scenario in hand as the engine works it out, with the beats of its reader.
    expect(calls(buildStoryboard)).toHaveLength(1)
    const [boardDoc, , run, reader, beats] = calls(buildStoryboard)[0] as [ArchDocument, unknown, FactoryRun, RunReader, readonly Beat[]]
    expect(boardDoc).toBe(doc)
    expect(run.part).toBe('lead')
    expect(run.scenario.id).toBe(openScenario().id)
    expect(beats).toEqual(reader.beats())
    expect(beats.length).toBeGreaterThan(3)
    // The pictures are of that board, and can be stopped; the deck is built from the board and its pictures.
    const board = vi.mocked(buildStoryboard).mock.results[0].value as Storyboard
    expect(calls(captureStory)[0][0]).toBe(board)
    expect(calls(captureStory)[0][1]).toEqual({ signal: controller.signal })
    const [built, pictures, opts] = calls(buildStoryPptx)[0] as [Storyboard, Array<{ frame: number }>, object]
    expect(built).toBe(board)
    expect(pictures.map((picture) => picture.frame)).toEqual(board.frames.map((_, index) => index))
    expect(opts).toEqual({ background: doc.settings.background })
    expect(calls(buildStoryPdf)).toHaveLength(0)
    expect(deck.blob.type).toBe(EXPORT_FORMATS.pptx.mime)
    expect(deck.filename).toBe(`${withScenarioName(doc.name, openScenario().name)}.pptx`)
    // What the pictures say of their progress is passed on, between the start and the building.
    expect(progress.map(([, message]) => message)).toEqual(['Getting ready', 'Working out the story', 'Step 1 of 2', 'Building the slides', 'Done'])
    expect(progress.map(([fraction]) => fraction)).toEqual([0, 0.02, 0.45, 0.9, 1])
    // As a PDF: the same, by the other builder.
    vi.clearAllMocks()
    const pages = await exportDiagram('pdf', { what: 'story' })
    expect(calls(buildStoryPdf)).toHaveLength(1)
    expect(calls(buildStoryPptx)).toHaveLength(0)
    expect(pages.blob.type).toBe(EXPORT_FORMATS.pdf.mime)
    expect(pages.filename).toMatch(/\.pdf$/)
    expect(calls(stageFor)).toHaveLength(0)
    expect(calls(recordVideo)).toHaveLength(0)
  })

  it('hands the builder of the story\'s slides the font that was asked for', async () => {
    await exportDiagram('pptx', { what: 'story', fontFace: 'Calibri' })
    expect(calls(buildStoryPptx)[0][2]).toEqual({ background: doc.settings.background, fontFace: 'Calibri' })
  })

  it('writes the story as text with no stage: the board, then its script, as Markdown', async () => {
    const story = await textOf('md', 'story')
    expect(story.filename).toBe(`${withScenarioName(doc.name, openScenario().name)}.md`)
    expect(story.type).toBe('text/markdown;charset=utf-8')
    expect(story.text).toBe(vi.mocked(storyScript).mock.results[0].value)
    expect(story.text.startsWith(`# ${openScenario().name}\n1. Step 1\n2. Step 2`)).toBe(true)
    expect(order.calls).toEqual([])
    expect(calls(captureStory)).toHaveLength(0)
    // The text is what `exportText` says, which a command that copies it can call.
    expect(exportText('story')).toBe(story.text)
  })

  it('keeps the stops of a range in slides and in text, between the title and the end', async () => {
    const whole = storyBoard()
    const part = storyBoard([2, 3])
    expect(part.frames.map((frame) => `${frame.kind} ${frame.number ?? ''}`.trim())).toEqual(['title', 'step 2', 'step 3', 'end'])
    expect(whole.frames.length).toBeGreaterThan(part.frames.length)
    vi.clearAllMocks()
    await exportDiagram('pptx', { what: 'story', steps: [2, 3] })
    expect((calls(captureStory)[0][0] as Storyboard).frames.map((frame) => frame.number)).toEqual([null, 2, 3, null])
    expect((await textOf('md', 'story', { steps: [2, 2] })).text).toBe(`# ${openScenario().name}\n2. Step 2\n`)
  })

  it('names the file of a range of a story after the range as well, in every format the story has, and names nothing else after one', async () => {
    const named = withScenarioName(doc.name, openScenario().name)
    const names = { diagram: doc.name, document: doc.name, scenario: openScenario().name }
    for (const format of EXPORT_WHAT.story.formats) {
      const whole = await exportDiagram(format, { what: 'story' })
      const part = await exportDiagram(format, { what: 'story', steps: [2, 3] })
      const stop = await exportDiagram(format, { what: 'story', steps: [4, 4] })
      // With no range the name is the one it always was; a range comes after the scenario, one stop as a step.
      expect(whole.filename).toBe(`${named}.${format}`)
      expect(part.filename).toBe(exportFileName(entryBaseName('story', names, [2, 3]), format))
      expect(part.filename.endsWith(`, steps 2 to 3.${format}`)).toBe(true)
      expect(part.filename.startsWith(named.slice(0, 50))).toBe(true)
      expect(stop.filename.endsWith(`, step 4.${format}`)).toBe(true)
      expect(new Set([whole.filename, part.filename, stop.filename]).size).toBe(3)
    }
    // The range is named as it is taken (whole numbers), and not at all where what was given is no range.
    vi.clearAllMocks()
    expect((await exportDiagram('mp4', { what: 'story', steps: [2.7, 3.2] })).filename.endsWith(', steps 2 to 3.mp4')).toBe(true)
    expect((calls(recordVideo)[0][0] as { motion: object }).motion).toEqual({ playback: 'story', steps: [2, 3] })
    expect((await exportDiagram('mp4', { what: 'story', steps: ['a', 2] as unknown as [number, number] })).filename).toBe(`${named}.mp4`)
    // The results and the trace are never of a range of steps, and neither is a clip of the diagram.
    expect((await exportDiagram('md', { what: 'results', steps: [2, 3] })).filename).toBe(`${named} - results.md`)
    expect((await exportDiagram('md', { what: 'trace', steps: [2, 3] })).filename).toBe(`${named} - trace.md`)
    expect((await exportDiagram('md', { what: 'factory', steps: [2, 3] })).filename).toBe(`${doc.name}.md`)
    expect((await exportDiagram('mp4', { steps: [2, 3] })).filename).toBe(`${named}.mp4`)
  })

  it('gives the clip of a range the very name the dialog said before it was made', async () => {
    // Thirty stops of a sentence each: more than a GIF's minute, so the dialog offers it a range at a time.
    const story: StoryFacts = { steps: 30, frames: 32, seconds: 0, captions: Array.from({ length: 30 }, () => 'The agent reads the ticket, plans the change and opens a pull request for it.'), title: 'A ticket on its way to a merged pull request.' }
    const context: ExportContext = {
      name: doc.name,
      documentName: doc.name,
      stage: { width: 1000, height: 800 },
      viewMode: '3d',
      hasFlow: false,
      visibleLayers: doc.layers.length,
      canDive: false,
      reveal: false,
      outOfSight: 0,
      diagramsInside: 0,
      factory: { scenario: openScenario().name, motion: 'beats', playback: null, view: 'story', story },
    }
    const ranges = stepRanges('gif', story)
    expect(ranges.length).toBeGreaterThan(1)
    const names: string[] = []
    for (const range of ranges) {
      const chosen: ExportSettings = { ...structuredClone(DEFAULT_SETTINGS), what: 'story', format: 'gif', steps: range }
      const said = outputFileName(chosen, context)
      vi.clearAllMocks()
      const { filename } = await exportDiagram('gif', exportOptions(chosen, context))
      // What the recorder was asked for is the range, and the file is named as the dialog said it would be.
      expect((calls(recordVideo)[0][0] as { motion: object }).motion).toEqual({ playback: 'story', steps: range })
      expect(filename).toBe(said)
      expect(filename.endsWith(`, ${stepsInWords(range)}.gif`)).toBe(true)
      names.push(filename)
    }
    expect(new Set(names).size).toBe(ranges.length)
    // The whole story as slides: no range asked, none said, none in the name.
    const deck: ExportSettings = { ...structuredClone(DEFAULT_SETTINGS), what: 'story', format: 'pptx', steps: ranges[1] }
    expect((await exportDiagram('pptx', exportOptions(deck, context))).filename).toBe(outputFileName(deck, context))
    expect(outputFileName(deck, context)).toBe(`${withScenarioName(doc.name, openScenario().name)}.pptx`)
  })

  it('makes the board from the very record the stage has of the lead: the same id, as drawn and with the what-if that is on the stage', async () => {
    const whatIf = openScenario().whatIfs?.[0]
    if (!whatIf) throw new Error('The example has no what-if')
    const onStage = async (): Promise<FactoryRun> => {
      useRun.getState().setPart('lead')
      useRun.getState().rerun()
      await vi.waitFor(() => expect(useRun.getState().status).toBe('ready'), { timeout: 25_000, interval: 50 })
      const run = useRun.getState().run
      if (!run) throw new Error('No run on the stage')
      return run
    }
    // As drawn.
    const drawn = await onStage()
    vi.clearAllMocks()
    storyBoard()
    const plain = calls(buildStoryboard)[0][2] as FactoryRun
    expect(plain.part).toBe('lead')
    expect(plain.whatIf).toBeUndefined()
    expect(plain.id).toBe(drawn.id)
    // With a what-if: said by its id, as the stage says it, so the engine lays the changes in and the scenario is as written.
    useRun.getState().setWhatIf(whatIf.id)
    expect(useRun.getState().whatIf).toBe(whatIf.id)
    const tried = await onStage()
    expect(tried.whatIf).toEqual({ id: whatIf.id, name: whatIf.name })
    vi.clearAllMocks()
    storyBoard()
    const run = calls(buildStoryboard)[0][2] as FactoryRun
    expect(run.part).toBe('lead')
    expect(run.whatIf).toEqual({ id: whatIf.id, name: whatIf.name })
    expect(run.id).toBe(tried.id)
    expect(run.id).not.toBe(drawn.id)
    expect(run.scenario.changes).toEqual(openScenario().changes ?? [])
  })

  it('takes a picture of the results on the stage Simulate sets, and puts the stage back, also when the picture fails', async () => {
    const picture = await exportDiagram('png', { what: 'results', width: 800, height: 450, run: false })
    expect(order.calls).toEqual(['stage results', 'picture', 'back results'])
    expect(calls(captureImage)[0][0]).toMatchObject({ format: 'png', width: 800, height: 450 })
    // The results are the run: it is not left out of their picture, whatever was asked.
    expect((calls(captureImage)[0][0] as { run?: boolean }).run).toBeUndefined()
    expect(picture.filename).toBe(`${withScenarioName(doc.name, openScenario().name)} - results.png`)
    order.calls.length = 0
    vi.mocked(captureImage).mockRejectedValueOnce(new Error('The stage is not ready yet.'))
    await expect(exportDiagram('png', { what: 'results' })).rejects.toThrow('The stage is not ready yet.')
    expect(order.calls).toEqual(['stage results', 'back results'])
  })

  it('records the results as the run played in time, on the stage Simulate sets, and puts the stage back', async () => {
    const clip = await exportDiagram('mp4', { what: 'results', fps: 24, motion: { playback: 'steps', speed: 2 } })
    expect(order.calls).toEqual(['stage results', 'record', 'back results'])
    expect(calls(recordVideo)[0][0]).toMatchObject({ format: 'mp4', fps: 24, motion: { playback: 'time', speed: 2 } })
    expect(clip.filename).toBe(`${withScenarioName(doc.name, openScenario().name)} - results.mp4`)
  })

  it('writes the results as text of the load: from the engine while the stage has another run, of the stage when it has the load', async () => {
    // Build plays the lead: the load is worked out here.
    const results = await textOf('md', 'results')
    expect(results).toEqual({ filename: `${withScenarioName(doc.name, openScenario().name)} - results.md`, type: 'text/markdown;charset=utf-8', text: RESULTS_FILE })
    const [run, graph, reader, opts] = calls(resultsText)[0] as [FactoryRun, FactoryGraph, RunReader, { was: unknown; whatIf: unknown; doc: unknown; constraint?: unknown }]
    expect(run.part).toBe('load')
    expect(run.scenario.id).toBe(openScenario().id)
    expect(run).not.toBe(useRun.getState().run)
    // With the bottleneck of that load, as the runtime reads one, so that the list has the findings about it too
    // (ai-factory-toc.md, T6.2).
    const constraint = constraintOf(run, graph, reader, verdict(run, graph, reader))
    expect(opts).toEqual({ was: null, whatIf: null, doc, constraint })
    expect(order.calls).toEqual([])
    // Simulate has the load on the stage: that run is the one written of, once it is whole.
    useRun.getState().setPart('load')
    useRun.getState().rerun()
    await vi.waitFor(() => expect(useRun.getState().status).toBe('ready'), { timeout: 25_000, interval: 50 })
    vi.clearAllMocks()
    await textOf('md', 'results')
    expect(calls(resultsText)[0][0]).toBe(useRun.getState().run)
  })

  it('hands the results\' writer no bottleneck of a scenario that sends one piece of work: none is read from one piece of work (T4.3)', async () => {
    const sample = loadSample('agent-platform-2027', CLASSIC_THEME)
    if (!sample) throw new Error('The example did not load')
    useDoc.getState().setDocument(sample)
    const one = (useDoc.getState().doc.factory?.scenarios ?? []).find((scenario) => scenario.name === 'An approval that waits over a weekend')
    if (!one) throw new Error('The example has no such scenario')
    useUI.getState().setScenario(one.id)
    useRun.getState().setWhatIf(null)
    vi.clearAllMocks()
    await textOf('md', 'results')
    expect(calls(resultsText)[0][3]).toEqual({ was: null, whatIf: null, doc: useDoc.getState().doc })
  })

  it('compares the results of a what-if with the same load without it', async () => {
    const whatIf = openScenario().whatIfs?.[0]
    if (!whatIf) throw new Error('The example has no what-if')
    useRun.getState().setWhatIf(whatIf.id)
    vi.clearAllMocks()
    await textOf('md', 'results')
    const [run, , , opts] = calls(resultsText)[0] as [FactoryRun, unknown, unknown, { was: FactoryRun | null; whatIf: unknown }]
    expect(run.whatIf?.id).toBe(whatIf.id)
    expect(opts.whatIf).toBe(whatIf)
    expect(opts.was?.part).toBe('load')
    expect(opts.was?.whatIf).toBeUndefined()
    expect(opts.was?.scenario.id).toBe(openScenario().id)
  })

  it('compares the results of the load on the stage with the record the stage keeps beside its run, and asks the engine for no run', async () => {
    const staged = await stageHolds('load')
    const record = workedOut('load')
    layBeside(record)
    vi.clearAllMocks()
    const asked = vi.spyOn(engine, 'simulate')
    try {
      expect(useRun.getState().comparing?.run).toBe(record)
      expect(exportText('results')).toBe(RESULTS_FILE)
      expect(asked).toHaveBeenCalledTimes(0)
      expect(calls(resultsText)).toHaveLength(1)
      const [run, , , opts] = calls(resultsText)[0] as [FactoryRun, unknown, unknown, { was: unknown; whatIf: unknown }]
      expect(run).toBe(staged)
      expect(run.part).toBe('load')
      // The very record, not one that equals it.
      expect(opts.was).toBe(record)
      expect(opts.whatIf).toBeNull()
    } finally {
      asked.mockRestore()
      useRun.setState({ comparing: null })
    }
  })

  it('reads no record that stands beside a run of the other part: the results of the load are worked out and compared with nothing', async () => {
    // The lead on the stage with a record of the lead beside it: the state a person can meet.
    const staged = await stageHolds('lead')
    const record = workedOut('lead')
    layBeside(record)
    vi.clearAllMocks()
    const asked = vi.spyOn(engine, 'simulate')
    try {
      expect(useRun.getState().comparing?.run).toBe(record)
      exportText('results')
      expect(useRun.getState().run).toBe(staged)
      expect(useRun.getState().comparing?.run).toBe(record)
      expect(calls(resultsText)).toHaveLength(1)
      const [run, , , opts] = calls(resultsText)[0] as [FactoryRun, unknown, unknown, { was: unknown }]
      expect(run.part).toBe('load')
      expect(run).not.toBe(staged)
      expect(asked).toHaveBeenCalled()
      expect(opts.was).toBeNull()
    } finally {
      asked.mockRestore()
      useRun.setState({ comparing: null })
    }
  })

  it('writes the trace of the piece of work in hand, else of all work, from the run on the stage', async () => {
    // The load on the stage, as Observe has it after Simulate: several pieces of work, none in hand.
    useRun.getState().setPart('load')
    useRun.getState().rerun()
    await vi.waitFor(() => expect(useRun.getState().status).toBe('ready'), { timeout: 25_000, interval: 50 })
    const all = await textOf('md', 'trace')
    expect(all).toEqual({ filename: `${withScenarioName(doc.name, openScenario().name)} - trace.md`, type: 'text/markdown;charset=utf-8', text: TRACE_FILE })
    expect(calls(traceText)[0][0]).toBe(useRun.getState().run)
    expect(calls(traceText)[0][3]).toBeNull()
    const work = (calls(traceText)[0][2] as RunReader).cases()
    expect(work.length).toBeGreaterThan(1)
    // The one that is followed is in hand.
    useRun.getState().follow(work[1].case)
    vi.clearAllMocks()
    await textOf('md', 'trace')
    expect(calls(traceText)[0][3]).toBe(work[1].case)
    // A piece of work that is not in the run is not in hand: all work.
    useRun.setState({ followCase: 987654 })
    vi.clearAllMocks()
    await textOf('md', 'trace')
    expect(calls(traceText)[0][3]).toBeNull()
    useRun.getState().follow(null)
  })

  it('takes the only piece of work of a run as the one in hand: the trace of the lead from Build and Story', async () => {
    useRun.getState().setPart('lead')
    useRun.getState().rerun()
    await vi.waitFor(() => expect(useRun.getState().status).toBe('ready'), { timeout: 25_000, interval: 50 })
    await textOf('md', 'trace')
    const [run, , reader, inHand] = calls(traceText)[0] as [FactoryRun, unknown, RunReader, number | null]
    expect(run).toBe(useRun.getState().run)
    expect(reader.cases()).toHaveLength(1)
    expect(inHand).toBe(reader.cases()[0].case)
  })

  it('writes the trace with no run on the stage: of the part the stage would play, worked out here', async () => {
    useRun.getState().setPart('lead')
    useRun.setState({ run: null, status: 'none' })
    await textOf('md', 'trace')
    const [run] = calls(traceText)[0] as [FactoryRun]
    expect(run.part).toBe('lead')
    expect(run.scenario.id).toBe(openScenario().id)
    expect(order.calls).toEqual([])
  })

  it('writes the bottleneck as text of the load, by its one writer: from the engine while the stage has another run, of the stage when it has the load (ai-factory-toc.md, T8.2)', async () => {
    // Build plays the lead: the load is worked out here, and its verdict is the one Simulate says of that run.
    const text = await textOf('md', 'bottleneck')
    // The two names and the word are 83 characters, three more than a file keeps: the names give way, never the word.
    expect(`${withScenarioName(doc.name, openScenario().name)} - bottleneck`).toBe('Ticket to merged pull request - A ticket becomes a merged pull request - bottleneck')
    expect(text).toEqual({ filename: 'Ticket to merged pull request - A ticket becomes a merged pull requ - bottleneck.md', type: 'text/markdown;charset=utf-8', text: BOTTLENECK_FILE })
    expect(calls(bottleneckDocument)).toHaveLength(1)
    const [run, graph, reader, said, opts] = calls(bottleneckDocument)[0] as [FactoryRun, FactoryGraph, RunReader, unknown, { doc: unknown; scenario: unknown; trials: unknown }]
    expect(run.part).toBe('load')
    expect(run.scenario.id).toBe(openScenario().id)
    expect(run).not.toBe(useRun.getState().run)
    expect(said).toEqual(verdict(run, graph, reader, null))
    expect(opts).toEqual({ doc, scenario: openScenario(), trials: [] })
    expect(order.calls).toEqual([])
    // The load on the stage, as Bottleneck and Simulate have it: that run is the one written of, once it is whole.
    useRun.getState().setPart('load')
    useRun.getState().rerun()
    await vi.waitFor(() => expect(useRun.getState().status).toBe('ready'), { timeout: 25_000, interval: 50 })
    vi.clearAllMocks()
    await textOf('md', 'bottleneck')
    expect(calls(bottleneckDocument)[0][0]).toBe(useRun.getState().run)
  })

  it('hands the bottleneck\'s writer what was tried: the rows the dock lists of the runtime\'s trail of this load', async () => {
    const trail = [{ whatIf: null, name: 'No what-if', ground: '', summary: {}, constraint: null }, { whatIf: 'w1', name: 'Six reviewers', ground: '', summary: {}, constraint: null }]
    useRun.setState({ tried: trail as never })
    try {
      await textOf('md', 'bottleneck')
      // With the drawing, and nothing of the view's store: a round before is then named by its changes in words.
      expect(calls(triedRows)).toEqual([[openScenario(), trail, undefined, factoryGraph()]])
      expect(calls(triedRows)[0][3]).toBe(calls(bottleneckDocument)[0][1])
      const opts = calls(bottleneckDocument)[0][4] as { trials: unknown }
      expect(opts.trials).toEqual([{ row: 'No what-if' }, { row: 'Six reviewers' }])
    } finally {
      useRun.setState({ tried: [] })
    }
  })

  it('writes the bottleneck of a what-if with the verdict Simulate\'s card says of it: compared with the same load without it', async () => {
    const whatIf = openScenario().whatIfs?.[0]
    if (!whatIf) throw new Error('The example has no what-if')
    useRun.getState().setWhatIf(whatIf.id)
    vi.clearAllMocks()
    await textOf('md', 'bottleneck')
    const [run, graph, reader, said] = calls(bottleneckDocument)[0] as [FactoryRun, FactoryGraph, RunReader, unknown]
    expect(run.whatIf?.id).toBe(whatIf.id)
    expect(run.part).toBe('load')
    const was = engine.simulate(graph, openScenario(), { part: 'load' })
    expect(was.whatIf).toBeUndefined()
    expect(said).toEqual(verdict(run, graph, reader, was))
  })

  it('writes the bottleneck of the load on the stage with the verdict of that run beside the record the stage keeps beside it, and asks the engine for no run', async () => {
    // An example whose load falls behind: the verdict reads the record beside a run only where both fell behind at one shape.
    const sample = loadSample('review-bottleneck', CLASSIC_THEME)
    if (!sample) throw new Error('The example did not load')
    useDoc.getState().setDocument(sample)
    useUI.getState().setScenario(null)
    useRun.getState().setWhatIf(null)
    const staged = await stageHolds('load')
    // The same load with nothing changed: an equal record, and another object than the run on the stage.
    const record = workedOut('load')
    expect(record).not.toBe(staged)
    const graph = factoryGraph()
    const reader = engine.readRun(staged, graph)
    const alone = verdict(staged, graph, reader, null)
    const beside = verdict(staged, graph, reader, record)
    expect(alone.kind).toBe('fallsBehind')
    expect(beside).not.toEqual(alone)
    layBeside(record)
    vi.clearAllMocks()
    const asked = vi.spyOn(engine, 'simulate')
    try {
      expect(useRun.getState().comparing?.run).toBe(record)
      expect(exportText('bottleneck')).toBe(BOTTLENECK_FILE)
      expect(asked).toHaveBeenCalledTimes(0)
      expect(calls(bottleneckDocument)).toHaveLength(1)
      const [run, , , said] = calls(bottleneckDocument)[0]
      expect(run).toBe(staged)
      expect(said).toEqual(beside)
    } finally {
      asked.mockRestore()
      useRun.setState({ comparing: null })
    }
  })

  it('hands the bottleneck\'s writer the two counts of a line that moved: who stood in line at the end of each run, at the shape work waited at for longest with the what-if', async () => {
    const sample = loadSample('review-bottleneck', CLASSIC_THEME)
    if (!sample) throw new Error('The example did not load')
    useDoc.getState().setDocument(sample)
    useUI.getState().setScenario(null)
    const whatIf = openScenario().whatIfs?.find((one) => one.name === 'Two agents at once')
    if (!whatIf) throw new Error('The example has no "Two agents at once"')
    // With no what-if there is nothing to set a line beside: the writer is handed none.
    useRun.getState().setWhatIf(null)
    await textOf('md', 'bottleneck')
    expect(calls(bottleneckDocument)[0][4]).not.toHaveProperty('lines')
    useRun.getState().setWhatIf(whatIf.id)
    vi.clearAllMocks()
    try {
      await textOf('md', 'bottleneck')
      const [run, graph, reader, , opts] = calls(bottleneckDocument)[0] as [FactoryRun, FactoryGraph, RunReader, unknown, { lines?: { now: number; was: number } }]
      expect(run.whatIf?.id).toBe(whatIf.id)
      const longest = run.totals.bottleneck
      if (longest === null) throw new Error('The run names no shape work waited at for longest')
      expect(graph.stations.get(longest)?.label).toBe('Coding agents')
      const was = engine.simulate(graph, openScenario(), { part: 'load' })
      expect(opts.lines).toEqual({ now: inLineAt(run, graph, reader, longest, run.ended), was: inLineAt(was, graph, engine.readRun(was, graph), longest, was.ended) })
      // The line there is longer with the what-if than without: the two counts the card ends its sentence with.
      expect(opts.lines?.now).toBeGreaterThan(opts.lines?.was ?? Infinity)
      expect(opts.lines?.was).toBeGreaterThan(0)
    } finally {
      useRun.getState().setWhatIf(null)
    }
  })

  it('writes the bottleneck of a scenario that sends one piece of work from its lead, as the Bottleneck view plays it, and hands no counts of a line with it (ai-factory-toc.md, T3.3 "No load")', async () => {
    const sample = loadSample('agent-platform-2027', CLASSIC_THEME)
    if (!sample) throw new Error('The example did not load')
    useDoc.getState().setDocument(sample)
    const one = (useDoc.getState().doc.factory?.scenarios ?? []).find((scenario) => scenario.name === 'An approval that waits over a weekend')
    if (!one) throw new Error('The example has no such scenario')
    useUI.getState().setScenario(one.id)
    useRun.getState().setWhatIf(null)
    vi.clearAllMocks()
    await textOf('md', 'bottleneck')
    const [run, graph, reader, said] = calls(bottleneckDocument)[0] as [FactoryRun, FactoryGraph, RunReader, unknown]
    expect(run.part).toBe('lead')
    expect(run.scenario.id).toBe(one.id)
    expect(reader.cases()).toHaveLength(1)
    expect(said).toEqual(verdict(run, graph, reader, null))
    // With its what-if: the lead with it, compared with the lead without it; a lead has no line that moved.
    const whatIf = openScenario().whatIfs?.[0]
    if (!whatIf) throw new Error('The scenario has no what-if')
    useRun.getState().setWhatIf(whatIf.id)
    vi.clearAllMocks()
    try {
      await textOf('md', 'bottleneck')
      const [tried, , triedReader, triedSaid, opts] = calls(bottleneckDocument)[0] as [FactoryRun, FactoryGraph, RunReader, unknown, object]
      expect(tried.part).toBe('lead')
      expect(tried.whatIf?.id).toBe(whatIf.id)
      const was = engine.simulate(graph, openScenario(), { part: 'lead' })
      expect(was.whatIf).toBeUndefined()
      expect(triedSaid).toEqual(verdict(tried, graph, triedReader, was))
      expect(opts).not.toHaveProperty('lines')
    } finally {
      useRun.getState().setWhatIf(null)
    }
  })

  it('writes the bottleneck in Basic too: text needs no stage', async () => {
    useUI.getState().setAppMode('basic')
    try {
      expect((await textOf('md', 'bottleneck')).text).toBe(BOTTLENECK_FILE)
    } finally {
      useUI.getState().setAppMode('factory')
    }
  })

  it('writes the factory as text from the document, named after it, in either interface', async () => {
    const factory = await textOf('md', 'factory')
    expect(factory).toEqual({ filename: `${doc.name}.md`, type: 'text/markdown;charset=utf-8', text: FACTORY_FILE })
    expect(calls(describeFactory)[0][0]).toBe(doc)
    // Text needs no stage, so Basic can have it too.
    useUI.getState().setAppMode('basic')
    try {
      expect((await textOf('md', 'factory')).text).toBe(FACTORY_FILE)
      expect((await textOf('md', 'story')).filename).toMatch(/\.md$/)
    } finally {
      useUI.getState().setAppMode('factory')
    }
  })

  it('leaves Basic\'s stage alone: what is shown on the AI factory\'s stage is refused there in a sentence', async () => {
    useUI.getState().setAppMode('basic')
    try {
      await expect(exportDiagram('mp4', { what: 'story' })).rejects.toThrow('The story is shown on the stage of the AI factory interface. Switch to AI factory and export there, or export as Markdown.')
      await expect(exportDiagram('pptx', { what: 'story' })).rejects.toThrow(/AI factory/)
      await expect(exportDiagram('png', { what: 'results' })).rejects.toThrow(/^The results are shown on the stage of the AI factory interface/)
      expect(order.calls).toEqual([])
      expect(calls(captureStory)).toHaveLength(0)
    } finally {
      useUI.getState().setAppMode('factory')
    }
  })

  it('waits for a picture that is still being taken before it stages anything: the stage is found at rest, and put back so', async () => {
    /** A capture that has the renderer until it is let go: the dialog's preview, when Export is pressed while it is drawn. */
    const pictureInFlight = () => {
      let letGo: () => void = () => undefined
      const over = withCaptureLock(() => new Promise<void>((resolve) => (letGo = resolve)))
      return { letGo: () => (letGo(), over) }
    }
    const aMoment = () => new Promise((resolve) => setTimeout(resolve, 30))
    // The results: nothing is staged while the picture is on its way, and everything is once it is over.
    const preview = pictureInFlight()
    const exported = exportDiagram('png', { what: 'results' })
    await aMoment()
    expect(calls(stageFor)).toHaveLength(0)
    expect(order.calls).toEqual([])
    await preview.letGo()
    await exported
    expect(order.calls).toEqual(['stage results', 'picture', 'back results'])
    // The same for a story's slides and its clip, which stage the story themselves.
    for (const [format, made] of [['pptx', captureStory], ['mp4', recordVideo]] as const) {
      vi.clearAllMocks()
      const held = pictureInFlight()
      const story = exportDiagram(format, { what: 'story' })
      await aMoment()
      expect(calls(made)).toHaveLength(0)
      await held.letGo()
      await story
      expect(calls(made)).toHaveLength(1)
    }
    // Text needs no stage and waits for none; nor does the diagram's own data.
    const held = pictureInFlight()
    expect((await textOf('md', 'factory')).text).toBe(FACTORY_FILE)
    expect((await textOf('md', 'story')).filename).toMatch(/\.md$/)
    expect((await exportDiagram('json')).filename).toMatch(/\.json$/)
    await held.letGo()
  })

  it('stops when it is cancelled: before anything is made, and between the pictures and the slides', async () => {
    const gone = new AbortController()
    gone.abort()
    await expect(exportDiagram('pptx', { what: 'story', signal: gone.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(calls(captureStory)).toHaveLength(0)
    const during = new AbortController()
    vi.mocked(captureStory).mockImplementationOnce(async () => {
      during.abort()
      return []
    })
    await expect(exportDiagram('pdf', { what: 'story', signal: during.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(calls(buildStoryPdf)).toHaveLength(0)
  })
})

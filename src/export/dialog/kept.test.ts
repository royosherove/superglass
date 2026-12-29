import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { EXPORT_WHAT } from '../index'
import { KEPT_FIELDS, keptChoices } from './kept'
import type { KeptChoices } from './kept'
import { DEFAULT_SETTINGS, MAX_CUSTOM_SIDE, MAX_DURATION, MAX_QUALITY, MIN_CUSTOM_SIDE, MIN_DURATION, MIN_QUALITY } from './settings'
import type { ExportSettings } from './settings'

/**
 * The choices of the export dialog as the browser keeps them: which settings are kept, the one reader of what
 * was kept, which takes each field only where the dialog could have laid it, and when they are read and written.
 */

const KEY = 'superglass.export'

const usual = (): KeptChoices => keptChoices(null)

/** Every kept setting at a value that is not its default, as the dialog can lay it. */
const CHANGED: KeptChoices = {
  what: 'story',
  format: 'pptx',
  lastFormat: { diagram: 'svg', story: 'pptx', movie: 'gif' },
  background: 'custom',
  backgroundColor: '#12ab9F',
  picture: { shape: 'custom', scale: 3, width: 640, height: 480, quality: 0.6, framing: 'fit' },
  drawing: { embedFont: false },
  pages: { includeView: true, perLayer: false, includeSubDiagrams: false, pageSize: 'a4' },
  video: { size: '4k', gifSize: 'small', duration: 12, fps: 60, gifFps: 10, turn: 90, flow: false, spread: true, dive: true },
  model: { sheets: true, labels: false, base: false },
  run: { hidden: true, record: 'still', stretch: 'playhead', speed: 2, clipName: true, pictureName: false },
  recording: { kind: 'gif', size: 'fullHd', pointer: true },
}

/** What was kept as the browser hands it back: through its text. */
const asKept = (value: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(value)) as Record<string, unknown>

/** The choices read from `CHANGED` with one field of one group kept as something else. */
const withField = (groupName: keyof KeptChoices, field: string, value: unknown): KeptChoices =>
  keptChoices({ ...CHANGED, [groupName]: { ...(CHANGED[groupName] as object), [field]: value } })

/** A text made from code points, so that no row types a hostile mark. */
const text = (...points: number[]): string => String.fromCodePoint(...points)
const QUOTE_AND_BRACKET = text(34, 62, 60, 115, 118, 103, 62)

describe('what the browser keeps of the export dialog', () => {
  it('is twelve settings: the entry, the format in hand and the last of each entry, the background and its colour, the options of each kind of format, and the kind, the size and the tick Pointer of the last film of a take', () => {
    expect([...KEPT_FIELDS].sort()).toEqual(['background', 'backgroundColor', 'drawing', 'format', 'lastFormat', 'model', 'pages', 'picture', 'recording', 'run', 'video', 'what'])
    expect(Object.keys(usual()).sort()).toEqual([...KEPT_FIELDS].sort())
  })

  it('reads every setting back as the dialog laid it', () => {
    for (const field of KEPT_FIELDS) expect(CHANGED[field], field).not.toEqual(DEFAULT_SETTINGS[field])
    expect(keptChoices(asKept(CHANGED))).toEqual(CHANGED)
  })

  it('reads the defaults where nothing was kept, or a list, or an object of other things', () => {
    const defaults = Object.fromEntries(KEPT_FIELDS.map((field) => [field, DEFAULT_SETTINGS[field]]))
    expect(usual()).toEqual(defaults)
    expect(keptChoices([] as unknown as Record<string, unknown>)).toEqual(defaults)
    expect(keptChoices({ other: 1, picture: 7, video: 'long', run: null, lastFormat: [] })).toEqual(defaults)
  })

  it('takes no ticks and no range of steps, however many were kept', () => {
    const ticks = Array.from({ length: 10_000 }, () => 'png')
    const read = keptChoices({ ...CHANGED, ticked: ticks, lastTicked: { diagram: ['png', 'png'] }, steps: [1, 2] })
    expect(read).toEqual(CHANGED)
  })
})

describe('a kept field that the dialog could not have laid is its default, and the fields beside it are still taken', () => {
  it.each([
    ['a word', 'red'],
    ['a hex of eight digits', '#12ab9f80'],
    ['a hex of three digits', '#1af'],
    ['a text with a quote and an angle bracket', `#12ab9f${QUOTE_AND_BRACKET}`],
    ['a text of 100,000 letters', `#${'a'.repeat(100_000)}`],
    ['a colour with a line after it', `#12ab9f${text(10)}`],
    ['a number', 0xffffff],
  ])('the colour kept as %s', (_, colour) => {
    expect(keptChoices({ ...CHANGED, backgroundColor: colour })).toEqual({ ...CHANGED, backgroundColor: DEFAULT_SETTINGS.backgroundColor })
  })

  it.each([0, -640, 1e9, Infinity, NaN, '640', 640.5, MIN_CUSTOM_SIDE - 1, MAX_CUSTOM_SIDE + 1, null])('a side of a custom picture kept as %s', (side) => {
    expect(withField('picture', 'width', side).picture).toEqual({ ...CHANGED.picture, width: DEFAULT_SETTINGS.picture.width })
    expect(withField('picture', 'height', side).picture).toEqual({ ...CHANGED.picture, height: DEFAULT_SETTINGS.picture.height })
  })

  it('a side at each of its bounds is taken', () => {
    expect(withField('picture', 'width', MIN_CUSTOM_SIDE).picture.width).toBe(MIN_CUSTOM_SIDE)
    expect(withField('picture', 'height', MAX_CUSTOM_SIDE).picture.height).toBe(MAX_CUSTOM_SIDE)
  })

  it.each([MIN_DURATION - 1, MAX_DURATION + 1, 1e9, -Infinity, '12'])('the length of a clip kept as %s', (duration) => {
    expect(withField('video', 'duration', duration).video).toEqual({ ...CHANGED.video, duration: DEFAULT_SETTINGS.video.duration })
  })

  it.each([0, 0.49, 1.01, 100, '0.6'])('the quality of a JPEG kept as %s', (quality) => {
    expect(withField('picture', 'quality', quality).picture).toEqual({ ...CHANGED.picture, quality: DEFAULT_SETTINGS.picture.quality })
  })

  it.each([2.5000001, 12.5, 29.999])('the length of a clip kept between two steps of its slider, as %s', (duration) => {
    expect(withField('video', 'duration', duration).video).toEqual({ ...CHANGED.video, duration: DEFAULT_SETTINGS.video.duration })
  })

  it.each([0.7777777, 0.6000001, 0.505])('the quality of a JPEG kept between two steps of its slider, as %s', (quality) => {
    expect(withField('picture', 'quality', quality).picture).toEqual({ ...CHANGED.picture, quality: DEFAULT_SETTINGS.picture.quality })
  })

  it('every whole second of the length and every hundredth of the quality between their bounds is taken', () => {
    for (let seconds = MIN_DURATION; seconds <= MAX_DURATION; seconds++) expect(withField('video', 'duration', seconds).video.duration).toBe(seconds)
    for (let percent = MIN_QUALITY * 100; percent <= MAX_QUALITY * 100; percent++) expect(withField('picture', 'quality', percent / 100).picture.quality).toBe(percent / 100)
    expect([MIN_QUALITY, MAX_QUALITY]).toEqual([0.5, 1])
  })

  it.each([
    ['picture', 'shape', 'round'],
    ['picture', 'scale', 5],
    ['picture', 'framing', 'all'],
    ['pages', 'pageSize', 'a3'],
    ['video', 'size', '8k'],
    ['video', 'gifSize', 'hd'],
    ['video', 'fps', 25],
    ['video', 'gifFps', 30],
    ['video', 'turn', 45],
    ['run', 'record', 'film'],
    ['run', 'stretch', 'half'],
    ['run', 'speed', 3],
    ['recording', 'kind', 'png'],
    ['recording', 'kind', 'apng'],
    ['recording', 'size', '4k'],
    ['recording', 'size', 1080],
    ['recording', 'hover', 'off'],
    ['recording', 'hover', 0],
    ['recording', 'hover', null],
    ['recording', 'pointer', 'on'],
    ['recording', 'pointer', 1],
    ['recording', 'pointer', null],
    ['recording', 'canvasTools', 'on'],
    ['recording', 'canvasTools', 1],
    ['recording', 'canvasTools', null],
    ['recording', 'labels', 'on'],
    ['recording', 'labels', 1],
    ['recording', 'labels', null],
  ] as const)('%s.%s kept as a word or a number that its list does not have', (groupName, field, value) => {
    expect(withField(groupName, field, value)).toEqual({ ...CHANGED, [groupName]: { ...CHANGED[groupName], [field]: DEFAULT_SETTINGS[groupName][field as never] } })
  })

  it('recording.hover kept as a switch that is off is read with the rest of the group, and is no key of it where nothing was kept', () => {
    expect(withField('recording', 'hover', false)).toEqual({ ...CHANGED, recording: { ...CHANGED.recording, hover: false } })
    expect(Object.keys(keptChoices(null).recording)).toEqual(['kind', 'size'])
  })

  it.each(['canvasTools', 'labels'] as const)('recording.%s kept as a switch that is on is read with the rest of the group', (tick) => {
    expect(withField('recording', tick, true)).toEqual({ ...CHANGED, recording: { ...CHANGED.recording, [tick]: true } })
  })

  it.each([
    ['drawing', 'embedFont', null],
    ['pages', 'perLayer', 'true'],
    ['pages', 'includeView', 1],
    ['video', 'flow', 'yes'],
    ['video', 'dive', 0],
    ['model', 'sheets', 'shown'],
    ['model', 'labels', null],
    ['run', 'hidden', 1],
    ['run', 'clipName', 'always'],
  ] as const)('the switch %s.%s kept as something that is no switch', (groupName, field, value) => {
    expect(withField(groupName, field, value)).toEqual({ ...CHANGED, [groupName]: { ...CHANGED[groupName], [field]: DEFAULT_SETTINGS[groupName][field as never] } })
  })

  it('a switch that may be unset is taken unset', () => {
    expect(withField('video', 'turn', null).video.turn).toBeNull()
    expect(withField('pages', 'includeView', null).pages.includeView).toBeNull()
    expect(withField('run', 'pictureName', null).run.pictureName).toBeNull()
  })

  it('an entry or a format that is none, and a background that the list does not have', () => {
    expect(keptChoices({ ...CHANGED, what: 'everything' })).toEqual({ ...CHANGED, what: DEFAULT_SETTINGS.what })
    expect(keptChoices({ ...CHANGED, format: 'exe' })).toEqual({ ...CHANGED, format: DEFAULT_SETTINGS.format })
    expect(keptChoices({ ...CHANGED, background: 'black' })).toEqual({ ...CHANGED, background: DEFAULT_SETTINGS.background })
  })

  it('a last format is taken only for an entry that has it', () => {
    const read = keptChoices({ ...CHANGED, lastFormat: { diagram: 'md', story: 'gif', trace: 'png', results: 'exe', movie: 7, everything: 'png' } })
    expect(read.lastFormat).toEqual({ story: 'gif' })
    for (const [what, format] of Object.entries(read.lastFormat)) expect(EXPORT_WHAT[what as keyof typeof EXPORT_WHAT].formats).toContain(format)
  })

  it('a name of the prototype chain is no field and no entry', () => {
    const kept = JSON.parse('{"__proto__":{"background":"white","what":"story"},"constructor":{"format":"svg"},"lastFormat":{"__proto__":{"diagram":"svg"},"toString":"png","constructor":"png"},"picture":{"__proto__":{"scale":4}}}') as Record<string, unknown>
    expect(keptChoices(kept)).toEqual(usual())
    expect(Object.keys(keptChoices(kept).lastFormat)).toEqual([])
  })
})

describe('when the choices are read and written', () => {
  /** The file as a page that loads with `kept` in the browser's memory has it. */
  async function pageWith(kept: string | null): Promise<typeof import('./kept')> {
    if (kept !== null) localStorage.setItem(KEY, kept)
    vi.resetModules()
    return import('./kept')
  }
  const settings = (patch: Partial<ExportSettings> = {}): ExportSettings => ({ ...DEFAULT_SETTINGS, ...patch })
  /** An opening that lays nothing of its own. */
  const asItIs = (): Partial<ExportSettings> => ({})
  /** What another tab of the browser keeps. */
  const otherTabKeeps = (kept: Partial<KeptChoices>) => localStorage.setItem(KEY, JSON.stringify(kept))
  const written = () => keptChoices(JSON.parse(localStorage.getItem(KEY) ?? 'null') as Record<string, unknown> | null)

  let memory: ReturnType<typeof memoryStorage>
  beforeEach(() => {
    memory = memoryStorage()
    vi.stubGlobal('localStorage', memory)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('opens with what the browser holds at that moment, at every opening, while the page chose nothing since', async () => {
    const page = await pageWith(JSON.stringify({ background: 'white' }))
    const first = page.atOpening(settings(), asItIs)
    expect(first).toEqual({ ...usual(), background: 'white' })

    otherTabKeeps({ background: 'transparent' })
    expect(page.atOpening(settings(first), asItIs)).toEqual({ ...usual(), background: 'transparent' })
  })

  it('opens with nothing of the browser where it holds nothing, and with the defaults where what it holds is no object of fields', async () => {
    expect((await pageWith(null)).atOpening(settings(), asItIs)).toEqual({})
    expect((await pageWith('{not json')).atOpening(settings(), asItIs)).toEqual({})
    expect((await pageWith('7')).atOpening(settings(), asItIs)).toEqual({})
    expect((await pageWith('[1,2]')).atOpening(settings(), asItIs)).toEqual(usual())
  })

  it('hands the opening the settings with what the browser holds, and lays what the opening answers over it', async () => {
    const page = await pageWith(JSON.stringify({ background: 'white' }))
    const open = vi.fn((): Partial<ExportSettings> => ({ what: 'story', ticked: ['gif'] }))
    expect(page.atOpening(settings({ steps: [1, 2] }), open)).toEqual({ ...usual(), background: 'white', what: 'story', ticked: ['gif'] })
    expect(open).toHaveBeenCalledWith(settings({ background: 'white', steps: [1, 2] }))
  })

  it('writes nothing before the dialog first opened, and nothing for what an opening itself lays', async () => {
    const page = await pageWith(null)
    const writes = vi.spyOn(memory, 'setItem')
    page.keepChoices(settings({ background: 'white' }))

    const opened = settings(page.atOpening(settings(), () => ({ what: 'story', format: 'mp4', lastFormat: { diagram: 'png' } })))
    page.keepChoices(opened)
    page.keepChoices({ ...opened, lastFormat: { ...opened.lastFormat }, ticked: ['png', 'svg'], steps: [1, 2] })
    expect(writes).not.toHaveBeenCalled()
  })

  it('writes the twelve settings and no other when a choice differs from what the browser holds, once', async () => {
    const page = await pageWith(null)
    const writes = vi.spyOn(memory, 'setItem')
    page.atOpening(settings(), asItIs)
    const chosen = settings({ background: 'white', ticked: ['png', 'svg'], lastTicked: { story: ['gif'] }, steps: [1, 2] })
    page.keepChoices(chosen)
    page.keepChoices({ ...chosen, picture: { ...chosen.picture }, ticked: ['png'] })

    expect(writes).toHaveBeenCalledTimes(1)
    expect(Object.keys(JSON.parse(localStorage.getItem(KEY) ?? 'null') as object).sort()).toEqual([...KEPT_FIELDS].sort())
    expect(written()).toEqual({ ...usual(), background: 'white' })
  })

  it('a choice that the browser refused stands at the next opening of the page, and is tried again', async () => {
    const page = await pageWith(JSON.stringify({ background: 'transparent' }))
    const opened = settings(page.atOpening(settings(), asItIs))
    const refused = vi.spyOn(memory, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    const chosen = { ...opened, background: 'white' as const }
    page.keepChoices(chosen)
    expect(page.atOpening(chosen, asItIs)).toEqual({})

    refused.mockRestore()
    page.keepChoices(chosen)
    expect(written().background).toBe('white')
  })
})

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExportFormat } from '../index'
import { FORMAT_GROUPS } from './formats'
import { OptionsPanel } from './OptionsPanel'
import { DEFAULT_SETTINGS } from './settings'
import type { ExportContext } from './settings'

/*
 * What the panel beside the list of formats holds under the chosen format, as the page's markup. What a window
 * paints of it is seen in the app.
 */

/** Basic, where the dialog exports the diagram alone. */
const BASIC: ExportContext = {
  name: 'Order flow',
  documentName: 'Order flow',
  stage: { width: 1000, height: 800 },
  viewMode: '3d',
  hasFlow: false,
  visibleLayers: 2,
  canDive: true,
  reveal: false,
  outOfSight: 0,
  diagramsInside: 0,
  factory: null,
}

/** The sentence the panel draws under a chosen format of the diagram; null where it draws no paragraph for one. */
function sentenceUnder(format: ExportFormat): string | null {
  const page = renderToStaticMarkup(<OptionsPanel settings={{ ...DEFAULT_SETTINGS, format }} context={BASIC} error={null} rests={undefined} unavailable={undefined} busy={false} />)
  const paragraph = /<p class="xd__lead">([^<]*)<\/p>/.exec(page)
  return paragraph ? paragraph[1] : null
}

/** What the panel says of layers that are hidden in this window: the count it carries and its sentence; null where it draws no such paragraph. */
function hiddenHereUnder(format: ExportFormat, hiddenHere: number): string | null {
  const page = renderToStaticMarkup(<OptionsPanel settings={{ ...DEFAULT_SETTINGS, format }} context={{ ...BASIC, hiddenHere }} error={null} rests={undefined} unavailable={undefined} busy={false} />)
  const paragraph = /<p class="xd__lead" data-hidden-here="(\d+)">([^<]*)<\/p>/.exec(page)
  return paragraph ? `${paragraph[1]}: ${paragraph[2]}` : null
}

/** What the panel says at its head for a format that cannot be made: the words of its alert and of its quiet line; null where it draws none. */
function saidAtTheHead(said: { error?: string; rests?: string; unavailable?: string }): { alert: string | null; quiet: string | null } {
  const page = renderToStaticMarkup(<OptionsPanel settings={{ ...DEFAULT_SETTINGS, format: 'gif' }} context={BASIC} error={said.error ?? null} rests={said.rests} unavailable={said.unavailable} busy={false} />)
  const alert = /<p class="xd__error" role="alert">.*?<span>([^<]*)<\/span><\/p>/.exec(page)
  const quiet = /<p class="xd__lead" data-unavailable="true">([^<]*)<\/p>/.exec(page)
  return { alert: alert ? alert[1] : null, quiet: quiet ? quiet[1] : null }
}

describe('the right-hand side of Export', () => {
  it('says that the layers hidden in this window are not in the picture, the clip or the file, also where the format has no sentence of its own', () => {
    expect(hiddenHereUnder('png', 1)).toBe('1: One layer hidden here is not in the picture.')
    expect(hiddenHereUnder('mp4', 2)).toBe('2: 2 layers hidden here are not in the clip.')
    expect(hiddenHereUnder('pdf', 1)).toBe('1: One layer hidden here is not in the file.')
  })

  it('says nothing of them for JSON, and nothing while no layer is hidden in this window', () => {
    expect([hiddenHereUnder('json', 2), hiddenHereUnder('png', 0)]).toEqual([null, null])
  })

  it('keeps the sentence of the format, and draws the other under it and over the preview', () => {
    const page = renderToStaticMarkup(<OptionsPanel settings={{ ...DEFAULT_SETTINGS, format: 'mp4' }} context={{ ...BASIC, hiddenHere: 1 }} error={null} rests={undefined} unavailable={undefined} busy={false} />)
    const [format, hidden, preview] = ['<p class="xd__lead">', 'data-hidden-here', 'xd__preview'].map((part) => page.indexOf(part))
    expect(format).toBeGreaterThan(-1)
    expect(hidden).toBeGreaterThan(format)
    expect(preview).toBeGreaterThan(hidden)
  })

  it('draws a sentence under the chosen format only where its row leaves something to say: no paragraph for JPEG, PDF and WebM', () => {
    const listed = FORMAT_GROUPS.flatMap((group) => group.formats).map((entry) => entry.id)
    const drawn = new Map(listed.map((format) => [format, sentenceUnder(format)]))
    expect(listed.filter((format) => drawn.get(format) === null)).toEqual(['jpeg', 'pdf', 'webm'])
    expect([...drawn.values()]).not.toContain('')
    expect(drawn.get('mp4')).toBe('It plays in PowerPoint, Keynote and chat apps, and on any phone.')
  })

  it('says why Export rests, and what went wrong with the last attempt, as an alert', () => {
    const reason = 'This browser cannot record GIF.'
    expect(saidAtTheHead({ rests: reason, unavailable: reason })).toEqual({ alert: reason, quiet: null })
    expect(saidAtTheHead({ rests: 'Tick a format to export.' })).toEqual({ alert: 'Tick a format to export.', quiet: null })
    expect(saidAtTheHead({ error: 'The clip could not be made.', unavailable: reason })).toEqual({ alert: 'The clip could not be made.', quiet: null })
  })

  it('says why the format in hand cannot be made as a quiet line, with no alert, while Export does not rest', () => {
    const reason = 'This browser cannot record GIF.'
    expect(saidAtTheHead({ unavailable: reason })).toEqual({ alert: null, quiet: reason })
    expect(saidAtTheHead({})).toEqual({ alert: null, quiet: null })
  })
})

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
  const page = renderToStaticMarkup(<OptionsPanel settings={{ ...DEFAULT_SETTINGS, format }} context={BASIC} error={null} unavailable={undefined} busy={false} />)
  const paragraph = /<p class="xd__lead">([^<]*)<\/p>/.exec(page)
  return paragraph ? paragraph[1] : null
}

describe('the right-hand side of Export', () => {
  it('draws a sentence under the chosen format only where its row leaves something to say: no paragraph for JPEG, PDF and WebM', () => {
    const listed = FORMAT_GROUPS.flatMap((group) => group.formats).map((entry) => entry.id)
    const drawn = new Map(listed.map((format) => [format, sentenceUnder(format)]))
    expect(listed.filter((format) => drawn.get(format) === null)).toEqual(['jpeg', 'pdf', 'webm'])
    expect([...drawn.values()]).not.toContain('')
    expect(drawn.get('mp4')).toBe('It plays in PowerPoint, Keynote and chat apps, and on any phone.')
  })
})

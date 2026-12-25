import { Color as ThreeColor } from 'three'
import { describe, expect, it } from 'vitest'
import { isHexColor } from '../model/colors'
import { createDocument } from '../model/defaults'
import { withCanvasRun } from '../model/fillRun'
import type { Color, DocSettings } from '../model/types'
import { backdropBands, backdropRun, backdropShows } from '../scene/stage/backdropBands'
import { inkBackground } from './capture'
import type { CaptureBackground } from './capture'
import { canvasRunForAFile } from './flat/runsOff'

/**
 * A picture of the stage of a drawing whose canvas runs: the backdrop is drawn exactly where a saved file of the
 * same canvas carries the run. Each way a picture is asked is taken through what the capture does with it: the
 * colour that it lends the drawing for its ink, and the colour, or none, that it lays on the scene.
 */

/** A light canvas: from mist into fog, with `#aabbcc` between them. And a dark one: from soot into slate. */
const MIST: Color = '#88aacc'
const FOG: Color = '#cccccc'
const SOOT: Color = '#102030'
const SLATE: Color = '#304050'

const PLAIN: DocSettings = createDocument('a canvas').settings
const light: DocSettings = withCanvasRun(PLAIN, { from: MIST, to: FOG, direction: 'right' })
const dark: DocSettings = withCanvasRun(PLAIN, { from: SOOT, to: SLATE })

/** The settings while a picture is taken, and what the scene then holds as its background: a colour as it is written, or none. */
function whileTaken(settings: DocSettings, asked: CaptureBackground): { lent: DocSettings; behind: string | null } {
  const page = inkBackground(asked, settings.background)
  const lent = page ? { ...settings, background: page } : settings
  return { lent, behind: asked === 'transparent' ? null : isHexColor(asked) ? asked.trim() : lent.background }
}

/** Whether the stage draws the backdrop in that picture. */
function drawnOnTheStage(lent: DocSettings, behind: string | null): boolean {
  const run = backdropRun(lent)
  const bands = run && backdropBands(run)
  return !!bands && backdropShows(behind === null ? null : new ThreeColor(behind), bands.middle)
}

describe('the backdrop in a picture of the stage', () => {
  it('stands on two canvases that run, one light and one dark', () => {
    expect([light.background, dark.background]).toEqual(['#aabbcc', '#203040'])
  })

  it.each<[string, DocSettings, CaptureBackground, boolean]>([
    ['the own background of a light canvas', light, 'document', true],
    ['the own background of a dark canvas', dark, 'document', true],
    ['see-through over a light canvas', light, 'transparent', false],
    ['see-through over a dark canvas', dark, 'transparent', false],
    ['another colour', light, '#fff4d6', false],
    ['another colour over a dark canvas', dark, '#203041', false],
    ['the very middle, asked as a colour', light, '#aabbcc', true],
    ['the very middle in three digits', light, '#abc', true],
    ['the very middle in capitals with a blank before it', light, ' #AABBCC', true],
    ['the very middle in three capitals', light, '#ABC', true],
    ['the very middle of a dark canvas', dark, '#203040', true],
  ])('%s: the stage draws the run exactly where a file carries it', (_what, settings, asked, runs) => {
    const { lent, behind } = whileTaken(settings, asked)
    expect(drawnOnTheStage(lent, behind)).toBe(runs)
    expect(canvasRunForAFile(lent, behind) !== undefined).toBe(runs)
  })

  it('a see-through picture of a light canvas lends no colour: the settings still say the run and the scene has no colour', () => {
    const { lent, behind } = whileTaken(light, 'transparent')
    expect(lent).toBe(light)
    expect(backdropRun(lent)).toBeDefined()
    expect(behind).toBeNull()
  })

  it('a canvas of one colour draws no backdrop however its picture is asked', () => {
    for (const asked of ['document', 'transparent', '#aabbcc']) {
      const { lent, behind } = whileTaken({ ...PLAIN, background: '#aabbcc' }, asked)
      expect(drawnOnTheStage(lent, behind)).toBe(false)
      expect(canvasRunForAFile(lent, behind)).toBeUndefined()
    }
  })
})

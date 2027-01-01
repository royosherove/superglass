import { describe, expect, it } from 'vitest'
import { EXPORT_FORMATS, isExportFormat } from '../server'
import type { ExportRequestOptions } from '../server'
import { optionsUnused } from '../server/optionsUnused'
import { NAMES_TO_THE_CAMERA } from '../src/api/titlesBehind'
import { createDocument } from '../src/model/defaults'
import { optionsInFlags } from './commands/output'

/** A sentence of the exporter as `export` prints it to a person who typed these after --option. */
const printed = (sentence: string, ...option: string[]): string => optionsInFlags(sentence, 'export', { values: { option }, positionals: [] })
const PROJECTION = '"options.projection" changed nothing: the flat view has none. Leave "options.mode" out for the 3D view.'
/** A mark that a shell reads for itself. */
const DOLLAR = String.fromCodePoint(36)

describe('an option in a sentence of the command line', () => {
  it('is named with the value that was typed behind --option, and by its flag where it was not typed so', () => {
    expect(printed(PROJECTION, 'projection=orthographic')).toBe('--option projection=orthographic changed nothing: the flat view has none. Leave --view out for the 3D view.')
    expect(printed(PROJECTION, 'projection=orthographic', 'mode=2d')).toContain('Leave --option mode=2d out')
    expect(printed(PROJECTION)).toMatch(/^--option projection changed nothing: /)
  })

  it('is all that was typed for it where its value has parts, and the last where one was typed twice', () => {
    expect(printed('"options.viewport" changed nothing.', 'viewport.width=1200', 'viewport.height=700')).toBe('--option viewport.width=1200 --option viewport.height=700 changed nothing.')
    expect(printed('"options.framing" changed nothing.', 'framing=fit', 'framing=view')).toBe('--option framing=view changed nothing.')
  })

  it('is named as the camera where it was typed so', () => {
    expect(printed('"options.view" changed nothing.', 'camera=top')).toBe('--option camera=top changed nothing.')
    expect(optionsInFlags('"options.view" changed nothing.', 'export', { values: { camera: 'top' }, positionals: [] })).toBe('--camera changed nothing.')
  })

  it('stands between marks where a shell would part it, and without its value where that is long or not for a shell', () => {
    expect(printed('"options.view" changed nothing.', 'view=Along the floor')).toBe('--option "view=Along the floor" changed nothing.')
    for (const title of [`${DOLLAR}HOME`, 'a'.repeat(400)]) expect(printed('"options.title" changed nothing.', `title=${title}`)).toBe('--option title changed nothing.')
  })

  it('turns the names to the camera as each command takes it, whatever was typed of them', () => {
    const shows = `${NAMES_TO_THE_CAMERA} shows it.`
    expect(optionsInFlags(shows, 'export')).toBe('--option labelMode=billboard shows it.')
    expect(printed(shows, 'labelMode=flat')).toBe('--option labelMode=billboard shows it.')
    expect(optionsInFlags(shows, 'screenshot')).toBe('--labels billboard shows it.')
  })

  it('says how a picture is taken in parts as each command takes it', () => {
    const inParts = 'Take the picture in parts ("options.shapes" or "options.layer").'
    expect(optionsInFlags(inParts, 'export')).toBe('Take the picture in parts (--option shapes=a,b or --layer ...).')
    expect(optionsInFlags(inParts, 'screenshot')).toBe('Take the picture in parts (--shapes ... or --layer ...).')
    const byShapes = 'Take the picture in parts ("options.shapes", some at a time).'
    for (const option of [[], ['shapes=oven,till']]) expect(optionsInFlags(byShapes, 'export', { values: { option }, positionals: [] })).toBe('Take the picture in parts (--option shapes=a,b, some at a time).')
    expect(optionsInFlags(byShapes, 'screenshot')).toBe('Take the picture in parts (--shapes ..., some at a time).')
  })

  it('is the flag that the command has for it, and its key behind --option where the command has none', () => {
    const inBoth = {
      ...{ scenario: '--scenario', part: '--part', whatIf: '--what-if', lens: '--lens', work: '--work', beat: '--beat', time: '--time', movie: '--movie', second: '--second' },
      ...{ view: '--camera', mode: '--view', width: '--width', height: '--height', scale: '--scale', background: '--background', theme: '--theme' },
      ...{ diagram: '--in', phase: '--phase', layer: '--layer', only: '--only', layersApart: '--layers-apart' },
    }
    const ofExport = { what: '--what', script: '--script', includeView: '--include-view', includeSubDiagrams: '--include-inside', perLayer: '--per-layer', duration: '--duration', fps: '--fps' }
    const ofScreenshot = { shapes: '--shapes', labelMode: '--labels' }
    const byKey = [
      ...['camera', 'labels', 'layerNames', 'sheets', 'base', 'slideTitles', 'take', 'hover', 'pointer', 'canvasTools', 'quality', 'padding', 'pageSize', 'embedFont', 'fontFace'],
      ...['title', 'framing', 'motion', 'viewport', 'projection', 'runNumbers', 'settle', 'timeout', 'steps', 'run', 'scenarioName', 'sheetsOfOneSize', 'layerIds'],
    ]
    const keys = [...Object.keys({ ...inBoth, ...ofExport, ...ofScreenshot }), ...byKey]
    expect(keys).toHaveLength(58)
    for (const [command, flags] of [['export', { ...inBoth, ...ofExport }], ['screenshot', { ...inBoth, ...ofScreenshot }]] as const) {
      const said = keys.map((key) => [key, optionsInFlags(`"options.${key}"`, command)])
      expect(said).toEqual(keys.map((key) => [key, (flags as Record<string, string>)[key] ?? `--option ${key}`]))
    }
  })

  it('is its key behind --option where no export has such an option, a long one cut short', () => {
    for (const command of ['export', 'screenshot']) {
      for (const key of ['glaze', 'constructor', 'toString']) expect(optionsInFlags(`"options.${key}" changed nothing.`, command)).toBe(`--option ${key} changed nothing.`)
      expect(optionsInFlags(`"options.${'g'.repeat(5000)}" changed nothing.`, command).length).toBeLessThan(200)
    }
  })

  it('is never named as the API has it, whatever changed nothing', () => {
    const asked = {
      ...{ mode: '2d', projection: 'orthographic', viewport: { width: 900 }, framing: 'view', labelMode: 'flat', layerNames: true, shapes: ['Oven'], theme: 'dark' },
      ...{ width: 800, height: 500, scale: 2, background: '#ffffff', quality: 0.5, fps: 12, duration: 3, motion: {}, padding: 4, embedFont: true, pageSize: 'a4' },
      ...{ perLayer: true, includeSubDiagrams: true, title: 'Bakery', slideTitles: false, fontFace: 'Calibri', sheets: true, labels: true, base: true },
    } as unknown as ExportRequestOptions
    for (const format of Object.keys(EXPORT_FORMATS).filter(isExportFormat)) {
      for (const more of [{}, { includeView: true }, { view: 'top' }]) {
        const said = optionsUnused({ ...asked, ...more }, 'diagram', format, createDocument('Bakery')).join(' ')
        expect(said).toContain('"options.')
        for (const command of ['export', 'screenshot']) expect(optionsInFlags(said, command)).not.toContain('options.')
      }
    }
  })
})

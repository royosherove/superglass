import { describe, expect, it } from 'vitest'
import { exportLines } from './server'
import type { WroteExport } from './server'

/** A file of three bytes that Node made of the diagram, and what a case says otherwise. */
const wrote = (over: Partial<WroteExport> & { said?: string; phase?: string } = {}): string[] => {
  const { said, phase, ...rest } = over
  return exportLines({ target: '/srv/yard/exports/kiln.svg', format: 'svg', kind: undefined, file: { bytes: new Uint8Array(3), renderer: 'node', said, phase }, handedBack: true, ofPhase: false, part: [], unused: [], ...rest })
}

const WROTE = 'Wrote /srv/yard/exports/kiln.svg (svg, 3 bytes, rendered in Node).'

describe('what the export tool says of the file it wrote', () => {
  it('says under the file where the camera of a picture stands', () => {
    const file = { bytes: new Uint8Array(3), renderer: 'browser', camera: 'Taken from the usual view.' } as const
    expect(exportLines({ target: '/srv/yard/kiln.png', format: 'png', kind: undefined, file, handedBack: false, ofPhase: false, part: [], unused: [] })).toEqual([expect.stringMatching(/^Wrote /), 'Taken from the usual view.'])
  })

  it('is one line for the diagram: where the file stands, how large it is and who made it', () => {
    expect(wrote()).toEqual([WROTE])
    expect(wrote({ kind: 'diagram', phase: 'Pilot' })).toEqual([WROTE])
    expect(exportLines({ target: '/srv/yard/kiln.png', format: 'png', kind: undefined, file: { bytes: new Uint8Array(3), renderer: 'browser' }, handedBack: false, ofPhase: false, part: [], unused: [] })).toEqual([
      'Wrote /srv/yard/kiln.png (png, 3 bytes, rendered by the app in headless Chromium).',
    ])
  })

  it('says what the server says of the file beside its options, and each sentence on an option once', () => {
    const DECK = '"options.view" changed nothing: the slides are flat.'
    expect(wrote({ kind: 'diagram', said: 'Two stored pictures are not here.' })).toEqual([WROTE, 'Two stored pictures are not here.'])
    expect(wrote({ said: `Two stored pictures are not here. ${DECK} The words are small.`, unused: [DECK] })).toEqual([WROTE, 'Two stored pictures are not here. The words are small.', DECK])
    expect(wrote({ said: DECK, unused: [DECK] })).toEqual([WROTE, DECK])
    expect(wrote({ said: 'The lead was worked out. The words are small.', part: ['The lead was worked out.'] })).toEqual([WROTE, 'The words are small.', 'The lead was worked out.'])
  })

  it('keeps one order: the line of the server, the phase, the part of the run, and last whose words the text holds', () => {
    expect(wrote({ kind: 'definition', said: 'It holds 4 stations.', ofPhase: true, phase: 'Pilot', part: ['The lead was worked out.'] })).toEqual([
      WROTE,
      'It holds 4 stations.',
      'This file is of the drawing as of “Pilot”.',
      'The lead was worked out.',
      expect.stringMatching(/^The text that follows is the definition file, /),
    ])
  })

  it('says whose words a text holds only where the text is handed back', () => {
    expect(wrote({ kind: 'document' })).toEqual([WROTE, expect.stringMatching(/^The text that follows is made from the drawing: /)])
    expect(wrote({ kind: 'document', handedBack: false })).toEqual([WROTE])
    expect(wrote({ kind: 'definition', handedBack: false })).toEqual([WROTE])
  })

  it('says which recording a film is of, and the part of a run where one was worked out', () => {
    expect(wrote({ kind: 'recording', said: 'The film is of the recording made last.', handedBack: false })).toEqual([WROTE, 'The film is of the recording made last.'])
    expect(wrote({ kind: 'results', part: ['The lead was worked out.'] })).toEqual([WROTE, 'The lead was worked out.'])
  })
})

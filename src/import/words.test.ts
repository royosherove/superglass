import { describe, expect, it } from 'vitest'
import { convertingBegins } from './firstWords'
import { leaveOut, leftOutOf } from './leftOut'
import type { Tally } from './leftOut'
import { FACTORY_LIMITS } from '../model/validate'
import { IMPORT_LIMITS } from './limits'
import type { Importer, Refused } from './result'
import { formatRow } from './testing/rows'
import { convertingSays, DRY_RUN_MADE_NOTHING, keptSays, leftOutLine, leftOutSaid, leftOutSays, neverReadKept, neverReadSays, notChangedSays, openedSays, readSays, refusedSays, storyLines, storyStepsOf, tookTooLongSays } from './words'

const MB = 1024 * 1024
/** Two formats of the test's own: one that is laid out, one that says its places and takes "an". */
const chart = formatRow('chart', { name: 'Chart', article: 'a', thing: 'graph', part: ['graph', 'graphs'], fileBytes: MB })
const easel = formatRow('easel', { name: 'Easel', article: 'an', thing: 'drawing', part: ['page', 'pages'], fileBytes: 32 * MB, counted: 'shapes and frames together' })

const one = { counts: { parts: 1, shapes: 41, connectors: 60 }, leftOut: [], laidOut: true }
const file = { name: 'plan.chart', bytes: 2000 }

describe('the one sentence of a file that was opened as a new diagram', () => {
  it('says a file of one part that was laid out, and one that says its places', () => {
    expect(openedSays(chart, 'plan.chart', one)).toBe('Opened “plan.chart” as a new diagram, laid out by Superglass in its own colours. The Chart file stays as it is.')
    expect(openedSays(easel, 'plan.easel', { ...one, laidOut: false })).toBe("Opened “plan.easel” as a new diagram, in Superglass's own colours. The Easel file stays as it is.")
  })

  it('says which part of how many was opened, in the words of the format, and how many were not', () => {
    expect(openedSays(easel, 'plan.easel', { ...one, counts: { ...one.counts, parts: 3 }, part: 2, laidOut: false })).toBe(
      "Opened page 2 of 3 of “plan.easel” as a new diagram, in Superglass's own colours. The other 2 pages were not opened. The Easel file stays as it is.",
    )
    expect(openedSays(chart, 'infra.chart', { ...one, counts: { ...one.counts, parts: 3 } })).toBe(
      'Opened graph 1 of 3 of “infra.chart” as a new diagram, laid out by Superglass in its own colours. The other 2 graphs were not opened. The Chart file stays as it is.',
    )
    expect(openedSays(chart, 'infra.chart', { ...one, counts: { ...one.counts, parts: 2 } })).toBe(
      'Opened graph 1 of 2 of “infra.chart” as a new diagram, laid out by Superglass in its own colours. The other graph was not opened. The Chart file stays as it is.',
    )
  })

  it('says what was left out as it is handed it, the largest count first, a kind of the reader in the reader\'s words', () => {
    const tally: Tally = new Map()
    leaveOut(tally, 'styles', 2)
    leaveOut(tally, 'members', 7)
    leaveOut(tally, 'otherShapes', 3)
    leaveOut(tally, 'icons')
    const importer: Pick<Importer, 'leftOut'> = { leftOut: { members: { one: '1 member of a class', several: (n) => `${n} members of classes` } } }
    expect(openedSays(chart, 'plan.chart', { ...one, leftOut: leftOutOf(tally) }, importer)).toBe(
      'Opened “plan.chart” as a new diagram, laid out by Superglass in its own colours. Left out: 7 members of classes; 3 other shapes, now plain boxes; styles of 2 shapes and labels; 1 icon, now a plain box. The Chart file stays as it is.',
    )
  })

  it('names the format where the name of the file shows nothing: with "a" and with "an"', () => {
    expect(openedSays(chart, ' ', one)).toMatch(/^Opened a Chart file as a new diagram/)
    expect(openedSays(easel, ' ', one)).toMatch(/^Opened an Easel file as a new diagram/)
  })
})

describe('one kind that was left out', () => {
  it('is said in the shared words of the eight shared kinds, of one thing and of several', () => {
    expect(['icons', 'pictures', 'otherShapes', 'styles', 'looseConnectors', 'links', 'merged', 'notRead'].map((kind) => leftOutSays({ kind, count: 1 }))).toEqual([
      '1 icon, now a plain box',
      '1 picture, now a plain box',
      '1 other shape, now a plain box',
      'styles of 1 shape or label',
      '1 connector that ends on no shape',
      'links and details of 1 shape',
      '1 layer or group, merged',
      '1 other thing that was not read',
    ])
    expect(leftOutSays({ kind: 'otherShapes', count: 1234 })).toBe('1,234 other shapes, now plain boxes')
  })

  it('is said in the words of a reader that says a shared kind its own way', () => {
    const importer: Pick<Importer, 'leftOut'> = { leftOut: { merged: { one: '1 subgraph, merged into the one around it', several: (n) => `${n} subgraphs, merged into the one around them` } } }
    expect(leftOutSays({ kind: 'merged', count: 2 }, importer)).toBe('2 subgraphs, merged into the one around them')
    expect(leftOutSays({ kind: 'icons', count: 2 }, importer)).toBe('2 icons, now plain boxes')
  })

  it('is said as other things that were not read where nobody has words for it, also a kind named as every object answers', () => {
    expect(leftOutSays({ kind: 'rows', count: 3 })).toBe('3 other things that were not read')
    expect(leftOutSays({ kind: 'constructor', count: 1 }, { leftOut: {} })).toBe('1 other thing that was not read')
  })

  it('has a line of its own in the answer of a command', () => {
    expect(leftOutLine({ kind: 'links', count: 4 })).toBe('Left out: links and details of 4 shapes.')
  })
})

/** Every shared refusal with the middle of its sentence, said of the format "a Chart graph". */
const WHY: ReadonlyArray<[refused: Refused, why: string]> = [
  [{ kind: 'tooMany', shapes: 4210, connectors: 9870, most: 1000 }, 'holds 4,210 shapes and zones together and 9,870 connectors, and 1,000 of either is the most that is opened'],
  [{ kind: 'tooMany', shapes: 4210, connectors: 12, most: 1000 }, 'holds 4,210 shapes and zones together, and 1,000 is the most that is opened'],
  [{ kind: 'tooMany', shapes: 12, connectors: 501, most: 500 }, 'holds 501 connectors, and 500 is the most that is opened'],
  [{ kind: 'tooDeep' }, 'holds more than 64 things inside one another, which is more than Superglass reads'],
  [{ kind: 'tooManyValues' }, 'holds more lists and objects than Superglass reads in one file (over 524,288)'],
  [{ kind: 'tooWide' }, 'would be wider than a drawing may be once it is laid out'],
  [{ kind: 'nothingDrawn' }, 'has nothing drawn on it that Superglass can open'],
  [{ kind: 'damaged' }, 'is a Chart graph, but the file is damaged or incomplete'],
  [{ kind: 'notThis' }, 'is not a Chart graph'],
]

describe('the one sentence of a file that its reader does not open', () => {
  it.each(WHY)('says the refusal %j in its three endings: where a file is opened, where a diagram is made of one, and where a drop keeps the file', (refused, why) => {
    expect(refusedSays(chart, file, refused, 'opened')).toBe(`“plan.chart” ${why}, so nothing was opened.`)
    expect(refusedSays(chart, file, refused, 'made')).toBe(`“plan.chart” ${why}, so nothing was made.`)
    expect(keptSays(chart, file.bytes, refused)).toBe(`It ${why}, so it was kept as a file.`)
  })

  it('says what to do instead after a colon, of a file that is no UTF-8 text', () => {
    const refused: Refused = { kind: 'notText' }
    expect(refusedSays(chart, file, refused, 'opened')).toBe('“plan.chart” is not UTF-8 text, so nothing was opened: save it as UTF-8 and open that.')
    expect(refusedSays(chart, file, refused, 'made')).toBe('“plan.chart” is not UTF-8 text, so nothing was made: save it as UTF-8 and open that.')
    expect(keptSays(chart, file.bytes, refused)).toBe('It is not UTF-8 text, so it was kept as a file: save it as UTF-8 and open that.')
  })

  it('says a file that is too large by the bound that it is over: the bound of the format, or the bytes that are parsed where the file is within that', () => {
    const refused: Refused = { kind: 'tooLarge' }
    expect(refusedSays(chart, { name: 'plan.chart', bytes: MB + 1 }, refused, 'opened')).toBe('“plan.chart” is too large to open as a diagram (over 1 MB), so nothing was opened.')
    expect(refusedSays(easel, { name: 'plan.easel', bytes: 32 * MB + 1 }, refused, 'made')).toBe('“plan.easel” is too large to open as a diagram (over 32 MB), so nothing was made.')
    expect(keptSays(easel, 20 * MB, refused)).toBe('It is too large to open as a diagram (over 8 MB), so it was kept as a file.')
    expect(IMPORT_LIMITS.jsonParsedBytes).toBe(8 * MB)
  })

  it('says the format with "an" and what one such file holds, and counts what the format counts', () => {
    expect(keptSays(easel, 2000, { kind: 'notThis' })).toBe('It is not an Easel drawing, so it was kept as a file.')
    expect(keptSays(easel, 2000, { kind: 'damaged' })).toBe('It is an Easel drawing, but the file is damaged or incomplete, so it was kept as a file.')
    expect(keptSays(easel, 2000, { kind: 'tooMany', shapes: 2000, connectors: 1, most: 1000 })).toBe('It holds 2,000 shapes and frames together, and 1,000 is the most that is opened, so it was kept as a file.')
  })

  it('says a refusal of the reader\'s own in the reader\'s words, with its advice after a colon', () => {
    const importer: Pick<Importer, 'refusals'> = {
      refusals: {
        sequence: { why: 'is a Chart sequence diagram, which Superglass does not open' },
        stencil: { why: 'is a set of stencils and holds no drawing', advice: 'open the drawing that uses it' },
      },
    }
    expect(keptSays(chart, 2000, { kind: 'own', key: 'sequence' }, importer)).toBe('It is a Chart sequence diagram, which Superglass does not open, so it was kept as a file.')
    expect(refusedSays(chart, file, { kind: 'own', key: 'stencil' }, 'opened', importer)).toBe('“plan.chart” is a set of stencils and holds no drawing, so nothing was opened: open the drawing that uses it.')
    expect(refusedSays(chart, file, { kind: 'own', key: 'stencil' }, 'made', importer)).toBe('“plan.chart” is a set of stencils and holds no drawing, so nothing was made: open the drawing that uses it.')
  })

  it('says the line of a fault behind what the fault is, where the reader names a whole number from 1 that is exact, and nothing of any other', () => {
    const importer: Pick<Importer, 'refusals'> = { refusals: { stencil: { why: 'is a set of stencils and holds no drawing', advice: 'open the drawing that uses it' } } }
    const said = (line: unknown): string => refusedSays(chart, file, { kind: 'own', key: 'stencil', line } as Refused, 'opened', importer)
    const none = '“plan.chart” is a set of stencils and holds no drawing, so nothing was opened: open the drawing that uses it.'
    expect(said(12)).toBe('“plan.chart” is a set of stencils and holds no drawing (line 12), so nothing was opened: open the drawing that uses it.')
    expect(said(1)).toContain('holds no drawing (line 1), so')
    expect(said(50_000)).toContain('holds no drawing (line 50,000), so')
    expect(keptSays(chart, 2000, { kind: 'own', key: 'stencil', line: 3 }, importer)).toBe('It is a set of stencils and holds no drawing (line 3), so it was kept as a file: open the drawing that uses it.')
    for (const line of [undefined, null, 0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, '12', {}, [12]]) expect(said(line), String(line)).toBe(none)
    // A key that the reader has no words for is said as before, with no line.
    expect(refusedSays(chart, file, { kind: 'own', key: 'other', line: 12 }, 'opened', importer)).toBe(refusedSays(chart, file, { kind: 'notThis' }, 'opened', importer))
  })

  it('says a key of its own that the reader lacks as a file that is not of the format: also a key that every object answers to', () => {
    const none = 'It is not a Chart graph, so it was kept as a file.'
    expect(keptSays(chart, 2000, { kind: 'own', key: 'sequence' })).toBe(none)
    expect(keptSays(chart, 2000, { kind: 'own', key: 'sequence' }, { refusals: {} })).toBe(none)
    expect(keptSays(chart, 2000, { kind: 'own', key: 'constructor' }, { refusals: {} })).toBe(none)
    expect(keptSays(chart, 2000, { kind: 'own', key: '__proto__' }, { refusals: {} })).toBe(none)
  })

  it('names no file where its name shows nothing', () => {
    expect(refusedSays(chart, { name: '', bytes: 1 }, { kind: 'notThis' }, 'opened')).toBe('This file is not a Chart graph, so nothing was opened.')
  })
})

describe('the sentence of a file that is told and never read', () => {
  const old = { why: 'is a drawing of an older Chart, which Superglass does not read', advice: 'save it in the newer form and open that' }

  it('ends as the sentence of a refusal does, in its three endings, with its advice after a colon', () => {
    expect(neverReadSays('plan.old', old, 'opened')).toBe('“plan.old” is a drawing of an older Chart, which Superglass does not read, so nothing was opened: save it in the newer form and open that.')
    expect(neverReadSays('plan.old', old, 'made')).toBe('“plan.old” is a drawing of an older Chart, which Superglass does not read, so nothing was made: save it in the newer form and open that.')
    expect(neverReadKept(old)).toBe('It is a drawing of an older Chart, which Superglass does not read, so it was kept as a file: save it in the newer form and open that.')
    expect(neverReadKept({ why: 'is a backup of a board' })).toBe('It is a backup of a board, so it was kept as a file.')
    expect(neverReadKept({ why: 'is a backup of a board' }, true)).toBe('This file is a backup of a board, so it was kept as a file.')
  })
})

describe('the words of the bar while a file is converted', () => {
  it('begin with the file alone, by a file that loads no reader, then count what was read, then say that the diagram is drawn', () => {
    expect(convertingBegins(chart, 'plan.chart')).toBe('Converting “plan.chart”')
    expect(convertingSays(chart, 'plan.chart')).toBe('Converting “plan.chart”')
    expect(convertingSays(chart, 'plan.chart', { shapes: 12, connectors: 3 })).toBe('Converting “plan.chart”: 12 shapes, 3 connectors')
    expect(convertingSays(chart, 'plan.chart', { shapes: 1, connectors: 0 })).toBe('Converting “plan.chart”: 1 shape')
    expect(convertingSays(chart, 'plan.chart', 'drawing')).toBe('Drawing the diagram of “plan.chart”')
    expect(convertingSays(easel, ' ', 'drawing')).toBe('Drawing the diagram of an Easel file')
  })
})

describe('the lines of a command about a file', () => {
  it('say what was read, in the words of the format for what a file holds', () => {
    expect(readSays(chart, 'plan.chart', one)).toBe('Read “plan.chart”: 1 graph, 41 shapes, 60 connectors.')
    expect(readSays(easel, 'plan.easel', { counts: { parts: 3, shapes: 1, connectors: 1 }, part: 2 })).toBe('Read page 2 of 3 of “plan.easel”: 1 shape, 1 connector. The other 2 pages were not read.')
    expect(readSays(chart, 'plan.chart', { counts: { parts: 2, shapes: 4, connectors: 0 } })).toBe('Read graph 1 of 2 of “plan.chart”: 4 shapes, 0 connectors. The other graph was not read.')
  })

  it('say that the file was not changed, and that a dry run made nothing', () => {
    expect(notChangedSays(chart, 'plan.chart')).toBe('“plan.chart” was not changed.')
    expect(notChangedSays(chart, '')).toBe('The Chart file was not changed.')
    expect(DRY_RUN_MADE_NOTHING).toBe('Nothing was made: --dry-run reads the file and writes nothing.')
  })
})

describe('what a reader hands that its type forbids', () => {
  it('says a refusal of a kind that no sentence knows as a file that is not of the format, in its three endings', () => {
    const melted = { kind: 'melted' } as unknown as Refused
    expect(refusedSays(chart, file, melted, 'opened')).toBe('“plan.chart” is not a Chart graph, so nothing was opened.')
    expect(refusedSays(chart, file, melted, 'made')).toBe('“plan.chart” is not a Chart graph, so nothing was made.')
    expect(keptSays(chart, file.bytes, melted)).toBe('It is not a Chart graph, so it was kept as a file.')
  })

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])('does not say a kind that was left out %s times', (count) => {
    const leftOut = [
      { kind: 'icons', count },
      { kind: 'links', count: 2 },
    ]
    expect(leftOutSaid(leftOut)).toEqual([leftOut[1]])
    expect(openedSays(chart, 'plan.chart', { ...one, leftOut })).toBe(
      'Opened “plan.chart” as a new diagram, laid out by Superglass in its own colours. Left out: links and details of 2 shapes. The Chart file stays as it is.',
    )
  })

  it.each([
    [1.5, 1.5],
    [0, 1],
    [Number.NaN, 2],
    [-3, Number.POSITIVE_INFINITY],
  ])('says a file of %s parts as a file of one, whatever part %s it is said to be', (parts, part) => {
    expect(openedSays(chart, 'plan.chart', { ...one, counts: { ...one.counts, parts }, part })).toBe(openedSays(chart, 'plan.chart', one))
    expect(readSays(chart, 'plan.chart', { counts: { ...one.counts, parts }, part })).toBe(readSays(chart, 'plan.chart', one))
  })

  it('holds a part within the parts of the file, and every count to a whole number from nought to the largest that is exact', () => {
    expect(openedSays(chart, 'plan.chart', { ...one, counts: { ...one.counts, parts: 3 }, part: 7.5 })).toContain('Opened graph 3 of 3 of “plan.chart”')
    expect(readSays(chart, 'plan.chart', { counts: { parts: 1, shapes: 2.9, connectors: Number.NaN } })).toBe('Read “plan.chart”: 1 graph, 2 shapes, 0 connectors.')
    const huge = refusedSays(chart, file, { kind: 'tooMany', shapes: Number.MAX_VALUE, connectors: Number.POSITIVE_INFINITY, most: 1000 }, 'opened')
    expect(huge).toBe('“plan.chart” holds 9,007,199,254,740,991 shapes and zones together and 9,007,199,254,740,991 connectors, and 1,000 of either is the most that is opened, so nothing was opened.')
  })
})

describe('the story that came with a file', () => {
  const told = (storySteps: number) => ({ ...one, storySteps })

  it('is said after the first sentence: how many steps it has, what walks them and where their words are read', () => {
    expect(openedSays(chart, 'plan.chart', told(3))).toBe(
      'Opened “plan.chart” as a new diagram, laid out by Superglass in its own colours. Its 3 steps are a story: press Play to walk them, and open Story to read their words. The Chart file stays as it is.',
    )
    expect(openedSays(chart, 'plan.chart', told(1))).toBe(
      'Opened “plan.chart” as a new diagram, laid out by Superglass in its own colours. Its 1 step is a story: press Play to walk it, and open Story to read its words. The Chart file stays as it is.',
    )
  })

  it('stands before the parts that were not opened and before what was left out', () => {
    expect(openedSays(chart, 'infra.chart', { ...told(14), counts: { ...one.counts, parts: 2 }, leftOut: [{ kind: 'icons', count: 1 }] })).toBe(
      'Opened graph 1 of 2 of “infra.chart” as a new diagram, laid out by Superglass in its own colours. Its 14 steps are a story: press Play to walk them, and open Story to read their words. The other graph was not opened. Left out: 1 icon, now a plain box. The Chart file stays as it is.',
    )
  })

  it('is one line of a command\'s answer, and no line where there is none', () => {
    expect(storyLines(3)).toEqual(['Its 3 steps are a story.'])
    expect(storyLines(1)).toEqual(['Its 1 step is a story.'])
    expect(storyLines(0)).toEqual([])
  })

  it.each([0, -3, 2.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, '3' as unknown as number])('is none where its count is no whole number above nought (%s): the sentence is that of a file without one', (storySteps) => {
    expect(storyStepsOf({ storySteps })).toBe(0)
    expect(openedSays(chart, 'plan.chart', told(storySteps))).toBe(openedSays(chart, 'plan.chart', one))
  })

  it('has no more steps than one scenario holds, and none where a reader says nothing of it', () => {
    expect(storyStepsOf({ storySteps: FACTORY_LIMITS.steps + 50 })).toBe(FACTORY_LIMITS.steps)
    expect(storyStepsOf({})).toBe(0)
    expect(openedSays(chart, 'plan.chart', told(9000))).toContain(' Its 400 steps are a story: ')
  })
})

describe('the sentence of a file whose reading did not end in time', () => {
  it('says the file and that nothing was opened, as the sentence of a refusal ends', () => {
    expect(tookTooLongSays('plan.chart', 'opened')).toBe('“plan.chart” took too long to read, so nothing was opened.')
    expect(tookTooLongSays('', 'made')).toBe('This file took too long to read, so nothing was made.')
  })
})

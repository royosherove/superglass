import { createFromOps } from '../../api/ops'
import type { ImportFormat } from '../format'
import type { NeverRead } from '../neverRead'
import type { Importer, Refused } from '../result'
import { formatRow } from './rows'

/** Every refusal that a reader can hand back, by the word that a chart of the tests writes after "refuse". */
export const CHART_REFUSALS: Readonly<Record<string, Refused>> = {
  tooLarge: { kind: 'tooLarge' },
  tooMany: { kind: 'tooMany', shapes: 4210, connectors: 9870, most: 1000 },
  tooDeep: { kind: 'tooDeep' },
  tooManyValues: { kind: 'tooManyValues' },
  tooWide: { kind: 'tooWide' },
  nothingDrawn: { kind: 'nothingDrawn' },
  damaged: { kind: 'damaged' },
  notText: { kind: 'notText' },
  notThis: { kind: 'notThis' },
  own: { kind: 'own', key: 'sequence' },
  ownWithNoWords: { kind: 'own', key: 'nobody' },
}

/**
 * The reader of a format of the tests' own, "Chart": a text whose first line is `chart`. Each line `box <label>`
 * is a shape; `refuse <word>` refuses the file; `three pages` says that the file holds three; `leaves out` leaves
 * two pictures and a row out; `story <count>` says that a story of so many steps came with the file, whatever the
 * count is.
 */
export const chartImporter: Importer = {
  async read(bytes, fileName) {
    const lines = new TextDecoder().decode(bytes).split('\n').slice(1)
    const refusal = lines.find((line) => line.startsWith('refuse '))
    if (refusal !== undefined) return { refused: CHART_REFUSALS[refusal.slice('refuse '.length)] }
    const labels = lines.filter((line) => line.startsWith('box ')).map((line) => line.slice('box '.length))
    const story = lines.find((line) => line.startsWith('story '))
    const { doc } = createFromOps(
      fileName.replace(/\.[^.]*$/, ''),
      labels.map((label) => ({ op: 'addShape', label })),
    )
    return {
      doc,
      counts: { parts: lines.includes('three pages') ? 3 : 1, shapes: labels.length, connectors: 0 },
      leftOut: lines.includes('leaves out') ? [{ kind: 'pictures', count: 2 }, { kind: 'rows', count: 1 }] : [],
      laidOut: true,
      ...(story === undefined ? {} : { storySteps: Number(story.slice('story '.length)) }),
    }
  },
  leftOut: { rows: { one: '1 row of a table', several: (n) => `${n} rows of a table` } },
  refusals: { sequence: { why: 'is a Chart sequence, which is not opened', advice: 'save it as a plain chart' } },
}

/** The most bytes of a chart: small, so that a row writes a file past it in a moment. */
export const CHART_BYTES = 2048

/** The row of "Chart": told by its first line, else by its ending, and read by `chartImporter`. */
export const chart: ImportFormat = formatRow('chart', { head: (text) => text.startsWith('chart\n'), fileBytes: CHART_BYTES, load: async () => ({ importer: chartImporter }) })

/** A chart of so many boxes, each under a label of its own. */
export const chartOf = (...lines: string[]): string => ['chart', ...lines].join('\n')

/** A file of the tests' own that is told by its name and never read. */
export const oldChart: NeverRead = { word: 'oldChart', name: (lowerName) => lowerName.endsWith('.cht'), endings: ['.cht'], why: 'is a chart of the old kind, which is not read', advice: 'save it as a .chart file and open that' }

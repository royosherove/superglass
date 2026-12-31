import { laidOut } from '../laid'
import { leaveOut, leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { soFar, teller } from '../progress'
import type { Importer } from '../result'
import { NAME } from '../../name.mjs'
import { CUT_SHORT } from './drawn'
import { D2_LIMITS } from './limits'
import { drawnFrom } from './read'
import { PAST_READING, PAST_SETTING } from './walk'

/**
 * The reader of a D2 file: the root board, as shapes, zones in one another and connectors, laid out here since
 * the file says no places. It is handed bytes and a name and nothing else: it opens no file that the text
 * imports and asks no address that the text names.
 */
export const importer: Importer = {
  async read(bytes, fileName, { progress, ...laidAs } = {}) {
    const tell = progress ? teller(progress, bytes.length) : undefined
    const read = await drawnFrom(bytes, tell)
    if ('refused' in read) return read
    const laid = laidOut(fileName, read.drawn, laidAs)
    if ('refused' in laid) return laid
    for (const { kind, count } of laid.leftOut) leaveOut(read.leftOut, kind, count)
    if (tell) await tell(bytes.length, soFar(read.counts.shapes, read.counts.connectors, IMPORT_LIMITS.laidOfEach), true)
    return { doc: laid.doc, counts: read.counts, leftOut: leftOutOf(read.leftOut), laidOut: true }
  },
  leftOut: {
    merged: { one: '1 container, merged into the one around it', several: (n) => `${n} containers, merged into the ones around them` },
    rows: { one: '1 row of a table or a class', several: (n) => `${n} rows of tables and classes` },
    [CUT_SHORT]: { one: 'the lines of 1 box, cut short', several: (n) => `the lines of ${n} boxes, cut short` },
    sequences: { one: '1 sequence diagram, drawn as plain shapes', several: (n) => `${n} sequence diagrams, drawn as plain shapes` },
    wildcards: { one: '1 entry with a wildcard', several: (n) => `${n} entries with wildcards` },
    imports: { one: '1 import of another file', several: (n) => `${n} imports of other files` },
    removed: { one: '1 shape or connector that the file takes away again', several: (n) => `${n} shapes and connectors that the file takes away again` },
  },
  refusals: {
    [PAST_READING]: { why: `names more keys or connections than ${NAME.display} reads in one file (over ${D2_LIMITS.named.toLocaleString('en-US')})` },
    [PAST_SETTING]: { why: `sets something on its connections more than ${D2_LIMITS.touched.toLocaleString('en-US')} times, which is more than ${NAME.display} reads in one file` },
  },
}

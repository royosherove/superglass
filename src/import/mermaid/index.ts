import { NAME } from '../../name.mjs'
import { laidOut } from '../laid'
import { leaveOut, leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { soFar, teller } from '../progress'
import type { Importer } from '../result'
import { sequenceOpened } from '../sequence/sequenceOpened'
import { BLOCKS_SAY } from './blockDiagram'
import { BOXES_SAY } from './boxLines'
import { BRANCHES_SAY } from './branches'
import { C4_SAYS } from './c4Diagram'
import { OTHER_KINDS } from './kinds'
import { drawnOf } from './read'
import { SANKEY_SAYS, sankeyOfFile } from './sankey'
import { MESSAGES_SAY } from './sequence'
import { SERVICES_SAY } from './services'
import { STATES_SAY } from './states'

/**
 * The reader of Mermaid files: a flowchart, a state diagram, an entity relationship diagram, a class diagram, an architecture diagram, a mind map, a block diagram, a sequence diagram and a C4 diagram become a diagram that is laid out here, in the app's own colours, and
 * a Sankey becomes a Sankey. It reads the bytes that it is handed and nothing else: it opens no file, asks no
 * address and runs nothing.
 */
export const importer: Importer = {
  async read(bytes, fileName, options) {
    const tell = options?.progress && teller(options.progress, bytes.length)
    const told = (shapes: number, connectors: number): ReturnType<typeof soFar> => soFar(shapes, connectors, IMPORT_LIMITS.laidOfEach)
    await tell?.(0, told(0, 0))
    const read = drawnOf(bytes)
    if ('refused' in read) return read
    if ('sankey' in read || 'sequence' in read) {
      const opened = 'sankey' in read ? sankeyOfFile(fileName, read.sankey) : sequenceOpened(fileName, read.sequence, read.tally, 'captions', options)
      if (!('refused' in opened)) await tell?.(bytes.length, told(opened.counts.shapes, opened.counts.connectors), true)
      return opened
    }
    const counts = { shapes: read.drawn.shapes.length + read.drawn.zones.length, connectors: read.drawn.connectors.length }
    await tell?.(bytes.length, told(counts.shapes, counts.connectors))
    const laid = laidOut(fileName, read.drawn, options)
    if ('refused' in laid) return laid
    for (const { kind, count } of laid.leftOut) leaveOut(read.tally, kind, count)
    await tell?.(bytes.length, told(counts.shapes, counts.connectors), true)
    return { doc: laid.doc, counts: { parts: 1, ...counts }, leftOut: leftOutOf(read.tally), laidOut: true }
  },
  leftOut: {
    merged: { one: '1 subgraph, merged into the one around it', several: (n) => `${n} subgraphs, merged into the one around them` },
    layoutHints: { one: '1 hint for the layout', several: (n) => `${n} hints for the layout` },
    notes: { one: '1 note', several: (n) => `${n} notes` },
    statesMerged: { one: '1 state that holds states, merged into the one around it', several: (n) => `${n} states that hold states, merged into the one around them` },
    inside: { one: '1 diagram inside the diagram, now a plain box', several: (n) => `${n} diagrams inside the diagram, now plain boxes` },
    ...BOXES_SAY.leftOut,
    ...SERVICES_SAY.leftOut,
    ...BRANCHES_SAY.leftOut,
    ...BLOCKS_SAY.leftOut,
    ...C4_SAYS.leftOut,
    ...MESSAGES_SAY.leftOut,
    ...SANKEY_SAYS.leftOut,
  },
  refusals: {
    ...Object.fromEntries(OTHER_KINDS.map(({ key, phrase, yet }) => [key, { why: `is ${phrase}, which ${NAME.display} does not open${yet ? ' yet' : ''}` }])),
    ...SANKEY_SAYS.refusals,
    ...STATES_SAY.refusals,
    ...BOXES_SAY.refusals,
    ...SERVICES_SAY.refusals,
    ...BRANCHES_SAY.refusals,
    ...BLOCKS_SAY.refusals,
    ...C4_SAYS.refusals,
    ...MESSAGES_SAY.refusals,
  },
}

import { factoryGraph, playhead, runReader, stagePicture, stageScope } from '../../factory'
import { runStandsAtStop } from '../../factory/breakStop'
import { shapeIn } from '../../model/neighbours'
import { useDoc } from '../../store/docStore'
import { useRunDebug } from '../../store/runDebug'
import { diagramInside } from '../inspector/diagramLinks'
import { graphAsDrawn } from '../lineCard/graphAsDrawn'
import { frameAtStop } from './rows'
import type { WatchFacts } from './rows'

/**
 * What the watch is made from at this moment (./rows.ts), each value from its maker: the stop, the run's reader
 * and the drawing's graph as the sentence of the stop asks them (they answer in every view of AI factory), and
 * the picture of the stop's diagram: the stage's own while the stage shows that diagram, else the reader's at the
 * playhead; in a telling in steps the reader's at the stop's own moment (the stage's is of the whole step). Null unless the run stands at a stop: a step later the watch has nothing to say.
 *
 * The graph names a shape as the stage draws it; with `names` 'file', for an agent that reads the drawing beside it, as the file does.
 */
export function stopFacts(names: 'drawn' | 'file' = 'drawn'): WatchFacts | null {
  const stop = useRunDebug.getState().stopped
  const reader = runReader()
  if (stop === null || reader === null || !runStandsAtStop()) return null
  const { doc } = useDoc.getState()
  const frame = stop.beat !== null ? frameAtStop(reader, stop) : stageScope() === stop.scope ? stagePicture() : reader.frameAt(playhead().cursor, { scope: stop.scope })
  const graph = names === 'drawn' ? graphAsDrawn(factoryGraph()) : factoryGraph()
  return { stop, reader, graph, frame, inside: diagramInside(doc, shapeIn(doc.nodes, stop.shape))?.name }
}

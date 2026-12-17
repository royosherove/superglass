import type { ID } from '../../model/types'
import type { Beat } from '../engine/types'

/**
 * A beat whose steps light shapes and connectors beside the work (`ScenarioStep.lights`, `Beat.lights`) holds
 * them among what it lights, so whatever lights a beat lights them too. The questions that tell them apart are
 * asked here.
 */

/** A connector that steps light counts only where the stage draws it whole: with an end that is not drawn it is a stub out of the other. */
const drawnWhole = (ends: readonly [ID, ID] | undefined, drawn: (id: ID) => boolean): boolean => ends !== undefined && drawn(ends[0]) && drawn(ends[1])

/** What the work of a beat touches, without what its steps light beside it: the lists of the beat itself where they light nothing more. */
export function workOf(beat: Beat): Pick<Beat, 'nodes' | 'edges'> {
  const { lights } = beat
  if (!lights) return beat
  return { nodes: beat.nodes.filter((id) => !lights.nodes.includes(id)), edges: beat.edges.filter((id) => !lights.edges.includes(id)) }
}

/**
 * The shapes a camera keeps in the picture for a beat, each once: those it lights and the two ends of each
 * connector its steps light, which are not lit by it. Of what the lights add, only what `drawn` says is on the
 * stage, a connector with both its ends: one with an end that is not drawn is not drawn itself. What the work
 * touches is held whatever it says. The list of the beat itself where its steps light nothing more.
 */
export function shapesHeld(beat: Beat, drawn: (id: ID) => boolean = () => true): readonly ID[] {
  const { lights } = beat
  if (!lights) return beat.nodes
  const ends = lights.ends.filter((pair) => drawnWhole(pair, drawn)).flat()
  return [...new Set([...workOf(beat).nodes, ...lights.nodes.filter(drawn), ...ends])]
}

/** The connectors the steps of a beat light beside the work, of those the stage draws whole: both ends of each are what `drawn` says is on the stage. */
export function lightsDrawn(beat: Beat, drawn: (id: ID) => boolean): readonly ID[] {
  const { lights } = beat
  return lights ? lights.edges.filter((_, index) => drawnWhole(lights.ends[index], drawn)) : []
}

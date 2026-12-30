import { artworkFor } from '../art/registry'
import type { LookOf } from '../look/palette'
import { isHexColor, parseHex, toHex } from '../model/colors'
import type { Color, DiagramContent, ID, NodeItem } from '../model/types'
import { legendOfId, legendTextBeside, legendTextOfColour, legendThingOf } from './legendIds'
import type { LegendThing } from './legendIds'

/**
 * The legends that the operation laid in a diagram and that stand: the zones, the ids of every shape of them and
 * the highest number of a zone. A shape that wears the id of a row counts only where it is what the operation lays
 * and holds nothing of its own: a sample of the kind art, a small picture of a shape with no name, a text of the kind text, none with a diagram inside.
 * A zone counts only where such a row of its id stands. What does not count is part of no legend, as a sample or a
 * text is whose zone is gone or is no zone any more; `changed` counts those that wear the id of a row of a legend
 * that stands. `rows` are the samples and the texts of each zone, without it.
 */
export function legendsStanding(content: DiagramContent): { rows: ID[][]; zones: NodeItem[]; shapes: ID[]; changed: number; highest: number } {
  const byZone = new Map<ID, ID[]>()
  const zonesOfChanged: ID[] = []
  let highest = 0
  const asLaid = (id: ID): boolean => {
    const { explodesTo, kind, label } = content.nodes[id]
    if (explodesTo !== undefined) return false
    // The small picture of a shape is of the kind of that shape.
    return legendThingOf(id) === 'shape' ? kind !== 'zone' && kind !== 'text' && label === '' : kind === (id.includes('-text-') ? 'text' : 'art')
  }
  for (const id of Object.keys(content.nodes)) {
    const legend = legendOfId(id)
    if (!legend || !Object.hasOwn(content.nodes, legend.zone) || content.nodes[legend.zone].kind !== 'zone') continue
    highest = Math.max(highest, legend.number)
    if (!byZone.has(legend.zone)) byZone.set(legend.zone, [])
    if (id === legend.zone) continue
    if (asLaid(id)) byZone.get(legend.zone)?.push(id)
    else zonesOfChanged.push(legend.zone)
  }
  const standing = new Map([...byZone].filter(([, rows]) => rows.length > 0))
  return {
    rows: [...standing.values()],
    zones: [...standing.keys()].map((zone) => content.nodes[zone]),
    shapes: [...standing].flatMap(([zone, rows]) => [zone, ...rows]),
    changed: zonesOfChanged.filter((zone) => standing.has(zone)).length,
    highest,
  }
}

/**
 * What the legend that stands in a diagram says of colours, in the order of its rows: each colour with the words
 * beside it as they stand, a person's own where they typed over them. A sample wears the colour, its new one where
 * the shapes were painted over; in a drawing that wears a look, the picture of the sample keeps the colour sent. A row whose words or whose sample is gone or is no longer what was laid says nothing; none where no legend
 * of colours stands.
 */
export function coloursStanding(content: DiagramContent, look: LookOf): { colour: Color; words: string }[] {
  const ofFirst = shapesOfFirst(content)
  return inRows([...ofFirst].filter((id) => id.includes('-colour-'))).flatMap((id) => {
    const text = legendTextOfColour(id)
    if (text === null || !ofFirst.has(text)) return []
    const sample = content.nodes[id]
    const colour = (look.palette && artworkFor(sample)?.bodyFill) || sample.style.fill
    return isHexColor(colour) ? [{ colour: toHex(parseHex(colour)), words: content.nodes[text].label }] : []
  })
}

/** What the legend that stands in a diagram shows of single things, in the order of its rows: the sample of each and the words beside it as they stand. */
export function legendThingsStanding(content: DiagramContent): { of: LegendThing; sample: NodeItem; words: string }[] {
  const ofFirst = shapesOfFirst(content)
  return inRows([...ofFirst].filter((id) => legendThingOf(id) !== null)).flatMap((id) => {
    const [of, text] = [legendThingOf(id), legendTextBeside(id)]
    return of !== null && ofFirst.has(text) ? [{ of, sample: content.nodes[id], words: content.nodes[text].label }] : []
  })
}

/** The shapes of the first legend that stands. */
function shapesOfFirst(content: DiagramContent): Set<ID> {
  const { zones, shapes } = legendsStanding(content)
  return new Set(shapes.filter((id) => legendOfId(id)?.zone === zones.at(0)?.id))
}

/** The ids of rows, from the top. */
function inRows(ids: readonly ID[]): ID[] {
  const rowOf = (id: ID): number => Number(id.slice(id.lastIndexOf('-') + 1))
  return ids.toSorted((a, b) => rowOf(a) - rowOf(b))
}

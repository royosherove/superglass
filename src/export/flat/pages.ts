import type { Color } from '../../model/types'
import { isolateLayer, nameOfLayer } from './build'
import { readableParts, typicalNameSize } from './parts'
import type { PageRoom } from './parts'
import { layerPages } from './sections'
import type { DiagramSection } from './sections'
import type { FlatDiagram } from './types'

/**
 * The pages (or slides) a diagram takes in a paged export, and the scale each is drawn at.
 *
 * A page has a fixed size, so the scale decides whether the names on it can be read. A diagram that can be
 * read on one page is on one page. A larger one is shown whole first, as the overview of how its parts lie
 * together, and then in parts ("part 1 of 3" …): all at one scale, so that a shape has one size throughout.
 * A diagram of a shape or two is not blown up to fill its page.
 */

/**
 * The smallest the names on a page may come out, in points. Below it a page cannot be read on a screen
 * without zooming in, nor on paper at all. A diagram is shown in parts until the size three quarters of its
 * names have at least (see `typicalNameSize`) reaches it.
 */
export const MIN_NAME_POINTS = 6

/**
 * The largest the usual names on a page come out, in points: the size of body text. A small diagram is drawn
 * at the scale that gives its names this size, in the middle of the page, not at whatever fills the page.
 */
export const MAX_NAME_POINTS = 14

/**
 * A diagram whose usual names come this close to the smallest size on one page stays on one page. Cutting it
 * up would buy a fifth of the size at the most, at the price of the whole picture; and a deck holds such
 * names at the smallest size where they are (`nameGrowth` in flat/pptxSlide.ts). The same goes for a shape or
 * two that the parts would leave on a page of their own: they stay with the part next to them when the two
 * together come this close.
 */
const WHOLE_TOLERANCE = 1.2

export interface PagePlan {
  flat: FlatDiagram
  title: string
  /** The layer's colour, on the page of a single layer. */
  chip?: Color
  /** The scale the diagram is drawn at, in page units per diagram unit: never more than fits the page. */
  scale: number
  /**
   * True when the usual names on this page can be read (within `WHOLE_TOLERANCE`): on such a page a deck holds
   * the few names that are set a little smaller at the smallest size too. False on an overview, and on a page
   * that could not be split far enough. A layer's page that is drawn as the page of the whole diagram is
   * (`planSection`) has that page's answer.
   */
  readable: boolean
  /** Set on the page that shows the whole of a diagram whose parts follow it. */
  overview?: true
}

function fitScale(flat: FlatDiagram, room: PageRoom): number {
  return Math.min(room.width / Math.max(1e-6, flat.bounds.width), room.height / Math.max(1e-6, flat.bounds.height))
}

/**
 * The pages of one diagram (or of one layer of it): one when it can be read on one, else the whole of it
 * followed by its parts. `room` is the area of a page a diagram is fitted into, and `pointsPerUnit` says how
 * many points one of the page's units is (72 for a deck measured in inches, 1 for a PDF). `whileWorking` is
 * asked before the diagram is fitted and by the parts as they are made (`readableParts`): what it throws ends the pages.
 */
export function planPages(flat: FlatDiagram, title: string, room: PageRoom, pointsPerUnit: number, chip?: Color, whileWorking?: () => void): PagePlan[] {
  whileWorking?.()
  const typical = typicalNameSize(flat) * pointsPerUnit
  const minScale = MIN_NAME_POINTS / typical
  const maxScale = MAX_NAME_POINTS / typical
  const tolerable = (minScale / WHOLE_TOLERANCE) * (1 - 1e-6)
  const page = (part: FlatDiagram, name: string, scale: number): PagePlan => ({ flat: part, title: name, ...(chip ? { chip } : {}), scale, readable: scale >= tolerable })

  const whole = fitScale(flat, room)
  if (whole >= tolerable) return [page(flat, title, Math.min(whole, maxScale))]
  const parts = readableParts(flat, room, minScale, WHOLE_TOLERANCE, whileWorking)
  // One part: the diagram framed on what it draws (a layer's page starts out in the frame of the whole diagram).
  if (parts.length === 1) return [page(parts[0], title, Math.min(fitScale(parts[0], room), maxScale))]
  // Every part at the scale of the one that has the least room, as long as that one can be read (a part that
  // took in a lone shape may be a little under the smallest size). None is made unreadable for one that is.
  const fits = parts.map((part) => fitScale(part, room))
  const least = Math.min(...fits)
  const common = Math.min(maxScale, least >= tolerable ? least : minScale)
  return [
    { ...page(flat, title, whole), overview: true },
    ...parts.map((part, index) => page(part, `${title} (part ${index + 1} of ${parts.length})`, Math.min(fits[index], common))),
  ]
}

/**
 * The pages of one diagram's section: the whole of it, then its layers from the top down.
 *
 * Where the whole diagram is one page, each layer is one page drawn as that page is: in its frame, at its
 * scale and with its `readable`, so that a shape stands on the page of its layer exactly where it stands on
 * the page of the whole diagram. Where the diagram is shown in parts, each layer is planned by itself.
 */
export function planSection(section: DiagramSection, perLayer: boolean, room: PageRoom, pointsPerUnit: number, flat: FlatDiagram = section.flat, whileWorking?: () => void): PagePlan[] {
  const { parent, title } = section
  const plans = planPages(flat, title, room, pointsPerUnit, undefined, whileWorking)
  const whole = plans.length === 1 ? plans[0] : null
  for (const layer of layerPages(flat, perLayer).reverse()) {
    const name = nameOfLayer(layer)
    const layerTitle = parent ? `${title}, ${name}` : name
    if (whole) {
      whileWorking?.()
      plans.push({ ...whole, flat: isolateLayer(whole.flat, layer.id), title: layerTitle, chip: layer.color })
    } else plans.push(...planPages(isolateLayer(flat, layer.id), layerTitle, room, pointsPerUnit, layer.color, whileWorking))
  }
  return plans
}

/**
 * The page "Back" leads to from a diagram's pages: the page of the diagram it was reached from that shows the
 * shape leading into it, large enough to read. That is the parent's first page unless the parent is shown in
 * parts, and then the part with that shape on it. Null for the first section, which has nowhere to go back to.
 */
export function backPage(
  section: DiagramSection,
  plans: ReadonlyMap<DiagramSection, readonly PagePlan[]>,
  starts: ReadonlyMap<DiagramSection, number>,
): number | null {
  const { parent } = section
  if (!parent) return null
  const leadsHere = (plan: PagePlan) => !plan.overview && plan.flat.layers.some((layer) => layer.shapes.some((shape) => shape.inside?.diagramId === section.diagramId))
  return (starts.get(parent) as number) + Math.max(0, (plans.get(parent) ?? []).findIndex(leadsHere))
}

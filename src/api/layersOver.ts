import { openLaidApart } from '../model/layersApart'
import type { ArchDocument, ID } from '../model/types'
import type { Finding, FindingKind } from './check'
import { checkSteps, layingSteps } from './checkBound'
import type { CheckSteps } from './checkBound'
import { showSome } from './fields'
import { opened } from './pictureNames'

/**
 * Shapes that stand one above another in 3D lie on one another in the flat view, and one such stack gives the check
 * dozens of findings. One setting lays the layers apart there and moves nothing. Which findings go with it is told
 * by a second look at the drawing laid apart, and never guessed from the layers: a connector that skips a layer may
 * cross a shape of that layer all the same.
 */

/** The operation that lays the layers apart, and as it is typed. */
export const LAY_APART = { op: 'setSettings', layersApart: true } as const
export const LAY_APART_TYPED = '{ "op": "setSettings", "layersApart": true }'

/** The kinds that layers over one another can give. */
const OF_LAYERS: ReadonlySet<FindingKind> = new Set<FindingKind>(['stacked', 'through', 'shared', 'label', 'words-over'])

/** The findings of a check that come from layers that lie over one another in the flat view. */
export interface LayersOver {
  /** How many are gone once the layers are laid apart. */
  gone: number
  /** True where the second look ended at the bound of the check: there may be more. */
  atLeast?: true
  /** How many the second look has that the check has not; absent for none. */
  others?: number
  /** The names of the layers that those findings are of, the top one first in each diagram. */
  layers: string[]
  /** What to send. */
  operation: typeof LAY_APART
}

/** What each finding says before it names a cure, kept for as long as the finding is. */
const facts = new WeakMap<Finding, string>()

/** A finding whose sentence is a fact and then a cure. */
export function withCure({ kind, ...of }: Omit<Finding, 'message'>, fact: string, cure: string): Finding {
  const made = { kind, message: `${fact} ${cure}`, ...of }
  facts.set(made, fact)
  return made
}

/** A finding whose sentence names another cure in the place of its own. */
export function saidWith(finding: Finding, cure: string): Finding {
  const fact = facts.get(finding) ?? finding.message
  const made = { ...finding, message: `${fact} ${cure}` }
  facts.set(made, fact)
  return made
}

/** What a finding was before its sentence named the layers. */
const found = new WeakMap<Finding, Finding>()

/** A finding that goes with the layers laid apart: its sentence names that in the place of its own cure. */
export function turnedToLayers(finding: Finding): Finding {
  const turned = saidWith(finding, 'Lay the layers apart ("layersApart"), or move a shape.')
  found.set(turned, finding)
  return turned
}

/** The finding as the check alone said it, for one that `turnedToLayers` made; undefined for every other. */
export const beforeTurned = (finding: Finding): Finding | undefined => found.get(finding)

/** What makes a finding the same one when the drawing is looked at again: a sentence measures and names what lies there, so of connectors and shapes it is the kind and those. */
const keyOf = ({ kind, connectors, shapes, message }: Finding): string => JSON.stringify([kind, connectors.length > 0 ? connectors : shapes.length > 0 ? shapes : message])

/** The names of the layers that some findings of one diagram are of, the top one first. */
function layersOf(view: ArchDocument, findings: readonly Finding[]): string[] {
  const shapes = findings.flatMap(({ shapes: named, connectors }) => [...named, ...connectors.flatMap((id) => [view.edges[id].source.nodeId, view.edges[id].target.nodeId])])
  const layers = new Set(shapes.map((id) => view.nodes[id].layerId))
  return view.layers.filter((layer) => layers.has(layer.id)).map((layer) => layer.name).reverse()
}

/**
 * Which of the findings of a drawing go when its layers are laid apart; null where that does not leave fewer.
 * `look` is the whole check of one diagram. Each diagram with a finding that may be of layers is looked at once
 * more, on the steps that are `left` of the check: where they end, what the diagrams before it told is said.
 */
export function layersOver(doc: ArchDocument, findings: readonly Finding[], look: (open: ArchDocument, diagram: ID | undefined, steps: CheckSteps) => Finding[], left: CheckSteps): { gone: ReadonlySet<Finding>; said: LayersOver } | null {
  const gone = new Set<Finding>()
  const layers = new Set<string>()
  let others = 0
  let whole = true
  for (const diagram of new Set(findings.filter(({ kind }) => OF_LAYERS.has(kind)).map((finding) => finding.diagram))) {
    const view = opened(doc, diagram ?? null)
    if (!view) continue
    const steps = checkSteps(left.left)
    if (steps.count(layingSteps(view.nodes))) {
      const laid = openLaidApart({ ...view, settings: { ...view.settings, layersApart: true } })
      if (laid.nodes !== view.nodes) {
        const here = findings.filter((finding) => finding.diagram === diagram)
        const then = look(laid, diagram, steps)
        if (!steps.spent) {
          const [now, after] = [here, then].map((all) => new Set(all.map(keyOf)))
          const went = here.filter((finding) => OF_LAYERS.has(finding.kind) && !after.has(keyOf(finding)))
          for (const finding of went) gone.add(finding)
          for (const name of layersOf(view, went)) layers.add(name)
          others += [...after].filter((key) => !now.has(key)).length
        }
      }
    }
    left.count(Math.min(steps.taken, left.left))
    if (steps.spent) {
      whole = false
      break
    }
  }
  if (gone.size <= others) return null
  return { gone, said: { gone: gone.size, ...(whole ? {} : { atLeast: true }), ...(others > 0 ? { others } : {}), layers: [...layers], operation: LAY_APART } }
}

/** The line that says so, under the count of `all` the findings. */
export function layersOverSaid({ gone, atLeast, others = 0, layers }: LayersOver, all: number): string {
  const which = all === 1 ? 'This one' : `${atLeast ? 'At least ' : ''}${gone} of these ${all}`
  const then = atLeast ? ' Others may show then: check again.' : others > 0 ? ` ${others} ${others === 1 ? 'other shows' : 'others show'} then: check again.` : ''
  return `${which} ${gone === 1 ? 'comes' : 'come'} from layers that lie over one another in the flat view (${showSome(layers)}). One operation cures ${gone === 1 ? 'it' : 'them'} and moves nothing: ${LAY_APART_TYPED}.${then}`
}

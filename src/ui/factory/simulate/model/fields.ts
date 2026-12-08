import type { FactoryGraph, Link, Station } from '../../../../factory/engine/types'
import { outcomeWords } from '../../../../factory/words'
import { CONCEPT_DEFAULTS } from '../../../../model/factory'
import type { Seconds } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { linkOf, stationsOf } from './whatIf'
import type { Target } from './whatIf'
import { isComputer } from './words'
import { callWaitsWords } from '../../../../factory/words/callWaits'

/**
 * The card's foot for what is selected (docs/design/ai-factory-simulate.md, 4.1, the table at its head): what a
 * shape or connector is, the buttons the foot offers for it, and the first design's list of its numbers. The
 * names of a waiting place's and a batch's numbers are the Design tab's (docs/design/ai-factory-spec.md, 8.4:
 * "waits at most", "passes on in batches of", "or after").
 *
 * The numbers themselves are Build's now (10.3, the foot: `runFields` and `RunFieldRow`): the card shows and
 * reads them through those, so what read a typed value here (`setFor`, `readSpan`) is gone, and a number is typed
 * one way in the whole product. `hereFor().fields` stays for as long as the view's hint reads it; what a shape is
 * (`shapeIs`, `familyOf`, `isGateway`), the rate of a source and the buttons stay. Pure: no React, no store.
 */

export interface HereField {
  id: 'workers' | 'takes' | 'hours' | 'every' | 'holds' | 'patience' | 'gathers' | 'share' | 'times' | 'parks' | 'outcome'
  label: string
  /**
   * How the number is shown and typed. count: a whole number (0 is "no limit"). time: seconds. rate: arrivals
   * an hour, for `every`. share: 0 to 1. hours: 0 office hours, 1 all hours. switch: 0 off, 1 on.
   */
  kind: 'count' | 'time' | 'rate' | 'share' | 'hours' | 'switch'
  min: number
  max: number
  /** One press of an arrow, in the field's own number. For a rate: one more an hour, or one more a day (1/24) for a source that sends less than one an hour. */
  step: number
}

export interface HereButton {
  id: 'skip' | 'twice' | 'stops'
  label: string
}

export interface Here {
  fields: HereField[]
  buttons: HereButton[]
  /** Said instead of numbers: "Nothing to try here." */
  nothing?: string
}

/* ---------------------------------------------------------------- what a shape is */

/**
 * What a shape is for the card and for the ready-made what-ifs, first match:
 * none (takes no part) · source · doorway (a source inside another shape: work comes in there, it sends none
 * of its own) · computer (something that is used) · wait (a waiting place; batch when it gathers or joins, or is
 * a batch or a join by its concept) ·
 * model · person · agent · batch (a batch or a join drawn as a shape that works) · check (a pipeline, a test,
 * anything by code that takes time and can end several ways) · decision (ends several ways and takes no time) ·
 * works (the rest: a tool, a store, a gateway, a channel, a step in code).
 */
export type ShapeIs = 'none' | 'source' | 'doorway' | 'computer' | 'batch' | 'wait' | 'model' | 'person' | 'agent' | 'check' | 'decision' | 'works'

/** The family a shape runs as: its concept's, or the one its concept runs as ("as Models"). */
export function familyOf(station: Pick<Station, 'concept' | 'family'>): string | undefined {
  const row = station.concept !== undefined && Object.hasOwn(CONCEPT_DEFAULTS, station.concept) ? CONCEPT_DEFAULTS[station.concept] : undefined
  return row?.as ?? station.family
}

/**
 * The rule reads the ids of the app's own shapes, which are letters, digits and hyphens. A shape of a copied pack
 * is none of them, whatever its file is called: its id holds a dot (src/packs/id.ts).
 */
const OF_THE_APP_AND_A_GATEWAY = /^[a-z0-9-]*gateway$/

/** Whether a shape is a gateway: one front door to models or tools, and not one of them (7.2: "every shape of the family Models except gateways"). */
export function isGateway(station: Pick<Station, 'concept'>): boolean {
  return OF_THE_APP_AND_A_GATEWAY.test(station.concept ?? '')
}

export function shapeIs(graph: FactoryGraph, station: Station): ShapeIs {
  if (station.role === 'none') return 'none'
  if (station.role === 'source') return station.parent === null ? 'source' : 'doorway'
  if (isComputer(graph, station)) return 'computer'
  // A batch and a join are what they are by their concept too, whatever they were drawn gathering: a batch drawn
  // passing work on one by one is where "gathers" is tried.
  const gathers = station.gathers > 0 || station.joins === true || station.concept === 'batch' || station.concept === 'join'
  if (station.role === 'wait') return gathers ? 'batch' : 'wait'
  const family = familyOf(station)
  if (family === 'Models' && !isGateway(station)) return 'model'
  if (station.by === 'person') return 'person'
  if (station.by === 'agent') return 'agent'
  // A batch or a join is one whatever role it was drawn with: what it gathers is its number, not how long it takes.
  if (gathers) return 'batch'
  if (family === 'CI/CD' || family === 'Tests') return 'check'
  if (Object.keys(station.outcomes ?? {}).length > 0) return station.takes > 0 || station.workers > 0 ? 'check' : 'decision'
  return family === 'Decisions' ? 'decision' : 'works'
}

/* ------------------------------------------------------------------- the fields */

const NOTHING = 'Nothing to try here.'
const NOTHING_SHARED = 'Nothing to try on all of these.'

/** The name a number has when the selected shapes call it differently. */
const PLAIN_LABEL: Record<HereField['id'], string> = {
  workers: 'at once',
  takes: 'takes',
  hours: 'hours',
  every: 'every',
  holds: 'holds at most',
  patience: 'waits at most',
  gathers: 'passes on in batches of',
  share: 'share',
  times: 'times',
  parks: callWaitsWords(true),
  outcome: 'first outcome',
}

/** One press of an arrow on a time: one of the unit the time is said in. */
function stepOf(time: Seconds): number {
  if (!(time >= 1)) return 0.1
  if (time < 60) return 1
  if (time < 3600) return 60
  if (time < 86_400) return 3600
  return 86_400
}

const atOnce = (station: Station, label = PLAIN_LABEL.workers): HereField => ({
  id: 'workers',
  label,
  kind: 'count',
  // A shape with a limit keeps one: an arrow down from 1 must not make it "no limit".
  min: station.workers > 0 ? 1 : 0,
  max: FACTORY_LIMITS.workers,
  step: 1,
})
const time = (id: 'takes' | 'patience', label: string, value: Seconds): HereField => ({ id, label, kind: 'time', min: 0, max: FACTORY_LIMITS.seconds, step: stepOf(value) })
const howMany = (id: 'holds' | 'gathers' | 'times', max: number): HereField => ({ id, label: PLAIN_LABEL[id], kind: 'count', min: 0, max, step: 1 })
const share = (id: 'share' | 'outcome', label: string): HereField => ({ id, label, kind: 'share', min: 0, max: 1, step: 0.05 })

const HOURS: HereField = { id: 'hours', label: PLAIN_LABEL.hours, kind: 'hours', min: 0, max: 1, step: 1 }

const SKIP: HereButton = { id: 'skip', label: 'Skip it' }
const TWICE: HereButton = { id: 'twice', label: 'Twice as often' }
const STOPS: HereButton = { id: 'stops', label: 'Stops' }

/** The share of the first outcome, for a shape whose visits can end more than one way: "passed". */
function firstOutcome(station: Station): HereField[] {
  const names = Object.keys(station.outcomes ?? {})
  return names.length > 1 ? [share('outcome', outcomeWords(names[0]))] : []
}

function forShape(graph: FactoryGraph, station: Station): Here {
  const works = (): HereField[] => [atOnce(station), time('takes', PLAIN_LABEL.takes, station.takes)]
  const is = shapeIs(graph, station)
  if (is === 'none' || is === 'doorway') return { fields: [], buttons: [], nothing: NOTHING }
  // Work goes into the diagram inside (the core's 3.6): how long it takes and how it ends are the inside's. How
  // many may be inside at once is the shape's own, and so are the hours of a person.
  if (station.inner && is !== 'source') return { fields: is === 'person' ? [atOnce(station), HOURS] : [atOnce(station)], buttons: [] }
  switch (is) {
    case 'source':
      return {
        fields: [{ id: 'every', label: PLAIN_LABEL.every, kind: 'rate', min: 0, max: 3600, step: station.every > 3600 ? 1 / 24 : 1 }],
        buttons: [TWICE, STOPS],
      }
    case 'computer':
      return { fields: [atOnce(station, 'machines'), time('takes', 'to get one', station.takes)], buttons: [] }
    case 'batch':
      return { fields: [howMany('gathers', FACTORY_LIMITS.work), time('patience', 'or after', station.patience)], buttons: [] }
    case 'wait':
      return {
        fields: [
          // A timer holds each piece of work for a while: the one number that matters there.
          ...(station.takes > 0 ? [time('takes', 'holds each for', station.takes)] : []),
          howMany('holds', FACTORY_LIMITS.work),
          time('patience', PLAIN_LABEL.patience, station.patience),
        ],
        buttons: [],
      }
    case 'person':
      return { fields: [...works(), HOURS], buttons: [SKIP] }
    case 'agent':
      return { fields: works(), buttons: [SKIP] }
    case 'check':
      return { fields: [...works(), ...firstOutcome(station)], buttons: [SKIP] }
    case 'decision': {
      const outcome = firstOutcome(station)
      return { fields: outcome.length > 0 ? outcome : works(), buttons: [] }
    }
    default:
      return { fields: works(), buttons: [] }
  }
}

function forConnector(link: Link): Here {
  if (link.role === 'flow') return { fields: [share('share', PLAIN_LABEL.share)], buttons: [] }
  if (link.role === 'call') {
    return {
      fields: [howMany('times', FACTORY_LIMITS.times), share('share', PLAIN_LABEL.share), { id: 'parks', label: PLAIN_LABEL.parks, kind: 'switch', min: 0, max: 1, step: 1 }],
      buttons: [],
    }
  }
  return { fields: [], buttons: [], nothing: NOTHING }
}

/**
 * The numbers and buttons the card offers for what is selected. For several: the numbers they all have (under
 * the name they share, with the limits all of them keep) and the buttons they all have. What is not in the
 * diagram any more is passed over.
 */
export function hereFor(graph: FactoryGraph, targets: readonly Target[]): Here {
  const each: Here[] = []
  for (const target of targets) {
    if ('edge' in target) {
      const link = linkOf(graph, target)
      if (link) each.push(forConnector(link))
    } else {
      const station = stationsOf(graph, target)[0]
      if (station) each.push(forShape(graph, station))
    }
  }
  if (each.length === 0) return { fields: [], buttons: [], nothing: NOTHING }
  if (each.length === 1) return each[0]
  const [first, ...rest] = each
  const fields: HereField[] = []
  for (const field of first.fields) {
    const twins = rest.map((other) => other.fields.find((one) => one.id === field.id))
    if (twins.some((twin) => twin === undefined)) continue
    const all = [field, ...(twins as HereField[])]
    fields.push({
      ...field,
      label: all.every((one) => one.label === field.label) ? field.label : PLAIN_LABEL[field.id],
      min: Math.max(...all.map((one) => one.min)),
      max: Math.min(...all.map((one) => one.max)),
      step: Math.min(...all.map((one) => one.step)),
    })
  }
  const buttons = first.buttons.filter((button) => rest.every((other) => other.buttons.some((one) => one.id === button.id)))
  return fields.length === 0 && buttons.length === 0 ? { fields, buttons, nothing: NOTHING_SHARED } : { fields, buttons }
}

/* ------------------------------------------------------------- a gap as a rate */

/** A source's gap as the rate the card shows: 1,800 s is 2 an hour, a day is 1 a day. Null: it sends only when asked. */
export function rateOfEvery(every: Seconds): { count: number; unit: 'hour' | 'day' } | null {
  if (!(every > 0)) return null
  return every > 3600 ? { count: 86_400 / every, unit: 'day' } : { count: 3600 / every, unit: 'hour' }
}

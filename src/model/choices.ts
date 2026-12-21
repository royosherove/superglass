import type {
  AnchorSide,
  ArrowHead,
  DashStyle,
  Doer,
  DrawingLook,
  EdgeRouting,
  FactoryRun,
  GridStyle,
  IconMode,
  LabelMode,
  LinkRole,
  MarkForm,
  MeasureId,
  NodeFactory,
  NodeRole,
  NodeRouting,
  Projection,
  RecordedFacts,
  RunItem,
  RunMark,
  RunSpan,
  RunSummary,
  Scenario,
  ScenarioCheck,
  ShapeFont,
  StationRole,
  WhatIf,
} from './types'

/**
 * The model's choices: the lists a field's value is chosen from. A choice is one of the values a field of the
 * model may hold, a member of a string union of `types.ts`. (The `choices` of `src/factory/traces` is another
 * thing, what a person chose for a name of a trace, and never meets the model.)
 *
 * A list is written as a record of its union's members, so the compiler holds it complete: a member added to a
 * union does not compile until its list has it, and neither does a list that names a value its union lacks.
 * Whoever reads outside data asks a list whether a value is allowed: the validator, the clipboard's reader, the
 * flat export's last check, the flow's topology. The order of a list is the order its values are said in: Build's
 * line of who takes part reads `DOERS` so, and the API's catalogue (`src/api/ops.ts`) publishes its lists in it.
 */

/** The members of a string union as a list, in the order they are written. */
function choices<T extends string>(table: Record<T, true>): readonly T[] {
  return Object.keys(table) as T[]
}

/* -------------------------------------------------------------- the diagram */

export const SIDES = choices<AnchorSide>({ auto: true, n: true, s: true, e: true, w: true, up: true, down: true })
export const ROUTINGS = choices<EdgeRouting>({ orthogonal: true, straight: true, curved: true })
export const DASHES = choices<DashStyle>({ solid: true, dashed: true, dotted: true })
export const ARROW_HEADS = choices<ArrowHead>({ none: true, arrow: true, dot: true, bar: true })
export const MARK_FORMS = choices<MarkForm>({ dot: true, diamond: true, triangle: true })
export const NODE_ROLES = choices<NodeRole>({ auto: true, source: true, process: true, sink: true })
export const NODE_ROUTINGS = choices<NodeRouting>({ random: true, all: true, roundRobin: true })
export const LABEL_MODES = choices<LabelMode>({ flat: true, billboard: true })
export const GRID_STYLES = choices<GridStyle>({ lines: true, dots: true, scanlines: true })
export const DRAWING_LOOKS = choices<DrawingLook>({ dark: true, neon: true })
export const PROJECTIONS = choices<Projection>({ perspective: true, orthographic: true })
export const SHAPE_FONTS = choices<ShapeFont>({ mono: true })
export const ICON_MODES = choices<IconMode>({ mono: true, outline: true })

/* --------------------------------------------------------------- AI factory */

export const STATION_ROLES = choices<StationRole>({ source: true, work: true, wait: true, none: true })
export const DOERS = choices<Doer>({ agent: true, code: true, person: true, system: true })
export const WORKING_HOURS = choices<NodeFactory['hours']>({ always: true, office: true, closed: true })
export const SENDS = choices<NodeFactory['sends']>({ one: true, all: true })
export const LINK_ROLES = choices<LinkRole>({ flow: true, call: true, uses: true, link: true })
export const LOADS = choices<Scenario['load']>({ one: true, stream: true })
export const COMPARISONS = choices<ScenarioCheck['is']>({ under: true, over: true })
export const MEASURE_IDS = choices<MeasureId>({
  done: true,
  failed: true,
  dropped: true,
  open: true,
  leadTime: true,
  leadTimeSlow: true,
  waiting: true,
  line: true,
  busy: true,
  cost: true,
  costPerDone: true,
  tokens: true,
  peopleTime: true,
  touches: true,
  laps: true,
  longestWait: true,
  doneShare: true,
  escaped: true,
})
/** Who a what-if may say it was made by (`WhatIf.by`). */
export const WHAT_IF_MAKERS = choices<NonNullable<WhatIf['by']>>({ agent: true })

/* ------------------------------------------------------ the record of a run */

export const RUN_SOURCES = choices<FactoryRun['source']>({ simulated: true, recorded: true })
export const RUN_ENDINGS = choices<FactoryRun['stopped']>({ finished: true, timeUp: true, stalled: true, tooBig: true })
export const RUN_OUTGREW = choices<NonNullable<FactoryRun['outgrew']>>({ items: true, spans: true, events: true, alive: true, held: true, depth: true, seconds: true, workingTime: true, size: true })
export const FATES = choices<RunItem['fate']>({ done: true, dropped: true, failed: true, merged: true, open: true })
export const SPAN_KINDS = choices<RunSpan['kind']>({ move: true, wait: true, work: true, hold: true })
export const HOLD_REASONS = choices<NonNullable<RunSpan['reason']>>({ answer: true, machine: true, hours: true, parts: true, batch: true, budget: true, crash: true, timer: true })
/** Held to both places that say a part: the validator asks it of a run and of a kept run's summary. */
export const RUN_PARTS = choices<FactoryRun['part'] | RunSummary['part']>({ lead: true, load: true })
export const MARK_KINDS = choices<RunMark['kind']>({ change: true, budget: true, crash: true, problem: true })
export const RECORDED_FROM = choices<RecordedFacts['from']>({ otlp: true, xray: true })
export const RECORDED_WHAT = choices<RecordedFacts['names'][number]['what']>({ agent: true, tool: true, model: true, step: true })
export const RECORDED_AS = choices<RecordedFacts['noConnector'][number]['as']>({ 'hand-off': true, call: true })
export const RECORDED_DRAWN = choices<RecordedFacts['noConnector'][number]['drawn']>({ none: true, 'other-way': true, 'no-work': true })
export const RECORDED_UNKNOWN = choices<RecordedFacts['unknown'][number]>({ cost: true, tokens: true })

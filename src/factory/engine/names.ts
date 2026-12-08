import type { FactoryRun, RunSpan } from '../../model/types'
import type { FactoryGraph, Station } from './types'

/**
 * The names of the standard trace operations (docs/design/ai-factory-spec.md, 11.5; Observe 7.3), which
 * `spanName` reads: "invoke_agent Coding agent", "chat Bedrock", "execute_tool GitHub", "tool_approval Inbox"
 * (docs/design/ai-factory-core.md, sections 2.3 and 3.2). They follow the OpenTelemetry conventions for
 * generative AI where those have a word (`invoke_agent`, `chat`, `embeddings`, `execute_tool`) and are made in
 * their manner where they have none. They are not settled, which is why every one of them is in this file and
 * nowhere else.
 */
export const TRACE_NAMES = {
  /** Work done by an agent. */
  agent: 'invoke_agent',
  /** Work at a model, or at a gateway in front of one. */
  model: 'chat',
  embeddings: 'embeddings',
  /** A call answered by anything else: a tool, a store, a channel, a gate. */
  tool: 'execute_tool',
  /** A call that waits for, or is answered by, a person: an approval, a question. */
  approval: 'tool_approval',
  /** Work a person does on what was handed to them. */
  person: 'human_task',
  /** Work done by code: a build, a test, a step. */
  code: 'execute_step',
  /** Work done by a system that nobody called: a store written to, a release going out. */
  system: 'process',
  /** Work entering at a source. */
  source: 'trigger',
  /** A unit of a shape in use: a computer, a licence. */
  unit: 'use',
  /** In line at a shape. */
  wait: 'wait',
  /** Held inside a visit, by reason. */
  answer: 'await_answer',
  machine: 'await_machine',
  hours: 'await_opening',
  parts: 'await_parts',
  batch: 'await_batch',
  budget: 'await_budget',
  crash: 'recover',
  timer: 'await_timer',
  hold: 'hold',
  /** Along a connector. */
  handOff: 'hand_off',
  request: 'request',
  response: 'response',
} as const

/** The same table under the name it had before the specification named it (its 11.5): kept while a caller uses it. */
export const SPAN_OPERATIONS = TRACE_NAMES

/**
 * What a shape is called: as the run has it (`FactoryRun.names`, what each shape was called when the run was
 * made, so that a run can be read on a drawing that has changed), then as the graph has it, then its id.
 */
function stationName(run: FactoryRun, station: Station | undefined, id: string): string {
  const then = run.names?.[id]?.trim()
  if (then) return then
  if (!station) return id
  return station.label.trim() || station.concept || station.nodeId
}

function workOperation(span: RunSpan, station: Station | undefined, call: boolean): string {
  if (span.via !== undefined) return TRACE_NAMES.unit
  const by = span.by ?? station?.by
  if (station?.role === 'source') return TRACE_NAMES.source
  if (by === 'agent') return TRACE_NAMES.agent
  if (station?.concept === 'embedding-model') return TRACE_NAMES.embeddings
  if (station?.family === 'Models') return TRACE_NAMES.model
  if (by === 'person') return call ? TRACE_NAMES.approval : TRACE_NAMES.person
  if (call) return TRACE_NAMES.tool
  return by === 'code' ? TRACE_NAMES.code : TRACE_NAMES.system
}

/** The name a trace would give a span: what was done, then the shape or the connector it was done at. */
export function spanName(span: RunSpan, run: FactoryRun, graph: FactoryGraph): string {
  const item = run.items[span.item]?.id === span.item ? run.items[span.item] : run.items.find((one) => one.id === span.item)
  const call = item?.call === true
  if (span.kind === 'move') {
    const link = graph.links.get(span.at)
    const operation = !call ? TRACE_NAMES.handOff : span.back ? TRACE_NAMES.response : TRACE_NAMES.request
    if (!link) return `${operation} ${span.at}`
    // Named after where it is going: an answer goes back to where the call came from.
    const toward = span.back ? link.from : link.to
    return `${operation} ${stationName(run, graph.stations.get(toward), toward)}`
  }
  const station = graph.stations.get(span.at)
  const name = stationName(run, station, span.at)
  if (span.kind === 'work') return `${workOperation(span, station, call)} ${name}`
  if (span.kind === 'wait') {
    // An ask waiting in an inbox, or at the door of the person who will answer it, is the approval itself.
    const forPerson = call && (station?.concept === 'inbox' || station?.by === 'person')
    return `${forPerson ? TRACE_NAMES.approval : TRACE_NAMES.wait} ${name}`
  }
  return `${span.reason ? TRACE_NAMES[span.reason] : TRACE_NAMES.hold} ${name}`
}

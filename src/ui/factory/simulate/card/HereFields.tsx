import { Component, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { toast } from '../../../../commands/context'
import { factoryGraph, openScenario, useRun } from '../../../../factory'
import { runFields } from '../../../../factory/build/fields'
import type { RunField } from '../../../../factory/build/fields'
import type { FactoryGraph } from '../../../../factory/engine/types'
import type { EdgeFactory, ID, NodeFactory, Scenario, ScenarioChange } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { useGraphAsDrawn } from '../../../lineCard/graphAsDrawn'
import { RunFieldRow } from '../../build/panel/fields'
import { Button, isImeKey, MenuButton } from '../../../kit'
import type { MenuItem } from '../../../kit'
import { hereFor } from '../model/fields'
import type { HereButton } from '../model/fields'
import { inForce, isSkipped, linkOf, skipSet, stationsOf, whatIfOf } from '../model/whatIf'
import { describeChangeHere, fieldWords } from '../model/words'
import type { Target, WhatIf } from '../model/whatIf'
import { beginTry, commitTry, onStage, presetMenuItems, resetHere, tryChanges, tryHere, tryPreset } from '../session'
import { useSimulate } from '../store'

/**
 * The card's foot while something is selected (docs/design/ai-factory-spec.md, 10.3, "The foot"): its name, the
 * first two numbers Build leads with for what it is, "drawn: 1 at once" and "Back to as drawn"; under them the
 * first wave's buttons ("Skip it", "Twice as often", "Stops") and its list of ready-made changes ("More changes").
 *
 * The numbers are Build's, with nothing of the card's own (8.4): which lead, their names, units, limits and
 * steps are `runFields` of `src/factory/build/fields`, and what draws and reads one is `RunFieldRow` of Build's
 * panel, so a number has one name and one way of being typed in the whole product. Each shows the number in
 * force (10.6, rule 7): in ink with a dot when the what-if on the stage or the scenario holds it, in the accent
 * colour when it is the what-if's, muted when it is as drawn, and "Mixed" where the selected shapes differ. A
 * change goes into the what-if on the stage through `tryHere` and `tryChanges`, never into the drawing.
 */
export interface HereFieldsProps {
  /** What is selected, as what a change names. */
  targets: readonly Target[]
}

/** Where the number a field shows comes from; `mixed` when the selected shapes do not agree on that. */
type From = 'whatIf' | 'scenario' | 'drawn' | 'mixed'

interface Reading {
  /** The value every target has, or null when they differ. */
  value: unknown
  from: From
  /** What is drawn, when every target is drawn alike; else null. */
  drawn: unknown
}

type FactorySet = Partial<NodeFactory> | Partial<EdgeFactory>

const same = (a: unknown, b: unknown): boolean => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)))

/** The number in force for a property of the whole selection (10.6, rule 7). */
function read(graph: FactoryGraph, scenario: Scenario, whatIf: WhatIf | null, targets: readonly Target[], key: string): Reading {
  const each = targets.map((target) => inForce(graph, scenario, whatIf, target, key)).filter((one) => one !== null)
  const [first] = each
  if (!first) return { value: null, from: 'mixed', drawn: null }
  return {
    value: each.every((one) => same(one.value, first.value)) ? first.value : null,
    from: each.every((one) => one.from === first.from) ? first.from : 'mixed',
    drawn: each.every((one) => same(one.drawn, first.drawn)) ? first.drawn : null,
  }
}

/** 5.6: what is said when the thing a number was being written into went away under the cursor. */
export const WHAT_IF_GONE = 'The what-if you were writing was removed by another change.'
const SHAPE_GONE = 'The shape you were writing was removed by another change.'

/** True while everything a number is written for is still in the diagram on the stage. */
function stillThere(targets: readonly Target[]): boolean {
  const { doc } = useDoc.getState()
  return targets.every((target) => ('edge' in target ? doc.edges[target.edge] !== undefined : doc.nodes[target.node] !== undefined))
}

/* ------------------------------------------------------------ Build's fields */

/** The kinds of field that are a number: the foot leads with the first two of them (10.3). */
const NUMBERS: ReadonlySet<RunField['kind']> = new Set<RunField['kind']>(['count', 'span', 'share'])

/** The fields Build leads with for one shape or connector, cut to what the foot shows. */
function leading(graph: FactoryGraph, target: Target): RunField[] {
  if ('edge' in target) {
    const link = linkOf(graph, target)
    if (!link) return []
    const { first } = runFields(link, graph)
    // A call: how many times, and whether it lets go while it waits.
    if (link.role === 'call') return first.filter((field) => field.key === 'times' || field.key === 'parks')
    return first.filter((field) => NUMBERS.has(field.kind)).slice(0, 2)
  }
  const station = stationsOf(graph, target)[0]
  if (!station) return []
  return (
    runFields(station, graph)
      .first.filter((field) => NUMBERS.has(field.kind))
      .slice(0, 2)
      // A shape with a limit keeps one: an arrow down from 1 must not make it "no limit".
      .map((field) => (field.key === 'workers' && station.workers > 0 ? { ...field, min: Math.max(1, field.min ?? 0) } : field))
  )
}

/** Build's fields for the whole selection: for several, the fields they all lead with, inside the limits all of them keep. */
function fieldsFor(graph: FactoryGraph, targets: readonly Target[]): RunField[] {
  const each = targets.map((target) => leading(graph, target))
  const [first, ...rest] = each
  if (!first || each.some((fields) => fields.length === 0)) return []
  const shared: RunField[] = []
  for (const field of first) {
    const twins = rest.map((fields) => fields.find((one) => one.key === field.key && one.kind === field.kind))
    if (twins.some((twin) => twin === undefined)) continue
    const all = [field, ...(twins as RunField[])]
    const least = all.map((one) => one.min).filter((n): n is number => n !== undefined)
    const most = all.map((one) => one.max).filter((n): n is number => n !== undefined)
    shared.push({ ...field, ...(least.length > 0 ? { min: Math.max(...least) } : {}), ...(most.length > 0 ? { max: Math.min(...most) } : {}) })
  }
  return shared
}

/** A row of Build's that cannot be drawn does not take the card off the stage with it: the foot stands without its numbers. */
class Rows extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }
  render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

/**
 * The asking for the card's numbers that is still new (its tick; 0 when none is). Fields that are there when it
 * is made, or that arrive with it (Shift+Q with nothing selected selects the shape to change and asks in one
 * act), answer it; fields that appear later do not: by then the asking is past.
 */
let fresh = 0

useSimulate.subscribe((state, before) => {
  if (state.asked === before.asked || state.asked?.what !== 'here') return
  const { tick } = state.asked
  fresh = tick
  // After the act that asked, and after what React draws for it.
  setTimeout(() => {
    if (fresh === tick) fresh = 0
  }, 0)
})

/** The rows of the ready-made changes the foot's own buttons stand for. */
const PRESET_OF: Partial<Record<HereButton['id'], string>> = { twice: 'source.twice', stops: 'source.stops' }

/** How the selection is named: a shape by its label, a connector by its two ends, several by how many. */
function nameOf(graph: FactoryGraph, labels: Record<ID, string | undefined>, targets: readonly Target[]): string {
  if (targets.length === 1) {
    const [target] = targets
    if ('edge' in target) {
      const link = linkOf(graph, target)
      if (!link) return 'A connector'
      const end = (id: string): string => graph.stations.get(id)?.label.replace(/\s+/g, ' ').trim() || 'a shape with no name'
      const from = end(link.from)
      return `${from.charAt(0).toUpperCase()}${from.slice(1)} to ${end(link.to)}`
    }
    return (stationsOf(graph, target)[0]?.label ?? labels[target.node])?.replace(/\s+/g, ' ').trim() || 'A shape with no name'
  }
  const edges = targets.filter((target) => 'edge' in target).length
  const nodes = targets.length - edges
  const many = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`
  return [nodes > 0 ? many(nodes, 'shape') : '', edges > 0 ? many(edges, 'connector') : ''].filter(Boolean).join(' and ')
}

/** True when a change of a what-if is about what is selected. */
function about(change: ScenarioChange, target: Target): boolean {
  const of = change.target
  if ('node' in target) return 'node' in of && of.node === target.node && (of.diagram ?? null) === (target.diagram ?? null)
  return 'edge' in of && of.edge === target.edge && (of.diagram ?? null) === (target.diagram ?? null)
}

export function HereFields({ targets }: HereFieldsProps) {
  // The graph, the scenario in hand and the what-if on the stage are read through the runtime's own functions:
  // these are the stores they read, so the fields are drawn again whenever one of them changes.
  const labels = useDoc((s) => s.doc).nodes
  useUI((s) => s.scenarioId)
  useSimulate((s) => s.lastWhatIf)
  useRun((s) => s.whatIf)
  const asked = useSimulate((s) => s.asked)
  const root = useRef<HTMLDivElement>(null)
  /** The asking that was answered last. One that was there when the fields appeared is past, unless it came with them. */
  const answered = useRef(asked !== null && asked.tick === fresh ? asked.tick - 1 : (asked?.tick ?? 0))
  /** True from the first press of an arrow in a number until the key is let go: one undo step. */
  const stepping = useRef(false)
  /** The what-if on the stage when typing began in a number; undefined while nothing is being typed. */
  const typedIn = useRef<ID | null | undefined>(undefined)
  /** How often a number was closed under the cursor (5.6): a new row takes its place, with nothing typed in it. */
  const [closed, setClosed] = useState(0)
  /** True while such a row goes away: what was typed in it is not kept. */
  const dropping = useRef(false)

  const graph = useGraphAsDrawn()
  const scenario = openScenario()
  const whatIf = onStage()
  const whatIfId = whatIf ? whatIf.id : null
  const here = hereFor(graph, targets)
  const fields = here.nothing === undefined ? fieldsFor(graph, targets) : []
  /** Said in place of the numbers: what takes no part, a relation, and what Build leads with no number for. */
  const nothing = here.nothing ?? (fields.length === 0 && here.buttons.length === 0 ? 'Nothing to try here.' : undefined)
  const readings = fields.map((field) => read(graph, scenario, whatIf, targets, field.key))

  // "Try a change here" (Shift+Q): the cursor goes to the first number.
  useLayoutEffect(() => {
    if (!asked || asked.tick === answered.current) return
    answered.current = asked.tick
    if (asked.what !== 'here') return
    const first =
      root.current?.querySelector<HTMLElement>('.sim-card-numbers input:not([type="checkbox"])') ??
      root.current?.querySelector<HTMLElement>('.sim-card-numbers :is([role="switch"], input, button)')
    if (!first) return
    // On a stage too low for the card the shell's surface scrolls: only as far as the number's own row needs,
    // so that the verdict and the rows it is tried against stay in sight above it.
    first.focus({ preventScroll: true })
    first.closest('.sim-card-rowof')?.scrollIntoView({ block: 'nearest' })
    if (first instanceof HTMLInputElement && first.type !== 'checkbox') first.select()
  }, [asked])

  const endStepping = () => {
    if (!stepping.current) return
    stepping.current = false
    commitTry()
  }
  // A step that is open when the fields go away is closed with them: `stepping` is the same ref for as long as they live.
  useEffect(() => endStepping, [])

  // 5.6: what is being typed stays through a new run and through a change made elsewhere, for as long as what
  // it is written into is there. A what-if that went away under the cursor (an undo from the menu, the agent,
  // another tab) takes the typing with it: the number closes and says why.
  useEffect(() => {
    if (typedIn.current === undefined || typedIn.current === null || typedIn.current === whatIfId) return
    if (whatIfOf(openScenario(), typedIn.current) !== null) return
    typedIn.current = undefined
    dropping.current = true
    setClosed((n) => n + 1)
    toast(WHAT_IF_GONE)
  }, [whatIfId])
  useEffect(() => {
    dropping.current = false
  }, [closed])

  /** What a row hands over: a value as the model holds it, or undefined for "back to what is drawn". */
  const change = (field: RunField, value: unknown): void => {
    typedIn.current = undefined
    if (dropping.current) return
    // A row that goes away hands over what was typed in it; a shape that went away first has nothing to keep it for.
    if (!stillThere(targets)) {
      toast(SHAPE_GONE)
      return
    }
    if (value !== undefined) {
      tryHere({ [field.key]: field.kind === 'switch' ? Boolean(value) : value } as FactorySet, targets)
      return
    }
    // The row's way back leads to what is drawn, as its button says ("Back to what is drawn: 1").
    // A number that is then what holds anyway leaves the what-if (10.6, rule 3); where the scenario itself holds
    // another, the drawn one goes into the what-if.
    const now = factoryGraph()
    const back: ScenarioChange[] = []
    for (const target of targets) {
      const held = inForce(now, scenario, whatIf, target, field.key)
      if (!held || held.from === 'drawn' || held.drawn === undefined || same(held.value, held.drawn)) continue
      back.push({ target, set: { [field.key]: held.drawn } as FactorySet })
    }
    if (back.length > 0) tryChanges(back)
  }

  /** The keys of a number that the foot hears before the row does: an arrow that is held is one undo step. */
  const rowKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (isImeKey(e.nativeEvent) || !(e.target instanceof HTMLInputElement)) return
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      typedIn.current = undefined
      if (!stepping.current) {
        stepping.current = true
        beginTry()
      }
    } else if (e.key === 'Enter' || e.key === 'Escape') {
      typedIn.current = undefined
    }
  }

  /** The what-if on the stage skips every selected shape. */
  const skipped = whatIf !== null && targets.length > 0 && targets.every((target) => 'node' in target && whatIf.changes.some((one) => about(one, target) && isSkipped(one.set)))
  /** The what-if on the stage holds a change for something that is selected. */
  const holds = whatIf !== null && whatIf.changes.some((one) => targets.some((target) => about(one, target)))

  const press = (button: HereButton): void => {
    if (button.id !== 'skip') {
      const preset = PRESET_OF[button.id]
      if (preset) tryPreset(preset, targets)
      return
    }
    if (skipped) {
      resetHere(targets)
      return
    }
    const changes: ScenarioChange[] = []
    for (const target of targets) {
      const station = 'node' in target ? stationsOf(factoryGraph(), target)[0] : undefined
      if (station) changes.push({ target, set: skipSet(station) })
    }
    if (changes.length > 0) tryChanges(changes)
  }

  const name = nameOf(graph, Object.fromEntries(targets.flatMap((target) => ('node' in target ? [[target.node, labels[target.node]?.label]] : []))), targets)

  /**
   * "drawn: 1 at once": every number shown that is not as drawn, as it is drawn. A number the scenario itself
   * holds (its own lasting change, 10.6) is said so, with what is drawn after it ("Scenario: 1,000 at once
   * (drawn: 16)"): "Back to as drawn" takes the selection out of the what-if (10.8), and that number is then
   * the scenario's, not the drawing's.
   */
  const drawn: string[] = []
  const scenarioHolds: string[] = []
  readings.forEach((reading, at) => {
    if (reading.from === 'drawn') return
    const { key, label } = fields[at]
    const asDrawn = reading.drawn === null || reading.drawn === undefined ? `${label.toLowerCase()} differs` : fieldWords(key, reading.drawn)
    const own = read(graph, scenario, null, targets, key)
    if (own.from !== 'scenario' || own.value === null || own.value === undefined) {
      drawn.push(asDrawn)
      return
    }
    // In the pure half's own words for a change read on its shape: "1,000 at once (drawn: 16)".
    const words = reading.drawn === null || reading.drawn === undefined ? '' : describeChangeHere({ target: targets[0], set: { [key]: own.value } as FactorySet }, graph)
    scenarioHolds.push(words !== '' ? words : `${fieldWords(key, own.value)} (${asDrawn})`)
  })
  if (skipped) drawn.push('not skipped')
  /**
   * The line under the numbers. Where the what-if holds something for the selection that neither number shows
   * (it is closed, it costs another sum), the line says that instead of "As drawn": the way back beside it is lit.
   */
  const heldHere = whatIf === null ? [] : whatIf.changes.filter((one) => targets.some((target) => about(one, target)))
  const heldWords = [...new Set(heldHere.map((one) => describeChangeHere(one, graph)).filter((words) => words !== ''))]
  // "Scenario:" and not "In this scenario:": the line shares 314 px with "Back to as drawn" and must show the drawn number too.
  const said = [scenarioHolds.length > 0 ? `Scenario: ${scenarioHolds.join(', ')}` : '', drawn.length > 0 ? `drawn: ${drawn.join(', ')}` : ''].filter(Boolean)
  const drawnLine = said.length > 0 ? said.join('; ') : heldWords.length > 0 ? `In this what-if: ${heldWords.join('; ')}` : 'As drawn'

  /** The ready-made changes for what is selected; asked for when the menu opens, so that a greyed row is never stale. */
  const more = (): MenuItem[] => {
    const items = presetMenuItems(targets)
    return items.length > 0 ? items : [{ id: 'none', label: 'Nothing ready-made fits here', disabled: true }]
  }

  return (
    <div ref={root} className="sim-card-here" data-part="here" role="group" aria-label={`What if, for ${name}`}>
      <div className="sim-card-line">
        <span className="sim-card-herename sim-card-grow" title={name}>
          {name}
        </span>
      </div>
      {nothing !== undefined ? (
        <p className="sim-card-nothing">{nothing}</p>
      ) : (
        <>
          <div
            className="sim-card-numbers"
            onKeyDownCapture={rowKeyDown}
            onKeyUpCapture={(e) => {
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') endStepping()
            }}
            onBlurCapture={() => {
              endStepping()
              typedIn.current = undefined
            }}
            onInput={(e) => {
              if (typedIn.current === undefined && e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') typedIn.current = whatIfId
            }}
          >
            <Rows>
              {fields.map((field, at) => {
                const reading = readings[at]
                return (
                  <div key={`${field.key}:${closed}`} className="sim-card-rowof" data-from={reading.from} data-field={field.key}>
                    {/* A number something holds: its dot and its way back speak of what is drawn, which is where `change` leads. */}
                    <RunFieldRow
                      compact
                      field={{ ...field, value: reading.value, usual: reading.drawn ?? field.usual, set: reading.from !== 'drawn' }}
                      back={reading.from === 'drawn' ? undefined : 'drawn'}
                      onChange={(value) => change(field, value)}
                    />
                    <span className="sim-card-hidden">{reading.from === 'whatIf' ? 'In this what-if.' : reading.from === 'scenario' ? 'In this scenario.' : reading.from === 'mixed' ? 'The selected shapes differ.' : 'As drawn.'}</span>
                  </div>
                )
              })}
            </Rows>
          </div>
          <div className="sim-card-line sim-card-drawnline">
            <span className="sim-card-drawn sim-card-grow" data-part="drawn" title={drawnLine === 'As drawn' ? undefined : drawnLine}>
              {drawnLine}
            </span>
            <Button size="sm" variant="ghost" data-here="reset" disabled={!holds} onClick={() => resetHere(targets)}>
              Back to as drawn
            </Button>
          </div>
          <div className="sim-card-line sim-card-herebuttons">
            {here.buttons.map((button) => (
              <Button key={button.id} size="sm" data-here={button.id} aria-pressed={button.id === 'skip' ? skipped : undefined} onClick={() => press(button)}>
                {button.label}
              </Button>
            ))}
            <span className="sim-card-grow" />
            {/* "More" is the card's fold (10.3, part 7): this list says what it holds more of. */}
            <MenuButton size="sm" align="end" label="More changes" items={more} />
          </div>
        </>
      )}
    </div>
  )
}

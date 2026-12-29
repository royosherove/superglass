import { ChevronDown, Ellipsis, Plus, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent } from 'react'
import { namedWithStop } from '../../../../api/runCut'
import { openScenario, useRun } from '../../../../factory'
import type { RunState } from '../../../../factory'
import type { FactoryGraph } from '../../../../factory/engine/types'
import { factoryOf, scenariosOf } from '../../../../model/factory'
import type { ArchDocument, ID } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { useGraphAsDrawn } from '../../../lineCard/graphAsDrawn'
import { Button, cx, IconButton, isImeKey, Kbd, MenuButton, Section, Select, TextField, Tooltip } from '../../../kit'
import type { MenuItem, SelectOption } from '../../../kit'
import { useNameDraft } from '../../../nameDraft'
import { RestsOnUsual } from '../../quietDrawing/RestsOnUsual'
import { useShellCommand } from '../../useShellCommand'
import { KEEP_WHAT_IF_ROW, WRITE_WHAT_IF_DOES, WRITE_WHAT_IF_ROW } from '../../whatIfWords'
import { offersFor } from '../model/presets'
import { changedBy, WHAT_IF_LIMITS, whatIfsOf } from '../model/whatIf'
import type { WhatIf } from '../model/whatIf'
import { whatIfLines } from '../model/words'
import { adoptWhatIf, comparedName, compareWith, copyWhatIf, dropChange, dropWhatIf, keepWhatIf, nameWhatIf, onStage, putOnStage, tryPreset, whatIfMenuItems } from '../session'
import { NO_OTHER_RUN } from '../simulateWords'
import { useSimulate } from '../store'

/**
 * "What if" (docs/design/ai-factory-spec.md, 10.4 and 10.6): the what-ifs of the scenario in hand as a radio
 * list, "No what-if" first; the one on the stage with what it changes under it; "+" for an empty one and the
 * ready-made ones (the session's one list, `whatIfMenuItems`, which the card and the playback bar open too);
 * and, folded until it is asked for, what the run on the stage is compared with. Every control calls an action
 * of `session.ts`: a what-if is made, renamed, adopted and deleted one way everywhere.
 */

/** A row of the list: a what-if, or "No what-if". */
type RowId = ID | typeof NO_ROW
const NO_ROW = 'none'

/** The choices of "Compared with" as the values of its list; the words of the last are `NO_OTHER_RUN` of ../simulateWords.ts. */
const NOTHING = 'nothing'
const NO_WHAT_IF = 'noWhatIf'
const AS_DRAWN = 'asDrawn'
const WHAT_IF = 'whatIf:'
const KEPT = 'kept:'
/** A record in hand ("Before my last change"): it is not among the choices, and is said by its name. */
const A_RUN = 'run'

/** What the run on the stage is compared with, as a value of that list: what the runtime compares with (`comparing.what`). */
function comparedChoice(comparing: RunState['comparing']): string {
  if (!comparing) return NOTHING
  if (comparing.what === 'asDrawn') return AS_DRAWN
  if (comparing.what === 'kept') return `${KEPT}${comparing.summary.id}`
  if (comparing.what === 'noWhatIf') return NO_WHAT_IF
  if (comparing.what === 'run') return A_RUN
  return typeof comparing.whatIf === 'string' ? `${WHAT_IF}${comparing.whatIf}` : NO_WHAT_IF
}

function compare(choice: string): void {
  if (choice === NOTHING) compareWith(null)
  else if (choice === NO_WHAT_IF || choice === AS_DRAWN) compareWith(choice)
  else if (choice.startsWith(WHAT_IF)) compareWith({ whatIf: choice.slice(WHAT_IF.length) })
  else if (choice.startsWith(KEPT)) compareWith({ kept: choice.slice(KEPT.length) })
}

/** When a run was kept: "23 Nov 14:02". */
function keptWords(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '')
}

/** The shapes and connectors of the open diagram that a what-if changes: what pointing at its row lights. */
function litBy(whatIf: WhatIf, graph: FactoryGraph, doc: ArchDocument): { nodes: ID[]; edges: ID[] } | null {
  const open = doc.openDiagramId ?? null
  const { stations, links } = changedBy(whatIf, graph)
  const nodes = new Set<ID>()
  const edges = new Set<ID>()
  for (const id of stations) {
    const station = graph.stations.get(id)
    if (station && station.diagram === open && doc.nodes[station.nodeId]) nodes.add(station.nodeId)
  }
  for (const id of links) {
    const link = graph.links.get(id)
    if (link && link.diagram === open && doc.edges[link.edgeId]) edges.add(link.edgeId)
  }
  return nodes.size + edges.size === 0 ? null : { nodes: [...nodes], edges: [...edges] }
}

/** The asking for the keyboard that was answered last (every asking is an object of its own), so that one answered long ago is not answered again when the tab is shown. */
let answered: object | null = null

/**
 * What the keyboard is on in the section, for keeping it here when that goes away under it: a row of the list
 * (and which), a ready-made what-if of the empty state, or the "x" of a change.
 */
interface Held {
  el: HTMLElement
  on: 'row' | 'first' | 'change'
  index: number
}

/** What the load on the stage rests on, first under the section's title: read apart, so that a new run draws this line alone again. */
function LoadRestsOnUsual() {
  const run = useRun((s) => s.run)
  return <RestsOnUsual run={run} className="sim-panel-note" />
}

export function WhatIfSection() {
  const doc = useDoc((s) => s.doc)
  useUI((s) => s.scenarioId)
  const selection = useUI((s) => s.selection)
  useRun((s) => s.whatIf)
  const comparing = useRun((s) => s.comparing)
  const asked = useSimulate((s) => s.asked)
  const here = useShellCommand('simulate.here')

  const scenario = openScenario()
  const graph = useGraphAsDrawn()
  const whatIfs = whatIfsOf(scenario)
  const staged = onStage()
  const stagedId = staged?.id ?? null
  const nothingSelected = selection.nodeIds.length + selection.edgeIds.length === 0

  const group = useRef<HTMLDivElement>(null)
  /** Everything of the section under its header. */
  const body = useRef<HTMLDivElement>(null)
  /** What the keyboard is on in the section; null when it is elsewhere, or the pointer put the focus there. */
  const held = useRef<Held | null>(null)
  const compareId = useId()
  /** The row the arrows are on; null: the one on the stage. */
  const [cursor, setCursor] = useState<RowId | null>(null)
  /** The what-if whose name is a field, the scenario it is of, and whether the keyboard was in the list when it became one. */
  const [renaming, setRenaming] = useState<{ id: ID; scenario: ID; fromKeys: boolean } | null>(null)
  /** Whether the section is unfolded: the person's press on its header, and "Compare with…", which needs it open. */
  const [open, setOpen] = useState(true)
  /** "Compared with" is folded until it is asked for: by the person, or by "Compare with…" from a menu or the palette. */
  const [comparingOpen, setComparingOpen] = useState(false)
  /** The last asking for "Compared with" this section has taken in: one answered before the tab was shown is not taken in again. */
  const [taken, setTaken] = useState<object | null>(() => answered)
  /** The scenario of a what-if that went away while its name was being typed: what the toast then says. */
  const [gone, setGone] = useState<{ scenario: ID } | null>(null)
  /** The row to hand the keyboard to once it is drawn again. */
  const focusNext = useRef<RowId | null>(null)
  /** The empty selection "Add a change" was pressed with: the line that says so stays until the selection changes. */
  const [askedWith, setAskedWith] = useState<unknown>(null)
  /** What this section lit on the stage, to let go of that and of nothing else; and how to stop watching the pointer. */
  const lit = useRef<RunState['spotlight']>(null)
  const stopWatching = useRef<(() => void) | null>(null)

  const rowIds: RowId[] = [NO_ROW, ...whatIfs.map((whatIf) => whatIf.id)]
  const stop: RowId = cursor !== null && rowIds.includes(cursor) ? cursor : (stagedId ?? NO_ROW)
  const listKey = `${scenario.id} ${rowIds.join(' ')}`

  const radioOf = (id: RowId) => group.current?.querySelector<HTMLElement>(`[data-sim-row="${CSS.escape(id)}"] [role="radio"]`)

  // The list is one tab stop: of the buttons at the end of the rows none is in the Tab order (the kit's trigger
  // sets no `tabIndex` of its own, so the attribute is ours to set). Arrow right reaches them.
  useLayoutEffect(() => {
    for (const more of group.current?.querySelectorAll<HTMLElement>('[data-sim-row] button[aria-haspopup="menu"]') ?? []) more.tabIndex = -1
    if (focusNext.current !== null) {
      radioOf(focusNext.current)?.focus()
      focusNext.current = null
      return
    }
    // What the keyboard was on has gone away under it (the empty state when the first what-if is made; a
    // what-if that was deleted, written to the drawing or made part of the scenario; a change that was taken
    // out): the keyboard stays in the section, on what took its place. Only Esc gives it back to the stage.
    const was = held.current
    if (!was || was.el.isConnected) return
    held.current = null
    if ((document.activeElement !== null && document.activeElement !== document.body) || !body.current) return
    const within = body.current
    // After a change: the change that is left, else "Add a change". After a row: the row that took its place.
    // After the last what-if: the first ready-made one that fits, else "+". Otherwise the row on the stage.
    const change = was.on === 'change' ? ([...within.querySelectorAll<HTMLElement>('.sim-panel-x')].at(-1) ?? within.querySelector<HTMLElement>('.sim-panel-add button')) : null
    const next =
      change ??
      (whatIfs.length === 0
        ? (within.querySelector<HTMLElement>('.sim-panel-pick:not(:disabled)') ?? within.closest('.sim-panel-whatifs')?.querySelector<HTMLElement>('.sim-panel-plus'))
        : radioOf(was.on === 'row' ? rowIds[Math.min(Math.max(was.index, 0), rowIds.length - 1)] : stop))
    next?.focus()
  })

  // "Compare with…" from the menu or the palette: "Compared with" unfolds with the asking, and so does the
  // section when it was folded (a folded section shows nothing of it). Both are this component's own state, so
  // no header is pressed from code. Once that is drawn, the list takes the keyboard and opens.
  if (asked?.what === 'compare' && asked !== taken) {
    setTaken(asked)
    setComparingOpen(true)
    setOpen(true)
  }
  useEffect(() => {
    if (asked?.what !== 'compare' || asked === answered) return
    answered = asked
    const list = document.getElementById(compareId)
    // Nothing to compare with: there is no list to open.
    if (!list) return
    list.scrollIntoView?.({ block: 'nearest' })
    list.focus()
    if (list.getAttribute('aria-expanded') !== 'true') list.click()
  }, [asked, compareId])

  // A name that is being typed is a draft in its field (5.6): it stays through a change of the scenario from
  // elsewhere. When the what-if it names is gone (an undo, the agent, another tab), the field goes with it and
  // a toast says so. A what-if that comes back later is not a field again.
  if (renaming !== null && !whatIfs.some((whatIf) => whatIf.id === renaming.id)) {
    setRenaming(null)
    setGone({ scenario: renaming.scenario })
  }
  useEffect(() => {
    if (gone === null) return
    const { toast } = useUI.getState()
    if (openScenario().id === gone.scenario) toast('The what-if you were writing was removed by another change.')
    // Another scenario in hand is somebody's choice; a scenario that is no longer there was removed.
    else if (!scenariosOf(useDoc.getState().doc).some((one) => one.id === gone.scenario)) toast('The scenario you were writing was removed by another change.')
  }, [gone])

  const letGo = () => {
    stopWatching.current?.()
    stopWatching.current = null
    if (lit.current !== null && useRun.getState().spotlight === lit.current) useRun.getState().setSpotlight(null)
    lit.current = null
  }
  // Nothing stays lit: not when the tab goes away, and not when the row under the pointer does.
  useEffect(() => letGo, [listKey])

  /**
   * Lights what a what-if changes for as long as the pointer is on its row. Where the pointer is is asked of
   * the document at every move, not of the row: a row's own menu opens over it, and a row can go away under
   * the pointer (a rename, a delete), and neither tells the row that the pointer has left.
   */
  const light = (whatIf: WhatIf, row: HTMLElement) => {
    letGo()
    const shapes = litBy(whatIf, graph, doc)
    if (!shapes) return
    useRun.getState().setSpotlight(shapes)
    lit.current = useRun.getState().spotlight
    const moved = (e: PointerEvent) => {
      if (!row.isConnected || !(e.target instanceof Node) || !row.contains(e.target)) letGo()
    }
    document.addEventListener('pointermove', moved, true)
    document.documentElement.addEventListener('pointerleave', letGo)
    window.addEventListener('blur', letGo)
    stopWatching.current = () => {
      document.removeEventListener('pointermove', moved, true)
      document.documentElement.removeEventListener('pointerleave', letGo)
      window.removeEventListener('blur', letGo)
    }
  }

  const focusRow = (id: RowId) => {
    setCursor(id)
    radioOf(id)?.focus()
  }

  const onRowKey = (e: KeyboardEvent<HTMLElement>, id: RowId) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    const row = e.currentTarget
    const at = rowIds.indexOf(id)
    if ((e.target as HTMLElement).getAttribute('role') !== 'radio') {
      // On the button at the row's end: Arrow left goes back to the row. Its other keys are its own.
      if (e.key !== 'ArrowLeft' || (e.target as HTMLElement).getAttribute('aria-haspopup') !== 'menu') return
      radioOf(id)?.focus()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = rowIds[at + (e.key === 'ArrowDown' ? 1 : -1)]
      if (next !== undefined) focusRow(next)
    } else if (e.key === 'Home') {
      focusRow(rowIds[0])
    } else if (e.key === 'End') {
      focusRow(rowIds[rowIds.length - 1])
    } else if (e.key === 'ArrowRight') {
      const more = row.querySelector<HTMLElement>('button[aria-haspopup="menu"]')
      if (!more) return
      more.focus()
    } else if (e.key === 'Enter' || e.key === ' ') {
      putOnStage(id === NO_ROW ? null : id)
    } else {
      return
    }
    e.preventDefault()
    e.stopPropagation()
  }

  /** Where the keyboard is in the section: only the keyboard's focus is followed; a control the pointer pressed lets go of it by itself (the kit's rule). */
  const noteKeys = (e: FocusEvent<HTMLDivElement>) => {
    const el: HTMLElement = e.target
    held.current = null
    if (!el.matches(':focus-visible')) return
    const row = el.closest<HTMLElement>('[data-sim-row]')
    if (row) held.current = { el, on: 'row', index: rowIds.indexOf(row.dataset.simRow ?? '') }
    else if (el.closest('.sim-panel-first')) held.current = { el, on: 'first', index: 0 }
    else if (el.classList.contains('sim-panel-x')) held.current = { el, on: 'change', index: 0 }
  }

  const rowMenu = (whatIf: WhatIf): MenuItem[] => {
    const empty = whatIf.changes.length === 0
    const full = whatIfs.length >= WHAT_IF_LIMITS.whatIfs
    // The three of the specification (10.4) first, in its order; then, under a rule, the two the tab has beyond them.
    return [
      {
        id: 'rename',
        label: 'Rename',
        // Chosen from the keyboard, the menu has put the focus back on the row's button by now.
        onSelect: () => setRenaming({ id: whatIf.id, scenario: scenario.id, fromKeys: group.current?.contains(document.activeElement) ?? false }),
      },
      {
        id: 'adopt',
        label: WRITE_WHAT_IF_ROW,
        description: empty ? 'Nothing in it yet' : WRITE_WHAT_IF_DOES,
        disabled: empty,
        onSelect: () => adoptWhatIf(whatIf.id),
      },
      { id: 'delete', label: 'Delete', danger: true, onSelect: () => dropWhatIf(whatIf.id) },
      { type: 'separator' },
      {
        id: 'duplicate',
        label: 'Duplicate',
        ...(full ? { disabled: true, description: `A scenario holds ${WHAT_IF_LIMITS.whatIfs} what-ifs at most` } : {}),
        onSelect: () => copyWhatIf(whatIf.id),
      },
      {
        id: 'keep',
        label: KEEP_WHAT_IF_ROW,
        description: empty ? 'Nothing in it yet' : 'Every what-if is then tried with it',
        disabled: empty,
        onSelect: () => keepWhatIf(whatIf.id),
      },
    ]
  }

  const endRename = (byKey: boolean) => {
    if (renaming && byKey && renaming.fromKeys) focusNext.current = renaming.id
    setRenaming(null)
  }

  // The kept runs of this scenario, the newest first.
  const kept = factoryOf(doc)
    .kept.filter((run) => run.scenarioId === scenario.id)
    .reverse()
  // Nothing is compared with itself: the run on the stage is not among the choices.
  const choices: SelectOption[] = [
    ...(stagedId !== null ? [{ value: NO_WHAT_IF, label: 'No what-if' }] : []),
    ...whatIfs.filter((whatIf) => whatIf.id !== stagedId).map((whatIf) => ({ value: `${WHAT_IF}${whatIf.id}`, label: whatIf.name })),
    // A kept run that ended too big stays a choice and says so: the card then sets nothing beside it.
    ...kept.map((run) => ({ value: `${KEPT}${run.id}`, label: namedWithStop(run.name, run.outgrew), description: `Kept ${keptWords(run.keptAt)}`.trim() })),
    ...(scenario.changes.length > 0 ? [{ value: AS_DRAWN, label: 'As drawn', description: 'Without what this scenario changes' }] : []),
    { value: NOTHING, label: NO_OTHER_RUN },
  ]

  // The five ready-made what-ifs of the specification (10.6), in its order: the pure half lists them first and
  // marks what it has beyond them (`more`). Judged by the number in force, as the session then makes it: one
  // greyed here is one that would do nothing.
  const five = whatIfs.length === 0 ? offersFor(graph, [], { scenario, whatIf: null }).filter((offer) => offer.preset.more !== true) : []
  /** The chord of "Try a change here", which puts the cursor in the card for the selected shape: the registry's, when the command has one. */
  const chord = here.chord
  /** What the list of "Compared with" shows: the choice's own name as it is now, else the name the runtime gives the other run. */
  const compared = comparedChoice(comparing)
  const comparedWords = choices.find((choice) => choice.value === compared)?.label ?? comparing?.name ?? comparedName() ?? NO_OTHER_RUN

  return (
    <Section
      title="What if"
      collapsible
      open={open}
      onOpenChange={setOpen}
      className="sim-panel-whatifs"
      actions={<MenuButton size="sm" align="end" className="sim-panel-plus" icon={<Plus />} label="Add a what-if" items={whatIfMenuItems} />}
    >
      <LoadRestsOnUsual />
      <div
        ref={body}
        className="sim-panel-body"
        onFocus={noteKeys}
        onBlur={(e) => {
          // The keyboard has left the section by itself (Tab, Esc, a press elsewhere): nothing is held any more.
          if (e.target.isConnected && !e.currentTarget.contains(e.relatedTarget)) held.current = null
        }}
      >
        {whatIfs.length === 0 ? (
          <div className="sim-panel-first">
            <p className="sim-panel-note">
              Change one thing and see what it does.{' '}
              {chord ? (
                <>
                  Select a shape and press <Kbd chord={chord} />, or pick one:
                </>
              ) : (
                'Select a shape and change its numbers on the card, or pick one:'
              )}
            </p>
            <ul className="sim-panel-list" aria-label="Ready-made what-ifs">
              {five.map(({ preset, unfit }) => (
                <li key={preset.id} className="sim-panel-offer">
                  <Button size="sm" className="sim-panel-pick" disabled={unfit !== undefined} onClick={() => tryPreset(preset.id, [])}>
                    {preset.name}
                  </Button>
                  {unfit !== undefined && <span className="sim-panel-why">{unfit}</span>}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div
            ref={group}
            role="radiogroup"
            aria-label="What-ifs of this scenario"
            className="sim-panel-rows"
            onBlur={(e) => {
              // The keyboard has left the list: the next Tab into it lands on the one on the stage again.
              if (!e.currentTarget.contains(e.relatedTarget)) setCursor(null)
            }}
          >
            {rowIds.map((id) => {
              const whatIf = id === NO_ROW ? null : (whatIfs.find((one) => one.id === id) ?? null)
              const on = (whatIf?.id ?? null) === stagedId
              const name = whatIf ? whatIf.name : 'No what-if'
              const named = whatIf !== null && renaming?.id === whatIf.id
              return (
                <div key={id} className="sim-panel-entry">
                  <div
                    className={cx('sim-panel-row', on && 'is-on')}
                    data-sim-row={id}
                    onKeyDown={(e) => onRowKey(e, id)}
                    // A finger has no hover: a touch would light the shapes and nothing would put them out.
                    onPointerEnter={whatIf ? (e) => (e.pointerType === 'touch' ? undefined : light(whatIf, e.currentTarget)) : undefined}
                  >
                    {whatIf && named ? (
                      <>
                        <span className="sim-panel-mark" data-on={on || undefined} aria-hidden="true" />
                        <RenameField whatIf={whatIf} onDone={endRename} />
                      </>
                    ) : (
                      <RowRadio name={name} on={on} tabStop={id === stop} onPick={() => putOnStage(whatIf ? whatIf.id : null)} onFocus={() => setCursor(id)} />
                    )}
                    {whatIf && !named && (
                      <MenuButton size="sm" align="end" className="sim-panel-more" icon={<Ellipsis />} label={`Options for ${name}`} items={() => rowMenu(whatIf)} />
                    )}
                  </div>
                  {whatIf && on && (
                    <div className="sim-panel-changes">
                      {whatIf.changes.length === 0 ? (
                        <p className="sim-panel-note">Nothing in it yet.</p>
                      ) : (
                        <ul className="sim-panel-list" aria-label={`What ${name} changes`}>
                          {whatIfLines(whatIf, graph).map((line, index) => (
                            <li key={index} className="sim-panel-change">
                              <span className="sim-panel-line">{line}</span>
                              <IconButton size="sm" className="sim-panel-x" icon={<X />} label={`Take out: ${line}`} onClick={() => dropChange(whatIf.id, index)} />
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="sim-panel-add">
                        <Button size="sm" variant="ghost" onClick={() => (nothingSelected ? setAskedWith(selection) : useSimulate.getState().ask('here'))}>
                          Add a change
                        </Button>
                        {nothingSelected && askedWith === selection && (
                          <span role="status" className="sim-panel-why">
                            Select a shape first.
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
        {choices.length > 1 && (
          <div className="sim-panel-compare">
            {/* Folded, it still says what the run is compared with; unfolded, the list chooses something else. */}
            <Button
              size="sm"
              variant="ghost"
              className="sim-panel-fold"
              aria-expanded={comparingOpen}
              aria-controls={comparingOpen ? compareId : undefined}
              onClick={() => setComparingOpen(!comparingOpen)}
            >
              <span className="sim-panel-fold-name">Compared with</span>
              {!comparingOpen && <span className="sim-panel-fold-now">{comparedWords}</span>}
              <ChevronDown className="sim-panel-fold-mark" aria-hidden="true" />
            </Button>
            {comparingOpen && (
              // A run that is not among the choices (one kept for another scenario, a record in hand) is still named.
              <Select id={compareId} aria-label="Compared with" value={compared} options={choices} placeholder={comparedWords} onChange={compare} />
            )}
          </div>
        )}
      </div>
    </Section>
  )
}

/**
 * The radio of a row and the name beside it. A name too long for the row is cut off with an ellipsis, and is
 * then said in full by a tooltip, under the pointer and for the keyboard alike.
 */
function RowRadio({ name, on, tabStop, onPick, onFocus }: { name: string; on: boolean; tabStop: boolean; onPick: () => void; onFocus: () => void }) {
  const [cut, setCut] = useState(false)
  const measure = (radio: HTMLElement) => {
    const text = radio.querySelector<HTMLElement>('.sim-panel-whatif')
    setCut(text !== null && text.scrollWidth > text.clientWidth)
  }
  return (
    <Tooltip content={cut ? name : ''}>
      <div
        role="radio"
        aria-checked={on}
        // The tooltip repeats the name: it is the radio's name already, and is not read out a second time as its description.
        aria-label={cut ? name : undefined}
        tabIndex={tabStop ? 0 : -1}
        data-k-control=""
        className="sim-panel-radio"
        onClick={onPick}
        onPointerEnter={(e) => measure(e.currentTarget)}
        onFocus={(e) => {
          measure(e.currentTarget)
          onFocus()
        }}
      >
        <span className="sim-panel-mark" data-on={on || undefined} aria-hidden="true" />
        <span className="sim-panel-whatif">{name}</span>
      </div>
    </Tooltip>
  )
}

/** A what-if's name, being edited in its row. Enter (or leaving the field) takes what was typed; Escape leaves the name as it stands. */
function RenameField({ whatIf, onDone }: { whatIf: WhatIf; onDone: (byKey: boolean) => void }) {
  const { input, value, onChange, typed } = useNameDraft(whatIf.name)
  const finished = useRef(false)

  const finish = (keep: boolean, byKey: boolean) => {
    // Taking the focused field away can fire one more blur; the rename is over by then.
    if (finished.current) return
    finished.current = true
    if (keep && typed !== null) nameWhatIf(whatIf.id, typed)
    onDone(byKey)
  }

  return (
    <TextField
      ref={input}
      size="sm"
      className="sim-panel-rename"
      value={value}
      onChange={onChange}
      aria-label="Name of the what-if"
      maxLength={WHAT_IF_LIMITS.name}
      spellCheck={false}
      autoComplete="off"
      onBlur={() => finish(true, false)}
      onKeyDown={(e) => {
        // A key of an input method is its own: Enter accepts a candidate there, Escape takes one back.
        if (isImeKey(e.nativeEvent) || (e.key !== 'Enter' && e.key !== 'Escape')) return
        e.preventDefault()
        e.stopPropagation()
        finish(e.key === 'Enter', true)
      }}
    />
  )
}

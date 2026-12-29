import { useEffect, useMemo, useRef, useState } from 'react'
import { factoryGraph } from '../../../factory'
import { namesToKeep, sayFile, sayNotKept, sayPlaced, WORDS } from '../../../factory/traces'
import type { PlacingRow } from '../../../factory/traces'
import type { StationId } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { useGraphAsDrawn } from '../../lineCard/graphAsDrawn'
import { Button, Checkbox, Dialog, isImeKey } from '../../kit'
import { countNotKept, sayStillKept } from './keep'
import { NamesTable } from './NamesTable'
import { cancelAsking, finish } from './open'
import { placeOn, useTraces } from './store'
import type { Asking, Choices } from './store'
import { SAID } from './marks'
import { Said } from './Said'
import { listedWords } from './table'
import './traces.css'

/** What the box says: the names of the table stay with the diagram. */
export const KEEP_LABEL = 'Keep these with the diagram.'
/** What the foot says while the box is cleared. */
export const NOT_KEPT = 'Nothing is kept: the next trace asks again.'
/** What the foot says of the names a person leaves with no shape. */
export const LEFT_OUT_HERE = 'Names you leave with no shape are remembered in this browser.'

/**
 * The dialog of "Open a recorded run…" (docs/traces.md): what the file is, what was placed, and the one small
 * table in which a person says which names of the trace are which shapes. It opens by itself only when a name
 * of an agent, a tool or a model is new to the diagram, and from the tab ("Names of this trace…"). Mounted only
 * while it is open, so every opening starts afresh. Esc, Cancel, the cross and a press beside it leave
 * everything as it was.
 */
export function TraceDialog() {
  const open = useUI((s) => s.dialog === 'traces')
  const asking = useTraces((s) => s.asking)
  // Closed by something else than its own buttons (another dialog, another interface): nothing is left asked.
  useEffect(() => {
    if (!open && asking) useTraces.setState({ asking: null })
    if (open && !asking) useUI.getState().openDialog(null)
  }, [open, asking])
  return open && asking ? <OpenTraceDialog key={asking.id} asking={asking} /> : null
}

function OpenTraceDialog({ asking }: { asking: Asking }) {
  // The drawing may change under the dialog (a live change): the table follows it. The runtime reads the open
  // document once and hands the same graph out until the document is another one.
  useDoc((s) => s.doc)
  const [choices, setChoices] = useState<Choices>(asking.choices)
  const [keep, setKeep] = useState(true)
  const root = useRef<HTMLDivElement>(null)
  const graph = factoryGraph()
  // The table alone says the names that are drawn: a name is placed and kept by those of the file.
  const named = useGraphAsDrawn()
  const placed = useMemo(() => placeOn(asking.file, choices, graph), [asking.file, choices, graph])
  // What Enter will do, counted as the door counts it when it keeps: the table's own words are handed to the reader.
  const notKept = useMemo(() => countNotKept(keep ? namesToKeep(placed.placing, graph, { choices }).notKept : []), [keep, placed, graph, choices])

  // A choice was made in the table and nothing was pressed since: the next Enter opens, though the keyboard is
  // still on that row's choice (where Enter would open its list again).
  const justChose = useRef(false)
  const choose = (row: PlacingRow, shape: StationId | null): void => {
    const next = new Map(choices)
    next.set(row.key, shape)
    setChoices(next)
    justChose.current = true
  }
  const openIt = (): void => {
    if (placed.run === null) return
    finish(asking.file, choices, { keep, again: asking.again })
  }
  const latest = useRef({ openIt })
  useEffect(() => {
    latest.current = { openIt }
  })

  // Enter opens, wherever in the dialog the keyboard is, but on a control that takes Enter itself: a choice of
  // shapes (but right after a choice was made in it: below), a button, the fold.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter' || e.defaultPrevented || isImeKey(e) || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      const surface = root.current?.closest<HTMLElement>('[role="dialog"]')
      const target = e.target instanceof HTMLElement ? e.target : null
      if (!surface || !target || !(target === document.body || surface.contains(target))) return
      if (target.closest('button, [role="combobox"], [role="listbox"], a')) return
      e.preventDefault()
      latest.current.openIt()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  // Enter right after a choice opens too ("Choosing places every span of that name at once… Enter opens"): the
  // keyboard is then on the row's closed choice, which would take Enter for itself and open its list again. Heard
  // before the choice hears it. Any other key and any press end it: a choice a person comes to with Tab opens its
  // list with Enter as every choice does.
  useEffect(() => {
    const onKeyDownFirst = (e: KeyboardEvent): void => {
      const chose = justChose.current
      if (e.key !== 'Enter') {
        justChose.current = false
        return
      }
      if (!chose || isImeKey(e) || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      const surface = root.current?.closest<HTMLElement>('[role="dialog"]')
      const choice = e.target instanceof HTMLElement ? e.target.closest('[role="combobox"]') : null
      // An open list owns the keyboard: Enter chooses there.
      if (!surface || !choice || !surface.contains(choice) || choice.getAttribute('aria-expanded') === 'true') return
      justChose.current = false
      e.preventDefault()
      e.stopPropagation()
      latest.current.openIt()
    }
    const forget = (): void => {
      justChose.current = false
    }
    document.addEventListener('keydown', onKeyDownFirst, true)
    document.addEventListener('pointerdown', forget, true)
    return () => {
      document.removeEventListener('keydown', onKeyDownFirst, true)
      document.removeEventListener('pointerdown', forget, true)
    }
  }, [])

  // "Place…" on a row of the tab: the keyboard is on that row's choice.
  useEffect(() => {
    if (asking.at === null) return
    root.current?.querySelector<HTMLElement>('[data-at] button')?.focus({ preventScroll: false })
  }, [asking.at])

  const report = placed.report
  const none = report ? report.recorded.spans - report.recorded.placed : 0
  const footer = (
    <>
      <Button onClick={cancelAsking}>Cancel</Button>
      <Button variant="primary" shortcut="Enter" disabled={placed.run === null} onClick={openIt} data-autofocus={asking.at === null && placed.run !== null ? '' : undefined} data-testid="traces-open">
        {asking.again ? 'Place them' : 'Open it'}
      </Button>
    </>
  )

  return (
    <Dialog open onClose={cancelAsking} title={asking.again ? 'Names of this trace' : 'Open a recorded run'} width={640} footer={footer} className="traces-dialog">
      <div className="traces" ref={root} data-testid="traces-dialog">
        <p className="traces__head" data-testid="traces-head">
          {asking.file.madeUp && <>{WORDS.madeUp} </>}
          {report ? (
            <>
              <Said text={sayFile(report, SAID)} /> {sayPlaced(report.recorded, report.added)}
            </>
          ) : (
            placed.refusal
          )}{' '}
          {WORDS.here} {WORDS.utc}
        </p>
        <NamesTable rows={placed.placing.rows} graph={named} onChoose={choose} at={asking.at} />
        <div className="traces__foot">
          <div className="traces__keep" data-testid="traces-keep">
            <Checkbox checked={keep} onChange={setKeep} label={KEEP_LABEL} />
            <p className="traces__note">
              {keep ? (
                <>
                  {WORDS.keptNames} {LEFT_OUT_HERE}
                  {notKept.still > 0 && <> {sayStillKept(notKept.still)}</>}
                  {notKept.count > 0 && <> {sayNotKept(notKept.count, notKept.stays)}</>}
                </>
              ) : (
                NOT_KEPT
              )}
            </p>
          </div>
          {none > 0 && (
            <p className="traces__listed" data-testid="traces-listed">
              {listedWords(none)}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  )
}

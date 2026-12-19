import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'
import { tablePasted } from '../../commands/clipboard'
import { APPLY_THIS_TABLE, lockedBarsKeep } from '../../commands/defs/sankeyWords'
import { lockedBarsOf, readSankeys } from '../../model/sankey'
import { writeSankeyTableTyped } from '../../model/sankeyTable'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button } from '../kit/Button'
import { isImeKey } from '../kit/chord'
import { TextArea } from '../kit/TextField'
import type { SheetSubject } from './rows'
import { changes, othersGone, rawOf, rawPlan, readRaw } from './sankeyRaw'
import { applyRaw } from './sankeyRawApply'
import { keepRaw, rawKept, rawKeyOf } from './sankeyRawKept'
import { APPLY, NO_RAW_TABLE, NOT_APPLIED, NOT_AS_READ, RAW_TABLE, START_AGAIN } from './sankeyRawWords'
import { rawSaid } from './words'

/**
 * THE WHOLE SANKEY AS ONE TABLE OF TEXT that a person edits and pastes into. Nothing is written while they
 * type: the line under the field says what the reader of tables makes of the text as it stands, and Apply lays
 * it onto the Sankey in one step. Apply is dark while a line does not read, while the table is past a bound of
 * the reader, and while it would change nothing. The typed text is held outside the view until it is applied
 * or given up (./sankeyRawKept.ts).
 */

/** The chord that lays the table, as the registry writes it: the chord that keeps a field of several lines. */
const APPLY_CHORD = 'Mod+Enter'

/** The flavour of a clipboard that holds the cells of a sheet between tags. */
const TAGGED = 'text/html'

/** The most lines that the field shows before it scrolls, and the fewest. */
const LINES = { fewest: 6, most: 16 } as const

/** A table that was read from a clipboard, as the text to lay into the field: between other lines without its heading. */
function laidInto(text: string, from: number, to: number, table: string): { text: string; caret: number } {
  const [before, after] = [text.slice(0, from), text.slice(to)]
  const alone = before.trim() === '' && after.trim() === ''
  const rows = alone ? table : table.slice(table.indexOf('\n') + 1)
  const head = alone || before === '' || before.endsWith('\n') ? '' : '\n'
  const foot = alone || after === '' || after.startsWith('\n') ? '' : '\n'
  const laid = alone ? rows : `${before}${head}${rows}${foot}${after}`
  return { text: laid, caret: alone ? laid.length : before.length + head.length + rows.length }
}

/** Picks the bars of a Sankey where what the options were about went with the table: the person sees what the table made, and the options of those bars are one key away. */
function pickWhereGone({ of, id }: SheetSubject, sankey: ID): void {
  const { nodes, edges } = useDoc.getState().doc
  if (Object.hasOwn(of === 'bar' ? nodes : edges, id)) return
  const bars = readSankeys(useDoc.getState().doc).barsOf(sankey)
  useUI.getState().select({ nodeIds: bars.map((bar) => bar.id), edgeIds: [] })
}

export function SankeyRawView({ of, id }: SheetSubject) {
  const doc = useDoc((s) => s.doc)
  const { nodes, edges, sankeys } = doc
  const about = useMemo(() => rawOf({ nodes, edges, sankeys }, { of, id }), [nodes, edges, sankeys, of, id])
  const key = rawKeyOf(doc.id, about?.sankey ?? '')
  const own = about?.own ?? null
  const [typed, setTyped] = useState(() => (own ? rawKept(key, own.text) : undefined))
  /** Apply was asked and nothing of the table was laid: the sentence that says why. */
  const [notApplied, setNotApplied] = useState<string | null>(null)
  const text = typed ?? own?.text ?? ''
  const read = useMemo(() => readRaw(text), [text])
  const saidId = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  /** Where the caret stands once a pasted table is drawn. */
  const caret = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (caret.current === null) return
    field.current?.setSelectionRange(caret.current, caret.current)
    caret.current = null
  })
  const refused = typed !== undefined && read.is !== 'table'
  // The options close over a text that does not read only after they asked: what was closed without is not held.
  useEffect(() => () => void (refused && useUI.getState().dialog === null && keepRaw(key, undefined)), [key, refused])
  if (!about) return null
  if (!own) return <p className="sankey-raw__said">{NO_RAW_TABLE}</p>

  const plan = read.is === 'table' ? rawPlan(own.table, read.table) : undefined
  const ready = plan !== undefined && changes(plan)
  const hold = (next: string | undefined): void => {
    const now = next === own.text ? undefined : next
    setTyped(now)
    keepRaw(key, now === undefined ? undefined : { text: now, over: own.text })
    setNotApplied(null)
  }
  /** Lays the table. The keyboard goes to the field: the button that may have had it is dark now. */
  const apply = (): void => {
    if (!ready || read.is !== 'table') return
    const done = applyRaw(about.sankey, own.table, read.table)
    if (done === 'locked') return setNotApplied(lockedBarsKeep(lockedBarsOf(useDoc.getState().doc, about.sankey).length, APPLY_THIS_TABLE))
    if (done !== 'laid') return setNotApplied(done === 'differs' ? NOT_AS_READ : NOT_APPLIED)
    hold(undefined)
    pickWhereGone({ of, id }, about.sankey)
    field.current?.focus()
  }
  /** The table of the Sankey as it stands shows again. The keyboard goes to the field: the button that had it is gone. */
  const startAgain = (): void => {
    hold(undefined)
    field.current?.focus()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || isImeKey(e.nativeEvent)) return
    e.preventDefault()
    apply()
  }
  /** A table on the clipboard that reads whole is laid as rows of the field's own writing; anything else is pasted by the browser as the text it is. */
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>): void => {
    const table = tablePasted(e.clipboardData.getData('text/plain'), e.clipboardData.getData(TAGGED))
    if (!table.ok || table.leftOut.length > 0 || table.outside) return
    e.preventDefault()
    const { selectionStart, selectionEnd } = e.currentTarget
    const laid = laidInto(text, selectionStart, selectionEnd, writeSankeyTableTyped(table.rows, table.unit))
    caret.current = laid.caret
    hold(laid.text)
  }
  return (
    <div className="sankey-raw" data-testid="sankey-raw">
      <TextArea
        ref={field}
        className="sankey-raw__field"
        aria-label={RAW_TABLE}
        aria-describedby={saidId}
        rows={LINES.fewest}
        maxRows={LINES.most}
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        invalid={refused}
        value={text}
        onChange={hold}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />
      <p id={saidId} className={refused || notApplied !== null ? 'sankey-raw__said is-refused' : 'sankey-raw__said'} role="status">
        {notApplied ?? rawSaid(read, plan, plan && othersGone({ nodes, edges, sankeys }, about.sankey, plan))}
      </p>
      <div className="sankey-raw__foot">
        {typed !== undefined && (
          <Button size="sm" onClick={startAgain}>
            {START_AGAIN}
          </Button>
        )}
        <Button size="sm" variant="primary" shortcut={APPLY_CHORD} disabled={!ready} onClick={apply}>
          {APPLY}
        </Button>
      </div>
    </div>
  )
}

import { Fragment, useState } from 'react'
import { PALETTE } from '../../model/defaults'
import { oneUndoStep } from '../inspector/bind'
import { isMixed } from '../inspector/mixed'
import { Button, ColorPanel, Tooltip } from '../kit'
import { ruleOf } from './pair'
import type { Pair, Repainted, Row, RowState } from './pair'
import { AS_DRAWN, asDrawnSays, CHIP, makersIconSays, MIXED_WORD, NO_TEXT, RESTS, ROW_WORDS, SHIFT_SAYS, TEXT_PAINTS } from './words'
import { paintAsDrawn, patchByRule } from './write'

/**
 * What the chip opens: a row for each thing of the selected shapes that takes a colour, each under its word and
 * each the kit's palette as it is (the colours, a code, the system's picker; "Auto" for a name or a mark,
 * "Default" for a background). A
 * choice in a row writes to the shapes that have the row and to no other, each by the rule of a shape's two
 * colours, as ONE undo step however many they are, and the chooser stays open for the next: a click or Space
 * tries, Enter keeps and closes. Where the window has no room for every row clear of the bar and the shapes
 * (./stand.ts), one row is open at a time under the rows' words.
 */

/**
 * "As drawn": the selected pictures that wear chosen colours get the ones they were drawn in. It is the last thing
 * of its row: Tab from a row's colours goes on to the next row's, never onto a button that takes a choice back.
 */
function AsDrawn({ repainted }: { repainted: Repainted }) {
  return (
    <Tooltip content={asDrawnSays(repainted.makers)}>
      <Button
        size="sm"
        className="shapecol__asdrawn"
        onClick={(e) => {
          // The button goes away with the colours it takes back: the keyboard stays in the chooser, where Esc and Tab are still the chooser's.
          e.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus()
          paintAsDrawn(repainted.ids)
        }}
      >
        {AS_DRAWN}
      </Button>
    </Tooltip>
  )
}

/** A row's word, with the small words that say what it paints and whether the shapes differ in it. */
function RowWord({ row, says }: { row: Row; says?: string }) {
  return (
    <div className="shapecol__word">
      <span className="shapecol__name">{ROW_WORDS[row]}</span>
      {says && <span className="shapecol__says">{says}</span>}
    </div>
  )
}

/** The small words of a row: what "Text" paints, and "Mixed" where the shapes differ in the colour. */
function saysOf(state: RowState): string | undefined {
  const words = [state.paints && TEXT_PAINTS[state.paints], isMixed(state.value) && MIXED_WORD].filter(Boolean)
  return words.length > 0 ? words.join(' · ') : undefined
}

function PaletteRow({ state, repainted, close }: { state: RowState; repainted?: Repainted; close: () => void }) {
  return (
    <div className={repainted ? 'shapecol__row shapecol__row--asdrawn' : 'shapecol__row'} data-row={state.row}>
      <RowWord row={state.row} says={saysOf(state)} />
      <ColorPanel
        // The kit's palette has no "mixed" state: a value that is no colour ticks none, which is the reading wanted.
        value={isMixed(state.value) ? MIXED_WORD : state.value}
        unchosen={state.unchosen}
        onChange={(colour) => patchByRule(state.ids, ruleOf(state.row, colour))}
        {...oneUndoStep}
        label={ROW_WORDS[state.row]}
        swatches={PALETTE}
        allowAuto={state.row !== 'background'}
        autoPreview={state.auto}
        first={state.first}
        close={close}
      />
      {repainted && <AsDrawn repainted={repainted} />}
    </div>
  )
}

/** A row no selected shape has ("Background" over texts, "Text" over a picture with no mark): its word and why it rests, in place of a palette. */
function RestingRow({ row, why }: { row: Row; why: string }) {
  return (
    <div className="shapecol__row shapecol__row--resting" role="group" aria-label={ROW_WORDS[row]} aria-disabled="true" data-row={row}>
      <RowWord row={row} />
      <p className="shapecol__why">{why}</p>
    </div>
  )
}

const hasText = (pair: Pair): boolean => pair.rows.some((state) => state.row === 'text')

/** The rows' words in a line: a press on one opens its row in place of the one that was open. */
function RowTabs({ rows, open, onOpen }: { rows: readonly RowState[]; open: Row; onOpen: (row: Row) => void }) {
  return (
    <div className="shapecol__tabs" role="tablist" aria-label={CHIP}>
      {rows.map(({ row }) => (
        <button key={row} type="button" role="tab" className="shapecol__tab" aria-selected={row === open} data-row={row} onClick={() => onOpen(row)}>
          {ROW_WORDS[row]}
        </button>
      ))}
    </div>
  )
}

/** What is said once under the rows: of a maker's icon among the shapes, and of the quick way to the text's colour. */
function footLines(pair: Pair, quickFills: boolean): string[] {
  const lines: string[] = []
  if (pair.makersIcons > 0) lines.push(makersIconSays(pair.makersIcons))
  if (quickFills && hasText(pair)) lines.push(SHIFT_SAYS)
  return lines
}

interface ChooserProps {
  pair: Pair
  /** One row open at a time, where every row at once would lie on the bar or on a selected shape. */
  oneRow: boolean
  /** The bar has the quick fills beside the chip: a press with Shift on one colours the text. */
  quickFills: boolean
  close: () => void
}

export function Chooser({ pair, oneRow, quickFills, close }: ChooserProps) {
  const [asked, setAsked] = useState<Row>()
  const tabbed = oneRow && pair.rows.length > 1
  // The row a person asked for, while the selection still has it; else the first.
  const open = pair.rows.find((state) => state.row === asked) ?? pair.rows[0]
  const shown = tabbed ? [open] : pair.rows
  // "As drawn" stands with "Text", the row it most often undoes; in the first row shown where that one is not.
  const withAsDrawn = pair.repainted && (shown.find((state) => state.row === 'text') ?? shown[0])
  const foot = footLines(pair, quickFills)
  return (
    <>
      {pair.resting && <RestingRow row="background" why={RESTS[pair.resting]} />}
      {tabbed && <RowTabs rows={pair.rows} open={open.row} onOpen={setAsked} />}
      {shown.map((state) => (
        <Fragment key={state.row}>
          <PaletteRow state={state} repainted={state === withAsDrawn ? pair.repainted : undefined} close={close} />
          {/* Where the row "Text" would stand: under "Background", which every shape with nothing written on it has. */}
          {state.row === 'background' && !hasText(pair) && <RestingRow row="text" why={NO_TEXT} />}
        </Fragment>
      ))}
      {foot.length > 0 && (
        <footer className="shapecol__foot">
          {foot.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </footer>
      )}
    </>
  )
}

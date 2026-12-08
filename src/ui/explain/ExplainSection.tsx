import { useId, useMemo, useState } from 'react'
import type { FocusEvent, ReactNode } from 'react'
import { runCommand } from '../../commands/registry'
import { explainedSelection, explainLabel, shownCounts, wordsOf } from '../../model/explanation'
import type { ArchDocument, EdgeItem, Explanation as Explained, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { KeptSection } from '../inspector/KeptSection'
import { PART } from '../inspector/partNames'
import { commandAllows } from '../inspector/quickActions'
import { Button, Select, Tooltip } from '../kit'
import type { SelectOption } from '../kit'
import { EXPLAIN_REMOVE, EXPLAIN_WRITE, explainSame } from './commands'
import { Explanation } from './Explanation'
import { rowLabel, sameOfSelection } from './same'
import type { SameRow } from './same'
import { ALSO_USE, existingLabel, noneLeft, REMOVE, sameHint, SECTION, SEVERAL_SHOWN, SHOW_ALL, SHOW_LESS, shownBySentence, USE_EXISTING, whereItShows } from './words'

/**
 * The side panel's first section, in both interfaces: the explanation of whatever is selected, so that the
 * panel reads as the card does (what it is, then a person's own words). It takes little room, since the fields
 * a factory is built with stand under it: with no explanation ONE row, the button that writes one (where it
 * will show is the button's tooltip) and, where the drawing has explanations, the list of them; with one, the
 * button that edits it and three lines of it. "Show all" gives the whole of it, how many items show it and,
 * for one shape, the shapes that are the same. "Remove" stands in the section's head. With nothing selected
 * the section is not in the panel; how it was folded is kept for when it is back.
 *
 * The buttons run the commands of ./commands.ts, which act on the selection.
 */
export function ExplainSection({ nodes, edges, bare = false }: { nodes: NodeItem[]; edges: EdgeItem[]; bare?: boolean }) {
  // Who shows an explanation, and which shapes are alike, can change with any edit anywhere in the document.
  const doc = useDoc((s) => s.doc)
  const nodeIds = useMemo(() => nodes.map((node) => node.id), [nodes])
  const edgeIds = useMemo(() => edges.map((edge) => edge.id), [edges])
  if (nodes.length === 0 && edges.length === 0) return null
  const shows = explainedSelection(doc, nodeIds, edgeIds)
  const { only, same } = sameOfSelection(doc, nodeIds, edgeIds)
  const remove = shows.explained > 0 && (
    <Button size="sm" variant="ghost" disabled={!commandAllows(EXPLAIN_REMOVE)} onClick={() => void runCommand(EXPLAIN_REMOVE)}>
      {REMOVE}
    </Button>
  )
  const write = (
    <Button disabled={!commandAllows(EXPLAIN_WRITE)} onClick={() => void runCommand(EXPLAIN_WRITE)}>
      {explainLabel(doc, nodeIds, edgeIds)}
    </Button>
  )
  // `data-part` names the body as a part of what a shape has (inspector/partNames.ts).
  const body = (
    <div className="explain-section" data-testid="explain-section" data-part={PART.explain}>
      {shows.shared ? (
        // Every selected item shows it, so the selected and the others are all that show it.
        <Shown explanation={shows.shared} items={shows.explained + shows.others} write={write} same={same?.rows} />
      ) : (
        <div className="explain-section__row">
          <Tooltip content={shows.explained > 0 ? SEVERAL_SHOWN : whereItShows(shows, only)}>{write}</Tooltip>
          {shows.explained === 0 && <Existing doc={doc} nodeIds={nodeIds} edgeIds={edgeIds} />}
        </div>
      )}
      {/* With no section round the body there is no head for "Remove": it stands under the rows. */}
      {bare && remove}
    </div>
  )
  // `bare`: for a view that has a frame of its own for this part.
  return bare ? (
    body
  ) : (
    <KeptSection fold="explanation" title={SECTION} actions={remove}>
      {body}
    </KeptSection>
  )
}

/**
 * The explanation the selection shows: three lines of it, and behind "Show all" the whole of it, how many
 * items show it and the rows of "Also use it for". Asked for one explanation, the whole is shown until another
 * explanation is selected.
 */
function Shown({ explanation, items, write, same }: { explanation: Explained; items: number; write: ReactNode; same: SameRow[] | undefined }) {
  const [wholeOf, setWholeOf] = useState<ID | null>(null)
  const whole = wholeOf === explanation.id
  /** A link under the three lines that the keyboard has walked onto is shown, with all that stands round it. */
  const showWhatHasTheKeyboard = (e: FocusEvent<HTMLDivElement>): void => {
    const lines = e.currentTarget
    const under = e.target.getBoundingClientRect().bottom > lines.getBoundingClientRect().bottom
    // A browser that cannot clip scrolls the three lines away to show the link: they are laid back.
    if (under || lines.scrollTop > 0) setWholeOf(explanation.id)
    lines.scrollTop = 0
  }
  return (
    <>
      <div className="explain-section__row">
        {write}
        <Button variant="ghost" aria-expanded={whole} onClick={() => setWholeOf(whole ? null : explanation.id)}>
          {whole ? SHOW_LESS : SHOW_ALL}
        </Button>
      </div>
      <div className="explain-section__words" data-whole={whole} onFocus={whole ? undefined : showWhatHasTheKeyboard}>
        <Explanation blocks={explanation.blocks} live />
      </div>
      {whole && <p className="insp-note">{shownBySentence(items)}</p>}
      {whole && same && <Same rows={same} />}
    </>
  )
}

/**
 * The explanations the drawing has, to show one of them on the selection too: those an item shows that a person
 * can reach (one kept with a diagram whose shape was deleted is offered to nobody). Nothing where there is none.
 */
function Existing({ doc, nodeIds, edgeIds }: { doc: ArchDocument; nodeIds: ID[]; edgeIds: ID[] }) {
  const options = useMemo((): Array<SelectOption<ID>> => {
    const counts = shownCounts(doc)
    return Object.values(doc.explanations ?? {}).flatMap((explanation) => {
      const items = counts.get(explanation.id) ?? 0
      return items === 0 ? [] : [{ value: explanation.id, label: existingLabel(wordsOf(explanation.blocks), items) }]
    })
  }, [doc])
  if (options.length === 0) return null
  return <Select value={null} options={options} placeholder={USE_EXISTING} aria-label={USE_EXISTING} onChange={(id) => useDoc.getState().explain(nodeIds, edgeIds, id)} />
}

/** "Also use it for": the four ways of being the same, each a button that says how many shapes it would change. */
function Same({ rows }: { rows: SameRow[] }) {
  const heading = useId()
  return (
    <div className="explain-section__same" role="group" aria-labelledby={heading}>
      <p id={heading} className="insp-subhead">
        {ALSO_USE}
      </p>
      {rows.map((row) => (
        <Tooltip key={row.by} content={row.pending.length === 0 ? `${noneLeft(row.alike)}.` : `${sameHint(row.pending.length, row.replaces)}.`}>
          <Button size="sm" disabled={row.pending.length === 0 || !commandAllows(explainSame(row.by))} onClick={() => void runCommand(explainSame(row.by))}>
            {rowLabel(row)}
          </Button>
        </Tooltip>
      ))}
    </div>
  )
}

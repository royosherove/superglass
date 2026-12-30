import { useId, useMemo } from 'react'
import { getCommand } from '../../commands/registry'
import { canEnter, countLinks } from '../../model/diagrams'
import type { ArchDocument, ID, NodeItem, SubDiagram } from '../../model/types'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { PUT_COPY, PUT_TITLE } from '../insideCopy/insideCopyWords'
import { InsideCopyPlace } from '../insideCopy/InsideCopyPlace'
import { WaysList } from '../inside/WaysList'
import { Button, Field, Select, Tooltip } from '../kit'
import type { SelectOption } from '../kit'
import { chordOf } from './bind'
import { applyHint, diagramInside, linkableDiagrams, matchText, removeHint, similarRows, usageText } from './diagramLinks'
import type { SimilarRow } from './diagramLinks'
import { renameDiagram, shareDiagram } from './edits'
import { NameField } from './fields'
import { DiagramGlyph } from './glyphs'
import { commandAllows, quick, runOr } from './quickActions'

/**
 * The "Diagram inside" section, shown for one selected shape: a shape can explode into a diagram of its own
 * (docs/ARCHITECTURE.md §4.10). Without one it offers to create it or to share one that exists; with one it
 * names it, opens it, gives it to the shapes like this one and takes it away again.
 *
 * The buttons run the diagram commands, which act on the selection: this shape is the selection for as long
 * as the section shows it.
 */
export function DiagramInside({ node }: { node: NodeItem }) {
  // Who shares a diagram, and which shapes are alike, can change with any edit anywhere in the document.
  const doc = useDoc((s) => s.doc)
  const diagram = diagramInside(doc, node)
  return diagram ? <Inside doc={doc} node={node} diagram={diagram} /> : <Nothing doc={doc} nodeId={node.id} />
}

/* ------------------------------------------------------------ no diagram */

function Nothing({ doc, nodeId }: { doc: ArchDocument; nodeId: ID }) {
  const existing = useMemo(
    (): Array<SelectOption<ID>> =>
      linkableDiagrams(doc).map((diagram) => ({ value: diagram.id, label: diagram.name, icon: <DiagramGlyph /> })),
    [doc],
  )
  const workspace = useRemote((s) => s.connected)
  return (
    <>
      <p className="insp-note">Give this shape a diagram of its own: explode it to show what is inside.</p>
      <Button
        icon={<DiagramGlyph />}
        shortcut={chordOf('diagram.create')}
        disabled={!commandAllows('diagram.create')}
        onClick={quick.createDiagram}
      >
        Create a diagram inside
      </Button>
      {existing.length > 0 && (
        <Field label="Use an existing diagram" stack>
          <Select
            value={null}
            options={existing}
            placeholder="Choose a diagram"
            onChange={(diagramId) => shareDiagram([nodeId], diagramId)}
          />
        </Field>
      )}
      {workspace && getCommand(PUT_COPY) && (
        <Button disabled={!commandAllows(PUT_COPY)} onClick={() => runOr(PUT_COPY, () => {})}>
          {PUT_TITLE}
        </Button>
      )}
    </>
  )
}

/* ----------------------------------------------------------- has a diagram */

function Inside({ doc, node, diagram }: { doc: ArchDocument; node: NodeItem; diagram: SubDiagram }) {
  const links = countLinks(doc, diagram.id)
  const rows = similarRows(doc, node)
  // A shape that sits inside its own diagram (it was pasted there) cannot open it: one is already in it.
  const enterable = canEnter(doc, node.id)
  // Nothing opens while the stage is between two diagrams. Subscribed, so "Open" comes back when that is over.
  const moving = useUI((s) => s.diagramTransition !== null)
  const heading = useId()
  return (
    <>
      <Field label="Name" hint={usageText(links)}>
        <NameField key={diagram.id} value={diagram.name} onCommit={(name) => renameDiagram(diagram.id, name)} />
      </Field>
      <InsideCopyPlace node={node} />
      <Button
        icon={<DiagramGlyph />}
        shortcut={chordOf('diagram.open')}
        disabled={!enterable || moving || !commandAllows('diagram.open')}
        onClick={quick.openDiagram}
      >
        Open
      </Button>
      {!enterable && <p className="insp-note">This is the diagram you are in.</p>}
      <WaysList nodeId={node.id} />
      <div className="insp-similar" role="group" aria-labelledby={heading}>
        <p id={heading} className="insp-subhead">
          Also use it for
        </p>
        {rows.map((row) => (
          <Similar key={row.by} row={row} />
        ))}
      </div>
      {getCommand('diagram.unwrap') && <Button shortcut={chordOf('diagram.unwrap')} disabled={!commandAllows('diagram.unwrap')} onClick={() => runOr('diagram.unwrap', () => {})}>Unwrap</Button>}
      <Tooltip content={removeHint(links)} shortcut={chordOf('diagram.remove')}>
        <Button variant="danger" disabled={!commandAllows('diagram.remove')} onClick={quick.removeDiagram}>
          Remove the diagram inside
        </Button>
      </Tooltip>
    </>
  )
}

/** One meaning of "the same": how many other shapes match, and a button that gives them this diagram too. */
function Similar({ row }: { row: SimilarRow }) {
  const command = `diagram.applySimilar.${row.by}`
  const applied = row.matches > 0 && row.pending.length === 0
  return (
    <Field label={row.label}>
      <span className="insp-similar__count">{matchText(row)}</span>
      <Tooltip content={applyHint(row)} shortcut={chordOf(command)}>
        <Button
          size="sm"
          aria-label={`${applied ? 'Applied' : 'Apply'} to shapes ${row.which}`}
          disabled={row.pending.length === 0 || !commandAllows(command)}
          onClick={() => quick.applyDiagram(row.by)}
        >
          {applied ? 'Applied' : 'Apply'}
        </Button>
      </Tooltip>
    </Field>
  )
}

import { useEffect, useState } from 'react'
import { runCommand } from '../../commands/registry'
import { changedInCopy } from '../../model/copyNote'
import type { ChangedHere } from '../../model/copyNote'
import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import type { ArchDocument, NodeItem } from '../../model/types'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { Button, cx } from '../kit'
import { readWorkspaceNames, useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { copyInside, copyOnStage } from './copyInHand'
import type { CopyInHand } from './copyInHand'
import { UPDATE_COPY } from './insideCopyWords'
import { BRING, copyLine } from './updateCopySaid'
import './insideCopy.css'

/** How long the drawing has to stand still before the copy is held against its note again, in ms: every thing of it is read for that. */
const STANDS_STILL = 300

function changedNow(doc: ArchDocument, { id }: CopyInHand): ChangedHere | undefined {
  const flat = flattenToRoot(doc)
  const copy = subDiagramsOf(flat)[id]
  return copy && changedInCopy(flat, copy)
}

/** "A copy of “Bakery”. 2 shapes changed here.", with the button that brings it up to date where the page has a workspace. */
export default function InsideCopyLine({ node }: { node?: NodeItem }) {
  const doc = useDoc((s) => s.doc)
  const copy = node ? copyInside(doc, node) : copyOnStage(doc)
  const workspace = useRemote((s) => s.connected)
  const named = useWorkspaceNames((s) => s.names)
  const [changed, setChanged] = useState(() => copy && changedNow(doc, copy))

  useEffect(() => {
    if (workspace && useWorkspaceNames.getState().names === undefined) void readWorkspaceNames()
  }, [workspace])
  useEffect(() => {
    const timer = setTimeout(() => {
      const now = useDoc.getState().doc
      const same = node ? copyInside(now, now.nodes[node.id]) : copyOnStage(now)
      setChanged(same && changedNow(now, same))
    }, STANDS_STILL)
    return () => clearTimeout(timer)
  }, [doc, node])

  if (!copy) return null
  return (
    <div className={cx('inside-copy', !node && 'inside-copy--stage')} data-testid="inside-copy">
      <p className="insp-note">{copyLine(named?.get(copy.of) ?? copy.of, copy.part, changed ?? undefined)}</p>
      {workspace && <Button onClick={() => void runCommand(UPDATE_COPY)}>{`${BRING}…`}</Button>}
    </div>
  )
}

import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { visibleNodes } from '../model/layers'
import type { ArchDocument, NodeItem } from '../model/types'
import { flowIsAnimating } from '../sim/pulse'
import { useDoc } from '../store/docStore'
import { leavingNodes } from './liveChanges'
import { ShapeNames } from './names/ShapeNames'
import { followLabelView } from './nodes/labelView'
import { LeavingNodeMesh, NodeMesh } from './nodes/NodeMesh'
import type { Leaving } from './nodes/NodeMesh'
import { wasOnStage } from './nodes/onStage'

/** A shape that was just removed and is drawn while it fades out. */
interface Ghost {
  node: NodeItem
  /** The document it was last part of. */
  doc: ArchDocument
  leaving: Leaving
}

/**
 * Every shape on a visible layer, and for a moment every shape that was just removed (docs/ARCHITECTURE.md
 * 4.15). This component only knows which shapes exist: the list of ids keeps its identity while it is
 * unchanged, so editing a shape re-renders that shape alone (see NodeMesh).
 */
export function NodesView() {
  const ids = useDoc(useShallow((s) => visibleNodes(s.doc).map((n) => n.id)))
  const ghosts = useRef(new Map<NodeItem, Ghost>())
  const [leaving, setLeaving] = useState<Ghost[]>([])

  useFrame(({ invalidate, camera }) => {
    // Shapes pulse as packets arrive. The canvas draws on demand, so keep it drawing while that is going on.
    if (flowIsAnimating()) invalidate()
    // Names turn to face the reader as the camera goes round and comes down (see labelView.ts).
    followLabelView(camera)

    // What was just removed is read every frame; React hears of it only when a shape starts or stops leaving.
    const gone = leavingNodes()
    const known = ghosts.current
    if (gone.length === 0 && known.size === 0) return
    let changed = false
    const still = new Set<NodeItem>()
    for (const { node, doc, progress } of gone) {
      const ghost = known.get(node)
      if (ghost) ghost.leaving.progress = progress
      else if (wasOnStage(node, doc)) {
        known.set(node, { node, doc, leaving: { progress } })
        changed = true
      } else continue
      still.add(node)
    }
    for (const node of known.keys()) {
      if (still.has(node)) continue
      known.delete(node)
      changed = true
    }
    if (changed) setLeaving([...known.values()])
  })

  return (
    <group>
      {ids.map((id) => (
        <NodeMesh key={id} id={id} />
      ))}
      {leaving.map((ghost) => (
        <LeavingNodeMesh key={`leaving:${ghost.node.id}`} node={ghost.node} doc={ghost.doc} leaving={ghost.leaving} />
      ))}
      {/* The shapes' readable names, where the drawing's own are too small to read (src/scene/names). */}
      <ShapeNames />
    </group>
  )
}

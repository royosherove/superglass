import { lazy, Suspense } from 'react'
import type { NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { copyInside, copyOnStage } from './copyInHand'

const Line = lazy(() => import('./InsideCopyLine'))

/**
 * Where the panel names the diagram inside a shape, or shows the open one with nothing selected: of which diagram it
 * is a copy. Nothing for a diagram that is none. What it says comes with the first copy that is met.
 */
export function InsideCopyPlace({ node }: { node?: NodeItem }) {
  const id = useDoc((s) => (node ? copyInside(s.doc, node) : copyOnStage(s.doc))?.id)
  return id === undefined ? null : (
    <Suspense fallback={null}>
      <Line key={id} node={node} />
    </Suspense>
  )
}

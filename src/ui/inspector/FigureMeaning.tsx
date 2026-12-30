import { Suspense, useEffect } from 'react'
import { conceptById } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { Button, fetchedBody, Field, Popover } from '../kit'
import { IT_IS_A, LIST_NAME, NOTHING_SAID } from './figureMeaningWords'
import './figureMeaning.css'

const { Body, fetchBody } = fetchedBody(() => import('./FigureMeaningBody'))

/**
 * "It is a": what a figure of parts is, said on a button that opens the list of every ready-made shape. A choice
 * says what the figure is and leaves it as it is drawn. The list is a chunk of its own, asked for when the row
 * comes on the screen.
 */
export function FigureMeaning({ node }: { node: NodeItem }) {
  useEffect(fetchBody, [])
  const said = conceptById(node.concept)?.name ?? node.concept ?? NOTHING_SAID
  return (
    <Field label={IT_IS_A}>
      <Popover
        label={LIST_NAME}
        align="end"
        className="figure-meaning"
        trigger={<Button aria-label={`${IT_IS_A}: ${said}`}>{said}</Button>}
      >
        {({ close }) => (
          <Suspense fallback={null}>
            <Body node={node} onDone={close} />
          </Suspense>
        )}
      </Popover>
    </Field>
  )
}

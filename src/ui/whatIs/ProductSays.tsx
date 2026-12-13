import { useMemo } from 'react'
import { MAKERS_PAGE } from '../../model/productFacts'
import type { ProductFacts } from '../../model/productFacts'
import type { ExplanationBlock } from '../../model/types'
import { Explanation } from '../explain/Explanation'

/** What a named product is, then the line of the link to its maker's page, as the blocks of an explanation. */
const blocksOf = ({ is, page }: ProductFacts): ExplanationBlock[] => [
  { block: 'text', runs: [{ text: is }] },
  { block: 'text', runs: [{ text: MAKERS_PAGE, link: page }] },
]

/**
 * What a card says of a shape that is a named product (`productOf` of ./when.ts), in the place of the kind's one
 * sentence: what the product is in two sentences, which say what that sentence says and more, and on a line of
 * its own the link to its maker's page. The renderer of an explanation draws them, so the link is the app's one
 * link to another site and no second kind: it opens a new tab with no referrer and no handle on the app's
 * window, its address passes `linkOf` as it is drawn, and it says where it goes.
 */
export function ProductSays({ product }: { product: ProductFacts }) {
  const blocks = useMemo(() => blocksOf(product), [product])
  return (
    <div className="whatis__product">
      <Explanation blocks={blocks} live />
    </div>
  )
}

import { useMemo } from 'react'
import { MAKERS_PAGE } from '../../model/productFacts'
import type { ProductFacts } from '../../model/productFacts'
import type { ExplanationBlock } from '../../model/types'
import { useCut } from '../explain/cut'
import { Explanation } from '../explain/Explanation'

/** What a named product is, and the line of the link to its maker's page, each as the one block of an explanation. */
const blocksOf = ({ is, page }: ProductFacts): { is: ExplanationBlock[]; page: ExplanationBlock[] } => ({
  is: [{ block: 'text', runs: [{ text: is }] }],
  page: [{ block: 'text', runs: [{ text: MAKERS_PAGE, link: page }] }],
})

/**
 * What a card says of a shape that is a named product (`productOf` of ./when.ts), in the place of the kind's one
 * sentence: what the product is in two sentences, which say what that sentence says and more, and on a line of
 * its own the link to its maker's page. The renderer of an explanation draws them, so the link is the app's one
 * link to another site and no second kind: it opens a new tab with no referrer and no handle on the app's
 * window, its address passes `linkOf` as it is drawn, and it says where it goes. The two sentences stand in a
 * box of their own (`.whatis__is`), which gives way first where a card has no room and says when it is cut, so
 * that the sheet fades its end (./whatIs.css); the line of the link is whole wherever it is drawn.
 */
export function ProductSays({ product }: { product: ProductFacts }) {
  const { is, page } = useMemo(() => blocksOf(product), [product])
  const { box, cut } = useCut()
  return (
    <div className="whatis__product">
      <div ref={box} className="whatis__is" data-cut={cut}>
        <Explanation blocks={is} live />
      </div>
      <Explanation blocks={page} live />
    </div>
  )
}

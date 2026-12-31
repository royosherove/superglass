import { layHandedPictures } from '../../../art/registry'
import type { Artwork } from '../../../art/parse'
import { brandTypeOf, pageMeasuresIn } from '../../../look/brandType'
import { planAsked } from './planAsked'
import type { PlanAsked } from './planAsked'

/**
 * The worker that reckons one plan of Arrange or Tidy beside the page (./besidePage.ts makes it and ends it). It is
 * handed what the plan reads of the page besides the drawing: the pictures of its shapes, whose outlines the
 * connectors meet. The words are measured in the font of the drawing, as on its page. What a plan throws ends the
 * worker with an error, and the page reckons the plan itself.
 */

/** What the page sends. */
export interface ToWorker {
  asked: PlanAsked
  pictures: ReadonlyMap<string, Artwork | null>
}

addEventListener('message', ({ data: { asked, pictures } }: MessageEvent<ToWorker>) => {
  layHandedPictures(pictures)
  pageMeasuresIn(() => brandTypeOf(asked.doc.settings))
  postMessage(planAsked(asked))
})

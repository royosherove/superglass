import type { ScreenRect } from '../../../ui/inspector/anchor'

/**
 * What stands over the stage of an embedded diagram and does not yield to the card of a shape: the bar of the
 * reader (../readerBar.tsx) and the plate of a reader who is inside a shape (../insidePlate.tsx), each found by
 * its role, and the line that tells a reader why a press opened nothing, for as long as it is told (the same
 * file: it has no role, so it is found by its mark), and a list that the bar has open under one of its words
 * (../layerTicks.tsx), found by its mark too. One more thing that stands is one more entry.
 */
const STANDS = ['[role="toolbar"]', '[role="group"]', '[data-unopened]', '[data-open-list]']

/** The boxes of what stands in a page now, in the frame. A bar that is not drawn stands all the same: it comes when the pointer is over the frame. */
export const boxesThatStand = (page: Document): ScreenRect[] => [...page.querySelectorAll(STANDS.join(', '))].map((stood) => stood.getBoundingClientRect())

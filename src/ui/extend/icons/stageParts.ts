/**
 * The parts of the screen the plate that offers a repaint keeps off (./platePlace.ts), each found by the mark
 * its own component gives it. They are other seats' names, written here once for the plate:
 * ./stageParts.test.ts holds each to the file that draws it, so that a mark renamed there turns a test red
 * here, and not the plate onto a card.
 */
export const STAGE_PARTS = {
  /** src/App.tsx */
  stage: '.app__stage',
  /** src/App.tsx: the side panel, which floats over the stage in a narrow window (src/styles/shell.css). */
  side: '.app__side',
  /** src/ui/chrome/DiagramBreadcrumb.tsx */
  crumbs: '[data-testid="diagram-breadcrumb"]',
  /** src/ui/factory/StageCard.tsx: the open view's card. */
  card: '[data-testid="stage-card"]',
  /** ../OfferCardBody.tsx: core's corner. */
  corner: '.xt-corner',
} as const

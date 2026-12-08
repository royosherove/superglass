/**
 * The flat diagram: the document seen from straight above, resolved into shapes, connectors and labels.
 * svg.ts, pptx.ts and pdf.ts all draw from it.
 */
export { buildFlatDiagram, isolateLayer, shapeExtent, DEFAULT_PADDING } from './build'
export type { FlatOptions } from './build'
export { countDiagram, insideTitle, resolvePageBackground, shownDiagramName } from './deck'
export type { DiagramCounts, HeroImage, PageBackground } from './deck'
export { collectSections, linkTargets, sectionPageCount, sectionStarts } from './sections'
export type { DiagramSection } from './sections'
export type { FlatBounds, FlatConnector, FlatDiagram, FlatImage, FlatInside, FlatLabel, FlatLayer, FlatPart, FlatPlate, FlatShape } from './types'
export type { PathCommand, Pt } from './path'

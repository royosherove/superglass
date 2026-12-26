/**
 * The two words of a shape that say where a run starts and where it ends, as its file names them, each with what
 * the point is called in a sentence. The words of the file alone: what the drawing reads by itself is asked of
 * src/startEnd/points.ts.
 */
export const POINT_WORDS = [
  { key: 'startPoint', point: 'start point' },
  { key: 'endPoint', point: 'end point' },
] as const

/** One of the two words. */
export type PointKey = (typeof POINT_WORDS)[number]['key']

import type { GlyphNode } from './data'

/**
 * Hand-drawn glyphs for ideas the lucide set has no good icon for. Same conventions as the generated data:
 * a 24 × 24 grid, 2-unit round strokes, no fill. Ids are prefixed "custom:".
 */
export const CUSTOM_GLYPHS: Readonly<Record<string, readonly GlyphNode[]>> = {
  // Stacked sheets that fan open: "this shape has a diagram inside".
  'custom:explode': [
    ['path', { d: 'M12 3 3 7.5l9 4.5 9-4.5L12 3Z' }],
    ['path', { d: 'm3 12 9 4.5 9-4.5' }],
    ['path', { d: 'm3 16.5 9 4.5 9-4.5' }],
  ],
  // A loop with a spark: an agent improving itself.
  'custom:self-learning': [
    ['path', { d: 'M20 12a8 8 0 1 1-2.6-5.9' }],
    ['path', { d: 'M20 4v4h-4' }],
    ['path', { d: 'm12 8 1.2 2.8L16 12l-2.8 1.2L12 16l-1.2-2.8L8 12l2.8-1.2L12 8Z' }],
  ],
  // A vector index: points with a magnifier, for retrieval stores.
  'custom:rag': [
    ['circle', { cx: '6', cy: '7', r: '1.5' }],
    ['circle', { cx: '12', cy: '5', r: '1.5' }],
    ['circle', { cx: '7', cy: '14', r: '1.5' }],
    ['circle', { cx: '15', cy: '13', r: '3.5' }],
    ['path', { d: 'm17.6 15.6 3.4 3.4' }],
  ],
}

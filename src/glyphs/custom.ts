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
  // A low box with two lights and a slot, and a cable running off from under it: the device at the end of a provider's line.
  'custom:modem': [
    ['rect', { x: '3', y: '5', width: '18', height: '8', rx: '2' }],
    ['path', { d: 'M7 9h.01' }],
    ['path', { d: 'M10.5 9h.01' }],
    ['path', { d: 'M14.5 9H17' }],
    ['path', { d: 'M12 13v3a3 3 0 0 0 3 3h6' }],
  ],
  // One line that parts into three, each ending at a small box of its own: traffic shared out among servers.
  'custom:load-balancer': [
    ['path', { d: 'M3 12h14.5' }],
    ['path', { d: 'M8 12c4 0 3-7.25 7-7.25h2.5' }],
    ['path', { d: 'M8 12c4 0 3 7.25 7 7.25h2.5' }],
    ['rect', { x: '17.5', y: '3', width: '3.5', height: '3.5', rx: '1' }],
    ['rect', { x: '17.5', y: '10.25', width: '3.5', height: '3.5', rx: '1' }],
    ['rect', { x: '17.5', y: '17.5', width: '3.5', height: '3.5', rx: '1' }],
  ],
  // A globe under a net of three meridians and two parallels: the web of lines round the whole world.
  'custom:internet': [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['ellipse', { cx: '12', cy: '12', rx: '5', ry: '10' }],
    ['path', { d: 'M12 2v20' }],
    ['path', { d: 'M3 8h18' }],
    ['path', { d: 'M3 16h18' }],
  ],
  // Two waves over a small box with its aerial: a device that brings the network by Wi-Fi.
  'custom:access-point': [
    ['rect', { x: '7', y: '16', width: '10', height: '5', rx: '1.5' }],
    ['path', { d: 'M12 16v-3.5' }],
    ['path', { d: 'M8.5 10a4.5 4.5 0 0 1 7 0' }],
    ['path', { d: 'M5 7a9 9 0 0 1 14 0' }],
  ],
  // A dashed level line and a line of readings that climbs from under it to over it: a measure that crosses its limit.
  'custom:threshold': [
    ['path', { d: 'M2 10h2' }],
    ['path', { d: 'M7 10h2' }],
    ['path', { d: 'M12 10h2' }],
    ['path', { d: 'M21 10h1' }],
    ['path', { d: 'M3 19l5-5 4 3 8-11' }],
  ],
  // The angle of a prompt and, to its right on one level, two short strokes with a gap between them: a command with its two options.
  'custom:cli-tool': [
    ['path', { d: 'M3 7l5 5-5 5' }],
    ['path', { d: 'M12 12h3.5' }],
    ['path', { d: 'M18 12h3.5' }],
  ],
  // A sheet with a folded corner that holds a small table, two level lines crossed by one upright line: a file of records.
  'custom:data-file': [
    ['path', { d: 'M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9z' }],
    ['path', { d: 'M13 3v4a2 2 0 0 0 2 2h4' }],
    ['path', { d: 'M8 13h8' }],
    ['path', { d: 'M8 17h8' }],
    ['path', { d: 'M11 11v8' }],
  ],
  // A sheet with a folded corner and, behind it, the edges of two more sheets, each a step up and to the right: files of one kind, stacked.
  'custom:file-stack': [
    ['path', { d: 'M5 8h6l4 4v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z' }],
    ['path', { d: 'M11 8v4h4' }],
    ['path', { d: 'M6 8V7a2 2 0 0 1 2-2h6l4 4v8a2 2 0 0 1-2 2h-1' }],
    ['path', { d: 'M9 5V4a2 2 0 0 1 2-2h6l4 4v8a2 2 0 0 1-2 2h-1' }],
  ],
  // One row of a table drawn as a band with its first cell, between the lines of the row above and the row below: one record.
  'custom:record': [
    ['path', { d: 'M4 4h16' }],
    ['rect', { x: '3', y: '9', width: '18', height: '6', rx: '1.5' }],
    ['path', { d: 'M9 9v6' }],
    ['path', { d: 'M4 20h16' }],
  ],
  // A key that lies level: a round bow at the left, a shaft to the right and two teeth that hang from it, the outer one longer.
  'custom:key': [
    ['circle', { cx: '7', cy: '12', r: '4' }],
    ['path', { d: 'M11 12h10' }],
    ['path', { d: 'M17 12v3' }],
    ['path', { d: 'M21 12v4' }],
  ],
  // An arrow that runs to an upright box: the one thing that is named.
  'custom:pointer': [
    ['path', { d: 'M3 12h10' }],
    ['path', { d: 'm9 8 4 4-4 4' }],
    ['rect', { x: '17', y: '6', width: '4', height: '12', rx: '1' }],
  ],
}

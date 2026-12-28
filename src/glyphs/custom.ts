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
  // A column of three cells that stands upright, between the lines of the columns beside it: one column of a table.
  'custom:column': [
    ['path', { d: 'M3 5v14' }],
    ['rect', { x: '8', y: '3', width: '8', height: '18', rx: '1.5' }],
    ['path', { d: 'M8 9h8' }],
    ['path', { d: 'M8 15h8' }],
    ['path', { d: 'M21 5v14' }],
  ],
  // A card of a card file with the tab that it is found by standing up at the right end of its top edge, and two lines written on it.
  'custom:index': [
    ['path', { d: 'M3 20V8h10V4h8v16z' }],
    ['path', { d: 'M7 12.5h10' }],
    ['path', { d: 'M7 16h6' }],
  ],
  // A small tree: the box of a table at the top and, hanging from one bar under it, the three round ends of its columns.
  'custom:schema': [
    ['rect', { x: '8', y: '3', width: '8', height: '5', rx: '1' }],
    ['path', { d: 'M12 8v8.5' }],
    ['path', { d: 'M5 16.5v-4.5h14v4.5' }],
    ['circle', { cx: '5', cy: '18.5', r: '2' }],
    ['circle', { cx: '12', cy: '18.5', r: '2' }],
    ['circle', { cx: '19', cy: '18.5', r: '2' }],
  ],
  // Three rows, each shorter than the one above, and a magnifier that lies over their ends: the rows that are read.
  'custom:query': [
    ['path', { d: 'M3 5h18' }],
    ['path', { d: 'M3 10h7' }],
    ['path', { d: 'M3 15h5' }],
    ['circle', { cx: '15.5', cy: '14', r: '4' }],
    ['path', { d: 'm18.5 17 3 3' }],
  ],
  // A clock face with its two hands and a cross at its lower right: the time is up.
  'custom:expiry': [
    ['circle', { cx: '10', cy: '10', r: '7' }],
    ['path', { d: 'M10 6v4l2.5 1.5' }],
    ['path', { d: 'm16.5 16.5 4.5 4.5' }],
    ['path', { d: 'm21 16.5-4.5 4.5' }],
  ],
  // A bound book seen from the front: its spine at the left and three written lines, one under the other.
  'custom:ledger': [
    ['rect', { x: '4', y: '3', width: '16', height: '18', rx: '2' }],
    ['path', { d: 'M8 3v18' }],
    ['path', { d: 'M11.5 8h5' }],
    ['path', { d: 'M11.5 12h5' }],
    ['path', { d: 'M11.5 16h5' }],
  ],
  // Two lines that flow, one under the other, each behind a small mark of what changed: a plus for what came, a dash for what went.
  'custom:change-stream': [
    ['path', { d: 'M3 7h5' }],
    ['path', { d: 'M5.5 4.5v5' }],
    ['path', { d: 'M11 7c1.8-3 3.7-3 5.5 0s3.7 3 5.5 0' }],
    ['path', { d: 'M3 17h5' }],
    ['path', { d: 'M11 17c1.8-3 3.7-3 5.5 0s3.7 3 5.5 0' }],
  ],
  // A half mask with two eye slits: what is put on for a while, and taken off again.
  'custom:role': [
    ['path', { d: 'M3 8.5c3-1 6-1.5 9-1.5s6 .5 9 1.5v3c0 3-2 5.5-4.5 5.5-2 0-2.8-2-4.5-2s-2.5 2-4.5 2C5 17 3 14.5 3 11.5Z' }],
    ['path', { d: 'M7 11.5h2.5' }],
    ['path', { d: 'M14.5 11.5h2.5' }],
  ],
  // A ticket that lies level, torn a third from its left end: an upright line of three short dashes there, and a small
  // round notch in the upper and in the lower edge where the line meets them. Nothing at its ends: a pass for one ride.
  'custom:token': [
    ['path', { d: 'M2 6.5A1.5 1.5 0 0 1 3.5 5h3.75a1.25 1.25 0 0 0 2.5 0H20.5A1.5 1.5 0 0 1 22 6.5v11a1.5 1.5 0 0 1-1.5 1.5H9.75a1.25 1.25 0 0 0-2.5 0H3.5A1.5 1.5 0 0 1 2 17.5Z' }],
    ['path', { d: 'M8.5 9v.01' }],
    ['path', { d: 'M8.5 12v.01' }],
    ['path', { d: 'M8.5 15v.01' }],
  ],
  // A tag that lies level, its point with the eyelet at the left, with one tick on it: one thing that may be done.
  'custom:permission': [
    ['path', { d: 'M9.5 5H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9.5L3 12Z' }],
    ['path', { d: 'M7.5 12h.01' }],
    ['path', { d: 'm11.5 12 2.5 2.5 4-5' }],
  ],
  // Three round heads on one ring, and the three arcs of the ring between them: those who share what they may do.
  'custom:group': [
    ['circle', { cx: '12', cy: '5.5', r: '2.5' }],
    ['circle', { cx: '5.5', cy: '16.8', r: '2.5' }],
    ['circle', { cx: '18.5', cy: '16.8', r: '2.5' }],
    ['path', { d: 'M16.8 7.3A7.5 7.5 0 0 1 19.4 11.7' }],
    ['path', { d: 'M14.6 20A7.5 7.5 0 0 1 9.4 20' }],
    ['path', { d: 'M4.6 11.7A7.5 7.5 0 0 1 7.2 7.3' }],
  ],
  // An arched gateway with its grating let down, two upright bars and two level ones: what comes to the door stops here unless a rule lets it in.
  'custom:barred-gate': [
    ['path', { d: 'M4 21V11a8 8 0 0 1 16 0v10' }],
    ['path', { d: 'M9.3 3.6V21' }],
    ['path', { d: 'M14.7 3.6V21' }],
    ['path', { d: 'M4 11h16' }],
    ['path', { d: 'M4 16h16' }],
  ],
  // A small building with its door, a cloud above it to the right, and one line with one bend from the one to the other: a line of your own to the cloud.
  'custom:site-to-cloud': [
    ['path', { d: 'M13 10.8h6a2.5 2.5 0 0 0 .4-4.97a3.6 3.6 0 0 0-6.9-.6a2.8 2.8 0 0 0 .5 5.57Z' }],
    ['rect', { x: '2', y: '13', width: '7', height: '8', rx: '1' }],
    ['path', { d: 'M5.5 21v-3' }],
    ['path', { d: 'M9 17h7v-6.2' }],
  ],
  // Two rings, a padlock between them and a line from each ring to the middle of the lock: two networks joined by a line that is locked.
  'custom:locked-line': [
    ['circle', { cx: '3', cy: '15', r: '2' }],
    ['circle', { cx: '21', cy: '15', r: '2' }],
    ['rect', { x: '7', y: '10', width: '10', height: '10', rx: '2' }],
    ['path', { d: 'M9 10V7.5a3 3 0 0 1 6 0V10' }],
    ['path', { d: 'M5 15h2' }],
    ['path', { d: 'M17 15h2' }],
  ],
  // A sheet with a folded corner and a keyhole in it, a round head over a foot that widens: what is written here is read only with a key.
  'custom:keyhole-sheet': [
    ['path', { d: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z' }],
    ['path', { d: 'M14 3v5h5' }],
    ['path', { d: 'M10.9 14.3a2 2 0 1 1 2.2 0l.5 3.2h-3.2Z' }],
  ],
  // One key that stands upright: a large ring at its top, a shaft down from it and two teeth to the right, at the foot and half way up: the keys that a service makes and keeps. The key that lies level is custom:key.
  'custom:key-ring': [
    ['circle', { cx: '12', cy: '7', r: '5' }],
    ['path', { d: 'M12 12v10h5M12 17h5' }],
  ],
  // A watchtower in one outline, a shaft that stands on a line of ground and widens at its top into a platform with three merlons: the place from which the whole ground is watched.
  'custom:watchtower': [
    ['path', { d: 'M8 21v-8H3V3h2v5h6V3h2v5h6V3h2v10h-5v8' }],
    ['path', { d: 'M4 21h16' }],
  ],
  // A dial: half a circle that stands closed on its flat foot, and one needle from the middle of the foot that leans to the upper right: one reading, taken at a glance.
  'custom:dial': [
    ['path', { d: 'M2 17a10 10 0 0 1 20 0Z' }],
    ['path', { d: 'M12 17l3.4-4.9' }],
  ],
  // A log: a long sheet with no foot, its head and two sides round at the upper corners, and three lines written on it one under the other, the last only begun: what is written down as it happens.
  'custom:log-sheet': [
    ['path', { d: 'M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16' }],
    ['path', { d: 'M8 8h8' }],
    ['path', { d: 'M8 13h8' }],
    ['path', { d: 'M8 18h4' }],
  ],
  // A model that thinks: a head in profile that looks to the right, drawn as one outline that stays open at the neck, with one ring inside the skull: a mind that is made.
  'custom:head-ring': [
    ['path', { d: 'M8 21v-3.6A8 8 0 1 1 20 10l1.5 3.5h-2V16a2 2 0 0 1-2 2H15v3' }],
    ['circle', { cx: '12.5', cy: '10', r: '2.5' }],
  ],
  // A server of two units, one on the other, under a wide arrow that points up: a new version of a running service goes out.
  'custom:server-up': [
    ['path', { d: 'M12 9V3' }],
    ['path', { d: 'M7 8l5-5 5 5' }],
    ['rect', { x: '3', y: '13', width: '18', height: '8', rx: '2' }],
    ['path', { d: 'M3 17h18' }],
  ],
  // A box that is open at its upper right corner, where a tag with one pointed end hangs: a package that bears its version.
  'custom:tagged-box': [
    ['path', { d: 'M9 7H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4' }],
    ['path', { d: 'M13 7l4-4h4v8h-4Z' }],
  ],
  // An open book, two pages that meet at a spine, and an arrow over it that leaves to the upper right: the pages go out to their readers.
  'custom:book-out': [
    ['path', { d: 'M3 11c4 0 7 .5 9 2 2-1.5 5-2 9-2v8c-4 0-7 .5-9 2-2-1.5-5-2-9-2Z' }],
    ['path', { d: 'M12 13v8' }],
    ['path', { d: 'M13 7l5-5' }],
    ['path', { d: 'M13.5 2H18v4.5' }],
  ],
  // A frame and, to the left of it, one dot that stands outside: a change that somebody wrote who is not of the house.
  'custom:outside-dot': [
    ['circle', { cx: '3', cy: '12', r: '1.5' }],
    ['rect', { x: '9', y: '5', width: '12', height: '14', rx: '2' }],
  ],
  // A way in with one arm: a post on a line of ground, and the arm that rises from it to the upper right over the way: who comes is let in one at a time.
  'custom:entry-arm': [
    ['path', { d: 'M3 21V11h5v10' }],
    ['path', { d: 'M8 13l13-7' }],
    ['path', { d: 'M2 21h20' }],
  ],
  // A sheet with a paper clip over its upper edge, left of the middle, and one written line: what is handed over together with a change.
  'custom:clipped-sheet': [
    ['path', { d: 'M9 7H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4' }],
    ['path', { d: 'M9 13V5a2 2 0 0 1 4 0v6' }],
    ['path', { d: 'M9 17h6' }],
  ],
  // A way from the left that parts into two arrows, and an exclamation mark over it before it parts: the risk says which way work goes on.
  'custom:risk-fork': [
    ['path', { d: 'M3 14h4l5-5h9' }],
    ['path', { d: 'M7 14l5 5h9' }],
    ['path', { d: 'M18 6l3 3-3 3' }],
    ['path', { d: 'M18 16l3 3-3 3' }],
    ['path', { d: 'M5 3v3' }],
    ['path', { d: 'M5 10h.01' }],
  ],
  // The two upright bars of a pause and, beside them, a question mark: work stops in the middle, and a person is asked.
  'custom:pause-ask': [
    ['path', { d: 'M3 4v16' }],
    ['path', { d: 'M9 4v16' }],
    ['path', { d: 'M14 8a3.5 3.5 0 1 1 5.2 3.1c-1.4.8-2.2 1.6-2.2 3.2' }],
    ['path', { d: 'M17 19h.01' }],
  ],
  // A wide cloud in one closed outline with one small room in it: a network of your own inside the cloud.
  'custom:room-in-cloud': [
    ['path', { d: 'M6.5 19.5a4.5 4.5 0 0 1-.4-8.98A5.9 5.9 0 0 1 17.5 9.5A5.05 5.05 0 0 1 16.5 19.5Z' }],
    ['rect', { x: '9', y: '10.5', width: '6', height: '5', rx: '1' }],
  ],
  // The head and shoulders of a person, and beside them one key that stands upright with two teeth to the right: who may do what.
  'custom:person-key': [
    ['circle', { cx: '7', cy: '6.5', r: '3.5' }],
    ['path', { d: 'M2 21v-2.5a4.5 4.5 0 0 1 4.5-4.5h2a4.5 4.5 0 0 1 4.5 4.5V21' }],
    ['path', { d: 'M18 11a3 3 0 1 1 .01 0V21h3.5M18 16h3.5' }],
  ],
  // An upright wall with a gap in its middle and one arrow that goes out through the gap to the right: the way out, and no way in.
  'custom:way-out': [
    ['path', { d: 'M11 3v5M11 16v5' }],
    ['path', { d: 'M2 12h19M17 8l4 4-4 4' }],
  ],
  // A hall with a roof of three saw teeth and one level line in it, the belt that the goods run on: what is brought in, worked on and sent on.
  'custom:saw-roof': [
    ['path', { d: 'M3 21V10l6-5v5l6-5v5l6-5v16Z' }],
    ['path', { d: 'M7 16h10' }],
  ],
  // A house on two pillars: a low roof in one closed outline, two uprights and the ground they stand on: the rules that carry the whole.
  'custom:pillared-house': [
    ['path', { d: 'M2 8l10-6 10 6Z' }],
    ['path', { d: 'M7 8v13M17 8v13' }],
    ['path', { d: 'M3 21h18' }],
  ],
  // A tick between two angle brackets: code that was built and passed.
  'custom:code-tick': [
    ['path', { d: 'M6 6l-5 6 5 6' }],
    ['path', { d: 'M8.5 12l2.5 3 4.5-6' }],
    ['path', { d: 'M18 6l5 6-5 6' }],
  ],
  // A square screen with a play mark in it: the change is shown running, not read.
  'custom:screen-run': [
    ['rect', { x: '3', y: '3', width: '18', height: '18' }],
    ['path', { d: 'M9 8v8l7-4Z' }],
  ],
  // A ruler that lies level, with three marks on its upper edge, the middle one longer: work is held to a measure that was written before.
  'custom:level-ruler': [
    ['rect', { x: '1', y: '7', width: '22', height: '10' }],
    ['path', { d: 'M6.5 7v4M12 7v5M17.5 7v4' }],
  ],
  // A closed shield and one level line across it that runs out at both sides: a scan passes over what is guarded.
  'custom:shield-scan': [
    ['path', { d: 'M5 5l7-3 7 3v7c0 5-3 8-7 10-4-2-7-5-7-10Z' }],
    ['path', { d: 'M1 11h22' }],
  ],
  // A tick and, beside it, a cross: each case of a set is marked right or wrong, and the marks make the score.
  'custom:right-wrong': [
    ['path', { d: 'M1 13l4 4L11 7' }],
    ['path', { d: 'M15 8l8 8M23 8l-8 8' }],
  ],
  // A piece with one tongue that goes into the open side of a larger piece: what changed still fits what uses it.
  'custom:plug-in-socket': [
    ['path', { d: 'M1 5h6v4h8v6H7v4H1Z' }],
    ['path', { d: 'M11 5h12v14H11' }],
  ],
  // A dumbbell: two upright weights on one level bar: how much a system carries.
  'custom:dumbbell': [
    ['rect', { x: '3', y: '6', width: '4', height: '12' }],
    ['path', { d: 'M7 12h10' }],
    ['rect', { x: '17', y: '6', width: '4', height: '12' }],
  ],
  // Field glasses, seen from the front: two round lenses under two short barrels that a bridge joins: something is watched from afar for a while.
  'custom:field-glasses': [
    ['circle', { cx: '6', cy: '16', r: '4' }],
    ['circle', { cx: '18', cy: '16', r: '4' }],
    ['path', { d: 'M2.5 14L5 5h4v7h6V5h4l2.5 9' }],
  ],
  // A magnifying glass over an exclamation mark: what went wrong is looked at closely.
  'custom:lens-alert': [
    ['circle', { cx: '11', cy: '11', r: '8' }],
    ['path', { d: 'M17 17l5 5' }],
    ['path', { d: 'M11 7v4M11 14.5h.01' }],
  ],
  // A card with a plus on it, and the edge of one more behind it: a new case goes on the pile.
  'custom:card-plus': [
    ['rect', { x: '3', y: '9', width: '12', height: '12' }],
    ['path', { d: 'M9 3h12v12' }],
    ['path', { d: 'M9 12v6M6 15h6' }],
  ],
  // A square note with its lower right corner turned up and one written line: what was learned is left for the next run.
  'custom:left-note': [
    ['path', { d: 'M14 21H3V3h18v11Z' }],
    ['path', { d: 'M14 21v-7h7' }],
    ['path', { d: 'M7.5 8h9' }],
  ],
  // A peak with a pennant on its top: the goal that the work was for was reached.
  'custom:peak-flag': [
    ['path', { d: 'M2 21L12 10l10 11Z' }],
    ['path', { d: 'M12 10V2l6 2.5L12 7' }],
  ],
  // A tick in the middle of two arrows that run round it, one over it to the right and one under it to the left: a rule that is checked again and again.
  'custom:tick-loop': [
    ['path', { d: 'M8 12l3 3 5-6' }],
    ['path', { d: 'M3 11V5h17M17 2l3 3-3 3' }],
    ['path', { d: 'M21 13v6H4M7 16l-3 3 3 3' }],
  ],
  // A safe on two short feet with one round dial in its door: what is put in stays there and can be taken out again.
  'custom:safe': [
    ['rect', { x: '3', y: '3', width: '18', height: '14' }],
    ['circle', { cx: '12', cy: '10', r: '3' }],
    ['path', { d: 'M7 17v4M17 17v4' }],
  ],
  // The plan of a house seen from above, its rooms parted by walls with open doorways: what is made is set out on a plan first.
  'custom:floor-plan': [
    ['rect', { x: '2', y: '4', width: '20', height: '16' }],
    ['path', { d: 'M10 4v7M10 16v4M10 11H2M15 11h7' }],
  ],
  // A flag on a pole, its free side cut to two points: a feature is raised or lowered while the product runs.
  'custom:swallowtail-flag': [
    ['path', { d: 'M6 22V3h14l-4 5 4 5H6' }],
  ],
  // A table of two columns under a head row, and an arrow that leads away from its side: the shape of a live table changes a column at a time.
  'custom:column-move': [
    ['path', { d: 'M1 3h12v18H1ZM1 9h12M7 9v12' }],
    ['path', { d: 'M17 14h6M20 11l3 3-3 3' }],
  ],
  // Two curly brackets round two written lines: the description of an interface that a computer reads.
  'custom:brace-lines': [
    ['path', { d: 'M8 3H5v7l-3 2 3 2v7h3M16 3h3v7l3 2-3 2v7h-3' }],
    ['path', { d: 'M9 8.5h6M9 15.5h6' }],
  ],
  // A wide screen with a tick on it and a phone before its corner: the built system is tried on real screens.
  'custom:screens-tick': [
    ['path', { d: 'M12 17H1V3h20v4' }],
    ['path', { d: 'M5 10l3 3 5-6' }],
    ['rect', { x: '16', y: '11', width: '7', height: '11' }],
  ],
  // A cabinet of two drawers, each with its handle: whole files are put in and taken out again.
  'custom:file-drawers': [
    ['rect', { x: '3', y: '2', width: '18', height: '20' }],
    ['path', { d: 'M3 12h18M10 7h4M10 17h4' }],
  ],
  // A box with a bolt in it: what is kept close at hand is given at once.
  'custom:bolt-box': [
    ['rect', { x: '3', y: '3', width: '18', height: '18' }],
    ['path', { d: 'M13 6.5l-4 6h6l-4 5' }],
  ],
  // Three sheets of unlike lengths that hang from one height: records that need not have the same fields.
  'custom:loose-sheets': [
    ['rect', { x: '2', y: '3', width: '5', height: '18' }],
    ['rect', { x: '9.5', y: '3', width: '5', height: '8' }],
    ['rect', { x: '17', y: '3', width: '5', height: '13' }],
  ],
  // A lens over one of three dots: of many entries, the one that is nearest to the question is found.
  'custom:dot-lens': [
    ['circle', { cx: '13', cy: '10', r: '7' }],
    ['path', { d: 'M18 15l4 5' }],
    ['path', { d: 'M12 10a1 1 0 1 0 2 0a1 1 0 1 0-2 0M2 3a1 1 0 1 0 2 0a1 1 0 1 0-2 0M2 19a1 1 0 1 0 2 0a1 1 0 1 0-2 0' }],
  ],
  // A sum sign beside two columns that rise: totals over a great many rows.
  'custom:sum-columns': [
    ['path', { d: 'M11 4H3l5 8-5 8h8' }],
    ['path', { d: 'M16 20V11M21 20V4' }],
  ],
  // A wide pipe with two bends: data runs from one system down to another.
  'custom:bent-pipe': [
    ['path', { d: 'M2 4h12v11h8' }],
    ['path', { d: 'M2 10h6v11h14' }],
  ],
  // An arrow that runs back round a box: the copy that was put by is brought back.
  'custom:box-return': [
    ['path', { d: 'M2 3v6h6M2.5 9.5A10 10 0 1 1 2.5 15' }],
    ['rect', { x: '8', y: '9', width: '8', height: '6' }],
  ],
  // A folder that stands on a flat drive: a tree of files on a disk that a program attaches.
  'custom:folder-drive': [
    ['path', { d: 'M2 14V3h7l2 3h11v8Z' }],
    ['rect', { x: '2', y: '18', width: '20', height: '4' }],
  ],
  // A house with a play mark in it: the place where the code of a product runs.
  'custom:house-play': [
    ['path', { d: 'M3 21V10l9-8 9 8v11Z' }],
    ['path', { d: 'M9.5 11v7l6-3.5Z' }],
  ],
  // A glass jar that stands over a prompt: what runs in it touches nothing outside.
  'custom:jar-prompt': [
    ['path', { d: 'M4 18V10a8 8 0 0 1 16 0v8' }],
    ['path', { d: 'M2 21h20' }],
    ['path', { d: 'M10 9l4 3.5-4 3.5' }],
  ],
  // A clock with three steps beside it: work that begins at its hour and goes on step by step.
  'custom:clock-steps': [
    ['circle', { cx: '8', cy: '12', r: '6.5' }],
    ['path', { d: 'M8 8.5V12l2.5 2' }],
    ['path', { d: 'M18 5h4M18 12h4M18 19h4' }],
  ],
  // A picture and the corner of a second one behind it: one upload, made anew in other sizes and formats.
  'custom:picture-sizes': [
    ['rect', { x: '2', y: '2', width: '14', height: '14' }],
    ['path', { d: 'M2 13l4.5-5 4 4 2-2 3.5 3.5' }],
    ['path', { d: 'M20 13v9H10' }],
  ],
  // A graphics card with its fan and three pins.
  'custom:fan-card': [
    ['rect', { x: '2', y: '5', width: '20', height: '13' }],
    ['circle', { cx: '12', cy: '11.5', r: '3.5' }],
    ['path', { d: 'M6 18v4M12 18v4M18 18v4' }],
  ],
  // A spark with a small plus beside it: a model that makes an answer.
  'custom:plus-spark': [
    ['path', { d: 'M10 3c1 7.5 2.5 9 10 10-7.5 1-9 2.5-10 10-1-7.5-2.5-9-10-10 7.5-1 9-2.5 10-10Z' }],
    ['path', { d: 'M20 1v6M17 4h6' }],
  ],
  // A gate that one line enters and three leave: one address in front of many providers.
  'custom:one-to-three': [
    ['rect', { x: '8', y: '2', width: '5', height: '20' }],
    ['path', { d: 'M2 12h6' }],
    ['path', { d: 'M13 5h9M13 12h9M13 19h9' }],
  ],
  // A notebook with a ribbon in it: what is written down in one session is found again in the next.
  'custom:ribbon-book': [
    ['rect', { x: '4', y: '2', width: '17', height: '20' }],
    ['path', { d: 'M8 2v20' }],
    ['path', { d: 'M13 2v10l2.5-2.5 2.5 2.5V2' }],
  ],
  // The best mark of a school, an A with a plus: a piece of work was judged.
  'custom:grade-plus': [
    ['path', { d: 'M2 21L8.5 4 15 21M4.5 15h8' }],
    ['path', { d: 'M19 3v7M15.5 6.5h7' }],
  ],
  // A globe that is the glass of a lens: the whole web is looked through.
  'custom:globe-lens': [
    ['circle', { cx: '10', cy: '10', r: '8' }],
    ['path', { d: 'M2 10h16M10 2c3.5 5 3.5 11 0 16-3.5-5-3.5-11 0-16' }],
    ['path', { d: 'M16 16l6 6' }],
  ],
  // A letter with two more in line behind it: work that waits its turn.
  'custom:letter-line': [
    ['rect', { x: '2', y: '9', width: '13', height: '11' }],
    ['path', { d: 'M2 9l6.5 6L15 9' }],
    ['path', { d: 'M18.5 7v13M22 5v15' }],
  ],
  // A doorway with an arrow into it: the one way in for requests.
  'custom:door-in': [
    ['path', { d: 'M3 21V3h18v18' }],
    ['path', { d: 'M12 22V9' }],
    ['path', { d: 'M7.5 13.5L12 9l4.5 4.5' }],
  ],
  // A globe that wears a name tag: a domain name on the web.
  'custom:name-globe': [
    ['path', { d: 'M17.5 9A7.5 7.5 0 1 0 10 16.5' }],
    ['path', { d: 'M2.5 9h15M10 1.5c-3 5-3 10 0 15' }],
    ['path', { d: 'M12 14h7l3 4-3 4h-7Z' }],
  ],
  // A castle wall with one door in it: what is behind it is reached by that door alone.
  'custom:castle-wall': [
    ['path', { d: 'M2 21V4h5v4h3V4h4v4h3V4h5v17Z' }],
    ['path', { d: 'M9 21v-5a3 3 0 0 1 6 0v5' }],
  ],
  // A field with three dots in it: a value that is typed or read and never shown.
  'custom:hidden-letters': [
    ['rect', { x: '1', y: '5', width: '22', height: '14' }],
    ['path', { d: 'M5.5 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M16.5 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0' }],
  ],
  // A scale with two pans: a rule that a machine weighs.
  'custom:plain-scale': [
    ['path', { d: 'M12 3v18M7 21h10' }],
    ['path', { d: 'M4 6h16' }],
    ['path', { d: 'M1.5 13a3 3 0 0 0 5.5 0L4.2 6ZM17 13a3 3 0 0 0 5.5 0L19.8 6Z' }],
  ],
  // A shield with a crack in it: a weak spot that is found.
  'custom:cracked-shield': [
    ['path', { d: 'M12 2l8.5 3v6c0 5.5-3.5 9-8.5 11-5-2-8.5-5.5-8.5-11V5Z' }],
    ['path', { d: 'M12 2l-2.5 7 5 2.5L12 17' }],
  ],
  // A rosette with a tick in it: where a thing came from is proven.
  'custom:rosette-tick': [
    ['circle', { cx: '12', cy: '9', r: '7' }],
    ['path', { d: 'M8 15l-1.5 7.5L12 20l5.5 2.5L16 15' }],
    ['path', { d: 'M9 9l2.2 2.2L15 7.5' }],
  ],
  // A key in a box: a key that is used where it lies and never handed out.
  'custom:key-box': [
    ['rect', { x: '2', y: '2', width: '20', height: '20' }],
    ['circle', { cx: '8.5', cy: '12', r: '3' }],
    ['path', { d: 'M11.5 12H18v3.5' }],
  ],
  // A sheet with a seal on it: a record that stands as proof.
  'custom:seal-sheet': [
    ['path', { d: 'M19 8V2H4v19h6' }],
    ['path', { d: 'M8 7h7M8 12h3' }],
    ['path', { d: 'M16.5 11a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7M14.5 17.5V23l2-1.5 2 1.5v-5.5' }],
  ],
  // A sheet with one line blacked out: what is private is not read.
  'custom:black-line': [
    ['path', { d: 'M4 2h16v20H4Z' }],
    ['path', { d: 'M8 6.5h8M8 17.5h5' }],
    ['path', { d: 'M7.5 10.8h9M7.5 12h9M7.5 13.2h9' }],
  ],
  // A mask with two eyes: one who came in without leave is seen.
  'custom:eye-mask': [
    ['path', { d: 'M1 7c4-1.5 7-.5 11 1 4-1.5 7-2.5 11-1 0 7-2 11-6 11-2.5 0-3.5-3-5-3s-2.5 3-5 3c-4 0-6-4-6-11Z' }],
    ['circle', { cx: '7', cy: '11.5', r: '1.2' }],
    ['circle', { cx: '17', cy: '11.5', r: '1.2' }],
  ],
  // A screen with a pulse on it: a running system that is watched.
  'custom:pulse-screen': [
    ['rect', { x: '2', y: '3', width: '20', height: '14' }],
    ['path', { d: 'M5 10h3l2.5-4 3 8 2-4H19' }],
    ['path', { d: 'M8 21.5h8' }],
  ],
  // A bill with a torn edge: what was spent, line by line.
  'custom:torn-bill': [
    ['path', { d: 'M4 2h16v20l-4-3-4 3-4-3-4 3Z' }],
    ['path', { d: 'M8 7h8M8 12h5' }],
  ],
  // A question in a speech bubble: a person is asked and answers.
  'custom:ask-bubble': [
    ['path', { d: 'M2 3h20v14H11l-5 5v-5H2Z' }],
    ['path', { d: 'M9.3 7.8C9.3 6.5 10.5 6 12 6s2.8.7 2.8 2c0 1.6-2.8 1.6-2.8 3.2' }],
    ['path', { d: 'M12 14h.01' }],
  ],
  // Two coins, one before the other: money that changes hands.
  'custom:coin-pair': [
    ['circle', { cx: '9', cy: '9', r: '7' }],
    ['path', { d: 'M18.5 9.5A6.8 6.8 0 1 1 10 18.8' }],
    ['path', { d: 'M9 6v6' }],
  ],
  // A binder with three rings and lines in it: where what was decided is kept.
  'custom:ring-binder': [
    ['rect', { x: '5', y: '2', width: '16', height: '20' }],
    ['path', { d: 'M2.5 7h5M2.5 12h5M2.5 17h5' }],
    ['path', { d: 'M12 7h5M12 12h5' }],
  ],
  // Three bars with a pointer before them: what users press, counted.
  'custom:pointer-bars': [
    ['path', { d: 'M3 21V12M9 21V7M15 9V2' }],
    ['path', { d: 'M13 12l9 3.5-4 1.5-1.5 4Z' }],
  ],
  // A purse with its clasp: money that an agent may spend.
  'custom:open-purse': [
    ['rect', { x: '2', y: '7', width: '20', height: '14' }],
    ['path', { d: 'M4 7l13-5v5' }],
    ['path', { d: 'M22 11.5h-6v5h6' }],
  ],
  // A drum with an arrow that turns back beside it: data that goes back to an earlier moment.
  'custom:drum-back': [
    ['path', { d: 'M3 5a7 2.5 0 1 0 14 0a7 2.5 0 1 0-14 0' }],
    ['path', { d: 'M3 5v13c0 1.4 3 2.5 7 2.5M17 5v4' }],
    ['path', { d: 'M21.5 21a5 5 0 1 0-7.5-5M13 12.5v4h4' }],
  ],
  // A drum with a stopwatch beside it: data that answers fast.
  'custom:drum-stopwatch': [
    ['path', { d: 'M2 5a6 2.3 0 1 0 12 0a6 2.3 0 1 0-12 0' }],
    ['path', { d: 'M2 5v13c0 1.3 2.5 2.3 5 2.3M14 5v3' }],
    ['path', { d: 'M16.5 11a5.5 5.5 0 1 0 0 11 5.5 5.5 0 1 0 0-11M16.5 13.5v3l2 1.5' }],
  ],
  // Two sheets with a lens over them: documents that are searched.
  'custom:sheets-lens': [
    ['path', { d: 'M8 6V2h13v15h-3' }],
    ['path', { d: 'M12 20H3V6h11v3' }],
    ['path', { d: 'M14 10.8a3.7 3.7 0 1 0 0 7.4 3.7 3.7 0 1 0 0-7.4M17 17.5l4.5 4.5' }],
  ],
  // A sheet with three bars on it: figures gathered for a report.
  'custom:bar-sheet': [
    ['rect', { x: '2', y: '2', width: '20', height: '20' }],
    ['path', { d: 'M7 17v-3M12 17V7M17 17v-7' }],
  ],
  // Someone at a desk with a drawer: a worker who keeps what is theirs.
  'custom:desk-drawer': [
    ['circle', { cx: '12', cy: '4.8', r: '3.3' }],
    ['path', { d: 'M2 22V12h20v10Z' }],
    ['path', { d: 'M9 17h6' }],
  ],
  // One line with three ends that leave it: each event reaches all who asked for it.
  'custom:event-spine': [
    ['path', { d: 'M2 12h20M6 7v5M18 7v5M12 12v5' }],
    ['path', { d: 'M3.5 4.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M15.5 4.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0' }],
    ['circle', { cx: '12', cy: '19.5', r: '2.5' }],
  ],
  // A door with a shield before it: the one way in, guarded.
  'custom:shielded-door': [
    ['path', { d: 'M3 22V2h11v6M3 22h9' }],
    ['path', { d: 'M7.5 12v.5' }],
    ['path', { d: 'M17.5 10.5l5 1.9V16c0 3-2 5-5 6-3-1-5-3-5-6v-3.6Z' }],
  ],
  // A person with a clock: someone who is let in for a time.
  'custom:person-clock': [
    ['circle', { cx: '8', cy: '6.5', r: '3.8' }],
    ['path', { d: 'M1.5 21v-1a6 6 0 0 1 8-5.7' }],
    ['path', { d: 'M17 11.5a5 5 0 1 0 0 10 5 5 0 1 0 0-10M17 14v2.8l1.8 1' }],
  ],
  // Two people with a wall between them: neither reaches what the other has.
  'custom:wall-between': [
    ['path', { d: 'M12 1.5v21' }],
    ['path', { d: 'M2.8 8a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0M1.5 18.5a4 4 0 0 1 8 0' }],
    ['path', { d: 'M15.8 8a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0M14.5 18.5a4 4 0 0 1 8 0' }],
  ],
  // A lens with a person in it: all that is kept about one person is looked up.
  'custom:person-lens': [
    ['path', { d: 'M10 2a8 8 0 1 0 0 16 8 8 0 1 0 0-16M16 16l6 6' }],
    ['circle', { cx: '10', cy: '8', r: '2.3' }],
    ['path', { d: 'M6 14.2a4 4 0 0 1 8 0' }],
  ],
  // A window with a speech bubble at its corner: an assistant inside a product.
  'custom:bubble-window': [
    ['path', { d: 'M9 20H2V3h20v5' }],
    ['path', { d: 'M2 8h7' }],
    ['path', { d: 'M12 11.5h10.5V19h-5l-3 3v-3H12Z' }],
  ],
  // Two angle brackets with an equals sign between them: code on both sides that stays in step.
  'custom:equal-code': [
    ['path', { d: 'M7 4.5L1.5 12 7 19.5M17 4.5l5.5 7.5-5.5 7.5' }],
    ['path', { d: 'M9.5 9.7h5M9.5 14.3h5' }],
  ],
  // A line that turns from a cross to an arrow: calls that go another way when the first fails.
  'custom:turned-line': [
    ['path', { d: 'M15 2.5L20.5 8M20.5 2.5L15 8' }],
    ['path', { d: 'M2 5.5h4c5 0 3 12.5 8 12.5h7.5' }],
    ['path', { d: 'M17.5 14l4 4-4 4' }],
  ],
  // A spark under a line: a model that may cost so much and no more.
  'custom:capped-spark': [
    ['path', { d: 'M2 3h20' }],
    ['path', { d: 'M12 6.5l2.2 5.8 5.8 2.2-5.8 2.2L12 22.5l-2.2-5.8L4 14.5l5.8-2.2Z' }],
  ],
  // A stop sign with the mark of money in it: spending ends here.
  'custom:stop-coin': [
    ['path', { d: 'M7.5 1.5h9l6 6v9l-6 6h-9l-6-6v-9Z' }],
    ['path', { d: 'M15 8.5c-.8-1.2-5.5-1.5-5.5 1 0 2.7 5.5 1.7 5.5 4.5 0 2.5-5 2.5-6 .8' }],
    ['path', { d: 'M12 6v12' }],
  ],
  // A key with a clock: a key that works for a short time.
  'custom:key-clock': [
    ['circle', { cx: '6', cy: '6', r: '4' }],
    ['path', { d: 'M10 6h12v4.5M17 6v3' }],
    ['path', { d: 'M15.5 12.5a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 1 0 0-9.6M15.5 15v2.5l1.5 1' }],
  ],
  // A box with a handle and a latch: the tools that are lent out.
  'custom:toolbox': [
    ['rect', { x: '2', y: '8', width: '20', height: '13' }],
    ['path', { d: 'M8 8V3.5h8V8' }],
    ['path', { d: 'M2 14h7M15 14h7M9 12h6v4H9Z' }],
  ],
  // A workbench with a box on it: a place of its own for one task.
  'custom:work-bench': [
    ['path', { d: 'M1.5 11.5h21M4.5 11.5V22M19.5 11.5V22M4.5 17h15' }],
    ['path', { d: 'M8 11.5V4h8v7.5' }],
  ],
  // An eye above a computer: a run that someone watches over.
  'custom:eye-screen': [
    ['path', { d: 'M4 5.5c3.5-4.5 12.5-4.5 16 0-3.5 4.5-12.5 4.5-16 0Z' }],
    ['circle', { cx: '12', cy: '5.5', r: '1' }],
    ['path', { d: 'M2 13h20v6H2ZM8 22.5h8' }],
  ],
  // A spark with a tick: a model that passed its checks.
  'custom:tick-spark': [
    ['path', { d: 'M9 1.5l2 5.5 5.5 2-5.5 2-2 5.5L7 11 1.5 9 7 7Z' }],
    ['path', { d: 'M12.5 18l3.5 3.5 6.5-7.5' }],
  ],
  // A box under two chevrons: one build that is raised from step to step.
  'custom:raised-box': [
    ['rect', { x: '4', y: '15.5', width: '16', height: '7' }],
    ['path', { d: 'M6 5.5L12 1l6 4.5' }],
    ['path', { d: 'M6 11.5L12 7l6 4.5' }],
  ],
  // Three rings, each larger than the one before: a change that reaches more and more users.
  'custom:growing-rings': [
    ['circle', { cx: '2.6', cy: '12', r: '1.4' }],
    ['circle', { cx: '9', cy: '12', r: '3' }],
    ['circle', { cx: '18', cy: '12', r: '4.8' }],
  ],
  // Two drums with an arrow each way: data that moves over and can go back.
  'custom:two-drums': [
    ['path', { d: 'M1.5 4.5a4 1.7 0 1 0 8 0a4 1.7 0 1 0-8 0M1.5 4.5v7c0 1 1.8 1.7 4 1.7s4-.7 4-1.7v-7' }],
    ['path', { d: 'M14.5 12.5a4 1.7 0 1 0 8 0a4 1.7 0 1 0-8 0M14.5 12.5v7c0 1 1.8 1.7 4 1.7s4-.7 4-1.7v-7' }],
    ['path', { d: 'M14 5h7v3.5M10 19.5H3V16' }],
  ],
  // A person with a bookmark: what someone learned, marked for the next.
  'custom:person-bookmark': [
    ['circle', { cx: '7', cy: '6', r: '3.3' }],
    ['path', { d: 'M1.5 20a5.5 5.5 0 0 1 11 0' }],
    ['path', { d: 'M15 2.5h7v11l-3.5-3-3.5 3Z' }],
  ],
  // A line that leaves another and ends in a dot: what runs has moved away from what was written.
  'custom:drift-line': [
    ['path', { d: 'M2 8h20' }],
    ['path', { d: 'M2 8h4c7 0 9 4 11 10' }],
    ['circle', { cx: '18', cy: '20.5', r: '1.8' }],
  ],
  // Two robot heads, each with a line beside it: the list of agents.
  'custom:bot-list': [
    ['path', { d: 'M2 4h7v6H2ZM5.5 1.5V4' }],
    ['path', { d: 'M2 15h7v6H2ZM5.5 12.5V15' }],
    ['path', { d: 'M13 7h9M13 18h9' }],
  ],
  // A sieve with drops under it: what comes from outside is let through only when it is screened.
  'custom:sieve': [
    ['path', { d: 'M2 5h20c0 6-4 10-10 10S2 11 2 5Z' }],
    ['path', { d: 'M7 9h.01M12 9h.01M17 9h.01' }],
    ['path', { d: 'M7 19v3M12 19v3M17 19v3' }],
  ],
  // A play sign with lines beside and under it: a run, written down.
  'custom:play-lines': [
    ['path', { d: 'M2 2.5L9 7l-7 4.5Z' }],
    ['path', { d: 'M13 7h9M2 16h20M2 21h13' }],
  ],
  // A mask of the stage that smiles: one that plays the part of another.
  'custom:stage-mask': [
    ['path', { d: 'M3 3c6 2 12 2 18 0v9c0 6-4 9-9 10-5-1-9-4-9-10Z' }],
    ['path', { d: 'M7.5 9.5h2M14.5 9.5h2' }],
    ['path', { d: 'M8 15c2 2.5 6 2.5 8 0' }],
  ],
  // A drum with a bar across it: data with the names taken out.
  'custom:barred-drum': [
    ['path', { d: 'M3 5a9 3 0 1 0 18 0a9 3 0 1 0-18 0' }],
    ['path', { d: 'M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5' }],
    ['rect', { x: '7.5', y: '13', width: '9', height: '2' }],
  ],
  // A folder with an arrow that goes into it: a repository that comes in.
  'custom:folder-in': [
    ['path', { d: 'M8 20h14V7h-8.5L11 4H4v5' }],
    ['path', { d: 'M2 14h10M8.5 10.5L12 14l-3.5 3.5' }],
  ],
  // A desk under a wall of three screens: the room where every run is seen.
  'custom:control-desk': [
    ['path', { d: 'M2 2h20v9H2Z' }],
    ['path', { d: 'M8.7 2v9M15.3 2v9' }],
    ['path', { d: 'M4 22l1.5-6h13L20 22Z' }],
  ],
  // A robot head above a loop without an end: an agent that lives on between tasks.
  'custom:bot-loop': [
    ['rect', { x: '5', y: '2', width: '14', height: '9' }],
    ['path', { d: 'M9.5 6v1M14.5 6v1' }],
    ['path', { d: 'M2 18.5c0-5 6-3.5 10 0s10 5 10 0-6-3.5-10 0-10 5-10 0Z' }],
  ],
  // A robot head with another behind it: several agents on one task.
  'custom:bot-pair': [
    ['path', { d: 'M1.5 8h12v11H1.5ZM7.5 4.5V8' }],
    ['path', { d: 'M5.5 12.5v2M9.5 12.5v2M18.5 12.5v2' }],
    ['path', { d: 'M17 8h5.5v11H17M19 4.5V8' }],
  ],
  // A globe with quotation marks: what the web says, with where it was said.
  'custom:globe-quote': [
    ['path', { d: 'M21.5 11A9.5 9.5 0 1 0 11 21.5M2.5 9h18M9.5 21c-4-5-4-13 1.5-18.5 3 2.5 4 5 4 7' }],
    ['path', { d: 'M17.5 14c-2 .5-2.8 1.8-2.8 3.7v2.8h3v-3h-3M22.8 14c-2 .5-2.8 1.8-2.8 3.7v2.8h3v-3h-3' }],
  ],
  // A folder with a tick in it: all that belongs to a release, together and signed.
  'custom:folder-tick': [
    ['path', { d: 'M2 20.5v-17h7.5l2.5 3h10v14Z' }],
    ['path', { d: 'M8 13.5l3 3 5.5-5.5' }],
  ],
  // A round pad with the letter of a landing place: a place made ready before anyone comes.
  'custom:landing-pad': [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['path', { d: 'M8.5 7v10M15.5 7v10M8.5 12h7' }],
  ],
}

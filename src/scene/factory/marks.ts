import { glyphNodes } from '../../glyphs'
import type { GlyphNode } from '../../glyphs'

/**
 * The small line drawings the run prints: the glyph of a kind of work, the mark of why work is held, the
 * warning on a shape with something to fix. They come from the glyph set (src/glyphs); the few the run needs
 * that the set does not hold are drawn here, on the same 24-unit grid and with the same stroke.
 *
 * Pure data, no DOM and no three.js: the stage and the Observe dock stroke the same marks.
 */

/**
 * Marks the glyph set does not hold. The two warnings are in its list of names (src/glyphs/names.json) and
 * missing from its data: the icon set renamed them, and the generator skips a name that is only an alias; the
 * coins it never had. The set's own drawing wins as soon as it has one.
 */
const OWN_MARKS: Readonly<Record<string, readonly GlyphNode[]>> = {
  // A plain dot: the mark for a glyph nobody has.
  'run:dot': [['circle', { cx: '12', cy: '12', r: '3.5' }]],
  // A cross, and a bar that is long so that it is not read as the plain dot: the signs of a line that is taken when
  // its shape ends as failed, and as dropped (src/factory/words/lineSigns.ts). The set holds neither.
  'run:cross': [
    ['path', { d: 'M6 6l12 12' }],
    ['path', { d: 'M18 6 6 18' }],
  ],
  'run:dash': [['path', { d: 'M5 12h14' }]],
  // A triangle with an exclamation mark: something to fix here.
  'triangle-alert': [
    ['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }],
    ['path', { d: 'M12 9v4' }],
    ['path', { d: 'M12 17h.01' }],
  ],
  // Two coins, one whole and behind it as much of the other as shows past it: held because the money is spent.
  coins: [
    ['circle', { cx: '8', cy: '8', r: '6' }],
    ['path', { d: 'M18.09 10.37A6 6 0 1 1 10.34 18' }],
  ],
  // An octagon with an exclamation mark: stopped. A kind of work may name it as its glyph.
  'octagon-alert': [
    ['path', { d: 'M12 16h.01' }],
    ['path', { d: 'M12 8v4' }],
    [
      'path',
      {
        d: 'M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z',
      },
    ],
  ],
}

/** The mark on a shape that has something to fix (the setup overlay). */
export const WARNING_MARK = 'triangle-alert'
/**
 * What is printed for a glyph nobody has: a plain dot. A kind of work a document made may name any glyph; a
 * drawing that means something else (a tick, a warning) would say what is not so.
 */
export const UNKNOWN_MARK = 'run:dot'

/**
 * The elements of a mark, by glyph id: the glyph set's, else this module's own; null when neither has it. Only a
 * mark's own name answers: "constructor" and the like are names of every plain object and no mark.
 */
export function markNodes(id: string): readonly GlyphNode[] | null {
  return glyphNodes(id) ?? (Object.hasOwn(OWN_MARKS, id) ? OWN_MARKS[id] : null)
}

/**
 * The elements a mark is drawn with: its own, or the plain dot's for one nobody has (`UNKNOWN_MARK`). The stage,
 * a page and an exported file each draw a mark from here, so a mark nobody has is the same dot in all of them.
 */
export function drawnMark(id: string): readonly GlyphNode[] {
  return markNodes(id) ?? markNodes(UNKNOWN_MARK) ?? []
}

/** True when a mark of this id can be drawn as itself, not as the dot for an unknown one. */
export function hasMark(id: string): boolean {
  return markNodes(id) !== null
}

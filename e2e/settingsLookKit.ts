import { THE_3D_VIEW, THIS_DRAWING } from '../src/ui/settings/words.ts'

/*
 * THE TAB "LOOK" OF SETTINGS AS THE BROWSER SPECS EXPECT IT, typed once for all of them: its lines top to bottom, a
 * part by its id, or a heading with the ids of the parts behind it. A new part of the tab is one word here.
 */

type LookLine = string | { heading: string; parts: readonly string[] }

const LOOK: readonly LookLine[] = [
  'marker',
  'zoneWalls',
  'startEnd',
  { heading: THE_3D_VIEW, parts: ['layerNames', 'sheetFit', 'loopArch'] },
  { heading: THIS_DRAWING, parts: ['drawingLook', 'shapeTextSize', 'lineTextSize', 'layerTextSize'] },
]

/** The parts behind a heading of the tab, top to bottom. */
export const partsBehind = (heading: string): readonly string[] => LOOK.flatMap((line) => (typeof line !== 'string' && line.heading === heading ? line.parts : []))

/** What stands on the tab, top to bottom, with these headings open and the others closed: a part by its id, a heading by its words. */
export const linesOfLook = (...open: string[]): string[] => LOOK.flatMap((line) => (typeof line === 'string' ? [line] : [line.heading, ...(open.includes(line.heading) ? line.parts : [])]))

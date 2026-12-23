import { quoted } from '../api/labelSaid'
import type { LevelsRead, ThreatCheck, ThreatRow } from './check'
import { LEAST_TRUSTED_ON_TOP } from './crossings'

/**
 * The list of what a threat model shows, as plain lines: the one writer for every place that says the list as
 * text. It begins with what was read as a trust boundary, so that a zone that was not read is seen, then names
 * the levels of trust where the drawing shows some, and ends with what the list is read from, so that an empty
 * list is not taken for a safe system.
 */

/** The most trust boundaries the second line names. */
export const BOUNDARIES_LISTED = 20

/** The most levels of trust that one sentence names: the line of the levels, and the levels that a flow passes. */
export const LEVELS_NAMED = 6

/** The most diagrams inside a shape whose levels the list names, each on a line of its own. */
export const INSIDE_LISTED = 3

const GROUPS: readonly { level: ThreatRow['level']; heading: string }[] = [
  { level: 'warning', heading: 'Worth fixing' },
  { level: 'hint', heading: 'Ideas' },
]

/** A count with its word: "1 shape", "3 shapes". */
export const counted = (count: number, one: string, several: string): string => `${count} ${count === 1 ? one : several}`

/**
 * A shape or a level as a sentence of the list names it: its name, or its id where it has none, on one line,
 * cut, in quotes that it cannot close. An id is a word of the drawing as a name is.
 */
export const named = (name: string, id: string): string => quoted(name.trim() ? name : id)

/**
 * Names as a sentence lists them: "A", "A and B", "A, B and C". Past `most` of them the rest is a count: "A, B
 * and 3 more". `unlisted` is how many more there are than the names given.
 */
export function listed(names: readonly string[], most: number, unlisted = 0): string {
  const all = names.length + unlisted
  const said = all > most ? [...names.slice(0, most), `${all - most} more`] : names
  return said.length < 2 ? said.join('') : `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}`
}

/** Things as `listed` lists their names. A name is made only for a thing that is said: where a sentence says six of thousands, six names are made. */
export function listedBy<Thing>(things: readonly Thing[], name: (thing: Thing) => string, most: number): string {
  return listed(things.slice(0, most).map(name), most, Math.max(0, things.length - most))
}

/** How many entries a list leaves out: "3 more rows are not listed.", and with no "more" where it lists none. */
const notListed = (count: number, listed: number, one: string, several: string): string => `${count} ${listed === 0 ? '' : 'more '}${count === 1 ? one : several} not listed.`

/**
 * The lines of the levels of trust, where the answer names some, for every place that says them: one for the
 * main diagram, then one for each diagram inside a shape, `INSIDE_LISTED` at the most and a count of the rest.
 * A line names its levels from the least trusted one on, `LEVELS_NAMED` at the most and a count of the rest.
 */
export function levelsLines({ levels, levelsUnlisted, levelsInside = [], levelsInsideUnlisted = 0 }: ThreatCheck['read']): string[] {
  const line = (where: string, { levels, levelsUnlisted }: LevelsRead): string => `Levels of trust${where}, from the least trusted ${LEAST_TRUSTED_ON_TOP ? 'down' : 'up'}: ${listed(levels, LEVELS_NAMED, levelsUnlisted)}.`
  const more = levelsInside.length + levelsInsideUnlisted - INSIDE_LISTED
  return [
    ...(levels === undefined ? [] : [line('', { levels, levelsUnlisted })]),
    ...levelsInside.slice(0, INSIDE_LISTED).map((inside) => line(` in the diagram ${inside.diagram}`, inside)),
    ...(more > 0 ? [`${counted(more, 'more diagram inside a shape shows', 'more diagrams inside a shape show')} levels of trust.`] : []),
  ]
}

/** With `cut`, that one line stands before the last for what both lists leave out, and no count stands under a list. */
export function threatCheckLines({ read, crossings, rows, unlisted }: ThreatCheck, cut?: string): string[] {
  const boundaries = read.boundaries.length + (read.boundariesUnlisted ?? 0)
  const notSaid = read.crossing - crossings.length
  const crossing = read.crossing === 0 ? 'No flow crosses' : counted(read.crossing, 'flow crosses', 'flows cross')
  return [
    `Read from the drawing: ${boundaries === 0 ? 'no trust boundary' : counted(boundaries, 'trust boundary', 'trust boundaries')}, ${counted(read.shapes, 'shape', 'shapes')}, ${counted(read.flows, 'flow', 'flows')}. ${crossing} a boundary.`,
    boundaries === 0 ? 'No zone of the drawing was read as a trust boundary.' : `Read as trust boundaries: ${listed(read.boundaries, BOUNDARIES_LISTED, read.boundariesUnlisted)}.`,
    ...levelsLines(read),
    ...(crossings.length === 0 ? [] : ['Flows that cross a boundary', ...crossings.map(({ sentence }) => `- ${sentence}`)]),
    ...(notSaid === 0 || cut !== undefined ? [] : [notListed(notSaid, crossings.length, 'flow that crosses is', 'flows that cross are')]),
    ...(rows.length + unlisted === 0 ? ['Nothing to look at.'] : []),
    ...GROUPS.flatMap(({ level, heading }) => {
      const group = rows.filter((row) => row.level === level)
      return group.length === 0 ? [] : [heading, ...group.map((row) => `- ${row.name}: ${row.sentence}`)]
    }),
    ...(unlisted === 0 || cut !== undefined ? [] : [notListed(unlisted, rows.length, 'row is', 'rows are')]),
    ...(cut === undefined ? [] : [cut]),
    'Read from the drawing. It says nothing about the system as built.',
  ]
}

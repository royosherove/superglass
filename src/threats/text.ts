import type { ThreatCheck, ThreatRow } from './check'

/**
 * The list of what a threat model shows, as plain lines: the one writer for every place that says the list as
 * text. It begins with what was read as a trust boundary, so that a zone that was not read is seen.
 */

/** The most trust boundaries the second line names. */
export const BOUNDARIES_LISTED = 20

const GROUPS: readonly { level: ThreatRow['level']; heading: string }[] = [
  { level: 'warning', heading: 'Worth fixing' },
  { level: 'hint', heading: 'Ideas' },
]

const counted = (count: number, one: string, several: string): string => `${count} ${count === 1 ? one : several}`

/** Names as a sentence lists them: "A", "A and B", "A, B and C". Past `most` of them the rest is a count: "A, B and 3 more". */
export function listed(names: readonly string[], most: number): string {
  const said = names.length > most ? [...names.slice(0, most), `${names.length - most} more`] : names
  return said.length < 2 ? said.join('') : `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}`
}

export function threatCheckLines({ read, rows, unlisted }: ThreatCheck): string[] {
  const boundaries = read.boundaries.length
  const crossing = read.crossing === 0 ? 'No flow crosses' : counted(read.crossing, 'flow crosses', 'flows cross')
  return [
    `Read from the drawing: ${boundaries === 0 ? 'no trust boundary' : counted(boundaries, 'trust boundary', 'trust boundaries')}, ${counted(read.shapes, 'shape', 'shapes')}, ${counted(read.flows, 'flow', 'flows')}. ${crossing} a boundary.`,
    boundaries === 0 ? 'No zone of the drawing was read as a trust boundary.' : `Read as trust boundaries: ${listed(read.boundaries, BOUNDARIES_LISTED)}.`,
    ...(rows.length === 0 ? ['Nothing to list.'] : []),
    ...GROUPS.flatMap(({ level, heading }) => {
      const group = rows.filter((row) => row.level === level)
      return group.length === 0 ? [] : [heading, ...group.map((row) => `- ${row.name}: ${row.sentence}`)]
    }),
    ...(unlisted === 0 ? [] : [`${counted(unlisted, 'more row is', 'more rows are')} not listed.`]),
  ]
}

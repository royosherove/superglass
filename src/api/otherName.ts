import { show, showId } from './fields'

/** The diagram that a new drawing would have replaced by its name alone, though it is called otherwise, and an id that no diagram has. */
export interface OtherNamed {
  id: string
  name: string
  freeId: string
}

/** Whether two diagrams are called alike: capitals, and blanks at the ends, make no other name. */
export function sameName(one: string, other: string): boolean {
  const [a, b] = [one, other].map((name) => name.trim().toLowerCase())
  return a === b
}

/** What was sent, read as such a diagram: undefined for anything else. */
export function otherNamedSent(sent: unknown): OtherNamed | undefined {
  if (typeof sent !== 'object' || sent === null) return undefined
  const { id, name, freeId } = sent as Record<string, unknown>
  return typeof id === 'string' && typeof name === 'string' && typeof freeId === 'string' ? { id, name, freeId } : undefined
}

/** The two ways on in the words of a door that takes fields. */
export const byFields = ({ id, freeId }: OtherNamed): string => `To replace it send "id": ${showId(id)} with "replace": true. To make a new one send "id": ${showId(freeId)}.`

/** Said of a drawing that came with "replace" and no id, where the id of its name is that of a diagram that is called otherwise. `ways`: the two ways on, in the words of the door. */
export const otherNameSaid = (standing: OtherNamed, ways: string = byFields(standing)): string =>
  `The id ${showId(standing.id)} is that of another diagram, ${show(standing.name)}. ${ways}`

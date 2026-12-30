import { OpError } from './fields'

/**
 * `strict`: a batch that leaves a warning is refused whole. What `layout` and `fix` say of what they left is not
 * counted, and neither is a line that tells of nothing to put right.
 */

/** The field and the option as a refusal names them. */
const STRICT = '"strict"'

/** Said where `strict` is sent with a new diagram and no operations. */
export const STRICT_NEEDS_OPS = '"strict" goes with "ops": it refuses operations that would leave a warning.'

/** The lines of a batch that `strict` lets pass, each batch known by its list of warnings. */
const PASSES = new WeakMap<readonly string[], Set<string>>()

/** Notes lines among a batch's warnings that `strict` does not count. */
export function letPass(warnings: readonly string[], lines: Iterable<string>): void {
  const passing = PASSES.get(warnings) ?? new Set<string>()
  PASSES.set(warnings, passing)
  for (const line of lines) passing.add(line)
}

/** The warnings of a batch that `strict` refuses it for. */
export const countedByStrict = (warnings: readonly string[]): string[] => warnings.filter((line) => !PASSES.get(warnings)?.has(line))

/** The most warnings that a refusal lists. */
export const MOST_WARNINGS_LISTED = 20

const OF_AN_OPERATION = /^ops\[(\d+)\] \(([A-Za-z]+)\): /

/**
 * The refusal of a batch for the warnings that it would leave: one as the sentence of its operation, several as a
 * list. `cameFrom` names the operation of a warning that does not say its own.
 */
export function strictRefusal(counted: readonly string[], cameFrom: (warning: string) => { index: number; op: string } | undefined): OpError {
  const places = counted.map((warning) => {
    const own = OF_AN_OPERATION.exec(warning)
    return own ? { index: Number(own[1]), op: own[2] } : cameFrom(warning)
  })
  const first = places.find((place) => place !== undefined) ?? { index: 0, op: 'batch' }
  if (counted.length === 1) return new OpError(first.index, first.op, `${counted[0].replace(OF_AN_OPERATION, '')} This is a warning, and ${STRICT} accepts none.`)
  const listed = counted.slice(0, MOST_WARNINGS_LISTED).map((warning, at) => {
    const place = places[at]
    return `- ${place === undefined || OF_AN_OPERATION.test(warning) ? '' : `ops[${place.index}] (${place.op}): `}${warning}`
  })
  const more = counted.length - listed.length
  return new OpError(first.index, first.op, [`${STRICT} accepts no warning, and this batch would leave ${counted.length}:`, ...listed, ...(more > 0 ? [`- and ${more} more.`] : [])].join('\n'))
}

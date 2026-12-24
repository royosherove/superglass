import { LONGEST_SHOWN, show } from '../../api/fields'
import { counted } from '../../extend/packs/leftSays'
import { formatCount } from '../../factory/words'
import { FACTORY_FOLDER_LIMITS, SPEC_FINDINGS_LIMITS } from '../limits'
import type { SpecFindingsLimits } from '../limits'
import { cutAsAPath, nameSaid } from '../words'
import type { Keys } from './check'
import type { SpecChecked, SpecFinding } from './files'
import { SPEC } from './schemas'

/**
 * Every sentence about what the Open Factory Spec refuses in the keys of a folder's files. A key and a value of
 * a file are a stranger's words: each is said as the app says every text back, on one line, sixty characters of
 * it at the most, between quotation marks that it cannot close. A key that the spec asks for is the schema's word.
 */

const VERSION = `version ${SPEC.version}`

/** "repositories[2].url": the keys from the top with dots between, an item of a list by its number. */
const dotted = (keys: Keys): string => keys.reduce<string>((said, key) => (typeof key === 'number' ? `${said}[${key}]` : said === '' ? key : `${said}.${key}`), '')

/** Keys no longer than a message shows: a key under others is cut at its beginning, so that the last key is read; a key alone is cut as every text is. */
function keysCut(keys: Keys): string {
  const whole = dotted(keys)
  return keys.length === 1 || whole.length <= LONGEST_SHOWN ? whole : `…${whole.slice(1 - LONGEST_SHOWN)}`
}

/** The values that a schema takes, as a sentence lists them: "no value" (null) is listed only where it takes nothing else. */
function takenSaid(asked: readonly unknown[]): string {
  const words = asked.filter((one) => one !== null)
  const listed = words.length > 0 ? words : asked
  return `${listed.length === 1 ? '' : 'one of '}${listed.map(show).join(', ')}`
}

/** What the spec refuses at one place, as a sentence of its own. */
function refusedSaid(finding: SpecFinding): string {
  switch (finding.kind) {
    case 'unknownKey':
      return `${show(keysCut(finding.keys))} is no key of ${VERSION}. A key of your own begins with x-.`
    case 'missingKey': {
      const above = finding.keys.slice(0, -1)
      return `the key ${show(finding.keys[finding.keys.length - 1])} is missing${above.length === 0 ? '' : ` under ${show(keysCut(above))}`}.`
    }
    case 'otherValue':
      return `${nameSaid(keysCut(finding.keys))} is ${show(finding.written)}; ${VERSION} asks for ${takenSaid(finding.asked)}.`
  }
}

/** "factory.yaml, line 4: "alias" is no key of version 0.1. ..." */
export const findingSaid = (finding: SpecFinding): string => `${nameSaid(finding.file)}${finding.line === null ? '' : `, line ${finding.line}`}: ${refusedSaid(finding)}`

/**
 * What the spec refuses in the keys of a folder's files, as the answer prints it: how many things, then a line
 * each for the first of them, then how many more there are and where they are named. Where the check found
 * nothing, one line says what was checked and that the check found nothing. The check looks at a part of what
 * the spec asks, so the line says no more of the folder than that.
 */
export function specSaid({ files, found, kept }: SpecChecked, limits: SpecFindingsLimits = SPEC_FINDINGS_LIMITS): string[] {
  if (found === 0) return [`The keys of ${files === 1 ? 'this 1 file' : `these ${formatCount(files)} files`} were checked against ${VERSION} of the ${SPEC.name}: this check found nothing to refuse. It looks at a part of what the spec asks, so the spec may still refuse this folder.`]
  const printed = kept.slice(0, limits.printed)
  const more = found - printed.length
  return [
    `Version ${SPEC.version} of the ${SPEC.name} refuses ${counted(found, 'thing')} in the keys of these files:`,
    ...printed.map((finding) => `  ${findingSaid(finding)}`),
    ...(more > 0 ? [`  and ${formatCount(more)} more: --json names ${found > kept.length ? `the first ${formatCount(kept.length)} of them` : 'them'}.`] : []),
  ]
}

/** One thing that the spec refuses, as the answer of --json has it: `line` is null where the thing is of the whole file. */
interface SpecThing {
  file: string
  /** The keys from the top of the file down to the key itself; an item of a list is its number, counted from one. Where some are left out, the nearest to the key itself. */
  keys: Array<string | number>
  /** How many keys from the top are left out of `keys`: only where some are. */
  keysLeftOut?: number
  line: number | null
  kind: SpecFinding['kind']
  sentence: string
}

/**
 * The keys of one thing as the answer of --json has them: each cut as a path is, and together no longer than a
 * path may be. The key itself always stands, and of the keys above it the nearest that fit. A file can put a
 * key under thirty long ones and a thousand things are kept, so this keeps the answer small whatever a file holds.
 */
function keysKept(keys: Keys): Pick<SpecThing, 'keys' | 'keysLeftOut'> {
  const cut = keys.map((key) => (typeof key === 'number' ? key : cutAsAPath(key)))
  let from = cut.length
  for (let length = 0; from > 0 && (from === cut.length || length + String(cut[from - 1]).length <= FACTORY_FOLDER_LIMITS.path); from -= 1) length += String(cut[from - 1]).length
  return from === 0 ? { keys: cut } : { keys: cut.slice(from), keysLeftOut: from }
}

/** What the spec refuses in the keys of a folder's files, as the answer of --json has it. */
export interface SpecAnswer {
  /** The version of the spec that the files were judged by. */
  version: string
  /** How many files were judged. */
  files: number
  /** How many things the spec refuses in them, in all. */
  found: number
  /** The check looks at a part of what the spec asks: where it found nothing, the spec may still refuse the folder. */
  partial: true
  /** The first of them: a word of a file is cut as a path is. */
  things: SpecThing[]
}

export function specAnswer({ files, found, kept }: SpecChecked): SpecAnswer {
  return {
    version: SPEC.version,
    files,
    found,
    partial: true,
    things: kept.map((finding) => ({
      file: cutAsAPath(finding.file),
      ...keysKept(finding.keys),
      line: finding.line,
      kind: finding.kind,
      sentence: refusedSaid(finding),
    })),
  }
}

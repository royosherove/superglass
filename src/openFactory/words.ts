import { LONGEST_SHOWN, show, showWhole } from '../api/fields'
import { counted } from '../extend/packs/leftSays'
import { formatCount } from '../factory/words'
import { FACTORY_FOLDER_LIMITS } from './limits'
import type { FactoryFolderLimits } from './limits'
import { FACTORY_FILE, factoryHolds } from './tree'
import type { FactoryHolds, FactoryTree, LeftGroup, NotListed, TreeRefused } from './tree'

/**
 * Every sentence about a factory folder (Open Factory Spec). A folder may be a stranger's and so may every name
 * in it: a name is said as `nameSaid` says it, and nothing else of the folder is ever said.
 */

/** A name that is letters, digits, ".", "-", "_" and "/" alone reads as itself in a sentence. */
const PLAIN = /^[A-Za-z0-9._/-]+$/

/**
 * A name or a path of the folder as a sentence says it: bare where it is plain and no longer than a message
 * shows; else as the app says every text back, sixty units of it on one line, with each mark that no person sees
 * written out, between quotation marks that it cannot close.
 */
const nameSaid = (name: string): string => (name.length <= LONGEST_SHOWN && PLAIN.test(name) ? name : show(name))

/**
 * The folder itself as a sentence says it. Its path may be a stranger's too (a folder out of an archive keeps
 * its name), so it is said as a name inside it is, but whole, for a person to read which folder it is: bare
 * where it is plain, else between quotation marks that it cannot close, with each mark that no person sees
 * written out. `longest`: the longest path that the system takes: a longer text is no path, and is said as
 * every text is.
 */
export const folderNamed = (folder: string, longest: number): string => (folder.length > longest ? show(folder) : PLAIN.test(folder) ? folder : showWhole(folder))

/** Names one by one, then how many more there are where `count` is more than the names. */
function several(names: readonly string[], count: number): string {
  const said = names.map(nameSaid).join(', ')
  return count > names.length ? `${said} and ${formatCount(count - names.length)} more` : said
}

/** The most workers that are named. */
const MOST_WORKERS = 12

/** "factory.yaml; 3 workers: coder, foreman, reviewer; 2 automations; 1 runner." */
function holdsSaid(holds: FactoryHolds): string {
  const kinds: ReadonlyArray<readonly [one: string, many: number]> = [
    ['automation', holds.automations.length],
    ['runner', holds.runners.length],
    ['webhook', holds.webhooks.length],
    ['skill', holds.skills.length],
    ['scorer', holds.scorers.length],
    ['benchmark', holds.benchmarks.length],
  ]
  const parts = [
    FACTORY_FILE,
    ...(holds.workers.length > 0 ? [`${counted(holds.workers.length, 'worker')}: ${several(holds.workers.slice(0, MOST_WORKERS), holds.workers.length)}`] : []),
    ...kinds.filter(([, many]) => many > 0).map(([one, many]) => counted(many, one)),
    ...(holds.stageFiles > 0 ? [`${counted(holds.stageFiles, 'file')} in stages`] : []),
  ]
  return `${parts.join('; ')}.`
}

/** One reason of what was not read, with how many it left. */
function leftSaid({ why, count, paths }: LeftGroup, limits: FactoryFolderLimits): string {
  const many = count ?? 0
  switch (why) {
    case 'notPartOfTheSpec':
      return `${several(paths, many)} (not part of the spec)`
    case 'leftOut':
      return `${several(paths, many)} (left out)`
    case 'link':
      return `${counted(many, 'link')} (not followed)`
    case 'dot':
      return `${counted(many, 'name')} that ${many === 1 ? 'begins' : 'begin'} with a dot`
    case 'tooMany':
      return `${counted(many, 'file')} more than the ${formatCount(limits.files)} that are read`
    case 'tooLarge':
      return `${counted(many, 'file')} of more than ${formatCount(limits.fileBytes)} bytes`
    case 'tooMuch':
      return `${counted(many, 'file')} that would take the folder past ${formatCount(limits.bytes)} bytes`
    case 'tooDeep':
      return `${counted(many, 'folder')} more than ${formatCount(limits.depth)} folders deep`
    case 'longPath':
      return `${counted(many, 'path')} of more than ${formatCount(limits.path)} characters`
    case 'notAFile':
      return `${counted(many, 'name')} that ${many === 1 ? 'is' : 'are'} neither a file nor a folder`
    case 'unseen':
      return `${counted(many, 'name')} that could not be looked at`
    case 'unlisted':
      return `${counted(many, 'folder')} that could not be listed`
    case 'notLookedAt':
      return `every name after the first ${formatCount(limits.names)}`
  }
}

const NOTHING_MADE = 'Nothing was made: a factory folder cannot be drawn yet.'
export const NOT_DRAWN_YET = 'A factory folder cannot be drawn yet. --dry-run says what it holds.'

/**
 * What a factory folder holds, a sentence a line: its files and bytes, what they are, what was not read (where
 * something was left) and that nothing was made. `limits`: the bounds that the folder was looked at with.
 */
export function folderSaid(tree: FactoryTree, limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): string {
  return [
    `A factory folder: ${counted(tree.files.length, 'file')}, ${counted(tree.bytes, 'byte')}.`,
    holdsSaid(factoryHolds(tree.files)),
    ...(tree.left.length > 0 ? [`Not read: ${tree.left.map((group) => leftSaid(group, limits)).join('; ')}.`] : []),
    NOTHING_MADE,
  ].join('\n')
}

/** Why a listing is not looked at. `folder`: the folder as a sentence names it. */
export function refusedSaid(refused: TreeRefused, folder: string, limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): string {
  switch (refused.refused) {
    case 'noFactoryFile':
    // factory.yaml is asked for by its own name before the folder is listed, so a listing that was cut has none either.
    case 'factoryFileNotMet':
      return `There is no ${FACTORY_FILE} in ${folder}. A factory folder has that file at its top.`
    case 'factoryFileIsALink':
      return `${FACTORY_FILE} in ${folder} is a link, and a link is not followed. Nothing was read.`
    case 'factoryFileIsNoFile':
      return `${FACTORY_FILE} in ${folder} is not a file. Nothing was read.`
    case 'factoryFileUnseen':
      return `${FACTORY_FILE} in ${folder} could not be looked at. Nothing was read.`
    case 'factoryFileTooLarge':
      return `${FACTORY_FILE} in ${folder} has ${formatCount(refused.bytes)} bytes, and a file of more than ${formatCount(limits.fileBytes)} bytes is not read. Nothing was read.`
    case 'nothingLeftOut':
      return `${nameSaid(refused.path)} is not a file that is read, so --leave-out has nothing to leave out. Give the path of one file from the top of the folder, such as workers/reviewer/worker.md.`
  }
}

/** Why a folder was not listed at all. `folder`: the folder as a sentence names it. */
export function notListedSaid(why: NotListed, folder: string): string {
  switch (why) {
    case 'missing':
      return `There is no folder at ${folder}.`
    case 'unseen':
      return `${folder} could not be looked at. Nothing was read.`
    case 'link':
      return `${folder} is a link, and a link is not followed. Give the folder itself.`
    case 'notAFolder':
      return `${folder} is not a folder. --from-open-factory takes the folder that holds ${FACTORY_FILE}.`
    case 'unlisted':
      return `The folder ${folder} could not be listed.`
    case 'changed':
      return `${folder} changed while it was looked at. Nothing was read. Try again when nothing else is changing the folder.`
  }
}

/** What the command line says where its options do not go together. */
export const USAGE = {
  dryRunAlone: '--dry-run goes with --from-open-factory <folder>: it says what a factory folder holds and makes nothing.',
  leaveOutAlone: '--leave-out goes with --from-open-factory <folder>: it names a file of the factory folder that is not read.',
  twoSources: 'Give either --from-ops or --from-open-factory, not both.',
  noFolder: `--from-open-factory needs a folder: the one that holds ${FACTORY_FILE}.`,
  factoryFileLeftOut: `${FACTORY_FILE} cannot be left out: nothing of a factory folder is read without it.`,
  /** `option`: one that asks for a file to be made, such as --file. */
  makesNothing: (option: string): string => `${option} does not go with --from-open-factory: a factory folder cannot be drawn yet, so nothing is made.`,
} as const

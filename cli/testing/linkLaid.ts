import { lstatSync, mkdirSync, readdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * For rows of a writing that fails while another hand lays a link at a folder that the writing makes: the
 * moments at which the other hand can act, the calls of the disk that let it, and one play of such a writing.
 */

type Disk = typeof import('node:fs/promises')

/** The moments of a failing writing at which a row lets another hand act. */
const MOMENTS = ['before the making', 'during the making', 'between the making and the walk', 'during the walk'] as const
type Moment = (typeof MOMENTS)[number]

/** What the next writing meets: one step, once, at one moment. `amid` is the folder after whose making the step of 'during the making' comes. */
const plan: { moment?: Moment; amid?: string; step?: () => void } = {}

/** Runs the step that is planned for a moment, once. */
function reached(moment: Moment): void {
  if (plan.moment !== moment) return
  plan.moment = undefined
  plan.step?.()
}

const isBelow = (above: string, folder: string): boolean => folder.startsWith(above + path.sep)

/**
 * The calls of the disk with the moments in them, for `vi.mock('node:fs/promises', …)` of a file of rows. With
 * nothing planned every call is the real one.
 */
export function withMoments(real: Disk): Disk {
  const mkdir = (async (folder: Parameters<Disk['mkdir']>[0], options?: Parameters<Disk['mkdir']>[1]) => {
    reached('before the making')
    const [named, amid] = [String(folder), plan.amid]
    try {
      if (plan.moment !== 'during the making' || amid === undefined || (named !== amid && !isBelow(amid, named))) return await real.mkdir(folder, options)
      // A making of several folders in one call is met half way: it names the first folder that it made, as the system does.
      const first = await real.mkdir(amid, options)
      reached('during the making')
      const rest = named === amid ? undefined : await real.mkdir(folder, options)
      return first ?? rest
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') reached('between the making and the walk')
      throw error
    }
  }) as Disk['mkdir']
  const writeFile = (async (file: Parameters<Disk['writeFile']>[0], ...more: [Parameters<Disk['writeFile']>[1], Parameters<Disk['writeFile']>[2]?]) => {
    reached('between the making and the walk')
    return real.writeFile(file, ...more)
  }) as Disk['writeFile']
  const rm = (async (file: Parameters<Disk['rm']>[0], options?: Parameters<Disk['rm']>[1]) => {
    reached('between the making and the walk')
    return real.rm(file, options)
  }) as Disk['rm']
  const rmdir = (async (folder: Parameters<Disk['rmdir']>[0], options?: Parameters<Disk['rmdir']>[1]) => {
    await real.rmdir(folder, options)
    reached('during the walk')
  }) as Disk['rmdir']
  const stepped = { ...real, mkdir, writeFile, rm, rmdir }
  return { ...stepped, default: stepped } as Disk
}

/** A name that no disk takes. */
export const TOO_LONG = 'n'.repeat(300)

const listed = (folder: string): string[] => (readdirSync(folder, { recursive: true }) as string[]).sort()

export interface Play {
  /** When the other hand lays its link. */
  moment: Moment
  /** At which folder of `one/two/three`: the first that the writing makes, or the one under it. */
  where: 'first' | 'middle'
  /** Where the system refuses the writing: at the name of the file, or at a folder on the way to it. */
  fails: 'at the file' | 'in the making'
}

/** Every play: four moments, two folders, two places of the refusal. */
export const PLAYS: readonly Play[] = MOMENTS.flatMap((moment) =>
  (['first', 'middle'] as const).flatMap((where) => (['at the file', 'in the making'] as const).map((fails) => ({ moment, where, fails }))),
)

export interface Played {
  /** True where the writing failed, as every play means it to. */
  failed: boolean
  /** True where the link was laid and still stands at the folder. */
  linkStands: boolean
  /** What the folder beside held before the writing, and after it. */
  before: string[]
  after: string[]
}

/**
 * One writing under a new folder `here` of `place`, to `one/two/three` and a name that the system refuses. At
 * the play's moment another hand moves a folder of the writing aside and lays a link in its place, to a folder
 * `beside` that holds empty folders of the same names and a person's file.
 */
export async function played(place: string, { moment, where, fails }: Play, writes: (here: string, file: string) => Promise<unknown>): Promise<Played> {
  const [here, beside] = [path.join(place, 'here'), path.join(place, 'beside')]
  for (const folder of [here, path.join(beside, 'kept'), path.join(beside, 'three'), path.join(beside, 'two', ...(moment === 'during the walk' ? [] : ['three']))]) mkdirSync(folder, { recursive: true })
  writeFileSync(path.join(beside, 'kept', 'person.txt'), 'theirs')
  const at = path.join(here, 'one', ...(where === 'first' ? [] : ['two']))
  const before = listed(beside)
  Object.assign(plan, {
    moment,
    amid: at,
    step: () => {
      mkdirSync(path.dirname(at), { recursive: true })
      if (lstatSync(at, { throwIfNoEntry: false }) !== undefined) renameSync(at, path.join(place, 'aside'))
      symlinkSync(beside, at)
    },
  })
  const deep = path.join(here, 'one', 'two', 'three')
  const file = fails === 'at the file' ? path.join(deep, `${TOO_LONG}.md`) : path.join(deep, TOO_LONG, 'loaf.md')
  try {
    const failed = await writes(here, file).then(() => false, () => true)
    return { failed, linkStands: lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink() === true, before, after: listed(beside) }
  } finally {
    Object.assign(plan, { moment: undefined, amid: undefined, step: undefined })
  }
}

/** Before the next file is laid, once: the folder is moved aside, as where another writing took it away. */
export function goneAtTheFile(folder: string, aside: string): void {
  Object.assign(plan, { moment: 'between the making and the walk', amid: undefined, step: () => renameSync(folder, aside) })
}

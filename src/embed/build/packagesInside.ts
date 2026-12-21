/**
 * What the viewer's file holds of others, as the bundler tells it: the packages whose modules went into the
 * built scripts, and the kept list that the build holds itself to, so that a package which comes into the
 * viewer, leaves it or changes its licence is seen in a change of that list.
 */

/** A package with a module inside, and the folder where that package lies. */
export interface PackageInside {
  name: string
  folder: string
}

/** What a list of modules shows inside: the packages, and the files of the repository itself from its top. */
export interface Inside {
  packages: PackageInside[]
  files: string[]
}

const PACKAGES_FOLDER = '/node_modules/'

/** The path that the name of a module stands for: without the mark of a made name and without what follows a question mark, with a slash for every separator. */
const pathOf = (module: string): string => module.replace(/^\0/, '').split('?')[0].replaceAll('\\', '/')

/**
 * The packages and the files of the repository among the names of the modules of a built script. A package is
 * the folder after the last folder of packages in the path, a scoped name whole, so a package that lies inside
 * another is told apart by its own folder. A name that is neither, as a helper of the bundler, gives nothing.
 * Each stands once, in the order of the names.
 */
export function insideOf(modules: readonly string[], top: string): Inside {
  const under = `${pathOf(top)}/`
  const folders = new Map<string, string>()
  const files = new Set<string>()
  for (const path of modules.map(pathOf)) {
    const at = path.lastIndexOf(PACKAGES_FOLDER)
    if (at < 0) {
      if (path.startsWith(under)) files.add(path.slice(under.length))
      continue
    }
    const [first, second] = path.slice(at + PACKAGES_FOLDER.length).split('/')
    const name = first.startsWith('@') ? `${first}/${second ?? ''}` : first
    if (name === '' || name.endsWith('/')) continue
    folders.set(`${path.slice(0, at)}${PACKAGES_FOLDER}${name}`, name)
  }
  const byNameThenFolder = (a: PackageInside, b: PackageInside): number => (a.name === b.name ? (a.folder < b.folder ? -1 : 1) : a.name < b.name ? -1 : 1)
  return { packages: [...folders].map(([folder, name]) => ({ name, folder })).sort(byNameThenFolder), files: [...files].sort() }
}

/** The words of a package that declares no licence. */
const NONE_DECLARED = 'none declared'

/** The licence that a package declares, in the words of its package.json; a package whose file says none in one word declares none. */
export function declaredLicence(packageJson: unknown): string {
  const said = typeof packageJson === 'object' && packageJson !== null ? (packageJson as { license?: unknown }).license : undefined
  return typeof said === 'string' && said.trim() !== '' ? said : NONE_DECLARED
}

/** The kept list, from the top of the repository. */
export const KEPT_LIST = 'src/embed/build/packagesInside.txt'

/** What ends the line of a package that brings no licence file. */
const NO_FILE = '; no licence file'

/** A line of the kept list: a package, the licence that it declares, and whether it is known to bring no licence file. */
export interface KeptLine {
  name: string
  declares: string
  noFile: boolean
}

/** The line of the kept list for a package. */
export const lineOf = ({ name, declares, noFile }: KeptLine): string => `${name}: ${declares}${noFile ? NO_FILE : ''}`

/** The lines of the kept list. A line that begins with # and an empty line say nothing. It throws at a line of another form and at a package named twice. */
export function keptList(text: string): KeptLine[] {
  const lines: KeptLine[] = []
  for (const written of text.split(/\r?\n/)) {
    if (written.trim() === '' || written.startsWith('#')) continue
    const read = /^(\S+): (\S.*?)$/.exec(written)
    if (!read) throw new Error(`${KEPT_LIST} holds the line "${written}", which is not a package, a colon, a space and a licence.`)
    const [, name, said] = read
    if (lines.some((line) => line.name === name)) throw new Error(`${KEPT_LIST} names the package ${name} twice.`)
    const noFile = said.endsWith(NO_FILE)
    lines.push({ name, declares: noFile ? said.slice(0, -NO_FILE.length) : said, noFile })
  }
  return lines
}

/** Where the kept list and the packages inside the file differ: a sentence for each line to add, to take out or to turn. Empty where they agree. */
export function heldToTheList(list: readonly KeptLine[], inside: readonly { name: string; declares: string }[]): string[] {
  const told = new Map(list.map((line) => [line.name, line]))
  const found = new Map(inside.map((one) => [one.name, one]))
  return [
    ...[...found.values()].filter(({ name }) => !told.has(name)).map(({ name, declares }) => `The file holds the package ${name}: add the line "${lineOf({ name, declares, noFile: false })}" to ${KEPT_LIST}.`),
    ...list.filter(({ name }) => !found.has(name)).map(({ name }) => `The file no longer holds the package ${name}: take its line out of ${KEPT_LIST}.`),
    ...inside.filter(({ name, declares }, at) => told.has(name) && told.get(name)!.declares !== declares && inside.findIndex((one) => one.name === name && one.declares === declares) === at).map(({ name, declares }) => `The package ${name} declares "${declares}" and its line of ${KEPT_LIST} says "${told.get(name)!.declares}": read its licence, then turn the line.`),
  ]
}

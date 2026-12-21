/**
 * The page of notices of the repository, read as a text. Its part on what lies in the repository is a list of
 * bullets, and each bullet names the places of its thing between backquotes: a thing of others is tied to its
 * bullet by those places. Its part on the other packages says in one line for each package that offers a
 * choice of licences which of them is taken. The build reads the page; no sentence of it is typed in a source file.
 */

/** The page, from the top of the repository. */
export const NOTICES_PAGE = 'THIRD-PARTY-NOTICES.md'

/** The heading of the part on what lies in the repository. */
export const IN_THE_REPOSITORY = 'In this repository'

/** The lines under a heading of the page, up to its next heading of any depth; none where the page has no such heading. */
function linesUnder(page: string, heading: string): string[] {
  const lines = page.split(/\r?\n/)
  const at = lines.findIndex((line) => line.replace(/^#+ /, '') === heading && line.startsWith('#'))
  if (at < 0) return []
  const rest = lines.slice(at + 1)
  const next = rest.findIndex((line) => line.startsWith('#'))
  return next < 0 ? rest : rest.slice(0, next)
}

const BULLET = '- '

/** A bullet of the page: its one line as it stands after its hyphen and its space, and the places that it names. */
export interface Bullet {
  line: string
  /** Its words between backquotes that hold a slash, in its order. The name of a file alone is no place. */
  places: string[]
}

/** The bullets of the part on what lies in the repository, in the order of the page. */
export const bulletsInTheRepository = (page: string): Bullet[] =>
  linesUnder(page, IN_THE_REPOSITORY)
    .filter((line) => line.startsWith(BULLET))
    .map((line) => line.slice(BULLET.length))
    .map((line) => ({ line, places: [...line.matchAll(/`([^`]+)`/g)].map(([, word]) => word).filter((word) => word.includes('/')) }))

/** The one bullet that names these places and no other, in this order; nothing where no bullet does, or more than one. */
export function bulletOf(bullets: readonly Bullet[], places: readonly string[]): Bullet | undefined {
  const found = bullets.filter((bullet) => bullet.places.length === places.length && bullet.places.every((place, at) => place === places[at]))
  return found.length === 1 ? found[0] : undefined
}

/** The heading of the part on the packages that an installation fetches. */
export const THE_OTHER_PACKAGES = 'The other packages'

/** A package offers a choice of licences where the licence that it declares holds the word OR between two spaces. */
export const offersAChoice = (declares: string): boolean => declares.includes(' OR ')

/**
 * The line of the page that says under which licence a package with a choice is taken: the one line of the
 * part on the other packages that begins with the name between backquotes, as it stands after its hyphen and
 * its space. Nothing where that part has no such line, or more than one.
 */
export function lineOfAChoice(page: string, name: string): string | undefined {
  const lines = linesUnder(page, THE_OTHER_PACKAGES).filter((line) => line.startsWith(`${BULLET}\`${name}\` `))
  return lines.length === 1 ? lines[0].slice(BULLET.length) : undefined
}

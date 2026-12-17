import { existsSync, readFileSync } from 'node:fs'

const ROOT = new URL('../../', import.meta.url)

/** A file of the repository as text, by its path from the root. */
export const read = (path: string): string => readFileSync(new URL(path, ROOT), 'utf8')

/** Whether the repository holds a file at this path from the root. */
export const isThere = (path: string): boolean => existsSync(new URL(path, ROOT))

/** A text on one line, so that a sentence is found however it is wrapped. */
export const onOneLine = (text: string): string => text.replace(/\s+/g, ' ')

/** The bullets of a page, each with the lines that carry it on. */
export const bulletsOf = (page: string): string[] => page.match(/^- .*(?:\n {2}.*)*/gm) ?? []

/** How a heading is addressed in a link: small letters, blanks as hyphens, no other marks. */
export const anchorOf = (heading: string): string => heading.toLowerCase().replace(/[^a-z0-9 -]/g, '').replaceAll(' ', '-')

/** What a page says under a heading of its second level, as far as the next such heading: nothing where it has none. */
export function partUnder(page: string, heading: string): string {
  const from = page.indexOf(`\n## ${heading}\n`)
  return from < 0 ? '' : page.slice(from + heading.length + 5).split('\n## ')[0]
}

/** The rows of the first table of a text, each as its cells, without the row of headings and the rule under it. */
export const tableRowsOf = (text: string): string[][] =>
  (text.match(/^\|.*\|$/gm) ?? []).slice(2).map((row) => row.slice(1, -1).split('|').map((cell) => cell.trim()))

/** The links of a page at this path that lead to no file of the repository, or to no heading of the file. */
export function deadLinksOf(path: string): string[] {
  const page = new URL(path, ROOT)
  return [...read(path).matchAll(/\]\(([^)#]*)(?:#([^)]+))?\)/g)]
    .filter(([, file, anchor]) => {
      const target = file === '' ? page : new URL(file, page)
      if (!existsSync(target)) return true
      const headings = readFileSync(target, 'utf8').match(/^#+ .*$/gm) ?? []
      return anchor !== undefined && !headings.some((heading) => anchorOf(heading.replace(/^#+ /, '')) === anchor)
    })
    .map(([link]) => link)
}

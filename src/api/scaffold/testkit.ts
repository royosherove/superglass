import { loadSample } from '../../samples'
import type { ArchDocument, DiagramContent, NodeItem } from '../../model/types'
import { NAMES_READ, NAMES_WRITTEN } from './mark'
import type { Scaffold, ScaffoldFile } from './types'

/** What the tests of the starter share: an example by its id, a file by its path, and where a page's links lead. */

const EXAMPLE = 'ai-software-factory'

/** The names under which a starter is read and a new one is not written: the first such pair, today's word first. */
export const [OTHER_NAMES] = NAMES_READ.filter((names) => names.markFile !== NAMES_WRITTEN.markFile)

export function example(id: string = EXAMPLE): ArchDocument {
  const doc = loadSample(id)
  if (!doc) throw new Error(`There is no example "${id}".`)
  return doc
}

/** A shape of a diagram by its name. */
export function shapeNamed(content: DiagramContent, label: string): NodeItem {
  const node = Object.values(content.nodes).find((one) => one.label === label)
  if (!node) throw new Error(`No shape is called "${label}".`)
  return node
}

export function textOf(scaffold: Scaffold, path: string): string {
  const file = scaffold.files.find((one) => one.path === path)
  if (!file) throw new Error(`The starter has no file "${path}". It has: ${scaffold.files.map((one) => one.path).join(', ')}`)
  return file.text
}

/** The paths a Markdown file's links lead to, each read from the file's own folder. A bracket written with a backslash opens no link. */
export function linksOf(file: ScaffoldFile): string[] {
  const folder = file.path.split('/').slice(0, -1)
  return [...file.text.matchAll(/(?<!\\)\]\(([^)\s]+)\)/g)].map(([, way]) => {
    const parts = [...folder]
    for (const part of way.split('/')) {
      if (part === '..') parts.pop()
      else parts.push(part)
    }
    return parts.join('/')
  })
}

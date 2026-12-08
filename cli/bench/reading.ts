import { show } from '../../src/api/fields'
import type { ArchDocument, EdgeItem, ID, NodeItem, Scenario } from '../../src/model/types'

/** What the proofs read of a drawing: its things by the names a person says. */

/** Two names are one when they differ only in capital letters and in white space. */
function sameName(a: string, b: string): boolean {
  const plain = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase()
  return plain(a) === plain(b)
}

export function shapesNamed(doc: ArchDocument, name: string): NodeItem[] {
  return Object.values(doc.nodes).filter((node) => sameName(node.label, name))
}

export function scenariosNamed(doc: ArchDocument, name: string): Scenario[] {
  return (doc.factory?.scenarios ?? []).filter((scenario) => sameName(scenario.name, name))
}

/** The one thing of a list. An ask's names each fit exactly one thing of its example: a test holds that. */
export function the<T>(found: readonly T[], name: string): T {
  if (found.length !== 1) throw new Error(`${show(name)} fits ${found.length} things of the drawing, not one.`)
  return found[0]
}

export function connectorsBetween(doc: ArchDocument, from: ID, to: ID): EdgeItem[] {
  return Object.values(doc.edges).filter((edge) => edge.source.nodeId === from && edge.target.nodeId === to)
}

export function connectorsAt(doc: ArchDocument, shape: ID): EdgeItem[] {
  return Object.values(doc.edges).filter((edge) => edge.source.nodeId === shape || edge.target.nodeId === shape)
}

/** Whether a colour reads as orange: between red and yellow, strong, neither near black nor near white. */
export function isOrange(color: string): boolean {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)
  if (!hex) return false
  // "#f80" is "#ff8800": the app keeps a fill as it was written.
  const parts = hex[1].length === 3 ? [...hex[1]].map((digit) => digit + digit) : (hex[1].match(/../g) ?? [])
  const [red, green, blue] = parts.map((part) => parseInt(part, 16) / 255)
  const most = Math.max(red, green, blue)
  const least = Math.min(red, green, blue)
  const light = (most + least) / 2
  if (most !== red || most === least) return false
  const strength = (most - least) / (1 - Math.abs(2 * light - 1))
  const hue = 60 * ((green - blue) / (most - least))
  return hue >= 15 && hue <= 45 && strength >= 0.5 && light >= 0.35 && light <= 0.8
}

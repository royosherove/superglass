import { conceptById } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { FACTORY_LIMITS } from '../model/validate'
import { bindingsOf, NAMED, placesOf, readBinding, STANDS_FOR_FACT } from './binding'
import { conceptOfArn } from './kinds'
import { accountShown, clashMeans, notAForm, SAYS, tooLong } from './words'

/**
 * What the app SAYS of a shape's fact "Stands for" (docs/live-aws.md, "The binding"): the row of the Design tab
 * and the sign on the shape read these and nothing else. Pure. A pasted ARN is kept as pasted; what is shown of
 * its account is its last four digits, everywhere.
 */

/** The bindings of a fact are separated by a comma and a space. */
const BETWEEN = ', '

/** An account's twelve digits as an ARN holds them, between its region and its resource. */
const ACCOUNT = /^(arn:[^:]*:[^:]*:[^:]*:)(\d{12})(:)/i

/** The same as the app shows it: the last four digits. */
const SHOWN_ACCOUNT = new RegExp(`^(arn:[^:]*:[^:]*:[^:]*:)${accountShown('')}(\\d{4})(:)`, 'i')

const partsOf = (fact: string): string[] => (fact.trim() === '' ? [] : fact.trim().split(/,\s+/))

/** A fact as the app shows it: every account but for its last four digits. */
export function standsForShown(fact: string): string {
  return partsOf(fact)
    .map((part) => part.replace(ACCOUNT, (_, before: string, account: string, after: string) => before + accountShown(account) + after))
    .join(BETWEEN)
}

/** What one binding stands for, in words, with the capitals it was written with: null for a text that is none of the forms. */
export function saysOf(written: string): string | null {
  const part = written.trim()
  const binding = readBinding(part)
  if (binding === null) return null
  if (binding.form === 'client') return SAYS.client
  const name = part.slice(part.indexOf(':') + 1).trim()
  if (binding.form !== 'arn') return SAYS[binding.form](name)
  const resource = part.split(':').slice(5).join(':').replace(/\*$/, '')
  const cut = resource.search(/[/:]/)
  const kind = conceptById(conceptOfArn(binding.text) ?? undefined)?.aws?.short ?? binding.service
  return SAYS.arn(kind, cut > 0 ? resource.slice(cut + 1) : resource, binding.account, binding.region, binding.open)
}

/**
 * A typed ARN whose account is shown by its last four digits, with the account whole again: that of the stored
 * ARN it was shown from (the one equal up to the account, whose account ends in those digits), so that a kept ARN
 * can be corrected in place. As typed where the fact holds no such ARN.
 */
function withAccount(part: string, stored: readonly string[]): string {
  return part.replace(SHOWN_ACCOUNT, (shown, before: string, digits: string, after: string) => {
    const from = stored.map((held) => ACCOUNT.exec(held)).find((held) => held?.[1].toLowerCase() === before.toLowerCase() && held[2].endsWith(digits))
    return from ? before + from[2] + after : shown
  })
}

/**
 * What is kept of what a person typed into the row, or why nothing is. An account the row showed by its last
 * four digits is the one the fact holds: `stored` gives it back, so that a field left as it was shown changes
 * nothing. A binding said twice is kept once. An empty text takes the binding off.
 */
export function standsForKept(typed: string, stored: string): { fact: string } | { refused: string } {
  const held = partsOf(stored)
  const asShown = new Map(held.map((part) => [standsForShown(part), part]))
  const parts = partsOf(typed.replace(/\s+/g, ' ')).map((part) => asShown.get(part) ?? withAccount(part, held))
  if (parts.some((part) => part.includes(accountShown('')) || readBinding(part) === null)) return { refused: notAForm(NAMED) }
  const said = parts.map((part) => readBinding(part)?.text)
  const fact = parts.filter((_, at) => said.indexOf(said[at]) === at).join(BETWEEN)
  return fact.length > FACTORY_LIMITS.factValue ? { refused: tooLong(FACTORY_LIMITS.factValue) } : { fact }
}

/** One line of what a shape stands for. `warns`: it says that nothing is routed. */
interface StandsForLine {
  text: string
  warns: boolean
}

/**
 * What a shape stands for, a line for each binding, and under a binding that other shapes hold too the sentence
 * that says so: the rule never guesses between two. None for a shape that stands for nothing.
 */
export function standsForLines(doc: ArchDocument, shape: ID): StandsForLine[] {
  const { shapes } = placesOf(doc)
  const fact = shapes.find(({ node }) => node.id === shape)?.node.factory?.facts?.[STANDS_FOR_FACT]
  if (typeof fact !== 'string') return []
  const held = shapes.flatMap(({ node }) => [...new Set(bindingsOf(node).map((binding) => binding.text))])
  return partsOf(fact).flatMap((part) => {
    const says = saysOf(part)
    if (says === null) return []
    const text = readBinding(part)?.text
    const shapesWithIt = held.filter((other) => other === text).length
    return [{ text: says, warns: false }, ...(shapesWithIt > 1 ? [{ text: clashMeans(shapesWithIt), warns: true }] : [])]
  })
}

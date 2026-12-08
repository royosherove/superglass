/**
 * AWS CloudFormation's resource types by what a person typed: the one sieve of every list that finds them (the list
 * of commands, the Library's search, the door "AWS"). Written as AWS writes a type ("AWS::Lambda::Function", or a
 * part of one), a type is found by its own name; written as words ("lambda function"), by its label. Each list
 * hands in what it lists, with what a type is sought by, and gets back those the typing finds, in the same order.
 */
import { BETWEEN_TYPE_WORDS, cfnTypes } from './cfn'

/** What the types are called wherever a list shows them among other things. */
export const CFN_TYPES_GROUP = 'AWS CloudFormation'

/** What a type is sought by, in small letters. */
export interface SoughtType {
  /** AWS's own name of the type: "aws::lambda::function". */
  name: string
  /** The type's label, a space before each word: " lambda function". */
  words: string
}

/** The vendor's words say whose a type is, not which: they are passed over, and alone they find none. */
const VENDOR = new Set(['aws', 'amazon'])

/** What a type of that name and label is sought by. */
export function soughtBy(name: string, label: string): SoughtType {
  return { name: name.toLowerCase(), words: ` ${label.toLowerCase()}` }
}

let sought: ReadonlyArray<SoughtType & { type: string }> | undefined

/** Every type of the list by its name, with what it is sought by, as AWS lists them. Made at the first search. */
export function soughtCfnTypes(): ReadonlyArray<SoughtType & { type: string }> {
  sought ??= cfnTypes().map(({ type, label }) => ({ type, ...soughtBy(type, label) }))
  return sought
}

/** True where what was typed is written as AWS writes a type's name, which can mean nothing but a type. */
export function namesCfnType(typed: string): boolean {
  return typed.includes(BETWEEN_TYPE_WORDS)
}

/** The types whose own name holds what was typed, in small letters. */
export function cfnTypesByName<Type extends SoughtType>(types: readonly Type[], typed: string): Type[] {
  return types.filter((type) => type.name.includes(typed))
}

/**
 * The types whose label has a word that begins with each word typed, in small letters. A typing of fewer than
 * `fewestLetters` letters finds none: a letter or two begin a word of hundreds of labels.
 */
export function cfnTypesByWords<Type extends SoughtType>(types: readonly Type[], typed: string, fewestLetters: number): Type[] {
  const words = typed.split(/\s+/).filter((word) => !VENDOR.has(word))
  if (words.join('').length < fewestLetters) return []
  return types.filter((type) => words.every((word) => type.words.includes(` ${word}`)))
}

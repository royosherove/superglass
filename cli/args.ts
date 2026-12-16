import type { ParseArgsOptionsConfig } from 'node:util'
import { isRecord, show, showBare, showLines, showSome } from '../src/api/fields'
import { UsageError } from './errors'

/**
 * Reading values off the command line: the pure parts of argument handling, kept apart from the commands so
 * they can be tested on their own.
 */

/** What `parseArgs` hands back, loosely typed: commands read it with the helpers below. */
export interface Parsed {
  values: Record<string, string | boolean | Array<string | boolean> | undefined>
  positionals: string[]
}

export function text(args: Parsed, name: string): string | undefined {
  const value = args.values[name]
  return typeof value === 'string' ? value : undefined
}

/** The names typed after an option, separated by commas, the blanks round each dropped. Undefined where the option was not typed. */
export function names(args: Parsed, name: string): string[] | undefined {
  return text(args, name)?.split(',').map((typed) => typed.trim()).filter(Boolean)
}

export function flag(args: Parsed, name: string): boolean | undefined {
  const value = args.values[name]
  return typeof value === 'boolean' ? value : undefined
}

export function list(args: Parsed, name: string): string[] {
  const value = args.values[name]
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/**
 * `--at -40,-280` as `--at=-40,-280`.
 *
 * `parseArgs` refuses a value that starts with a dash ("argument is ambiguous"), which would make every
 * negative coordinate need the `=` form. A value that is plainly a number is not an option, so it is joined to
 * the option before it.
 */
export function joinNegativeValues(argv: readonly string[], options: ParseArgsOptionsConfig): string[] {
  const takesValue = new Set(
    Object.entries(options)
      .filter(([, spec]) => spec.type === 'string')
      .map(([name]) => `--${name}`),
  )
  const out: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--') {
      out.push(...argv.slice(i))
      break
    }
    const next = argv[i + 1]
    if (takesValue.has(arg) && next !== undefined && /^-[\d.]/.test(next)) {
      out.push(`${arg}=${next}`)
      i++
    } else {
      out.push(arg)
    }
  }
  return out
}

/**
 * A word of the command line as it was typed, for a sentence that sets it between marks of its own or, a
 * number, between none: cut and in letters alone, as a refusal says a text.
 */
export function asTyped(word: string): string {
  return showBare(word)
}

/** What the JSON parser says of a text that is none. It quotes a few letters of the text: they are said on one line and in letters alone. */
export function parserSaid(error: unknown): string {
  return error instanceof Error ? showLines(error.message.split('\n')[0]) : 'it could not be read'
}

export interface NumberRule {
  min?: number
  max?: number
  integer?: boolean
}

export function number(written: string | undefined, option: string, rule: NumberRule = {}): number | undefined {
  if (written === undefined) return undefined
  const value = Number(written)
  if (written.trim() === '' || !Number.isFinite(value)) throw new UsageError(`${option} must be a number, not ${show(written)}.`)
  if (rule.integer && !Number.isInteger(value)) throw new UsageError(`${option} must be a whole number, not ${asTyped(written)}.`)
  if (rule.min !== undefined && value < rule.min) throw new UsageError(`${option} must be at least ${rule.min}, not ${asTyped(written)}.`)
  if (rule.max !== undefined && value > rule.max) throw new UsageError(`${option} must be at most ${rule.max}, not ${asTyped(written)}.`)
  return value
}

/** `--at 240,-80` (x, then z: z runs down the page) or `--at auto`. */
export function point(written: string | undefined, option = '--at'): 'auto' | { x: number; z: number } | undefined {
  if (written === undefined) return undefined
  if (written.trim().toLowerCase() === 'auto') return 'auto'
  const parts = written.split(',').map((part) => part.trim())
  const [x, z] = parts.map(Number)
  if (parts.length !== 2 || parts.some((part) => part === '') || !Number.isFinite(x) || !Number.isFinite(z)) {
    throw new UsageError(`${option} takes two numbers, x and z, as in ${option} 240,-80 (z runs down the page), or "auto"; got ${show(written)}.`)
  }
  return { x, z }
}

/** `--size 200x100` (width x depth) or `--size 200x100x60` (and how tall it stands). */
export function size(written: string | undefined, option = '--size'): { width: number; depth: number; height?: number } | undefined {
  if (written === undefined) return undefined
  const parts = written.toLowerCase().split('x').map((part) => part.trim())
  const numbers = parts.map(Number)
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => part === '') || numbers.some((n) => !Number.isFinite(n) || n < 0)) {
    throw new UsageError(`${option} takes width x depth, or width x depth x height, as in ${option} 200x100 or ${option} 200x100x60; got ${show(written)}.`)
  }
  const [width, depth, height] = numbers
  return height === undefined ? { width, depth } : { width, depth, height }
}

export function oneOf<T extends string>(written: string | undefined, option: string, allowed: readonly T[]): T | undefined {
  if (written === undefined) return undefined
  const match = allowed.find((candidate) => candidate.toLowerCase() === written.trim().toLowerCase())
  if (match === undefined) throw new UsageError(`${option} must be one of ${allowed.join(', ')}; got ${show(written)}.`)
  return match
}

/** The names that every object of JavaScript answers to without holding them as keys of its own: no part of a key is one of them. */
const NEVER_A_KEY: readonly string[] = ['__proto__', 'constructor', 'prototype']

/**
 * `--option key=value` pairs as an object. A value that reads as JSON is taken as JSON (`duration=4`,
 * `perLayer=false`, `viewport={"width":1200}`); anything else is text. A dotted key nests:
 * `viewport.width=1200`.
 */
export function keyValues(pairs: readonly string[], option = '--option'): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const pair of pairs) {
    const split = pair.indexOf('=')
    const key = split < 0 ? '' : pair.slice(0, split).trim()
    if (key === '') throw new UsageError(`${option} takes key=value, as in ${option} duration=4; got ${show(pair)}.`)
    const raw = pair.slice(split + 1)
    let value: unknown = raw
    try {
      value = JSON.parse(raw)
    } catch {
      // Not JSON: plain text.
    }
    const steps = key.split('.')
    const never = steps.find((step) => NEVER_A_KEY.includes(step))
    if (never !== undefined) throw new UsageError(`${option} takes no key named ${show(never)}; got ${show(pair)}.`)
    let target = out
    for (const step of steps.slice(0, -1)) {
      const inner = target[step]
      if (typeof inner !== 'object' || inner === null || Array.isArray(inner)) target[step] = {}
      target = target[step] as Record<string, unknown>
    }
    target[steps[steps.length - 1]] = value
  }
  return out
}

/** The fields that the API takes beside "ops", each with the sentence that names the option of `apply` for it. */
const OPTION_FOR_FIELD: ReadonlyMap<string, string> = new Map([
  ['dryRun', 'To try the operations without changing anything, "apply" takes --dry-run.'],
  ['ifRevision', 'To change a diagram only while it is at a revision, "apply" takes --if-revision.'],
])

/** Refuses a field beside "ops": it would be left unread, and whoever wrote it would not be told. */
function refuseBesideOps(holder: Record<string, unknown>, source: string): void {
  const beside = Object.keys(holder).filter((key) => key !== 'ops')
  if (beside.length === 0) return
  const options = beside.flatMap((key) => OPTION_FOR_FIELD.get(key) ?? [])
  throw new UsageError([`${source} holds ${showSome(beside)} beside "ops": it must hold the list of operations and nothing else.`, ...options].join(' '))
}

/** A batch of operations from a file or standard input: a JSON list, or `{ "ops": [ … ] }` with no other field. */
export function readOps(json: string, source: string): unknown[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch (error) {
    throw new UsageError(`${source} is not valid JSON (${parserSaid(error)}). Expected a list of operations: [{ "op": "addShape", … }].`)
  }
  const ops = Array.isArray(parsed) ? parsed : isRecord(parsed) ? parsed.ops : undefined
  if (!Array.isArray(ops)) {
    throw new UsageError(`${source} must hold a list of operations, [{ "op": "addShape", … }], or { "ops": [ … ] }.`)
  }
  if (isRecord(parsed)) refuseBesideOps(parsed, source)
  return ops
}

/** An object without the keys whose value is undefined, so an op carries only what was asked for. */
export function compact<T extends Record<string, unknown>>(fields: T): Partial<T> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<T>
}

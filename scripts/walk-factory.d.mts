import type { Page } from '@playwright/test'

/** The types of scripts/walk-factory.mjs, for `e2e/factory-walk.spec.ts` and for anyone who writes a step. */

export type WalkTheme = 'dark' | 'light'

/** What an expectation came to: it passed, the part is there and is not what the specification says, or the part is not in the tree yet. */
export type WalkResult = 'pass' | 'fail' | 'not yet'

/** The specification's clause in plain words, or the clause and what exactly is expected. */
export type WalkClause = string | { expectation: string; expected?: string }

export interface WalkContext {
  theme: WalkTheme
  /**
   * One expectation in the log. `ok`: true, false, or 'not yet' for a part that is not in the tree yet.
   * `expected`: what exactly was expected, when the clause alone does not say it. Returns true when it passed.
   */
  expect(clause: WalkClause, seen: unknown, ok: boolean | 'not yet', expected?: unknown): boolean
  /** Saves a picture now and returns its path; null when the walk keeps no pictures. */
  shot(label?: string): Promise<string | null>
  /** One line under the step. */
  log(text: string): void
}

export interface WalkStep {
  /** Lower case, words joined by '-'. `--only` finds a step by its name, by its first word or by its check. */
  name: string
  /** The acceptance check it is a step of, where it is one of its own (26, 27, 28). */
  check?: number
  run(page: Page, ctx: WalkContext): Promise<void>
}

export interface WalkRow {
  theme: WalkTheme
  step: string
  expectation: string
  result: WalkResult
  expected: string
  seen: string
}

export interface WalkStepDone {
  theme: WalkTheme
  name: string
  picture: string | null
  pictures: string[]
  pageErrors: string[]
  notes: string[]
  seconds: number
}

export interface WalkOutcome {
  theme: WalkTheme
  steps: WalkStepDone[]
  rows: WalkRow[]
  counts: { pass: number; fail: number; notYet: number }
  /** True when there was at least one expectation and every one passed. */
  ok: boolean
}

export interface WalkOptions {
  theme?: WalkTheme
  /** The folder for this theme's pictures; null keeps none. */
  shots?: string | null
  log?: (line: string) => void
  /** The names, first words or check numbers of the steps to report; 'views' is every step of checks 26 to 28, 'bottleneck' every step of the walk of Bottleneck. */
  only?: string[] | null
  /** The address of the app; without it the walk opens '/' of the page's context (its `baseURL`). */
  base?: string
}

export const WALK_VIEWPORT: { width: number; height: number }
export const WALK_THEMES: WalkTheme[]
/** Check 1 as a list of steps, (a) to (g), with check 25 at each switch of view, and (h), the switch back to Build. */
export const steps: WalkStep[]
export function walk(page: Page, options?: WalkOptions): Promise<WalkOutcome>
/**
 * The app a walk is done on, with no live reload: the wave's one app server while a wave shares the machine,
 * else a dev server of the walk's own on a free port.
 */
export function startWalkApp(): Promise<{ url: string; close(): Promise<void> }>
export function sayCounts(result: WalkOutcome): string

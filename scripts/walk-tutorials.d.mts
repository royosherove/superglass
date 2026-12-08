import type { Browser } from '@playwright/test'

/** The types of scripts/walk-tutorials.mjs, for `e2e/tutorials-walk.spec.ts` and for anyone who reads its result. */

export type TutorialsTheme = 'dark' | 'light'

export interface TutorialsRow {
  theme: TutorialsTheme
  /** `<tutorial>/<task>`, `<tutorial>/end`, a step beside the lessons, or 'the list'. */
  name: string
  expectation: string
  result: 'pass' | 'fail'
  expected: string
  seen: string
}

/** How many tutorials and how many tasks. */
export interface TutorialsCount {
  tutorials: number
  tasks: number
}

export interface TutorialsOutcome {
  theme: TutorialsTheme
  rows: TutorialsRow[]
  /** Every line of the output, each named by its theme and its tutorial and task, or its step. */
  lines: string[]
  counts: { pass: number; fail: number }
  /** The tutorials that were carried out to their end, and the tasks whose keys did them. */
  walked: TutorialsCount
  /** What the list on the page holds. */
  listed: TutorialsCount
  pictures: string[]
  /** The words of `only` that name no tutorial of the list and no step. */
  unknown: string[]
  /** The fault trial: how often the lesson's module was asked for, and how often the copy was sent. */
  faultLaid: { asked: number; done: number; missing: boolean }
  /** True when there are expectations, none failed, and `only` named nothing unknown. */
  ok: boolean
}

export interface TutorialsOptions {
  /** The address of the app ('http://127.0.0.1:5175'). */
  base?: string
  theme?: TutorialsTheme
  /** The folder for this theme's pictures; null keeps none. */
  shots?: string | null
  log?: (line: string) => void
  /** The ids of tutorials of the list and the names of steps to walk; null walks everything. */
  only?: string[] | null
  /** The fault trial: in the copy of this lesson's module the page gets, `find` reads `put`. A dev server only. */
  fault?: { lesson: string; find: string; put: string } | null
  /** The other trial: the id of a lesson whose file is kept from the page. A dev server only. */
  without?: string | null
}

export const TUTORIALS_THEMES: TutorialsTheme[]
/**
 * The app a walk of the tutorials is done on, with no live reload: the wave's one app server while a wave shares
 * the machine, else a dev server of the walk's own on a free port.
 */
export function startTutorialsApp(): Promise<{ url: string; close(): Promise<void> }>
/** Walks every tutorial of the list and every step beside them in `browser`, in one theme. Never throws for what it finds. */
export function walkTutorials(browser: Browser, options?: TutorialsOptions): Promise<TutorialsOutcome>
export function sayCounts(result: TutorialsOutcome): string

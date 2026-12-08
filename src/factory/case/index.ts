/**
 * The business case (the owner's feature 15): today against the factory as drawn, for one change, on one page.
 * `casePage` is the page as data and `caseText` its plain lines; `caseMissing` says why a drawing has none. Inside:
 * ./before reads today, ./after one run, ./split is the one split of a run's money into machines and people,
 * ./rate and ./change say what the page may claim. Pure: no React, no store, so every door can read it.
 */
export { CASE_TITLE, caseMissing, casePage } from './page'
export type { CaseAnswer, CasePage, CaseRow } from './page'
export { caseText } from './text'

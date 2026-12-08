import { TECH } from '../name.mjs'

/**
 * What the server and its callers say to each other in spellings that follow the technical word of the
 * declaration: who asks, what an answer says of itself, the name that the server's health answers, and the
 * marks in the page that the server hands out. Each is read under today's word and under every earlier one,
 * today's first. No other module asks which spellings are read.
 *
 * A plain module, so that the server, the command line and the page load the same reader as it stands.
 */

/**
 * What was sent in the header of this name, as Node read it: the header of today's word where it was sent,
 * whatever it says, else that of the newest earlier word under which it was sent. Nothing where none was.
 */
export function sentHeader(headers, name) {
  for (const head of TECH.header.read) {
    const sent = headers[head + name]
    if (sent !== undefined) return sent
  }
  return undefined
}

/** Whether a health's answer names the server by today's word or by an earlier one, to the letter. */
export function isHealthName(name) {
  return typeof name === 'string' && TECH.healthName.read.includes(name)
}

/** Whether the server laid this mark in a page, under any word: one exact question for each spelling. */
export function pageIsMarked(page, mark) {
  return TECH.pageMark.read.some((head) => page.querySelector(`meta[name="${head}${mark}"]`) !== null)
}

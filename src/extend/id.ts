/**
 * The id of an extension: `x-`, then lower-case letters, digits and hyphens, 32 characters at most in all. The
 * prefix keeps every list of today closed and true: nothing the app ships begins with `x-`, so "is this from
 * outside the build" is read off the id alone, in the tab, on the server and in a file on another machine.
 *
 * A file of its own, with nothing else in it: whatever only asks this question (the app's start, the API's list
 * of views) reads it without the door coming along.
 */
const EXTENSION_ID = /^x-[a-z0-9][a-z0-9-]{0,29}$/

export function isExtensionId(value: unknown): value is string {
  return typeof value === 'string' && EXTENSION_ID.test(value)
}

/** What a caller wrote where an id was asked, as a sentence shows it: on one line, 40 characters at the most. */
export function idSaid(written: string): string {
  return String(written)
    .replace(/[^\x20-\x7e]/g, '?')
    .slice(0, 40)
}

/** Whether a text is dots alone: a part of an address that is only dots is read as a place, never as a name. */
export const isDotsAlone = (text: string): boolean => /^\.+$/.test(text)

/**
 * A name as one part of an address, coded so that it stays one part. None for no text at all, which would be
 * no part, and for dots alone: an address is never built from such a name.
 */
export function partOfAddress(name: string): string | undefined {
  return name === '' || isDotsAlone(name) ? undefined : encodeURIComponent(name)
}

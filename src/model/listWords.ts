/**
 * Names as a sentence lists them: "A", "A and B", "A, B and C", and with `last` "A, B or C". Empty for no name.
 * Every name is said: a caller that says a few of many counts the rest itself.
 */
export function listWords(names: readonly string[], last: 'and' | 'or' = 'and'): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} ${last} ${names[names.length - 1]}`
}

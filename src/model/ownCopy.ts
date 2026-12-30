/**
 * A copy of plain data (a document, or a part of one) that may be changed in place, with every text shared:
 * a text never changes, and those of pictures and files can be most of a drawing. `structuredClone` writes each of them again,
 * which for many copies of one drawing is more memory than there is.
 */
export function ownCopy<Data>(data: Data): Data {
  if (Array.isArray(data)) return data.map(ownCopy) as Data
  if (typeof data !== 'object' || data === null) return data
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, ownCopy(value)])) as Data
}

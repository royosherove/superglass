/** The bounds of laying a drawing out that are this folder's own: the shared ones stand in `IMPORT_LIMITS`. */
export const LAID_LIMITS = {
  /**
   * The longer side of a drawing that is laid out along its connectors without a second look. A longer one (one
   * shape joined to hundreds is a column of them) is laid in equal cells too, and the shorter of the two is kept.
   */
  longestFlow: 20_000,
  /**
   * Characters of the names under shapes that are measured for the room they take, of one drawing together. Wrapping
   * the million that a file may hold takes about a second, these a tenth of one.
   */
  nameCharactersInAll: 100_000,
} as const

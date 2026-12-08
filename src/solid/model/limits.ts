/** Every bound on a 3D model file that is read, kept or drawn. */
export const MODEL_LIMITS = {
  /** Triangles of a file that is read. */
  trianglesRead: 2_000_000,
  /** Bytes of a file that is read: a binary STL of `trianglesRead` triangles. */
  bytesRead: 100_000_084,
  /** Triangles of a model that is kept and drawn: a finer one is made coarser. */
  trianglesKept: 100_000,
  /** Bytes of the stored form at the most: a painted model of `trianglesKept` triangles. */
  bytesStored: 2_000_032,
  /** Triangles of all the models that stand in one drawing. */
  trianglesDrawn: 1_000_000,
  /** Seconds a file may take before the worker that reads it is ended. */
  secondsToRead: 10,
  /** Seconds a stored form's picture may take before the worker that paints it is ended. */
  secondsToPaint: 2,
  /** The picture's longer side in pixels: at the most, and the least it is halved down to. */
  pictureSide: 256,
  pictureSideLeast: 16,
  /** Samples the painter may walk for one picture. */
  pictureSamples: 40_000_000,
  /** The names of files that a model asked for and that did not come with it, which are said back; and the letters of each at the most. */
  namesMissed: 8,
  nameLetters: 60,
} as const

/** What stands before the last letters of a name that had more letters than are said. */
export const NAME_CUT = '…'

/** Bytes of a file that are in hand at a time while it is read: a whole number of a binary STL's triangles. */
export const SLICE_BYTES = 819_200

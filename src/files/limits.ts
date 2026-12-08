/** Every bound on a file a diagram uses. The sentences that name them are in `words.ts`. */

const MB = 1024 * 1024

export const FILE_LIMITS = {
  /** One file in the workspace's store. */
  file: 32 * MB,
  /** All files of one workspace's store, unless the server was started with another bound. */
  store: 2048 * MB,
  /** Uploads a minute from one client. */
  uploadsAMinute: 60,
  /** Uploads a minute from one address, whatever its senders call themselves: a name is the sender's to choose, and this bounds what changing it buys. */
  uploadsAMinuteAnAddress: 120,
  /** A picture of the table: its longer side in pixels, and its bytes. */
  pictureSide: 4096,
  pictureBytes: 8 * MB,
  /** One file kept inside a document, where no server is. A file from another hand may hold a larger `data`: its hash is reckoned on reading as any other's. */
  inside: 2 * MB,
  /** All files kept inside one document. */
  insideAll: 16 * MB,
  /** A file's name as text. */
  name: 120,
  /** An entry's small picture, as the characters of its data URL. */
  preview: 24_000,
  /** The entries of one document's table. */
  entries: 2000,
  /** The triangles of a stored model: what a drawing keeps of one, however many its file had. */
  triangles: 100_000,
} as const

/**
 * The files of a pack's samples as an answer hands them before the pack is installed: for each sample that the
 * card names, the text of its shape's file and of its picture. The server lays them into the answer within
 * these bounds.
 */

export const SAMPLE_LIMITS = {
  /** Bytes of one picture: a larger one is not handed. */
  pictureBytes: 60_000,
  /** Bytes that the samples of one answer take in it, the files of shapes and the pictures together. */
  answerBytes: 2_000_000,
} as const

/** One sample: its id as the card says it, the text of its shape's file and the text of its picture, each only where it is handed. */
export interface SampleFile {
  id: string
  shape?: string
  picture?: string
}

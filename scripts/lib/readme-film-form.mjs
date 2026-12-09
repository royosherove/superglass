// The form of the film at the head of the README (../record-readme-film.mjs): its size, how many pictures a second,
// and the bounds it keeps. Nothing is imported here and no page is touched, so that a unit test holds the file by
// the same numbers (src/publicRepository.test.ts).

export const FILM = {
  /** Where the film lies, from the repository's root: the README shows it by this path. */
  file: 'docs/drawn-flat-then-3d-layers-and-flow.gif',
  /** As wide as GitHub shows a README's picture, so that one pixel of the file is one pixel of the page. */
  width: 880,
  height: 550,
  /** Pictures a second while something moves; a picture that equals the one before it is no new frame. */
  fps: 10,
  /** The README's page comes fast and a film is watched to its end: a film past either bound is not written. */
  most: { seconds: 30, bytes: 4_000_000 },
}

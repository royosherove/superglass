import { planTakeFilm } from '../recording'

/** The sides of the video that the film maker plans on a page of this size, as a page of the docs says a size. */
export function videoOf(viewport: { width: number; height: number }): string {
  const { width, height } = planTakeFilm(1000, viewport)
  return `${width} × ${height}`
}

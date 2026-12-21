import { useEffect, useState } from 'react'
import type { StagePart, Viewport } from '../../../scene/stage/math'
import { useUI } from '../../../store/uiStore'
import { cx } from '../../kit'
import { frameOnStage } from './filmFrame'
import { useMovie, useMovieInHand } from './store'
import './movie.css'

/**
 * The film's frame over the stage (the view's brief, rule 7): what is outside the picture of the movie in hand
 * is dimmed while a person works, and put out while the card's Play shows the film or presenting shows it to a
 * room, so that the page shows what the file will show. It lies over the stage alone and takes no pointer; ./frameHost.ts puts it there while the
 * Movie view is open.
 */

const box = (part: StagePart): { left: number; top: number; width: number; height: number } => ({ left: part.x, top: part.y, width: part.width, height: part.height })

function useSizeOf(stage: HTMLElement): Viewport {
  const [size, setSize] = useState<Viewport>({ width: stage.clientWidth, height: stage.clientHeight })
  useEffect(() => {
    const watcher = new ResizeObserver(() => setSize({ width: stage.clientWidth, height: stage.clientHeight }))
    watcher.observe(stage)
    return () => watcher.disconnect()
  }, [stage])
  return size
}

export function Frame({ stage }: { stage: HTMLElement }) {
  const movie = useMovieInHand()
  const playsHidden = useMovie((s) => s.filming)
  const presenting = useUI((s) => s.presenting)
  const filming = playsHidden || presenting
  const size = useSizeOf(stage)
  if (!movie || size.width < 1 || size.height < 1) return null
  const { frame, bands } = frameOnStage(movie.shape, size)
  return (
    <>
      {bands.map((band, index) => (
        <div key={index} className={cx('movie-frame__band', filming && 'movie-frame__band--film')} style={box(band)} />
      ))}
      {!filming && <div className="movie-frame__edge" data-testid="movie-frame" style={box(frame)} />}
    </>
  )
}

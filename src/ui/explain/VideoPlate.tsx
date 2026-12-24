import { videoLink } from '../../model/explanationVideo'
import type { ExplanationBlock } from '../../model/types'
import { OPEN_VIDEO, VIDEO_SITE, VIDEO_UNNAMED } from './words'

interface VideoPlateProps {
  video: Extract<ExplanationBlock, { block: 'video' }>
  /** True where a link can be pressed: the plate's link is an `a` to a new tab. False: its words alone. */
  live: boolean
}

/**
 * A video of an explanation as the app draws it: a plate with the name a person gave and ONE link to where the
 * video plays, which says where it goes as every link of an explanation does. Nothing of the video is on the
 * page: no frame, no picture of another site, and nothing is asked of anybody until the link is pressed. The
 * sign is the sheet's (./explain.css). What comes from the data is the name, a text node, and the letters of
 * the video inside the address that `videoLink` makes at this very moment.
 */
export function VideoPlate({ video, live }: VideoPlateProps) {
  const link = live ? videoLink(video) : null
  return (
    <p className="explain__video" dir="auto">
      <strong>{video.name === '' ? VIDEO_UNNAMED : video.name}</strong>
      <span>
        {video.name !== '' && <span className="explain__video-site">{VIDEO_SITE}</span>}
        {link ? (
          <>
            <a href={link.href} target="_blank" rel="noopener noreferrer">
              {OPEN_VIDEO}
            </a>
            <span className="explain__host"> ({link.host})</span>
          </>
        ) : (
          // As a link that cannot be pressed: its words, and no rule of the sheet marks them.
          <span className="explain__link">{OPEN_VIDEO}</span>
        )}
      </span>
    </p>
  )
}

import { giveTeam } from '../../factory/teams'
import { useDoc } from '../../store/docStore'

/** The drawing of the commands' test kit with two teams: Client and Cache are Platform's, Route and Store are Security's. */
export function giveTwoTeams(): void {
  useDoc.getState().apply((draft) => {
    giveTeam(draft, ['a', 'm'], 'Platform')
    giveTeam(draft, ['b', 'c'], 'Security')
  })
}

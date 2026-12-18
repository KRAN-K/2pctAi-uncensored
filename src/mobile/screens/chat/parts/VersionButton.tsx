/**
 * The version at the top of the chat list (open Android package only). It shows the build this app is.
 * Tap: ask now whether a newer one exists. If there is one the button turns green and the next tap
 * opens the download. (lib/app-update.ts does the asking; Settings, About has the same.)
 */
import { useState } from 'react'
import { ownBuild } from '../../../lib/app-update'
import { checkUpdateNow, openUpdate, useShownUpdate } from '../../settings/parts/UpdateRow'
import { updateHintOffered } from '../../../lib/app-update'
import { mobileOS } from '../../../platform'
import { CHAT_STRINGS } from '../../../strings/chat'
import { storePolicy } from '../../settings/parts/policy'
import { riskProps, toast } from '../../../ui'

const S = CHAT_STRINGS.versionCheck

export function VersionButton() {
  const update = useShownUpdate()
  const [checking, setChecking] = useState(false)
  if (!updateHintOffered(storePolicy().preset, mobileOS())) return null
  const own = ownBuild().slice(0, 7) || '?'
  const label = update ? S.newer(update.version.slice(0, 7)) : S.label(own)
  const onPress = async () => {
    if (update) {
      await openUpdate(update)
      return
    }
    setChecking(true)
    const result = await checkUpdateNow()
    setChecking(false)
    if (result === 'current') toast(S.current, { testid: 'version-current' })
    else if (result === 'failed') toast(S.failed, { tone: 'error', testid: 'version-check-failed' })
  }
  return (
    <button
      type="button"
      className="m-version-btn"
      data-update={update ? 'yes' : 'no'}
      disabled={checking}
      aria-label={label}
      onClick={() => void onPress()}
      data-testid="m-chats-version"
      {...riskProps('leaves-app')}
    >
      {checking ? S.checking : update ? S.download : `v${own}`}
    </button>
  )
}

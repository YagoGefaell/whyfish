import { Volume2, VolumeX } from 'lucide-react'
import { updatePrefs, usePrefs } from '../theme/prefs'

/** Header button: sounds on/off (saved like the rest of the Ajustes). */
export function SoundToggle() {
  const { sound } = usePrefs()
  const label = sound ? 'Silenciar sonidos' : 'Activar sonidos'
  return (
    <button
      type="button"
      className="btn-icon h-8 w-8 border-0 bg-transparent text-muted hover:text-fg"
      aria-label={label}
      aria-pressed={!sound}
      title={label}
      onClick={() => {
        updatePrefs({ sound: !sound }).catch(() => {
          // Applied in this browser anyway; the Ajustes page reports save errors.
        })
      }}
    >
      {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
    </button>
  )
}

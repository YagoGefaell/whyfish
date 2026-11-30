import { prefs } from '../theme/prefs'
import { onFeedback, type FeedbackEvent } from './events'

/**
 * Sounds (phase 6.5), synthesised with Web Audio: no audio files. Each event is a short recipe
 * of wooden taps (filtered noise plus a low thump) and tones with fast envelopes.
 *
 * Browsers only let a page start audio after a user gesture, so the AudioContext is created on
 * the first pointer or key press; events before that are silent. Volume and on/off come from
 * the Ajustes (prefs) at the moment each sound plays.
 */

export type ContextFactory = () => AudioContext

interface Tone {
  kind: 'tone'
  at: number // seconds from now
  freq: number
  dur: number
  wave: OscillatorType
  peak: number
}

interface Tap {
  kind: 'tap'
  at: number
  freq: number // band-pass centre of the noise
  dur: number
  peak: number
}

type Voice = Tone | Tap

const tone = (at: number, freq: number, dur: number, wave: OscillatorType, peak: number): Tone => ({
  kind: 'tone',
  at,
  freq,
  dur,
  wave,
  peak,
})
const tap = (at: number, freq: number, dur: number, peak: number): Tap => ({
  kind: 'tap',
  at,
  freq,
  dur,
  peak,
})
/** A piece put on the board: a click and a low thump. */
const place = (at: number, peak = 1): Voice[] => [
  tap(at, 1700, 0.045, 0.55 * peak),
  tone(at, 150, 0.07, 'sine', 0.4 * peak),
]
const arpeggio = (freqs: number[], step: number, dur: number, wave: OscillatorType, peak: number) =>
  freqs.map((f, i) => tone(i * step, f, i === freqs.length - 1 ? dur * 1.6 : dur, wave, peak))

/** Recipes. Notes: C5 523, E5 659, G5 784, C6 1047, E6 1319, A4 440, F4 349, D4 294. */
export const RECIPES: Record<FeedbackEvent, Voice[]> = {
  move: place(0),
  capture: [...place(0, 1.25), tap(0.035, 2300, 0.04, 0.35), tone(0, 110, 0.1, 'sine', 0.3)],
  castle: [...place(0), ...place(0.09)],
  check: [
    ...place(0),
    tone(0.02, 740, 0.12, 'triangle', 0.28),
    tone(0.09, 988, 0.16, 'triangle', 0.24),
  ],
  promote: [...place(0), ...arpeggio([523, 659, 784], 0.06, 0.1, 'triangle', 0.22)],
  illegal: [tone(0, 110, 0.14, 'square', 0.08), tone(0, 104, 0.14, 'square', 0.07)],
  win: arpeggio([523, 659, 784, 1047], 0.1, 0.22, 'triangle', 0.25),
  loss: arpeggio([440, 349, 294], 0.14, 0.3, 'sine', 0.3),
  draw: [tone(0, 494, 0.22, 'sine', 0.26), tone(0.16, 440, 0.34, 'sine', 0.26)],
  correct: [tone(0, 659, 0.12, 'triangle', 0.26), tone(0.08, 988, 0.22, 'triangle', 0.24)],
  wrong: [tone(0, 220, 0.14, 'triangle', 0.3), tone(0.1, 175, 0.24, 'triangle', 0.3)],
  'session-complete': arpeggio([523, 659, 784, 1047, 1319], 0.08, 0.18, 'triangle', 0.22),
  consequence: [tone(0, 880, 0.6, 'sine', 0.22), tone(0, 1760, 0.3, 'sine', 0.06)],
}

/** Volume 0-100 → gain (perceptual curve, a bit below full scale). */
export function gainFor(volume: number): number {
  const v = Math.max(0, Math.min(100, volume)) / 100
  return 0.8 * v * v
}

let context: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null

function voice(ctx: AudioContext, out: AudioNode, v: Voice): void {
  const start = ctx.currentTime + v.at
  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, start)
  env.gain.exponentialRampToValueAtTime(v.peak, start + 0.005)
  env.gain.exponentialRampToValueAtTime(0.0001, start + v.dur)
  env.connect(out)
  if (v.kind === 'tone') {
    const osc = ctx.createOscillator()
    osc.type = v.wave
    osc.frequency.setValueAtTime(v.freq, start)
    osc.connect(env)
    osc.start(start)
    osc.stop(start + v.dur + 0.02)
    return
  }
  if (!noise) {
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.1), ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const src = ctx.createBufferSource()
  src.buffer = noise
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.setValueAtTime(v.freq, start)
  band.Q.setValueAtTime(1.2, start)
  src.connect(band)
  band.connect(env)
  src.start(start)
  src.stop(start + v.dur + 0.02)
}

/** Plays an event now if sound is on and audio is unlocked. Returns whether it played. */
export function playSound(event: FeedbackEvent): boolean {
  const { sound, volume } = prefs()
  if (!sound || volume <= 0 || !context || !master || context.state !== 'running') return false
  master.gain.setValueAtTime(gainFor(volume), context.currentTime)
  for (const v of RECIPES[event]) voice(context, master, v)
  return true
}

/**
 * Starts listening to feedback events. `createContext` is injectable for tests. Returns the
 * function that stops it (and closes the context).
 */
export function installSound(createContext: ContextFactory = () => new AudioContext()): () => void {
  const unlock = () => {
    if (!context) {
      try {
        context = createContext()
        master = context.createGain()
        master.connect(context.destination)
      } catch {
        return // no Web Audio: silent
      }
    }
    if (context.state === 'suspended') void context.resume()
  }
  window.addEventListener('pointerdown', unlock, { capture: true })
  window.addEventListener('keydown', unlock, { capture: true })
  const stop = onFeedback((event) => {
    playSound(event)
  })
  return () => {
    stop()
    window.removeEventListener('pointerdown', unlock, { capture: true })
    window.removeEventListener('keydown', unlock, { capture: true })
    void context?.close()
    context = null
    master = null
    noise = null
  }
}

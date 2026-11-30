import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_PREFS, setPrefs } from '../theme/prefs'
import { emit, type FeedbackEvent } from './events'
import { RECIPES, gainFor, installSound } from './sound'

/** A fake AudioContext that records the nodes each sound creates. */
class FakeParam {
  values: number[] = []
  setValueAtTime(v: number) {
    this.values.push(v)
  }
  exponentialRampToValueAtTime(v: number) {
    this.values.push(v)
  }
}
class FakeNode {
  connect() {
    return this
  }
}
class FakeContext {
  state: AudioContextState = 'suspended'
  currentTime = 0
  sampleRate = 8000
  destination = new FakeNode()
  oscillators: { type: string; freq: FakeParam }[] = []
  noises = 0
  gains: { gain: FakeParam }[] = []
  resume() {
    this.state = 'running'
    return Promise.resolve()
  }
  close() {
    return Promise.resolve()
  }
  createGain() {
    const node = Object.assign(new FakeNode(), { gain: new FakeParam() })
    this.gains.push(node)
    return node
  }
  createOscillator() {
    const node = Object.assign(new FakeNode(), {
      type: 'sine',
      frequency: new FakeParam(),
      start() {},
      stop() {},
    })
    this.oscillators.push({
      get type() {
        return node.type
      },
      freq: node.frequency,
    })
    return node
  }
  createBuffer(_c: number, length: number) {
    const data = new Float32Array(length)
    return { getChannelData: () => data }
  }
  createBufferSource() {
    this.noises++
    return Object.assign(new FakeNode(), { buffer: null, start() {}, stop() {} })
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), {
      type: 'lowpass',
      frequency: new FakeParam(),
      Q: new FakeParam(),
    })
  }
}

let ctx: FakeContext
let uninstall: () => void

beforeEach(() => {
  setPrefs({ ...DEFAULT_PREFS, sound: true, volume: 70 })
  ctx = new FakeContext()
  uninstall = installSound(() => ctx as unknown as AudioContext)
})
afterEach(() => {
  uninstall()
})

const gesture = async () => {
  window.dispatchEvent(new Event('pointerdown'))
  await Promise.resolve()
}
const master = () => ctx.gains[0]

describe('sound (Web Audio, simulated)', () => {
  it('is silent until the first user gesture unlocks audio', async () => {
    emit('move')
    expect(ctx.oscillators).toHaveLength(0)
    await gesture()
    emit('move')
    expect(ctx.oscillators.length).toBeGreaterThan(0)
    expect(ctx.noises).toBe(1) // the wooden tap
  })

  it.each(Object.keys(RECIPES) as FeedbackEvent[])('%s has its own sound', async (event) => {
    await gesture()
    emit(event)
    const voices = RECIPES[event]
    expect(voices.length).toBeGreaterThan(0)
    expect(ctx.oscillators).toHaveLength(voices.filter((v) => v.kind === 'tone').length)
  })

  it('the recipes differ: check, capture and illegal are not the plain move', () => {
    const key = (e: FeedbackEvent) => JSON.stringify(RECIPES[e])
    const keys = (['move', 'capture', 'check', 'illegal', 'correct', 'wrong'] as const).map(key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('applies the volume and respects "off" and volume 0', async () => {
    await gesture()
    setPrefs({ ...DEFAULT_PREFS, sound: true, volume: 50 })
    emit('move')
    expect(master().gain.values.at(-1)).toBeCloseTo(gainFor(50))
    const before = ctx.oscillators.length
    setPrefs({ ...DEFAULT_PREFS, sound: false, volume: 50 })
    emit('move')
    setPrefs({ ...DEFAULT_PREFS, sound: true, volume: 0 })
    emit('move')
    expect(ctx.oscillators).toHaveLength(before)
  })

  it('gain grows with the volume, never above full scale', () => {
    expect(gainFor(0)).toBe(0)
    expect(gainFor(50)).toBeLessThan(gainFor(100))
    expect(gainFor(150)).toBe(gainFor(100))
    expect(gainFor(100)).toBeLessThanOrEqual(1)
  })
})

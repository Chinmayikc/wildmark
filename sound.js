// All voices are local. Only a player gesture creates or resumes the audio context.
export function createSound() {
  let ctx, master, field, noise, birdTimer
  let paused = false, muted = false

  function unlock() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Context) return
    if (!ctx) {
      try { ctx = new Context() } catch { return }
      master = ctx.createGain()
      master.gain.value = muted ? 0 : .75
      master.connect(ctx.destination)
      field = ctx.createGain()
      field.gain.value = paused ? 0 : 1
      field.connect(master)

      noise = ctx.createBuffer(2, 3 * ctx.sampleRate, ctx.sampleRate)
      for (let c = 0; c < 2; c++) {
        const data = noise.getChannelData(c)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      wind()
      scheduleBirds(1500)
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
  }

  function wind() {
    const breeze = ctx.createBufferSource(), leaves = ctx.createBiquadFilter()
    const gust = ctx.createOscillator(), depth = ctx.createGain(), volume = ctx.createGain()
    breeze.buffer = noise
    breeze.loop = true
    leaves.frequency.value = 530
    gust.frequency.value = .083
    depth.gain.value = 245
    gust.connect(depth).connect(leaves.frequency)
    volume.gain.value = 0
    volume.gain.setTargetAtTime(.08, ctx.currentTime, .6)
    breeze.connect(leaves).connect(volume).connect(field)
    gust.start()
    breeze.start()
  }

  // A swept sine or a burst of filtered noise, with a short click-free attack.
  function voice(rough, from, to, level, length, delay = 0, bus = field, attack = .003) {
    if (!ctx || muted || (bus === field && paused)) return
    const start = ctx.currentTime + delay
    const source = rough ? ctx.createBufferSource() : ctx.createOscillator()
    const filter = rough ? ctx.createBiquadFilter() : source
    if (rough) {
      source.buffer = noise
      source.connect(filter)
    }
    filter.frequency.setValueAtTime(from, start)
    filter.frequency.exponentialRampToValueAtTime(to, start + length)
    const volume = ctx.createGain()
    volume.gain.setValueAtTime(0, start)
    volume.gain.linearRampToValueAtTime(level, start + attack)
    volume.gain.exponentialRampToValueAtTime(.0001, start + length)
    filter.connect(volume).connect(bus)
    if (rough) source.start(start, Math.random())
    else source.start(start)
    source.stop(start + length)
  }
  const tone = (...args) => voice(false, ...args)
  const rustle = (...args) => voice(true, ...args)

  function scheduleBirds(delay) {
    clearTimeout(birdTimer)
    if (!ctx || paused || muted) return
    birdTimer = setTimeout(() => {
      if (ctx.state === 'running') {
        const pitch = 1800 + Math.random() * 950
        const n = 2 + Math.floor(Math.random() * 3)
        for (let i = 0; i < n; i++) {
          const p = pitch * (.91 + Math.random() * .18)
          tone(p, p * 1.36, .017, .126, i * .19, field, .043)
          tone(p * 1.29, p * .89, .012, .105, i * .19 + .062, field, .017)
        }
      }
      scheduleBirds(5300 + Math.random() * 9300)
    }, delay)
  }

  function shoot(type) {
    if (type === 'bow') {
      rustle(5500, 640, .26, .145)
      tone(265, 145, .15, .27)
      tone(534, 300, .068, .17)
      rustle(2650, 420, .18, .45, .015, field, .07)
      return
    }
    const heavy = type === 'shotgun'
    rustle(heavy ? 5400 : 9600, 1100, .53, heavy ? .22 : .13)
    rustle(1650, 180, .75, heavy ? .67 : .46)
    tone(heavy ? 128 : 172, 42, .32, heavy ? .38 : .25)
    // A distant return from the mountainside.
    rustle(1170, 270, .28, 1.18, .145, field, .034)
    rustle(830, 175, .14, 1.5, .36, field, .085)
  }

  function latch(delay) {
    rustle(4100, 1500, .26, .097, delay)
    tone(1150, 810, .047, .082, delay)
    rustle(1750, 370, .24, .123, delay + .048)
  }

  return {
    unlock, shoot,
    dispose() {
      clearTimeout(birdTimer)
      ctx?.close().catch(() => {})
    },
    setMuted(value) {
      if (value === muted) return
      muted = value
      master?.gain.setTargetAtTime(muted ? 0 : .75, ctx.currentTime, .012)
      scheduleBirds(2100)
    },
    setPaused(value) {
      if (value === paused) return
      paused = value
      field?.gain.setTargetAtTime(paused ? 0 : 1, ctx.currentTime, .023)
      scheduleBirds(2400)
    },
    reload(type, seconds = type === 'bow' ? .7 : type === 'shotgun' ? 1.5 : 1.2) {
      rustle(2500, 850, .14, .49, seconds * .13, field, .08)
      if (type === 'bow') {
        tone(365, 249, .033, .15, seconds * .66)
        rustle(1150, 3200, .046, .32, seconds * .68, field, .12)
      } else {
        latch(seconds * .2)
        if (type === 'shotgun') latch(seconds * .53)
        latch(seconds * .83)
      }
    },
    equip(type) {
      rustle(1280, 540, .22, .42, 0, field, .062)
      if (type !== 'bow') latch(.16)
    },
    step() {
      rustle(780, 190, .32, .255)
      rustle(3900, 840, .073, .31, Math.random() * .05)
    },
    click() { tone(890, 430, .074, .083, 0, master) },
    hit() {
      tone(312, 91, .18, .17, .033)
      tone(1360, 1250, .073, .22, .041)
    },
    complete() {
      rustle(840, 210, .46, .67, 0, master)
      tone(154, 64, .19, .6, 0, master)
      tone(1220, 1210, .073, 1.15, .11, master)
      tone(2470, 2450, .035, .63, .11, master)
    }
  }
}

// Where rhythms are played, see st/rhythm_clock: with the sounds of the app, or on a midi
// device. Both have the same functions, all times are in seconds:
//
//   prepare(): resolves when sounds can be scheduled
//   currentTime: of the clock they are scheduled with
//   lookahead: how early they can be scheduled
//   play(sound, time, duration): "accent" and "click" of the metronome, or "note"
//   timeAt(time): what's heard at a time from performance.now()
//   drawAhead: how early something has to be drawn to be seen when it's heard
//   stop(): silences everything, also what's only scheduled so far

import Soundfont from "soundfont-player"

import {noteName} from "st/music"

const FADE = 0.03 // sounds crack when they stop suddenly

// the instruments that come with the app, and the pitches that are needed from them
const INSTRUMENTS = {
  woodblock: [60, 67],
  // white keys from C4 to G6 for left hand, right hand, scales, and Hanon exercises
  acoustic_grand_piano: [
    48, 50, 52, 53, 55, 57, 59,
    60, 62, 64, 65, 67, 69, 71,
    72, 74, 76, 77, 79,
  ],
}

// They are recorded at a low volume, at 1 the loudest part is only about a tenth of what's
// possible
const BROWSER_SOUNDS = {
  accent: { instrument: "woodblock", pitch: 67, volume: 4 },
  click: { instrument: "woodblock", pitch: 60, volume: 2.5 },
  // there's silence at the beginning of the recording, it would be later than the click
  note: { instrument: "acoustic_grand_piano", pitch: 60, volume: 3.5, skip: 0.011 },
}

// In milliseconds. It can take more than a second when nothing was played before
const START_TIMEOUT = 4000

// how many of the last measurements are used for the time of the clock
const OFFSET_COUNT = 15

// The browser can't play anything. The reason is "blocked" when it doesn't get to the audio
// device, usually because of another program. It's "inactive" when the page hasn't been used
// yet, browsers don't allow any sounds before that
export class NoOutputError extends Error {
  constructor(reason) {
    super(`there's no audio output: ${reason}`)
    this.reason = reason
  }
}

// Exact to less than a millisecond, timers and animation frames can be late by a lot more
export class BrowserOutput {
  // everything can be scheduled at once, it's possible to stop it later
  lookahead = Infinity

  // it takes about two frames until something can be seen
  drawAhead = 0.035

  // The sounds are needed for playing, but take a while. This can be called earlier
  load() {
    return this.loading ||= this.loadInstruments().catch(error => {
      // try again the next time
      delete this.loading
      throw error
    })
  }

  async loadInstruments() {
    this.context ||= new AudioContext()

    let instruments = await Promise.all(Object.entries(INSTRUMENTS).map(async ([name, pitches]) => {
      let url = `/static/soundfonts/MusyngKite/${name}-mp3.js`
      // middle C is C4 in the files, but the loaded sounds are listed by pitch
      let notes = pitches.map(pitch => noteName(pitch - 12))
      let {buffers} = await Soundfont.instrument(this.context, url, { notes })

      if (!pitches.every(pitch => buffers[pitch])) {
        throw new Error(`there are sounds missing for ${name}`)
      }

      return [name, buffers]
    }))

    this.buffers = Object.fromEntries(instruments)
  }

  async prepare() {
    this.context ||= new AudioContext()
    let resumed = this.context.resume()

    // a button of a midi keyboard isn't enough for the browser
    if (this.context.state == "suspended" && navigator.userActivation?.hasBeenActive === false) {
      throw new NoOutputError("inactive")
    }

    await this.load()

    let timeout
    let isRunning = await Promise.race([
      resumed.then(() => this.waitForClock()).then(() => true),
      new Promise(resolve => { timeout = setTimeout(resolve, START_TIMEOUT) }),
    ])
    clearTimeout(timeout)

    if (!isRunning) {
      // a new one might work the next time
      this.close()
      throw new NoOutputError("blocked")
    }

    this.offsets = []
  }

  // The clock stands still until the audio device is open
  async waitForClock() {
    let {context} = this
    while (this.context == context && !context.getOutputTimestamp().contextTime) {
      await new Promise(resolve => window.requestAnimationFrame(resolve))
    }
  }

  get currentTime() {
    return this.context.currentTime
  }

  // It takes a while until sounds get from the browser to the speaker, how long depends on
  // the device
  timeAt(time) {
    let {contextTime, performanceTime} = this.context.getOutputTimestamp()

    // every now and then it's wrong by some milliseconds, the median doesn't change then
    this.offsets.unshift(contextTime - performanceTime / 1000)
    this.offsets.length = Math.min(this.offsets.length, OFFSET_COUNT)
    let sorted = [...this.offsets].sort((a, b) => a - b)

    return time / 1000 + sorted[Math.floor(sorted.length / 2)]
  }

  play(sound, time, duration, notePitch) {
    let {instrument, pitch, volume, skip = 0} = BROWSER_SOUNDS[sound]

    if (!this.playing) {
      this.playing = { output: this.context.createGain(), sources: [] }
      this.playing.output.connect(this.context.destination)
    }

    let source = this.context.createBufferSource()
    source.buffer = this.buffers[instrument][notePitch ?? pitch]

    let gain = this.context.createGain()
    gain.gain.value = volume

    source.connect(gain)
    gain.connect(this.playing.output)
    source.start(time, skip)

    if (duration) {
      let end = time + duration
      gain.gain.setValueAtTime(volume, end - FADE)
      gain.gain.linearRampToValueAtTime(0, end)
      source.stop(end)
    }

    this.playing.sources.push(source)
  }

  stop() {
    if (!this.playing) { return }

    let {output, sources} = this.playing
    this.playing = null

    let now = this.context.currentTime
    output.gain.setValueAtTime(1, now)
    output.gain.linearRampToValueAtTime(0, now + FADE)
    sources.forEach(source => source.stop(now + FADE))
  }

  close() {
    this.stop()
    this.context?.close()
    this.context = null
  }
}

const NOTE_ON = 144
const NOTE_OFF = 128

// the ones of the metronome are drums, see Metronome in st/midi
const MIDI_SOUNDS = {
  accent: { isDrum: true, pitch: 75, velocity: 120 },
  click: { isDrum: true, pitch: 76, velocity: 85 },
  note: { pitch: 60, velocity: 90 },
}

// repeated notes need a gap, or the end of one would stop the next
const NOTE_GAP = 0.02
const CLICK_DURATION = 0.01

// How long the device takes to play something isn't known here, for synthesizers it's
// often some hundredths of a second
export class MidiOutput {
  // what was sent can't be taken back
  lookahead = 0.2

  // Less than in the browser, because synthesizers take a moment too. It isn't known how
  // long, but it's less of a problem to see something early than late
  drawAhead = 0.02

  // channel: a MidiChannel
  constructor(channel) {
    this.channel = channel
    this.metronome = channel.getMetronome()
    this.pitches = new Set() // all note pitches that have been played, to stop them
  }

  async prepare() {}

  get currentTime() {
    return performance.now() / 1000
  }

  timeAt(time) {
    return time / 1000
  }

  send(channel, type, pitch, velocity, time) {
    channel.sendMessage([type + channel.channel, pitch, velocity], time * 1000)
  }

  play(sound, time, duration, notePitch) {
    let {isDrum, pitch, velocity} = MIDI_SOUNDS[sound]
    let channel = isDrum ? this.metronome : this.channel
    let usedPitch = isDrum ? pitch : notePitch ?? pitch

    if (!isDrum) { this.pitches.add(usedPitch) }

    this.send(channel, NOTE_ON, usedPitch, velocity, time)
    this.send(channel, NOTE_OFF, usedPitch, 0, time + (isDrum ? CLICK_DURATION : duration - NOTE_GAP))
  }

  stop() {
    // what's playing now, and what was sent already but starts later
    for (let pitch of this.pitches) {
      this.send(this.channel, NOTE_OFF, pitch, 0, this.currentTime)
      this.send(this.channel, NOTE_OFF, pitch, 0, this.currentTime + this.lookahead)
    }
    this.pitches.clear()
  }
}

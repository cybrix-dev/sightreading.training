// Plays a line with a metronome, and tells what's heard at the moment

import {BEAT} from "st/rhythms"
import {BrowserOutput, MidiOutput} from "st/rhythm_output"

// in seconds
const START_DELAY = 0.1 // to schedule everything before the first sound
const LATE = 0.05

// What's heard when a line is played: the metronome, that starts a measure early to count
// in, and the notes. Returns { ticks, sound, duration } in the order they are played, the
// line starts at 0
export function scheduleLine({beats, length, events}) {
  let measureLength = beats * BEAT
  let sounds = []

  for (let ticks = 0 - measureLength; ticks < length; ticks += BEAT) {
    sounds.push({ ticks, sound: ticks % measureLength == 0 ? "accent" : "click" })
  }

  for (let {start, duration, rest} of events) {
    if (!rest) {
      sounds.push({ ticks: start, sound: "note", duration })
    }
  }

  return sounds.sort((a, b) => a.ticks - b.ticks)
}

export default class RhythmClock {
  // onUpdate: called with the current ticks for every frame while playing, they are
  //   negative while counting in
  // onEnd: called when the end of the line is reached, not when it's stopped
  constructor({onUpdate, onEnd}) {
    this.onUpdate = onUpdate
    this.onEnd = onEnd
    this.browserOutput = new BrowserOutput()
    this.frame = this.frame.bind(this)
  }

  // it's not necessary, but there's less to wait for when it's started then
  load() {
    return this.browserOutput.load()
  }

  // midiChannel: plays the line if there is one, otherwise it's the browser
  async start(line, bpm, midiChannel) {
    this.stop()

    let output = midiChannel ? new MidiOutput(midiChannel) : this.browserOutput
    let run = this.run = {
      line,
      output,
      sounds: scheduleLine(line),
      secondsPerTick: 60 / bpm / BEAT,
    }

    try {
      await output.prepare()
    } catch (error) {
      // nobody is waiting for it anymore when it was stopped in the meantime
      if (this.run == run) { throw error }
    }

    if (this.run != run) { return }

    run.startTime = output.currentTime + START_DELAY - run.sounds[0].ticks * run.secondsPerTick
    this.frame()
  }

  frame() {
    if (!this.run) { return }
    this.playSounds()

    let ticks = this.ticksAt(performance.now())

    if (ticks >= this.run.line.length) {
      this.stop()
      this.onEnd()
      return
    }

    this.onUpdate(ticks)
    this.run.request = window.requestAnimationFrame(this.frame)
  }

  // schedules what's next, as early as the output allows
  playSounds() {
    let {output, sounds, startTime, secondsPerTick} = this.run
    let {currentTime} = output
    let toTime = ticks => startTime + ticks * secondsPerTick

    while (sounds.length && toTime(sounds[0].ticks) < currentTime + output.lookahead) {
      let {ticks, sound, duration} = sounds.shift()

      // there are no frames while the page can't be seen, it isn't played afterwards
      if (toTime(ticks) > currentTime - LATE) {
        output.play(sound, toTime(ticks), duration && duration * secondsPerTick)
      }
    }
  }

  // the ticks that are heard at a time from performance.now()
  ticksAt(time) {
    let {output, startTime, secondsPerTick} = this.run
    return (output.timeAt(time) - startTime) / secondsPerTick
  }

  stop() {
    let run = this.run
    this.run = null

    // otherwise nothing has been played yet
    if (run && run.startTime != null) {
      window.cancelAnimationFrame(run.request)
      run.output.stop()
    }
  }

  // it can't be used anymore after this
  close() {
    this.stop()
    this.browserOutput.close()
  }
}

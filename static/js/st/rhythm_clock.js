// Plays a line with a metronome, and tells what's heard at the moment

import {BEAT, tickDuration} from "st/rhythms"
import {parseNote} from "st/music"
import {BrowserOutput, MidiOutput} from "st/rhythm_output"

// in seconds
const START_DELAY = 0.1 // to schedule everything before the first sound
const LATE = 0.05

// What's heard when a line is played: the metronome, that starts a measure early to count
// in, and the notes. Returns { ticks, sound, duration } in the order they are played, the
// line starts at 0
export function scheduleLine({beats, length, events}, withNotes=true) {
  let measureLength = beats * BEAT
  let sounds = []

  for (let ticks = 0 - measureLength; ticks < length; ticks += BEAT) {
    sounds.push({ ticks, sound: ticks % measureLength == 0 ? "accent" : "click" })
  }

  for (let {start, duration, rest, note} of events) {
    if (withNotes && !rest) {
      let sound = { ticks: start, sound: "note", duration }
      if (note) { sound.pitch = parseNote(note) }
      sounds.push(sound)
    }
  }

  return sounds.sort((a, b) => a.ticks - b.ticks)
}

export default class RhythmClock {
  // onUpdate: called for every frame while playing, with the ticks that are heard when the
  //   frame can be seen. They are negative while counting in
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
  // withNotes: false if there should only be the metronome
  // latency: how late keys are when they are played in time, in milliseconds. It only
  //   changes ticksAt, see st/rhythm_latency
  // extraTime: how long it goes on after the end of the line, in milliseconds
  async start(line, {bpm, midiChannel, withNotes=true, latency=0, extraTime=0}) {
    this.stop()

    let output = midiChannel ? new MidiOutput(midiChannel) : this.browserOutput
    let run = this.run = {
      output,
      latency,
      sounds: scheduleLine(line, withNotes),
      end: line.length + extraTime / tickDuration(bpm),
      secondsPerTick: tickDuration(bpm) / 1000,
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

  frame(time=performance.now()) {
    if (!this.run) { return }
    this.playSounds()

    if (this.ticksAt(time) >= this.run.end) {
      this.stop()
      this.onEnd()
      return
    }

    let {output} = this.run
    this.onUpdate(this.toTicks(output.timeAt(time) + output.drawAhead))
    this.run.request = window.requestAnimationFrame(this.frame)
  }

  // schedules what's next, as early as the output allows
  playSounds() {
    let {output, sounds, startTime, secondsPerTick} = this.run
    let {currentTime} = output
    let toTime = ticks => startTime + ticks * secondsPerTick

    while (sounds.length && toTime(sounds[0].ticks) < currentTime + output.lookahead) {
      let {ticks, sound, duration, pitch} = sounds.shift()

      // there are no frames while the page can't be seen, it isn't played afterwards
      if (toTime(ticks) > currentTime - LATE) {
        output.play(sound, toTime(ticks), duration && duration * secondsPerTick, pitch)
      }
    }
  }

  // false while it's still waiting for the output
  get isRunning() {
    return this.run?.startTime != null
  }

  // the ticks for a key, time: of the event, like performance.now()
  ticksAt(time) {
    let {output, latency} = this.run
    return this.toTicks(output.timeAt(time - latency))
  }

  // from the time of the output
  toTicks(outputTime) {
    let {startTime, secondsPerTick} = this.run
    return (outputTime - startTime) / secondsPerTick
  }

  stop() {
    if (this.isRunning) {
      window.cancelAnimationFrame(this.run.request)
      this.run.output.stop()
    }

    this.run = null
  }

  // it can't be used anymore after this
  close() {
    this.stop()
    this.browserOutput.close()
  }
}

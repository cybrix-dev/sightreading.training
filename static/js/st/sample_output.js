
import {noteName, parseNote} from "st/music"

import Soundfont from "soundfont-player"

import {BaseOutputChannel, MidiInput} from "st/midi"

export class SampleOutput extends BaseOutputChannel {
  static getInstance() {
    if (!this.instance) {
      this.instance = new SampleOutput()
    }
    return this.instance
  }

  constructor(instrumentName="acoustic_grand_piano") {
    super()
    this.loading = true
    this.currentlyPlaying = {}

    this.promise = Soundfont.instrument(
      new AudioContext(),
      `/static/soundfonts/MusyngKite/${instrumentName}-mp3.js`
    )
      
    this.promise.then((instrument) => {
      this.loading = false
      this.instrument = instrument
    })
  }

  sendMessage(message) {
    if (!this.midiInput) {
      this.midiInput = new MidiInput({
        noteOn: (note, v) => this.noteOn(parseNote(note), v),
        noteOff: (note) => this.noteOff(parseNote(note))
      })
    }

    this.midiInput.onMidiMessage({ data: message })
  }

  noteOn(pitch, velocity) {
    if (!this.instrument) {
      return
    }

    let note = noteName(pitch - 12)
    this.noteOff(pitch)

    if (velocity == 0) { return }

    this.currentlyPlaying[pitch] = this.instrument.play(note, 0, {
      gain: velocity / 127
    })
  }

  noteOff(pitch) {
    let node = this.currentlyPlaying[pitch]
    if (node) {
      delete this.currentlyPlaying[pitch]
      node.stop()
    }
  }

  getMetronome() {
    if (!this.metronome) {
      this.metronome = new SampleOutputMetronome()
    }
    return this.metronome
  }
}

export class SampleOutputMetronome extends SampleOutput {
  constructor() {
    super("woodblock")
  }

  tick(volume=1) {
    let v = Math.max(0, Math.min(127, Math.round(100 * Math.max(0, Math.min(1, volume)))))
    if (v <= 0) { return }
    this.noteOn(parseNote("G5"), v)
  }

  tock(volume=1) {
    let v = Math.max(0, Math.min(127, Math.round(70 * Math.max(0, Math.min(1, volume)))))
    if (v <= 0) { return }
    this.noteOn(parseNote("C5"), v)
  }
}

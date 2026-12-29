// How long it takes from a click of the metronome until a key that's pressed together with it
// arrives. A part of that is the way from the computer to the speaker, another one the way
// back from the keyboard. It's measured by playing along with the metronome, and is different
// for every output

import {parseLine, tickDuration} from "st/rhythms"
import {matchHits, withoutCountIn} from "st/rhythm_timing"
import {withoutNumbers} from "st/midi"
import {readConfig, writeConfig} from "st/config"

const CONFIG_NAME = "rhythm:latency"

// what's played for it
export const LATENCY_LINE = parseLine(4, "4 4 4 4 | 4 4 4 4")
export const LATENCY_BPM = 80 // slower ones are harder to play evenly

// some of the notes can be left out
const MIN_NOTES = 6

// how much the notes can differ, in milliseconds
const MAX_SPREAD = 50

let median = numbers => {
  let sorted = [...numbers].sort((a, b) => a - b)
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2
}

// In milliseconds, null if it wasn't even enough. hits: see st/rhythm_timing
export function measureLatency(hits) {
  let {events} = LATENCY_LINE
  let matched = matchHits(events, withoutCountIn(hits))

  let offsets = events
    .map(({start}, idx) => matched[idx] && (matched[idx].ticks - start) * tickDuration(LATENCY_BPM))
    .filter(offset => offset != null)

  if (offsets.length < MIN_NOTES) {
    return null
  }

  // single mistakes don't have an effect on the median
  let latency = median(offsets)
  let spread = median(offsets.map(offset => Math.abs(offset - latency)))

  return spread <= MAX_SPREAD ? Math.round(latency) : null
}

// midiChannel: what the metronome is played on, null for the browser. The numbers in the name
// of a device can change
function outputName(midiChannel) {
  return midiChannel ? withoutNumbers(midiChannel.output.name) : "browser"
}

// null if it hasn't been measured for the output
export function loadLatency(midiChannel) {
  let latency = readConfig(CONFIG_NAME)?.[outputName(midiChannel)]
  return Number.isFinite(latency) ? latency : null
}

export function saveLatency(midiChannel, latency) {
  let saved = readConfig(CONFIG_NAME)

  writeConfig(CONFIG_NAME, {
    ...(saved && typeof saved == "object" ? saved : {}),
    [outputName(midiChannel)]: latency,
  })
}

// Remembers in the browser how well every kind of note and rest is going, to be able to
// practice what's difficult

import {readConfig, writeConfig} from "st/config"
import {addResult, validResults} from "st/note_results"

const CONFIG_NAME = "rhythm:results"

export default class RhythmResults {
  constructor() {
    // by the names of the events in st/rhythms: { "4.": "0111", "8r": "1" }
    this.results = validResults(readConfig(CONFIG_NAME))
  }

  // the last results of a kind of note or rest, undefined if there are none
  get(name) {
    return this.results[name]
  }

  // feedback: how the line was played, see judgeLine in st/rhythm_timing
  add(line, {events, extra}) {
    line.events.forEach(({name, start, duration, rest}, idx) => {
      // nothing should be played in a rest
      let isRight = rest ?
        !extra.some(ticks => ticks >= start && ticks < start + duration) :
        events[idx].result == "right"

      this.results[name] = addResult(this.results[name], isRight)
    })

    writeConfig(CONFIG_NAME, this.results)
  }
}

// Decides which tries of a line count for the level. The first one does, unless the line was
// heard before. If there was a mistake, the line counts once more as soon as it's right
export class LineTries {
  isNew = true // it wasn't played or heard yet
  isMissed = false // it counted with a mistake, and wasn't right since then

  // the app played it
  hear() {
    this.isNew = false
  }

  // returns if the try counts
  add(isPerfect) {
    let isCounted = this.isNew || this.isMissed && isPerfect

    this.isMissed = !isPerfect && (this.isNew || this.isMissed)
    this.isNew = false
    return isCounted
  }
}

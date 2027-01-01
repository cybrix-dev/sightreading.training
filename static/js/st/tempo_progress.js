// Decides when another tempo fits better, from how the last tries went. It's only a
// suggestion, like the one for another level

import {MIN_BPM, MAX_BPM} from "st/rhythms"

// that many tries in a row
export const FASTER_COUNT = 3
export const SLOWER_COUNT = 3

// Slower makes a bigger difference, the mistakes should really be gone. Then it goes back
// up in small steps
export const FASTER_STEP = 5
export const SLOWER_STEP = 10

export default class TempoProgress {
  constructor() {
    this.reset()
  }

  // for another tempo or exercise, or when the suggestion was turned down
  reset() {
    this.streak = 0 // of tries without a mistake, negative for tries with mistakes
  }

  add(isRight) {
    this.streak = isRight ? Math.max(0, this.streak) + 1 : Math.min(0, this.streak) - 1
  }

  // the tempo that fits better than the current one, null if there is none
  betterBpm(bpm) {
    let better = this.streak >= FASTER_COUNT ? Math.min(MAX_BPM, bpm + FASTER_STEP) :
      this.streak <= 0 - SLOWER_COUNT ? Math.max(MIN_BPM, bpm - SLOWER_STEP) : bpm

    return better == bpm ? null : better
  }
}

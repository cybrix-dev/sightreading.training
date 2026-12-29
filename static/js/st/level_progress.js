// Keeps track of how well a level is going, to decide when it's time for the next
// one or the one before. A column is what has to be played at once, a single note
// or a chord. It's right when it was played correctly on the first try

// how many columns have to be played before the level can change
export const COLUMN_COUNT = 40

// for the next level the last columns have to be right, without a mistake in between
export const STREAK_COUNT = 20

// how many of the last columns have to be wrong for the level before
export const STRUGGLING_COLUMN_COUNT = 20
export const STRUGGLING_MISS_COUNT = 8

export default class LevelProgress {
  constructor() {
    this.reset()
  }

  // start over, nothing that was played before counts anymore
  reset() {
    this.results = []
    this.missed = false
  }

  // the current column was attempted with the wrong notes
  miss() {
    this.missed = true
  }

  // the current column was played correctly
  hit() {
    this.results.push(!this.missed)
    this.missed = false
  }

  // the current column was replaced without being played, it doesn't count
  skip() {
    this.missed = false
  }

  isReady() {
    return this.results.length >= COLUMN_COUNT &&
      this.results.slice(-STREAK_COUNT).every(correct => correct)
  }

  isStruggling() {
    return this.results.length >= COLUMN_COUNT &&
      this.results.slice(-STRUGGLING_COLUMN_COUNT)
        .filter(correct => !correct).length >= STRUGGLING_MISS_COUNT
  }
}

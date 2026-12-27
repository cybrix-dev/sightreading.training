// Keeps track of how well a level is going, to decide when to suggest the next
// one. A column is what has to be played at once, a single note or a chord

// how many of the last columns have to be right on the first try
export const COLUMN_COUNT = 40
export const REQUIRED_COUNT = 37

export default class LevelProgress {
  constructor() {
    this.reset()
  }

  // start over, it takes COLUMN_COUNT columns until the next suggestion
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
    this.results = this.results.slice(-COLUMN_COUNT)
    this.missed = false
  }

  // the current column was replaced without being played, it doesn't count
  skip() {
    this.missed = false
  }

  isReady() {
    return this.results.length == COLUMN_COUNT &&
      this.results.filter(correct => correct).length >= REQUIRED_COUNT
  }
}

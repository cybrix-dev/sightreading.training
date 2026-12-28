// Keeps track of how well a level is going, to decide when it's time for the next
// one or the one before. A column is what has to be played at once, a single note
// or a chord, or a flash card. It's right when it was correct on the first try

// how many columns have to be played before the level can change
export const COLUMN_COUNT = 40

// for the next level the last columns have to be right, without a mistake in
// between. Levels can have their own number for this, see reset
export const STREAK_COUNT = 20

// how many of the last columns have to be wrong for the level before
export const STRUGGLING_COLUMN_COUNT = 20
export const STRUGGLING_MISS_COUNT = 8

// results: for every column if it was right, the last one is the newest
function isReadyForPrevious(results) {
  return results.length >= COLUMN_COUNT &&
    results.slice(-STRUGGLING_COLUMN_COUNT)
      .filter(correct => !correct).length >= STRUGGLING_MISS_COUNT
}

export default class LevelProgress {
  constructor() {
    this.reset()
  }

  // start over, nothing that was played before counts anymore
  // hasPrevious, hasNext: if there are levels to change to
  // streakCount: how many columns in a row have to be right for the next level,
  //   that's enough then, no matter how many were played before
  reset({hasPrevious=true, hasNext=true, streakCount}={}) {
    this.streakCount = streakCount || STREAK_COUNT
    this.columnCount = streakCount || COLUMN_COUNT

    this.results = []
    this.missed = false

    // Every level starts in the middle. The next level is at 1 and the one before
    // at -1, a direction without a level ends in the middle
    this.position = 0
    this.min = hasPrevious ? -1 : 0
    this.max = hasNext ? 1 : 0
  }

  isReadyForNext(results) {
    return results.length >= this.columnCount &&
      results.slice(-this.streakCount).every(correct => correct)
  }

  // the number of columns that would have to be right, or wrong, in a row from now
  // on to change the level
  remaining(correct) {
    let results = [...this.results]
    let count = 0

    do {
      results.push(correct)
      count += 1
    } while (!(correct ? this.isReadyForNext(results) : isReadyForPrevious(results)))

    return count
  }

  // A right column always moves towards the next level, a wrong one towards the
  // level before. The steps are as big as it takes to get to the end at the same
  // time as the level changes
  add(correct) {
    let end = correct ? this.max : this.min
    let steps = this.remaining(correct)

    this.position = steps == 1 ? end : this.position + (end - this.position) / steps
    this.results = [...this.results, correct].slice(-Math.max(COLUMN_COUNT, this.columnCount))

    // A mistake close to the next level starts a new streak. It shouldn't look like
    // it's almost done, usually that's half of the way
    if (!correct) {
      this.position = Math.min(this.position, 1 - this.remaining(true) / this.columnCount)
    }
  }

  // the current column was attempted with the wrong notes, only the first mistake
  // counts
  miss() {
    if (!this.missed) {
      this.add(false)
    }
    this.missed = true
  }

  // the current column was played correctly
  hit() {
    if (!this.missed) {
      this.add(true)
    }
    this.missed = false
  }

  // the current column was replaced without being played, it doesn't count unless
  // there was a mistake
  skip() {
    this.missed = false
  }

  isReady() {
    return this.position == 1
  }

  isStruggling() {
    return this.position == -1
  }
}

import LevelProgress from "st/level_progress"

describe("level progress", function() {
  let progress

  let play = (count, {misses=0}={}) => {
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < misses; k++) {
        progress.miss()
      }
      progress.hit()
    }
  }

  beforeEach(function() {
    progress = new LevelProgress()
  })

  it("is ready after 40 correct columns", function() {
    play(39)
    expect(progress.isReady()).toBe(false)
    play(1)
    expect(progress.isReady()).toBe(true)
  })

  it("needs 20 correct columns in a row", function() {
    // it doesn't matter how the first ones went
    play(20, {misses: 1})
    play(19)
    expect(progress.isReady()).toBe(false)
    play(1)
    expect(progress.isReady()).toBe(true)

    progress.reset()
    play(25)
    play(1, {misses: 1})
    play(19)
    expect(progress.isReady()).toBe(false)
    play(1)
    expect(progress.isReady()).toBe(true)
  })

  it("stays ready until there's a mistake", function() {
    play(100)
    expect(progress.isReady()).toBe(true)
    play(1, {misses: 1})
    expect(progress.isReady()).toBe(false)
  })

  it("doesn't count skipped columns", function() {
    play(39)

    for (let i = 0; i < 10; i++) {
      progress.skip()
    }
    expect(progress.isReady()).toBe(false)
    play(1)
    expect(progress.isReady()).toBe(true)
  })

  it("counts a mistake even if the column is skipped afterwards", function() {
    play(39)
    progress.miss()
    progress.skip()
    play(19)
    expect(progress.isReady()).toBe(false)
    play(1)
    expect(progress.isReady()).toBe(true)
  })

  it("is struggling after 8 mistakes in the last 20 columns", function() {
    play(32)
    play(7, {misses: 1})
    expect(progress.isStruggling()).toBe(false)

    // right away, not only when the column is played correctly
    progress.miss()
    expect(progress.isStruggling()).toBe(true)
    expect(progress.isReady()).toBe(false)

    progress.hit()
    expect(progress.isStruggling()).toBe(true)

    // never after something was right
    play(1)
    expect(progress.isStruggling()).toBe(false)
  })

  it("isn't struggling before 40 columns were played", function() {
    play(39, {misses: 1})
    expect(progress.isStruggling()).toBe(false)
    play(1, {misses: 1})
    expect(progress.isStruggling()).toBe(true)

    progress.reset()
    play(39, {misses: 1})
    expect(progress.isStruggling()).toBe(false)
  })

  it("forgives a bad start", function() {
    play(20, {misses: 1})
    play(20)
    expect(progress.isStruggling()).toBe(false)
    expect(progress.isReady()).toBe(true)
  })

  it("isn't struggling because of a single difficult column", function() {
    play(39)
    play(1, {misses: 30})
    expect(progress.isStruggling()).toBe(false)
  })

  it("starts over after a reset", function() {
    play(40)
    progress.miss()
    progress.reset()
    expect(progress.isReady()).toBe(false)
    expect(progress.position).toBe(0)

    play(39)
    expect(progress.isReady()).toBe(false)
    play(1)
    expect(progress.isReady()).toBe(true)
  })

  describe("position", function() {
    it("starts in the middle and moves evenly", function() {
      expect(progress.position).toBe(0)
      play(10)
      expect(progress.position).toBeCloseTo(0.25)
      play(10)
      expect(progress.position).toBeCloseTo(0.5)

      progress.reset()
      play(10, {misses: 1})
      expect(progress.position).toBeCloseTo(-0.25)
    })

    it("goes back to the start of the streak after a mistake", function() {
      play(39)
      expect(progress.position).toBeCloseTo(0.975)
      play(1, {misses: 1})
      expect(progress.position).toBeCloseTo(0.5)
      play(10)
      expect(progress.position).toBeCloseTo(0.75)
      play(10)
      expect(progress.position).toBe(1)

      // a mistake at the end is no different
      play(1, {misses: 1})
      expect(progress.position).toBeCloseTo(0.5)
    })

    it("only goes back a little after an early mistake", function() {
      play(10)
      play(1, {misses: 1})
      expect(progress.position).toBeGreaterThan(0.2)
      expect(progress.position).toBeLessThan(0.25)
    })

    it("moves once for a column with several mistakes", function() {
      play(5)
      progress.miss()
      let position = progress.position
      progress.miss()
      progress.hit()
      expect(progress.position).toBe(position)
    })

    // plays random columns, results are the ones since the start
    let playRandomly = (chance, fn) => {
      let results = []
      for (let i = 0; i < 300; i++) {
        let correct = Math.random() < chance
        let before = progress.position
        progress.add(correct)
        results.push(correct)
        fn({correct, results, before, after: progress.position})
      }
    }

    it("always moves in the direction of the result", function() {
      for (let chance of [0.1, 0.5, 0.6, 0.8, 0.9, 0.97]) {
        progress.reset()
        playRandomly(chance, ({correct, before, after}) => {
          let context = `${chance}: ${before} to ${after}`
          expect(Math.abs(after)).withContext(context).toBeLessThanOrEqual(1)

          if (correct) {
            expect(after > before || after == 1).withContext(context).toBe(true)
          } else {
            expect(after < before || after == -1).withContext(context).toBe(true)
          }
        })
      }
    })

    it("is at the end exactly when the level changes", function() {
      for (let chance of [0.1, 0.5, 0.6, 0.8, 0.9, 0.97]) {
        progress.reset()
        playRandomly(chance, ({correct, results, after}) => {
          let last = results.slice(-20)
          let enough = results.length >= 40
          let mistakes = last.filter(correct => !correct).length

          expect(after == 1).withContext(`${chance} next`).toBe(enough && mistakes == 0)
          expect(after == -1).withContext(`${chance} previous`).toBe(enough && mistakes >= 8 && !correct)
        })
      }
    })

    it("knows how many are left", function() {
      expect(progress.remaining(true)).toBe(40)
      expect(progress.remaining(false)).toBe(40)

      play(30)
      expect(progress.remaining(true)).toBe(10)
      expect(progress.remaining(false)).toBe(10)

      play(1, {misses: 1})
      expect(progress.remaining(true)).toBe(20)

      play(20)
      expect(progress.isReady()).toBe(true)
      expect(progress.remaining(false)).toBe(8)
    })

    it("can have another number for the next level", function() {
      progress.reset({ streakCount: 12 })
      expect(progress.remaining(true)).toBe(12)
      play(6)
      expect(progress.position).toBeCloseTo(0.5)
      play(5)
      expect(progress.isReady()).toBe(false)
      play(1)
      expect(progress.isReady()).toBe(true)

      // all of them have to be right in a row, so it starts again in the middle
      progress.reset({ streakCount: 12 })
      play(11)
      play(1, {misses: 1})
      expect(progress.position).toBe(0)
      play(11)
      expect(progress.isReady()).toBe(false)
      play(1)
      expect(progress.isReady()).toBe(true)

      // more than the default
      progress.reset({ streakCount: 52 })
      play(51)
      expect(progress.isReady()).toBe(false)
      play(1)
      expect(progress.isReady()).toBe(true)

      // the level before is still the same
      progress.reset({ streakCount: 12 })
      play(39, {misses: 1})
      expect(progress.isStruggling()).toBe(false)
      play(1, {misses: 1})
      expect(progress.isStruggling()).toBe(true)

      // and the default is back for other levels
      progress.reset()
      expect(progress.remaining(true)).toBe(40)
    })

    it("doesn't move past the middle where there's no level", function() {
      progress.reset({ hasPrevious: false })
      play(60, {misses: 1})
      expect(progress.position).toBe(0)
      play(20)
      expect(progress.isReady()).toBe(true)

      progress.reset({ hasNext: false })
      play(60)
      expect(progress.position).toBe(0)
      expect(progress.isReady()).toBe(false)
      play(4, {misses: 1})
      expect(progress.position).toBeLessThan(0)
      play(4, {misses: 1})
      expect(progress.isStruggling()).toBe(true)
    })
  })
})

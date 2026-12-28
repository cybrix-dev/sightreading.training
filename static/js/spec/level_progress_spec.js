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

    // a mistake before skipping isn't held against the next column
    progress.miss()
    progress.skip()
    play(1)
    expect(progress.isReady()).toBe(true)
  })

  it("is struggling after 8 mistakes in the last 20 columns", function() {
    play(32)
    play(7, {misses: 1})
    expect(progress.isStruggling()).toBe(false)
    play(1, {misses: 1})
    expect(progress.isStruggling()).toBe(true)
    expect(progress.isReady()).toBe(false)

    // the first mistake is no longer part of the last 20
    play(12)
    expect(progress.isStruggling()).toBe(true)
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

    play(39)
    expect(progress.isReady()).toBe(false)
    play(1)
    expect(progress.isReady()).toBe(true)
  })
})

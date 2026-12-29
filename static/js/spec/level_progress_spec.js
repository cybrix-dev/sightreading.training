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

  it("allows 3 of the last 40 to be wrong", function() {
    play(3, {misses: 1})
    play(37)
    expect(progress.isReady()).toBe(true)

    progress.reset()
    play(4, {misses: 1})
    play(36)
    expect(progress.isReady()).toBe(false)

    // the first mistake is no longer part of the last 40
    play(1)
    expect(progress.isReady()).toBe(true)
  })

  it("counts several wrong attempts at the same column once", function() {
    play(3, {misses: 5})
    play(37)
    expect(progress.isReady()).toBe(true)
  })

  it("doesn't count skipped columns", function() {
    play(39)

    for (let i = 0; i < 10; i++) {
      progress.skip()
    }
    expect(progress.isReady()).toBe(false)

    // a mistake before skipping isn't held against the next column
    progress.reset()
    play(3, {misses: 1})
    progress.miss()
    progress.skip()
    play(37)
    expect(progress.isReady()).toBe(true)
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

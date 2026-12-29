import RhythmResults, {LineTries} from "st/rhythm_results"
import LevelProgress from "st/level_progress"
import {judgeLine} from "st/rhythm_timing"
import {BEAT, LEVEL_UP_COUNT, parseLine} from "st/rhythms"

describe("rhythm results", function() {
  let originalWindow, stored

  let saved = () => JSON.parse(stored["rhythm:results"])
  let line = parseLine(4, "4. 8 4r 4 | 8t 8t 8t 4 2")

  // plays all notes in time, except for the ones that are left out
  let play = (missing=[], extra=[]) => judgeLine(line, line.events
    .filter((event, idx) => !event.rest && !missing.includes(idx))
    .map(({start}) => ({ ticks: start, end: start + 1 }))
    .concat(extra.map(ticks => ({ ticks, end: ticks + 1 })))
    .sort((a, b) => a.ticks - b.ticks), 60)

  beforeEach(function() {
    stored = {}
    originalWindow = globalThis.window
    globalThis.window = {
      localStorage: {
        getItem: name => name in stored ? stored[name] : null,
        setItem: (name, value) => { stored[name] = String(value) },
        removeItem: name => { delete stored[name] },
      }
    }
    spyOn(console, "warn")
  })

  afterEach(function() {
    globalThis.window = originalWindow
  })

  it("are remembered for every kind of note", function() {
    new RhythmResults().add(line, play())
    expect(saved()).toEqual({ "4.": "1", "8": "1", "4r": "1", "4": "11", "8t": "111", "2": "1" })

    // the second one of the triplet, and something in the rest
    new RhythmResults().add(line, play([5], [2.5 * BEAT]))
    expect(saved()).toEqual({ "4.": "11", "8": "11", "4r": "10", "4": "1111", "8t": "111101", "2": "11" })
  })

  it("only keep the last ones", function() {
    let results = new RhythmResults()
    results.add(line, play([0]))
    for (let i = 0; i < 25; i++) { results.add(line, play()) }

    expect(saved()["4."]).toBe("1".repeat(20))
    expect(saved()["8t"]).toBe("1".repeat(20))
  })

  it("ignore what doesn't make sense", function() {
    stored["rhythm:results"] = JSON.stringify({ "4": "0101", "8": "good", "2": 5 })
    expect(new RhythmResults().results).toEqual({ "4": "0101" })

    stored["rhythm:results"] = "[1, 2]"
    expect(new RhythmResults().results).toEqual({})
  })

  // the rules are in st/level_progress
  it("get to the next level after three lines without a mistake", function() {
    let progress = new LevelProgress()
    progress.reset({ streakCount: LEVEL_UP_COUNT })

    let add = feedback => feedback.measures.forEach(isRight => progress.add(isRight))
    let measures = 0
    while (!progress.isReady()) {
      add(play())
      measures += 2
    }
    expect(measures).toBe(12)

    progress.reset({ streakCount: LEVEL_UP_COUNT })
    for (let i = 0; i < 5; i++) { add(play()) }
    // a mistake in the last line
    add(play([7]))
    expect(progress.isReady()).toBe(false)
    expect(progress.remaining(true)).toBe(12)
  })
})

describe("tries of a rhythm line", function() {
  // Returns for everything that was played if it counts. Every try is "right" or "wrong", or
  // "heard" when the app played the line
  let play = (...tries) => {
    let line = new LineTries()

    return tries.flatMap(how => {
      if (how == "heard") {
        line.hear()
        return []
      }

      return line.add(how == "right")
    })
  }

  it("count the first time", function() {
    expect(play("right", "right", "wrong", "right")).toEqual([true, false, false, false])
    expect(play("wrong", "wrong")).toEqual([true, false])
  })

  it("count again when the line is right after a mistake", function() {
    expect(play("wrong", "right")).toEqual([true, true])
    // no matter how many it takes, but only once
    expect(play("wrong", "wrong", "wrong", "right", "right")).toEqual([true, false, false, true, false])
    expect(play("wrong", "right", "wrong", "right")).toEqual([true, true, false, false])
  })

  it("don't count when the line was heard before", function() {
    expect(play("heard", "right")).toEqual([false])
    expect(play("heard", "wrong", "right")).toEqual([false, false])
    // it doesn't take back the mistake
    expect(play("wrong", "heard", "right")).toEqual([true, true])
    expect(play("right", "heard", "right")).toEqual([true, false])
  })

  it("know if the line can still count", function() {
    let line = new LineTries()
    expect(line.isNew).toBe(true)

    line.add(false)
    expect(line.isNew).toBe(false)
    expect(line.isMissed).toBe(true)

    line.add(false)
    expect(line.isMissed).toBe(true)

    line.add(true)
    expect(line.isMissed).toBe(false)
  })
})

import TechniqueResults, {RESULT_COUNT} from "st/technique_results"
import {judgeTechnique} from "st/technique_timing"
import {TECHNIQUE_EXERCISES, TECHNIQUE_LEVEL_UP_COUNT} from "st/technique"
import LevelProgress from "st/level_progress"
import {tickDuration} from "st/rhythms"

describe("technique results", function() {
  let originalWindow, stored

  let saved = () => JSON.parse(stored["technique:results"])
  let rh = TECHNIQUE_EXERCISES.find(e => e.id == "rh-five-finger")
  let parallel = TECHNIQUE_EXERCISES.find(e => e.id == "both-parallel")

  let playClean = (exercise, velocityOf = null, bpm = 60) => {
    let hits = exercise.events.map((event, idx) => ({
      ticks: event.start,
      end: event.start + event.duration - 1,
      note: event.note,
      velocity: velocityOf ? velocityOf(event, idx) : null,
    }))
    return judgeTechnique(exercise, hits, bpm)
  }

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

  it("stores per-finger and per-exercise evaluations in localStorage", function() {
    let results = new TechniqueResults()
    let feedback = playClean(rh, event => event.finger == 1 ? 105 : 85, 64)
    results.add(rh, feedback, 64)

    let data = saved()
    expect(Object.keys(data.fingers).sort()).toEqual(["R1", "R2", "R3", "R4", "R5"])
    expect(data.fingers.R1[0]).toEqual({
      hitRate: 1,
      avgOffsetMs: 0,
      spreadMs: 0,
      velocityRatio: 124,
    })
    expect(data.exercises["rh-five-finger"]).toEqual([
      { clean: true, hitRate: 1, spreadMs: 0, handSyncMs: null, bpm: 64 },
    ])
  })

  it("ignores empty runs where no keys were pressed", function() {
    let results = new TechniqueResults()
    let empty = judgeTechnique(rh, [], 60)
    results.add(rh, empty, 60)

    expect(stored["technique:results"]).toBeUndefined()
    expect(results.fingers).toEqual({})
    expect(results.exercises).toEqual({})
  })

  it("keeps only the last 20 evaluations per finger and exercise", function() {
    let results = new TechniqueResults()
    for (let i = 0; i < RESULT_COUNT + 6; i++) {
      results.add(rh, playClean(rh, null, 50 + i), 50 + i)
    }

    let data = saved()
    expect(data.fingers.R1.length).toBe(RESULT_COUNT)
    expect(data.exercises["rh-five-finger"].length).toBe(RESULT_COUNT)
    expect(data.exercises["rh-five-finger"][RESULT_COUNT - 1].bpm).toBe(50 + RESULT_COUNT + 5)
  })

  it("ignores malformed or invalid data in localStorage", function() {
    stored["technique:results"] = JSON.stringify({
      fingers: {
        R1: [{ hitRate: 0.9, avgOffsetMs: 10, spreadMs: 15, velocityRatio: null }, { hitRate: 5 }],
        X9: [{ hitRate: 1, avgOffsetMs: 0, spreadMs: 0, velocityRatio: null }],
        R2: "corrupt",
      },
      exercises: {
        "rh-five-finger": [{ clean: true, hitRate: 1, spreadMs: 12, handSyncMs: null, bpm: 60 }, { clean: "yes" }],
        "INVALID KEY": [{ clean: true, hitRate: 1, spreadMs: 0, handSyncMs: null, bpm: 60 }],
      },
    })

    let loaded = new TechniqueResults()
    expect(Object.keys(loaded.fingers)).toEqual(["R1"])
    expect(loaded.fingers.R1.length).toBe(1)
    expect(Object.keys(loaded.exercises)).toEqual(["rh-five-finger"])
    expect(loaded.exercises["rh-five-finger"].length).toBe(1)

    stored["technique:results"] = "[1, 2, 3]"
    let empty = new TechniqueResults()
    expect(empty.fingers).toEqual({})
    expect(empty.exercises).toEqual({})
  })

  it("summarizes fingers, exercises, and ranks weakest fingers for adaptive practice", function() {
    let results = new TechniqueResults()
    let ms = v => v / tickDuration(60)

    // R4 misses half its notes and plays late; all other fingers play cleanly
    let hits = parallel.events
      .filter(event => !(event.hand == "right" && event.finger == 4 && event.start > 48))
      .map(event => ({
        ticks: event.start + (event.hand == "right" && event.finger == 4 ? ms(50) : 0),
        end: event.start + event.duration - 1,
        note: event.note,
        velocity: event.hand == "right" && event.finger == 4 ? 60 : 90,
      }))

    results.add(parallel, judgeTechnique(parallel, hits, 60), 60)
    results.add(parallel, playClean(parallel, null, 72), 72)

    let r4 = results.fingerSummary("R4")
    expect(r4.runs).toBe(2)
    expect(r4.avgHitRate).toBeLessThan(1)
    expect(r4.avgVelocityRatio).toBeLessThan(80)

    let weakest = results.weakestFingers(2)
    expect(weakest[0].key).toBe("R4")

    let ex = results.exerciseSummary("both-parallel")
    expect(ex).toEqual({
      id: "both-parallel",
      runs: 2,
      cleanRuns: 1,
      bestBpm: 72,
      lastClean: true,
    })
  })

  it("advances LevelProgress after three clean, even runs in a row", function() {
    let progress = new LevelProgress()
    progress.reset({ hasPrevious: false, hasNext: true, streakCount: TECHNIQUE_LEVEL_UP_COUNT })

    expect(progress.remaining(true)).toBe(3)
    progress.add(true)
    expect(progress.isReady()).toBe(false)
    expect(progress.remaining(true)).toBe(2)
    progress.add(true)
    expect(progress.isReady()).toBe(false)
    expect(progress.remaining(true)).toBe(1)
    progress.add(true)
    expect(progress.isReady()).toBe(true)

    // A non-clean run resets the streak back to 3 needed
    progress.reset({ hasPrevious: true, hasNext: true, streakCount: TECHNIQUE_LEVEL_UP_COUNT })
    progress.add(true)
    progress.add(true)
    progress.add(false)
    expect(progress.isReady()).toBe(false)
    expect(progress.remaining(true)).toBe(3)
  })
})

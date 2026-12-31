import {
  NoteRunEngine,
  DEFAULT_ARCADE_LIVES,
  LIFE_LOSS_GRACE_MS,
  EMERGENCY_ERROR_BURST,
  comboMultiplierForStreak,
} from "st/note_run_engine"
import {getStageSpec} from "st/note_run_levels"
import {
  loadNoteRunSettings,
  saveNoteRunSettings,
  loadNoteRunRecord,
  updateNoteRunRecord,
  resetNoteRunRecords,
} from "st/note_run_storage"

describe("st.note_run_engine", function() {
  it("speeds up within a stage and promotes to the next stage with a sawtooth tempo drop", function() {
    let engine = new NoteRunEngine({ track: "right", mode: "adaptive", startStage: 1 })
    engine.start()

    let s1 = getStageSpec(1)
    let s2 = getStageSpec(2)
    expect(engine.stage).toBe(1)
    expect(engine.bpm).toBe(s1.baseBpm)

    // Complete pairs of clean measures until stage 1 maxBpm is passed -> stage 2
    let adaptations = []
    for (let m = 0; m < 8; m++) {
      let { adaptation } = engine.completeMeasure({
        measureIndex: m,
        totalNotes: 4,
        right: 4,
      })
      if (adaptation) {
        adaptations.push(adaptation)
      }
    }

    expect(adaptations.some(a => a.type === "speed_up")).toBe(true)
    let stageUp = adaptations.find(a => a.type === "stage_up")
    expect(stageUp).toBeDefined()
    expect(stageUp.stage).toBe(2)
    expect(stageUp.bpm).toBe(s2.baseBpm)
    expect(engine.peakStage).toBe(2)
    expect(engine.peakBpm).toBeGreaterThanOrEqual(s1.maxBpm)
  })

  it("slows down and steps down with cooldown hysteresis in adaptive mode without game over", function() {
    let engine = new NoteRunEngine({ track: "right", mode: "adaptive", startStage: 4 })
    engine.start()

    let initialBpm = engine.bpm
    // Mid-measure error burst triggers emergency tempo brake
    let burstAdapt = null
    for (let i = 0; i < EMERGENCY_ERROR_BURST; i++) {
      let res = engine.recordNoteOutcome("wrong", { nowMs: i * 500, measureIndex: 0 })
      expect(res.gameOver).toBe(false)
      if (res.adaptation) {
        burstAdapt = res.adaptation
      }
    }
    expect(burstAdapt).toBeDefined()
    expect(burstAdapt.type).toBe("slow_down")
    expect(engine.bpm).toBeLessThan(initialBpm)

    // Sustained poor measures step down a stage
    let m1 = engine.completeMeasure({ measureIndex: 0, totalNotes: 4, right: 1, missed: 3 })
    let m2 = engine.completeMeasure({ measureIndex: 1, totalNotes: 4, right: 1, missed: 3 })
    let stepDown = m1.adaptation?.type === "stage_down" ? m1.adaptation : m2.adaptation
    expect(stepDown).toBeDefined()
    expect(stepDown.type).toBe("stage_down")
    expect(engine.stage).toBe(3)
    expect(engine.status).toBe("running")

    // Immediately failing the next measure respects stage cooldown (no rapid stage drop)
    let m3 = engine.completeMeasure({ measureIndex: 2, totalNotes: 4, right: 0, missed: 4 })
    expect(m3.adaptation?.type).not.toBe("stage_down")
    expect(engine.stage).toBe(3)
  })

  it("deducts lives with chord grace in 3-lives mode and ends at 0 lives", function() {
    let engine = new NoteRunEngine({ track: "both", mode: "lives", startStage: 1 })
    engine.start()
    expect(engine.lives).toBe(DEFAULT_ARCADE_LIVES)

    // Two mistakes within LIFE_LOSS_GRACE_MS (e.g. mistyped 2-note chord) cost only 1 life
    let r1 = engine.recordNoteOutcome("wrong", { nowMs: 1000 })
    let r2 = engine.recordNoteOutcome("wrong", { nowMs: 1000 + LIFE_LOSS_GRACE_MS - 50 })
    expect(r1.lifeLost).toBe(true)
    expect(r2.lifeLost).toBe(false)
    expect(engine.lives).toBe(2)

    // Early/late hit does not cost a life
    let rLate = engine.recordNoteOutcome("late", { nowMs: 2000 })
    expect(rLate.lifeLost).toBe(false)
    expect(engine.lives).toBe(2)

    // Two more spaced mistakes end the run
    let r3 = engine.recordNoteOutcome("missed", { nowMs: 2500 })
    expect(r3.lifeLost).toBe(true)
    expect(r3.gameOver).toBe(false)
    expect(engine.lives).toBe(1)

    let r4 = engine.recordNoteOutcome("missed", { nowMs: 3200 })
    expect(r4.lifeLost).toBe(true)
    expect(r4.gameOver).toBe(true)
    expect(engine.lives).toBe(0)
    expect(engine.status).toBe("gameover")
  })

  it("stops immediately on the first wrong or missed note in sudden_death mode", function() {
    let engine = new NoteRunEngine({ track: "left", mode: "sudden_death", startStage: 1 })
    engine.start()
    expect(engine.lives).toBe(1)

    let ok = engine.recordNoteOutcome("right", { nowMs: 500 })
    expect(ok.gameOver).toBe(false)
    expect(ok.pointsAwarded).toBe(10)

    let early = engine.recordNoteOutcome("early", { nowMs: 1000 })
    expect(early.gameOver).toBe(false)
    expect(early.pointsAwarded).toBe(5)

    let fail = engine.recordNoteOutcome("wrong", { nowMs: 1500 })
    expect(fail.lifeLost).toBe(true)
    expect(fail.gameOver).toBe(true)
    expect(engine.status).toBe("gameover")
  })

  it("scales points with stage multiplier, combo multiplier, and clean-measure bonus", function() {
    expect(comboMultiplierForStreak(0)).toBe(1)
    expect(comboMultiplierForStreak(5)).toBe(2)
    expect(comboMultiplierForStreak(12)).toBe(3)
    expect(comboMultiplierForStreak(24)).toBe(4)

    let engine = new NoteRunEngine({ track: "right", mode: "adaptive", startStage: 5 })
    engine.start() // stage multiplier = 1 + 4 * 0.25 = 2.0

    for (let i = 0; i < 5; i++) {
      engine.recordNoteOutcome("right", { nowMs: i * 500 })
    }
    // First 4 hits: 10 * 2.0 * 1 = 20 each (80); 5th hit reaches streak 5 -> x2 = 40 -> total 120
    expect(engine.score).toBe(120)
    expect(engine.maxStreak).toBe(5)

    let { cleanBonus } = engine.completeMeasure({ measureIndex: 0, totalNotes: 4, right: 4 })
    expect(cleanBonus).toBe(125) // 25 * stage 5
    expect(engine.score).toBe(245)
  })

  describe("storage", function() {
    let originalWindow

    beforeEach(function() {
      originalWindow = globalThis.window
      let store = new Map()
      globalThis.window = {
        localStorage: {
          getItem: k => (store.has(k) ? store.get(k) : null),
          setItem: (k, v) => { store.set(k, String(v)) },
          removeItem: k => { store.delete(k) },
        },
      }
    })

    afterEach(function() {
      globalThis.window = originalWindow
    })

    it("persists settings and separate personal best records per track and mode", function() {
      resetNoteRunRecords()

      saveNoteRunSettings({
        track: "both",
        mode: "lives",
        startStage: 3,
        notationMode: "bars",
        pixelsPerBeat: 140,
        metronomeEnabled: false,
        metronomeVolume: 55,
        countInEnabled: false,
      })

      let loaded = loadNoteRunSettings()
      expect(loaded.track).toBe("both")
      expect(loaded.mode).toBe("lives")
      expect(loaded.startStage).toBe(3)
      expect(loaded.notationMode).toBe("bars")
      expect(loaded.pixelsPerBeat).toBe(140)
      expect(loaded.metronomeEnabled).toBe(false)
      expect(loaded.metronomeVolume).toBe(55)
      expect(loaded.countInEnabled).toBe(false)

      // 0-hit run does not overwrite bests
      let ignored = updateNoteRunRecord("right", "adaptive", {
        hitsCount: 0,
        peakStage: 5,
        score: 0,
        maxStreak: 0,
        peakBpm: 90,
      })
      expect(ignored.isNewBestStage).toBe(false)
      expect(loadNoteRunRecord("right", "adaptive").bestStage).toBe(0)

      let first = updateNoteRunRecord("right", "adaptive", {
        hitsCount: 16,
        peakStage: 4,
        score: 820,
        maxStreak: 12,
        peakBpm: 82,
      })
      expect(first.isNewBestStage).toBe(true)
      expect(first.isNewBestScore).toBe(true)
      expect(loadNoteRunRecord("right", "adaptive").bestStage).toBe(4)
      expect(loadNoteRunRecord("right", "lives").bestStage).toBe(0)

      let second = updateNoteRunRecord("right", "adaptive", {
        hitsCount: 20,
        peakStage: 3,
        score: 950,
        maxStreak: 10,
        peakBpm: 76,
      })
      expect(second.isNewBestStage).toBe(false)
      expect(second.isNewBestScore).toBe(true)
      expect(second.record.bestStage).toBe(4)
      expect(second.record.bestScore).toBe(950)

      resetNoteRunRecords("right", "adaptive")
      expect(loadNoteRunRecord("right", "adaptive").bestStage).toBe(0)
    })
  })
})

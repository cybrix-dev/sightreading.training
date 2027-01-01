import {
  NoteRunEngine,
  DEFAULT_ARCADE_LIVES,
  LIFE_LOSS_GRACE_MS,
  EMERGENCY_ERROR_BURST,
  PEAK_STAGE_HOLD_MEASURES,
  comboMultiplierForStreak,
} from "st/note_run_engine"
import {getStageSpec, MAX_BASE_STAGE} from "st/note_run_levels"
import {SongNote} from "st/song_note_list"
import NoteRunStream, {LOOKAHEAD_MEASURES, lookaheadFor} from "st/note_run_stream"
import {
  loadNoteRunSettings,
  saveNoteRunSettings,
  loadNoteRunRecord,
  hasAnyNoteRunRecords,
  updateNoteRunRecord,
  resetNoteRunRecords,
} from "st/note_run_storage"

describe("st.note_run_engine", function() {
  it("has enough measures ahead for wide staves", function() {
    // the same as always when everything fits
    expect(lookaheadFor(640, 110)).toBe(LOOKAHEAD_MEASURES)
    expect(lookaheadFor(1940, 110)).toBe(4)
    expect(lookaheadFor(1940, 70)).toBe(6)

    let stream = new NoteRunStream()
    stream.prepare()
    expect(stream.measures.length).toBe(LOOKAHEAD_MEASURES + 2)

    let first = stream.measures[0]
    stream.setLookahead(6)
    expect(stream.measures.length).toBe(8)
    expect(stream.measures[0]).toBe(first)

    // the ones that are already there stay
    stream.setLookahead(LOOKAHEAD_MEASURES)
    expect(stream.measures.length).toBe(8)
  })

  it("speeds up within a stage and promotes to the next stage with a sawtooth tempo drop", function() {
    let engine = new NoteRunEngine({ track: "right", mode: "adaptive", startStage: 1 })
    engine.start()

    let s1 = getStageSpec(1)
    let s2 = getStageSpec(2)
    expect(engine.stage).toBe(1)
    expect(engine.bpm).toBe(s1.baseBpm)
    expect(engine.peakStage).toBe(0)
    expect(engine.peakBpm).toBe(0)

    // Complete pairs of clean measures until stage 1 maxBpm is passed -> stage 2
    let adaptations = []
    let stageUpAt = null
    for (let m = 0; m < 12; m++) {
      let { adaptation } = engine.completeMeasure({
        measureIndex: m,
        totalNotes: 4,
        right: 4,
      })
      if (adaptation) {
        adaptations.push(adaptation)
        if (adaptation.type === "stage_up" && stageUpAt == null) {
          stageUpAt = m
          // Stage 2 was just reached, not yet held for PEAK_STAGE_HOLD_MEASURES measures
          expect(engine.peakStage).toBe(1)
        }
      }
    }

    expect(adaptations.some(a => a.type === "speed_up")).toBe(true)
    let stageUp = adaptations.find(a => a.type === "stage_up")
    expect(stageUp).toBeDefined()
    expect(stageUp.stage).toBe(2)
    expect(stageUp.bpm).toBe(s2.baseBpm)
    expect(engine.peakStage).toBeGreaterThanOrEqual(2)
    expect(engine.peakBpm).toBeGreaterThanOrEqual(s2.baseBpm)
  })

  it("requires holding a high start stage solidly before it counts as peakStage", function() {
    let topStage = MAX_BASE_STAGE
    let sTop = getStageSpec(topStage)
    let engine = new NoteRunEngine({ track: "right", mode: "adaptive", startStage: topStage })
    engine.start()

    expect(engine.peakStage).toBe(0)
    expect(engine.peakBpm).toBe(0)
    expect(engine.getSnapshot().stageConfirmed).toBe(false)

    // Hitting a few notes and completing fewer than PEAK_STAGE_HOLD_MEASURES measures does not confirm top stage
    engine.recordNoteOutcome("right", { nowMs: 100 })
    for (let m = 0; m < PEAK_STAGE_HOLD_MEASURES - 1; m++) {
      engine.completeMeasure({
        measureIndex: m,
        stage: topStage,
        bpm: sTop.baseBpm,
        totalNotes: 8,
        right: 7,
        late: 1,
      })
      expect(engine.peakStage).toBe(0)
      expect(engine.peakBpm).toBe(0)
      expect(engine.newBestStage).toBe(false)
      expect(engine.getSnapshot().stageHoldCount).toBe(m + 1)
    }

    // Faltering on the next measure resets the hold window -> top stage still does not count
    engine.completeMeasure({
      measureIndex: PEAK_STAGE_HOLD_MEASURES - 1,
      stage: topStage,
      bpm: sTop.baseBpm,
      totalNotes: 8,
      right: 2,
      missed: 6,
    })
    expect(engine.peakStage).toBe(0)
    expect(engine.getSnapshot().stageHoldCount).toBe(0)

    // Stepping down to topStage - 1 and holding 4 solid measures confirms topStage - 1, NOT topStage
    engine.completeMeasure({
      measureIndex: PEAK_STAGE_HOLD_MEASURES,
      stage: topStage,
      bpm: sTop.baseBpm,
      totalNotes: 8,
      right: 2,
      missed: 6,
    })
    expect(engine.stage).toBe(topStage - 1)
    let sPrev = getStageSpec(topStage - 1)
    for (let m = 0; m < PEAK_STAGE_HOLD_MEASURES; m++) {
      engine.completeMeasure({
        measureIndex: 10 + m,
        stage: topStage - 1,
        bpm: sPrev.baseBpm,
        totalNotes: 8,
        right: 6,
        missed: 2,
      })
    }
    expect(engine.peakStage).toBe(topStage - 1)
    expect(engine.peakBpm).toBe(sPrev.baseBpm)
    expect(engine.getSnapshot().stageConfirmed).toBe(true)

    // Starting at topStage and genuinely holding PEAK_STAGE_HOLD_MEASURES solid measures confirms topStage
    let strong = new NoteRunEngine({ track: "right", mode: "lives", startStage: topStage })
    strong.start()
    strong.recordNoteOutcome("right", { nowMs: 100 })
    for (let m = 0; m < PEAK_STAGE_HOLD_MEASURES; m++) {
      strong.completeMeasure({
        measureIndex: m,
        stage: topStage,
        bpm: sTop.baseBpm,
        totalNotes: 8,
        right: 7,
        missed: 1,
      })
    }
    expect(strong.peakStage).toBe(topStage)
    expect(strong.peakBpm).toBe(sTop.baseBpm)
    expect(strong.newBestStage).toBe(true)
    expect(strong.getSnapshot().stageConfirmed).toBe(true)
  })

  it("does not credit stage 2 from lookahead measures still generated at stage 1", function() {
    let engine = new NoteRunEngine({ track: "right", mode: "adaptive", startStage: 1 })
    engine.start()

    // Play clean stage-1 measures until promotion to stage 2
    let m = 0
    while (engine.stage === 1 && m < 10) {
      engine.completeMeasure({ measureIndex: m++, stage: 1, bpm: 60, totalNotes: 2, right: 2 })
    }
    expect(engine.stage).toBe(2)
    expect(engine.peakStage).toBe(1)
    expect(engine.getSnapshot().stageHoldCount).toBe(0)

    // Two trailing lookahead measures from stage 1 do not advance stage 2 hold progress
    engine.completeMeasure({ measureIndex: m++, stage: 1, bpm: 60, totalNotes: 2, right: 2 })
    engine.completeMeasure({ measureIndex: m++, stage: 1, bpm: 60, totalNotes: 2, right: 2 })
    expect(engine.peakStage).toBe(1)
    expect(engine.getSnapshot().stageHoldCount).toBe(0)

    // Four solid stage-2 measures confirm stage 2 (solid >= 75% without triggering an immediate stage_up)
    for (let i = 0; i < PEAK_STAGE_HOLD_MEASURES; i++) {
      engine.completeMeasure({ measureIndex: m++, stage: 2, bpm: 58, totalNotes: 4, right: 3, missed: 1 })
    }
    expect(engine.peakStage).toBe(2)
    expect(engine.getSnapshot().stageConfirmed).toBe(true)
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

  it("treats duration issues like slightly off timing without costing lives", function() {
    let engine = new NoteRunEngine({ track: "right", mode: "sudden_death", startStage: 7 })
    engine.start()

    engine.recordNoteOutcome("right", { nowMs: 100 })
    engine.recordNoteOutcome("right", { nowMs: 600 })
    expect(engine.streak).toBe(2)
    expect(engine.lives).toBe(1)

    // Releasing a long note early resets streak and trims score, but does NOT end sudden death
    engine.recordDurationIssue("short", { originalResult: "right" })
    expect(engine.streak).toBe(0)
    expect(engine.lives).toBe(1)
    expect(engine.status).toBe("running")
    expect(engine.counts.short).toBe(1)
    expect(engine.counts.shortRight).toBe(1)
    expect(engine.accuracy).toBe(75)

    // Measure with 2 right hits where 1 was released early = 75% (holds stage, no clean bonus, no promotion)
    let { cleanBonus, adaptation } = engine.completeMeasure({
      measureIndex: 0,
      stage: 7,
      totalNotes: 2,
      right: 2,
      short: 1,
      shortRight: 1,
    })
    expect(cleanBonus).toBe(0)
    expect(adaptation).toBeNull()
    expect(engine.cleanSteps).toBe(0)
    expect(engine.getSnapshot().stageHoldCount).toBe(1)

    // Ringing into a rest also resets streak without costing a life
    engine.recordNoteOutcome("right", { nowMs: 1200 })
    expect(engine.streak).toBe(1)
    engine.recordDurationIssue("ringing")
    expect(engine.streak).toBe(0)
    expect(engine.lives).toBe(1)
    expect(engine.status).toBe("running")
    expect(engine.counts.ringing).toBe(1)
  })

  describe("stream duration evaluation", function() {
    let originalWindow
    let originalPerformance

    beforeEach(function() {
      originalWindow = globalThis.window
      originalPerformance = globalThis.performance
      globalThis.window = {
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
        localStorage: {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        },
      }
      if (!globalThis.performance) {
        globalThis.performance = { now: () => 0 }
      }
    })

    afterEach(function() {
      globalThis.window = originalWindow
      globalThis.performance = originalPerformance
    })

    function setupStreamWithMeasure({ track = "right", stage, notes, rests = [] }) {
      let stream = new NoteRunStream()
      stream.configure({ metronomeEnabled: false, countInEnabled: false })
      stream.start({ track, mode: "adaptive", startStage: stage })
      stream.cancelLoop()

      stream.measures = [
        {
          measureIndex: 0,
          startBeat: 0,
          endBeat: 4,
          stage,
          bpmTarget: stream.currentBpm,
          playedBpm: stream.currentBpm,
          notes,
          rests,
          finalized: false,
        },
      ]
      stream.nextMeasureIndex = 1
      stream.rebuildStreamSnapshot()
      return stream
    }

    it("ignores early releases below stage 7 and penalizes short long notes from stage 7 onward", function() {
      let s1Note = new SongNote("C5", 0, 2)
      let s1Stream = setupStreamWithMeasure({ stage: 1, notes: [s1Note] })
      s1Stream.currentBeat = 0
      s1Stream.pressNote("C5", 100)
      s1Stream.currentBeat = 0.5
      s1Stream.releaseNote("C5")
      expect(s1Stream.liveNoteResults[s1Note.uid].isShort).toBeFalsy()
      expect(s1Stream.engine.counts.short).toBe(0)

      let s7Short = new SongNote("C5", 0, 2)
      let s7Held = new SongNote("D5", 2, 2)
      let s7Stream = setupStreamWithMeasure({ stage: 7, notes: [s7Short, s7Held] })

      s7Stream.currentBeat = 0
      s7Stream.pressNote("C5", 100)
      s7Stream.currentBeat = 0.8
      s7Stream.releaseNote("C5")
      expect(s7Stream.liveNoteResults[s7Short.uid].isShort).toBe(true)
      expect(s7Stream.liveNoteResults[s7Short.uid].shortPenalized).toBe(true)
      expect(s7Stream.engine.counts.short).toBe(1)

      s7Stream.currentBeat = 2
      s7Stream.pressNote("D5", 2000)
      s7Stream.currentBeat = 3.65
      s7Stream.releaseNote("D5")
      expect(s7Stream.liveNoteResults[s7Held.uid].isShort).toBeFalsy()
      expect(s7Stream.engine.counts.short).toBe(1)
    })

    it("evaluates dotted quarters and hand-separated rests from stage 15 onward", function() {
      let dotted = new SongNote("E5", 0, 1.5)
      let quarter = new SongNote("D5", 1.5, 0.5)
      let rest = { uid: "treble:2:4", start: 2, duration: 1, value: 4, dotted: false, staff: "treble" }
      let stream = setupStreamWithMeasure({
        track: "right",
        stage: 15,
        notes: [dotted, quarter],
        rests: [rest],
      })

      // Dotted quarter released at 0.8 beats -> short (requires holding to ~1.15 beats)
      stream.currentBeat = 0
      stream.pressNote("E5", 100)
      stream.currentBeat = 0.8
      stream.releaseNote("E5")
      expect(stream.liveNoteResults[dotted.uid].isShort).toBe(true)

      // Hold D5 straight through the quarter rest at beat 2..3 -> ringing rest detected at beat > 2.35
      stream.currentBeat = 1.5
      stream.pressNote("D5", 1600)
      stream.currentBeat = 2.4
      stream.checkRingingRests()
      expect(stream.liveRestResults[rest.uid]?.isRinging).toBe(true)
      expect(stream.engine.counts.ringing).toBe(1)

      // Both-hands track: holding a bass whole note across a treble quarter rest must NOT flag treble rest
      let bassWhole = new SongNote("C4", 0, 4)
      let trebleNote = new SongNote("G5", 0, 2)
      let trebleRest = { uid: "treble:2:4", start: 2, duration: 1, value: 4, dotted: false, staff: "treble" }
      let bothStream = setupStreamWithMeasure({
        track: "both",
        stage: 15,
        notes: [bassWhole, trebleNote],
        rests: [trebleRest],
      })

      bothStream.currentBeat = 0
      bothStream.pressNote("C4", 100)
      bothStream.pressNote("G5", 100)
      bothStream.currentBeat = 1.95
      bothStream.releaseNote("G5") // treble released cleanly before rest; bass stays held
      bothStream.currentBeat = 2.5
      bothStream.checkRingingRests()
      expect(bothStream.liveRestResults[trebleRest.uid]).toBeUndefined()
      expect(bothStream.engine.counts.ringing).toBe(0)
    })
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

      // Run with hits but unconfirmed stage (peakStage = 0) never inflates bestStage or bestBpm
      let unconfirmed = updateNoteRunRecord("right", "adaptive", {
        hitsCount: 3,
        peakStage: 0,
        score: 90,
        maxStreak: 2,
        peakBpm: 0,
      })
      expect(unconfirmed.isNewBestStage).toBe(false)
      expect(unconfirmed.isNewBestBpm).toBe(false)
      expect(unconfirmed.isNewBestScore).toBe(true)
      expect(loadNoteRunRecord("right", "adaptive").bestStage).toBe(0)
      expect(loadNoteRunRecord("right", "adaptive").bestBpm).toBe(0)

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
      expect(hasAnyNoteRunRecords()).toBe(true)

      updateNoteRunRecord("left", "lives", {
        hitsCount: 10,
        peakStage: 2,
        score: 300,
        maxStreak: 5,
        peakBpm: 68,
      })

      resetNoteRunRecords("right", "adaptive")
      expect(loadNoteRunRecord("right", "adaptive").bestStage).toBe(0)
      expect(loadNoteRunRecord("left", "lives").bestStage).toBe(2)
      expect(hasAnyNoteRunRecords()).toBe(true)

      resetNoteRunRecords()
      expect(loadNoteRunRecord("left", "lives").bestStage).toBe(0)
      expect(hasAnyNoteRunRecords()).toBe(false)
    })

    it("refreshes live record flags cleanly when initialRecord is reset mid-run", function() {
      let engine = new NoteRunEngine({
        track: "right",
        mode: "adaptive",
        startStage: 1,
        initialRecord: { bestStage: 12, bestScore: 5000, bestStreak: 40, bestBpm: 110 },
      })
      engine.start()
      engine.recordNoteOutcome("right", { nowMs: 100 })
      expect(engine.newBestScore).toBe(false)
      expect(engine.newBestStage).toBe(false)

      let snap = engine.setInitialRecord(null)
      expect(snap.newBestScore).toBe(true)
      expect(snap.newBestStage).toBe(false)
    })
  })
})

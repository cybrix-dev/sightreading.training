import MersenneTwister from "mersennetwister"

import {parseNote, MIDDLE_C_PITCH} from "st/music"
import {
  BEATS_PER_MEASURE,
  NOTE_RUN_TRACKS,
  NOTE_RUN_STAGES,
  MAX_BASE_STAGE,
  MAX_OVERDRIVE_BPM,
  DURATION_EVAL_START_STAGE,
  DURATION_EVAL_FULL_STAGE,
  getStageSpec,
  getDurationRuleForStage,
  generateRunMeasure,
  keyboardRangeForTrack,
  stageLabel,
} from "st/note_run_levels"

describe("st.note_run_levels", function() {
  function seededRandom(seed) {
    let mt = new MersenneTwister(seed)
    return () => mt.random()
  }

  it("defines 28 granular base stages and escalates overdrive stages smoothly", function() {
    expect(NOTE_RUN_STAGES.length).toBe(28)
    expect(NOTE_RUN_STAGES.length).toBe(MAX_BASE_STAGE)

    // Sawtooth tempo drops when introducing quarters (stage 3), eighths (stage 12), and sixteenths (stage 25)
    expect(getStageSpec(3).baseBpm).toBeLessThan(getStageSpec(2).maxBpm)
    expect(getStageSpec(12).baseBpm).toBeLessThan(getStageSpec(11).maxBpm)
    expect(getStageSpec(25).baseBpm).toBeLessThan(getStageSpec(24).maxBpm)

    let od1 = getStageSpec(MAX_BASE_STAGE + 1)
    let od2 = getStageSpec(MAX_BASE_STAGE + 2)
    let odHigh = getStageSpec(MAX_BASE_STAGE + 40)
    expect(od1.id).toBe("overdrive")
    expect(od1.overdriveLevel).toBe(1)
    expect(od2.baseBpm).toBeGreaterThan(od1.baseBpm)
    expect(odHigh.baseBpm).toBe(MAX_OVERDRIVE_BPM)
    expect(odHigh.maxBpm).toBe(MAX_OVERDRIVE_BPM)

    for (let s = 1; s <= MAX_BASE_STAGE; s++) {
      let label = stageLabel(s)
      expect(label).toBeTruthy()
      expect(label).not.toContain("note_run.stage.")
    }
    expect(stageLabel(MAX_BASE_STAGE + 1)).toContain("1")
  })

  it("generates valid 4/4 measures across all tracks and stages including overdrive", function() {
    let rng = seededRandom(42)
    let stagesToTest = [
      ...Array.from({ length: MAX_BASE_STAGE }, (_, i) => i + 1),
      MAX_BASE_STAGE + 1,
      MAX_BASE_STAGE + 3,
    ]

    for (let track of NOTE_RUN_TRACKS) {
      let kbRange = keyboardRangeForTrack(track)
      let kbLow = parseNote(kbRange.lower)
      let kbHigh = parseNote(kbRange.upper)

      for (let stage of stagesToTest) {
        let prevState = {}

        for (let m = 0; m < 4; m++) {
          let measure = generateRunMeasure({
            track,
            stage,
            measureIndex: m,
            startBeat: m * BEATS_PER_MEASURE,
            prevState,
            random: rng,
          })

          prevState = measure.nextPrevState

          expect(measure.startBeat).toBe(m * 4)
          expect(measure.endBeat).toBe((m + 1) * 4)
          expect(measure.notes.length).toBeGreaterThan(0)

          for (let note of measure.notes) {
            let pitch = parseNote(note.note)
            expect(note.getStart()).toBeGreaterThanOrEqual(measure.startBeat - 1e-6)
            expect(note.getStop()).toBeLessThanOrEqual(measure.endBeat + 1e-6)
            expect(note.duration).toBeGreaterThan(0)
            expect(pitch).toBeGreaterThanOrEqual(kbLow)
            expect(pitch).toBeLessThanOrEqual(kbHigh)
          }

          for (let rest of measure.rests) {
            expect([1, 2, 4, 8]).toContain(rest.value)
            expect(["treble", "bass"]).toContain(rest.staff)
            expect(rest.start).toBeGreaterThanOrEqual(measure.startBeat - 1e-6)
            expect(rest.start + rest.duration).toBeLessThanOrEqual(measure.endBeat + 1e-6)
          }
        }
      }
    }
  })

  it("keeps right and left hands strictly separated around middle C on the both-hands track", function() {
    let rng = seededRandom(123)
    let prevState = {}

    for (let stage = 1; stage <= MAX_BASE_STAGE; stage++) {
      let spec = getStageSpec(stage)
      for (let m = 0; m < 4; m++) {
        let measure = generateRunMeasure({
          track: "both",
          stage,
          measureIndex: m,
          startBeat: m * 4,
          prevState,
          random: rng,
        })
        prevState = measure.nextPrevState

        if (spec.bothMode === "alternate") {
          let rhTurn = m % 2 === 0
          for (let note of measure.notes) {
            if (rhTurn) {
              expect(parseNote(note.note)).toBeGreaterThanOrEqual(MIDDLE_C_PITCH)
            } else {
              expect(parseNote(note.note)).toBeLessThan(MIDDLE_C_PITCH)
            }
          }
        } else {
          let hasTreble = measure.notes.some(n => parseNote(n.note) >= MIDDLE_C_PITCH)
          let hasBass = measure.notes.some(n => parseNote(n.note) < MIDDLE_C_PITCH)
          expect(hasTreble).toBe(true)
          expect(hasBass).toBe(true)
        }
      }
    }
  })

  it("starts gently with half notes and introduces quarters, sporadic extended range, accidentals, chords, and sixteenths gradually", function() {
    let collect = (stage, count = 80, seed = 999) => {
      let rng = seededRandom(seed)
      let notes = []
      let rests = []
      let prevState = {}
      for (let m = 0; m < count; m++) {
        let res = generateRunMeasure({
          track: "right",
          stage,
          measureIndex: m,
          prevState,
          random: rng,
        })
        prevState = res.nextPrevState
        notes.push(...res.notes)
        rests.push(...res.rests)
      }
      return { notes, rests }
    }

    // Stage 1: pure half notes on 3 keys (C5, D5, E5), no rests, no accidentals
    let s1 = collect(1)
    expect(s1.rests.length).toBe(0)
    expect(s1.notes.every(n => Math.abs(n.duration - 2) < 1e-4)).toBe(true)
    expect(s1.notes.every(n => ["C5", "D5", "E5"].includes(n.note))).toBe(true)

    // Stage 3 introduces sparse quarters mixed with halves; Stage 5 shifts mostly to quarters
    let s3 = collect(3)
    let s5 = collect(5)
    let s3QuarterRatio = s3.notes.filter(n => Math.abs(n.duration - 1) < 1e-4).length / s3.notes.length
    let s5QuarterRatio = s5.notes.filter(n => Math.abs(n.duration - 1) < 1e-4).length / s5.notes.length
    expect(s3QuarterRatio).toBeGreaterThan(0.1)
    expect(s3QuarterRatio).toBeLessThan(s5QuarterRatio)

    // Stage 6 introduces basic rests; Stage 7 introduces dotted halves (3 beats)
    expect(collect(6).rests.length).toBeGreaterThan(0)
    expect(collect(7).notes.some(n => Math.abs(n.duration - 3) < 1e-4)).toBe(true)

    // Sporadic range expansion: Stage 8 peeks at 6th note A5; Stage 9 peeks sporadically into upper octave
    // far less often than Stage 11 (full octave)
    let coreFive = new Set(["C5", "D5", "E5", "F5", "G5"])
    let s8 = collect(8, 120)
    let s8Ext = s8.notes.filter(n => !coreFive.has(n.note))
    expect(s8Ext.length).toBeGreaterThan(0)
    expect(s8Ext.every(n => n.note === "A5")).toBe(true)
    expect(s8Ext.length / s8.notes.length).toBeLessThan(0.3)

    let s9 = collect(9, 120)
    let s11 = collect(11, 120)
    let s9ExtRatio = s9.notes.filter(n => !coreFive.has(n.note)).length / s9.notes.length
    let s11ExtRatio = s11.notes.filter(n => !coreFive.has(n.note)).length / s11.notes.length
    expect(s9ExtRatio).toBeGreaterThan(0.02)
    expect(s9ExtRatio).toBeLessThan(s11ExtRatio)

    // Eighth notes arrive sporadically on stage 12, then flow more densely on stage 13
    let s12 = collect(12, 100)
    let s13 = collect(13, 100)
    let s12EighthRatio = s12.notes.filter(n => Math.abs(n.duration - 0.5) < 1e-4).length / s12.notes.length
    let s13EighthRatio = s13.notes.filter(n => Math.abs(n.duration - 0.5) < 1e-4).length / s13.notes.length
    expect(s12EighthRatio).toBeGreaterThan(0.05)
    expect(s12EighthRatio).toBeLessThan(s13EighthRatio)

    // Accidentals arrive one by one: F# on stage 18, F# & Bb on stage 19
    let s18Acc = collect(18, 120).notes.filter(n => /[#b]/.test(n.note))
    expect(s18Acc.length).toBeGreaterThan(0)
    expect(s18Acc.every(n => /^F#/.test(n.note))).toBe(true)

    let s19Acc = collect(19, 120).notes.filter(n => /[#b]/.test(n.note))
    expect(s19Acc.some(n => /^Bb/.test(n.note))).toBe(true)
    expect(s19Acc.every(n => /^(F#|Bb)/.test(n.note))).toBe(true)

    // Dyads arrive at stage 21, sixteenths arrive at stage 25
    let s21 = collect(21, 80)
    let hasSimultaneous = false
    for (let i = 1; i < s21.notes.length; i++) {
      if (Math.abs(s21.notes[i].getStart() - s21.notes[i - 1].getStart()) < 1e-4) {
        hasSimultaneous = true
        break
      }
    }
    expect(hasSimultaneous).toBe(true)

    let s25 = collect(25, 80)
    expect(s25.notes.some(n => Math.abs(n.duration - 0.25) < 1e-4)).toBe(true)
  })

  it("enables note-duration evaluation in two tiers (stage 7 long notes, stage 15 dotted quarters + rests)", function() {
    for (let s = 1; s < DURATION_EVAL_START_STAGE; s++) {
      let rule = getDurationRuleForStage(s)
      expect(rule.enabled).toBe(false)
      expect(rule.mode).toBe("off")
      expect(rule.checkRests).toBe(false)
    }

    for (let s = DURATION_EVAL_START_STAGE; s < DURATION_EVAL_FULL_STAGE; s++) {
      let rule = getDurationRuleForStage(s)
      expect(rule.enabled).toBe(true)
      expect(rule.mode).toBe("long")
      expect(rule.minHeldBeats).toBe(2)
      expect(rule.checkRests).toBe(false)
    }

    for (let s of [DURATION_EVAL_FULL_STAGE, MAX_BASE_STAGE, MAX_BASE_STAGE + 2]) {
      let rule = getDurationRuleForStage(s)
      expect(rule.enabled).toBe(true)
      expect(rule.mode).toBe("full")
      expect(rule.minHeldBeats).toBe(1.5)
      expect(rule.checkRests).toBe(true)
      expect(rule.minRestBeats).toBe(1)
    }

    let rng = seededRandom(77)
    let m = generateRunMeasure({ track: "right", stage: 16, measureIndex: 0, random: rng })
    for (let rest of m.rests) {
      expect(rest.uid).toBeTruthy()
    }
  })
})

import MersenneTwister from "mersennetwister"

import {parseNote, MIDDLE_C_PITCH} from "st/music"
import {
  BEATS_PER_MEASURE,
  NOTE_RUN_TRACKS,
  NOTE_RUN_STAGES,
  MAX_BASE_STAGE,
  MAX_OVERDRIVE_BPM,
  getStageSpec,
  generateRunMeasure,
  keyboardRangeForTrack,
  stageLabel,
} from "st/note_run_levels"

describe("st.note_run_levels", function() {
  function seededRandom(seed) {
    let mt = new MersenneTwister(seed)
    return () => mt.random()
  }

  it("defines 12 base stages and escalates overdrive stages smoothly", function() {
    expect(NOTE_RUN_STAGES.length).toBe(MAX_BASE_STAGE)

    let stage2 = getStageSpec(2)
    let stage3 = getStageSpec(3)
    let stage9 = getStageSpec(9)
    let stage10 = getStageSpec(10)

    // Sawtooth tempo drops when introducing eighth notes (stage 3) and sixteenth notes (stage 10)
    expect(stage3.baseBpm).toBeLessThan(stage2.maxBpm)
    expect(stage10.baseBpm).toBeLessThan(stage9.maxBpm)

    let od1 = getStageSpec(13)
    let od2 = getStageSpec(14)
    let odHigh = getStageSpec(40)
    expect(od1.id).toBe("overdrive")
    expect(od1.overdriveLevel).toBe(1)
    expect(od2.baseBpm).toBeGreaterThan(od1.baseBpm)
    expect(odHigh.baseBpm).toBe(MAX_OVERDRIVE_BPM)
    expect(odHigh.maxBpm).toBe(MAX_OVERDRIVE_BPM)

    expect(stageLabel(1)).toBeTruthy()
    expect(stageLabel(13)).toContain("1")
  })

  it("generates valid 4/4 measures across all tracks and stages including overdrive", function() {
    let rng = seededRandom(42)

    for (let track of NOTE_RUN_TRACKS) {
      let kbRange = keyboardRangeForTrack(track)
      let kbLow = parseNote(kbRange.lower)
      let kbHigh = parseNote(kbRange.upper)

      for (let stage of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15]) {
        let prevState = {}

        for (let m = 0; m < 6; m++) {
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

    for (let stage = 1; stage <= 12; stage++) {
      for (let m = 0; m < 6; m++) {
        let measure = generateRunMeasure({
          track: "both",
          stage,
          measureIndex: m,
          startBeat: m * 4,
          prevState,
          random: rng,
        })
        prevState = measure.nextPrevState

        if (stage <= 2) {
          // Stage 1 & 2 alternate hands cleanly by measure
          let rhTurn = m % 2 === 0
          for (let note of measure.notes) {
            if (rhTurn) {
              expect(parseNote(note.note)).toBeGreaterThanOrEqual(MIDDLE_C_PITCH)
            } else {
              expect(parseNote(note.note)).toBeLessThan(MIDDLE_C_PITCH)
            }
          }
        } else {
          // Stage 3+ always includes both right-hand (>= C5) and left-hand (< C5) notes
          let hasTreble = measure.notes.some(n => parseNote(n.note) >= MIDDLE_C_PITCH)
          let hasBass = measure.notes.some(n => parseNote(n.note) < MIDDLE_C_PITCH)
          expect(hasTreble).toBe(true)
          expect(hasBass).toBe(true)
        }
      }
    }
  })

  it("progressively introduces rests, accidentals, chords, and sixteenth notes at the expected stages", function() {
    let rng = seededRandom(999)

    let collect = (stage, count = 40) => {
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

    let s1 = collect(1)
    expect(s1.rests.length).toBe(0)
    expect(s1.notes.some(n => /[#b]/.test(n.note))).toBe(false)

    let s2 = collect(2)
    expect(s2.rests.length).toBeGreaterThan(0)

    let s7 = collect(7)
    expect(s7.notes.some(n => /[#b]/.test(n.note))).toBe(true)

    let s8 = collect(8)
    let hasSimultaneous = false
    for (let i = 1; i < s8.notes.length; i++) {
      if (Math.abs(s8.notes[i].getStart() - s8.notes[i - 1].getStart()) < 1e-4) {
        hasSimultaneous = true
        break
      }
    }
    expect(hasSimultaneous).toBe(true)

    let s10 = collect(10)
    expect(s10.notes.some(n => Math.abs(n.duration - 0.25) < 1e-4)).toBe(true)
  })
})

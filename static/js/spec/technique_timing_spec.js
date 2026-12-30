import {
  TechniqueRecorder,
  fingerKey,
  splitHitsByHand,
  judgeTechnique,
  MAX_CLEAN_SPREAD_MS,
  MAX_CLEAN_SYNC_MS,
} from "st/technique_timing"
import {TECHNIQUE_EXERCISES} from "st/technique"
import {BEAT, tickDuration} from "st/rhythms"

describe("technique timing", function() {
  const BPM = 60
  const toTicks = (ms, bpm = BPM) => ms / tickDuration(bpm)

  let exerciseById = id => TECHNIQUE_EXERCISES.find(e => e.id == id)

  // Generates hits for an exercise; options can provide per-event offsets, notes, velocities
  let playExercise = (exercise, { offsetOf, noteOf, velocityOf, skip } = {}, bpm = BPM) =>
    exercise.events
      .map((event, idx) => {
        if (skip && skip(event, idx)) { return null }
        let offset = offsetOf ? offsetOf(event, idx) : 0
        if (offset == null) { return null }
        let note = noteOf ? noteOf(event, idx) : event.note
        let velocity = velocityOf ? velocityOf(event, idx) : null
        return {
          ticks: event.start + toTicks(offset, bpm),
          end: event.start + event.duration - 1,
          note,
          velocity,
        }
      })
      .filter(Boolean)

  describe("TechniqueRecorder", function() {
    it("records pitch and clamps MIDI velocity while keeping null for keyboard input", function() {
      let rec = new TechniqueRecorder()
      rec.press("C5", 0, 92)
      rec.release("C5", 10)
      rec.press("D5", 12)
      rec.release("D5", 22)
      rec.press("E5", 24, 200)

      expect(rec.hits).toEqual([
        { ticks: 0, end: 10, note: "C5", velocity: 92 },
        { ticks: 12, end: 22, note: "D5", velocity: null },
        { ticks: 24, end: Infinity, note: "E5", velocity: 127 },
      ])
    })

    it("keeps simultaneous two-hand notes as separate hits", function() {
      let rec = new TechniqueRecorder()
      rec.press("C4", 0, 74)
      rec.press("C5", 0.05, 88)
      rec.release("C4", 10)
      rec.release("C5", 11)

      expect(rec.hits.length).toBe(2)
      expect(rec.hits[0]).toEqual({ ticks: 0, end: 10, note: "C4", velocity: 74 })
      expect(rec.hits[1]).toEqual({ ticks: 0.05, end: 11, note: "C5", velocity: 88 })
    })

    it("auto-releases when the same key is pressed again without noteOff", function() {
      let rec = new TechniqueRecorder()
      rec.press("C5", 0, 80)
      rec.press("C5", 12, 84)
      expect(rec.hits).toEqual([
        { ticks: 0, end: 12, note: "C5", velocity: 80 },
        { ticks: 12, end: Infinity, note: "C5", velocity: 84 },
      ])
    })
  })

  describe("splitHitsByHand", function() {
    it("routes all hits to the single active hand on one-hand exercises", function() {
      let rh = exerciseById("rh-five-finger")
      let lh = exerciseById("lh-five-finger")
      let hits = [{ ticks: 0, note: "C4" }, { ticks: 12, note: "C5" }]

      expect(splitHitsByHand(rh, hits)).toEqual({ left: [], right: hits })
      expect(splitHitsByHand(lh, hits)).toEqual({ left: hits, right: [] })
    })

    it("splits left and right hits cleanly across the pitch boundary on grand-staff drills", function() {
      let hanon = exerciseById("hanon-1")
      let hits = [
        { ticks: 0, note: "C4" },
        { ticks: 0, note: "C5" },
        { ticks: 6, note: "B4" },
        { ticks: 6, note: "B5" },
      ]

      let split = splitHitsByHand(hanon, hits)
      expect(split.left.map(h => h.note)).toEqual(["C4", "B4"])
      expect(split.right.map(h => h.note)).toEqual(["C5", "B5"])
    })
  })

  describe("single-hand evaluation", function() {
    let rh = exerciseById("rh-five-finger")

    it("judges a clean, even run as perfect and clean with great_even tip", function() {
      let hits = playExercise(rh, { offsetOf: (_, i) => (i % 2 == 0 ? 5 : -5) })
      let judged = judgeTechnique(rh, hits, BPM)

      expect(judged.isPerfect).toBe(true)
      expect(judged.isClean).toBe(true)
      expect(judged.hitRate).toBe(1)
      expect(judged.overallSpreadMs).toBe(5)
      expect(judged.handSync).toBeNull()
      expect(judged.hasVelocity).toBe(false)
      expect(judged.velocitySource).toBe("none")
      expect(judged.fingers.map(f => f.key)).toEqual(["R1", "R2", "R3", "R4", "R5"])
      expect(judged.fingers.every(f => f.hitRate == 1 && f.velocityRatio == null)).toBe(true)
      expect(judged.tips).toEqual([{ type: "great_even" }])
    })

    it("flags wrong keys, missed notes, extra hits, and names the struggling finger", function() {
      let hits = playExercise(rh, {
        noteOf: (event, idx) => idx == 3 ? "G5" : event.note, // R4 wrong note
        skip: (_, idx) => idx == 5, // R4 missed
      })
      hits.splice(2, 0, { ticks: 1.5 * BEAT, end: 1.6 * BEAT, note: "D5", velocity: null })

      let judged = judgeTechnique(rh, hits, BPM)
      expect(judged.isPerfect).toBe(false)
      expect(judged.isClean).toBe(false)
      expect(judged.counts.wrong).toBe(1)
      expect(judged.counts.missed).toBe(1)
      expect(judged.counts.extra).toBe(1)
      expect(judged.events[3].played).toBe("G5")

      let r4 = judged.fingers.find(f => f.key == "R4")
      expect(r4.wrong).toBe(1)
      expect(r4.missed).toBe(1)
      expect(judged.tips[0]).toEqual({ type: "finger_accuracy", hand: "right", finger: 4 })
    })

    it("marks a run perfect but not clean when timing spread exceeds MAX_CLEAN_SPREAD_MS", function() {
      // Every note within ±100ms tolerance, yet bouncing ±80ms -> spread 80 > 45
      let hits = playExercise(rh, { offsetOf: (_, i) => (i % 2 == 0 ? 80 : -80) })
      let judged = judgeTechnique(rh, hits, BPM)

      expect(judged.isPerfect).toBe(true)
      expect(judged.overallSpreadMs).toBeGreaterThan(MAX_CLEAN_SPREAD_MS)
      expect(judged.isClean).toBe(false)
      expect(judged.tips.some(tip => tip.type == "finger_uneven" || tip.type == "overall_uneven")).toBe(true)
    })

    it("detects a consistently delayed finger and gives a specific timing hint", function() {
      let hits = playExercise(rh, {
        offsetOf: event => event.finger == 4 ? 55 : 0,
      })
      let judged = judgeTechnique(rh, hits, BPM)
      let r4 = judged.fingers.find(f => f.key == "R4")

      expect(r4.avgOffsetMs).toBe(55)
      expect(r4.spreadMs).toBe(0)
      expect(judged.tips).toContain(jasmine.objectContaining({
        type: "finger_late",
        hand: "right",
        finger: 4,
        ms: 55,
      }))
    })

    it("ignores count-in hits and post-end extra hits, and handles empty runs cleanly", function() {
      let clean = playExercise(rh)
      let withNoise = [
        { ticks: -3 * BEAT, end: -2.5 * BEAT, note: "C5", velocity: null },
        ...clean,
        { ticks: rh.length + 2, end: rh.length + 6, note: "C5", velocity: null },
      ]
      expect(judgeTechnique(rh, withNoise, BPM).isClean).toBe(true)

      let empty = judgeTechnique(rh, [], BPM)
      expect(empty.playedCount).toBe(0)
      expect(empty.isClean).toBe(false)
      expect(empty.tips).toEqual([{ type: "nothing_played" }])
    })
  })

  describe("two-hand matching and synchronization", function() {
    let hanon1 = exerciseById("hanon-1")

    it("matches left and right hands independently so a miss in one hand does not break the other", function() {
      let hits = playExercise(hanon1, {
        skip: event => event.hand == "left" && event.start == 6, // drop 2nd LH note
      })
      let judged = judgeTechnique(hanon1, hits, BPM)

      let rhEvents = judged.events.filter(e => e.hand == "right")
      let lhMissed = judged.events.filter(e => e.hand == "left" && e.result == "missed")

      expect(rhEvents.every(e => e.result == "right")).toBe(true)
      expect(lhMissed.length).toBe(1)
      expect(judged.fingers.map(f => f.key)).toEqual([
        "L5", "L4", "L3", "L2", "L1", "R1", "R2", "R3", "R4", "R5",
      ])
    })

    it("measures hand synchronization and flags large left/right gaps", function() {
      let tightHits = playExercise(hanon1, {
        offsetOf: event => event.hand == "right" ? 8 : -7,
      })
      let tight = judgeTechnique(hanon1, tightHits, BPM)
      expect(tight.handSync.avgGapMs).toBe(15)
      expect(tight.handSync.signedBiasMs).toBe(15)
      expect(tight.isClean).toBe(true)

      // Both hands within ±100ms tolerance individually, but 60ms apart from each other
      let splitHits = playExercise(hanon1, {
        offsetOf: event => event.hand == "right" ? 30 : -30,
      })
      let split = judgeTechnique(hanon1, splitHits, BPM)
      expect(split.isPerfect).toBe(true)
      expect(split.handSync.avgGapMs).toBe(60)
      expect(split.handSync.avgGapMs).toBeGreaterThan(MAX_CLEAN_SYNC_MS)
      expect(split.isClean).toBe(false)
      expect(split.tips[0]).toEqual({ type: "hand_sync", ms: 60 })
    })
  })

  describe("MIDI velocity balance", function() {
    let rh = exerciseById("rh-five-finger")
    let parallel = exerciseById("both-parallel")

    it("computes relative finger velocity ratios and spots a loud thumb and quiet 4th/5th finger", function() {
      let velByFinger = { 1: 108, 2: 86, 3: 84, 4: 64, 5: 82 }
      let hits = playExercise(rh, {
        velocityOf: event => velByFinger[event.finger],
      })
      let judged = judgeTechnique(rh, hits, BPM)

      expect(judged.hasVelocity).toBe(true)
      expect(judged.velocitySource).toBe("dynamic")

      let r1 = judged.fingers.find(f => f.key == "R1")
      let r4 = judged.fingers.find(f => f.key == "R4")
      expect(r1.velocityRatio).toBeGreaterThanOrEqual(118)
      expect(r4.velocityRatio).toBeLessThanOrEqual(82)
      expect(judged.tips.length).toBe(2)
      expect(judged.tips[0].type).toBe("thumb_loud")
      expect(judged.tips[1].type).toBe("weak_finger_quiet")
    })

    it("does not fabricate velocity balance when MIDI velocity is fixed", function() {
      let hits = playExercise(rh, { velocityOf: () => 100 })
      let judged = judgeTechnique(rh, hits, BPM)

      expect(judged.hasVelocity).toBe(false)
      expect(judged.velocitySource).toBe("fixed")
      expect(judged.fingers.every(f => f.velocityRatio == null && f.avgVelocity == null)).toBe(true)
    })

    it("computes velocity ratios per hand and detects left/right hand volume imbalance", function() {
      let hits = playExercise(parallel, {
        velocityOf: (event, idx) => (event.hand == "right" ? 96 : 64) + (idx % 2),
      })
      let judged = judgeTechnique(parallel, hits, BPM)

      expect(judged.hasVelocity).toBe(true)
      expect(judged.handMedians.right).toBeGreaterThan(90)
      expect(judged.handMedians.left).toBeLessThan(70)
      // Within each hand, fingers are balanced (~100%)
      expect(judged.fingers.every(f => f.velocityRatio >= 98 && f.velocityRatio <= 102)).toBe(true)
      expect(judged.tips).toContain(jasmine.objectContaining({
        type: "hand_balance",
        louderHand: "right",
        quieterHand: "left",
      }))
    })

    it("never returns more than two tips even when multiple issues occur", function() {
      let hits = playExercise(parallel, {
        offsetOf: event => event.hand == "right" ? 35 : -35,
        velocityOf: event => event.finger == 1 ? 115 : event.finger == 4 ? 55 : 85,
        skip: (_, idx) => idx == 3,
      })
      let judged = judgeTechnique(parallel, hits, BPM)
      expect(judged.tips.length).toBeLessThanOrEqual(2)
      expect(judged.tips.length).toBeGreaterThan(0)
    })
  })

  it("formats finger keys consistently", function() {
    expect(fingerKey("left", 5)).toBe("L5")
    expect(fingerKey("right", 1)).toBe("R1")
  })
})

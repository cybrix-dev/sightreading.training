// Infinite scrolling stream, RAF beat clock, metronome, and live evaluation
// controller for Note Run (/run).

import {SongNoteList} from "st/song_note_list"
import {MIDDLE_C_PITCH} from "st/music"
import {SampleOutput} from "st/sample_output"
import {
  COUNT_IN_GRACE_BEATS,
  PlayAlongRecorder,
  evaluateLiveHit,
  collectNewlyMissedNotes,
  getMatchWindowBeats,
  resolveLatencyChannel,
} from "st/play_along_timing"
import {computeCountInDisplay} from "st/play_along_tracks"
import {loadLatency} from "st/rhythm_latency"
import {
  BEATS_PER_MEASURE,
  generateRunMeasure,
  getStageSpec,
  getDurationRuleForStage,
} from "st/note_run_levels"
import {NoteRunEngine} from "st/note_run_engine"
import {t} from "st/i18n"

export const LOOKAHEAD_MEASURES = 3 // at least, see lookaheadFor
export const RETAIN_BEHIND_MEASURES = 3

// How many measures have to be there to fill what's right of the playhead, both in pixels
export function lookaheadFor(width, pixelsPerBeat) {
  let visible = Math.ceil(width / (pixelsPerBeat * BEATS_PER_MEASURE))
  // the next one is always there
  return Math.max(LOOKAHEAD_MEASURES, visible - 1)
}

const MAX_FRAME_DT_SEC = 0.1

export default class NoteRunStream {
  constructor(callbacks = {}) {
    this.onBeat = callbacks.onBeat || (() => {})
    this.onStreamChange = callbacks.onStreamChange || (() => {})
    this.onLiveResults = callbacks.onLiveResults || (() => {})
    this.onLiveRestResults = callbacks.onLiveRestResults || (() => {})
    this.onExtraHits = callbacks.onExtraHits || (() => {})
    this.onEngineUpdate = callbacks.onEngineUpdate || (() => {})
    this.onCountIn = callbacks.onCountIn || (() => {})
    this.onGameOver = callbacks.onGameOver || (() => {})

    this.engine = new NoteRunEngine()
    this.running = false
    this.rafId = null
    this.lastFrameTime = 0

    this.currentBeat = 0
    this.countInTargetBeat = null
    this.lastCountInNum = null
    this.lastMetronomeBeat = null
    this.currentBpm = 60
    this.currentMeasureIndex = 0

    this.lookahead = LOOKAHEAD_MEASURES
    this.measures = []
    this.nextMeasureIndex = 0
    this.prevGeneratorState = {}
    this.scheduledBpmByMeasure = new Map()
    this.measureMarkers = {}
    this.extraByMeasure = new Map()
    this.extraHits = []
    this.nextExtraHitId = 1

    this.song = new SongNoteList()
    this.rests = []
    this.liveNoteResults = {}
    this.liveRestResults = {}
    this.checkedRestKeys = new Set()
    this.activeTrackedNotes = new Map()
    this.recorder = null

    this.metronomeEnabled = true
    this.metronomeVolume = 70
    this.countInEnabled = true
    this.midiOutput = null
    this.fallbackMetronome = null
  }

  configure({
    midiOutput = this.midiOutput,
    metronomeEnabled = this.metronomeEnabled,
    metronomeVolume = this.metronomeVolume,
    countInEnabled = this.countInEnabled,
  } = {}) {
    this.midiOutput = midiOutput
    this.metronomeEnabled = Boolean(metronomeEnabled)
    this.metronomeVolume = Math.min(100, Math.max(0, Number(metronomeVolume) || 0))
    this.countInEnabled = Boolean(countInEnabled)
  }

  getMetronome(allowFallback = false) {
    if (this.midiOutput && typeof this.midiOutput.getMetronome === "function") {
      return this.midiOutput.getMetronome()
    }
    if (allowFallback) {
      if (!this.fallbackMetronome) {
        this.fallbackMetronome = SampleOutput.getInstance().getMetronome()
      }
      return this.fallbackMetronome
    }
    return this.fallbackMetronome
  }

  // Prepares an idle preview buffer of upcoming measures for the chosen track/mode/startStage.
  prepare({ track = "right", mode = "adaptive", startStage = 1, initialRecord = null } = {}) {
    this.cancelLoop()
    this.running = false

    this.engine.reset({ track, mode, startStage, initialRecord })
    this.currentBpm = this.engine.bpm
    this.currentBeat = 0
    this.currentMeasureIndex = 0
    this.countInTargetBeat = null
    this.lastCountInNum = null
    this.lastMetronomeBeat = null

    this.measures = []
    this.nextMeasureIndex = 0
    this.prevGeneratorState = {}
    this.scheduledBpmByMeasure = new Map()
    this.measureMarkers = {}
    this.extraByMeasure = new Map()
    this.extraHits = []
    this.liveNoteResults = {}
    this.liveRestResults = {}
    this.checkedRestKeys = new Set()
    this.activeTrackedNotes = new Map()
    this.recorder = null

    this.ensureLookahead(0)
    this.rebuildStreamSnapshot()
    this.onCountIn(null)
    this.onLiveResults({})
    this.onLiveRestResults({})
    this.onExtraHits([])
    this.emitEngineUpdate()
    this.onBeat(0, { countInTargetBeat: null })
  }

  emitEngineUpdate() {
    let snapshot = {
      ...this.engine.getSnapshot(),
      liveBpm: this.currentBpm,
    }
    this.onEngineUpdate(snapshot)
    return snapshot
  }

  // Starts a new run. If reusePreview is true and the preview matches, keeps the visible measures.
  start({
    track = this.engine.track,
    mode = this.engine.mode,
    startStage = this.engine.startStage,
    initialRecord = this.engine.initialRecord,
    reusePreview = false,
  } = {}) {
    let canReuse =
      reusePreview &&
      this.engine.status === "idle" &&
      this.measures.length > 0 &&
      this.engine.track === track &&
      this.engine.mode === mode &&
      this.engine.startStage === startStage

    if (!canReuse) {
      this.prepare({ track, mode, startStage, initialRecord })
    } else {
      this.engine.initialRecord = initialRecord || this.engine.initialRecord
    }

    // Warm up fallback metronome inside user gesture when no external MIDI output is selected
    if (this.metronomeEnabled || this.countInEnabled) {
      this.getMetronome(true)
    }

    this.engine.start()
    this.currentBpm = this.engine.bpm
    this.stampMeasurePlayedBpm(0)

    let latencyMs = loadLatency(resolveLatencyChannel(this.midiOutput)) || 0
    this.recorder = new PlayAlongRecorder({
      startBeat: 0,
      bpm: this.currentBpm,
      latencyMs,
    })

    this.liveNoteResults = {}
    this.liveRestResults = {}
    this.checkedRestKeys = new Set()
    this.activeTrackedNotes = new Map()
    this.extraByMeasure = new Map()
    this.extraHits = []
    this.lastCountInNum = null
    this.lastMetronomeBeat = null

    if (this.countInEnabled) {
      this.countInTargetBeat = 0
      this.currentBeat = -BEATS_PER_MEASURE
      this.fireCountInIfNeeded(this.currentBeat)
    } else {
      this.countInTargetBeat = null
      this.currentBeat = 0
      this.lastMetronomeBeat = -1
      this.onCountIn(null)
    }

    this.running = true
    this.lastFrameTime = performance.now()
    this.onLiveResults({})
    this.onLiveRestResults({})
    this.onExtraHits([])
    this.emitEngineUpdate()
    this.onBeat(this.currentBeat, { countInTargetBeat: this.countInTargetBeat })
    this.scheduleNextFrame()
  }

  stop() {
    this.cancelLoop()
    this.running = false
    this.countInTargetBeat = null
    this.lastCountInNum = null
    this.onCountIn(null)
    this.engine.stop()
    return this.emitEngineUpdate()
  }

  destroy() {
    this.cancelLoop()
    this.running = false
  }

  cancelLoop() {
    if (this.rafId != null) {
      window.cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
  }

  scheduleNextFrame() {
    this.cancelLoop()
    this.rafId = window.requestAnimationFrame(now => this.tick(now))
  }

  tick(now) {
    this.rafId = null
    if (!this.running) {
      return
    }

    let rawDt = (now - this.lastFrameTime) / 1000
    this.lastFrameTime = now
    let dt = Math.min(MAX_FRAME_DT_SEC, Math.max(0, rawDt))

    if (dt > 0) {
      this.advance(dt, now)
    }

    if (this.running) {
      this.scheduleNextFrame()
    }
  }

  isCountingIn() {
    return this.countInTargetBeat != null && this.currentBeat < this.countInTargetBeat
  }

  advance(dtSec, nowMs = performance.now()) {
    let prevBeat = this.currentBeat
    this.currentBeat += (this.currentBpm * dtSec) / 60

    if (this.countInTargetBeat != null && this.currentBeat >= this.countInTargetBeat) {
      this.countInTargetBeat = null
      this.lastCountInNum = null
      this.lastMetronomeBeat = -1
      this.onCountIn(null)
    }

    let countingIn = this.isCountingIn()

    if (countingIn) {
      this.fireCountInIfNeeded(this.currentBeat)
      this.onBeat(this.currentBeat, { countInTargetBeat: this.countInTargetBeat })
      return
    }

    // Check measure boundary crossings to apply scheduled BPM transitions smoothly
    let bpmChangedAtBarline = false
    let newMeasureIndex = Math.max(0, Math.floor(this.currentBeat / BEATS_PER_MEASURE))
    if (newMeasureIndex > this.currentMeasureIndex) {
      for (let m = this.currentMeasureIndex + 1; m <= newMeasureIndex; m++) {
        if (this.scheduledBpmByMeasure.has(m)) {
          let nextBpm = this.scheduledBpmByMeasure.get(m)
          this.scheduledBpmByMeasure.delete(m)
          this.setActiveBpm(nextBpm)
          bpmChangedAtBarline = true
        }
        this.stampMeasurePlayedBpm(m)
      }
      this.currentMeasureIndex = newMeasureIndex
    }

    // Metronome clicks on beat crossings
    this.fireMetronomeIfNeeded(prevBeat, this.currentBeat)

    if (this.recorder) {
      this.recorder.advanceBeat(this.currentBeat)
    }

    // Live missed-note detection
    let newlyMissed = collectNewlyMissedNotes(
      this.song,
      this.liveNoteResults,
      this.currentBeat,
      this.currentBpm
    )

    if (newlyMissed.length) {
      let nextLive = { ...this.liveNoteResults }
      let gameOver = false
      let anyUpdate = false

      for (let note of newlyMissed) {
        nextLive[note.uid] = { result: "missed" }
        let mIdx = Math.max(0, Math.floor(note.getStart() / BEATS_PER_MEASURE))
        let outcome = this.engine.recordNoteOutcome("missed", { nowMs, measureIndex: mIdx })
        anyUpdate = true
        if (outcome.adaptation) {
          this.applyAdaptation(outcome.adaptation)
        }
        if (outcome.gameOver) {
          gameOver = true
          break
        }
      }

      this.liveNoteResults = nextLive
      this.onLiveResults(nextLive)

      if (gameOver) {
        this.handleGameOver()
        return
      }
      if (anyUpdate) {
        this.emitEngineUpdate()
      }
    }

    // Finalize completed measures once their late-hit window has passed
    let graceBeats = getMatchWindowBeats(this.currentBpm)
    let engineChanged = bpmChangedAtBarline

    this.cleanupCompletedTrackedNotes()
    if (this.checkRingingRests()) {
      engineChanged = true
    }

    for (let measure of this.measures) {
      if (measure.finalized) {
        continue
      }
      if (this.currentBeat >= measure.endBeat + graceBeats) {
        measure.finalized = true
        let summary = this.summarizeMeasure(measure)
        let { adaptation } = this.engine.completeMeasure(summary)
        engineChanged = true
        if (adaptation) {
          this.applyAdaptation(adaptation)
        }
      }
    }

    // Extend lookahead & prune far-behind measures
    let changedBuffer = this.ensureLookahead(this.currentMeasureIndex)
    if (this.pruneOldMeasures()) {
      changedBuffer = true
    }

    if (changedBuffer) {
      this.rebuildStreamSnapshot()
    }

    if (engineChanged) {
      this.emitEngineUpdate()
    }

    this.onBeat(this.currentBeat, { countInTargetBeat: null })
  }

  setActiveBpm(bpm) {
    if (!Number.isFinite(bpm) || bpm <= 0) {
      return
    }
    this.currentBpm = bpm
    if (this.recorder) {
      this.recorder.setBpm(bpm)
    }
  }

  applyAdaptation(adaptation) {
    if (!adaptation) {
      return
    }

    if (adaptation.type === "stage_up" || adaptation.type === "stage_down") {
      // New complexity stage begins on the very next newly generated measure
      let targetMeasure = this.nextMeasureIndex
      this.scheduledBpmByMeasure.set(targetMeasure, adaptation.bpm)
      this.measureMarkers[targetMeasure] = {
        label: t("note_run.marker_stage", { stage: adaptation.stage, bpm: adaptation.bpm }),
        tone: adaptation.type === "stage_up" ? "up" : "down",
      }
      // Ensure the marked measure is generated promptly so it scrolls into view
      this.appendMeasure(adaptation.stage, adaptation.bpm)
      this.rebuildStreamSnapshot()
      return
    }

    if (adaptation.type === "speed_up" || adaptation.type === "slow_down") {
      let targetMeasure = Math.max(this.currentMeasureIndex + 1, 0)
      this.scheduledBpmByMeasure.set(targetMeasure, adaptation.bpm)
      if (!this.measureMarkers[targetMeasure]) {
        this.measureMarkers[targetMeasure] = {
          label: adaptation.type === "speed_up"
            ? t("note_run.marker_bpm_up", { bpm: adaptation.bpm })
            : t("note_run.marker_bpm_down", { bpm: adaptation.bpm }),
          tone: adaptation.type === "speed_up" ? "up" : "down",
        }
        this.rebuildStreamSnapshot()
      }
    }
  }

  stampMeasurePlayedBpm(measureIndex) {
    let measure = this.measures.find(m => m.measureIndex === measureIndex)
    if (measure && measure.playedBpm == null) {
      measure.playedBpm = this.currentBpm
    }
  }

  summarizeMeasure(measure) {
    let counts = {
      measureIndex: measure.measureIndex,
      stage: measure.stage,
      bpm: measure.playedBpm || this.currentBpm,
      totalNotes: measure.notes.length,
      right: 0,
      early: 0,
      late: 0,
      wrong: 0,
      missed: 0,
      extra: this.extraByMeasure.get(measure.measureIndex) || 0,
      short: 0,
      shortRight: 0,
      ringing: 0,
    }

    for (let note of measure.notes) {
      let entry = this.liveNoteResults[note.uid]
      let res = entry ? entry.result : "missed"
      if (res in counts) {
        counts[res] += 1
      }
      if (entry && entry.isShort) {
        counts.short += 1
        if (res === "right") {
          counts.shortRight += 1
        }
      }
    }

    for (let rest of measure.rests || []) {
      if (rest.uid && this.liveRestResults[rest.uid]?.isRinging) {
        counts.ringing += 1
      }
    }

    return counts
  }

  fireCountInIfNeeded(beat) {
    let num = computeCountInDisplay(beat, this.countInTargetBeat, BEATS_PER_MEASURE)
    if (num !== this.lastCountInNum) {
      this.lastCountInNum = num
      this.onCountIn(num)
      let vol = this.metronomeVolume / 100
      let metronome = this.getMetronome(true)
      if (metronome && vol > 0) {
        if (num === 1) {
          metronome.tick(vol)
        } else {
          metronome.tock(vol)
        }
      }
    }
  }

  fireMetronomeIfNeeded(prevBeat, nextBeat) {
    if (!this.metronomeEnabled || this.metronomeVolume <= 0) {
      return
    }
    let beatInt = Math.floor(nextBeat)
    if (beatInt < 0) {
      return
    }
    let crossed = this.lastMetronomeBeat == null
      ? Math.floor(prevBeat) < beatInt
      : beatInt > this.lastMetronomeBeat

    if (!crossed) {
      return
    }

    this.lastMetronomeBeat = beatInt
    let metronome = this.getMetronome(true)
    if (!metronome) {
      return
    }
    let vol = this.metronomeVolume / 100
    if (beatInt % BEATS_PER_MEASURE === 0) {
      metronome.tick(vol)
    } else {
      metronome.tock(vol)
    }
  }

  appendMeasure(stage = this.engine.stage, bpmTarget = this.engine.bpm) {
    let measureIndex = this.nextMeasureIndex++
    let startBeat = measureIndex * BEATS_PER_MEASURE
    let generated = generateRunMeasure({
      track: this.engine.track,
      stage,
      measureIndex,
      startBeat,
      bpmTarget,
      prevState: this.prevGeneratorState,
    })
    this.prevGeneratorState = generated.nextPrevState
    this.measures.push({
      ...generated,
      finalized: false,
    })
  }

  // The level adapts later with more measures ahead, so there are only as many as needed
  setLookahead(lookahead) {
    if (lookahead == this.lookahead) { return }
    this.lookahead = lookahead

    let isVisible = this.running || this.engine.status == "idle"
    if (isVisible && this.ensureLookahead(this.currentMeasureIndex)) {
      this.rebuildStreamSnapshot()
    }
  }

  ensureLookahead(anchorMeasureIndex) {
    let targetEnd = anchorMeasureIndex + this.lookahead + 1
    let appended = false
    while (this.nextMeasureIndex <= targetEnd) {
      let spec = getStageSpec(this.engine.stage)
      this.appendMeasure(this.engine.stage, Math.max(spec.baseBpm, this.engine.bpm))
      appended = true
    }
    return appended
  }

  pruneOldMeasures() {
    let cutoffBeat = this.currentBeat - RETAIN_BEHIND_MEASURES * BEATS_PER_MEASURE
    let pruned = false

    while (
      this.measures.length > 0 &&
      this.measures[0].finalized &&
      this.measures[0].endBeat < cutoffBeat
    ) {
      let old = this.measures.shift()
      pruned = true
      this.extraByMeasure.delete(old.measureIndex)
      this.scheduledBpmByMeasure.delete(old.measureIndex)
      delete this.measureMarkers[old.measureIndex]
      for (let note of old.notes) {
        delete this.liveNoteResults[note.uid]
        this.activeTrackedNotes.delete(note.uid)
      }
      let restPruned = false
      for (let rest of old.rests || []) {
        if (rest.uid) {
          this.checkedRestKeys.delete(rest.uid)
          if (rest.uid in this.liveRestResults) {
            delete this.liveRestResults[rest.uid]
            restPruned = true
          }
        }
      }
      if (restPruned) {
        this.onLiveRestResults({ ...this.liveRestResults })
      }
      if (this.recorder && this.recorder.hits.length > 64) {
        this.recorder.hits = this.recorder.hits.filter(
          h => h.endBeat === Infinity || h.endBeat >= cutoffBeat
        )
      }
      if (this.extraHits.length) {
        let filtered = this.extraHits.filter(h => h.measureIndex > old.measureIndex)
        if (filtered.length !== this.extraHits.length) {
          this.extraHits = filtered
          this.onExtraHits(this.extraHits)
        }
      }
    }

    return pruned
  }

  rebuildStreamSnapshot() {
    let song = new SongNoteList()
    song.metadata = {
      beatsPerMeasure: BEATS_PER_MEASURE,
      keySignature: 0,
    }
    let rests = []

    for (let measure of this.measures) {
      for (let note of measure.notes) {
        song.push(note)
      }
      for (let rest of measure.rests) {
        rests.push(rest)
      }
    }

    this.song = song
    this.rests = rests
    this.onStreamChange({
      song,
      rests,
      measureMarkers: { ...this.measureMarkers },
    })
  }

  pressNote(note, nowMs = performance.now()) {
    if (!this.running || !this.recorder) {
      return { matchedNote: null }
    }

    let inCountInGrace =
      this.isCountingIn() &&
      this.countInTargetBeat - this.currentBeat <= COUNT_IN_GRACE_BEATS

    if (this.isCountingIn() && !inCountInGrace) {
      return { matchedNote: null }
    }

    let hit = this.recorder.press(note, this.currentBeat)
    if (!hit) {
      return { matchedNote: null }
    }

    // In case the same pitch was re-pressed without an explicit release event
    this.checkReleasedNoteDurations()

    let liveMatch = evaluateLiveHit(this.song, this.liveNoteResults, hit, this.currentBpm)
    let matchedNote = null
    let outcome

    if (liveMatch) {
      let nextLive = {
        ...this.liveNoteResults,
        [liveMatch.note.uid]: liveMatch.entry,
      }
      this.liveNoteResults = nextLive
      this.onLiveResults(nextLive)

      let mIdx = Math.max(0, Math.floor(liveMatch.note.getStart() / BEATS_PER_MEASURE))
      outcome = this.engine.recordNoteOutcome(liveMatch.entry.result, { nowMs, measureIndex: mIdx })
      if (liveMatch.entry.result !== "wrong") {
        matchedNote = liveMatch.note
        let measure = this.measures.find(m => m.measureIndex === mIdx)
        let rule = getDurationRuleForStage(measure ? measure.stage : this.engine.stage)
        if (rule.enabled && liveMatch.note.duration >= rule.minHeldBeats) {
          this.activeTrackedNotes.set(liveMatch.note.uid, {
            note: liveMatch.note,
            hit,
            measureIndex: mIdx,
            rule,
            originalResult: liveMatch.entry.result,
          })
        }
      }
    } else {
      let mIdx = Math.max(0, Math.floor(Math.max(0, hit.startBeat) / BEATS_PER_MEASURE))
      this.extraByMeasure.set(mIdx, (this.extraByMeasure.get(mIdx) || 0) + 1)
      this.extraHits = this.extraHits.concat({
        id: this.nextExtraHitId++,
        beat: Math.max(0, hit.startBeat),
        note: hit.note,
        measureIndex: mIdx,
      })
      this.onExtraHits(this.extraHits)
      outcome = this.engine.recordNoteOutcome("extra", { nowMs, measureIndex: mIdx })
    }

    if (outcome?.adaptation) {
      this.applyAdaptation(outcome.adaptation)
    }

    if (outcome?.gameOver) {
      this.handleGameOver()
      return { matchedNote }
    }

    this.emitEngineUpdate()
    return { matchedNote }
  }

  releaseNote(note) {
    if (!this.running || !this.recorder) {
      return
    }
    this.recorder.release(note, this.currentBeat)
    if (this.checkReleasedNoteDurations()) {
      this.emitEngineUpdate()
    }
  }

  checkReleasedNoteDurations() {
    if (!this.activeTrackedNotes.size) {
      return false
    }
    let changed = false
    let nextLive = null

    for (let [uid, tracked] of this.activeTrackedNotes.entries()) {
      if (tracked.hit.endBeat === Infinity) {
        continue
      }
      this.activeTrackedNotes.delete(uid)

      let requiredStop =
        Math.min(tracked.note.getStop(), tracked.hit.startBeat + tracked.note.duration) -
        tracked.rule.releaseMarginBeats

      if (tracked.hit.endBeat < requiredStop - 1e-6) {
        let existing = this.liveNoteResults[uid]
        if (existing && !existing.isShort) {
          if (!nextLive) {
            nextLive = { ...this.liveNoteResults }
          }
          nextLive[uid] = {
            ...existing,
            isShort: true,
            shortPenalized: true,
          }
          this.engine.recordDurationIssue("short", {
            originalResult: tracked.originalResult,
          })
          changed = true
        }
      }
    }

    if (nextLive) {
      this.liveNoteResults = nextLive
      this.onLiveResults(nextLive)
    }
    return changed
  }

  cleanupCompletedTrackedNotes() {
    if (!this.activeTrackedNotes.size) {
      return
    }
    for (let [uid, tracked] of this.activeTrackedNotes.entries()) {
      if (tracked.hit.endBeat === Infinity && this.currentBeat >= tracked.note.getStop()) {
        this.activeTrackedNotes.delete(uid)
      }
    }
  }

  checkRingingRests() {
    if (!this.recorder || !this.recorder.hits.length) {
      return false
    }
    let changed = false
    let nextRestResults = null
    let isBoth = this.engine.track === "both"

    for (let measure of this.measures) {
      if (measure.finalized || !measure.rests || !measure.rests.length) {
        continue
      }
      let rule = getDurationRuleForStage(measure.stage)
      if (!rule.checkRests) {
        continue
      }

      for (let rest of measure.rests) {
        if (!rest.uid || rest.duration < rule.minRestBeats) {
          continue
        }
        if (this.checkedRestKeys.has(rest.uid)) {
          continue
        }
        let checkBeat = rest.start + rule.maxRingingBeats
        if (this.currentBeat < checkBeat) {
          continue
        }

        this.checkedRestKeys.add(rest.uid)
        let isRinging = this.recorder.hits.some(hit => {
          if (hit.startBeat >= rest.start - 0.05) {
            return false
          }
          if (hit.endBeat <= checkBeat) {
            return false
          }
          if (isBoth) {
            if (rest.staff === "treble" && hit.pitch < MIDDLE_C_PITCH) {
              return false
            }
            if (rest.staff === "bass" && hit.pitch >= MIDDLE_C_PITCH) {
              return false
            }
          }
          return true
        })

        if (isRinging) {
          if (!nextRestResults) {
            nextRestResults = { ...this.liveRestResults }
          }
          nextRestResults[rest.uid] = { isRinging: true }
          this.engine.recordDurationIssue("ringing")
          changed = true
        }
      }
    }

    if (nextRestResults) {
      this.liveRestResults = nextRestResults
      this.onLiveRestResults(nextRestResults)
    }
    return changed
  }

  handleGameOver() {
    this.cancelLoop()
    this.running = false
    this.countInTargetBeat = null
    this.lastCountInNum = null
    this.onCountIn(null)
    let snapshot = this.emitEngineUpdate()
    this.onGameOver(snapshot)
  }
}

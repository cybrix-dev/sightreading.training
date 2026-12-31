// Adaptive difficulty, lives/sudden-death state machine, and combo scoring
// for Note Run (/run). Pure, deterministic, and UI-independent.

import {getStageSpec, getDurationRuleForStage, MAX_OVERDRIVE_BPM} from "st/note_run_levels"
import {FAILURE_MODES, emptyRecord} from "st/note_run_storage"

export {FAILURE_MODES}

export const DEFAULT_ARCADE_LIVES = 3
export const LIFE_LOSS_GRACE_MS = 350
export const MIN_ADAPTIVE_BPM = 40
export const ADAPTIVE_BPM_DROP = 6
export const STAGE_CHANGE_COOLDOWN_MEASURES = 2
export const MEASURES_PER_STEP_UP = 2
export const UP_ACCURACY_THRESHOLD = 0.85
export const DOWN_ACCURACY_THRESHOLD = 0.65
export const EMERGENCY_ERROR_BURST = 3
export const PEAK_STAGE_HOLD_MEASURES = 4
export const PEAK_STAGE_HOLD_ACCURACY = 0.75
export const PEAK_STAGE_HOLD_MAX_EXTRA = 2

export function comboMultiplierForStreak(streak) {
  if (streak >= 24) return 4
  if (streak >= 12) return 3
  if (streak >= 5) return 2
  return 1
}

export function stageMultiplierForStage(stage) {
  return 1 + Math.max(0, stage - 1) * 0.25
}

export class NoteRunEngine {
  constructor({
    track = "right",
    mode = "adaptive",
    startStage = 1,
    initialRecord = null,
  } = {}) {
    this.track = track
    this.mode = FAILURE_MODES.includes(mode) ? mode : "adaptive"
    this.startStage = Math.max(1, Math.floor(Number(startStage) || 1))
    this.initialRecord = initialRecord ? { ...emptyRecord(), ...initialRecord } : emptyRecord()

    this.reset()
  }

  reset({ track = this.track, mode = this.mode, startStage = this.startStage, initialRecord = this.initialRecord } = {}) {
    this.track = track
    this.mode = FAILURE_MODES.includes(mode) ? mode : "adaptive"
    this.startStage = Math.max(1, Math.floor(Number(startStage) || 1))
    this.initialRecord = initialRecord ? { ...emptyRecord(), ...initialRecord } : emptyRecord()

    let spec = getStageSpec(this.startStage)
    this.stage = spec.stage
    this.bpm = spec.baseBpm
    this.peakStage = 0
    this.peakBpm = 0

    this.status = "idle"
    this.maxLives = this.mode === "lives" ? DEFAULT_ARCADE_LIVES : this.mode === "sudden_death" ? 1 : null
    this.lives = this.maxLives != null ? this.maxLives : Infinity
    this.lastLifeLossTimeMs = -Infinity

    this.score = 0
    this.streak = 0
    this.maxStreak = 0
    this.counts = {
      right: 0,
      early: 0,
      late: 0,
      wrong: 0,
      missed: 0,
      extra: 0,
      short: 0,
      shortRight: 0,
      ringing: 0,
    }

    this.measuresCompleted = 0
    this.cleanMeasures = 0
    this.cleanSteps = 0
    this.struggleStreak = 0
    this.consecutiveErrors = 0
    this.stageCooldown = 0
    this.recentMeasures = []
    this.holdWindow = []

    this.trend = null
    this.lastAdaptation = null
    this.newBestStage = false
    this.newBestScore = false
  }

  start() {
    this.reset()
    this.status = "running"
    return this.getSnapshot()
  }

  stop() {
    if (this.status === "running") {
      this.status = "stopped"
    }
    return this.getSnapshot()
  }

  get hitsCount() {
    return this.counts.right + this.counts.early + this.counts.late
  }

  get missesCount() {
    return this.counts.wrong + this.counts.missed
  }

  get totalExpectedJudged() {
    return this.hitsCount + this.missesCount
  }

  get accuracy() {
    let total = this.totalExpectedJudged
    if (total <= 0) {
      return null
    }
    let effective = Math.max(
      0,
      this.counts.right -
        0.5 * this.counts.shortRight +
        0.5 * (this.counts.early + this.counts.late) -
        0.5 * this.counts.ringing
    )
    return Math.round((effective / total) * 100)
  }

  getComboMultiplier() {
    return comboMultiplierForStreak(this.streak)
  }

  getStageMultiplier() {
    return stageMultiplierForStage(this.stage)
  }

  setInitialRecord(record) {
    this.initialRecord = record ? { ...emptyRecord(), ...record } : emptyRecord()
    this.newBestStage = false
    this.newBestScore = false
    this.refreshRecordFlags()
    return this.getSnapshot()
  }

  refreshRecordFlags() {
    if (this.peakStage > this.initialRecord.bestStage) {
      this.newBestStage = true
    }
    if (this.hitsCount > 0 && this.score > this.initialRecord.bestScore && this.score > 0) {
      this.newBestScore = true
    }
  }

  // Record a live note outcome: "right" | "early" | "late" | "wrong" | "missed" | "extra"
  recordNoteOutcome(result, { nowMs = 0, measureIndex = null } = {}) {
    if (this.status !== "running") {
      return { pointsAwarded: 0, lifeLost: false, gameOver: false, adaptation: null }
    }

    if (!(result in this.counts)) {
      return { pointsAwarded: 0, lifeLost: false, gameOver: false, adaptation: null }
    }

    this.counts[result] += 1

    let pointsAwarded = 0
    let lifeLost = false
    let gameOver = false
    let adaptation = null

    if (result === "right") {
      this.streak += 1
      if (this.streak > this.maxStreak) {
        this.maxStreak = this.streak
      }
      this.consecutiveErrors = 0
      pointsAwarded = Math.round(10 * this.getStageMultiplier() * this.getComboMultiplier())
      this.score += pointsAwarded
    } else if (result === "early" || result === "late") {
      this.streak = 0
      this.consecutiveErrors = 0
      pointsAwarded = Math.round(5 * this.getStageMultiplier())
      this.score += pointsAwarded
    } else {
      // "wrong" | "missed" | "extra"
      this.streak = 0
      this.consecutiveErrors += 1

      if (this.mode === "lives" || this.mode === "sudden_death") {
        let withinGrace = nowMs - this.lastLifeLossTimeMs < LIFE_LOSS_GRACE_MS
        if (!withinGrace) {
          this.lives = Math.max(0, this.lives - 1)
          this.lastLifeLossTimeMs = nowMs
          lifeLost = true
          if (this.lives <= 0) {
            this.status = "gameover"
            gameOver = true
          }
        }
      } else if (this.mode === "adaptive" && this.consecutiveErrors >= EMERGENCY_ERROR_BURST) {
        // Emergency tempo brake mid-measure on repeated errors
        this.consecutiveErrors = 0
        this.cleanSteps = 0
        this.holdWindow = []
        let spec = getStageSpec(this.stage)
        let floorBpm = Math.max(MIN_ADAPTIVE_BPM, spec.baseBpm - 8)
        if (this.bpm > floorBpm) {
          this.bpm = Math.max(floorBpm, this.bpm - ADAPTIVE_BPM_DROP)
          this.trend = "slow_down"
          adaptation = {
            type: "slow_down",
            stage: this.stage,
            bpm: this.bpm,
            measureIndex,
          }
          this.lastAdaptation = adaptation
        }
      }
    }

    this.refreshRecordFlags()

    return {
      pointsAwarded,
      lifeLost,
      gameOver,
      adaptation,
    }
  }

  // Record a duration/articulation issue ("short" released long note or "ringing" into a rest).
  // Treated like slightly off timing (early/late): resets streak and trims measure accuracy,
  // but never costs a life in 3-Lives or Sudden-Death mode.
  recordDurationIssue(kind, { originalResult = null } = {}) {
    if (this.status !== "running") {
      return
    }
    if (kind === "short") {
      this.counts.short += 1
      this.streak = 0
      if (originalResult === "right") {
        this.counts.shortRight += 1
        this.score = Math.max(0, this.score - Math.round(5 * this.getStageMultiplier()))
      }
    } else if (kind === "ringing") {
      this.counts.ringing += 1
      this.streak = 0
    }
    this.refreshRecordFlags()
  }

  // Evaluate a completed measure to update clean-measure bonus, sustained peak, tempo, and stage.
  completeMeasure({
    measureIndex = this.measuresCompleted,
    totalNotes = 0,
    right = 0,
    early = 0,
    late = 0,
    wrong = 0,
    missed = 0,
    extra = 0,
    short = 0,
    shortRight = 0,
    ringing = 0,
    stage = this.stage,
    bpm = this.bpm,
  } = {}) {
    if (this.status !== "running") {
      return { cleanBonus: 0, adaptation: null, snapshot: this.getSnapshot() }
    }

    let measureStage = Math.max(1, Math.floor(Number(stage) || this.stage))
    let measureBpm = Math.max(1, Math.round(Number(bpm) || this.bpm))

    let effectiveHits = Math.max(
      0,
      right - 0.5 * shortRight + 0.5 * (early + late) - 0.5 * ringing
    )
    let accuracy = totalNotes > 0
      ? effectiveHits / totalNotes
      : (extra === 0 && ringing === 0 ? 1 : 0)
    let isClean =
      totalNotes > 0 &&
      right === totalNotes &&
      extra === 0 &&
      short === 0 &&
      ringing === 0

    let cleanBonus = 0
    if (isClean) {
      this.cleanMeasures += 1
      cleanBonus = Math.round(25 * measureStage)
      this.score += cleanBonus
    }

    // A stage (and tempo) only counts toward peakStage/peakBpm after being
    // solidly held for PEAK_STAGE_HOLD_MEASURES consecutive measures.
    let heldMeasure =
      totalNotes > 0 &&
      accuracy >= PEAK_STAGE_HOLD_ACCURACY &&
      extra <= PEAK_STAGE_HOLD_MAX_EXTRA

    if (heldMeasure) {
      this.holdWindow.push({ stage: measureStage, bpm: measureBpm })
      if (this.holdWindow.length > PEAK_STAGE_HOLD_MEASURES) {
        this.holdWindow.shift()
      }
      if (this.holdWindow.length >= PEAK_STAGE_HOLD_MEASURES) {
        let sustainedStage = Math.min(...this.holdWindow.map(m => m.stage))
        let sustainedBpm = Math.min(...this.holdWindow.map(m => m.bpm))
        this.peakStage = Math.max(this.peakStage, sustainedStage)
        this.peakBpm = Math.max(this.peakBpm, sustainedBpm)
      }
    } else {
      this.holdWindow = []
    }

    this.measuresCompleted += 1
    this.recentMeasures.push({
      measureIndex,
      stage: measureStage,
      bpm: measureBpm,
      totalNotes,
      right,
      early,
      late,
      wrong,
      missed,
      extra,
      accuracy,
      isClean,
    })
    if (this.recentMeasures.length > 4) {
      this.recentMeasures.shift()
    }

    if (this.stageCooldown > 0) {
      this.stageCooldown -= 1
    }

    let adaptation = null
    let spec = getStageSpec(this.stage)

    if (accuracy >= UP_ACCURACY_THRESHOLD && extra <= 1) {
      this.struggleStreak = 0
      // Only credit progression once measures from the current stage actually arrive
      if (measureStage >= this.stage) {
        this.cleanSteps += 1

        if (this.cleanSteps >= MEASURES_PER_STEP_UP) {
          this.cleanSteps = 0

          if (this.bpm < spec.maxBpm) {
            this.bpm = Math.min(spec.maxBpm, this.bpm + spec.bpmStep)
            this.trend = "speed_up"
            adaptation = {
              type: "speed_up",
              stage: this.stage,
              bpm: this.bpm,
              measureIndex,
            }
          } else if (this.stageCooldown === 0) {
            this.stage += 1
            let nextSpec = getStageSpec(this.stage)
            this.bpm = nextSpec.baseBpm
            this.stageCooldown = STAGE_CHANGE_COOLDOWN_MEASURES
            this.trend = "stage_up"
            adaptation = {
              type: "stage_up",
              stage: this.stage,
              bpm: this.bpm,
              measureIndex,
            }
          } else if (this.bpm < MAX_OVERDRIVE_BPM) {
            this.bpm = Math.min(MAX_OVERDRIVE_BPM, this.bpm + 2)
            this.trend = "speed_up"
            adaptation = {
              type: "speed_up",
              stage: this.stage,
              bpm: this.bpm,
              measureIndex,
            }
          }
        }
      }
    } else if (accuracy < DOWN_ACCURACY_THRESHOLD) {
      this.cleanSteps = 0

      // Do not penalize the newly lowered stage for trailing lookahead measures from a harder stage
      if (this.mode === "adaptive" && measureStage <= this.stage) {
        this.struggleStreak += 1
        let floorBpm = Math.max(MIN_ADAPTIVE_BPM, spec.baseBpm - 8)
        let shouldDropStage =
          this.stage > 1 &&
          this.stageCooldown === 0 &&
          (this.struggleStreak >= 2 || (this.bpm <= floorBpm && accuracy < 0.5))

        if (shouldDropStage) {
          this.stage -= 1
          let prevSpec = getStageSpec(this.stage)
          this.bpm = Math.max(MIN_ADAPTIVE_BPM, prevSpec.baseBpm)
          this.stageCooldown = STAGE_CHANGE_COOLDOWN_MEASURES
          this.struggleStreak = 0
          this.trend = "stage_down"
          adaptation = {
            type: "stage_down",
            stage: this.stage,
            bpm: this.bpm,
            measureIndex,
          }
        } else if (this.bpm > floorBpm) {
          this.bpm = Math.max(floorBpm, this.bpm - ADAPTIVE_BPM_DROP)
          this.trend = "slow_down"
          adaptation = {
            type: "slow_down",
            stage: this.stage,
            bpm: this.bpm,
            measureIndex,
          }
        }
      }
    } else {
      // Middle band (65%..84%): hold steady without losing progress completely
      this.struggleStreak = 0
    }

    if (adaptation) {
      this.lastAdaptation = adaptation
    }

    this.refreshRecordFlags()

    return {
      cleanBonus,
      adaptation,
      snapshot: this.getSnapshot(),
    }
  }

  getCurrentStageHoldCount() {
    let count = 0
    for (let i = this.holdWindow.length - 1; i >= 0; i--) {
      if (this.holdWindow[i].stage >= this.stage) {
        count += 1
      } else {
        break
      }
    }
    return Math.min(PEAK_STAGE_HOLD_MEASURES, count)
  }

  getStageProgress() {
    let spec = getStageSpec(this.stage)
    let span = Math.max(1, spec.maxBpm - spec.baseBpm)
    let totalSteps = Math.max(1, Math.ceil(span / Math.max(1, spec.bpmStep))) + 1
    let bpmStepsDone = Math.max(0, Math.round((this.bpm - spec.baseBpm) / Math.max(1, spec.bpmStep)))
    let fractional = this.cleanSteps / MEASURES_PER_STEP_UP
    return Math.min(1, Math.max(0, (bpmStepsDone + fractional) / totalSteps))
  }

  getSnapshot() {
    let spec = getStageSpec(this.stage)
    return {
      track: this.track,
      mode: this.mode,
      startStage: this.startStage,
      status: this.status,
      stage: this.stage,
      stageId: spec.id,
      durationRule: getDurationRuleForStage(this.stage),
      bpm: this.bpm,
      peakStage: this.peakStage,
      peakBpm: this.peakBpm,
      stageHoldCount: this.getCurrentStageHoldCount(),
      stageHoldTarget: PEAK_STAGE_HOLD_MEASURES,
      stageConfirmed: this.peakStage >= this.stage,
      lives: this.lives,
      maxLives: this.maxLives,
      score: this.score,
      streak: this.streak,
      maxStreak: this.maxStreak,
      comboMultiplier: this.getComboMultiplier(),
      stageMultiplier: this.getStageMultiplier(),
      counts: { ...this.counts },
      hitsCount: this.hitsCount,
      missesCount: this.missesCount,
      accuracy: this.accuracy,
      measuresCompleted: this.measuresCompleted,
      cleanMeasures: this.cleanMeasures,
      stageProgress: this.getStageProgress(),
      trend: this.trend,
      lastAdaptation: this.lastAdaptation,
      newBestStage: this.newBestStage,
      newBestScore: this.newBestScore,
    }
  }
}

// Settings & personal-best persistence for Note Run, keyed per (track, mode).

import {readConfig, writeConfig} from "st/config"
import {NOTE_RUN_TRACKS, MAX_BASE_STAGE} from "st/note_run_levels"

export const FAILURE_MODES = ["adaptive", "lives", "sudden_death"]

export const NOTE_RUN_SETTINGS_KEY = "note_run:settings"
export const NOTE_RUN_RECORDS_KEY = "note_run:records"

export const DEFAULT_NOTE_RUN_PIXELS_PER_BEAT = 110
export const MIN_NOTE_RUN_PIXELS_PER_BEAT = 70
export const MAX_NOTE_RUN_PIXELS_PER_BEAT = 220
export const DEFAULT_NOTE_RUN_METRONOME_VOLUME = 70

export function recordBucketKey(track, mode) {
  return `${track}:${mode}`
}

export function emptyRecord() {
  return {
    bestStage: 0,
    bestScore: 0,
    bestStreak: 0,
    bestBpm: 0,
    updatedAt: null,
  }
}

export function loadNoteRunSettings() {
  let saved = readConfig(NOTE_RUN_SETTINGS_KEY) || {}
  let startStage = Number.isInteger(saved.startStage)
    ? Math.min(MAX_BASE_STAGE, Math.max(1, saved.startStage))
    : 1
  let pixelsPerBeat = typeof saved.pixelsPerBeat === "number" && Number.isFinite(saved.pixelsPerBeat)
    ? Math.min(MAX_NOTE_RUN_PIXELS_PER_BEAT, Math.max(MIN_NOTE_RUN_PIXELS_PER_BEAT, Math.round(saved.pixelsPerBeat)))
    : DEFAULT_NOTE_RUN_PIXELS_PER_BEAT
  let metronomeVolume = typeof saved.metronomeVolume === "number" && Number.isFinite(saved.metronomeVolume)
    ? Math.min(100, Math.max(0, Math.round(saved.metronomeVolume)))
    : DEFAULT_NOTE_RUN_METRONOME_VOLUME

  return {
    track: NOTE_RUN_TRACKS.includes(saved.track) ? saved.track : "right",
    mode: FAILURE_MODES.includes(saved.mode) ? saved.mode : "adaptive",
    startStage,
    notationMode: saved.notationMode === "bars" ? "bars" : "notes",
    pixelsPerBeat,
    metronomeEnabled: saved.metronomeEnabled !== false,
    metronomeVolume,
    countInEnabled: saved.countInEnabled !== false,
  }
}

export function saveNoteRunSettings(settings) {
  if (!settings) { return }
  writeConfig(NOTE_RUN_SETTINGS_KEY, {
    track: NOTE_RUN_TRACKS.includes(settings.track) ? settings.track : "right",
    mode: FAILURE_MODES.includes(settings.mode) ? settings.mode : "adaptive",
    startStage: Math.min(MAX_BASE_STAGE, Math.max(1, Math.floor(Number(settings.startStage) || 1))),
    notationMode: settings.notationMode === "bars" ? "bars" : "notes",
    pixelsPerBeat: Math.min(
      MAX_NOTE_RUN_PIXELS_PER_BEAT,
      Math.max(MIN_NOTE_RUN_PIXELS_PER_BEAT, Math.round(Number(settings.pixelsPerBeat) || DEFAULT_NOTE_RUN_PIXELS_PER_BEAT))
    ),
    metronomeEnabled: Boolean(settings.metronomeEnabled),
    metronomeVolume: Math.min(100, Math.max(0, Math.round(Number(settings.metronomeVolume) || 0))),
    countInEnabled: Boolean(settings.countInEnabled),
  })
}

export function loadAllNoteRunRecords() {
  let raw = readConfig(NOTE_RUN_RECORDS_KEY)
  if (!raw || typeof raw !== "object") {
    return {}
  }
  return { ...raw }
}

export function loadNoteRunRecord(track, mode) {
  let all = loadAllNoteRunRecords()
  let entry = all[recordBucketKey(track, mode)]
  if (!entry || typeof entry !== "object") {
    return emptyRecord()
  }
  return {
    bestStage: Number(entry.bestStage) || 0,
    bestScore: Number(entry.bestScore) || 0,
    bestStreak: Number(entry.bestStreak) || 0,
    bestBpm: Number(entry.bestBpm) || 0,
    updatedAt: entry.updatedAt || null,
  }
}

// Updates personal bests for (track, mode) if the run achieved any new record.
// Requires at least one scored note hit so instantly stopping a run never inflates bestStage.
export function updateNoteRunRecord(track, mode, stats) {
  let prev = loadNoteRunRecord(track, mode)
  if (!stats || (stats.hitsCount || 0) <= 0) {
    return {
      record: prev,
      isNewBestStage: false,
      isNewBestScore: false,
      isNewBestStreak: false,
      isNewBestBpm: false,
    }
  }

  let peakStage = Math.max(0, Math.floor(Number(stats.peakStage) || 0))
  let score = Math.max(0, Math.floor(Number(stats.score) || 0))
  let maxStreak = Math.max(0, Math.floor(Number(stats.maxStreak) || 0))
  let peakBpm = Math.max(0, Math.floor(Number(stats.peakBpm) || 0))

  let isNewBestStage = peakStage > prev.bestStage
  let isNewBestScore = score > prev.bestScore
  let isNewBestStreak = maxStreak > prev.bestStreak
  let isNewBestBpm = peakBpm > prev.bestBpm

  let next = {
    bestStage: isNewBestStage ? peakStage : prev.bestStage,
    bestScore: isNewBestScore ? score : prev.bestScore,
    bestStreak: isNewBestStreak ? maxStreak : prev.bestStreak,
    bestBpm: isNewBestBpm ? peakBpm : prev.bestBpm,
    updatedAt: (isNewBestStage || isNewBestScore || isNewBestStreak || isNewBestBpm)
      ? new Date().toISOString()
      : prev.updatedAt,
  }

  if (isNewBestStage || isNewBestScore || isNewBestStreak || isNewBestBpm) {
    let all = loadAllNoteRunRecords()
    all[recordBucketKey(track, mode)] = next
    writeConfig(NOTE_RUN_RECORDS_KEY, all)
  }

  return {
    record: next,
    isNewBestStage,
    isNewBestScore,
    isNewBestStreak,
    isNewBestBpm,
  }
}

export function hasAnyNoteRunRecords() {
  let all = loadAllNoteRunRecords()
  return Object.values(all).some(
    entry => entry && typeof entry === "object" && ((Number(entry.bestStage) || 0) > 0 || (Number(entry.bestScore) || 0) > 0)
  )
}

export function resetNoteRunRecords(track = null, mode = null) {
  if (track && mode) {
    let all = loadAllNoteRunRecords()
    delete all[recordBucketKey(track, mode)]
    writeConfig(NOTE_RUN_RECORDS_KEY, all)
    return emptyRecord()
  }
  writeConfig(NOTE_RUN_RECORDS_KEY, {})
  return emptyRecord()
}

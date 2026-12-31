import {readConfig, writeConfig} from "st/config"

export const PLAY_ALONG_CONFIG_NAME = "play_along:settings"

export const TRACK_MODES = ["practice", "accompany", "off"]
export const NOTATION_MODES = ["bars", "notes"]
export const VIEW_MODES = ["scroll", "page"]

export const DEFAULT_METRONOME_VOLUME = 100

export const DEFAULT_PLAY_ALONG_SETTINGS = {
  notationMode: "bars",
  viewMode: "scroll",
  fullWidth: false,
  playNotes: true,
  loopEnabled: false,
  metronomeEnabled: true,
  metronomeVolume: DEFAULT_METRONOME_VOLUME,
  countInEnabled: true,
  keyboardOpen: true,
}

export function clampMetronomeVolume(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_METRONOME_VOLUME
  }
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function scaleMetronomeVelocity(baseVelocity, volumeFraction = 1) {
  if (typeof volumeFraction !== "number" || !Number.isFinite(volumeFraction) || volumeFraction <= 0) {
    return 0
  }
  let clamped = Math.min(1, volumeFraction)
  return Math.max(0, Math.min(127, Math.round(baseVelocity * clamped)))
}

export function loadPlayAlongSettings() {
  let saved = readConfig(PLAY_ALONG_CONFIG_NAME) || {}

  return {
    notationMode: NOTATION_MODES.includes(saved.notationMode)
      ? saved.notationMode
      : DEFAULT_PLAY_ALONG_SETTINGS.notationMode,
    viewMode: VIEW_MODES.includes(saved.viewMode)
      ? saved.viewMode
      : DEFAULT_PLAY_ALONG_SETTINGS.viewMode,
    fullWidth: Boolean(saved.fullWidth),
    playNotes: saved.playNotes !== false,
    loopEnabled: Boolean(saved.loopEnabled),
    metronomeEnabled: saved.metronomeEnabled !== false,
    metronomeVolume: clampMetronomeVolume(saved.metronomeVolume),
    countInEnabled: saved.countInEnabled !== false,
    keyboardOpen: saved.keyboardOpen !== false,
  }
}

export function savePlayAlongSettings(settings) {
  writeConfig(PLAY_ALONG_CONFIG_NAME, {
    notationMode: NOTATION_MODES.includes(settings.notationMode)
      ? settings.notationMode
      : DEFAULT_PLAY_ALONG_SETTINGS.notationMode,
    viewMode: VIEW_MODES.includes(settings.viewMode)
      ? settings.viewMode
      : DEFAULT_PLAY_ALONG_SETTINGS.viewMode,
    fullWidth: Boolean(settings.fullWidth),
    playNotes: settings.playNotes !== false,
    loopEnabled: Boolean(settings.loopEnabled),
    metronomeEnabled: settings.metronomeEnabled !== false,
    metronomeVolume: clampMetronomeVolume(settings.metronomeVolume),
    countInEnabled: settings.countInEnabled !== false,
    keyboardOpen: settings.keyboardOpen !== false,
  })
}

export function getActiveTracks(song) {
  if (!song || !Array.isArray(song.tracks)) {
    return []
  }
  return song.tracks.filter(t => !!t)
}

export function buildNoteTrackMap(song) {
  let map = new Map()
  let tracks = getActiveTracks(song)
  tracks.forEach((track, idx) => {
    for (let note of track) {
      map.set(note, idx)
    }
  })
  return map
}

export function getTrackMode(trackModes, trackIdx) {
  if (!trackModes || trackIdx == null) {
    return "practice"
  }
  let mode = trackModes[trackIdx]
  if (TRACK_MODES.includes(mode)) {
    return mode
  }
  return "practice"
}

export function isTrackVisible(mode) {
  return mode === "practice"
}

export function isTrackChecked(mode) {
  return mode === "practice"
}

export function shouldPlayTrackAudio(mode, playNotes) {
  if (mode === "accompany") {
    return true
  }
  if (mode === "practice") {
    return Boolean(playNotes)
  }
  return false
}

export function areAllTracksInMode(trackModes, trackCount, targetRole) {
  if (!trackCount || trackCount <= 0) {
    return false
  }
  for (let i = 0; i < trackCount; i++) {
    if (getTrackMode(trackModes, i) !== targetRole) {
      return false
    }
  }
  return true
}

export function toggleAllTracksMode(trackModes, trackCount, targetRole) {
  if (!trackCount || trackCount <= 0) {
    return {}
  }

  let nextRole = targetRole
  if (targetRole === "off") {
    nextRole = areAllTracksInMode(trackModes, trackCount, "off") ? "practice" : "off"
  } else if (areAllTracksInMode(trackModes, trackCount, targetRole)) {
    nextRole = "off"
  }

  let next = {}
  for (let i = 0; i < trackCount; i++) {
    next[i] = nextRole
  }
  return next
}

export function matchPracticeTrackNote(song, trackModes, findNote, beat, loopRight, loopLeft) {
  if (!song) {
    return null
  }

  let tracks = getActiveTracks(song)
  if (tracks.length <= 1) {
    let idx = song.matchNoteFast(findNote, beat, loopRight, loopLeft)
    return idx != null ? song[idx] : null
  }

  let bestNote = null
  let bestDelta = Infinity

  tracks.forEach((track, idx) => {
    let mode = getTrackMode(trackModes, idx)
    if (!isTrackChecked(mode)) {
      return
    }

    let matchIdx = track.matchNoteFast(findNote, beat, loopRight, loopLeft)
    if (matchIdx == null) {
      return
    }

    let candidate = track[matchIdx]
    if (!candidate) {
      return
    }

    let delta = Math.abs(candidate.start - beat)
    if (loopRight && loopRight - beat < 2 && candidate.start < beat) {
      let wrapDelta = Math.abs(candidate.start - ((loopLeft || 0) - (loopRight - beat)))
      if (wrapDelta < delta) {
        delta = wrapDelta
      }
    }

    if (delta < bestDelta) {
      bestDelta = delta
      bestNote = candidate
    }
  })

  return bestNote
}

export function getCountInBeats(beatsPerMeasure) {
  let beats = Number(beatsPerMeasure)
  if (!Number.isFinite(beats) || beats <= 0) {
    return 4
  }
  return Math.max(1, Math.round(beats))
}

export function computeCountInDisplay(beat, targetBeat, countInBeats) {
  if (targetBeat == null || !countInBeats || countInBeats <= 0) {
    return null
  }
  if (beat >= targetBeat) {
    return null
  }
  let remaining = targetBeat - beat
  let elapsed = countInBeats - remaining
  let num = Math.floor(elapsed) + 1
  return Math.max(1, Math.min(countInBeats, num))
}

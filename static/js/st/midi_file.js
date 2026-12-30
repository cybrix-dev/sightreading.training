import {KeySignature, MIDDLE_C_PITCH, noteName, parseNote} from "st/music"
import {MultiTrackSong, SongNote} from "st/song_note_list"

const MIN_BPM = 10
const MAX_BPM = 300
const DEFAULT_BPM = 120
const MIN_NOTE_DURATION = 1 / 32
const DRUM_CHANNEL = 9

const RIGHT_HAND_NAME = /\b(right|rh|treble|melody|soprano|oben|rechts)\b/i
const LEFT_HAND_NAME = /\b(left|lh|bass|accompaniment|unten|links)\b/i
const FINGER_TEXT = /^f([1-5])$/i

function toUint8Array(input) {
  if (input instanceof Uint8Array) {
    return input
  }
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input)
  }
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  }
  throw new Error("Expected ArrayBuffer or TypedArray")
}

function readAscii(bytes, offset, length) {
  let out = ""
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i])
  }
  return out
}

function decodeText(bytes) {
  if (!bytes || !bytes.length) {
    return ""
  }

  if (typeof TextDecoder !== "undefined") {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/\0+$/, "").trim()
    } catch (e) {
      // Fall back to Latin-1 for older MIDI files with non-UTF-8 track names
    }
  }

  let out = ""
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] !== 0) {
      out += String.fromCharCode(bytes[i])
    }
  }
  return out.trim()
}

function clampBpm(bpm) {
  if (!Number.isFinite(bpm) || bpm <= 0) {
    return DEFAULT_BPM
  }
  return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(bpm)))
}

// KeySignature.forCount only defines -6..+6; map 7 sharps/flats enharmonically
export function normalizeKeySignatureCount(sf) {
  if (!Number.isFinite(sf)) {
    return 0
  }
  if (sf === -7) {
    return 5 // Cb major -> B major
  }
  if (sf === 7) {
    return -5 // C# major -> Db major
  }
  return Math.max(-6, Math.min(6, Math.trunc(sf)))
}

function readVLQ(bytes, state, end) {
  let value = 0
  let count = 0

  while (state.offset < end) {
    let byte = bytes[state.offset++]
    value = (value << 7) | (byte & 0x7f)
    count += 1

    if ((byte & 0x80) === 0) {
      return value
    }

    if (count >= 4) {
      throw new Error("Invalid MIDI variable-length quantity")
    }
  }

  throw new Error("Unexpected end of MIDI track while reading delta time")
}

function parseTrackChunk(bytes, start, end, division) {
  const state = { offset: start }
  let tick = 0
  let runningStatus = 0

  let trackName = null
  let instrumentName = null
  let program = null

  const tempos = []
  const timeSignatures = []
  const keySignatures = []
  const notes = []
  const activeNotes = new Map()

  let pendingFinger = null
  let pendingPrinted = false
  let pendingFingerTick = -1

  const closeNote = (channel, pitch, endTick) => {
    let key = (channel << 8) | pitch
    let queue = activeNotes.get(key)
    if (!queue || !queue.length) {
      return
    }
    let open = queue.shift()
    if (!queue.length) {
      activeNotes.delete(key)
    }
    open.endTick = Math.max(endTick, open.startTick)
    notes.push(open)
  }

  while (state.offset < end) {
    let delta = readVLQ(bytes, state, end)
    tick += delta

    if (pendingFinger !== null && tick !== pendingFingerTick) {
      pendingFinger = null
      pendingPrinted = false
    }

    if (state.offset >= end) {
      break
    }

    let statusByte = bytes[state.offset]
    let status

    if (statusByte < 0x80) {
      if (!runningStatus || runningStatus >= 0xf0) {
        throw new Error(`Invalid MIDI running status at offset ${state.offset}`)
      }
      status = runningStatus
    } else {
      state.offset += 1
      status = statusByte
      if (status < 0xf0) {
        runningStatus = status
      } else if (status === 0xf0 || status === 0xf7) {
        runningStatus = 0
      }
    }

    if (status === 0xff) {
      if (state.offset >= end) {
        break
      }
      let metaType = bytes[state.offset++]
      let metaLength = readVLQ(bytes, state, end)
      let dataStart = state.offset
      let dataEnd = Math.min(end, dataStart + metaLength)
      state.offset = dataEnd

      if (metaType === 0x2f) {
        break
      } else if (metaType === 0x51 && dataEnd - dataStart >= 3) {
        let uspqn =
          (bytes[dataStart] << 16) |
          (bytes[dataStart + 1] << 8) |
          bytes[dataStart + 2]
        if (uspqn > 0) {
          tempos.push({ tick, uspqn, bpm: 60000000 / uspqn })
        }
      } else if (metaType === 0x58 && dataEnd - dataStart >= 2) {
        let numerator = bytes[dataStart]
        let denominator = 1 << bytes[dataStart + 1]
        if (numerator > 0 && denominator > 0) {
          timeSignatures.push({ tick, numerator, denominator })
        }
      } else if (metaType === 0x59 && dataEnd - dataStart >= 2) {
        let rawSf = bytes[dataStart]
        let sf = rawSf > 127 ? rawSf - 256 : rawSf
        let minor = bytes[dataStart + 1] !== 0
        keySignatures.push({ tick, sf, minor })
      } else if (metaType === 0x03) {
        let text = decodeText(bytes.subarray(dataStart, dataEnd))
        if (text && !trackName) {
          trackName = text
        }
      } else if (metaType === 0x04) {
        let text = decodeText(bytes.subarray(dataStart, dataEnd))
        if (text && !instrumentName) {
          instrumentName = text
        }
      } else if (metaType === 0x01) {
        let text = decodeText(bytes.subarray(dataStart, dataEnd))
        if (text === "printed") {
          pendingPrinted = true
          pendingFingerTick = tick
        } else {
          let fingerMatch = text.match(FINGER_TEXT)
          if (fingerMatch) {
            pendingFinger = +fingerMatch[1]
            pendingFingerTick = tick
          }
        }
      }
      continue
    }

    if (status === 0xf0 || status === 0xf7) {
      let sysexLength = readVLQ(bytes, state, end)
      state.offset = Math.min(end, state.offset + sysexLength)
      continue
    }

    let eventType = status & 0xf0
    let channel = status & 0x0f

    if (eventType === 0x80) {
      if (state.offset + 2 > end) break
      let pitch = bytes[state.offset++] & 0x7f
      state.offset += 1 // velocity
      closeNote(channel, pitch, tick)
    } else if (eventType === 0x90) {
      if (state.offset + 2 > end) break
      let pitch = bytes[state.offset++] & 0x7f
      let velocity = bytes[state.offset++] & 0x7f
      if (velocity === 0) {
        closeNote(channel, pitch, tick)
      } else {
        let key = (channel << 8) | pitch
        let queue = activeNotes.get(key)
        if (!queue) {
          queue = []
          activeNotes.set(key, queue)
        }
        let finger = tick === pendingFingerTick ? pendingFinger : null
        let printedFinger = finger != null && tick === pendingFingerTick && pendingPrinted
        pendingFinger = null
        pendingPrinted = false

        queue.push({
          channel,
          pitch,
          velocity,
          startTick: tick,
          endTick: tick,
          finger,
          printedFinger,
        })
      }
    } else if (eventType === 0xc0) {
      if (state.offset + 1 > end) break
      let prog = bytes[state.offset++] & 0x7f
      if (program === null) {
        program = prog
      }
    } else if (eventType === 0xd0) {
      if (state.offset + 1 > end) break
      state.offset += 1
    } else if (eventType === 0xa0 || eventType === 0xb0 || eventType === 0xe0) {
      if (state.offset + 2 > end) break
      state.offset += 2
    } else {
      throw new Error(`Unsupported MIDI status byte 0x${status.toString(16)}`)
    }
  }

  // Close any unterminated notes at track end
  let fallbackDuration = Math.max(1, Math.round(division / 4))
  for (let queue of activeNotes.values()) {
    for (let open of queue) {
      open.endTick = Math.max(tick, open.startTick + fallbackDuration)
      notes.push(open)
    }
  }

  return {
    trackName,
    instrumentName,
    program,
    tempos,
    timeSignatures,
    keySignatures,
    notes,
  }
}

function medianPitch(notes) {
  if (!notes.length) {
    return MIDDLE_C_PITCH
  }
  let pitches = notes.map(n => n.pitch).sort((a, b) => a - b)
  let mid = Math.floor(pitches.length / 2)
  return pitches.length % 2 === 0
    ? (pitches[mid - 1] + pitches[mid]) / 2
    : pitches[mid]
}

function detectHandFromName(name) {
  if (!name) {
    return null
  }
  if (RIGHT_HAND_NAME.test(name)) {
    return "right"
  }
  if (LEFT_HAND_NAME.test(name)) {
    return "left"
  }
  return null
}

function assignTrackHandsAndClefs(tracks) {
  for (let track of tracks) {
    let hand = detectHandFromName(track.trackName) || detectHandFromName(track.instrumentName)
    if (hand) {
      track.hand = hand
    }
  }

  if (tracks.length === 2 && !tracks[0].hand && !tracks[1].hand) {
    let m0 = medianPitch(tracks[0].notes)
    let m1 = medianPitch(tracks[1].notes)
    if (m0 >= m1 + 3 || (m0 >= MIDDLE_C_PITCH && m1 < MIDDLE_C_PITCH + 4 && m0 >= m1)) {
      tracks[0].hand = "right"
      tracks[1].hand = "left"
    } else if (m1 >= m0 + 3 || (m1 >= MIDDLE_C_PITCH && m0 < MIDDLE_C_PITCH + 4 && m1 > m0)) {
      tracks[1].hand = "right"
      tracks[0].hand = "left"
    }
  }
}

function earliestEvent(events) {
  if (!events.length) {
    return null
  }
  let best = events[0]
  for (let i = 1; i < events.length; i++) {
    if (events[i].tick < best.tick) {
      best = events[i]
    }
  }
  return best
}

// Parse a Standard MIDI File (.mid / .midi) into a MultiTrackSong compatible
// with PlayAlongPage, SongTimer, and StaffSongNotes.
export function parseMidiFile(input, opts = {}) {
  const includeDrums = !!opts.includeDrums
  const bytes = toUint8Array(input)

  if (bytes.length < 14) {
    throw new Error("MIDI file is too short")
  }

  if (readAscii(bytes, 0, 4) !== "MThd") {
    throw new Error("Invalid MIDI file header (missing MThd)")
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const headerLength = view.getUint32(4, false)
  if (headerLength < 6 || 8 + headerLength > bytes.length) {
    throw new Error("Invalid MIDI header length")
  }

  const format = view.getUint16(8, false)
  const trackCount = view.getUint16(10, false)
  const division = view.getUint16(12, false)

  if (format > 2) {
    throw new Error(`Unsupported MIDI format: ${format}`)
  }

  if ((division & 0x8000) !== 0) {
    throw new Error("SMPTE MIDI timecode division is not supported")
  }

  if (division === 0) {
    throw new Error("Invalid MIDI ticks-per-quarter-note division (0)")
  }

  let offset = 8 + headerLength
  const parsedTracks = []

  while (offset + 8 <= bytes.length && parsedTracks.length < trackCount) {
    let chunkId = readAscii(bytes, offset, 4)
    let chunkLength = view.getUint32(offset + 4, false)
    let chunkStart = offset + 8
    let chunkEnd = Math.min(bytes.length, chunkStart + chunkLength)
    offset = chunkStart + chunkLength

    if (chunkId !== "MTrk") {
      continue
    }

    parsedTracks.push(parseTrackChunk(bytes, chunkStart, chunkEnd, division))
  }

  const allTempos = []
  const allTimeSignatures = []
  const allKeySignatures = []
  let title = null

  for (let trk of parsedTracks) {
    allTempos.push(...trk.tempos)
    allTimeSignatures.push(...trk.timeSignatures)
    allKeySignatures.push(...trk.keySignatures)
    if (!title && trk.notes.length === 0 && trk.trackName) {
      title = trk.trackName
    }
  }

  // Filter tracks down to those with playable notes
  let noteTracks = []
  for (let trk of parsedTracks) {
    let filtered = includeDrums
      ? trk.notes
      : trk.notes.filter(n => n.channel !== DRUM_CHANNEL)

    if (!filtered.length) {
      continue
    }

    noteTracks.push({
      trackName: trk.trackName,
      instrumentName: trk.instrumentName,
      program: trk.program,
      notes: filtered,
      hand: null,
    })
  }

  // Format 0 (or single-track multi-channel) MIDI: split distinct non-drum channels into tracks
  if (noteTracks.length === 1) {
    let channels = [...new Set(noteTracks[0].notes.map(n => n.channel))].sort((a, b) => a - b)
    if (channels.length > 1) {
      let base = noteTracks[0]
      noteTracks = channels.map(ch => ({
        trackName: null,
        instrumentName: base.instrumentName,
        program: base.program,
        notes: base.notes.filter(n => n.channel === ch),
        hand: null,
        channel: ch,
      }))
    }
  }

  if (!noteTracks.length) {
    throw new Error("No playable notes found in MIDI file")
  }

  assignTrackHandsAndClefs(noteTracks)

  const firstTempo = earliestEvent(allTempos)
  const firstTimeSig = earliestEvent(allTimeSignatures)
  const firstKeySig = earliestEvent(allKeySignatures)

  const bpm = firstTempo ? clampBpm(firstTempo.bpm) : DEFAULT_BPM
  const timeSignature = firstTimeSig
    ? [firstTimeSig.numerator, firstTimeSig.denominator]
    : [4, 4]
  const beatsPerMeasure = timeSignature[0] * (4 / timeSignature[1])
  const keySignatureCount = firstKeySig
    ? normalizeKeySignatureCount(firstKeySig.sf)
    : 0
  const keySignature = KeySignature.forCount(keySignatureCount) || KeySignature.forCount(0)

  const song = new MultiTrackSong()
  let hasFingering = false

  noteTracks.forEach((trk, trackIdx) => {
    trk.notes.sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch)

    let songTrack = song.getTrack(trackIdx)
    if (trk.trackName) {
      songTrack.trackName = trk.trackName
    } else if (trk.instrumentName) {
      songTrack.trackName = trk.instrumentName
    }
    if (trk.hand) {
      songTrack.hand = trk.hand
      songTrack.cleffs = [[0, trk.hand === "left" ? "f" : "g"]]
    }

    for (let raw of trk.notes) {
      let start = raw.startTick / division
      let duration = Math.max((raw.endTick - raw.startTick) / division, MIN_NOTE_DURATION)
      let spelled = keySignature.enharmonic(noteName(raw.pitch, !keySignature.isFlat()))

      let extra = {
        trackIdx,
        velocity: raw.velocity,
      }
      if (raw.finger != null) {
        extra.finger = raw.finger
        hasFingering = true
      }
      if (raw.printedFinger) {
        extra.printedFinger = true
      }

      song.pushWithTrack(new SongNote(spelled, start, duration, extra), trackIdx)
    }
  })

  song.sort((a, b) => a.start - b.start || parseNote(a.note) - parseNote(b.note))

  song.metadata = {
    keySignature: keySignature.count,
    keyMinor: firstKeySig ? firstKeySig.minor : false,
    beatsPerMeasure,
    timeSignature,
    bpm,
    format,
    ticksPerQuarter: division,
    hasFingering,
    title: title || null,
  }

  return song
}

// Compute quick display statistics & a lightweight 1..10 difficulty estimate
// for local MIDI files that do not have curated catalog ratings.
export function summarizeMidiSong(song) {
  const notesCount = song.length
  const beatsDuration = song.getStopInBeats()
  const bpm = song.metadata?.bpm || DEFAULT_BPM
  const durationSeconds = beatsDuration > 0 ? (beatsDuration / bpm) * 60 : 0
  const trackCount = song.tracks ? song.tracks.filter(Boolean).length : 1

  let notesPerSecond = durationSeconds > 0 ? notesCount / durationSeconds : 0
  let maxPolyphony = 1
  let pitchSpan = 0

  if (notesCount > 0) {
    let range = song.noteRange()
    if (range) {
      pitchSpan = parseNote(range[1]) - parseNote(range[0])
    }

    // Group near-simultaneous onsets (within 1/16 beat) to estimate chord density
    let bucketCounts = new Map()
    for (let note of song) {
      let bucket = Math.round(note.start * 16)
      let c = (bucketCounts.get(bucket) || 0) + 1
      bucketCounts.set(bucket, c)
      if (c > maxPolyphony) {
        maxPolyphony = c
      }
    }
  }

  // Simple heuristic in range 1.0..10.0
  let rawScore =
    1 +
    Math.min(4.5, notesPerSecond * 0.65) +
    Math.min(2.5, Math.max(0, maxPolyphony - 1) * 0.6) +
    Math.min(1.5, Math.max(0, pitchSpan - 12) / 30) +
    (trackCount >= 2 ? 0.5 : 0)

  let estimatedDifficulty = Math.round(Math.max(1, Math.min(10, rawScore)) * 10) / 10

  return {
    notesCount,
    beatsDuration: Math.round(beatsDuration * 10) / 10,
    durationSeconds: Math.round(durationSeconds),
    bpm,
    trackCount,
    keySignature: song.metadata?.keySignature ?? 0,
    timeSignature: song.metadata?.timeSignature || [4, 4],
    hasFingering: !!song.metadata?.hasFingering,
    estimatedDifficulty,
  }
}

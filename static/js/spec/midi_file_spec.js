import {parseMidiFile, normalizeKeySignatureCount, summarizeMidiSong} from "st/midi_file"
import {MultiTrackSong} from "st/song_note_list"

// Helpers to assemble valid Standard MIDI File byte buffers for tests
function vlq(n) {
  let bytes = [n & 0x7f]
  n >>= 7
  while (n > 0) {
    bytes.unshift((n & 0x7f) | 0x80)
    n >>= 7
  }
  return bytes
}

function ascii(str) {
  return [...str].map(ch => ch.charCodeAt(0))
}

function uint16(n) {
  return [(n >> 8) & 0xff, n & 0xff]
}

function uint32(n) {
  return [(n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
}

function meta(delta, type, data) {
  return [...vlq(delta), 0xff, type, ...vlq(data.length), ...data]
}

function makeTrack(events) {
  let body = events.flat()
  body.push(...meta(0, 0x2f, [])) // End of track
  return [...ascii("MTrk"), ...uint32(body.length), ...body]
}

function makeMidi({ format = 1, division = 480, tracks = [] }) {
  let header = [
    ...ascii("MThd"),
    ...uint32(6),
    ...uint16(format),
    ...uint16(tracks.length),
    ...uint16(division),
  ]
  return new Uint8Array([...header, ...tracks.flat()]).buffer
}

describe("midi file parser", function() {
  it("parses a format-1 two-hand piano MIDI with metadata and fingerings", function() {
    let tempoTrack = makeTrack([
      meta(0, 0x03, ascii("Simple Song")),
      // 90 BPM = 666667 us/quarter = 0x0A2C2B
      meta(0, 0x51, [0x0a, 0x2c, 0x2b]),
      // 3/4 time: num=3, den=2^2=4
      meta(0, 0x58, [3, 2, 24, 8]),
      // F major: 1 flat (sf = -1 = 0xff), major (0)
      meta(0, 0x59, [0xff, 0x00]),
    ])

    let rightHand = makeTrack([
      meta(0, 0x03, ascii("Right Hand")),
      meta(0, 0x01, ascii("printed")),
      meta(0, 0x01, ascii("f1")),
      [...vlq(0), 0x90, 60, 100], // C5 at beat 0
      [...vlq(480), 0x80, 60, 0], // off at beat 1
      meta(0, 0x01, ascii("f4")),
      [...vlq(0), 0x90, 70, 90], // Bb5 at beat 1 (in F major!)
      [...vlq(240), 0x90, 70, 0], // velocity-0 Note Off at beat 1.5
    ])

    let leftHand = makeTrack([
      meta(0, 0x03, ascii("Left Hand")),
      [...vlq(0), 0x90, 41, 80], // F3 at beat 0
      [...vlq(960), 0x80, 41, 64], // off at beat 2
    ])

    let buf = makeMidi({ format: 1, division: 480, tracks: [tempoTrack, rightHand, leftHand] })
    let song = parseMidiFile(buf)

    expect(song instanceof MultiTrackSong).toBe(true)
    expect(song.metadata.bpm).toBe(90)
    expect(song.metadata.beatsPerMeasure).toBe(3)
    expect(song.metadata.timeSignature).toEqual([3, 4])
    expect(song.metadata.keySignature).toBe(-1)
    expect(song.metadata.hasFingering).toBe(true)
    expect(song.metadata.title).toBe("Simple Song")

    // Empty tempo track is skipped, leaving 2 tracks
    expect(song.tracks.length).toBe(2)
    expect(song.tracks[0].trackName).toBe("Right Hand")
    expect(song.tracks[0].hand).toBe("right")
    expect(song.tracks[0].fittingStaff()).toBe("treble")

    expect(song.tracks[1].trackName).toBe("Left Hand")
    expect(song.tracks[1].hand).toBe("left")
    expect(song.tracks[1].fittingStaff()).toBe("bass")

    // Verify note spelling uses music.js octave convention (MIDI 60 -> C5) and flat key spelling
    expect(song.tracks[0][0].note).toBe("C5")
    expect(song.tracks[0][0].start).toBe(0)
    expect(song.tracks[0][0].duration).toBe(1)
    expect(song.tracks[0][0].finger).toBe(1)
    expect(song.tracks[0][0].printedFinger).toBe(true)
    expect(song.tracks[0][0].trackIdx).toBe(0)

    expect(song.tracks[0][1].note).toBe("Bb5")
    expect(song.tracks[0][1].start).toBe(1)
    expect(song.tracks[0][1].duration).toBe(0.5)
    expect(song.tracks[0][1].finger).toBe(4)
    expect(song.tracks[0][1].printedFinger).toBeUndefined()

    expect(song.tracks[1][0].note).toBe("F3")
    expect(song.tracks[1][0].duration).toBe(2)
    expect(song.tracks[1][0].trackIdx).toBe(1)
  })

  it("handles running status, format 0 multi-channel split, and skips drum channel 10", function() {
    let track = makeTrack([
      // Channel 0 (RH): C5 -> E5 using running status
      [...vlq(0), 0x90, 60, 100],
      [...vlq(480), 60, 0], // running status 0x90 vel 0
      [...vlq(0), 64, 95], // running status 0x90
      [...vlq(480), 64, 0],
      // Channel 1 (LH): C4
      [...vlq(0), 0x91, 48, 80],
      [...vlq(480), 48, 0],
      // Channel 9 (GM drums): should be skipped by default
      [...vlq(0), 0x99, 36, 120],
      [...vlq(240), 36, 0],
    ])

    let buf = makeMidi({ format: 0, division: 480, tracks: [track] })
    let song = parseMidiFile(buf)

    expect(song.tracks.length).toBe(2)
    expect(song.length).toBe(3)
    expect(song.tracks[0].hand).toBe("right")
    expect(song.tracks[1].hand).toBe("left")
    expect(song.tracks[0].map(n => n.note)).toEqual(["C5", "E5"])
    expect(song.tracks[1].map(n => n.note)).toEqual(["C4"])
  })

  it("leaves single-track piano MIDI without forced clef so grand staff is chosen when needed", function() {
    let track = makeTrack([
      [...vlq(0), 0x90, 48, 90], // C4
      [...vlq(240), 0x80, 48, 0],
      [...vlq(0), 0x90, 72, 90], // C6
      [...vlq(240), 0x80, 72, 0],
    ])

    let song = parseMidiFile(makeMidi({ format: 0, division: 240, tracks: [track] }))
    expect(song.tracks.length).toBe(1)
    expect(song.tracks[0].cleffs).toBeUndefined()
    expect(song.tracks[0].fittingStaff()).toBe("grand")
  })

  it("normalizes 7-sharp and 7-flat key signatures enharmonically", function() {
    expect(normalizeKeySignatureCount(-7)).toBe(5)
    expect(normalizeKeySignatureCount(7)).toBe(-5)
    expect(normalizeKeySignatureCount(-3)).toBe(-3)
    expect(normalizeKeySignatureCount(4)).toBe(4)

    let track = makeTrack([
      meta(0, 0x59, [0x07, 0x00]), // C# major (+7) -> mapped to -5 (Db major)
      [...vlq(0), 0x90, 61, 90], // C#/Db5
      [...vlq(480), 0x80, 61, 0],
    ])
    let song = parseMidiFile(makeMidi({ format: 0, division: 480, tracks: [track] }))
    expect(song.metadata.keySignature).toBe(-5)
    expect(song[0].note).toBe("Db5")
  })

  it("handles 6/8 time signature and SysEx events gracefully", function() {
    let track = makeTrack([
      meta(0, 0x58, [6, 3, 24, 8]), // 6/8 -> 3 quarter-note beats per measure
      [...vlq(0), 0xf0, ...vlq(3), 0x7e, 0x7f, 0xf7], // SysEx
      [...vlq(0), 0x90, 67, 90],
      [...vlq(240), 0x80, 67, 0],
    ])
    let song = parseMidiFile(makeMidi({ format: 0, division: 480, tracks: [track] }))
    expect(song.metadata.timeSignature).toEqual([6, 8])
    expect(song.metadata.beatsPerMeasure).toBe(3)
    expect(song.length).toBe(1)
  })

  it("computes summary statistics and difficulty estimate", function() {
    let track = makeTrack([
      meta(0, 0x51, [0x07, 0xa1, 0x20]), // 120 BPM
      [...vlq(0), 0x90, 60, 100],
      [...vlq(0), 0x90, 64, 100],
      [...vlq(0), 0x90, 67, 100],
      [...vlq(480), 0x80, 60, 0],
      [...vlq(0), 0x80, 64, 0],
      [...vlq(0), 0x80, 67, 0],
    ])
    let song = parseMidiFile(makeMidi({ format: 0, division: 480, tracks: [track] }))
    let summary = summarizeMidiSong(song)

    expect(summary.notesCount).toBe(3)
    expect(summary.beatsDuration).toBe(1)
    expect(summary.bpm).toBe(120)
    expect(summary.trackCount).toBe(1)
    expect(summary.estimatedDifficulty).toBeGreaterThanOrEqual(1)
    expect(summary.estimatedDifficulty).toBeLessThanOrEqual(10)
  })

  it("rejects invalid headers, SMPTE timecode, and empty/drum-only files", function() {
    expect(() => parseMidiFile(new Uint8Array([1, 2, 3]))).toThrowError(/too short/)
    expect(() => parseMidiFile(new Uint8Array(20))).toThrowError(/MThd/)

    // SMPTE division (bit 15 set: 0xe728)
    let smpte = makeMidi({ format: 0, division: 0xe728, tracks: [makeTrack([])] })
    expect(() => parseMidiFile(smpte)).toThrowError(/SMPTE/)

    // Drum-only track
    let drumsOnly = makeTrack([
      [...vlq(0), 0x99, 38, 100],
      [...vlq(480), 0x89, 38, 0],
    ])
    expect(() => parseMidiFile(makeMidi({ format: 0, division: 480, tracks: [drumsOnly] })))
      .toThrowError(/No playable notes/)
  })
})

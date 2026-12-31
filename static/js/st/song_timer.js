
// this is used to play the play along page

export default class SongTimer {
  constructor(opts={}) {
    this.beat = 0
    this.running = false
    this.song = opts.song
    this.playingNotes = []
    this.countInTargetBeat = null

    for (let cb of ["onUpdate", "onNoteStart", "onNoteStop"]) {
      if (opts[cb]) {
        this[cb] = opts[cb]
      }
    }
  }

  getSortedSongNotes() {
    if (!this.song) {
      console.warn("no song on timer")
      return
    }

    if (!this.sortedSongNotes) {
      this.sortedSongNotes = [...this.song]
      this.sortedSongNotes.sort((a,b) => a.start - b.start)
    }

    return this.sortedSongNotes
  }

  // search offset start location for the given beat in sorted notes
  findSearchOffset(beat, startAt=0) {
    let sortedNotes = this.getSortedSongNotes()
    if (!sortedNotes) return

    for (let i = startAt; i < sortedNotes.length; i++) {
      let note = sortedNotes[i]
      if (note.start >= beat) {
        return i
      }
    }

    return sortedNotes.length
  }

  onUpdate(beat) {
  }

  onNoteStart(note) {
  }

  onNoteStop(note) {
  }

  beatsToSeconds(beats) {
    return beats / this.bpm * 60
  }

  secondsToBeats(sec) {
    return sec / 60 * this.bpm
  }

  setBpm(bpm) {
    this.bpm = bpm
  }

  isCountingIn() {
    return this.countInTargetBeat != null && this.beat < this.countInTargetBeat
  }

  pause() {
    this.running = false
    delete this.frameUpdate
    this.clearPlayingNotes()
    if (this.countInTargetBeat != null && this.beat < this.countInTargetBeat) {
      let target = this.countInTargetBeat
      this.countInTargetBeat = null
      this.beat = target
      this.onUpdate(this.beat)
    } else {
      this.countInTargetBeat = null
    }
  }

  reset(beat=0) {
    this.running = false
    delete this.frameUpdate
    this.countInTargetBeat = null
    this.clearPlayingNotes()
    this.beat = beat
    this.onUpdate(this.beat);
  }

  scrub(amount) {
    this.countInTargetBeat = null
    this.beat += amount
    this.beat = Math.max(0, this.beat)
    this.clearPlayingNotes()
    this.onUpdate(this.beat);
  }

  restart() {
    this.seek(0)
  }

  seek(position) {
    this.countInTargetBeat = null
    this.beat = position
    this.beat = Math.max(0, this.beat)
    this.clearPlayingNotes()
    this.onUpdate(this.beat);
  }

  // should be called whenever we stop, scrub, or mute tracks
  clearPlayingNotes(predicate=null) {
    if (!this.playingNotes.length) {
      return
    }

    if (!predicate) {
      for (let note of this.playingNotes) {
        this.onNoteStop(note)
      }
      this.playingNotes = []
      return
    }

    let remaining = []
    for (let note of this.playingNotes) {
      if (predicate(note)) {
        this.onNoteStop(note)
      } else {
        remaining.push(note)
      }
    }
    this.playingNotes = remaining
  }

  start(bpm=60, opts={}) {
    if (this.running) {
      console.warn("attempted to start timer while running again")
      return
    }

    if (bpm) {
      this.bpm = bpm
    }

    let countInBeats = opts && opts.countInBeats > 0 ? opts.countInBeats : 0
    let targetBeat = opts && opts.targetBeat != null ? opts.targetBeat : this.beat

    if (countInBeats > 0) {
      this.countInTargetBeat = targetBeat
      this.beat = targetBeat - countInBeats
    } else {
      this.countInTargetBeat = null
    }

    let lastFrame = performance.now()
    let lastBeat = this.beat

    let searchOffset = this.findSearchOffset(
      this.countInTargetBeat != null ? this.countInTargetBeat : this.beat
    )

    let frameUpdate = time => {
      let dt = (time - lastFrame) / 1000
      lastFrame = time

      if (!this.running) { return }
      if (dt == 0) { return }

      // a new timer was started
      if (frameUpdate != this.frameUpdate) { return }

      if (lastBeat != this.beat) {
        // there was a seek, update position
        searchOffset = this.findSearchOffset(
          this.countInTargetBeat != null ? this.countInTargetBeat : this.beat
        )
      }

      this.beat += this.bpm * dt / 60
      lastBeat = this.beat

      if (this.countInTargetBeat != null && this.beat >= this.countInTargetBeat) {
        this.countInTargetBeat = null
      }

      // see if any notes have stopped
      if (this.song && this.playingNotes.length) {
        let stopped = 0
        for (let i = 0; i < this.playingNotes.length; i++) {
          let note = this.playingNotes[i]
          if (this.beat >= note.start + note.duration) {
            this.playingNotes[i] = null
            stopped += 1
            this.onNoteStop(note)
          }
        }

        if (stopped > 0) {
          this.playingNotes = this.playingNotes.filter(n => n)
        }
      }

      // see if any new notes have turned on (skipped while counting in)
      if (this.countInTargetBeat == null && searchOffset != null) {
        let sortedNotes = this.getSortedSongNotes()
        for (let i = searchOffset; i < sortedNotes.length; i++) {
          let note = sortedNotes[i]
          if (note.start <= this.beat) {
            searchOffset += 1
            this.playingNotes.push(note)
            this.onNoteStart(note)
          } else {
            break
          }
        }
      }

      this.onUpdate(this.beat);
      window.requestAnimationFrame(frameUpdate);
    }

    this.running = true
    this.frameUpdate = frameUpdate
    if (countInBeats > 0) {
      this.onUpdate(this.beat)
    }
    window.requestAnimationFrame(frameUpdate);
  }
}

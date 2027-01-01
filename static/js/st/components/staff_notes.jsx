import * as React from "react"

import * as types from "prop-types"
import {parseNote, noteStaffOffset, MIDDLE_C_PITCH} from "st/music"
import {columnFingering, fingerPlace, needsHands} from "st/fingering"
import {t} from "st/i18n"
import classNames from "classnames"

import {SongNoteList, SongNote} from "st/song_note_list"
import LedgerLines from "st/components/staff/ledger_lines"
import WholeNotes from "st/components/staff/whole_notes"
import styles from "st/components/staff.module.css"

// The clef and the key signature need more room when the notes are larger. They already have
// enough when the notes are smaller
export const staffSpread = scale => Math.max(1, scale || 1)

const keySignatureWidth = (keySignature, scale) => {
  let count = Math.abs(keySignature.count)
  return count > 0 ? (count * 20 + 20) * staffSpread(scale) : 0
}

// where the first note is on the staff, see .staff_notes in the styles
export const firstNoteLeft = (keySignature, scale) =>
  120 * staffSpread(scale) + keySignatureWidth(keySignature, scale)

// the width of a whole note
export const HEAD_WIDTH = 40

export default class StaffNotes extends React.Component {
  static propTypes = {
    keySignature: types.object.isRequired,
    noteWidth: types.number.isRequired,
    notes: types.array.isRequired,

    upperRow: types.number.isRequired,
    lowerRow: types.number.isRequired,
    heldNotes: types.object.isRequired,
    noteShaking: types.bool,
    scale: types.number,

    staffHand: types.string,
    showHands: types.bool,
    showFingers: types.bool,
  }

  render() {
    let [songNotes, noteClasses] = this.convertToSongNotes()
    let heldSongNotes = this.convertHeldToSongNotes()

    let offsetLeft = keySignatureWidth(this.props.keySignature, this.props.scale)

    return <div ref="notes" className={this.classNames()}>
      <LedgerLines key="ledger_lines"
        offsetLeft={offsetLeft}
        keySignature={this.props.keySignature}
        upperRow={this.props.upperRow}
        lowerRow={this.props.lowerRow}
        notes={songNotes.concat(heldSongNotes)}
        pixelsPerBeat={this.props.noteWidth}
      />

      <WholeNotes key="notes"
        offsetLeft={offsetLeft}
        keySignature={this.props.keySignature}
        upperRow={this.props.upperRow}
        lowerRow={this.props.lowerRow}
        notes={songNotes}
        noteClasses={noteClasses}
        pixelsPerBeat={this.props.noteWidth}
      />

      <WholeNotes key="held_notes"
        offsetLeft={offsetLeft}
        keySignature={this.props.keySignature}
        upperRow={this.props.upperRow}
        lowerRow={this.props.lowerRow}
        notes={heldSongNotes}
        staticNoteClasses={styles.held}
        pixelsPerBeat={this.props.noteWidth}
      />

      {this.renderAnnotations()}
      {this.renderFingering(offsetLeft)}
    </div>
  }

  convertHeldToSongNotes() {
    if (!this.props.heldNotes) {
      return []
    }

    let notes = new SongNoteList()
    let dur = HEAD_WIDTH * staffSpread(this.props.scale) / this.props.noteWidth

    // notes that are held down but aren't correct
    Object.keys(this.props.heldNotes)
      .filter((note) => !this.props.notes.inHead(note))
      .forEach((note, idx) => {
        notes.push(new SongNote(note, 0, dur))
      })

    return this.filterVisibleNotes(notes)
  }

  // filter notes so only the ones visible for this staff returned
  filterVisibleNotes(notes) {
    if (notes.length == 0) {
      return notes
    }

    if (!this.props.filterPitch) {
      return notes
    }

    let out = new SongNoteList()
    notes.forEach(n => {
      let pitch = parseNote(n.note)
      if (this.props.filterPitch(pitch)) {
        out.push(n)
      }
    })

    return out
  }

  convertToSongNotes() {
    let notes = new SongNoteList()
    let beat = 0
    let dur = HEAD_WIDTH * staffSpread(this.props.scale) / this.props.noteWidth

    let noteClasses = {}

    let toRow = n =>
      noteStaffOffset(this.props.keySignature.enharmonic(n))

    let appendClass = (note, cls) => {
      let mappedClass = styles[cls] || cls
      if (noteClasses[note.id]) {
        noteClasses[note.id].push(mappedClass)
      } else {
        noteClasses[note.id] = [mappedClass]
      }
    }

    this.props.notes.forEach((column, columnIdx) => {
      let withClasses = (note) => {
        if (columnIdx == 0) {
          if (this.props.noteShaking) {
            appendClass(note, "noteshake")
          }

          if (this.props.heldNotes[note.note]) {
            appendClass(note, "held")
          }
        }

        return note
      }

      if (Array.isArray(column)) {
        let tuples = column.map(n =>
          [toRow(n), n]
        )

        let lastRow = null
        let offset = 0
        tuples.forEach(([row, n]) => {
          if (lastRow && Math.abs(lastRow - row) == 1) {
            if (offset == 0) {
              offset = 1
            } else {
              offset = 0
            }
          } else {
            offset = 0
          }

          let sNote = new SongNote(n, beat, dur)

          if (offset == 1) {
            appendClass(sNote, "group_offset")
          }

          lastRow = row
          notes.push(withClasses(sNote))
        })

      } else {
        notes.push(withClasses(new SongNote(column, beat, dur)))
      }

      beat += 1
    })

    return [this.filterVisibleNotes(notes), noteClasses]
  }

  classNames()  {
    return styles.staff_notes
  }

  setOffset(amount) {
    this.refs.notes.style.transform = `translate3d(${amount}px, 0, 0)`;
  }

  // finger numbers, and the hands beside the notes where it's not clear
  renderFingering(offsetLeft) {
    let {notes, keySignature, staffHand, showHands, showFingers, filterPitch} = this.props

    if (!showHands && !showFingers) {
      return null
    }

    let toRow = note => noteStaffOffset(keySignature.enharmonic(note))

    return [...notes].flatMap((column, idx) => {
      let fingering = columnFingering(column, staffHand)
      let visible = fingering.filter(({note}) => !filterPitch || filterPitch(parseNote(note)))
      let showHand = showHands && needsHands(notes, idx, staffHand)

      let rows = new Set(visible.map(({note}) => toRow(note)))

      return visible.map(({note, hand, finger}) => {
        let row = toRow(note)
        // one of two notes in neighboring rows is moved to the right, see convertToSongNotes
        let hasOffset = rows.has(row - 1) || rows.has(row + 1)

        let place = fingerPlace(fingering, hand)
        let number = showFingers && finger &&
          <span className={classNames(styles.finger, styles[`finger_${place}`])}>{finger}</span>

        if (!showHand && !number) {
          return null
        }

        let style = {
          top: `${Math.floor((this.props.upperRow - row) * 25/2)}%`,
          left: `${offsetLeft + idx * this.props.noteWidth}px`,
        }

        return <div key={`${idx}-${note}`} style={style} className={styles.fingering}>
          <img className={styles.fingering_spacer} src="/static/svg/noteheads.s0.svg" />
          {place != "beside" && number}
          <span className={classNames(styles.beside, { [styles.after_offset]: hasOffset })}>
            {place == "beside" && number}
            {showHand && <span className={styles.hand}>
              {hand == "right" ? t("hand.right_short") : t("hand.left_short")}
            </span>}
          </span>
        </div>
      })
    })
  }

  renderAnnotations() {
    if (this.props.showAnnotations === false) {
      return null
    }

    let out = []
    this.props.notes.forEach((column, idx) => {
      // it's the finger for the first note, not needed when there's one for every note
      if (column.annotation && !(this.props.showFingers && column.fingering)) {
        let style = {
          top: "-60%",
          left: `${idx * this.props.noteWidth}px`
        }
        out.push(<div
          style={style}
          className={styles.annotation}
          key={`annotation-${idx}`}>
          {column.annotation}
        </div>)
      }
    })

    return out
  }
}

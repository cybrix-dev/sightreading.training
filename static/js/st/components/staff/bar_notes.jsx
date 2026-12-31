
import * as React from "react"
import classNames from "classnames"
import {noteStaffOffset} from "st/music"

import * as types from "prop-types"
import {BAR_LEFT_OFFSET} from "st/song_notation"
import {formatNoteResultTooltip} from "st/play_along_timing"
import {t} from "st/i18n"
import styles from "st/components/staff.module.css"

export default class BarNotes extends React.PureComponent {
  static defaultProps = {
    heldNotes: {},
    noteResults: null,
    offsetLeft: 0,
  }

  static propTypes = {
    notes: types.array.isRequired,
    heldNotes: types.object.isRequired,
    noteResults: types.object,
    offsetLeft: types.number.isRequired,
  }

  render() {
    let out = this.props.notes.map((note, idx) => this.renderNote(note, idx))

    if (out.length) {
      return out
    }

    return null
  }

  renderNote(note, idx) {
    const key = this.props.keySignature
    let noteName = key ? key.enharmonic(note.note) : note.note

    let pixelsPerBeat = this.props.pixelsPerBeat
    let row = noteStaffOffset(noteName)

    let fromTop = this.props.upperRow - row
    let fromLeft = note.getStart() * pixelsPerBeat + BAR_LEFT_OFFSET
    let width = Math.max(10, note.getRenderStop() * pixelsPerBeat - fromLeft - 2)

    let accidentals = key.accidentalsForNote(noteName)

    let style = {
      top: `${Math.floor(fromTop * 25 / 2)}%`,
      left: `${this.props.offsetLeft + fromLeft}px`,
      width: `${width}px`
    }

    let outsideLoop = false

    if (this.props.loopLeft != null && this.props.loopRight != null && this.props.loopRight > this.props.loopLeft) {
      outsideLoop = note.getStart() < this.props.loopLeft || note.getStart() >= this.props.loopRight
    }

    let held = this.props.heldNotes[note.id]
    let judged = this.props.noteResults && note.uid != null ? this.props.noteResults[note.uid] : null
    let res = judged ? judged.result : null
    let noteKey = note.uid != null ? `bar-${note.uid}` : `bar-note-${idx}`
    let tooltip = judged ? formatNoteResultTooltip(noteName, judged, t) : noteName

    return <div
      className={classNames(styles.note_bar, {
        [styles.is_flat]: accidentals == -1,
        [styles.is_sharp]: accidentals == 1,
        [styles.is_natural]: accidentals == 0,
        [styles.held]: held,
        [styles.result_right]: res === "right",
        [styles.result_off]: res === "early" || res === "late",
        [styles.result_wrong]: res === "wrong",
        [styles.result_missed]: res === "missed",
        [styles.result_short]: Boolean(judged && judged.isShort),
        [styles.outside_loop]: outsideLoop,
      })}
      title={tooltip}
      style={style}
      key={noteKey}></div>
  }
}

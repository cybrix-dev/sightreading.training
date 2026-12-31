
import * as React from "react"
import classNames from "classnames"
import {noteStaffOffset} from "st/music"

import * as types from "prop-types"
import styles from "st/components/staff.module.css"

export default class BarNotes extends React.PureComponent {
  static defaultProps = {
    heldNotes: {},
    offsetLeft: 0,
  }

  static propTypes = {
    notes: types.array.isRequired,
    heldNotes: types.object.isRequired,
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
    let fromLeft = note.getStart() * pixelsPerBeat + 2
    let width = Math.max(4, note.getRenderStop() * pixelsPerBeat - fromLeft - 4)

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
    let noteKey = note.uid != null ? `bar-${note.uid}` : `bar-note-${idx}`

    return <div
      className={classNames(styles.note_bar, {
        [styles.is_flat]: accidentals == -1,
        [styles.is_sharp]: accidentals == 1,
        [styles.is_natural]: accidentals == 0,
        [styles.held]: held,
        [styles.outside_loop]: outsideLoop,
      })}
      title={noteName}
      style={style}
      key={noteKey}></div>
  }
}

import * as React from "react"
import classNames from "classnames"
import {noteStaffOffset} from "st/music"

import * as types from "prop-types"
import {HEAD_CENTER_OFFSET} from "st/song_notation"
import styles from "st/components/staff.module.css"

const COMPACT_LEDGER_HALF_WIDTH = 20 // px around notehead center in musical notation mode
const COMPACT_LEDGER_CENTER_OFFSET = HEAD_CENTER_OFFSET

export default class LedgerLines extends React.PureComponent {
  static propTypes = {
    notes: types.array.isRequired,
    keySignature: types.object,
    upperRow: types.number,
    lowerRow: types.number,
    pixelsPerBeat: types.number,
    offsetLeft: types.number,
    compact: types.bool,
  }

  render() {
    let out = []
    let append = line => out.push(line)

    this.props.notes.forEach((note, idx) => {
      let lines = this.renderLedgerLinesForNote(note, idx)

      if (lines != null) {
        lines.forEach(append)
      }
    })

    if (out.length) {
      return out
    }

    return null
  }

  renderLedgerLinesForNote(note, idx) {
    const props = this.props

    // use the same spelling as the drawn note, eg. A#4 is drawn as Bb4 in flat keys
    let noteName = props.keySignature ? props.keySignature.enharmonic(note.note) : note.note
    let offset = noteStaffOffset(noteName)
    let outside = offset > props.upperRow || offset < props.lowerRow
    if (!outside) {
      return
    }

    let letterDelta = 0
    let below = false

    // above
    if (offset > props.upperRow) {
      letterDelta = offset - props.upperRow
    }

    // below
    if (offset < props.lowerRow) {
      letterDelta = props.lowerRow - offset
      below = true
    }

    let numLines = Math.floor(letterDelta / 2)

    let lines = []

    let offsetLeft = props.offsetLeft || 0
    let left
    let width

    if (props.compact) {
      let center = offsetLeft + COMPACT_LEDGER_CENTER_OFFSET + note.getStart() * props.pixelsPerBeat
      left = center - COMPACT_LEDGER_HALF_WIDTH
      width = COMPACT_LEDGER_HALF_WIDTH * 2
    } else {
      left = offsetLeft + note.getStart() * props.pixelsPerBeat - 10
      let right = offsetLeft + note.getStop() * props.pixelsPerBeat + 10
      width = Math.max(24, right - left)
    }

    let baseKey = note.uid != null ? note.uid : idx

    for (let i = 0; i < numLines; i++) {
      let style = {
        left: `${left}px`,
        width: `${width}px`,
      }

      if (below) {
        style.top = `${100 + 25 * (i + 1)}%`
      } else {
        style.bottom = `${100 + 25 * (i + 1)}%`
      }

      lines.push(<div
        key={`leger-${baseKey}-${i}`}
        className={classNames(styles.ledger_line, {
          [styles.above]: !below,
          [styles.below]: below
        })}
        style={style} />)
    }

    return lines
  }
}

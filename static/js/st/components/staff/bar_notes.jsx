
import * as React from "react"
import classNames from "classnames"
import {noteStaffOffset} from "st/music"
import {noteLabel} from "st/note_labels"

import * as types from "prop-types"
import {BAR_LEFT_OFFSET} from "st/song_notation"
import {formatNoteResultTooltip} from "st/play_along_timing"
import {t} from "st/i18n"
import styles from "st/components/staff.module.css"

export default class BarNotes extends React.PureComponent {
  static defaultProps = {
    heldNotes: {},
    noteResults: null,
    restResults: null,
    rests: null,
    extraHits: null,
    offsetLeft: 0,
  }

  static propTypes = {
    notes: types.array.isRequired,
    heldNotes: types.object.isRequired,
    noteResults: types.object,
    restResults: types.object,
    rests: types.array,
    extraHits: types.array,
    offsetLeft: types.number.isRequired,
  }

  render() {
    let out = this.props.notes.map((note, idx) => this.renderNote(note, idx))
    let extras = this.renderExtraHits()
    if (extras && extras.length) {
      out = out.concat(extras)
    }
    let ringingRests = this.renderRingingRests()
    if (ringingRests && ringingRests.length) {
      out = out.concat(ringingRests)
    }

    if (out.length) {
      return out
    }

    return null
  }

  renderRingingRests() {
    let { rests, restResults, pixelsPerBeat, offsetLeft } = this.props
    if (!rests || !rests.length || !restResults) {
      return null
    }
    let out = []
    for (let rest of rests) {
      if (!rest.uid || !restResults[rest.uid]?.isRinging) {
        continue
      }
      let leftPx = offsetLeft + rest.start * pixelsPerBeat + BAR_LEFT_OFFSET
      out.push(
        <div
          key={`ringing-rest-${rest.uid}`}
          className={styles.ringing_rest_badge}
          style={{ left: `${leftPx}px` }}
          title={t("note_run.ringing_tooltip")}
        >
          {t("note_run.ringing_label")}
        </div>
      )
    }
    return out
  }

  renderPlayedWrongBar(playedNote, leftPx, widthPx, key) {
    if (!playedNote) {
      return null
    }
    const keySig = this.props.keySignature
    let spelled = keySig ? keySig.enharmonic(playedNote) : playedNote
    let playedRow = noteStaffOffset(spelled)
    let inPlotRange = playedRow >= this.props.lowerRow - 10 && playedRow <= this.props.upperRow + 10
    if (!inPlotRange) {
      return null
    }
    let fromTop = this.props.upperRow - playedRow
    let label = noteLabel(spelled)
    let style = {
      top: `${Math.floor(fromTop * 25 / 2)}%`,
      left: `${leftPx}px`,
      width: `${Math.max(18, Math.min(widthPx, 48))}px`,
    }
    return (
      <div
        key={key}
        style={style}
        className={classNames(styles.note_bar, styles.played_wrong_bar)}
      >
        <span className={styles.played_wrong_label}>{label}</span>
      </div>
    )
  }

  renderExtraHits() {
    let { extraHits, pixelsPerBeat, offsetLeft } = this.props
    if (!extraHits || !extraHits.length) {
      return null
    }

    return extraHits.map((hit, idx) => {
      let leftPx = offsetLeft + hit.beat * pixelsPerBeat + BAR_LEFT_OFFSET
      return this.renderPlayedWrongBar(hit.note, leftPx, 28, `extra-bar-${hit.id || idx}`)
    })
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
    let wrongBar = res === "wrong" && judged?.played
      ? this.renderPlayedWrongBar(
          judged.played,
          this.props.offsetLeft + fromLeft,
          width,
          `wrong-bar-${noteKey}`
        )
      : null

    let shortPenalized = Boolean(judged && judged.shortPenalized)
    let expectedEl = <div
      className={classNames(styles.note_bar, {
        [styles.is_flat]: accidentals == -1,
        [styles.is_sharp]: accidentals == 1,
        [styles.is_natural]: accidentals == 0,
        [styles.held]: held,
        [styles.result_right]: res === "right" && !shortPenalized,
        [styles.result_off]: res === "early" || res === "late" || (res === "right" && shortPenalized),
        [styles.result_wrong]: res === "wrong",
        [styles.result_missed]: res === "missed",
        [styles.result_short]: Boolean(judged && judged.isShort),
        [styles.outside_loop]: outsideLoop,
      })}
      title={tooltip}
      style={style}
      key={noteKey}>
        {shortPenalized ? (
          <span className={styles.played_short_label}>{t("note_run.short_label")}</span>
        ) : null}
      </div>

    if (!wrongBar) {
      return expectedEl
    }

    return (
      <React.Fragment key={`wrap-${noteKey}`}>
        {expectedEl}
        {wrongBar}
      </React.Fragment>
    )
  }
}

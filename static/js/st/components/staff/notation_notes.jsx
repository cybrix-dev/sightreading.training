import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import {WHOLE_NOTE, HALF_NOTE, QUARTER_NOTE, FLAT, NATURAL} from "st/staff_assets"
import {noteStaffOffset} from "st/music"
import {noteLabel} from "st/note_labels"
import {STAFF_UNIT, HEAD_CENTER_OFFSET, layoutSongNotation} from "st/song_notation"
import {formatNoteResultTooltip} from "st/play_along_timing"
import {t} from "st/i18n"
import styles from "st/components/staff.module.css"

const HEAD_HEIGHT = 23 // px (fits cleanly inside 30px staff spacing)
const STEM_WIDTH = 2.2
const BEAM_HEIGHT = 7
const BEAM_DISTANCE = 12

// Standard single flag in unit space (scaled by HEAD_HEIGHT)
const FLAG_PATH = "M0 0C.05 .65 .35 .95 .65 1.28C1.02 1.7 1.15 2.25 .86 3.08C.83 3.16 .75 3.13 .77 3.05C.97 2.35 .82 1.92 .48 1.6C.3 1.43 .12 1.25 0 1.18Z"

// Standard rest paths in unit space (matching st/components/rhythm_staff)
const QUARTER_REST_PATH = "M-.25 -1.48C-.23 -1.53 -.17 -1.53 -.13 -1.48L.38 -.77C.43 -.7 .42 -.63 .37 -.56C.13 -.28 .03 -.1 .16 .1C.25 .25 .4 .45 .5 .61C.55 .69 .5 .75 .41 .71C.17 .6 -.05 .6 -.11 .8C-.17 1.02 0 1.24 .17 1.4C.23 1.46 .17 1.52 .1 1.48C-.2 1.32 -.49 1.04 -.47 .72C-.45 .44 -.15 .34 .11 .42L-.49 -.34C-.54 -.42 -.53 -.48 -.47 -.54C-.15 -.8 -.06 -1.02 -.21 -1.28C-.27 -1.36 -.28 -1.42 -.25 -1.48Z"
const EIGHTH_REST_PATH = "M-.3 -.7A.22 .22 0 1 0 -.12 -.3C.1 -.3 .22 -.38 .33 -.52L-.12 .98C-.1 1.03 .02 1.03 .05 .98L.52 -.66C.53 -.72 .45 -.75 .41 -.69C.27 -.51 .12 -.43 -.06 -.45A.22 .22 0 0 0 -.3 -.7Z"

// Crisp vector sharp glyph centered at (0, 0) in unit space (height ~2.4 units)
const SHARP_GLYPH = (x, y) => (
  <g key={`sharp-${x}-${y}`} transform={`translate(${x} ${y}) scale(${HEAD_HEIGHT * 0.9})`}>
    <rect x={-0.32} y={-1.15} width={0.14} height={2.35} />
    <rect x={0.18} y={-1.25} width={0.14} height={2.35} />
    <polygon points="-0.56,-0.25 0.56,-0.55 0.56,-0.22 -0.56,0.08" />
    <polygon points="-0.56,0.45 0.56,0.15 0.56,0.48 -0.56,0.78" />
  </g>
)

function headAssetForValue(value) {
  if (value === 1) return WHOLE_NOTE
  if (value === 2) return HALF_NOTE
  return QUARTER_NOTE
}

function headWidthForAsset(asset) {
  let w = Number(asset.props.width) || 73
  let h = Number(asset.props.height) || 62
  return HEAD_HEIGHT * (w / h)
}

export default class NotationNotes extends React.PureComponent {
  static defaultProps = {
    heldNotes: {},
    noteResults: null,
    restResults: null,
    rests: null,
    extraHits: null,
    offsetLeft: 0,
    beatsPerMeasure: 4,
  }

  static propTypes = {
    notes: types.array.isRequired,
    rests: types.array,
    extraHits: types.array,
    keySignature: types.object.isRequired,
    upperRow: types.number.isRequired,
    lowerRow: types.number.isRequired,
    pixelsPerBeat: types.number.isRequired,
    offsetLeft: types.number.isRequired,
    beatsPerMeasure: types.number,
    heldNotes: types.object.isRequired,
    noteResults: types.object,
    restResults: types.object,
    loopLeft: types.number,
    loopRight: types.number,
    accidentalMap: types.object,
  }

  isOutsideLoop(start) {
    let { loopLeft, loopRight } = this.props
    if (loopLeft == null || loopRight == null || loopRight <= loopLeft) {
      return false
    }
    return start < loopLeft || start >= loopRight
  }

  renderAccidental(accidental, x, y) {
    if (accidental == null) {
      return null
    }
    if (accidental === 1) {
      return SHARP_GLYPH(x - 16, y)
    }
    if (accidental === -1) {
      let h = HEAD_HEIGHT * 1.9
      let w = h * (39 / 120)
      return React.cloneElement(FLAT, {
        key: `flat-${x}-${y}`,
        x: x - 16 - w / 2,
        y: y - h * 0.72,
        width: w,
        height: h,
      })
    }
    if (accidental === 0) {
      let h = HEAD_HEIGHT * 2.1
      let w = h * (33 / 127)
      return React.cloneElement(NATURAL, {
        key: `nat-${x}-${y}`,
        x: x - 16 - w / 2,
        y: y - h * 0.5,
        width: w,
        height: h,
      })
    }
    return null
  }

  renderFlags(col, stemX, stemEndPx) {
    if (col.isBeamed || col.flagCount <= 0) {
      return null
    }
    let flags = []
    for (let f = 0; f < col.flagCount; f++) {
      let dy = col.stemDir < 0 ? f * 11 : -f * 11
      let transform = col.stemDir < 0
        ? `translate(${stemX} ${stemEndPx + dy}) scale(${HEAD_HEIGHT})`
        : `translate(${stemX} ${stemEndPx + dy}) scale(${HEAD_HEIGHT} ${-HEAD_HEIGHT * 0.82})`
      flags.push(<path key={`flag-${col.key}-${f}`} d={FLAG_PATH} transform={transform} />)
    }
    return flags
  }

  getResultBucket(entry) {
    if (!entry || !entry.result) return null
    if (entry.result === "right") return entry.shortPenalized ? "off" : "right"
    if (entry.result === "early" || entry.result === "late") return "off"
    if (entry.result === "wrong" || entry.result === "missed") return "wrong"
    return null
  }

  renderLedgerLinesForRow(row, cx, halfHead, keyPrefix) {
    let { upperRow, lowerRow } = this.props
    let lines = []
    let x1 = cx - halfHead - 5
    let x2 = cx + halfHead + 5

    if (row >= upperRow + 2) {
      for (let r = upperRow + 2; r <= row; r += 2) {
        let y = (upperRow - r) * 0.5 * STAFF_UNIT
        lines.push(<line key={`${keyPrefix}-u-${r}`} x1={x1} x2={x2} y1={y} y2={y} strokeWidth={2} />)
      }
    } else if (row <= lowerRow - 2) {
      for (let r = lowerRow - 2; r >= row; r -= 2) {
        let y = (upperRow - r) * 0.5 * STAFF_UNIT
        lines.push(<line key={`${keyPrefix}-l-${r}`} x1={x1} x2={x2} y1={y} y2={y} strokeWidth={2} />)
      }
    }

    return lines
  }

  renderPlayedWrongNote(playedNote, anchorX, expectedRow, key) {
    let { keySignature, upperRow, lowerRow } = this.props
    if (!playedNote) {
      return null
    }

    let spelled = keySignature ? keySignature.enharmonic(playedNote) : playedNote
    let playedRow = noteStaffOffset(spelled)
    let label = noteLabel(spelled)
    let headAsset = QUARTER_NOTE
    let headW = headWidthForAsset(headAsset)
    let halfHead = headW / 2

    // If the played pitch is within a reasonable range of this staff, draw its
    // ghost notehead (with ledger lines & accidental) at the played pitch plus its label.
    let inPlotRange = playedRow >= lowerRow - 10 && playedRow <= upperRow + 10
    if (!inPlotRange) {
      let fallbackY = expectedRow != null
        ? (upperRow - expectedRow) * 0.5 * STAFF_UNIT + HEAD_HEIGHT * 1.15
        : 2 * STAFF_UNIT
      return (
        <text
          key={`wrong-played-${key}`}
          className={styles.notation_wrong_label}
          x={anchorX}
          y={fallbackY}
        >
          {label}
        </text>
      )
    }

    let acc = keySignature ? keySignature.accidentalsForNote(spelled) : null
    let closeToExpected = expectedRow != null && Math.abs(playedRow - expectedRow) <= 1
    let cx = closeToExpected
      ? anchorX + headW * (acc != null ? 1.45 : 0.9)
      : anchorX
    let cy = (upperRow - playedRow) * 0.5 * STAFF_UNIT
    let placeAbove = expectedRow != null ? playedRow >= expectedRow : playedRow >= (upperRow + lowerRow) / 2
    let labelY = placeAbove ? cy - HEAD_HEIGHT * 0.8 : cy + HEAD_HEIGHT * 1.15

    return (
      <g key={`wrong-played-${key}`} className={styles.notation_wrong_played}>
        <g className={styles.notation_wrong_ghost}>
          {this.renderLedgerLinesForRow(playedRow, cx, halfHead, `wl-${key}`)}
          {this.renderAccidental(acc, cx - halfHead + 2, cy)}
          {React.cloneElement(headAsset, {
            x: cx - halfHead,
            y: cy - HEAD_HEIGHT / 2,
            width: headW,
            height: HEAD_HEIGHT,
          })}
        </g>
        <text className={styles.notation_wrong_label} x={cx} y={labelY}>
          {label}
        </text>
      </g>
    )
  }

  renderExtraHits() {
    let { extraHits, pixelsPerBeat, offsetLeft } = this.props
    if (!extraHits || !extraHits.length) {
      return null
    }

    return extraHits.map((hit, idx) => {
      let x = offsetLeft + HEAD_CENTER_OFFSET + hit.beat * pixelsPerBeat
      return this.renderPlayedWrongNote(hit.note, x, null, `extra-${hit.id || idx}`)
    })
  }

  renderColumn(col) {
    let { heldNotes, noteResults } = this.props
    let headAsset = headAssetForValue(col.value)
    let headW = headWidthForAsset(headAsset)
    let halfHead = headW / 2
    let stemX = col.stemDir < 0
      ? col.x + halfHead - STEM_WIDTH
      : col.x - halfHead

    let colOutside = this.isOutsideLoop(col.start)
    let buckets = col.notes.map(n => this.getResultBucket(noteResults ? noteResults[n.uid] : null))
    let sharedBucket = buckets.length > 0 && buckets[0] && buckets.every(b => b === buckets[0])
      ? buckets[0]
      : null
    let anyJudged = buckets.some(Boolean)
    let anyHeld = !anyJudged && col.notes.some(n => Boolean(heldNotes[n.note.id]))
    let colClass = classNames(styles.notation_column, {
      [styles.notation_held]: anyHeld,
      [styles.notation_result_right]: sharedBucket === "right",
      [styles.notation_result_off]: sharedBucket === "off",
      [styles.notation_result_wrong]: sharedBucket === "wrong",
      [styles.notation_outside_loop]: colOutside,
    })

    let stemStartPx = (col.stemDir < 0 ? col.maxY : col.minY) * STAFF_UNIT
    let stemEndPx = col.stemEndY * STAFF_UNIT
    let stemTop = Math.min(stemStartPx, stemEndPx)
    let stemHeight = Math.abs(stemEndPx - stemStartPx)

    return (
      <g key={col.key} className={colClass}>
        {col.hasStem ? (
          <rect
            x={stemX}
            y={stemTop}
            width={STEM_WIDTH}
            height={Math.max(4, stemHeight)}
          />
        ) : null}

        {this.renderFlags(col, stemX, stemEndPx)}

        {col.notes.map(item => {
          let judged = noteResults ? noteResults[item.uid] : null
          let bucket = this.getResultBucket(judged)
          let noteHeld = !bucket && Boolean(heldNotes[item.note.id])
          let cx = col.x + (item.headOffset || 0) * (headW - 1.5)
          let cy = item.y * STAFF_UNIT
          // Dots sit in a space, never directly on a staff line
          let onLine = Math.abs(item.y - Math.round(item.y)) < 0.01
          let dotCy = onLine ? cy - STAFF_UNIT * 0.45 : cy
          let dotCx = cx + halfHead + 9
          let tooltip = judged ? formatNoteResultTooltip(item.spelled, judged, t) : item.spelled

          let expectedRow = noteStaffOffset(item.spelled)
          let wrongPlayed = judged && judged.result === "wrong" && judged.played
            ? this.renderPlayedWrongNote(judged.played, col.x, expectedRow, item.uid)
            : null
          let shortLabelY = col.stemDir < 0
            ? cy + HEAD_HEIGHT * 1.15
            : cy - HEAD_HEIGHT * 0.85

          return (
            <React.Fragment key={item.uid}>
              <g
                className={classNames(styles.notation_notehead, {
                  [styles.notation_held]: noteHeld,
                  [styles.notation_result_right]: bucket === "right",
                  [styles.notation_result_off]: bucket === "off",
                  [styles.notation_result_wrong]: bucket === "wrong",
                })}
              >
                <title>{tooltip}</title>
                {this.renderAccidental(item.accidental, cx - halfHead + 2, cy)}
                {React.cloneElement(headAsset, {
                  x: cx - halfHead,
                  y: cy - HEAD_HEIGHT / 2,
                  width: headW,
                  height: HEAD_HEIGHT,
                })}
                {item.dotted ? <circle cx={dotCx} cy={dotCy} r={3.6} /> : null}
              </g>
              {judged && judged.shortPenalized ? (
                <text className={styles.notation_short_label} x={cx} y={shortLabelY}>
                  {t("note_run.short_label")}
                </text>
              ) : null}
              {wrongPlayed}
            </React.Fragment>
          )
        })}
      </g>
    )
  }

  renderRests() {
    let { rests, restResults, pixelsPerBeat, offsetLeft } = this.props
    if (!rests || !rests.length) {
      return null
    }

    let midY = 2 * STAFF_UNIT // middle staff line
    let scale = STAFF_UNIT * 0.92

    return rests.map((rest, idx) => {
      let x = offsetLeft + HEAD_CENTER_OFFSET + rest.start * pixelsPerBeat
      let outside = this.isOutsideLoop(rest.start)
      let isRinging = Boolean(restResults && rest.uid && restResults[rest.uid]?.isRinging)
      let key = rest.uid || `rest-${rest.start}-${rest.value}-${idx}`
      let cls = classNames(styles.notation_rest, {
        [styles.notation_outside_loop]: outside,
        [styles.notation_rest_ringing]: isRinging,
      })

      let glyph = null
      if (rest.value === 1) {
        // Whole rest hangs from 4th staff line (y = 1 * STAFF_UNIT)
        glyph = (
          <rect
            className={cls}
            x={x - 10}
            y={STAFF_UNIT}
            width={20}
            height={11}
          />
        )
      } else if (rest.value === 2) {
        // Half rest sits on middle staff line (y = 2 * STAFF_UNIT)
        glyph = (
          <rect
            className={cls}
            x={x - 10}
            y={midY - 11}
            width={20}
            height={11}
          />
        )
      } else if (rest.value === 4) {
        glyph = (
          <g className={cls} transform={`translate(${x} ${midY}) scale(${scale})`}>
            <path d={QUARTER_REST_PATH} />
          </g>
        )
      } else if (rest.value === 8) {
        glyph = (
          <g className={cls} transform={`translate(${x} ${midY}) scale(${scale})`}>
            <path d={EIGHTH_REST_PATH} />
          </g>
        )
      }

      if (!glyph) {
        return null
      }

      if (!isRinging) {
        return React.cloneElement(glyph, { key })
      }

      return (
        <g key={key} className={styles.notation_rest_group}>
          <title>{t("note_run.ringing_tooltip")}</title>
          {glyph}
          <text className={styles.notation_rest_ringing_label} x={x} y={-6}>
            {t("note_run.ringing_label")}
          </text>
        </g>
      )
    })
  }

  render() {
    let {
      notes,
      rests,
      extraHits,
      keySignature,
      upperRow,
      lowerRow,
      beatsPerMeasure,
      pixelsPerBeat,
      offsetLeft,
      accidentalMap,
    } = this.props

    if (
      (!notes || !notes.length) &&
      (!rests || !rests.length) &&
      (!extraHits || !extraHits.length)
    ) {
      return null
    }

    let { columns, beams } = notes && notes.length
      ? layoutSongNotation({
          notes,
          keySignature,
          upperRow,
          lowerRow,
          beatsPerMeasure,
          pixelsPerBeat,
          offsetLeft: offsetLeft + HEAD_CENTER_OFFSET,
          accidentalMap,
        })
      : { columns: [], beams: [] }

    let headW = headWidthForAsset(QUARTER_NOTE)
    let halfHead = headW / 2

    return (
      <svg className={styles.notation_layer} aria-hidden="true">
        {this.renderRests()}
        {this.renderExtraHits()}
        {columns.map(col => this.renderColumn(col))}
        {beams.map(beam => {
          let x = beam.stemDir < 0
            ? beam.fromX + halfHead - STEM_WIDTH
            : beam.fromX - halfHead
          let width = Math.max(STEM_WIDTH, beam.toX - beam.fromX + STEM_WIDTH)
          let baseY = beam.y * STAFF_UNIT
          let y = beam.stemDir < 0
            ? baseY + beam.level * BEAM_DISTANCE
            : baseY - BEAM_HEIGHT - beam.level * BEAM_DISTANCE
          let beamBeat = pixelsPerBeat > 0 ? (beam.fromX - (offsetLeft + HEAD_CENTER_OFFSET)) / pixelsPerBeat : 0
          let beamOutside = this.isOutsideLoop(beamBeat)

          return (
            <rect
              key={beam.key}
              className={classNames(styles.notation_beam, {
                [styles.notation_outside_loop]: beamOutside,
              })}
              x={x}
              y={y}
              width={width}
              height={BEAM_HEIGHT}
            />
          )
        })}
      </svg>
    )
  }
}

import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import {WHOLE_NOTE, HALF_NOTE, QUARTER_NOTE, FLAT, NATURAL} from "st/staff_assets"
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
    offsetLeft: 0,
    beatsPerMeasure: 4,
  }

  static propTypes = {
    notes: types.array.isRequired,
    keySignature: types.object.isRequired,
    upperRow: types.number.isRequired,
    lowerRow: types.number.isRequired,
    pixelsPerBeat: types.number.isRequired,
    offsetLeft: types.number.isRequired,
    beatsPerMeasure: types.number,
    heldNotes: types.object.isRequired,
    noteResults: types.object,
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
    if (entry.result === "right") return "right"
    if (entry.result === "early" || entry.result === "late") return "off"
    if (entry.result === "wrong" || entry.result === "missed") return "wrong"
    return null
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

          return (
            <g
              key={item.uid}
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
          )
        })}
      </g>
    )
  }

  render() {
    let {
      notes,
      keySignature,
      upperRow,
      lowerRow,
      beatsPerMeasure,
      pixelsPerBeat,
      offsetLeft,
      accidentalMap,
    } = this.props

    if (!notes || !notes.length) {
      return null
    }

    let { columns, beams } = layoutSongNotation({
      notes,
      keySignature,
      upperRow,
      lowerRow,
      beatsPerMeasure,
      pixelsPerBeat,
      offsetLeft: offsetLeft + HEAD_CENTER_OFFSET,
      accidentalMap,
    })

    let headW = headWidthForAsset(QUARTER_NOTE)
    let halfHead = headW / 2

    return (
      <svg className={styles.notation_layer} aria-hidden="true">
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

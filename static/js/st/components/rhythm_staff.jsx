import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import {layoutLine} from "st/rhythm_layout"
import {BEAT} from "st/rhythms"
import {WHOLE_NOTE, HALF_NOTE, QUARTER_NOTE} from "st/staff_assets"
import {t} from "st/i18n"

import styles from "./rhythm_staff.module.css"

// Everything is drawn in units, the height of a notehead. 0 is the line, the stems go up
const STEM_TOP = -3.5
const STEM_WIDTH = 0.12
const BEAM_HEIGHT = 0.5
const BEAM_DISTANCE = 0.75 // from the top of a beam to the next one
const LINE_WIDTH = 0.1
const BARLINE_HEIGHT = 1.5 // above and below the line

// the mark that moves along, its middle is where the notes are
const CURSOR_TOP = -4
const CURSOR_HEIGHT = 5.6

// half of the width of the noteheads with a stem
const HEAD_SIZE = 0.58

const HEADS = { 1: WHOLE_NOTE, 2: HALF_NOTE }

// the flag starts at the top of the stem, the rests have the line in the middle
const FLAG = "M0 0C.05 .65 .35 .95 .65 1.28C1.02 1.7 1.15 2.25 .86 3.08C.83 3.16 .75 3.13 .77 3.05C.97 2.35 .82 1.92 .48 1.6C.3 1.43 .12 1.25 0 1.18Z"
const QUARTER_REST = "M-.25 -1.48C-.23 -1.53 -.17 -1.53 -.13 -1.48L.38 -.77C.43 -.7 .42 -.63 .37 -.56C.13 -.28 .03 -.1 .16 .1C.25 .25 .4 .45 .5 .61C.55 .69 .5 .75 .41 .71C.17 .6 -.05 .6 -.11 .8C-.17 1.02 0 1.24 .17 1.4C.23 1.46 .17 1.52 .1 1.48C-.2 1.32 -.49 1.04 -.47 .72C-.45 .44 -.15 .34 .11 .42L-.49 -.34C-.54 -.42 -.53 -.48 -.47 -.54C-.15 -.8 -.06 -1.02 -.21 -1.28C-.27 -1.36 -.28 -1.42 -.25 -1.48Z"
const EIGHTH_REST = "M-.3 -.7A.22 .22 0 1 0 -.12 -.3C.1 -.3 .22 -.38 .33 -.52L-.12 .98C-.1 1.03 .02 1.03 .05 .98L.52 -.66C.53 -.72 .45 -.75 .41 -.69C.27 -.51 .12 -.43 -.06 -.45A.22 .22 0 0 0 -.3 -.7Z"

// what was wrong with a note, or where there shouldn't be one. They are below the line
const MARKS_TOP = 1.4
const MARKS = {
  early: <path d="M.5 -.08H0V-.32L-.5 0L0 .32V.08H.5Z" />,
  late: <path d="M-.5 -.08H0V-.32L.5 0L0 .32V.08H-.5Z" />,
  missed: <circle r={0.26} className={styles.outline} />,
  extra: <path d="M-.28 -.28L.28 .28M-.28 .28L.28 -.28" className={styles.outline} />,
}

// the files have different margins around the digits
const DIGITS = {
  3: { src: "/static/svg/three.svg", height: 497.7, viewHeight: 497.7, top: 0, width: 309.1 },
  4: { src: "/static/svg/four.svg", height: 497.7, viewHeight: 1024, top: 321.5, width: 353 },
}

export default class RhythmStaff extends React.PureComponent {
  static propTypes = {
    line: types.object.isRequired, // see st/rhythms
    showCounting: types.bool,
    countIn: types.number, // the beat, while counting in
    feedback: types.object, // how the line was played, see judgeLine in st/rhythm_timing
  }

  constructor(props) {
    super(props)
    this.state = { width: null }
    this.container = React.createRef()
    this.cursor = React.createRef()
  }

  componentDidMount() {
    this.observer = new ResizeObserver(([{contentRect}]) => {
      this.setState({ width: contentRect.width })
    })
    this.observer.observe(this.container.current)
  }

  componentWillUnmount() {
    this.observer.disconnect()
  }

  // Moves the mark to what's heard at the moment, null hides it. It's called for every
  // frame, so it doesn't use react
  setPosition(ticks) {
    let cursor = this.cursor.current
    if (!cursor) { return }

    // it shows up for the last beat before the line starts
    if (ticks == null || ticks < 0 - BEAT) {
      cursor.style.visibility = "hidden"
      return
    }

    let {unit, positionAt} = this.layout
    let {row, x} = positionAt(ticks)
    cursor.style.visibility = "visible"
    cursor.style.transform = `translate3d(${x * unit}px, ${(this.rowTop(row) + CURSOR_TOP) * unit}px, 0)`
  }

  // the space above and below the line of a row
  rowSize() {
    return {
      // a triplet has a number above its beam
      above: this.layout.triplets.length ? 5.3 : 4.2,
      below: this.props.showCounting ? 3.3 : 2.4,
    }
  }

  rowTop(row) {
    let {above, below} = this.rowSize()
    return above + row * (above + below)
  }

  render() {
    return <div ref={this.container} className={styles.rhythm_staff}>
      {this.state.width ? this.renderLine() : null}
    </div>
  }

  renderLine() {
    let {line} = this.props

    if (this.layoutLine != line || this.layoutWidth != this.state.width) {
      this.layoutLine = line
      this.layoutWidth = this.state.width
      this.layout = layoutLine(line, this.state.width)
    }

    return <div className={styles.line_holder}>
      {this.renderDrawing()}
      {/* a layer of its own, the notes don't have to be drawn again when it moves */}
      <div
        ref={this.cursor}
        className={styles.cursor}
        style={{ height: CURSOR_HEIGHT * this.layout.unit }}></div>
    </div>
  }

  renderDrawing() {
    let {showCounting, countIn, feedback} = this.props
    let {unit, width, rowCount} = this.layout
    let {above, below} = this.rowSize()
    let height = rowCount * (above + below)

    return <svg
      width={width * unit}
      height={height * unit}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={t("rhythm.line")}
    >
      {Array.from({ length: rowCount }, (_, row) =>
        <g key={row} transform={`translate(0 ${this.rowTop(row)})`}>
          {this.renderRow(row)}
          {showCounting && this.renderCounting(row)}
          {feedback && this.renderFeedback(row)}
        </g>
      )}

      {countIn && this.renderText({
        x: 1.7, y: this.rowTop(0) - 2.5, className: styles.count_in, children: countIn
      })}
    </svg>
  }

  // the size of texts is in pixels, browsers have a problem with very small ones
  renderText({x, y, className, fontSize, children, key}) {
    return <g key={key} transform={`translate(${x} ${y}) scale(${1 / this.layout.unit})`}>
      <text className={className} style={{ fontSize }}>{children}</text>
    </g>
  }

  renderRow(row) {
    let {barlines, symbols, beams, triplets} = this.layout
    let inRow = items => items.filter(item => item.row == row)

    let rowBarlines = inRow(barlines)
    let end = rowBarlines[rowBarlines.length - 1].x

    return <>
      <rect className={styles.line} x={0} y={-LINE_WIDTH / 2} width={end} height={LINE_WIDTH} />
      {row == 0 && this.renderTimeSignature()}

      {rowBarlines.map(({x, isLast}) => <g key={`barline-${x}`} className={styles.line}>
        <rect x={isLast ? x - 0.3 : x - 0.06} y={-BARLINE_HEIGHT} width={0.12} height={2 * BARLINE_HEIGHT} />
        {isLast && <rect x={x} y={-BARLINE_HEIGHT} width={0.4} height={2 * BARLINE_HEIGHT} />}
      </g>)}

      {inRow(symbols).map(symbol => this.renderSymbol(symbol))}

      {inRow(beams).map(({level, from, to}) => <rect
        key={`beam-${level}-${from}`}
        className={styles.beam}
        x={from + HEAD_SIZE - STEM_WIDTH}
        y={STEM_TOP + level * BEAM_DISTANCE}
        width={to - from + STEM_WIDTH}
        height={BEAM_HEIGHT} />)}

      {inRow(triplets).map(({x}) => this.renderText({
        key: `triplet-${x}`, x: x + HEAD_SIZE, y: STEM_TOP - 0.45, className: styles.triplet, children: 3
      }))}
    </>
  }

  renderSymbol(symbol) {
    let {result, offset} = this.props.feedback?.events[symbol.idx] || {}

    return <g
      key={symbol.start}
      className={classNames(styles.symbol, result && styles[result])}
      transform={`translate(${symbol.x} 0)`}
    >
      {offset != null && <title>
        {offset < 0 ? t("rhythm.offset.early", { ms: -offset }) : t("rhythm.offset.late", { ms: offset })}
      </title>}
      {symbol.rest ? this.renderRest(symbol) : this.renderNote(symbol)}
    </g>
  }

  renderNote({value, dotted, isBeamed}) {
    let head = HEADS[value] || QUARTER_NOTE
    let headWidth = head.props.width / head.props.height

    return <>
      {React.cloneElement(head, { x: -headWidth / 2, y: -0.5, width: headWidth, height: 1 })}
      {value > 1 && <rect x={HEAD_SIZE - STEM_WIDTH} y={STEM_TOP} width={STEM_WIDTH} height={-0.15 - STEM_TOP} />}
      {value == 8 && !isBeamed && <path transform={`translate(${HEAD_SIZE - STEM_WIDTH} ${STEM_TOP})`} d={FLAG} />}
      {dotted && <circle cx={HEAD_SIZE + 0.5} cy={-0.5} r={0.2} />}
    </>
  }

  renderRest({value}) {
    switch (value) {
      // it hangs from the line, the half one sits on it
      case 1:
        return <rect x={-0.6} y={0} width={1.2} height={0.5} />
      case 2:
        return <rect x={-0.6} y={-0.5} width={1.2} height={0.5} />
      case 4:
        return <path d={QUARTER_REST} />
      case 8:
        return <path d={EIGHTH_REST} />
      default:
        throw new Error(`there's no symbol for a rest with the value ${value}`)
    }
  }

  renderTimeSignature() {
    // both numbers are two units high, one above the line and one below
    let digit = (number, y) => {
      let {src, height, viewHeight, top, width} = DIGITS[number]
      let scale = 2 / height

      return <image
        key={y}
        href={src}
        x={1.7 - width * scale / 2}
        y={y - top * scale}
        width={width * scale}
        height={viewHeight * scale} />
    }

    return [digit(this.props.line.beats, -2), digit(4, 0)]
  }

  renderFeedback(row) {
    let {symbols, positionAt} = this.layout
    let {events, extra} = this.props.feedback

    let hint = { className: styles.hint, fontSize: Math.min(11, 0.7 * this.layout.unit) }

    let mark = (name, x, key) => <g
      key={key}
      className={classNames(styles.mark, styles[name])}
      transform={`translate(${x} ${MARKS_TOP})`}
    >{MARKS[name]}</g>

    return <>
      {symbols.filter(symbol => symbol.row == row).map(({idx, x}) => {
        let {result, isShort, isRinging} = events[idx]

        return <React.Fragment key={idx}>
          {result in MARKS && mark(result, x)}
          {/* there's enough space next to notes that have to be held */}
          {isShort && this.renderText({
            ...hint, x: x + 1.1, y: 1.2, className: classNames(styles.hint, styles.beside), children: t("rhythm.mark.short")
          })}
          {isRinging && this.renderText({ ...hint, x, y: 2.1, children: t("rhythm.mark.ringing") })}
        </React.Fragment>
      })}

      {extra.map(ticks => ({ ticks, ...positionAt(ticks) }))
        .filter(position => position.row == row)
        .map(({ticks, x}) => mark("extra", x, `extra-${ticks}`))}
    </>
  }

  renderCounting(row) {
    // smaller when the notes are, or the syllables run into each other
    let fontSize = Math.min(14, 0.9 * this.layout.unit)

    return this.layout.counts.filter(count => count.row == row).map(({ticks, x, number, syllable, played}) =>
      this.renderText({
        key: ticks,
        x,
        y: 2.9,
        fontSize,
        className: classNames(styles.count, { [styles.played]: played, [styles.number]: number }),
        children: number || t(`rhythm.count.${syllable}`),
      })
    )
  }
}

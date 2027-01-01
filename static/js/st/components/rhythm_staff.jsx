import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import {layoutLine} from "st/rhythm_layout"
import {LayoutContext} from "st/components/layout_context"
import {BEAT} from "st/rhythms"
import {WHOLE_NOTE, HALF_NOTE, QUARTER_NOTE, CLEF_G, CLEF_F} from "st/staff_assets"
import {noteLabel} from "st/note_labels"
import {t} from "st/i18n"

import styles from "./rhythm_staff.module.css"

// Everything is drawn in units, the height of a notehead. 0 is the middle line
const STEM_WIDTH = 0.12
const BEAM_HEIGHT = 0.5
const BEAM_DISTANCE = 0.75 // from the top of a beam to the next one
const LINE_WIDTH = 0.1
const BARLINE_HEIGHT = 1.5 // above and below the line on a 1-line staff
const STAFF_LINES = [-2, -1, 0, 1, 2]

// the mark that moves along, its middle is where the notes are
const CURSOR_TOP = -4
const CURSOR_HEIGHT = 5.6
const PITCHED_CURSOR_TOP = -2.8
const PITCHED_CURSOR_HEIGHT = 6.6

// half of the width of the noteheads with a stem
const HEAD_SIZE = 0.58

const HEADS = { 1: WHOLE_NOTE, 2: HALF_NOTE }
const CLEFS = {
  treble: { asset: CLEF_G, x: 0.4, y: -3.28, height: 6.82 },
  bass: { asset: CLEF_F, x: 0.35, y: -2.07, height: 3.37 },
}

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
  static contextType = LayoutContext

  static propTypes = {
    line: types.object.isRequired, // see st/rhythms
    showCounting: types.bool,
    showFingers: types.bool,
    showDurationBars: types.bool,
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
    let cursorTop = this.props.line.clef ? PITCHED_CURSOR_TOP : CURSOR_TOP
    cursor.style.visibility = "visible"
    cursor.style.transform = `translate3d(${x * unit}px, ${(this.rowTop(row) + cursorTop) * unit}px, 0)`
  }

  // vertical geometry of a row, in units from the middle line
  rowSize() {
    let {line, showCounting, showFingers} = this.props

    if (!line.clef) {
      return {
        // a triplet has a number above its beam
        above: this.layout.triplets.length ? 5.3 : 4.2,
        below: showCounting ? 3.3 : 2.4,
        marksY: MARKS_TOP,
        countY: 2.9,
      }
    }

    let hasTopFingers = showFingers && line.hand == "right"
    let hasBottomFingers = showFingers && line.hand == "left"
    let marksY = hasBottomFingers ? 5.3 : 4.2
    let countY = hasBottomFingers ? 6.55 : 5.5

    return {
      above: hasTopFingers ? 4.2 : line.clef == "treble" ? 3.8 : 3.5,
      below: showCounting ? countY + 0.5 : marksY + 0.9,
      marksY,
      countY,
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

    // smaller windows already have smaller notes because of their width
    let zoom = Math.max(1, this.context.scale)

    if (this.layoutLine != line || this.layoutWidth != this.state.width || this.layoutZoom != zoom) {
      this.layoutLine = line
      this.layoutWidth = this.state.width
      this.layoutZoom = zoom
      this.layout = layoutLine(line, this.state.width, zoom)
    }

    let cursorHeight = line.clef ? PITCHED_CURSOR_HEIGHT : CURSOR_HEIGHT

    return <div className={styles.line_holder}>
      {this.renderDrawing()}
      {/* a layer of its own, the notes don't have to be drawn again when it moves */}
      <div
        ref={this.cursor}
        className={styles.cursor}
        style={{ height: cursorHeight * this.layout.unit }}></div>
    </div>
  }

  renderDrawing() {
    let {line, showCounting, countIn, feedback} = this.props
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
        x: line.clef ? 4.4 : 1.7,
        y: this.rowTop(0) - (line.clef ? 2.8 : 2.5),
        className: styles.count_in,
        children: countIn,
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
    let {line, showFingers} = this.props
    let isPitched = !!line.clef
    let {barlines, symbols, beams, triplets} = this.layout
    let inRow = items => items.filter(item => item.row == row)

    let rowBarlines = inRow(barlines)
    let rowSymbols = inRow(symbols)
    let end = rowBarlines[rowBarlines.length - 1].x
    let barTop = isPitched ? -2 : -BARLINE_HEIGHT
    let barHeight = isPitched ? 4 : 2 * BARLINE_HEIGHT

    return <>
      {(isPitched ? STAFF_LINES : [0]).map(y =>
        <rect key={`line-${y}`} className={styles.line} x={0} y={y - LINE_WIDTH / 2} width={end} height={LINE_WIDTH} />
      )}
      {isPitched && <rect className={styles.line} x={0} y={-2} width={0.14} height={4} />}
      {isPitched && this.renderClef()}
      {row == 0 && this.renderTimeSignature()}

      {rowBarlines.map(({x, isLast}) => <g key={`barline-${x}`} className={styles.line}>
        <rect x={isLast ? x - 0.3 : x - 0.06} y={barTop} width={0.12} height={barHeight} />
        {isLast && <rect x={x} y={barTop} width={0.4} height={barHeight} />}
      </g>)}

      {this.props.showDurationBars && rowSymbols.map(symbol => this.renderDurationBar(symbol))}
      {isPitched && rowSymbols.map(symbol => this.renderLedgerLines(symbol))}
      {rowSymbols.map(symbol => this.renderSymbol(symbol))}

      {inRow(beams).map(({level, from, to, y, stemDir}) => <rect
        key={`beam-${level}-${from}`}
        className={styles.beam}
        x={stemDir < 0 ? from + HEAD_SIZE - STEM_WIDTH : from - HEAD_SIZE}
        y={stemDir < 0 ? y + level * BEAM_DISTANCE : y - BEAM_HEIGHT - level * BEAM_DISTANCE}
        width={to - from + STEM_WIDTH}
        height={BEAM_HEIGHT} />)}

      {inRow(triplets).map(({x}) => this.renderText({
        key: `triplet-${x}`, x: x + HEAD_SIZE, y: -3.95, className: styles.triplet, children: 3
      }))}

      {isPitched && showFingers && this.renderFingers(rowSymbols)}
    </>
  }

  renderClef() {
    let {asset, x, y, height} = CLEFS[this.props.line.clef]
    let width = height * asset.props.width / asset.props.height
    return React.cloneElement(asset, { x, y, width, height })
  }

  renderDurationBar(symbol) {
    if (symbol.rest || !symbol.barWidth) { return null }

    let {result} = this.props.feedback?.events[symbol.idx] || {}

    return <rect
      key={`duration-bar-${symbol.start}`}
      className={classNames(styles.duration_bar, result && styles[result])}
      x={symbol.x - 0.35}
      y={symbol.y - 0.42}
      width={symbol.barWidth}
      height={0.84}
      rx={0.32}
      ry={0.32}
    />
  }

  renderLedgerLines({start, x, y, rest}) {
    if (rest || Math.abs(y) < 3) { return null }

    let lines = []
    if (y >= 3) {
      for (let ly = 3; ly <= Math.floor(y); ly++) { lines.push(ly) }
    } else {
      for (let ly = -3; ly >= Math.ceil(y); ly--) { lines.push(ly) }
    }

    return lines.map(ly => <rect
      key={`ledger-${start}-${ly}`}
      className={styles.line}
      x={x - 1.05}
      y={ly - LINE_WIDTH / 2}
      width={2.1}
      height={LINE_WIDTH} />)
  }

  renderFingers(symbols) {
    let y = this.props.line.hand == "right" ? -3.1 : 4.55
    let fontSize = Math.min(13, 0.85 * this.layout.unit)

    return symbols.filter(({finger}) => finger).map(({start, x, finger}) =>
      this.renderText({ key: `finger-${start}`, x, y, fontSize, className: styles.finger, children: finger })
    )
  }

  renderSymbol(symbol) {
    let {result, offset, played} = this.props.feedback?.events[symbol.idx] || {}
    let title = result == "wrong" && played ?
      t("rhythm.played_wrong", { played: noteLabel(played), expected: noteLabel(symbol.note) }) :
      offset != null ?
        (offset < 0 ? t("rhythm.offset.early", { ms: -offset }) : t("rhythm.offset.late", { ms: offset })) :
        null

    return <g
      key={symbol.start}
      className={classNames(styles.symbol, result && styles[result])}
      transform={`translate(${symbol.x} ${symbol.y})`}
    >
      {title && <title>{title}</title>}
      {symbol.rest ? this.renderRest(symbol) : this.renderNote(symbol)}
    </g>
  }

  renderNote({value, dotted, isBeamed, y, stemDir, stemEnd}) {
    let head = HEADS[value] || QUARTER_NOTE
    let headWidth = head.props.width / head.props.height
    let stemX = stemDir < 0 ? HEAD_SIZE - STEM_WIDTH : -HEAD_SIZE
    let localEnd = stemEnd - y
    // dots sit in a space, never on a staff line
    let dotY = Number.isInteger(y) ? -0.5 : 0

    return <>
      {React.cloneElement(head, { x: -headWidth / 2, y: -0.5, width: headWidth, height: 1 })}
      {value > 1 && (stemDir < 0 ?
        <rect x={stemX} y={localEnd} width={STEM_WIDTH} height={-0.15 - localEnd} /> :
        <rect x={stemX} y={0.15} width={STEM_WIDTH} height={localEnd - 0.15} />)}
      {value == 8 && !isBeamed && (stemDir < 0 ?
        <path transform={`translate(${stemX} ${localEnd})`} d={FLAG} /> :
        <path transform={`translate(${stemX} ${localEnd}) scale(1 -0.82)`} d={FLAG} />)}
      {dotted && <circle cx={HEAD_SIZE + 0.5} cy={dotY} r={0.2} />}
    </>
  }

  renderRest({value}) {
    switch (value) {
      // on a 5-line staff the whole rest hangs from the fourth line, the half sits on the middle one
      case 1:
        return <rect x={-0.6} y={this.props.line.clef ? -1 : 0} width={1.2} height={0.5} />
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
    let centerX = this.props.line.clef ? 4.4 : 1.7

    // both numbers are two units high, one above the middle line and one below
    let digit = (number, y) => {
      let {src, height, viewHeight, top, width} = DIGITS[number]
      let scale = 2 / height

      return <image
        key={y}
        href={src}
        x={centerX - width * scale / 2}
        y={y - top * scale}
        width={width * scale}
        height={viewHeight * scale} />
    }

    return [digit(this.props.line.beats, -2), digit(4, 0)]
  }

  renderFeedback(row) {
    let {symbols, positionAt} = this.layout
    let {events, extra} = this.props.feedback
    let {marksY} = this.rowSize()
    let isPitched = !!this.props.line.clef

    let hint = { className: styles.hint, fontSize: Math.min(11, 0.7 * this.layout.unit) }

    let mark = (name, x, key) => <g
      key={key}
      className={classNames(styles.mark, styles[name])}
      transform={`translate(${x} ${marksY})`}
    >{MARKS[name]}</g>

    return <>
      {symbols.filter(symbol => symbol.row == row).map(({idx, x}) => {
        let {result, played, isShort, isRinging} = events[idx]

        return <React.Fragment key={idx}>
          {result in MARKS && mark(result, x)}
          {result == "wrong" && played && this.renderText({
            x,
            y: marksY + 0.3,
            fontSize: Math.min(11, 0.78 * this.layout.unit),
            className: styles.wrong_note,
            children: noteLabel(played),
          })}
          {/* there's enough space next to notes that have to be held */}
          {isShort && this.renderText({
            ...hint, x: x + 1.1, y: isPitched ? marksY + 0.3 : 1.2, className: classNames(styles.hint, styles.beside), children: t("rhythm.mark.short")
          })}
          {isRinging && this.renderText({ ...hint, x, y: isPitched ? marksY + 0.3 : 2.1, children: t("rhythm.mark.ringing") })}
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
    let {countY} = this.rowSize()

    return this.layout.counts.filter(count => count.row == row).map(({ticks, x, number, syllable, played}) =>
      this.renderText({
        key: ticks,
        x,
        y: countY,
        fontSize,
        className: classNames(styles.count, { [styles.played]: played, [styles.number]: number }),
        children: number || t(`rhythm.count.${syllable}`),
      })
    )
  }
}

import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import {layoutTechniqueLine, GRAND_STAFF_OFFSET} from "st/technique_layout"
import {LayoutContext} from "st/components/layout_context"
import {BEAT} from "st/rhythms"
import {WHOLE_NOTE, HALF_NOTE, QUARTER_NOTE, CLEF_G, CLEF_F, BRACE} from "st/staff_assets"
import {noteLabel} from "st/note_labels"
import {t} from "st/i18n"

import styles from "./technique_staff.module.css"

// Everything is drawn in units (the height of one notehead = spacing between staff lines)
const STEM_WIDTH = 0.12
const BEAM_HEIGHT = 0.5
const LINE_WIDTH = 0.1
const HEAD_SIZE = 0.58
const STAFF_LINES = [-2, -1, 0, 1, 2]

const HEADS = { 1: WHOLE_NOTE, 2: HALF_NOTE }
const CLEFS = {
  treble: { asset: CLEF_G, x: 0.4, y: -3.28, height: 6.82 },
  bass: { asset: CLEF_F, x: 0.35, y: -2.07, height: 3.37 },
}

const FLAG = "M0 0C.05 .65 .35 .95 .65 1.28C1.02 1.7 1.15 2.25 .86 3.08C.83 3.16 .75 3.13 .77 3.05C.97 2.35 .82 1.92 .48 1.6C.3 1.43 .12 1.25 0 1.18Z"

// Path from static/svg/four.svg so the 4/4 time signature renders synchronously without image flicker
const FOUR_PATH = "M130.723 348.758c-5.772 2.667-6.5 4.948-7.034 21.1-2.813 84.4-32.838 167.344-88.279 243.788-6.694 9.168-15.764 20.906-19.984 25.805-15.073 17.524-15.426 17.815-15.426 22.131 0 0.212 0.001 0.433 0.001 0.667 0 3.59 1.116 6.258 3.444 8.489 3.045 2.875-2.095 3.060 60.012 3.060 9.133 0 19.721-0.004 32.003-0.004h86.776l-0.145 5.432c-0.097 3.007-0.291 9.847-0.388 15.183-0.679 30.509-10.526 45.255-40.405 60.34-6.349 3.205-9.74 7.859-9.74 12.543 0 2.689 1.117 5.388 3.434 7.829 3.106 3.231-4.318 3.449 67.724 3.449 11.227 0 24.385-0.005 39.812-0.005s28.585 0.005 39.812 0.005c72.042 0 64.618-0.218 67.724-3.449 2.317-2.441 3.434-5.14 3.434-7.829 0-4.685-3.393-9.338-9.74-12.543-29.879-15.085-39.726-29.831-40.405-60.34-0.097-5.336-0.291-12.175-0.388-15.183l-0.145-5.432h18.092c21.101 0 21.439-0.048 25.854-4.414 3.039-3.058 4.464-7.076 4.464-11.060 0-6.189-3.439-12.297-9.605-14.598-2.426-0.922-3.686-0.971-20.761-0.971h-18.189v-102.491c0-15.481 0.005-28.682 0.005-39.947 0-72.283-0.218-64.823-3.449-67.929-2.185-2.058-5.342-3.105-8.433-3.105-2.808 0-5.56 0.865-7.477 2.62-2.086 1.939-98.757 110.543-99.727 112.095-0.97 1.455-0.97 2.426-1.115 50.106l-0.097 48.65h-68.684c-61.544 0-68.109-0.043-68.109-0.704 0-0.039 0.022-0.079 0.056-0.121 0.388-0.485 8.634-9.798 18.383-20.761 9.75-10.914 33.76-37.882 53.307-59.904 19.548-22.021 37.786-42.442 40.502-45.352 2.716-2.959 14.648-16.25 26.532-29.588 41.181-46.274 81.246-91.287 94.003-105.499 13.873-15.522 14.6-16.541 14.6-21.342 0-5.045-2.57-9.071-6.887-10.866-1.427-0.611-34.825-0.895-70.291-0.895-40.453 0-83.598 0.369-85.071 1.040z"
const FOUR_DIGIT = { height: 497.7, top: 321.5, width: 353 }

export default class TechniqueStaff extends React.PureComponent {
  static contextType = LayoutContext

  static propTypes = {
    line: types.object.isRequired, // see st/technique
    showFingers: types.bool,
    countIn: types.number, // beat number while counting in
    feedback: types.object, // optional per-event feedback (used in Step 13c)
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

  // Moves the playhead cursor directly without React re-renders
  setPosition(ticks) {
    let cursor = this.cursor.current
    if (!cursor || !this.layout) { return }

    if (ticks == null || ticks < 0 - BEAT) {
      cursor.style.visibility = "hidden"
      return
    }

    let {unit, positionAt} = this.layout
    let {row, x} = positionAt(ticks)
    let {cursorTop} = this.rowGeometry()
    cursor.style.visibility = "visible"
    cursor.style.transform = `translate3d(${x * unit}px, ${(this.rowTop(row) + cursorTop) * unit}px, 0)`
  }

  // Vertical geometry of one row in units relative to y = 0 (middle line of top/only staff)
  rowGeometry() {
    let {showFingers} = this.props
    let {isGrand, symbols} = this.layout
    let bottomStaffCenter = isGrand ? GRAND_STAFF_OFFSET : 0

    let rhSymbols = symbols.filter(symbol => symbol.hand == "right")
    let lhSymbols = symbols.filter(symbol => symbol.hand == "left")

    let minTop = Math.min(
      -2.2,
      ...symbols.map(symbol => Math.min(symbol.y - 0.6, symbol.stemEnd))
    )
    let maxBottom = Math.max(
      bottomStaffCenter + 2.2,
      ...symbols.map(symbol => Math.max(symbol.y + 0.6, symbol.stemEnd))
    )

    let hasTopFingers = showFingers && rhSymbols.length > 0
    let hasBottomFingers = showFingers && lhSymbols.length > 0

    let rhMinTop = rhSymbols.length ?
      Math.min(-2.4, ...rhSymbols.map(s => Math.min(s.y - 0.6, s.stemEnd))) : -2.4
    let lhMaxBottom = lhSymbols.length ?
      Math.max(bottomStaffCenter + 2.4, ...lhSymbols.map(s => Math.max(s.y + 0.6, s.stemEnd))) :
      bottomStaffCenter + 2.4

    let topFingerY = rhMinTop - 0.6
    let bottomFingerY = lhMaxBottom + 1.15

    let rowGapExtra = isGrand ? 0.8 : 0
    let above = Math.max(3.8, -minTop + 1.0, hasTopFingers ? -topFingerY + 1.2 + rowGapExtra : 0)
    let below = Math.max(
      bottomStaffCenter + 3.4,
      maxBottom + 1.2,
      hasBottomFingers ? bottomFingerY + 0.9 + rowGapExtra : 0
    )

    let cursorTop = -2.9
    let cursorBottom = bottomStaffCenter + 2.9

    return {
      above,
      below,
      topFingerY,
      bottomFingerY,
      cursorTop,
      cursorHeight: cursorBottom - cursorTop,
    }
  }

  rowTop(row) {
    let {above, below} = this.rowGeometry()
    return above + row * (above + below)
  }

  render() {
    return <div ref={this.container} className={styles.technique_staff}>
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
      this.layout = layoutTechniqueLine(line, this.state.width, zoom)
    }

    let {cursorHeight} = this.rowGeometry()

    return <div className={styles.line_holder}>
      {this.renderDrawing()}
      <div
        ref={this.cursor}
        className={styles.cursor}
        style={{ height: cursorHeight * this.layout.unit }}></div>
    </div>
  }

  renderDrawing() {
    let {countIn} = this.props
    let {unit, width, rowCount, staffLeft} = this.layout
    let {above, below} = this.rowGeometry()
    let height = rowCount * (above + below)

    return <svg
      width={width * unit}
      height={height * unit}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={t("technique.staff_label")}
    >
      {Array.from({ length: rowCount }, (_, row) =>
        <g key={row} transform={`translate(0 ${this.rowTop(row)})`}>
          {this.renderRow(row)}
        </g>
      )}

      {countIn && this.renderText({
        x: staffLeft + 4.4,
        y: this.rowTop(0) - 2.9,
        className: styles.count_in,
        children: countIn,
      })}
    </svg>
  }

  renderText({x, y, className, fontSize, children, key}) {
    return <g key={key} transform={`translate(${x} ${y}) scale(${1 / this.layout.unit})`}>
      <text className={className} style={{ fontSize }}>{children}</text>
    </g>
  }

  renderRow(row) {
    let {showFingers} = this.props
    let {isGrand, staffLeft, staves, barlines, symbols, beams} = this.layout
    let inRow = items => items.filter(item => item.row == row)

    let rowBarlines = inRow(barlines)
    let rowSymbols = inRow(symbols)
    let end = rowBarlines[rowBarlines.length - 1].x
    let barTop = -2
    let barBottom = (isGrand ? GRAND_STAFF_OFFSET : 0) + 2
    let barHeight = barBottom - barTop

    return <>
      {isGrand && this.renderBrace(barTop, barHeight)}

      {staves.map(({clef, centerY}) => <g key={clef} transform={`translate(0 ${centerY})`}>
        {STAFF_LINES.map(y =>
          <rect
            key={`line-${y}`}
            className={styles.line}
            x={staffLeft}
            y={y - LINE_WIDTH / 2}
            width={end - staffLeft}
            height={LINE_WIDTH} />
        )}
        {this.renderClef(clef, staffLeft)}
        {row == 0 && this.renderTimeSignature(staffLeft)}
      </g>)}

      {/* Left vertical line connecting the staff (or both staves on a grand staff) */}
      <rect className={styles.line} x={staffLeft} y={barTop} width={0.14} height={barHeight} />

      {rowBarlines.map(({x, isLast}) => <g key={`barline-${x}`} className={styles.line}>
        <rect x={isLast ? x - 0.3 : x - 0.06} y={barTop} width={0.12} height={barHeight} />
        {isLast && <rect x={x} y={barTop} width={0.4} height={barHeight} />}
      </g>)}

      {rowSymbols.map(symbol => this.renderLedgerLines(symbol))}
      {rowSymbols.map(symbol => this.renderSymbol(symbol))}

      {inRow(beams).map(({hand, from, to, y, stemDir}) => <rect
        key={`beam-${hand}-${from}`}
        className={styles.beam}
        x={stemDir < 0 ? from + HEAD_SIZE - STEM_WIDTH : from - HEAD_SIZE}
        y={stemDir < 0 ? y : y - BEAM_HEIGHT}
        width={to - from + STEM_WIDTH}
        height={BEAM_HEIGHT} />)}

      {showFingers && this.renderFingers(rowSymbols)}
    </>
  }

  renderBrace(top, height) {
    let width = height * BRACE.props.width / BRACE.props.height
    return React.cloneElement(BRACE, {
      x: 0.08,
      y: top,
      width,
      height,
      className: styles.brace,
    })
  }

  renderClef(clef, staffLeft) {
    let {asset, x, y, height} = CLEFS[clef]
    let width = height * asset.props.width / asset.props.height
    return React.cloneElement(asset, { x: staffLeft + x, y, width, height })
  }

  renderTimeSignature(staffLeft) {
    let centerX = staffLeft + 4.4
    let {height, top, width} = FOUR_DIGIT
    let scale = 2 / height

    return [-2, 0].map(y => <g
      key={y}
      transform={`translate(${centerX - width * scale / 2} ${y - top * scale}) scale(${scale})`}
    >
      <path d={FOUR_PATH} fill="black" />
    </g>)
  }

  renderLedgerLines({idx, x, localY, staffCenterY, rest}) {
    if (rest || Math.abs(localY) < 3) { return null }

    let lines = []
    if (localY >= 3) {
      for (let ly = 3; ly <= Math.floor(localY); ly++) { lines.push(ly) }
    } else {
      for (let ly = -3; ly >= Math.ceil(localY); ly--) { lines.push(ly) }
    }

    return lines.map(ly => <rect
      key={`ledger-${idx}-${ly}`}
      className={styles.line}
      x={x - 1.05}
      y={staffCenterY + ly - LINE_WIDTH / 2}
      width={2.1}
      height={LINE_WIDTH} />)
  }

  renderFingers(symbols) {
    let {topFingerY, bottomFingerY} = this.rowGeometry()
    let fontSize = Math.min(13, 0.9 * this.layout.unit)

    return symbols.filter(({finger}) => finger).map(({idx, x, hand, finger}) =>
      this.renderText({
        key: `finger-${idx}`,
        x,
        y: hand == "right" ? topFingerY : bottomFingerY,
        fontSize,
        className: styles.finger,
        children: finger,
      })
    )
  }

  renderSymbol(symbol) {
    let {result, offset, played} = this.props.feedback?.events?.[symbol.idx] || {}
    let title = result == "wrong" && played ?
      t("rhythm.played_wrong", { played: noteLabel(played), expected: noteLabel(symbol.note) }) :
      offset != null ?
        (offset < 0 ? t("rhythm.offset.early", { ms: -offset }) : t("rhythm.offset.late", { ms: offset })) :
        null

    return <g
      key={symbol.idx}
      className={classNames(styles.symbol, result && styles[result])}
      transform={`translate(${symbol.x} ${symbol.y})`}
    >
      {title && <title>{title}</title>}
      {this.renderNote(symbol)}
    </g>
  }

  renderNote({value, dotted, isBeamed, y, localY, stemDir, stemEnd}) {
    let head = HEADS[value] || QUARTER_NOTE
    let headWidth = head.props.width / head.props.height
    let stemX = stemDir < 0 ? HEAD_SIZE - STEM_WIDTH : -HEAD_SIZE
    let localEnd = stemEnd - y
    let dotY = Number.isInteger(localY) ? -0.5 : 0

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
}

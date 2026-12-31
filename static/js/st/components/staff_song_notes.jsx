import * as React from "react"
import classNames from "classnames"

import {parseNote} from "st/music"
import * as types from "prop-types"

import LedgerLines from "st/components/staff/ledger_lines"
import BarNotes from "st/components/staff/bar_notes"
import NotationNotes from "st/components/staff/notation_notes"
import {SongNoteList} from "st/song_note_list"
import {
  PAGE_RIGHT_PAD,
  computeMeasureAccidentals,
  computePageWindow,
  getPlayheadOffset,
} from "st/song_notation"
import styles from "st/components/staff.module.css"

// .time_bar is left: 220px, width: 2px (center at 221px inside .staff);
// .staff_song_notes_viewport starts at left: 120px inside .staff -> center is 101px in viewport coords
const TIME_BAR_CENTER_X = 101

class MeasureLines extends React.PureComponent {
  static bucketSize = 16 // larger buckets mean far fewer React re-renders while scrolling

  static defaultProps = {
    offsetLeft: 0,
  }

  static propTypes = {
    pixelsPerBeat: types.number.isRequired,
    notes: types.array.isRequired,
    renderLeft: types.number.isRequired,
    renderRight: types.number.isRequired,
    offsetLeft: types.number.isRequired,
    metadata: types.object,
    measureMarkers: types.object,
    showMeasureMarkers: types.bool,
  }

  render() {
    const props = this.props
    let beatsPerMeasure = 4

    if (props.metadata) {
      beatsPerMeasure = props.metadata.beatsPerMeasure || beatsPerMeasure
    }

    let stop = props.notes.getStopInBeats()
    let measures = Math.ceil(stop / beatsPerMeasure)

    let lines = []

    let pixelsPerBeat = props.pixelsPerBeat
    let measureLeft = Math.max(0, Math.floor(this.props.renderLeft / beatsPerMeasure))
    let measureRight = Math.min(measures, Math.ceil(this.props.renderRight / beatsPerMeasure))

    let offsetLeft = this.props.offsetLeft
    let markers = props.showMeasureMarkers !== false ? props.measureMarkers : null

    for (let m = measureLeft; m <= measureRight; m++) {
      let fromLeft = m * beatsPerMeasure * pixelsPerBeat
      let marker = markers && markers[m]

      lines.push(<div
        style={{ left: `${offsetLeft + fromLeft - 2}px` }}
        data-label={m + 1}
        key={`measure-${m}`}
        className={styles.measure_line}>
        {marker ? (
          <span
            className={classNames(styles.measure_marker, {
              [styles.marker_up]: marker.tone === "up",
              [styles.marker_down]: marker.tone === "down",
            })}
          >
            {marker.label}
          </span>
        ) : null}
      </div>)
    }

    return lines
  }
}

export default class StaffSongNotes extends React.PureComponent {
  static defaultPixelsPerBeat = 100

  static defaultProps = {
    notationMode: "bars",
    viewMode: "scroll",
  }

  static propTypes = {
    keySignature: types.object.isRequired,
    notes: types.array.isRequired,
    rests: types.array,
    measureMarkers: types.object,
    showAnnotations: types.bool,
    loopLeft: types.number,
    loopRight: types.number,
    pixelsPerBeat: types.number.isRequired,
    heldNotes: types.object.isRequired,
    metadata: types.object.isRequired, // from song parser
    notationMode: types.oneOf(["bars", "notes"]),
    viewMode: types.oneOf(["scroll", "page"]),
    noteResults: types.object,
  }

  constructor(props) {
    super(props)
    this.state = {
      width: 0,
      chunkLeft: -1,
      chunkRight: 2,
      pageIndex: 0,
    }
    this.containerRef = React.createRef()
    this.notesRef = React.createRef()
    this.cursorRef = React.createRef()
    this.currentBeat = 0
    this.countInTargetBeat = null
    this.offset = this.getScrollOffset(0)
  }

  static filterNotes(notes, filter) {
    if (notes.length == 0) {
      return notes
    }

    if (!filter) {
      return notes
    }

    let out = new SongNoteList()
    notes.forEach(n => {
      let pitch = parseNote(n.note)
      if (filter(pitch)) {
        out.push(n)
      }
    })

    return out
  }

  static getDerivedStateFromProps(props, state) {
    let beatsPerMeasure = props.metadata?.beatsPerMeasure || 4
    let filteredChanged = props.notes !== state.notes || props.filterPitch !== state.filterPitch
    let filteredNotes = filteredChanged
      ? StaffSongNotes.filterNotes(props.notes, props.filterPitch)
      : state.filteredNotes

    let accChanged =
      filteredChanged ||
      props.keySignature !== state.accKeySignature ||
      beatsPerMeasure !== state.accBeatsPerMeasure

    if (!filteredChanged && !accChanged) {
      return null
    }

    return {
      notes: props.notes,
      filterPitch: props.filterPitch,
      filteredNotes,
      accKeySignature: props.keySignature,
      accBeatsPerMeasure: beatsPerMeasure,
      accidentalMap: computeMeasureAccidentals(filteredNotes, props.keySignature, beatsPerMeasure),
    }
  }

  componentDidMount() {
    this.measureWidth = () => {
      let el = this.containerRef.current
      if (!el) return
      let rect = el.getBoundingClientRect()
      let nextWidth = Math.round(rect.width)

      if (nextWidth > 0 && nextWidth !== this.state.width) {
        this.setState({ width: nextWidth }, () => {
          this.applyBeatPosition()
        })
      }
    }

    this.measureWidth()

    if (typeof ResizeObserver !== "undefined" && this.containerRef.current) {
      this.resizeObserver = new ResizeObserver(() => this.measureWidth())
      this.resizeObserver.observe(this.containerRef.current)
    } else {
      window.addEventListener("resize", this.measureWidth)
    }
  }

  componentDidUpdate(prevProps, prevState) {
    if (
      prevProps.viewMode !== this.props.viewMode ||
      prevProps.notationMode !== this.props.notationMode ||
      prevProps.pixelsPerBeat !== this.props.pixelsPerBeat ||
      prevProps.keySignature !== this.props.keySignature ||
      prevState.pageIndex !== this.state.pageIndex
    ) {
      this.applyBeatPosition()
    }
  }

  componentWillUnmount() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect()
      this.resizeObserver = null
    }
    if (this.measureWidth) {
      window.removeEventListener("resize", this.measureWidth)
    }
  }

  getPlayheadOffset() {
    return getPlayheadOffset(this.props.notationMode)
  }

  getScrollOffset(beat) {
    return -beat * this.props.pixelsPerBeat + TIME_BAR_CENTER_X - this.getPlayheadOffset()
  }

  getPageLeftPad() {
    let keySigCount = this.props.keySignature ? Math.abs(this.props.keySignature.count) : 0
    return Math.max(24, keySigCount * 22 + 12)
  }

  getPageWindow(beatForPage, width = this.state.width) {
    let beatsPerMeasure = this.props.metadata?.beatsPerMeasure || 4
    let pageLeftPad = this.getPageLeftPad()
    let pageRightPad = PAGE_RIGHT_PAD
    let containerWidth = width || 600
    let usableWidth = Math.max(120, containerWidth - pageLeftPad - pageRightPad)
    let pw = computePageWindow({
      beat: beatForPage,
      width: containerWidth,
      beatsPerMeasure,
      pixelsPerBeat: this.props.pixelsPerBeat,
      leftPad: pageLeftPad,
      rightPad: pageRightPad,
    })
    let pagePixelsPerBeat = Math.min(this.props.pixelsPerBeat, usableWidth / pw.pageBeats)
    return {
      pageLeftPad,
      pagePixelsPerBeat,
      ...pw,
    }
  }

  applyBeatPosition() {
    let beat = this.currentBeat || 0
    if (this.props.viewMode === "page") {
      let targetBeat = this.countInTargetBeat != null ? this.countInTargetBeat : Math.max(0, beat)
      let pw = this.getPageWindow(targetBeat)

      if (this.notesRef.current) {
        this.notesRef.current.style.transform = ""
      }

      if (pw.pageIndex !== this.state.pageIndex) {
        this.setState({ pageIndex: pw.pageIndex })
      }

      if (this.cursorRef.current) {
        let clampedBeat = Math.max(pw.startBeat, Math.min(pw.endBeat, targetBeat))
        let cursorX = pw.pageLeftPad + (clampedBeat - pw.startBeat) * pw.pagePixelsPerBeat + this.getPlayheadOffset()
        this.cursorRef.current.style.transform = `translate3d(${cursorX}px, 0, 0)`
      }
      return
    }

    // scroll mode
    let amount = this.getScrollOffset(beat)
    this.offset = amount
    if (this.notesRef.current) {
      this.notesRef.current.style.transform = `translate3d(${amount}px, 0, 0)`
    }
    this.refreshRenderBuckets()
  }

  setBeat(beat, opts = {}) {
    this.currentBeat = beat
    this.countInTargetBeat = opts && opts.countInTargetBeat != null ? opts.countInTargetBeat : null
    this.applyBeatPosition()
  }

  refreshRenderBuckets(width = this.state.width) {
    if (!width || this.props.viewMode === "page") {
      return
    }

    let offset = this.offset ? -this.offset : 0
    let beatLeft = -4 + offset / this.props.pixelsPerBeat
    let beatRight = (width + offset) / this.props.pixelsPerBeat

    let chunkLeft = Math.floor(beatLeft / MeasureLines.bucketSize)
    let chunkRight = Math.floor(beatRight / MeasureLines.bucketSize) + 1

    if (this.state.chunkLeft !== chunkLeft || this.state.chunkRight !== chunkRight) {
      this.setState({ chunkLeft, chunkRight })
    }
  }

  // Legacy offset API kept for compatibility
  setOffset(amount) {
    this.offset = amount
    if (this.props.viewMode === "page") {
      let beat = (100 - amount) / (this.props.pixelsPerBeat || 100)
      this.setBeat(beat)
      return
    }

    if (this.notesRef.current) {
      this.notesRef.current.style.transform = `translate3d(${amount}px, 0, 0)`
    }

    this.refreshRenderBuckets()
  }

  render() {
    let isPage = this.props.viewMode === "page"
    let isNotes = this.props.notationMode === "notes"
    let beatsPerMeasure = this.props.metadata?.beatsPerMeasure || 4

    if (!this.state.width) {
      return <div ref={this.containerRef} className={styles.staff_notes}></div>
    }

    let renderLeft
    let renderRight
    let offsetLeft = 0
    let effectivePpb = this.props.pixelsPerBeat
    let notesStyle = {}
    let cursorStyle = null
    let notes

    if (isPage) {
      let targetBeat = this.countInTargetBeat != null ? this.countInTargetBeat : Math.max(0, this.currentBeat || 0)
      let pw = this.getPageWindow(targetBeat)
      effectivePpb = pw.pagePixelsPerBeat
      renderLeft = pw.startBeat
      renderRight = pw.endBeat
      offsetLeft = pw.pageLeftPad - pw.startBeat * effectivePpb

      notes = this.state.filteredNotes.filter(note => {
        let left = note.getStart()
        return left >= renderLeft - 1e-6 && left < renderRight - 1e-6
      })

      let clampedBeat = Math.max(pw.startBeat, Math.min(pw.endBeat, targetBeat))
      let cursorX = pw.pageLeftPad + (clampedBeat - pw.startBeat) * effectivePpb + this.getPlayheadOffset()
      cursorStyle = { transform: `translate3d(${cursorX}px, 0, 0)` }
    } else {
      renderLeft = this.state.chunkLeft * MeasureLines.bucketSize
      renderRight = this.state.chunkRight * MeasureLines.bucketSize

      notes = this.state.filteredNotes.filter(note => {
        let left = note.getStart()
        let right = note.getStop()
        return right > renderLeft && left <= renderRight
      })

      if (this.offset != null) {
        notesStyle.transform = `translate3d(${this.offset}px, 0, 0)`
      }
    }

    let staffKind = this.props.upperRow >= 40 ? "treble" : "bass"
    let visibleRests = this.props.rests && this.props.rests.length
      ? this.props.rests.filter(rest => {
          if (rest.staff && rest.staff !== staffKind) {
            return false
          }
          let left = rest.start
          let right = rest.start + rest.duration
          return right > renderLeft && left <= renderRight
        })
      : null

    return (
      <div
        ref={this.containerRef}
        className={classNames(styles.staff_notes, styles.staff_song_notes_viewport)}
      >
        <div
          ref={this.notesRef}
          style={notesStyle}
          className={classNames(styles.staff_song_notes, {
            [styles.page_mode]: isPage,
          })}
        >
          <MeasureLines
            notes={this.props.notes}
            renderLeft={Math.max(0, renderLeft)}
            renderRight={renderRight}
            pixelsPerBeat={effectivePpb}
            offsetLeft={offsetLeft}
            metadata={this.props.metadata}
            measureMarkers={this.props.measureMarkers}
            showMeasureMarkers={this.props.showAnnotations !== false}
          />

          <LedgerLines
            key="ledger_lines"
            keySignature={this.props.keySignature}
            upperRow={this.props.upperRow}
            lowerRow={this.props.lowerRow}
            notes={notes}
            pixelsPerBeat={effectivePpb}
            offsetLeft={offsetLeft}
            compact={isNotes}
          />

          {isNotes ? (
            <NotationNotes
              key="notation_notes"
              heldNotes={this.props.heldNotes}
              noteResults={this.props.noteResults}
              rests={visibleRests}
              keySignature={this.props.keySignature}
              upperRow={this.props.upperRow}
              lowerRow={this.props.lowerRow}
              beatsPerMeasure={beatsPerMeasure}
              loopLeft={this.props.loopLeft}
              loopRight={this.props.loopRight}
              notes={notes}
              pixelsPerBeat={effectivePpb}
              offsetLeft={offsetLeft}
              accidentalMap={this.state.accidentalMap}
            />
          ) : (
            <BarNotes
              key="bar_notes"
              heldNotes={this.props.heldNotes}
              noteResults={this.props.noteResults}
              keySignature={this.props.keySignature}
              upperRow={this.props.upperRow}
              lowerRow={this.props.lowerRow}
              loopLeft={this.props.loopLeft}
              loopRight={this.props.loopRight}
              notes={notes}
              pixelsPerBeat={effectivePpb}
              offsetLeft={offsetLeft}
            />
          )}
        </div>

        {isPage ? (
          <div
            ref={this.cursorRef}
            style={cursorStyle}
            className={styles.page_cursor}
          />
        ) : null}
      </div>
    )
  }
}

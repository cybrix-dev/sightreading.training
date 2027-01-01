import SightReadingPage from "st/components/pages/sight_reading_page"
import LoginPage from "st/components/pages/login_page"
import RegisterPage from "st/components/pages/register_page"
import {guideRoutes} from "st/components/pages/guide_pages"
import StatsPage from "st/components/pages/stats"
import FlashCardPage from "st/components/pages/flash_card_page"
import EarTrainingPage from "st/components/pages/ear_training_page"
import RhythmPage from "st/components/pages/rhythm_page"
import SessionPage from "st/components/pages/session_page"
import NoteRunPage from "st/components/pages/note_run_page"
import TechniquePage from "st/components/pages/technique_page"
import {PlayAlongPageWithParams as PlayAlongPage} from "st/components/pages/play_along_page"
import LatencyPage from "st/components/pages/latency"
import MidiMonitorPage from "st/components/pages/midi_monitor"
import SongsPage from "st/components/pages/songs"
import NotFoundPage from "st/components/pages/not_found"
import Header from "st/components/header"
import SessionBar from "st/components/session_bar"

import {LayoutContext} from "st/components/layout_context"
import DevicePickerLightbox from "st/components/device_picker_lightbox"

import {dispatch, trigger} from "st/events"
import {readConfig, writeConfig} from "st/config"
import {MidiChannel, findDevice} from "st/midi"
import {loadMidiButtons, saveMidiButtons, parseButton} from "st/midi_buttons"
import {addTime} from "st/practice_session"
import {loadLayoutChoice, saveLayoutChoice, resolveLayout} from "st/layout_mode"
import {csrfToken, FRONTEND_ONLY} from "st/globals"

import * as React from "react"
import {BrowserRouter, Route, Routes, Navigate} from "react-router-dom"

import {SampleOutput} from "st/sample_output"

import {init as initApp} from "st/app"

// keyboards can send a button on several inputs at the same time, in milliseconds
const SAME_BUTTON_TIME = 50

class Layout extends React.Component {
  constructor(props) {
    super(props)
    let device = readConfig("defaults:outputDeviceType") || "none"
    let midiOutputChannel
    if (device == "internal") {
      midiOutputChannel = SampleOutput.getInstance()
    }

    this.state = {
      outputDeviceType: device,
      forwardMidi: readConfig("defaults:forwardMidi") == 1,
      midiOutputChannel,
      midiButtons: loadMidiButtons(),
      session: null, // while there's one, see st/practice_session
      layout: {
        ...this.findLayout(loadLayoutChoice()),
        setChoice: this.setLayoutChoice.bind(this),
      },
    }

    this.applyLayout(this.state.layout)
    this.refreshLayout = this.refreshLayout.bind(this)
    this.onMidiButton = this.onMidiButton.bind(this)
    this.setSession = session => this.setState({ session })
    this.addSessionTime = seconds => this.setState(({session}) => ({
      session: session && addTime(session, seconds)
    }))

    if (navigator.requestMIDIAccess) {
      navigator.requestMIDIAccess().then(
        midi => {
          this.setState({midi}, () => {
            this.loadDefaultSettings()
            this.restoreMidiOutput()
            this.listenToMidiButtons()
          })

          // devices can be connected later, and programs started again
          midi.addEventListener("statechange", () => {
            this.restoreMidiOutput()
            this.listenToMidiButtons()
          })
        },
        error => console.warn("failed to get MIDI")) // TODO: we shoudl show some kind of error lightbox possibly?
    }
  }

  findLayout(choice) {
    return resolveLayout(choice, { width: window.innerWidth, height: window.innerHeight })
  }

  // for the styles, see st/global.css
  applyLayout({mode, scale}) {
    let root = document.documentElement
    root.dataset.layout = mode
    // small windows have their own sizes in the styles
    root.style.setProperty("--note-scale", Math.max(1, scale))
  }

  setLayoutChoice(choice) {
    saveLayoutChoice(choice)
    this.refreshLayout(null, choice)
  }

  // called for every change of the window, but most of them don't make a difference
  refreshLayout(event, choice=this.state.layout.choice) {
    let previous = this.state.layout
    let layout = this.findLayout(choice)

    if (["choice", "mode", "scale"].every(name => layout[name] == previous[name])) { return }

    this.applyLayout(layout)
    this.setState({ layout: {...previous, ...layout} })
  }

  loadDefaultSettings() {
    const defaultMidiInput = readConfig("defaults:midiIn")
    if (defaultMidiInput) {
      const inputs = this.midiInputs()
      if (inputs) {
        let idx = 0
        for (let input of this.midiInputs()) {
          if (input.name == defaultMidiInput) {
            this.setInput(idx)
          }
          idx++
        }
      }
    }
  }

  // the midi device that was used for the output the last time
  restoreMidiOutput() {
    let {midi, outputDeviceType, midiOutputChannel} = this.state

    if (outputDeviceType != "midi" || midiOutputChannel?.output.state == "connected") {
      return
    }

    let {name, channel, instrument} = readConfig("defaults:midiOut") || {}
    let output = name && findDevice([...midi.outputs.values()], name)

    if (output) {
      midiOutputChannel = new MidiChannel(output, channel)
      midiOutputChannel.setInstrument(instrument)
      this.setState({ midiOutputChannel })
    }
  }

  componentDidMount() {
    window.addEventListener("resize", this.refreshLayout)

    dispatch(this, {
      "lightboxClosed": e => this.setState({currentLightbox: null}),
      "closeLightbox": e => this.refs.currentLightbox.close(),
      "showLightbox": (e, lb) => {
        this.setState({
          currentLightbox: lb
        })
      },
      "pickMidi": (e) => {
        this.setState({
          currentLightbox: this.renderMidiLightbox()
        })
      }
    })
  }

  componentWillUnmount() {
    window.removeEventListener("resize", this.refreshLayout)

    if (this.state.midiInput) {
      console.log(`Unbinding: ${this.state.midiInput.name}`)
      this.state.midiInput.onmidimessage = undefined
    }
  }

  midiProps() {
    return {
      midi: this.state.midi,
      midiInput: this.state.midiInput,
      midiOutput: this.state.midiOutputChannel,
    }
  }

  // these are mixed into all children's props (lightboxes included)
  pageProps() {
    return {
      ...this.midiProps(),
      inSession: !!this.state.session,
      ref: this.currentPageRef ||= React.createRef()
    }
  }

  render() {
    let pageProps = this.pageProps()

    return <LayoutContext.Provider value={this.state.layout}><div className="page_layout">
      <div className="header_spacer">
        {this.renderHeader()}
        {this.state.session && <SessionBar
          session={this.state.session}
          addTime={this.addSessionTime}
          setSession={this.setSession} />}
      </div>

      <Routes>
        <Route path="/" element={<SightReadingPage {...pageProps} />} />
        <Route path="/staff2" element={<SightReadingPage useStaffTwo={true} {...pageProps} />} />
        {!FRONTEND_ONLY && <Route path="/login" element={<LoginPage/>} />}
        {!FRONTEND_ONLY && <Route path="/register" element={<RegisterPage/>} />}

        <Route path="/session" element={<SessionPage setSession={this.setSession} {...pageProps} />} />
        <Route path="/rhythm" element={<RhythmPage {...pageProps} />} />
        <Route path="/run" element={<NoteRunPage {...pageProps} />} />
        <Route path="/technique" element={<TechniquePage {...pageProps} />} />

        <Route path="/ear-training">
          <Route path="interval-melodies" element={<EarTrainingPage exercise="melody_recognition" {...pageProps} />} />
          <Route path="melody-playback" element={<EarTrainingPage exercise="melody_playback" {...pageProps} />} />
          <Route index element={<Navigate replace to="/ear-training/interval-melodies" />} />
        </Route>

        <Route path="/flash-cards">
          // The key hack here is to get the page to re-render when selecting a different type due to how settings and loaded and cached
          <Route path="note-math" element={<FlashCardPage key="note_math" exercise="note_math" {...pageProps} />} />
          <Route path="chord-identification" element={<FlashCardPage key="chord_identification" exercise="chord_identification" {...pageProps} />} />
          <Route path="keys" element={<FlashCardPage key="keys" exercise="keys" {...pageProps} />} />
          <Route index element={<Navigate replace to="/flash-cards/note-math" />} />
        </Route>

        <Route path="/play-along">
          <Route index element={<SongsPage filter={FRONTEND_ONLY ? "online" : "server"} {...pageProps} />} />
          <Route path="online" element={<SongsPage filter="online" {...pageProps} />} />
          <Route path="online/:song_id" element={<PlayAlongPage midiSource="online" {...pageProps} />} />
          <Route path="online/:song_id/:level" element={<PlayAlongPage midiSource="online" {...pageProps} />} />
          <Route path="reading" element={<SongsPage filter="reading" {...pageProps} />} />
          <Route path="reading/:song_id" element={<PlayAlongPage midiSource="reading" {...pageProps} />} />
          <Route path="local" element={<SongsPage filter="local" {...pageProps} />} />
          <Route path="local/:entry_id" element={<PlayAlongPage midiSource="local" {...pageProps} />} />
          <Route path="recent" element={<SongsPage filter="recent" {...pageProps} />} />
          <Route path="*" element={<SongsPage filter="invalid" {...pageProps} />} />
        </Route>

        <Route path="/stats" element={<StatsPage {...pageProps} />} />
        <Route path="/latency" element={<LatencyPage {...pageProps} />} />
        <Route path="/midi-monitor" element={<MidiMonitorPage {...pageProps} />} />
        <Route path="/new-song" element={<PlayAlongPage newSong={true} editorOpen={true} {...pageProps} />} />

        <Route path="/song/:song_id/:song_slug" element={<PlayAlongPage {...pageProps} />} />

        {guideRoutes()}

        <Route path="*" element={<NotFoundPage/>} />
      </Routes>

      {this.renderCurrentLightbox()}
    </div></LayoutContext.Provider>
  }

  renderCurrentLightbox() {
    if (!this.state.currentLightbox) { return }

    let lb = React.cloneElement(this.state.currentLightbox, {
      ref: "currentLightbox",
      ...this.midiProps()
    })

    return lb
  }

  doLogout() {
    let request = new XMLHttpRequest()
    request.open("POST", "/logout.json")
    let data = new FormData()
    data.append("csrf_token", csrfToken())
    request.send(data)

    request.onload = (e) => {
      let res = JSON.parse(request.responseText)
      initApp(res)
    }
  }

  renderHeader() {
    return <Header
      midiInput={this.state.midiInput}
      doLogout={this.doLogout.bind(this)}
      />
  }

  midiInputs() {
    if (!this.state.midi) return;
    return [...this.state.midi.inputs.values()];
  }

  setInput(idx) {
    if (idx === undefined) {
      return
    }

    let input = this.midiInputs()[idx]

    if (!input) {
      this.setState({
        midiInput: null,
        midiInputIdx: null,
      })
      return
    }

    if (this.state.midiInput) {
      console.log(`Unbinding: ${this.state.midiInput.name}`)
      this.state.midiInput.onmidimessage = undefined
    }

    console.log(`Binding to: ${input.name}`)
    input.onmidimessage = this.onMidiMessage.bind(this)

    this.setState({
      midiInput: input,
      midiInputIdx: idx,
    })

    return input
  }

  onMidiMessage(message) {
    // forward to output if necessary
    if (this.state.forwardMidi && this.state.midiOutputChannel) {
      this.state.midiOutputChannel.sendMessage(message.data)
    }

    // see onMidiButton
    if (parseButton(this.state.midiButtons, message)) { return }

    const page = this.currentPageRef && this.currentPageRef.current

    // proxy message to the current page
    if (page && page.onMidiMessage) {
      page.onMidiMessage(message)
    }
  }

  // the buttons might use another input than the keys, it doesn't have to be selected
  listenToMidiButtons() {
    for (let input of this.midiInputs()) {
      // this doesn't do anything when it was added before
      input.addEventListener("midimessage", this.onMidiButton)
    }
  }

  onMidiButton(message) {
    let {button, isPressed} = parseButton(this.state.midiButtons, message) || {}

    // like the notes it's ignored when the browser tab isn't active
    if (!isPressed || document.hidden || this.state.currentLightbox) { return }

    let time = performance.now()
    let isSame = this.lastButton?.button == button && time - this.lastButton.time < SAME_BUTTON_TIME
    this.lastButton = { button, time }

    if (!isSame) {
      this.currentPageRef?.current?.midiButtons?.[button]?.()
    }
  }

  renderMidiLightbox() {
    return <DevicePickerLightbox
      midiButtons={this.state.midiButtons}
      forwardMidi={this.state.forwardMidi}
      selectedInputIdx={this.state.midiInputIdx}
      selectedOutputChannel={this.state.midiOutputChannel}
      selectedOutputIdx={this.state.midiOutputIdx}
      selectedOutputDeviceType={this.state.outputDeviceType}

      onClose={lb => {
        let config = lb.midiConfiguration()
        let input = this.setInput(config.inputIdx)

        let output = config.outputChannel

        if (config.outputDeviceType == "internal") {
          output = SampleOutput.getInstance()
        }

        this.setState({
          forwardMidi: config.forwardMidi,
          midiOutputChannel: output,
          midiOutputIdx: config.outputIdx,
          outputDeviceType: config.outputDeviceType,
          midiButtons: config.midiButtons,
        })

        saveMidiButtons(config.midiButtons)
        writeConfig("defaults:midiIn", input ? input.name : undefined)
        writeConfig("defaults:forwardMidi", config.forwardMidi ? "1" : undefined)
        writeConfig("defaults:outputDeviceType", config.outputDeviceType || undefined)

        if (config.outputDeviceType == "midi" && output) {
          writeConfig("defaults:midiOut", {
            name: output.output.name, channel: output.channel, instrument: output.lastProgramNumber
          })
        }
      }} />
  }
}

export default class App extends React.Component {
  static Layout = Layout

  render() {
    return <BrowserRouter>
      <Layout />
    </BrowserRouter>
  }
}

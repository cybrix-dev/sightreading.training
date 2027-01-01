import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"
import {useLocation, useNavigate} from "react-router-dom"

import Hotkeys from "st/components/hotkeys"
import {
  SESSION_MINUTES, KIND_PATHS, loadWeaknesses, planBlocks, createSession, currentBlock,
  formatTime, loadSessionMinutes, saveSessionMinutes
} from "st/practice_session"
import {setTitle} from "st/globals"
import {t} from "st/i18n"

import pageContainerStyles from "../page_container.module.css"
import styles from "./session_page.module.css"

// Starts a practice session, and shows how long everything was practiced when it's over. In
// between the other pages are used, see st/components/session_bar
class SessionPage extends React.PureComponent {
  static propTypes = {
    setSession: types.func.isRequired,
    navigate: types.func.isRequired,
    finished: types.object, // the session that has just ended
  }

  constructor(props) {
    super(props)

    this.state = { minutes: loadSessionMinutes() }
    this.weaknesses = loadWeaknesses()
    this.start = this.start.bind(this)

    this.keyMap = {
      " ": event => {
        event.preventDefault()
        this.start()
      },
    }

    // see st/midi_buttons
    this.midiButtons = { play: this.start, record: this.start }
  }

  componentDidMount() {
    setTitle(t("session.title"))
  }

  get blocks() {
    return planBlocks(this.state.minutes, this.weaknesses)
  }

  setMinutes(minutes) {
    saveSessionMinutes(minutes)
    this.setState({ minutes })
  }

  start() {
    let session = createSession(this.state.minutes, this.blocks)
    this.props.setSession(session)
    this.props.navigate(KIND_PATHS[currentBlock(session).kind])
  }

  render() {
    return <main className={classNames(pageContainerStyles.page_container, styles.session_page)}>
      <h2>{t("session.title")}</h2>
      {this.renderFinished()}
      <p>{t("session.intro")}</p>

      <div className={styles.minutes}>
        {SESSION_MINUTES.map(minutes =>
          <button
            key={minutes}
            type="button"
            aria-pressed={minutes == this.state.minutes}
            className={classNames({ outline: minutes != this.state.minutes })}
            onClick={() => this.setMinutes(minutes)}>
            {t("session.minutes", { minutes })}
          </button>
        )}
      </div>

      <ol className={styles.blocks}>
        {this.blocks.map(({kind, minutes, isWeakest}, idx) =>
          <li key={kind}>
            <strong>{t(`session.kind.${kind}`)}</strong>
            <span>{t("session.minutes", { minutes })}</span>
            <span className={styles.reason}>
              {isWeakest ? t("session.weakest") : idx == 0 && t("session.warm_up")}
            </span>
          </li>
        )}
      </ol>

      <button type="button" className="big_button" onClick={this.start}>{t("session.start")}</button>
      <Hotkeys keyMap={this.keyMap} />
    </main>
  }

  renderFinished() {
    let {finished} = this.props
    if (!finished) { return }

    let {blocks} = finished
    // rounded first, so that they add up to the total
    let times = finished.times.map(Math.round)
    let total = times.reduce((sum, time) => sum + time, 0)

    return <section className={styles.finished} role="status">
      <strong>{t("session.finished", { time: formatTime(total) })}</strong>
      <ul>
        {blocks.map(({kind}, idx) => times[idx] > 0 &&
          <li key={kind}>{t(`session.kind.${kind}`)}: {formatTime(times[idx])}</li>
        )}
      </ul>
    </section>
  }
}

export default React.forwardRef(function SessionPageWithLocation(props, ref) {
  return <SessionPage
    {...props}
    ref={ref}
    navigate={useNavigate()}
    finished={useLocation().state?.finished} />
})

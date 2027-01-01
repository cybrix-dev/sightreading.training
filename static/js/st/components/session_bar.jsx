import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"
import {useLocation, useNavigate} from "react-router-dom"

import {KIND_PATHS, currentBlock, remainingTime, nextBlock, formatTime} from "st/practice_session"
import {t} from "st/i18n"

import styles from "./session_bar.module.css"

// in milliseconds
const UPDATE_TIME = 1000

// a longer time between two updates is from a computer that was asleep
const MAX_UPDATE_TIME = 3000

// Below the header of the app while there's a practice session, see st/practice_session.
// The exercise isn't interrupted when the time is up, the user decides when to go on
export default function SessionBar({session, addTime, setSession}) {
  let navigate = useNavigate()
  let {pathname} = useLocation()

  let {kind} = currentBlock(session)
  let isPaused = pathname != KIND_PATHS[kind]

  // the time only counts while practicing
  React.useEffect(() => {
    if (isPaused) { return }
    let last = performance.now()

    let interval = setInterval(() => {
      let now = performance.now()
      if (!document.hidden) {
        addTime(Math.min(now - last, MAX_UPDATE_TIME) / 1000)
      }
      last = now
    }, UPDATE_TIME)

    return () => clearInterval(interval)
  }, [isPaused, session.index, addTime])

  // the styles make room for it on every page
  React.useEffect(() => {
    document.documentElement.classList.add("has_session")
    return () => document.documentElement.classList.remove("has_session")
  }, [])

  let finish = () => {
    setSession(null)
    navigate("/session", { state: { finished: session } })
  }

  let goOn = () => {
    let next = nextBlock(session)
    if (!next) { return finish() }
    setSession(next)
    navigate(KIND_PATHS[currentBlock(next).kind])
  }

  let isLast = !nextBlock(session)
  let remaining = remainingTime(session)
  let isOver = remaining == 0

  return <div className={styles.session_bar}>
    <span className={styles.name}>{t("session.title")}</span>
    <strong>{session.index + 1}/{session.blocks.length} {t(`session.kind.${kind}`)}</strong>
    <span className={classNames(styles.time, { [styles.is_over]: isOver })}>
      {isPaused ? t("session.paused") :
        isOver ? t("session.time_up") : t("session.remaining", { time: formatTime(remaining) })}
    </span>

    <span className={styles.buttons}>
      {isPaused ?
        <button type="button" onClick={() => navigate(KIND_PATHS[kind])}>{t("session.back")}</button> :
        !isLast && <button type="button" className={classNames({ outline: !isOver })} onClick={goOn}>
          {t("session.next")}
        </button>}
      <button
        type="button"
        className={classNames({ outline: !isLast || !isOver || isPaused })}
        onClick={finish}>{t("session.finish")}</button>
    </span>
  </div>
}

SessionBar.propTypes = {
  session: types.object.isRequired,
  addTime: types.func.isRequired, // gets the seconds
  setSession: types.func.isRequired, // null when it's over
}

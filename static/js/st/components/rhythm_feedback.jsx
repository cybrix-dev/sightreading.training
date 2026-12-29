import * as React from "react"
import * as types from "prop-types"

import {t} from "st/i18n"
import styles from "./rhythm_feedback.module.css"

// in the order they are shown, the last two are only hints
const RESULTS = ["right", "early", "late", "wrong", "missed", "extra", "short", "ringing"]

// it can't be heard if it's off by less than that, in milliseconds
const EXACT = 10

// Sums up how a line was played. The colors are the same as for the notes
export default class RhythmFeedback extends React.PureComponent {
  static propTypes = {
    feedback: types.object.isRequired, // see judgeLine in st/rhythm_timing
  }

  render() {
    let {counts} = this.props.feedback

    return <>
      {RESULTS.filter(name => counts[name]).map(name =>
        <span key={name} className={styles[name]}>
          {t(`rhythm.result.${name}`, { count: counts[name] })}
        </span>
      )}
      {this.renderTendency()}
    </>
  }

  renderTendency() {
    let {tendency} = this.props.feedback
    if (tendency == null) { return }

    let ms = Math.abs(tendency)
    let text = ms < EXACT ? t("rhythm.tendency.exact") :
      tendency < 0 ? t("rhythm.tendency.early", { ms }) : t("rhythm.tendency.late", { ms })

    return <span className={styles.tendency}>{text}</span>
  }
}

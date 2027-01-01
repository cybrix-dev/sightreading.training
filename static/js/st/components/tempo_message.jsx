import * as React from "react"
import * as types from "prop-types"

import {t} from "st/i18n"
import styles from "./level_message.module.css"

// Suggests another tempo, see st/tempo_progress
export default class TempoMessage extends React.PureComponent {
  static propTypes = {
    bpm: types.number.isRequired,
    suggestedBpm: types.number.isRequired,
    onAccept: types.func.isRequired,
    onDismiss: types.func.isRequired,
  }

  render() {
    let {bpm, suggestedBpm, onAccept, onDismiss} = this.props

    return <div className={styles.level_message} role="status">
      <span>
        {suggestedBpm > bpm ?
          t("tempo.faster", { bpm: suggestedBpm }) :
          t("tempo.slower", { bpm: suggestedBpm })}
      </span>
      <button type="button" onClick={onAccept}>{t("tempo.accept")}</button>
      <button type="button" className="outline" onClick={onDismiss}>{t("levels.not_now")}</button>
    </div>
  }
}

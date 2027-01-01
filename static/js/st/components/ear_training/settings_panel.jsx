import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"
import {NavLink} from "react-router-dom"

import {t} from "st/i18n"
import styles from "st/components/settings_panel.module.css"

// The settings of an exercise are its children
export default class EarTrainingSettings extends React.PureComponent {
  static propTypes = {
    close: types.func.isRequired,
    children: types.node,
  }

  render() {
    let exercise = (path, name) => <NavLink
      to={`/ear-training/${path}`}
      className={({isActive}) => classNames("button", styles.toggle_option, {
        [styles.active]: isActive
      })}>
      {name}
    </NavLink>

    return <section className={styles.settings_panel}>
      <div className={styles.settings_header}>
        <h3>{t("common.settings")}</h3>
        <button type="button" onClick={this.props.close}>{t("common.close")}</button>
      </div>

      <section className={styles.settings_group}>
        <h4>{t("flash_cards.exercise")}</h4>
        <div className={styles.button_list}>
          {exercise("interval-melodies", t("ear.learn_intervals"))}
          {exercise("melody-playback", t("ear.play_back_melodies"))}
        </div>
      </section>

      {this.props.children}
    </section>
  }
}

// one of them
export function SettingsGroup({title, hint, children}) {
  return <section className={styles.settings_group}>
    <h4>{title}</h4>
    {children}
    {hint && <p className={styles.group_hint}>{hint}</p>}
  </section>
}

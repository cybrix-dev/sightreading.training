import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import {t} from "st/i18n"
import styles from "st/components/settings_panel.module.css"

// part of the settings of every exercise with an on-screen keyboard
export default class KeyboardSettings extends React.PureComponent {
  static propTypes = {
    showComputerKeys: types.bool.isRequired,
    setShowComputerKeys: types.func.isRequired,
  }

  render() {
    return <section className={classNames(styles.settings_group, styles.keyboard_settings)}>
      <h4>{t("settings.keyboard")}</h4>
      <label className={styles.checkbox_row}>
        <input
          type="checkbox"
          checked={this.props.showComputerKeys}
          onChange={e => this.props.setShowComputerKeys(e.target.checked)} />
        {" "}
        {t("settings.computer_keys")}
      </label>
    </section>
  }
}

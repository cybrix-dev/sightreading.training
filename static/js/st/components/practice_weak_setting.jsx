import * as React from "react"
import * as types from "prop-types"

import {t} from "st/i18n"

import settingsPanelStyles from "st/components/settings_panel.module.css"

// if difficult things should come up more often, see st/practice_weights
export default class PracticeWeakSetting extends React.PureComponent {
  static propTypes = {
    practiceWeak: types.bool.isRequired,
    setPracticeWeak: types.func.isRequired,
  }

  render() {
    return <label
      className={settingsPanelStyles.checkbox_row}
      title={t("settings.practice_weak_hint")}>
      <input
        type="checkbox"
        checked={this.props.practiceWeak}
        onChange={e => this.props.setPracticeWeak(e.target.checked)} />
      {" "}
      {t("settings.practice_weak")}
    </label>
  }
}

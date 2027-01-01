import * as React from "react"
import classNames from "classnames"

import {t} from "st/i18n"
import {LAYOUT_CHOICES} from "st/layout_mode"
import {LayoutContext} from "st/components/layout_context"
import styles from "st/components/settings_panel.module.css"

// part of the settings of every exercise, it's the same for all of them
export default class LayoutSettings extends React.PureComponent {
  static contextType = LayoutContext

  render() {
    let {choice, setChoice} = this.context

    return <section className={classNames(styles.settings_group, styles.layout_settings)}>
      <h4>{t("settings.width")}</h4>
      <div className={styles.button_group}>
        {LAYOUT_CHOICES.map(name => <button
          key={name}
          type="button"
          aria-pressed={name == choice}
          className={classNames(styles.toggle_option, { [styles.active]: name == choice })}
          onClick={() => setChoice(name)}>
          {t(`settings.width.${name}`)}
        </button>)}
      </div>
      <p className={styles.group_hint}>{t("settings.width_hint")}</p>
    </section>
  }
}

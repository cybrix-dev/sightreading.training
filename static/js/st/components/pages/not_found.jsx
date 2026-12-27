import * as React from "react"

import {setTitle} from "st/globals"
import {t} from "st/i18n"

import pageContainerStyles from "../page_container.module.css"

export default class NotFoundPage extends React.PureComponent {
  componentDidMount() {
    setTitle(t("not_found.title"))
  }

  render() {
    return <div className={`not_found_page ${pageContainerStyles.page_container}`}>
      <h2>{t("not_found.title")}</h2>
      <p>{t("not_found.details")}</p>
    </div>
  }
}

import * as React from "react"

import Select from "st/components/select"
import {t, getLanguage, setLanguage, LANGUAGES} from "st/i18n"

export default function LanguagePicker() {
  return <label title={t("nav.language")}>
    <Select
      name="language"
      value={getLanguage()}
      onChange={setLanguage}
      options={LANGUAGES} />
  </label>
}

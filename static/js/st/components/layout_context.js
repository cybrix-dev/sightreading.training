import * as React from "react"

import {resolveLayout} from "st/layout_mode"

// What resolveLayout returns, and setChoice for changing it. The value comes from
// st/components/app, it only changes when the layout does and not with every size of the window
export const LayoutContext = React.createContext({
  ...resolveLayout("standard", { width: 1280, height: 800 }),
  setChoice: () => {},
})

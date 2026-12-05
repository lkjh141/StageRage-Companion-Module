import { crewControl } from './crewControl.js'
import { lightMusic } from './lightMusic.js'
import { timecode } from './timecode.js'

// The Bridges that have a control API today. The Video Bridge is not here yet: its control API is being moved to the same scoped keys (plan S35), and a module that talked to
// the old one would have to be rewritten. It joins when that is done.
export const DEFINITIONS = { crewControl, lightMusic, timecode }
export const BRIDGE_IDS = Object.keys(DEFINITIONS)

import { Regex } from '@companion-module/base'

export const BRIDGES = {
	crewControl: { label: 'Crew Control Bridge', defaultPort: 57521 },
	video: { label: 'Video Bridge', defaultPort: 57492 },
	timecode: { label: 'Timecode Bridge', defaultPort: 57511 },
	lightMusic: { label: 'Light Music Bridge', defaultPort: 57541 },
}

export function getConfigFields() {
	return [
		{
			type: 'dropdown',
			id: 'bridge',
			label: 'Bridge',
			width: 6,
			default: 'crewControl',
			choices: Object.entries(BRIDGES).map(([id, b]) => ({ id, label: b.label })),
		},
		{ type: 'textinput', id: 'host', label: 'Bridge address', width: 6, regex: Regex.HOSTNAME },
		{ type: 'number', id: 'port', label: 'Port (0 = the Bridge default)', width: 4, min: 0, max: 65535, default: 0 },
		{ type: 'secret-text', id: 'key', label: 'Key from the Bridge window', width: 8 },
	]
}

const KEY_PATTERN = /^[A-Za-z0-9._~-]{16,512}$/

// Returns { ok: true, bridge, host, port, key } or { ok: false, error }. Never echoes the key in an error.
export function validateConfig(config) {
	const c = config ?? {}
	const bridge = BRIDGES[c.bridge]
	if (!bridge) return { ok: false, error: 'Choose a Bridge' }
	const host = typeof c.host === 'string' ? c.host.trim() : ''
	if (!host) return { ok: false, error: 'Enter the Bridge address' }
	if (!/^[A-Za-z0-9.-]{1,253}$/.test(host) && !/^\[?[0-9A-Fa-f:]+\]?$/.test(host)) {
		return { ok: false, error: 'The Bridge address is not a valid host name or IP address' }
	}
	const rawPort = Number(c.port ?? 0)
	if (!Number.isInteger(rawPort) || rawPort < 0 || rawPort > 65535)
		return { ok: false, error: 'The port must be 0-65535' }
	const port = rawPort === 0 ? bridge.defaultPort : rawPort
	const key = typeof c.key === 'string' ? c.key.trim() : ''
	if (!KEY_PATTERN.test(key)) return { ok: false, error: 'Paste the key shown in the Bridge window' }
	return { ok: true, bridge: c.bridge, host, port, key }
}

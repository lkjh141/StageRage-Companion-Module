import { Regex } from '@companion-module/base'
import { classifyHost } from './client/addressPolicy.js'
import { DEFINITIONS } from './bridges/index.js'

// The Bridges this module controls and the port of each one's control API (not the port of its other services).
export const BRIDGES = Object.fromEntries(
	Object.entries(DEFINITIONS).map(([id, def]) => [id, { label: def.label, defaultPort: def.port }]),
)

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
		{
			type: 'textinput',
			id: 'host',
			label: 'Bridge address (this computer or a private network only)',
			width: 6,
			regex: Regex.HOSTNAME,
		},
		{
			type: 'number',
			id: 'port',
			label: 'Port (0 = the Bridge control API default)',
			width: 4,
			min: 0,
			max: 65535,
			default: 0,
		},
		{ type: 'secret-text', id: 'key', label: 'Key from the Bridge window', width: 8 },
		{
			type: 'checkbox',
			id: 'secure',
			label: 'Secure connection (HTTPS: needed for any Bridge on another computer)',
			width: 12,
			default: false,
		},
		{
			type: 'textinput',
			id: 'ca',
			label: "The Bridge's certificate authority (PEM text, for a secure connection)",
			width: 12,
			default: '',
		},
	]
}

const KEY_PATTERN = /^[A-Za-z0-9._~-]{16,512}$/
const PEM_PATTERN =
	/^-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----(\s*-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----)*$/

// Returns { ok: true, bridge, host, port, key, secure, ca } or { ok: false, error }. Never echoes the key in an error.
export function validateConfig(config) {
	const c = config ?? {}
	const bridge = BRIDGES[c.bridge]
	if (!bridge) return { ok: false, error: 'Choose a Bridge' }
	const host = typeof c.host === 'string' ? c.host.trim() : ''
	if (!host) return { ok: false, error: 'Enter the Bridge address' }
	if (!/^[A-Za-z0-9.-]{1,253}$/.test(host) && !/^\[?[0-9A-Fa-f:]+\]?$/.test(host)) {
		return { ok: false, error: 'The Bridge address is not a valid host name or IP address' }
	}
	const kind = classifyHost(host)
	if (!kind)
		return {
			ok: false,
			error:
				'That address is not on this computer or a private network. A control key is never sent over the internet.',
		}
	const rawPort = Number(c.port ?? 0)
	if (!Number.isInteger(rawPort) || rawPort < 0 || rawPort > 65535)
		return { ok: false, error: 'The port must be 0-65535' }
	const port = rawPort === 0 ? bridge.defaultPort : rawPort
	const key = typeof c.key === 'string' ? c.key.trim() : ''
	if (!KEY_PATTERN.test(key)) return { ok: false, error: 'Paste the key shown in the Bridge window' }
	const secure = c.secure === true
	if (kind === 'private' && !secure)
		return { ok: false, error: 'A Bridge on another computer speaks HTTPS only: tick "Secure connection"' }
	const ca = typeof c.ca === 'string' ? c.ca.trim() : ''
	if (ca && !PEM_PATTERN.test(ca))
		return { ok: false, error: 'The certificate authority must be PEM text starting with -----BEGIN CERTIFICATE-----' }
	return { ok: true, bridge: c.bridge, host, port, key, secure, ca }
}

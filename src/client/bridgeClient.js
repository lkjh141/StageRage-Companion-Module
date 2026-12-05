// A small client for a StageRage Bridge's control API (docs: the Bridge's own control API pages). It has no Companion imports, so it can be reused by another program.
//   - `GET /v1/state`, `GET /v1/events` (server-sent events), and `POST` routes with a JSON body, every request with `Authorization: Bearer <key>`.
//   - The address must be local (addressPolicy.js). A Bridge on another computer speaks HTTPS only: the connection then needs the Bridge's certificate authority (`ca`, PEM text) and
//     is refused by TLS itself without it. Plain HTTP is for this computer only.
//   - A Bridge's refusal is turned into a BridgeError with a sentence a person can act on; the key is never put in an error, a log line or a URL.
import http from 'node:http'
import https from 'node:https'
import { classifyHost } from './addressPolicy.js'

const MAX_BODY = 64 * 1024
const REQUEST_MS = 6000

export class BridgeError extends Error {
	constructor(message, { status = 0, code = '', retryInMs = null } = {}) {
		super(message)
		this.name = 'BridgeError'
		this.status = status
		this.code = code
		this.retryInMs = retryInMs
	}
}

const WORDS = {
	400: 'The Bridge did not accept that.',
	401: 'The Bridge did not accept the key. Make a new one in the Bridge window.',
	403: 'This key is not allowed to do that. Give it the permission in the Bridge window, or use the computer the Bridge allows.',
	404: 'The control API is switched off on that Bridge, or this Bridge does not have that command.',
	409: 'The Bridge refused that right now.',
	413: 'The request was too large.',
	423: 'The show lock is on in the Bridge window.',
	429: 'The Bridge is being asked too often. Wait a moment.',
	503: 'The Bridge cannot do that right now.',
}

/** Throws when the settings could never connect; returns the plan: { secure, host, port }. */
export function planConnection({ host, port, secure }) {
	const kind = classifyHost(host)
	if (!kind)
		throw new BridgeError(
			'That address is not on this computer or a private network. A control key is never sent over the internet.',
		)
	if (kind === 'private' && !secure)
		throw new BridgeError(
			'A Bridge on another computer speaks HTTPS only. Tick "Secure connection" and paste its certificate authority.',
		)
	return {
		secure: Boolean(secure),
		host: String(host)
			.trim()
			.replace(/^\[|\]$/g, ''),
		port,
	}
}

/**
 * @param {{ host: string, port: number, key: string, secure?: boolean, ca?: string }} options
 */
export function createClient({ host, port, key, secure = false, ca = '' }) {
	const plan = planConnection({ host, port, secure })
	const lib = plan.secure ? https : http
	const base = {
		host: plan.host,
		port: plan.port,
		headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
	}
	const tls = plan.secure
		? {
				...(ca.trim() ? { ca: ca.trim() } : {}),
				minVersion: 'TLSv1.2',
				servername: classifyHost(plan.host) && /^[a-z]/i.test(plan.host) ? plan.host : undefined,
			}
		: {}

	function request(method, path, body) {
		return new Promise((resolve, reject) => {
			const payload = body === undefined ? null : JSON.stringify(body)
			const headers = {
				...base.headers,
				...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
			}
			const req = lib.request({ ...base, ...tls, method, path, headers, timeout: REQUEST_MS }, (res) => {
				let text = ''
				res.setEncoding('utf8')
				res.on('data', (chunk) => {
					text += chunk
					if (text.length > MAX_BODY) req.destroy(new BridgeError('The Bridge answered with too much.'))
				})
				res.on('end', () => {
					let json = null
					try {
						json = JSON.parse(text)
					} catch {
						/* not JSON */
					}
					if (res.statusCode >= 200 && res.statusCode < 300)
						return resolve({ status: res.statusCode, json: json ?? {} })
					const code = json && typeof json.code === 'string' ? json.code : ''
					const said = json && typeof json.error === 'string' ? json.error.slice(0, 200) : ''
					reject(
						new BridgeError(
							(res.statusCode === 401 ? '' : said) || WORDS[res.statusCode] || `The Bridge answered ${res.statusCode}.`,
							{ status: res.statusCode, code, retryInMs: Number.isFinite(json?.retryInMs) ? json.retryInMs : null },
						),
					)
				})
			})
			req.on('timeout', () => req.destroy(new BridgeError('The Bridge did not answer in time.')))
			req.on('error', (error) => {
				if (error instanceof BridgeError) return reject(error)
				const tlsProblem = /certificate|self.signed|unable to verify|CERT_|SSL|TLS/i.test(
					String(error.code) + String(error.message),
				)
				reject(
					new BridgeError(
						tlsProblem
							? "The Bridge's certificate is not trusted. Paste its certificate authority in the settings."
							: 'The Bridge cannot be reached.',
					),
				)
			})
			if (payload) req.write(payload)
			req.end()
		})
	}

	/** Opens the event stream; calls onEvent(type, data) for each event and onClose(error) once when it ends. Returns { close() }. */
	function subscribe(onEvent, onClose = () => {}) {
		let closed = false
		let req = null
		const end = (error) => {
			if (!closed) {
				closed = true
				try {
					req?.destroy()
				} catch {
					/* gone */
				}
				onClose(error)
			}
		}
		req = lib.request(
			{ ...base, ...tls, method: 'GET', path: '/v1/events', headers: { ...base.headers, Accept: 'text/event-stream' } },
			(res) => {
				if (res.statusCode !== 200) {
					res.resume()
					return end(
						new BridgeError(WORDS[res.statusCode] || `The Bridge answered ${res.statusCode}.`, {
							status: res.statusCode,
						}),
					)
				}
				let buffer = ''
				res.setEncoding('utf8')
				res.on('data', (chunk) => {
					buffer += chunk
					if (buffer.length > MAX_BODY) return end(new BridgeError('The event stream sent too much.'))
					let at
					while ((at = buffer.indexOf('\n\n')) >= 0) {
						const block = buffer.slice(0, at)
						buffer = buffer.slice(at + 2)
						let type = 'message'
						let data = ''
						for (const line of block.split('\n')) {
							if (line.startsWith('event:')) type = line.slice(6).trim()
							else if (line.startsWith('data:')) data += line.slice(5).trim()
						}
						if (!data) continue
						try {
							onEvent(type, JSON.parse(data))
						} catch {
							/* a line that is not JSON is ignored */
						}
					}
				})
				res.on('end', () => end())
				res.on('error', (error) => end(error))
			},
		)
		req.on('error', (error) =>
			end(error instanceof BridgeError ? error : new BridgeError('The Bridge cannot be reached.')),
		)
		req.end()
		return { close: () => end() }
	}

	return {
		// The Bridges answer { ok: true, state }: the state is what callers want.
		state: async () => {
			const answer = (await request('GET', '/v1/state')).json
			return answer && typeof answer.state === 'object' && answer.state !== null ? answer.state : {}
		},
		post: async (path, body = {}) => (await request('POST', path, body)).json,
		subscribe,
	}
}

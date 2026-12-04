import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'

// The one way this module talks to a StageRage Bridge's control API (GET /v1/state with `Authorization: Bearer <key>`; see StageRage's
// docs/operations/bridge-control-keys.md). The rules, each with a test:
//   - the key goes only to the Bridge's own address on this computer or this network: a public address, or a name that does not look like a network-local
//     name, is refused before anything is sent;
//   - plain HTTP only to this computer (loopback); every other address uses HTTPS and checks the certificate; the key never travels in clear over the network;
//   - a name is resolved here and the address it gives must also be a local one (a name that points to a public address is refused: DNS rebinding);
//   - nothing hangs: every request has one deadline, ends with a clean error, and its socket is closed; redirects are never followed;
//   - an error never contains the key, and an answer is at most 1 MB.

export const DEFAULT_TIMEOUT_MS = 5000
const MAX_BODY = 1024 * 1024
const LAN_SUFFIXES = ['.local', '.lan', '.home', '.internal', '.home.arpa', '.localdomain']

export class BridgeError extends Error {
	constructor(code, message) {
		super(message)
		this.name = 'BridgeError'
		this.code = code
	}
}

const stripBrackets = (host) => (host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host)

/** True for an address that is on this computer or a private network: 127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, ::1, fc00::/7, fe80::/10. */
export function isPrivateAddress(address) {
	const a = stripBrackets(String(address)).toLowerCase()
	if (net.isIPv4(a)) {
		const [p, q] = a.split('.').map(Number)
		return (
			p === 10 || p === 127 || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168) || (p === 169 && q === 254)
		)
	}
	if (net.isIPv6(a)) {
		const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a)
		if (mapped) return isPrivateAddress(mapped[1])
		const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(a)
		if (hex) {
			const hi = parseInt(hex[1], 16)
			const lo = parseInt(hex[2], 16)
			return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`)
		}
		if (a === '::1') return true
		const first = parseInt(a.split(':')[0] || '0', 16)
		return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80
	}
	return false
}

export function isLoopbackHost(host) {
	const a = stripBrackets(String(host)).toLowerCase()
	if (a === 'localhost') return true
	if (net.isIPv4(a)) return a.split('.')[0] === '127'
	if (net.isIPv6(a)) return a === '::1' || a === '::ffff:127.0.0.1'
	return false
}

/** A name that belongs to a local network: one label ("stage-pc") or one of the usual local suffixes. A name like example.com is not. */
export function isLanName(host) {
	const h = String(host).toLowerCase()
	if (!/^[a-z0-9.-]{1,253}$/.test(h) || h.startsWith('.') || h.endsWith('.') || h.includes('..')) return false
	return !h.includes('.') || LAN_SUFFIXES.some((s) => h.endsWith(s))
}

/**
 * Where, and how, a configured Bridge may be reached.
 * @param {{ host: string, port: number }} target the validated config
 * @returns {{ ok: true, protocol: 'http' | 'https', host: string, port: number } | { ok: false, error: string }}
 */
export function describeTarget(target) {
	const host = stripBrackets(String(target?.host ?? '').trim())
	const port = Number(target?.port)
	if (!host || !Number.isInteger(port) || port < 1 || port > 65535)
		return { ok: false, error: 'The Bridge address or port is not valid' }
	if (net.isIP(host)) {
		if (!isPrivateAddress(host))
			return { ok: false, error: 'The Bridge must be on this computer or this network, not a public address' }
	} else if (!isLanName(host)) {
		return {
			ok: false,
			error: 'Use the Bridge address on your network (an IP address, or a name such as stage-pc.local)',
		}
	}
	return { ok: true, protocol: isLoopbackHost(host) ? 'http' : 'https', host, port }
}

/** A `lookup` for the socket that refuses any address that is not local, so a name cannot lead the key to the internet. */
export function guardedLookup(lookup = dns.lookup) {
	return (hostname, options, callback) => {
		lookup(hostname, options, (error, address, family) => {
			if (error) return callback(error)
			const list = Array.isArray(address) ? address : [{ address, family }]
			if (!list.every((entry) => isPrivateAddress(entry.address)))
				return callback(
					new BridgeError('TARGET_REFUSED', 'The Bridge name points to a public address, so it is not used'),
				)
			callback(null, address, family)
		})
	}
}

/**
 * One request to the Bridge. Resolves { status, headers, body (parsed JSON or null) }; rejects with a BridgeError (TARGET_REFUSED, TIMEOUT, NETWORK,
 * BAD_RESPONSE, TOO_LARGE). `transport` and `lookup` are for tests.
 */
export function bridgeRequest(
	target,
	key,
	{ path = '/v1/state', timeoutMs = DEFAULT_TIMEOUT_MS, ca, transport = { http, https }, lookup } = {},
) {
	const where = describeTarget(target)
	if (!where.ok) return Promise.reject(new BridgeError('TARGET_REFUSED', where.error))
	if (!/^\/v1\/[a-z/-]{1,60}$/.test(path))
		return Promise.reject(new BridgeError('TARGET_REFUSED', 'Not a Bridge control route'))
	return new Promise((resolve, reject) => {
		let settled = false
		let req
		const finish = (fn, value) => {
			if (settled) return
			settled = true
			clearTimeout(deadline)
			fn(value)
		}
		const deadline = setTimeout(() => {
			finish(reject, new BridgeError('TIMEOUT', `The Bridge did not answer in ${Math.round(timeoutMs / 1000)} s`))
			if (req) req.destroy()
		}, timeoutMs)
		const options = {
			host: where.host,
			port: where.port,
			method: 'GET',
			path,
			agent: false,
			headers: { Accept: 'application/json', Authorization: `Bearer ${key}` },
			lookup: guardedLookup(lookup),
			...(where.protocol === 'https' ? { rejectUnauthorized: true, ...(ca ? { ca } : {}) } : {}),
		}
		try {
			req = transport[where.protocol].request(options, (res) => {
				const chunks = []
				let size = 0
				res.on('data', (chunk) => {
					size += chunk.length
					if (size > MAX_BODY) {
						finish(reject, new BridgeError('TOO_LARGE', 'The Bridge answer is too large'))
						req.destroy()
						return
					}
					chunks.push(chunk)
				})
				res.on('error', () => finish(reject, new BridgeError('NETWORK', 'The connection to the Bridge broke')))
				res.on('end', () => {
					let json = null
					const text = Buffer.concat(chunks).toString('utf8')
					if (text) {
						try {
							json = JSON.parse(text)
						} catch {
							if (res.statusCode >= 200 && res.statusCode < 300)
								return finish(reject, new BridgeError('BAD_RESPONSE', 'The Bridge answer is not JSON'))
						}
					}
					finish(resolve, { status: res.statusCode, headers: res.headers, body: json })
				})
			})
		} catch {
			return finish(reject, new BridgeError('NETWORK', 'The Bridge could not be reached'))
		}
		// Never repeats the key and never copies the system's error text (it can hold the address and the request).
		req.on('error', (error) =>
			finish(
				reject,
				error instanceof BridgeError
					? error
					: new BridgeError('NETWORK', `The Bridge could not be reached (${error.code || 'network error'})`),
			),
		)
		req.end()
	})
}

/** GET /v1/state, with the answer turned into something the module can show. */
export async function getState(target, key, options) {
	const answer = await bridgeRequest(target, key, { ...options, path: '/v1/state' })
	if (
		answer.status === 200 &&
		answer.body &&
		answer.body.ok === true &&
		answer.body.state &&
		typeof answer.body.state === 'object'
	) {
		return { ok: true, state: answer.body.state }
	}
	if (answer.status === 401)
		return { ok: false, reason: 'key', message: 'The Bridge does not accept this key (wrong, expired or revoked)' }
	if (answer.status === 403)
		return {
			ok: false,
			reason: 'refused',
			message:
				'The Bridge refused the request (the key lacks the permission, or the Bridge does not allow this computer)',
		}
	if (answer.status === 429) {
		const seconds = Number(answer.headers['retry-after'])
		return {
			ok: false,
			reason: 'busy',
			retryAfterMs: Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 120) * 1000 : 1000,
			message: 'The Bridge is busy',
		}
	}
	return { ok: false, reason: 'other', message: `The Bridge answered ${answer.status}` }
}

// The LAN-only address policy. A control key must never be sent over the internet, so the module refuses any address that is not on this computer or a private network:
// an IPv4 literal in 127/8, 10/8, 172.16/12, 192.168/16 or 169.254/16, an IPv6 loopback, unique-local or link-local literal, `localhost`, a name ending .local, .lan, .home.arpa
// or .internal, or a name with no dot at all. Anything else (a public address, an ordinary domain name) is refused before a connection is tried. No lookup is made: the check is on the text.

const V4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
const PRIVATE_NAME = /\.(local|lan|internal)$|\.home\.arpa$/i

function ipv4(host) {
	const m = V4.exec(host)
	if (!m) return null
	const parts = m.slice(1).map(Number)
	return parts.every((p) => p >= 0 && p <= 255) ? parts : false
}

/** @returns {'loopback' | 'private' | null} what the host is, or null when it is not a local address */
export function classifyHost(rawHost) {
	const host = String(rawHost ?? '')
		.trim()
		.replace(/^\[|\]$/g, '')
		.toLowerCase()
	if (!host) return null
	const v4 = ipv4(host)
	if (v4 === false) return null
	if (v4) {
		const [a, b] = v4
		if (a === 127) return 'loopback'
		if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254))
			return 'private'
		return null
	}
	if (host.includes(':')) {
		if (!/^[0-9a-f:.]+$/.test(host)) return null
		if (host === '::1') return 'loopback'
		if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)) return 'private'
		return null
	}
	if (host === 'localhost') return 'loopback'
	if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(host)) return null
	if (!host.includes('.') || PRIVATE_NAME.test(host)) return 'private'
	return null
}

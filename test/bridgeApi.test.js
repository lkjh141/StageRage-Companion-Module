import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
	BridgeError,
	describeTarget,
	getState,
	guardedLookup,
	isLanName,
	isLoopbackHost,
	isPrivateAddress,
	bridgeRequest,
} from '../src/bridgeApi.js'
import { startMockBridge, STATES } from './helpers/mockBridge.js'

const KEY = 'srk_0a1b2c3d_' + 'K'.repeat(43)

// C1: contract tests. The mock is the Bridge's control listener (same routes, refusals and wording as StageRage's controlListener.js); each Bridge
// kind brings its own state shape, and the module must hand the state over untouched and map every refusal.
for (const [kind, state] of Object.entries(STATES)) {
	test(`C1 ${kind}: GET /v1/state with the key as a Bearer token returns the state untouched`, async () => {
		const bridge = await startMockBridge({ key: KEY, state })
		try {
			const r = await getState({ host: '127.0.0.1', port: bridge.port }, KEY)
			assert.deepEqual(r, { ok: true, state })
			assert.equal(bridge.seen.length, 1)
			assert.equal(bridge.seen[0].method, 'GET')
			assert.equal(bridge.seen[0].url, '/v1/state', 'no query string, no other route')
			assert.equal(bridge.seen[0].headers.authorization, `Bearer ${KEY}`)
			assert.equal(bridge.seen[0].headers.origin, undefined, 'the Bridge refuses requests that look like a web page')
			const names = Object.keys(bridge.seen[0].headers).filter(
				(n) => !['host', 'accept', 'authorization', 'connection'].includes(n),
			)
			assert.deepEqual(names, [], 'the key is sent in the Authorization header only, nothing else carries it')
		} finally {
			await bridge.close()
		}
	})
}

test('C1: a wrong, missing or revoked key is the same refusal and never echoes the key', async () => {
	const bridge = await startMockBridge({ key: KEY })
	try {
		const wrong = 'srk_deadbeef_' + 'W'.repeat(43)
		const r = await getState({ host: '127.0.0.1', port: bridge.port }, wrong)
		assert.equal(r.ok, false)
		assert.equal(r.reason, 'key')
		assert.ok(!JSON.stringify(r).includes(wrong), 'the key is not in the result')
		const same = await getState({ host: '127.0.0.1', port: bridge.port }, 'srk_00000000_' + 'x'.repeat(43))
		assert.deepEqual({ ...same, message: '' }, { ...r, message: '' })
	} finally {
		await bridge.close()
	}
})

test('C1: a key without the read permission, a busy Bridge, and an unexpected answer are told apart', async () => {
	const noRead = await startMockBridge({ key: KEY, scopes: ['safe'] })
	const busy = await startMockBridge({ key: KEY, mode: 'busy' })
	try {
		assert.equal((await getState({ host: '127.0.0.1', port: noRead.port }, KEY)).reason, 'refused')
		const b = await getState({ host: '127.0.0.1', port: busy.port }, KEY)
		assert.equal(b.reason, 'busy')
		assert.equal(b.retryAfterMs, 1000)
	} finally {
		await noRead.close()
		await busy.close()
	}
})

test('C1: a redirect is never followed, a non-JSON answer and a 2 MB answer are refused cleanly', async () => {
	const redirect = await startMockBridge({ key: KEY, mode: 'redirect' })
	const badjson = await startMockBridge({ key: KEY, mode: 'badjson' })
	const huge = await startMockBridge({ key: KEY, mode: 'huge' })
	try {
		const r = await getState({ host: '127.0.0.1', port: redirect.port }, KEY)
		assert.equal(r.ok, false)
		assert.equal(redirect.seen.length, 1, 'only the Bridge was asked')
		await assert.rejects(
			getState({ host: '127.0.0.1', port: badjson.port }, KEY),
			(e) => e instanceof BridgeError && e.code === 'BAD_RESPONSE',
		)
		await assert.rejects(
			getState({ host: '127.0.0.1', port: huge.port }, KEY),
			(e) => e instanceof BridgeError && e.code === 'TOO_LARGE',
		)
	} finally {
		await redirect.close()
		await badjson.close()
		await huge.close()
	}
})

// C3: the key never travels where it should not, and a Bridge that does not answer ends cleanly.
test('C3: only this computer and this network are Bridge addresses', () => {
	for (const host of [
		'127.0.0.1',
		'127.1.2.3',
		'10.0.0.5',
		'172.16.0.1',
		'172.31.255.255',
		'192.168.1.20',
		'169.254.1.1',
		'::1',
		'[::1]',
		'fd12:3456::1',
		'fe80::1',
		'::ffff:192.168.1.5',
		'::ffff:c0a8:0105',
	]) {
		assert.equal(isPrivateAddress(host), true, host)
	}
	for (const host of [
		'8.8.8.8',
		'172.15.0.1',
		'172.32.0.1',
		'192.169.1.1',
		'11.0.0.1',
		'2001:4860:4860::8888',
		'::ffff:8.8.8.8',
		'::ffff:0808:0808',
		'',
		'example.com',
	]) {
		assert.equal(isPrivateAddress(host), false, host)
	}
	for (const name of ['stage-pc', 'stage-pc.local', 'Bridge.LAN', 'rig.home.arpa', 'pc.internal'])
		assert.equal(isLanName(name), true, name)
	for (const name of [
		'example.com',
		'stage.pc.example.org',
		'evil.local.example.com',
		'.local',
		'a..local',
		'bad name',
		'local.com',
	])
		assert.equal(isLanName(name), false, name)
	assert.equal(isLoopbackHost('localhost'), true)
	assert.equal(isLoopbackHost('192.168.1.20'), false)
})

test('C3: plain HTTP only to this computer; every other address uses HTTPS', () => {
	assert.deepEqual(describeTarget({ host: '127.0.0.1', port: 57544 }), {
		ok: true,
		protocol: 'http',
		host: '127.0.0.1',
		port: 57544,
	})
	assert.equal(describeTarget({ host: 'localhost', port: 57544 }).protocol, 'http')
	assert.equal(describeTarget({ host: '[::1]', port: 57544 }).protocol, 'http')
	for (const host of ['192.168.1.20', '10.1.1.1', 'stage-pc.local', 'stage-pc'])
		assert.equal(describeTarget({ host, port: 57544 }).protocol, 'https', host)
	for (const host of ['8.8.8.8', 'example.com', '203.0.113.9', '2001:db8::1'])
		assert.equal(describeTarget({ host, port: 57544 }).ok, false, host)
	assert.equal(describeTarget({ host: '127.0.0.1', port: 0 }).ok, false)
})

test('C3: a key is never handed to the network layer for a public address, and a LAN address gets HTTPS only', async () => {
	const calls = []
	const transport = {
		http: {
			request: () => {
				calls.push('http')
				throw new Error('must not be used')
			},
		},
		https: {
			request: (options) => {
				calls.push(['https', options.host, options.rejectUnauthorized])
				throw new Error('stop here')
			},
		},
	}
	for (const host of ['8.8.8.8', 'example.com']) {
		await assert.rejects(bridgeRequest({ host, port: 57541 }, KEY, { transport }), (e) => e.code === 'TARGET_REFUSED')
	}
	assert.deepEqual(calls, [], 'nothing was sent to a public address')
	await assert.rejects(
		bridgeRequest({ host: '192.168.1.20', port: 57541 }, KEY, { transport }),
		(e) => e.code === 'NETWORK',
	)
	assert.deepEqual(
		calls,
		[['https', '192.168.1.20', true]],
		'a LAN address uses HTTPS and checks the certificate; plain HTTP was never touched',
	)
	await assert.rejects(
		bridgeRequest({ host: '127.0.0.1', port: 57541 }, KEY, { transport, path: '/v1/state?x=1' }),
		(e) => e.code === 'TARGET_REFUSED',
	)
})

test('C3: the connection really uses the guarded lookup', async () => {
	let used
	const transport = {
		http: {
			request: () => {
				throw new Error('must not be used')
			},
		},
		https: {
			request: (options) => {
				used = options.lookup
				throw new Error('stop here')
			},
		},
	}
	const resolver = (hostname, options, cb) => cb(null, '93.184.216.34', 4)
	await assert.rejects(
		bridgeRequest({ host: 'stage-pc.local', port: 57541 }, KEY, { transport, lookup: resolver }),
		(e) => e.code === 'NETWORK',
	)
	assert.equal(typeof used, 'function')
	const answer = await new Promise((resolve) => used('stage-pc.local', {}, (e) => resolve(e)))
	assert.ok(
		answer instanceof BridgeError && answer.code === 'TARGET_REFUSED',
		'a public answer is refused by the lookup the socket uses',
	)
})

test('C3: a name that resolves to a public address is refused (DNS rebinding), a local one is allowed', async () => {
	const fake = (address) => (hostname, options, cb) => cb(null, address, 4)
	const publicAnswer = await new Promise((resolve) =>
		guardedLookup(fake('93.184.216.34'))('stage-pc.local', {}, (e) => resolve(e)),
	)
	assert.ok(publicAnswer instanceof BridgeError && publicAnswer.code === 'TARGET_REFUSED')
	const lanAnswer = await new Promise((resolve) =>
		guardedLookup(fake('192.168.1.20'))('stage-pc.local', {}, (e, a) => resolve({ e, a })),
	)
	assert.equal(lanAnswer.e, null)
	assert.equal(lanAnswer.a, '192.168.1.20')
	const all = await new Promise((resolve) =>
		guardedLookup((h, o, cb) =>
			cb(null, [
				{ address: '192.168.1.20', family: 4 },
				{ address: '8.8.8.8', family: 4 },
			]),
		)('x', { all: true }, (e) => resolve(e)),
	)
	assert.ok(all instanceof BridgeError, 'one public answer among several is enough to refuse')
})

test('C3: a Bridge that never answers ends with a clean TIMEOUT within the deadline and leaves no open socket', async () => {
	const bridge = await startMockBridge({ key: KEY, mode: 'hang' })
	try {
		const started = Date.now()
		await assert.rejects(
			getState({ host: '127.0.0.1', port: bridge.port }, KEY, { timeoutMs: 200 }),
			(e) => e instanceof BridgeError && e.code === 'TIMEOUT' && !e.message.includes(KEY),
		)
		assert.ok(Date.now() - started < 1500, 'it did not wait for the system default')
		for (let i = 0; i < 20 && bridge.openSockets() > 0; i += 1) await new Promise((r) => setTimeout(r, 25))
		assert.equal(bridge.openSockets(), 0, 'the socket was closed')
	} finally {
		await bridge.close()
	}
})

test('C3: a Bridge that is not there ends with a clean NETWORK error that does not hold the key or the address', async () => {
	const bridge = await startMockBridge({ key: KEY })
	const port = bridge.port
	await bridge.close()
	await assert.rejects(
		getState({ host: '127.0.0.1', port }, KEY, { timeoutMs: 1000 }),
		(e) => e.code === 'NETWORK' && !e.message.includes(KEY) && !e.message.includes('127.0.0.1'),
	)
})

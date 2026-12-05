import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateConfig, BRIDGES } from '../src/config.js'

const key = 'k'.repeat(32)

test('accepts a valid config and fills the default port', () => {
	const r = validateConfig({ bridge: 'crewControl', host: '192.168.1.20', port: 0, key, secure: true })
	assert.deepEqual(r, {
		ok: true,
		bridge: 'crewControl',
		host: '192.168.1.20',
		port: BRIDGES.crewControl.defaultPort,
		key,
		secure: true,
		ca: '',
	})
})

test('keeps an explicit port', () => {
	assert.equal(validateConfig({ bridge: 'timecode', host: 'stage-pc.local', port: 6000, key, secure: true }).port, 6000)
})

test('refuses an unknown Bridge, empty host, bad port and short key', () => {
	assert.equal(validateConfig({ bridge: 'nope', host: 'a', key }).ok, false)
	assert.equal(validateConfig({ bridge: 'timecode', host: ' ', key }).ok, false)
	assert.equal(validateConfig({ bridge: 'timecode', host: 'a', port: 70000, key }).ok, false)
	assert.equal(validateConfig({ bridge: 'timecode', host: 'a', key: 'short' }).ok, false)
	assert.equal(validateConfig(undefined).ok, false)
})

test('refuses a host with a URL or path in it', () => {
	assert.equal(validateConfig({ bridge: 'timecode', host: 'http://evil/x', key }).ok, false)
})

test('never echoes the key in an error', () => {
	const secret = 'S3CRET-not-valid!'
	const r = validateConfig({ bridge: 'timecode', host: 'a', key: secret })
	assert.equal(r.ok, false)
	assert.ok(!r.error.includes(secret))
})

test('the Bridges are the three that have a control API, each with its control port', () => {
	assert.deepEqual(Object.keys(BRIDGES).sort(), ['crewControl', 'lightMusic', 'timecode'])
	assert.deepEqual(
		[BRIDGES.crewControl.defaultPort, BRIDGES.lightMusic.defaultPort, BRIDGES.timecode.defaultPort],
		[57521, 57543, 57544],
	)
})

test('a public address is refused whatever else is right: a control key never goes over the internet', () => {
	for (const host of ['8.8.8.8', 'example.com', '203.0.113.5', 'stage.example.org', '172.32.0.1', '192.169.1.1']) {
		const r = validateConfig({ bridge: 'timecode', host, key, secure: true })
		assert.equal(r.ok, false, host)
		assert.match(r.error, /never sent over the internet/, host)
	}
})

test('this computer may use plain HTTP; any other computer needs HTTPS', () => {
	assert.equal(validateConfig({ bridge: 'timecode', host: '127.0.0.1', key }).ok, true)
	assert.equal(validateConfig({ bridge: 'timecode', host: 'localhost', key }).ok, true)
	const lan = validateConfig({ bridge: 'timecode', host: '192.168.1.20', key })
	assert.equal(lan.ok, false)
	assert.match(lan.error, /HTTPS/)
	assert.equal(validateConfig({ bridge: 'timecode', host: '192.168.1.20', key, secure: true }).ok, true)
})

test('a certificate authority must be PEM text; anything else is refused', () => {
	const pem = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----'
	assert.equal(validateConfig({ bridge: 'timecode', host: '10.0.0.5', key, secure: true, ca: pem }).ca, pem)
	assert.equal(
		validateConfig({ bridge: 'timecode', host: '10.0.0.5', key, secure: true, ca: 'not a certificate' }).ok,
		false,
	)
})

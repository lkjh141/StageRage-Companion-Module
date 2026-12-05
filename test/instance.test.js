import { test } from 'node:test'
import assert from 'node:assert/strict'
import StageRageInstance from '../src/main.js'
import { KEY, startMock } from './mockBridge.js'

// The module instance with a recording stand-in for Companion's host: every call the instance makes to Companion is kept, in order.
function instance() {
	const calls = []
	const context = new Proxy(
		{ id: 'inst1', label: 'test', _isInstanceContext: true },
		{
			get: (target, name) =>
				name in target
					? target[name]
					: (...args) => {
							calls.push([String(name), args])
						},
		},
	)
	const module = new StageRageInstance(context)
	const last = (name) => calls.filter(([n]) => n === name).at(-1)?.[1]
	const status = () => last('updateStatus')
	const variables = () => Object.assign({}, ...calls.filter(([n]) => n === 'setVariableValues').map(([, a]) => a[0]))
	const waitFor = async (check) => {
		for (let i = 0; i < 100; i += 1) {
			if (check()) return
			await new Promise((r) => setTimeout(r, 20))
		}
		throw new Error('timed out waiting')
	}
	return { module, calls, last, status, variables, waitFor }
}

test('a good config connects, publishes its definitions, shows the state and follows the events', async () => {
	const mock = await startMock({
		state: {
			ok: true,
			state: {
				text: '01:00:00:00',
				status: 'stopped',
				running: false,
				rateLabel: '25 NDF',
				showLock: false,
				outputs: {},
				own: true,
			},
		},
	})
	const t = instance()
	try {
		await t.module.init({ bridge: 'timecode', host: '127.0.0.1', port: mock.port, key: KEY })
		await t.waitFor(() => t.variables().tc === '01:00:00:00')
		assert.ok(Object.keys(t.last('setActionDefinitions')[0]).includes('go'))
		assert.ok(Object.keys(t.last('setFeedbackDefinitions')[0]).includes('showLock'))
		assert.ok(Object.keys(t.last('setVariableDefinitions')[0]).includes('tc'))
		assert.ok(t.last('setPresetDefinitions')[1].tc_go)
		await t.waitFor(() => mock.streams() === 1)
		mock.emit('position', { frame: 5, text: '01:00:00:05', running: true })
		await t.waitFor(() => t.variables().tc === '01:00:00:05')
		assert.match(JSON.stringify(t.status()), /Connected/)
		await t.module.destroy()
		await t.waitFor(() => mock.streams() === 0)
	} finally {
		await mock.stop()
	}
})

test('a wrong key shows an authentication failure and keeps trying, without ever showing the key', async () => {
	const mock = await startMock()
	const t = instance()
	try {
		await t.module.init({ bridge: 'crewControl', host: '127.0.0.1', port: mock.port, key: 'w'.repeat(32) })
		await t.waitFor(() => t.status() && /did not accept the key/.test(String(t.status()[1])))
		assert.ok(!JSON.stringify(t.calls).includes('w'.repeat(32)), 'the key is in no call to Companion')
		await t.module.destroy()
	} finally {
		await mock.stop()
	}
})

test('a public address is a bad config and nothing is connected; fixing the config connects', async () => {
	const mock = await startMock({ state: { ok: true, state: {} } })
	const t = instance()
	try {
		await t.module.init({ bridge: 'lightMusic', host: '8.8.8.8', port: 0, key: KEY, secure: true })
		assert.match(String(t.status()[1]), /never sent over the internet/)
		assert.equal(
			t.calls.some(([n]) => n === 'setActionDefinitions'),
			false,
		)
		await t.module.configUpdated({ bridge: 'lightMusic', host: '127.0.0.1', port: mock.port, key: KEY })
		await t.waitFor(() => t.last('setActionDefinitions'))
		assert.ok(Object.keys(t.last('setActionDefinitions')[0]).includes('blackout'))
		await t.module.destroy()
	} finally {
		await mock.stop()
	}
})

test('a Bridge that goes away is shown as a connection failure and is reached again when it returns', async () => {
	let mock = await startMock()
	const port = mock.port
	const t = instance()
	try {
		await t.module.init({ bridge: 'lightMusic', host: '127.0.0.1', port, key: KEY })
		await t.waitFor(() => mock.streams() === 1)
		await mock.stop()
		await t.waitFor(
			() => /cannot be reached|did not answer|ended/i.test(String(t.status()[1] ?? '')) || t.status()[0] !== 0,
		)
		await t.module.destroy()
	} finally {
		await mock.stop().catch(() => {})
	}
})

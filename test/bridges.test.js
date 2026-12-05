import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFINITIONS } from '../src/bridges/index.js'
import { buildDefinitions } from '../src/definitions.js'
import { createClient } from '../src/client/bridgeClient.js'
import { KEY, startMock } from './mockBridge.js'

async function setup(id, routes = {}, state = { ok: true, state: {} }) {
	const mock = await startMock({ state, routes })
	const client = createClient({ host: '127.0.0.1', port: mock.port, key: KEY })
	let now = 1_000_000
	const ctx = {
		client,
		state: state.state ?? {},
		session: {},
		get now() {
			return now
		},
	}
	const built = buildDefinitions(DEFINITIONS[id], () => ctx)
	const press = (action, options = {}) => built.actions[action].callback({ options })
	return {
		mock,
		ctx,
		built,
		press,
		tick: (ms) => {
			now += ms
		},
		last: () => mock.calls.at(-1),
	}
}
const ok =
	(body = {}) =>
	() => ({ body })

test('every action, feedback, variable and preset of every Bridge is well formed and refers only to things that exist', () => {
	for (const [id, def] of Object.entries(DEFINITIONS)) {
		const built = buildDefinitions(def, () => ({ state: {}, session: {}, now: 0 }))
		assert.ok(def.port > 1024 && def.port < 65536, id)
		for (const [actionId, a] of Object.entries(built.actions)) {
			assert.equal(typeof a.callback, 'function', `${id}.${actionId}`)
			assert.ok(a.name.length > 3, `${id}.${actionId} has a name`)
			for (const field of a.options) assert.ok(field.id && field.type, `${id}.${actionId} option`)
		}
		for (const [feedbackId, f] of Object.entries(built.feedbacks)) {
			assert.equal(f.type, 'boolean')
			assert.ok(Number.isInteger(f.defaultStyle.bgcolor), `${id}.${feedbackId} style`)
		}
		for (const v of def.variables) assert.match(v.id, /^[a-z][a-z0-9_]*$/, `${id} variable id`)
		const values = built.values()
		assert.deepEqual(
			Object.keys(values).sort(),
			Object.keys(built.variables).sort(),
			`${id}: a value for every variable`,
		)
		for (const p of def.presets) {
			for (const entry of p.down)
				assert.ok(built.actions[entry.actionId], `${id} preset ${p.id} uses a missing action ${entry.actionId}`)
			for (const f of p.feedbacks) {
				assert.ok(built.feedbacks[f.feedbackId], `${id} preset ${p.id} uses a missing feedback ${f.feedbackId}`)
				assert.ok(f.style, 'a boolean feedback in a preset has a style')
			}
			const used = [...p.style.text.matchAll(/\$\(stagerage:([a-z_]+)\)/g)].map((m) => m[1])
			for (const name of used) assert.ok(built.variables[name], `${id} preset ${p.id} shows a missing variable ${name}`)
		}
		assert.deepEqual(
			built.structure[0].definitions[0].presets,
			def.presets.map((p) => p.id),
		)
	}
})

test('no Bridge definition has a route that starts a network video sender, raises a flash limit, raises the master or ends a blackout', () => {
	const forbidden = /\/video|sender|raise|master-up|unblackout|\/rig|\/patch|\/source|\/destination/
	for (const [id, def] of Object.entries(DEFINITIONS)) {
		const source = JSON.stringify(def.actions.map((a) => a.run.toString()))
		assert.doesNotMatch(source, forbidden, id)
	}
})

test('Timecode: each action sends exactly its route and body', async () => {
	const routes = Object.fromEntries(
		['/v1/safe/stop', '/v1/setup/reset', '/v1/setup/rate', '/v1/setup/offset', '/v1/setup/output'].map((p) => [
			p,
			ok(),
		]),
	)
	const t = await setup('timecode', routes)
	try {
		await t.press('stop')
		assert.deepEqual(t.last(), { method: 'POST', path: '/v1/safe/stop', body: {}, auth: `Bearer ${KEY}` })
		await t.press('reset')
		assert.equal(t.last().path, '/v1/setup/reset')
		await t.press('rate', { rateId: '2997-df' })
		assert.deepEqual([t.last().path, t.last().body], ['/v1/setup/rate', { rateId: '2997-df' }])
		await t.press('offset', { frames: -12 })
		assert.deepEqual(t.last().body, { frames: -12 })
		await t.press('output', { output: 'artnet', enabled: 'on' })
		assert.deepEqual(t.last().body, { output: 'artnet', enabled: true })
		await t.press('output', { output: 'ltc', enabled: 'off' })
		assert.deepEqual(t.last().body, { output: 'ltc', enabled: false })
		for (const frames of [1.5, 'x', 1e9, null]) await assert.rejects(t.press('offset', { frames }), /whole number/)
		assert.equal(t.mock.calls.length, 6, 'a bad offset sends nothing')
	} finally {
		await t.mock.stop()
	}
})

test('Timecode: GO is two steps, the token is used once, and it is gone after five seconds', async () => {
	const t = await setup('timecode', {
		'/v1/go/arm': (b) => ({ body: { fireToken: 'go_abc', action: b.action, expiresInMs: 5000 } }),
		'/v1/go/fire': ok({ running: true }),
	})
	try {
		await assert.rejects(t.press('go'), /Press the Arm button first/)
		assert.equal(t.mock.calls.length, 0, 'GO with nothing armed sends nothing')
		await t.press('armStart')
		assert.deepEqual(t.last().body, { action: 'start' })
		assert.equal(
			DEFINITIONS.timecode.feedbacks.find((f) => f.id === 'armed').test(t.ctx),
			true,
			'the button shows armed',
		)
		await t.press('go')
		assert.deepEqual([t.last().path, t.last().body], ['/v1/go/fire', { fireToken: 'go_abc' }])
		await assert.rejects(t.press('go'), /Press the Arm button first/, 'the token was used')
		await t.press('armLocate', { text: '01:00:00:00' })
		assert.deepEqual(t.last().body, { action: 'locate', text: '01:00:00:00' })
		t.tick(5100)
		assert.equal(DEFINITIONS.timecode.feedbacks.find((f) => f.id === 'armed').test(t.ctx), false, 'it expired')
		await assert.rejects(t.press('go'), /Press the Arm button first/)
	} finally {
		await t.mock.stop()
	}
})

test('Timecode: the Bridge refusals reach the person in plain words (show lock, outputs without a destination, a wrong scope)', async () => {
	const t = await setup('timecode', {
		'/v1/go/arm': () => ({
			status: 423,
			body: {
				error:
					'The show lock is on. Switch it off in the Bridge window to start, locate, reset or retime the clock from a control program.',
			},
		}),
		'/v1/setup/output': () => ({ status: 409, body: { error: 'Choose an Art-Net destination first.' } }),
		'/v1/safe/stop': () => ({ status: 403, body: { error: 'This key does not have the "safe" permission.' } }),
	})
	try {
		await assert.rejects(t.press('armStart'), (e) => e.status === 423 && /show lock is on/.test(e.message))
		await assert.rejects(
			t.press('output', { output: 'artnet', enabled: 'on' }),
			(e) => e.status === 409 && /Choose an Art-Net destination/.test(e.message),
		)
		await assert.rejects(t.press('stop'), (e) => e.status === 403 && /"safe" permission/.test(e.message))
		assert.equal(t.ctx.session.armToken ?? null, null, 'a refused arm leaves nothing armed')
	} finally {
		await t.mock.stop()
	}
})

test('Timecode: variables and feedbacks read the state, and the position event moves the clock', async () => {
	const t = await setup(
		'timecode',
		{},
		{
			ok: true,
			state: {
				text: '01:02:03:04',
				status: 'running',
				running: true,
				rateLabel: '25 NDF',
				offsetFrames: 3,
				showLock: true,
				source: 'internal',
				own: true,
				outputs: { artnet: true, ltc: false },
			},
		},
	)
	try {
		const values = t.built.values()
		assert.deepEqual(
			[values.tc, values.status, values.rate, values.offset, values.show_lock, values.source],
			['01:02:03:04', 'running', '25 NDF', 3, 'on', 'internal'],
		)
		const test = (id, options = {}) => t.built.feedbacks[id].callback({ options })
		assert.deepEqual(
			[
				test('running'),
				test('showLock'),
				test('outputOn', { output: 'artnet' }),
				test('outputOn', { output: 'ltc' }),
				test('following'),
				test('armed'),
			],
			[true, true, true, false, false, false],
		)
		const next = DEFINITIONS.timecode.onEvent(t.ctx.state, 'position', { frame: 9, text: '01:02:04:00', running: true })
		assert.equal(next.text, '01:02:04:00')
		assert.equal(next.showLock, true, 'the rest of the state is kept')
		assert.equal(DEFINITIONS.timecode.onEvent(next, 'state', { text: 'X' }).text, 'X')
		assert.equal(DEFINITIONS.timecode.onEvent(next, 'other', {}), next)
	} finally {
		await t.mock.stop()
	}
})

test('Light Music: the safe actions send their routes, only lowering values, and refuse nonsense before sending', async () => {
	const routes = Object.fromEntries(
		[
			'/v1/safe/blackout',
			'/v1/safe/disarm',
			'/v1/safe/master',
			'/v1/safe/flash',
			'/v1/safe/pause',
			'/v1/safe/stop',
			'/v1/show/play',
			'/v1/show/seek',
			'/v1/show/live',
		].map((p) => [p, ok()]),
	)
	const t = await setup('lightMusic', routes)
	try {
		await t.press('blackout')
		assert.equal(t.last().path, '/v1/safe/blackout')
		await t.press('disarm')
		assert.equal(t.last().path, '/v1/safe/disarm')
		await t.press('masterDown', { percent: 40 })
		assert.deepEqual(t.last().body, { level: 0.4 })
		await t.press('flashDown', { max: 2 })
		assert.deepEqual(t.last().body, { max: 2 })
		await t.press('pause')
		await t.press('stop')
		await t.press('play', { fromMs: 1500 })
		assert.deepEqual(t.last().body, { fromMs: 1500 })
		await t.press('play', { fromMs: '' })
		assert.deepEqual(t.last().body, {}, 'no position: play where it is')
		await t.press('seek', { ms: 2000 })
		assert.deepEqual(t.last().body, { ms: 2000 })
		await t.press('live', { on: 'on', style: 'punchy' })
		assert.deepEqual(t.last().body, { on: true, style: 'punchy' })
		await t.press('live', { on: 'off', style: '' })
		assert.deepEqual(t.last().body, { on: false })
		const before = t.mock.calls.length
		for (const percent of [101, -1, 1.5, 'x']) await assert.rejects(t.press('masterDown', { percent }), /whole percent/)
		for (const max of [4, -1, 1.5]) await assert.rejects(t.press('flashDown', { max }), /0 to 3/)
		await assert.rejects(t.press('seek', { ms: -5 }), /whole milliseconds/)
		assert.equal(t.mock.calls.length, before, 'nothing invalid is sent')
	} finally {
		await t.mock.stop()
	}
})

test('Light Music: arm is request, a one second hold, then confirm; the Bridge refusals are shown', async () => {
	const t = await setup('lightMusic', {
		'/v1/arm/request': () => ({ body: { confirmToken: 'hold_x', holdMs: 1000, expiresInMs: 8000 } }),
		'/v1/arm/confirm': ok({ armed: true }),
	})
	try {
		await assert.rejects(t.press('armConfirm'), /Press the Arm button first/)
		await t.press('armRequest')
		await assert.rejects(t.press('armConfirm'), /Hold for one second/)
		assert.equal(t.mock.calls.length, 1, 'too early: nothing sent')
		t.tick(1100)
		await t.press('armConfirm')
		assert.deepEqual([t.last().path, t.last().body], ['/v1/arm/confirm', { confirmToken: 'hold_x' }])
		await assert.rejects(t.press('armConfirm'), /Press the Arm button first/, 'single use')
		await t.press('armRequest')
		t.tick(8100)
		await assert.rejects(t.press('armConfirm'), /Press the Arm button first/, 'expired')
	} finally {
		await t.mock.stop()
	}
	const off = await setup('lightMusic', {
		'/v1/arm/request': () => ({
			status: 403,
			body: { error: 'Arming from a control program is off. Turn it on in the Bridge window.' },
		}),
	})
	try {
		await assert.rejects(
			off.press('armRequest'),
			(e) => e.status === 403 && /Arming from a control program is off/.test(e.message),
		)
		assert.equal(off.ctx.session.armToken ?? null, null)
	} finally {
		await off.mock.stop()
	}
})

test('Light Music: the buttons show the state and the pending arm', async () => {
	const t = await setup(
		'lightMusic',
		{},
		{
			ok: true,
			state: {
				armed: true,
				blackout: false,
				live: true,
				playing: false,
				following: false,
				master: 0.55,
				mode: 'live',
				flashLimit: 2,
				positionMs: 12400,
			},
		},
	)
	try {
		const v = t.built.values()
		assert.deepEqual(
			[v.armed, v.blackout, v.master, v.mode, v.flash_limit, v.position],
			['armed', 'off', 55, 'live', 2, 12],
		)
		const test = (id) => t.built.feedbacks[id].callback({ options: {} })
		assert.deepEqual(['armed', 'blackout', 'live', 'playing', 'armPending'].map(test), [
			true,
			false,
			true,
			false,
			false,
		])
		const moved = DEFINITIONS.lightMusic.onEvent(t.ctx.state, 'position', { positionMs: 30000, playing: true })
		assert.deepEqual([moved.positionMs, moved.playing, moved.armed], [30000, true, true])
	} finally {
		await t.mock.stop()
	}
})

test('Crew Control: alerts, status, messages and macros send their routes with bounded text', async () => {
	const routes = Object.fromEntries(['/v1/alert', '/v1/status', '/v1/message', '/v1/trigger'].map((p) => [p, ok()]))
	const t = await setup('crewControl', routes)
	try {
		await t.press('alert', { to: 'dept:lx', severity: 'warning', text: 'x'.repeat(500), ackRequired: true })
		assert.deepEqual(
			[t.last().path, t.last().body.to, t.last().body.severity, t.last().body.text.length, t.last().body.ackRequired],
			['/v1/alert', 'dept:lx', 'warning', 300, true],
		)
		await t.press('status', { status: 'standby' })
		assert.deepEqual(t.last().body, { status: 'standby' })
		await t.press('message', { to: 'all', text: 'hello' })
		assert.deepEqual(t.last().body, { to: 'all', text: 'hello' })
		await t.press('trigger', { address: '/crew/doors' })
		assert.deepEqual(t.last().body, { address: '/crew/doors' })
	} finally {
		await t.mock.stop()
	}
})

test('Crew Control: GO, back, stand by and locate each need their own arm, and a GO that is too soon is explained', async () => {
	let goes = 0
	const t = await setup('crewControl', {
		'/v1/cue/arm': () => ({ body: { armToken: `arm_${++goes}`, expiresInMs: 5000 } }),
		'/v1/cue': (body) =>
			body.action === 'go' && goes === 2
				? { status: 429, body: { error: 'go_too_soon', code: 'go_too_soon', retryInMs: 300 } }
				: { body: { done: body.action } },
	})
	try {
		for (const action of ['go', 'back', 'standby']) await assert.rejects(t.press(action), /Press the Arm button first/)
		await t.press('armCue')
		await t.press('go')
		assert.deepEqual([t.last().path, t.last().body], ['/v1/cue', { action: 'go', armToken: 'arm_1' }])
		await assert.rejects(t.press('go'), /Arm button first/, 'one arm, one action')
		await t.press('armCue')
		await assert.rejects(t.press('go'), (e) => e.status === 429 && e.retryInMs === 300 && e.code === 'go_too_soon')
		await assert.rejects(t.press('go'), /Arm button first/, 'a refused fire spends its token too: arm again')
		await t.press('armCue')
		await t.press('back')
		assert.equal(t.last().body.action, 'back')
		await t.press('armCue')
		await t.press('standby')
		assert.equal(t.last().body.action, 'standby')
		await t.press('armCue')
		await t.press('locate', { cue: 'c-12' })
		assert.deepEqual(t.last().body, { action: 'locate', armToken: 'arm_5', cue: 'c-12' })
	} finally {
		await t.mock.stop()
	}
})

test('Crew Control: the call light and the next cue come from the state and the events', async () => {
	const t = await setup(
		'crewControl',
		{},
		{
			ok: true,
			state: {
				cue: {
					next: { id: 'c1', title: 'Doors', in: '00:02:00' },
					callLight: 'standby',
					running: true,
					mode: 'manual',
				},
			},
		},
	)
	try {
		const v = t.built.values()
		assert.deepEqual(
			[v.next_cue, v.next_cue_in, v.call_light, v.order_mode],
			['Doors', '00:02:00', 'standby', 'manual'],
		)
		assert.deepEqual(
			['callStandby', 'callGo', 'orderRunning'].map((id) => t.built.feedbacks[id].callback({ options: {} })),
			[true, false, true],
		)
		const after = DEFINITIONS.crewControl.onEvent(t.ctx.state, 'calllight', { state: 'go', forMs: 3000 })
		assert.equal(after.cue.callLight, 'go')
		assert.equal(after.cue.next.title, 'Doors', 'the rest is kept')
		assert.equal(DEFINITIONS.crewControl.onEvent(after, 'order', { mode: 'clock', running: false }).cue.running, false)
	} finally {
		await t.mock.stop()
	}
})

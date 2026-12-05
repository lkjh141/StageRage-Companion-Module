// The Light Music Bridge's control API (port 57543; routes in the Bridge's docs/operations/light-music-control-api.md). Scopes: read, safe (blackout, disarm, master and flash limit
// down, pause, stop: always allowed), show (play, seek, live), arm (off unless the Bridge window allows it; request, then confirm after a one second hold).
// The Bridge keeps every safeguard. This module cannot raise the master or the flash limit, end a blackout or choose the rig: there is no route for it.
import {
	AMBER,
	BLACK,
	GREEN,
	GREY,
	RED,
	WHITE,
	armLive,
	needArm,
	onOff,
	remember,
	spend,
	text,
	whole,
} from './common.js'

const STYLES = ['warm', 'cold', 'punchy', 'calm'].map((id) => ({ id, label: id }))

export const lightMusic = {
	id: 'lightMusic',
	label: 'Light Music Bridge',
	port: 57543,
	actions: [
		{ id: 'blackout', name: 'Blackout (on)', options: [], run: (ctx) => ctx.client.post('/v1/safe/blackout', {}) },
		{ id: 'disarm', name: 'Disarm the output', options: [], run: (ctx) => ctx.client.post('/v1/safe/disarm', {}) },
		{
			id: 'masterDown',
			name: 'Lower the master to',
			options: [{ type: 'number', id: 'percent', label: 'Percent (0 to 100)', default: 0, min: 0, max: 100 }],
			run: (ctx, o) => {
				const percent = whole(o.percent, 0, 100)
				if (percent === null) throw new Error('The master is a whole percent from 0 to 100.')
				return ctx.client.post('/v1/safe/master', { level: percent / 100 })
			},
		},
		{
			id: 'flashDown',
			name: 'Lower the flash limit to',
			options: [{ type: 'number', id: 'max', label: 'Flashes a second (0 to 3)', default: 3, min: 0, max: 3 }],
			run: (ctx, o) => {
				const max = whole(o.max, 0, 3)
				if (max === null) throw new Error('The flash limit is a whole number from 0 to 3.')
				return ctx.client.post('/v1/safe/flash', { max })
			},
		},
		{ id: 'pause', name: 'Pause the show', options: [], run: (ctx) => ctx.client.post('/v1/safe/pause', {}) },
		{ id: 'stop', name: 'Stop the show', options: [], run: (ctx) => ctx.client.post('/v1/safe/stop', {}) },
		{
			id: 'play',
			name: 'Play the show',
			options: [
				{
					type: 'number',
					id: 'fromMs',
					label: 'From (milliseconds, empty = where it is)',
					default: 0,
					min: 0,
					max: 604800000,
				},
			],
			run: (ctx, o) =>
				ctx.client.post('/v1/show/play', whole(o.fromMs, 0, 604800000) === null ? {} : { fromMs: Number(o.fromMs) }),
		},
		{
			id: 'seek',
			name: 'Seek to',
			options: [{ type: 'number', id: 'ms', label: 'Milliseconds', default: 0, min: 0, max: 604800000 }],
			run: (ctx, o) => {
				const ms = whole(o.ms, 0, 604800000)
				if (ms === null) throw new Error('Give a position in whole milliseconds.')
				return ctx.client.post('/v1/show/seek', { ms })
			},
		},
		{
			id: 'live',
			name: 'Live mode on or off',
			options: [
				{ type: 'dropdown', id: 'on', label: 'Live', default: 'on', choices: onOff },
				{
					type: 'dropdown',
					id: 'style',
					label: 'Style (optional)',
					default: '',
					choices: [{ id: '', label: 'Keep the style' }, ...STYLES],
				},
			],
			run: (ctx, o) =>
				ctx.client.post('/v1/show/live', { on: o.on !== 'off', ...(o.style ? { style: text(o.style, 20) } : {}) }),
		},
		{
			id: 'armRequest',
			name: 'Arm the output: step 1, request',
			options: [],
			run: async (ctx) => {
				const answer = await ctx.client.post('/v1/arm/request', {})
				remember(ctx.session, answer.confirmToken, Number(answer.expiresInMs) || 8000, ctx.now)
				ctx.session.armHoldUntil = ctx.now + (Number(answer.holdMs) || 1000)
				return answer
			},
		},
		{
			id: 'armConfirm',
			name: 'Arm the output: step 2, confirm (after a one second hold)',
			options: [],
			run: async (ctx) => {
				// The Bridge refuses a confirm sooner than one second after the request; saying so here saves the press.
				if (armLive(ctx.session, ctx.now) && ctx.now < (ctx.session.armHoldUntil ?? 0))
					throw new Error('Hold for one second after the request, then confirm.')
				const token = spend(ctx.session, ctx.now)
				if (!token) throw needArm()
				return ctx.client.post('/v1/arm/confirm', { confirmToken: token })
			},
		},
	],
	feedbacks: [
		{
			id: 'armed',
			name: 'The output is armed',
			options: [],
			style: { bgcolor: RED, color: WHITE },
			test: (ctx) => ctx.state?.armed === true,
		},
		{
			id: 'armPending',
			name: 'An arm request is waiting for its confirm',
			options: [],
			style: { bgcolor: AMBER, color: BLACK },
			test: (ctx) => armLive(ctx.session, ctx.now),
		},
		{
			id: 'blackout',
			name: 'Blackout is on',
			options: [],
			style: { bgcolor: RED, color: WHITE },
			test: (ctx) => ctx.state?.blackout === true,
		},
		{
			id: 'live',
			name: 'Live mode is on',
			options: [],
			style: { bgcolor: GREEN, color: WHITE },
			test: (ctx) => ctx.state?.live === true,
		},
		{
			id: 'playing',
			name: 'The show is playing',
			options: [],
			style: { bgcolor: GREEN, color: WHITE },
			test: (ctx) => ctx.state?.playing === true,
		},
		{
			id: 'following',
			name: 'The Bridge follows a timecode',
			options: [],
			style: { bgcolor: GREY, color: WHITE },
			test: (ctx) => ctx.state?.following === true,
		},
	],
	variables: [
		{ id: 'armed', name: 'Armed', value: (ctx) => (ctx.state?.armed ? 'armed' : 'not armed') },
		{ id: 'blackout', name: 'Blackout', value: (ctx) => (ctx.state?.blackout ? 'on' : 'off') },
		{ id: 'master', name: 'Master (percent)', value: (ctx) => Math.round((ctx.state?.master ?? 0) * 100) },
		{ id: 'mode', name: 'Mode', value: (ctx) => ctx.state?.mode ?? '' },
		{ id: 'flash_limit', name: 'Flash limit', value: (ctx) => ctx.state?.flashLimit ?? 0 },
		{ id: 'position', name: 'Position (seconds)', value: (ctx) => Math.round((ctx.state?.positionMs ?? 0) / 1000) },
	],
	presets: [
		{
			id: 'lm_blackout',
			name: 'Blackout',
			style: { text: 'BLACK\nOUT', size: '18', color: WHITE, bgcolor: GREY },
			down: [{ actionId: 'blackout', options: {} }],
			feedbacks: [{ feedbackId: 'blackout', options: {}, style: { bgcolor: RED, color: WHITE } }],
		},
		{
			id: 'lm_disarm',
			name: 'Disarm',
			style: { text: 'DISARM', size: '18', color: WHITE, bgcolor: GREY },
			down: [{ actionId: 'disarm', options: {} }],
			feedbacks: [],
		},
		{
			id: 'lm_master0',
			name: 'Master to zero',
			style: { text: 'MASTER\n0', size: '18', color: WHITE, bgcolor: GREY },
			down: [{ actionId: 'masterDown', options: { percent: 0 } }],
			feedbacks: [],
		},
		{
			id: 'lm_arm1',
			name: 'Arm step 1: request',
			style: { text: 'ARM\n1', size: '18', color: BLACK, bgcolor: AMBER },
			down: [{ actionId: 'armRequest', options: {} }],
			feedbacks: [{ feedbackId: 'armPending', options: {}, style: { bgcolor: RED, color: WHITE } }],
		},
		{
			id: 'lm_arm2',
			name: 'Arm step 2: confirm',
			style: { text: 'ARM\n2', size: '18', color: WHITE, bgcolor: GREY },
			down: [{ actionId: 'armConfirm', options: {} }],
			feedbacks: [{ feedbackId: 'armed', options: {}, style: { bgcolor: RED, color: WHITE } }],
		},
		{
			id: 'lm_play',
			name: 'Play',
			style: { text: 'PLAY', size: '18', color: WHITE, bgcolor: GREY },
			down: [{ actionId: 'play', options: { fromMs: '' } }],
			feedbacks: [{ feedbackId: 'playing', options: {}, style: { bgcolor: GREEN, color: WHITE } }],
		},
		{
			id: 'lm_stop',
			name: 'Stop',
			style: { text: 'STOP', size: '18', color: WHITE, bgcolor: GREY },
			down: [{ actionId: 'stop', options: {} }],
			feedbacks: [],
		},
	],
	onEvent: (state, type, data) =>
		type === 'position'
			? { ...state, positionMs: data.positionMs, playing: data.playing === true }
			: type === 'state'
				? data
				: state,
	describe: (state) => (state?.armed ? 'Connected, output ARMED' : 'Connected'),
}

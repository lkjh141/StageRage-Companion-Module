// The Timecode Bridge's control API (port 57544; routes in the Bridge's docs/operations/timecode-control-api.md). Scopes: read, safe (stop), setup (reset, rate, offset, outputs), go
// (start and locate, two steps: arm, then fire; refused while the show lock is on in the Bridge window).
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

const RATES = [
	['23976-ndf', '23.976 NDF'],
	['24', '24 NDF'],
	['25', '25 NDF'],
	['2997-ndf', '29.97 NDF'],
	['2997-df', '29.97 DF'],
	['30', '30 NDF'],
	['48', '48 NDF'],
	['50', '50 NDF'],
	['5994-ndf', '59.94 NDF'],
	['5994-df', '59.94 DF'],
	['60', '60 NDF'],
].map(([id, label]) => ({ id, label }))
const OUTPUTS = [
	['artnet', 'Art-Net'],
	['lanet', 'LA-Net'],
	['mtc', 'MIDI Time Code'],
	['ltc', 'LTC audio'],
	['tcnet', 'TCNet'],
].map(([id, label]) => ({ id, label }))
const place = {
	type: 'textinput',
	id: 'text',
	label: 'Place, hh:mm:ss:ff',
	default: '01:00:00:00',
	regex: '/^\\d{1,2}[:;.]\\d{1,2}[:;.]\\d{1,2}[:;.]\\d{1,3}$/',
}

async function arm(ctx, body) {
	const answer = await ctx.client.post('/v1/go/arm', body)
	remember(ctx.session, answer.fireToken, Number(answer.expiresInMs) || 5000, ctx.now)
	return answer
}

export const timecode = {
	id: 'timecode',
	label: 'Timecode Bridge',
	port: 57544,
	actions: [
		{ id: 'stop', name: 'Stop the clock', options: [], run: (ctx) => ctx.client.post('/v1/safe/stop', {}) },
		{ id: 'reset', name: 'Reset the clock to zero', options: [], run: (ctx) => ctx.client.post('/v1/setup/reset', {}) },
		{
			id: 'rate',
			name: 'Set the frame rate',
			options: [{ type: 'dropdown', id: 'rateId', label: 'Rate', default: '25', choices: RATES }],
			run: (ctx, o) => ctx.client.post('/v1/setup/rate', { rateId: text(o.rateId, 12) }),
		},
		{
			id: 'offset',
			name: 'Set the offset in frames',
			options: [
				{ type: 'number', id: 'frames', label: 'Frames (-86400 to 86400)', default: 0, min: -86400, max: 86400 },
			],
			run: (ctx, o) => {
				const frames = whole(o.frames, -86400, 86400)
				if (frames === null) throw new Error('The offset must be a whole number of frames.')
				return ctx.client.post('/v1/setup/offset', { frames })
			},
		},
		{
			id: 'output',
			name: 'Switch an output on or off',
			options: [
				{ type: 'dropdown', id: 'output', label: 'Output', default: 'artnet', choices: OUTPUTS },
				{ type: 'dropdown', id: 'enabled', label: 'State', default: 'on', choices: onOff },
			],
			run: (ctx, o) =>
				ctx.client.post('/v1/setup/output', { output: text(o.output, 12), enabled: o.enabled !== 'off' }),
		},
		{ id: 'armStart', name: 'Arm GO: start the clock', options: [], run: (ctx) => arm(ctx, { action: 'start' }) },
		{
			id: 'armLocate',
			name: 'Arm GO: jump to a place',
			options: [place],
			run: (ctx, o) => arm(ctx, { action: 'locate', text: text(o.text, 16) }),
		},
		{
			id: 'go',
			name: 'GO (fires what was armed)',
			options: [],
			run: async (ctx) => {
				const token = spend(ctx.session, ctx.now)
				if (!token) throw needArm()
				return ctx.client.post('/v1/go/fire', { fireToken: token })
			},
		},
	],
	feedbacks: [
		{
			id: 'running',
			name: 'The clock is running',
			options: [],
			style: { bgcolor: GREEN, color: WHITE },
			test: (ctx) => ctx.state?.running === true,
		},
		{
			id: 'armed',
			name: 'A GO is armed (waiting for GO)',
			options: [],
			style: { bgcolor: RED, color: WHITE },
			test: (ctx) => armLive(ctx.session, ctx.now),
		},
		{
			id: 'showLock',
			name: 'The show lock is on',
			options: [],
			style: { bgcolor: AMBER, color: BLACK },
			test: (ctx) => ctx.state?.showLock === true,
		},
		{
			id: 'outputOn',
			name: 'An output is on',
			options: [{ type: 'dropdown', id: 'output', label: 'Output', default: 'artnet', choices: OUTPUTS }],
			style: { bgcolor: GREEN, color: WHITE },
			test: (ctx, o) => ctx.state?.outputs?.[o.output] === true,
		},
		{
			id: 'following',
			name: 'The clock follows another source',
			options: [],
			style: { bgcolor: GREY, color: WHITE },
			test: (ctx) => ctx.state?.own === false,
		},
	],
	variables: [
		{ id: 'tc', name: 'Timecode', value: (ctx) => ctx.state?.text ?? '--:--:--:--' },
		{ id: 'status', name: 'Status', value: (ctx) => ctx.state?.status ?? 'unknown' },
		{ id: 'rate', name: 'Frame rate', value: (ctx) => ctx.state?.rateLabel ?? '' },
		{ id: 'offset', name: 'Offset (frames)', value: (ctx) => ctx.state?.offsetFrames ?? 0 },
		{ id: 'show_lock', name: 'Show lock', value: (ctx) => (ctx.state?.showLock ? 'on' : 'off') },
		{ id: 'source', name: 'Source', value: (ctx) => ctx.state?.source ?? '' },
	],
	presets: [
		{
			id: 'tc_stop',
			name: 'Stop',
			style: { text: 'STOP\n$(stagerage:tc)', size: '14', color: WHITE, bgcolor: GREY },
			down: [{ actionId: 'stop', options: {} }],
			feedbacks: [],
		},
		{
			id: 'tc_arm_start',
			name: 'Arm start',
			style: { text: 'ARM\nSTART', size: '18', color: BLACK, bgcolor: AMBER },
			down: [{ actionId: 'armStart', options: {} }],
			feedbacks: [{ feedbackId: 'armed', options: {}, style: { bgcolor: RED, color: WHITE } }],
		},
		{
			id: 'tc_go',
			name: 'GO',
			style: { text: 'GO', size: '30', color: WHITE, bgcolor: GREY },
			down: [{ actionId: 'go', options: {} }],
			feedbacks: [{ feedbackId: 'armed', options: {}, style: { bgcolor: RED, color: WHITE } }],
		},
		{
			id: 'tc_clock',
			name: 'Clock',
			style: { text: '$(stagerage:tc)\n$(stagerage:status)', size: '14', color: WHITE, bgcolor: BLACK },
			down: [],
			feedbacks: [{ feedbackId: 'running', options: {}, style: { bgcolor: GREEN, color: WHITE } }],
		},
		{
			id: 'tc_lock',
			name: 'Show lock',
			style: { text: 'LOCK\n$(stagerage:show_lock)', size: '14', color: WHITE, bgcolor: GREY },
			down: [],
			feedbacks: [{ feedbackId: 'showLock', options: {}, style: { bgcolor: AMBER, color: BLACK } }],
		},
	],
	// How a state event changes what the module remembers: the Bridge sends `state` (whole) and `position` (frame and text while running).
	onEvent: (state, type, data) =>
		type === 'position'
			? { ...state, frame: data.frame, text: data.text, running: data.running === true }
			: type === 'state'
				? data
				: state,
	describe: (state) => (state?.showLock ? 'Connected, show lock on' : 'Connected'),
}

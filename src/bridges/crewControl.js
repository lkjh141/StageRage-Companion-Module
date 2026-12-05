// The Crew Control Bridge's integration API (port 57521; routes in the Bridge's docs/operations/crew-control-integration-api.md). A key has its own permissions: read, alerts, status,
// messages, macros (trigger) and `cue`. Running the show is arm, then fire: `POST /v1/cue/arm` gives a token for 5 seconds and one use; `POST /v1/cue` with it does go, back, standby or
// locate. The Bridge keeps one GO per 500 ms for the whole session and writes every use in its activity log.
import { AMBER, BLACK, GREEN, GREY, RED, WHITE, armLive, needArm, remember, spend, text } from './common.js'

const SEVERITY = [
	{ id: 'info', label: 'Info' },
	{ id: 'warning', label: 'Warning' },
	{ id: 'critical', label: 'Critical' },
]
const STATUS = [
	['ok', 'OK'],
	['busy', 'Busy'],
	['help', 'Help'],
	['away', 'Away'],
	['standby', 'Standby'],
].map(([id, label]) => ({ id, label }))
const TARGET = {
	type: 'textinput',
	id: 'to',
	label: 'To: all, dept:<id> or user:<id>',
	default: 'all',
	regex: '/^(all|dept:[A-Za-z0-9_-]{1,64}|user:[A-Za-z0-9_-]{1,64})$/',
}

async function fire(ctx, action, extra = {}) {
	const token = spend(ctx.session, ctx.now)
	if (!token) throw needArm()
	return ctx.client.post('/v1/cue', { action, armToken: token, ...extra })
}

export const crewControl = {
	id: 'crewControl',
	label: 'Crew Control Bridge',
	port: 57521,
	actions: [
		{
			id: 'alert',
			name: 'Send an alert',
			options: [
				TARGET,
				{ type: 'dropdown', id: 'severity', label: 'Severity', default: 'info', choices: SEVERITY },
				{ type: 'textinput', id: 'text', label: 'Text (up to 300 characters)', default: '' },
				{ type: 'checkbox', id: 'ackRequired', label: 'Ask for an acknowledgement', default: false },
			],
			run: (ctx, o) =>
				ctx.client.post('/v1/alert', {
					to: text(o.to, 70),
					severity: text(o.severity, 10),
					text: text(o.text, 300),
					ackRequired: o.ackRequired === true,
				}),
		},
		{
			id: 'status',
			name: "Set the session owner's status",
			options: [{ type: 'dropdown', id: 'status', label: 'Status', default: 'ok', choices: STATUS }],
			run: (ctx, o) => ctx.client.post('/v1/status', { status: text(o.status, 10) }),
		},
		{
			id: 'message',
			name: 'Post a message',
			options: [TARGET, { type: 'textinput', id: 'text', label: 'Text (up to 2000 characters)', default: '' }],
			run: (ctx, o) => ctx.client.post('/v1/message', { to: text(o.to, 70), text: text(o.text, 2000) }),
		},
		{
			id: 'trigger',
			name: 'Trigger a macro by its address',
			options: [
				{
					type: 'textinput',
					id: 'address',
					label: 'Address, for example /crew/doors',
					default: '/crew/doors',
					regex: '/^\\/[A-Za-z0-9_\\/-]{1,120}$/',
				},
			],
			run: (ctx, o) => ctx.client.post('/v1/trigger', { address: text(o.address, 121) }),
		},
		{
			id: 'armCue',
			name: 'Arm the running order (5 seconds, one use)',
			options: [],
			run: async (ctx) => {
				const answer = await ctx.client.post('/v1/cue/arm', {})
				remember(ctx.session, answer.armToken, Number(answer.expiresInMs) || 5000, ctx.now)
				return answer
			},
		},
		{ id: 'go', name: 'GO (fires the next cue; needs an arm)', options: [], run: (ctx) => fire(ctx, 'go') },
		{
			id: 'back',
			name: 'Back (makes the last cue next again; needs an arm)',
			options: [],
			run: (ctx) => fire(ctx, 'back'),
		},
		{ id: 'standby', name: 'Stand by (tells the crew; needs an arm)', options: [], run: (ctx) => fire(ctx, 'standby') },
		{
			id: 'locate',
			name: 'Locate a cue (needs an arm)',
			options: [{ type: 'textinput', id: 'cue', label: 'Cue id', default: '', regex: '/^[A-Za-z0-9_-]{1,64}$/' }],
			run: (ctx, o) => fire(ctx, 'locate', { cue: text(o.cue, 64) }),
		},
	],
	feedbacks: [
		{
			id: 'armed',
			name: 'The running order is armed (waiting for the action)',
			options: [],
			style: { bgcolor: RED, color: WHITE },
			test: (ctx) => armLive(ctx.session, ctx.now),
		},
		{
			id: 'callStandby',
			name: 'Call light: standby',
			options: [],
			style: { bgcolor: AMBER, color: BLACK },
			test: (ctx) => ctx.state?.cue?.callLight === 'standby',
		},
		{
			id: 'callGo',
			name: 'Call light: go',
			options: [],
			style: { bgcolor: GREEN, color: WHITE },
			test: (ctx) => ctx.state?.cue?.callLight === 'go',
		},
		{
			id: 'orderRunning',
			name: 'The running order is running',
			options: [],
			style: { bgcolor: GREEN, color: WHITE },
			test: (ctx) => ctx.state?.cue?.running === true,
		},
	],
	variables: [
		{ id: 'next_cue', name: 'Next cue title', value: (ctx) => text(ctx.state?.cue?.next?.title, 60) },
		{ id: 'next_cue_in', name: 'Next cue in', value: (ctx) => text(ctx.state?.cue?.next?.in, 20) },
		{ id: 'call_light', name: 'Call light', value: (ctx) => ctx.state?.cue?.callLight ?? 'idle' },
		{ id: 'order_mode', name: 'Running order mode', value: (ctx) => ctx.state?.cue?.mode ?? '' },
	],
	presets: [
		{
			id: 'cc_arm',
			name: 'Arm',
			style: { text: 'ARM', size: '24', color: BLACK, bgcolor: AMBER },
			down: [{ actionId: 'armCue', options: {} }],
			feedbacks: [{ feedbackId: 'armed', options: {}, style: { bgcolor: RED, color: WHITE } }],
		},
		{
			id: 'cc_go',
			name: 'GO',
			style: { text: 'GO\n$(stagerage:next_cue)', size: '14', color: WHITE, bgcolor: GREY },
			down: [{ actionId: 'go', options: {} }],
			feedbacks: [
				{ feedbackId: 'armed', options: {}, style: { bgcolor: RED, color: WHITE } },
				{ feedbackId: 'callGo', options: {}, style: { bgcolor: GREEN, color: WHITE } },
			],
		},
		{
			id: 'cc_back',
			name: 'Back',
			style: { text: 'BACK', size: '18', color: WHITE, bgcolor: GREY },
			down: [{ actionId: 'back', options: {} }],
			feedbacks: [],
		},
		{
			id: 'cc_standby',
			name: 'Stand by',
			style: { text: 'STAND\nBY', size: '18', color: BLACK, bgcolor: AMBER },
			down: [{ actionId: 'standby', options: {} }],
			feedbacks: [{ feedbackId: 'callStandby', options: {}, style: { bgcolor: AMBER, color: BLACK } }],
		},
	],
	onEvent: (state, type, data) => {
		if (type === 'calllight') return { ...state, cue: { ...(state?.cue ?? {}), callLight: data.state ?? 'idle' } }
		if (type === 'order')
			return {
				...state,
				cue: {
					...(state?.cue ?? {}),
					mode: data.mode,
					running: data.running === true,
					next: data.next ?? state?.cue?.next,
				},
			}
		if (type === 'state') return data
		return state
	},
	describe: () => 'Connected',
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { packVersion } from '$lib/server/scores/validation';
import { POST } from './+server';

const mocks = vi.hoisted(() => ({ save: vi.fn(), getScore: vi.fn(), forward: vi.fn() }));
vi.mock('$lib/server/api/service', () => ({ submitScore: mocks.save }));
vi.mock('$lib/server/api/scores.queries', () => ({ getScoreById: mocks.getScore }));
vi.mock('$lib/server/integrations/tachi', () => ({ uploadScoresToTachi: mocks.forward }));
vi.mock('$lib/server/api/utils', () => ({}));
vi.mock('$lib/server/api/json-bigint', () => ({ parseBigIntJson: JSON.parse }));

function event(
	connected = true,
	keymode = 7,
	scoreMode = keymode,
	pmsController?: boolean
): Parameters<typeof POST>[0] {
	const common = {
		sha256: 'AB'.repeat(32),
		md5: 'CD'.repeat(16),
		keymode,
		gameVersion: packVersion(1, 4, 3),
		length: 1_000_000_000,
		normalNoteCount: 1,
		scratchCount: 0,
		lnCount: 1,
		bssCount: 0,
		mineCount: 0,
		randomSequence: []
	};
	const chartData = {
		...common,
		title: 'Test',
		subtitle: '',
		artist: '',
		subartist: '',
		genre: '',
		rank: keymode === 9 ? 70 : 75,
		total: 200,
		playLevel: 1,
		difficulty: 1,
		isRandom: false,
		initialBpm: 120,
		maxBpm: 120,
		minBpm: 120,
		mainBpm: 120,
		avgBpm: 120,
		peakDensity: 2,
		avgDensity: 2,
		endDensity: 2,
		histogramData: [],
		bpmChanges: []
	};
	const scoreData = {
		...common,
		keymode: scoreMode,
		guid: '8bb95133-d26f-4be2-99f2-642fde0fe215',
		maxPoints: 4,
		points: 4,
		maxHits: 2,
		maxCombo: 2,
		judgementCounts: [0, 0, 0, 0, 0, 2],
		mineHits: 0,
		clearType: 'MAX',
		unixTimestamp: 1788580000,
		randomSeed: 1,
		noteOrderAlgorithm: 0,
		noteOrderAlgorithmP2: 0,
		dpOptions: 0,
		replayData: [],
		gaugeHistory:
			keymode === 9
				? [
						{
							name: 'NORMAL',
							maxGauge: 120,
							threshold: 85,
							courseGauge: false,
							gaugeHistory: [{ offsetFromStart: 1, gauge: 120 }]
						}
					]
				: []
	};
	return {
		request: new Request('https://ranking.example/api/scores', {
			method: 'POST',
			body: JSON.stringify({ chartData, scoreData })
		}),
		locals: {
			session: {},
			user: { id: '1' },
			tachi: connected ? { token: 'test-token', pmsController } : undefined
		}
	} as unknown as Parameters<typeof POST>[0];
}

describe('Ranking submission with optional Bokutachi forwarding', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.save.mockResolvedValue(undefined);
		mocks.getScore.mockResolvedValue({ guid: 'saved-guid' });
		mocks.forward.mockResolvedValue(true);
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => vi.restoreAllMocks());
	it.each([undefined, false, true])(
		'saves PMS and forwards with controller preference %s',
		async (controller) => {
			expect((await POST(event(true, 9, 9, controller))).status).toBe(201);
			expect(mocks.save.mock.calls[0][1]).toMatchObject({
				chartData: { keymode: 9, rank: 70 },
				scoreData: {
					keymode: 9,
					gaugeHistory: [{ maxGauge: 120, threshold: 85, gaugeHistory: [{ gauge: 120 }] }]
				}
			});
			expect(mocks.forward).toHaveBeenCalledWith(
				[{ guid: 'saved-guid' }],
				'test-token',
				controller
			);
		}
	);
	it.each([
		[9, 7],
		[7, 9],
		[8, 8]
	])('rejects invalid chart/score modes %i/%i', async (chart, score) => {
		expect((await POST(event(false, chart, score))).status).toBe(422);
		expect(mocks.save).not.toHaveBeenCalled();
	});
	it.each([
		[5, 10],
		[7, 14]
	])('keeps battle submissions valid for %i/%i', async (chart, score) => {
		expect((await POST(event(false, chart, score))).status).toBe(201);
	});
	it('saves then forwards a successful submission', async () => {
		expect((await POST(event())).status).toBe(201);
		expect(mocks.save.mock.invocationCallOrder[0]).toBeLessThan(
			mocks.forward.mock.invocationCallOrder[0]
		);
	});
	it.each(['Unsupported note order algorithm: 9', 'DUPLICATE_SCORE', 'timeout'])(
		'preserves 201 after forwarding throws %s',
		async (message) => {
			mocks.forward.mockRejectedValue(new Error(message));
			expect((await POST(event())).status).toBe(201);
		}
	);
	it('preserves 201 when forwarding returns false', async () => {
		mocks.forward.mockResolvedValue(false);
		expect((await POST(event())).status).toBe(201);
		expect(console.warn).toHaveBeenCalled();
	});
	it('preserves 201 when the post-save lookup fails', async () => {
		mocks.getScore.mockRejectedValue(new Error('lookup failed'));
		expect((await POST(event())).status).toBe(201);
	});
	it('does not forward without a connection', async () => {
		expect((await POST(event(false))).status).toBe(201);
		expect(mocks.forward).not.toHaveBeenCalled();
	});
	it.each([
		['database failed', 500],
		['DUPLICATE_SCORE', 409]
	])('still reports ranking failures: %s', async (message, status) => {
		mocks.save.mockRejectedValue(new Error(String(message)));
		expect((await POST(event())).status).toBe(status);
		expect(mocks.forward).not.toHaveBeenCalled();
	});
});

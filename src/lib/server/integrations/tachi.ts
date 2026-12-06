import type { HitEvent } from '$lib/models/scores';
import { PUBLIC_BOKUTACHI_API } from '$env/static/public';
import type { ApiScore } from '../api/scores.queries';
import { pinPmsPlaytypes } from './pms-playtype';

export interface TachiJudgements {
	pgreat: number;
	great: number;
	good: number;
	bad: number;
	poor: number;
}

interface EarlyLateJudgements {
	epg: number;
	egr: number;
	egd: number;
	ebd: number;
	epr: number;
	lpg: number;
	lgr: number;
	lgd: number;
	lbd: number;
	lpr: number;
}
interface FastSlow {
	fast: number;
	slow: number;
}
type TachiScoreOptional = {
	bp: number;
	maxCombo: number;
} & EarlyLateJudgements &
	FastSlow;

export type TachiScore = {
	score: number;
	lamp: string; // our clear name, will be mapped to tachi lamp
	matchType: string; // e.g. 'bmsChartHash' or 'tachiSongID'
	identifier: string; // the matching value for matchType
	timeAchieved: number; // epoch ms
	judgements: TachiJudgements | (Omit<TachiJudgements, 'pgreat'> & { cool: number });
	optional: TachiScoreOptional;
	scoreMeta: Record<string, unknown>;
};

export function mapClearToTachiLamp(clear: string): string {
	switch (clear) {
		case 'NOPLAY':
			return 'NO PLAY';
		case 'FAILED':
			return 'FAILED';
		case 'AEASY':
			return 'ASSIST CLEAR';
		case 'EASY':
			return 'EASY CLEAR';
		case 'NORMAL':
			return 'CLEAR';
		case 'HARD':
			return 'HARD CLEAR';
		case 'EXHARD':
			return 'EX HARD CLEAR';
		case 'FC':
		case 'PERFECT':
		case 'MAX':
			return 'FULL COMBO';
	}
	throw new Error(`Unknown clear type: ${clear}`);
}

export function deriveEarlyLateFromReplay(replayData: HitEvent[]): FastSlow {
	let fast = 0;
	let slow = 0;
	for (const d of replayData) {
		if (!d.noteRemoved || !d.points || d.points.judgement > Judgement.Perfect) {
			continue;
		}
		if (d.points.deviation < 0) {
			fast++;
		} else {
			slow++;
		}
	}
	return { fast, slow };
}

enum Judgement {
	Poor,
	EmptyPoor,
	Bad,
	Good,
	Great,
	Perfect,
	MineHit,
	MineAvoided,
	LnEndSkip,
	LnBeginHit
}

export function deriveEarlyLateJudgementsFromReplay(replayData: HitEvent[]): EarlyLateJudgements {
	let epg = 0;
	let egr = 0;
	let egd = 0;
	let ebd = 0;
	let epr = 0;
	let lpg = 0;
	let lgr = 0;
	let lgd = 0;
	let lbd = 0;
	let lpr = 0;
	for (const d of replayData) {
		if (!d.noteRemoved || !d.points) {
			continue;
		}
		if (d.points.deviation < 0) {
			if (d.points.judgement === Judgement.Perfect) epg++;
			else if (d.points.judgement === Judgement.Great) egr++;
			else if (d.points.judgement === Judgement.Good) egd++;
			else if (d.points.judgement === Judgement.Bad) ebd++;
			else if (d.points.judgement === Judgement.Poor || d.points.judgement === Judgement.EmptyPoor)
				epr++;
		} else {
			if (d.points.judgement === Judgement.Perfect) lpg++;
			else if (d.points.judgement === Judgement.Great) lgr++;
			else if (d.points.judgement === Judgement.Good) lgd++;
			else if (d.points.judgement === Judgement.Bad) lbd++;
			else if (d.points.judgement === Judgement.Poor || d.points.judgement === Judgement.EmptyPoor)
				lpr++;
		}
	}
	return { epg, egr, egd, ebd, epr, lpg, lgr, lgd, lbd, lpr };
}

function convertJudgements(judgementCounts: number[]): TachiJudgements {
	return {
		pgreat: judgementCounts[Judgement.Perfect],
		great: judgementCounts[Judgement.Great],
		good: judgementCounts[Judgement.Good],
		bad: judgementCounts[Judgement.Bad],
		poor: judgementCounts[Judgement.Poor] + judgementCounts[Judgement.EmptyPoor]
	};
}

function convertRandom(noteOrderAlgorithm: number, pms = false) {
	// PMS has no scratch, so the Plus and EX variants use the same nine buttons.
	if (pms) {
		if ([5, 8, 10].includes(noteOrderAlgorithm)) return 'RANDOM';
		if (noteOrderAlgorithm === 6) return 'S-RANDOM';
	}
	switch (noteOrderAlgorithm) {
		case 0:
			return 'NONRAN';
		case 1:
			return 'MIRROR';
		case 2:
		case 7:
		case 9: // LR2 Random; EX/Plus variants include the scratch and are not equivalent.
			return 'RANDOM';
		case 3:
			return 'S-RANDOM';
		case 4:
			return 'R-RANDOM';
		default:
			throw new Error(`Unsupported note order algorithm: ${noteOrderAlgorithm}`);
	}
}

enum DpOptions {
	Off,
	Flip,
	Battle,
	Lr2Flip
}

function checkDpOptions(dpOptions: number) {
	if (dpOptions == DpOptions.Battle) throw new Error('Battle DP is not supported on Tachi');
	if (![DpOptions.Off, DpOptions.Flip, DpOptions.Lr2Flip].includes(dpOptions)) {
		throw new Error(`Unsupported DP option: ${dpOptions}`);
	}
}

export function prepareTachiScore(score: ApiScore): TachiScore {
	const lamp = mapClearToTachiLamp(score.clearType);

	const fastSlow = deriveEarlyLateFromReplay(score.replayData);
	const earlyLate = deriveEarlyLateJudgementsFromReplay(score.replayData);

	const judgements = convertJudgements(score.judgementCounts);
	const pms = score.keymode === 9;
	const { pgreat, ...otherJudgements } = judgements;
	const random = convertRandom(score.noteOrderAlgorithm, pms);
	const randomMeta =
		score.keymode === 10 || score.keymode === 14
			? [random, convertRandom(score.noteOrderAlgorithmP2)]
			: random;
	checkDpOptions(score.dpOptions);

	return {
		score: Number(score.points ?? 0),
		lamp,
		matchType: 'bmsChartHash',
		identifier: score.md5.toLowerCase(),
		timeAchieved: score.unixTimestamp * 1000,
		judgements: pms ? { cool: pgreat, ...otherJudgements } : judgements,
		optional: {
			...fastSlow,
			...earlyLate,
			bp: Number(judgements.bad + judgements.poor),
			maxCombo: Number(score.maxCombo ?? 0)
		},
		scoreMeta: {
			random: randomMeta
			// client: "RhythmGame",
		}
	};
}

interface TachiImport {
	meta: {
		game: string;
		playtype: string;
		service: string;
	};
	scores: TachiScore[];
}

async function uploadScoresToTachiForKeymode(
	scores: TachiScore[],
	token: string,
	playtype: '7K' | '14K' | 'Keyboard' | 'Controller'
) {
	const payload: TachiImport = {
		meta: {
			game: playtype === 'Keyboard' || playtype === 'Controller' ? 'pms' : 'bms',
			playtype,
			service: 'RhythmGame'
		},
		scores
	};

	const headers: Record<string, string> = {};
	headers['Content-Type'] = 'application/json';
	headers['Authorization'] = `Bearer ${token}`;
	headers['X-User-Intent'] = 'false';
	headers['X-Infer-Score-TimeAchieved'] = 'false';

	// IR routes are at the site root, not under the versioned REST API.
	const url = new URL('/ir/direct-manual/import', PUBLIC_BOKUTACHI_API);
	try {
		const signal = AbortSignal.timeout(15_000);
		const res = await fetch(url, {
			method: 'POST',
			headers,
			body: JSON.stringify(payload),
			signal,
			redirect: 'error'
		});

		const text = await res.text();
		let jsonBody: unknown;
		try {
			jsonBody = text ? JSON.parse(text) : undefined;
		} catch {
			jsonBody = text;
		}

		if (!res.ok || !isTachiResponse(jsonBody) || !jsonBody.success) {
			return { success: false, status: res.status, body: jsonBody };
		}

		// Best effort: queued means accepted, not confirmed imported. Do not poll
		// or retry; only report failures included in the initial response.
		return { success: !jsonBody.body?.errors?.length, status: res.status, body: jsonBody };
	} catch (err) {
		console.error('[uploadScoreToTachi] upload failed', err);
		return { success: false, status: 0, error: String(err) };
	}
}

interface TachiResponse {
	success: boolean;
	body?: {
		errors?: unknown[];
	};
}

function isTachiResponse(value: unknown): value is TachiResponse {
	return (
		typeof value === 'object' &&
		value !== null &&
		'success' in value &&
		typeof value.success === 'boolean'
	);
}

export async function uploadScoresToTachi(
	scores: ApiScore[],
	token: string,
	pmsController = false
) {
	const k7: TachiScore[] = [];
	const k14: TachiScore[] = [];
	const pms = new Map<string, TachiScore>();
	const keyboard: TachiScore[] = [];
	const controller: TachiScore[] = [];
	let success = true;
	for (const score of scores) {
		try {
			switch (score.keymode) {
				case 9:
					pms.set(score.guid, prepareTachiScore(score));
					break;
				case 5:
				case 7:
					k7.push(prepareTachiScore(score));
					break;
				case 10:
				case 14:
					k14.push(prepareTachiScore(score));
					break;
				default:
					throw new Error(`Unsupported keymode: ${score.keymode}`);
			}
		} catch (err) {
			console.warn('[uploadScoresToTachi] Skipping unsupported score', score.guid, err);
			success = false;
		}
	}
	if (pms.size) {
		try {
			const choices = await pinPmsPlaytypes(scores[0].userId, [...pms.keys()], pmsController);
			for (const [guid, entry] of pms) {
				const useController = choices.get(guid);
				if (useController === undefined) {
					success = false;
					continue;
				}
				(useController ? controller : keyboard).push(entry);
			}
		} catch (err) {
			console.error('[uploadScoresToTachi] Could not determine PMS playtypes', err);
			success = false;
		}
	}
	for (const [playtype, batch] of [
		['7K', k7],
		['14K', k14],
		['Keyboard', keyboard],
		['Controller', controller]
	] as const) {
		if (!batch.length) continue;
		const res = await uploadScoresToTachiForKeymode(batch, token, playtype);
		if (!res.success) {
			console.error('[uploadScoresToTachi] Upload failed', playtype, res);
			success = false;
		}
	}
	return success;
}

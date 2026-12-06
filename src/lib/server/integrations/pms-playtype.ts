import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '$lib/server/database/client';
import { scores } from '$lib/server/database/schemas/scores';

// Persist the choice before sending. A timeout doesn't tell us whether Tachi
// accepted the score, so even a retry must use the original leaderboard.
export async function pinPmsPlaytypes(userId: number, guids: string[], controller: boolean) {
	const choices = new Map<string, boolean>();
	const batchSize = 1000;
	for (let start = 0; start < guids.length; start += batchSize) {
		const batch = guids.slice(start, start + batchSize);
		const match = and(
			eq(scores.userId, userId),
			eq(scores.keymode, 9),
			inArray(scores.guid, batch)
		);
		// Concurrent syncs can only claim an unassigned row once. Read the
		// stored choice even if another request won the race.
		await db
			.update(scores)
			.set({ tachiPmsController: controller })
			.where(and(match, isNull(scores.tachiPmsController)));
		const rows = await db
			.select({ guid: scores.guid, controller: scores.tachiPmsController })
			.from(scores)
			.where(match);
		for (const row of rows) {
			if (row.controller !== null) choices.set(row.guid, row.controller);
		}
	}
	return choices;
}

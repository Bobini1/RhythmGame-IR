import { command, getRequestEvent, form } from '$app/server';
import { uploadScoresToTachi } from '$lib/server/integrations/tachi';
import { queryScores, type ScoresCollectionFilters } from '$lib/server/api/scores.queries';
import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '$lib/server/database/client';
import { integrations } from '$lib/server/database/schemas/integrations';

export const setPmsController = command(z.boolean(), async (enabled) => {
	const { locals } = getRequestEvent();
	if (!locals.session || !locals.user?.id) error(401, 'Unauthorized');
	if (!locals.tachi?.userID) error(403, 'Bokutachi is not connected');

	const [updated] = await db
		.update(integrations)
		.set({ data: sql`jsonb_set(${integrations.data}, '{pmsController}', to_jsonb(${enabled}::boolean))` })
		.where(
			and(
				eq(integrations.userId, Number(locals.user.id)),
				eq(integrations.provider, 'tachi'),
				sql`${integrations.data}->>'userID' = ${String(locals.tachi.userID)}`
			)
		)
		.returning({ id: integrations.id });
	if (!updated) error(409, 'Bokutachi connection changed');
});

export const syncScores = form(async () => {
	const { locals } = getRequestEvent();
	if (!locals.session || !locals.user?.id || !locals.tachi?.userID) {
		return;
	}
	const filters: ScoresCollectionFilters = {};
	filters.user = Number(locals.user.id);
	const scores = await queryScores(filters);
	const result = await uploadScoresToTachi(scores, locals.tachi.token, locals.tachi.pmsController);
	return { synced: true, result };
});

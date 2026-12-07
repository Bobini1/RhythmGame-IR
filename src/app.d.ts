import type { Session, User } from 'better-auth';
import type { TachiUser } from '$lib/models/tachi';

// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	interface Window {
		dataLayer: any[];
		gtag: (...args: unknown[]) => void;
		gtmLoaded: boolean;
	}
	namespace App {
		// interface Error {}
		interface Locals {
			session: Session;
			user: User;
			/**
			 * Optional bokutachi / tachi integration record attached during auth handling.
			 * This may contain provider-specific data and should not be sent to the
			 * client unfiltered (tokens/secrets must be removed in server loads).
			 */
			tachi: TachiUser | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};

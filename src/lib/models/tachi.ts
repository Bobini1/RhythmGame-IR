export interface TachiUser {
	_id: string;
	token: string;
	pmsController?: boolean;
	userID: number;
	identifier: string;
	permissions: {
		submit_score: boolean;
	};
	fromAPIClient: string;
}
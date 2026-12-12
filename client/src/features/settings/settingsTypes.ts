export interface Setting {
	key: string;
	textValue: string | null;
	boolValue: boolean | null;
	version: number;
	updatedAt: string;
}

export interface SettingsMap {
	boardName: string;
	logoPath: string;
	/**
	 * Started items per person before the Dashboard suggests rebalancing.
	 * undefined = settings not loaded yet (or an older server); never assume 3.
	 */
	workloadInProgressLimit?: number;
	version: number;
}

/** The workspace's connected GitHub repository (#269). */
export interface GithubConnection {
	repoFullName: string;
	connectedBy: { id: number; displayName: string };
	createdAt: string;
	/** False once the connecting user is no longer an owner or admin. */
	active: boolean;
}

export interface GithubConnectionResponse {
	connection: GithubConnection | null;
}

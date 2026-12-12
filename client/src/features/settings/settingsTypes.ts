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
	version: number;
}

/** The workspace's connected GitHub repository (#269). */
export interface GithubConnection {
	repoFullName: string;
	connectedBy: { id: number; displayName: string };
	createdAt: string;
}

export interface GithubConnectionResponse {
	connection: GithubConnection | null;
}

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

// Member capacity tables (#414).

export interface MemberCapacity {
	workspace_id: number;
	user_id: number;
	/** 0..10080; no row means not configured. */
	weekly_minutes: number;
}

export interface CapacityTables {
	member_capacity: MemberCapacity;
}

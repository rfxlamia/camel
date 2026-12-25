// Member capacity tables (#414).

import type { ColumnType, Generated } from "kysely";

export interface MemberCapacity {
	workspace_id: number;
	user_id: number;
	/** 0..10080; no row means not configured. */
	weekly_minutes: number;
}

/** A calendar date: select it as `::text`, never as a JS Date. */
type DateText = ColumnType<string, string, string>;

export interface MemberAvailability {
	id: Generated<number>;
	workspace_id: number;
	user_id: number;
	start_date: DateText;
	end_date: DateText;
	/** Available minutes per working day; 0 = away. */
	daily_minutes: number;
}

export interface CapacityTables {
	member_availability: MemberAvailability;
	member_capacity: MemberCapacity;
}

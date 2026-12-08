import { createApiRequest } from "../../shared/apiRequest";
import type { MyWorkNudge } from "./nudgeCopy";

const request = createApiRequest();
export const myWorkCountApi = {
	get: () => request<{ count: number; nudge?: MyWorkNudge }>("/my-work/count"),
};

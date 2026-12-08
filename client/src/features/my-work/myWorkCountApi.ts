import { createApiRequest } from "../../shared/apiRequest";

const request = createApiRequest();
export const myWorkCountApi = {
	get: () => request<{ count: number }>("/my-work/count"),
};

// #472: what to tell someone whose column change did not happen.
import { ApiError } from "../../api";

export const columnChangeFailure = (err: unknown) =>
	err instanceof ApiError && err.status < 500
		? err.message
		: "Couldn't change the columns. Check your connection and try again.";

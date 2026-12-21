import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { start } from "../client/public/downloads/camel-mcp.mjs";

export {
	describeHttpFailure,
	rpc,
} from "../client/public/downloads/camel-mcp.mjs";

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
)
	start().catch(() => {
		console.error("Check CAMEL_URL, CAMEL_WORKSPACE and CAMEL_TOKEN");
		process.exitCode = 1;
	});

export function escapeIlikePattern(value: string): string {
	return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export function buildSearchPattern(q: string): string {
	return `%${escapeIlikePattern(q)}%`;
}

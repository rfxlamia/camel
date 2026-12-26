import { useEffect, useRef, useState } from "react";
import {
	readCollapsedPhases,
	writeCollapsedPhases,
} from "./trackerProjectOrdering";
export function useCollapsedPhases(projectId: number | null) {
	const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(new Set());
	const collapsedKeysRef = useRef(collapsedKeys);
	collapsedKeysRef.current = collapsedKeys;

	useEffect(() => {
		if (projectId === null) return;
		setCollapsedKeys(readCollapsedPhases(projectId));
	}, [projectId]);

	const togglePhase = (key: string) => {
		if (projectId === null) return;
		const next = new Set(collapsedKeysRef.current);
		if (next.has(key)) next.delete(key);
		else next.add(key);
		collapsedKeysRef.current = next;
		writeCollapsedPhases(projectId, next);
		setCollapsedKeys(next);
	};

	return { collapsedKeys, togglePhase };
}

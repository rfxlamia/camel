import { createContext, useContext } from "react";
import type { CardEditor } from "./cardEditingApi";
export interface CardEditingValue {
	scope: string;
	workspaceId: number | null;
	selfId: number;
	editors: CardEditor[];
	write: (cardId: number, sessionId: string, editing: boolean) => Promise<void>;
}
export const CardEditingContext = createContext<CardEditingValue | null>(null);
export const useCardEditingContext = () => useContext(CardEditingContext);

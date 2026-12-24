import { useCallback, useRef } from "react";
import {
	type CardEventHandler,
	createSubscriberRegistry,
	type FocusEventHandler,
	type MembershipEventHandler,
	type TrackerEventHandler,
} from "./boardContextDefinition";

/** The live-event registries the Board stream feeds, and how to join them. */
export function useBoardSubscriptions() {
	const trackerEventRegistry = useRef(
		createSubscriberRegistry<TrackerEventHandler>(),
	);
	const focusEventRegistry = useRef(
		createSubscriberRegistry<FocusEventHandler>(),
	);
	const cardEventRegistry = useRef(
		createSubscriberRegistry<CardEventHandler>(),
	);
	const membershipEventRegistry = useRef(
		createSubscriberRegistry<MembershipEventHandler>(),
	);

	const subscribeTrackerEvents = useCallback((handler: TrackerEventHandler) => {
		return trackerEventRegistry.current.subscribe(handler);
	}, []);

	const subscribeFocusEvents = useCallback((handler: FocusEventHandler) => {
		return focusEventRegistry.current.subscribe(handler);
	}, []);

	const subscribeCardEvents = useCallback((handler: CardEventHandler) => {
		return cardEventRegistry.current.subscribe(handler);
	}, []);

	const subscribeMembershipEvents = useCallback(
		(handler: MembershipEventHandler) => {
			return membershipEventRegistry.current.subscribe(handler);
		},
		[],
	);

	return {
		trackerEventRegistry,
		focusEventRegistry,
		cardEventRegistry,
		membershipEventRegistry,
		subscribeTrackerEvents,
		subscribeFocusEvents,
		subscribeCardEvents,
		subscribeMembershipEvents,
	};
}

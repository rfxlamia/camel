/** Refresh every other mounted copy. The caller keeps its optimistic write. */

type Listener = () => void;
type Token = object;

const memberListeners = new Map<Token, Set<Listener>>();
const linkListeners = new Map<Token, Set<Listener>>();

function subscribe(
	listeners: Map<Token, Set<Listener>>,
	token: Token,
	listener: Listener,
): () => void {
	let set = listeners.get(token);
	if (!set) {
		set = new Set();
		listeners.set(token, set);
	}
	set.add(listener);
	return () => {
		set.delete(listener);
		if (set.size === 0) listeners.delete(token);
	};
}

function notify(listeners: Map<Token, Set<Listener>>, token: Token): void {
	for (const [key, set] of [...listeners]) {
		if (key === token) continue;
		for (const listener of [...set]) listener();
	}
}

export function subscribeMembers(token: Token, listener: Listener): () => void {
	return subscribe(memberListeners, token, listener);
}

export function notifyMembers(token: Token): void {
	notify(memberListeners, token);
}

export function subscribeInviteLinks(
	token: Token,
	listener: Listener,
): () => void {
	return subscribe(linkListeners, token, listener);
}

export function notifyInviteLinks(token: Token): void {
	notify(linkListeners, token);
}

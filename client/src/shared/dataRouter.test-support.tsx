import { createContext, type ReactNode, useContext, useState } from "react";
import {
	createMemoryRouter,
	type InitialEntry,
	RouterProvider,
} from "react-router";

const View = createContext<ReactNode>(null);
const ViewRoute = () => useContext(View);

/**
 * Like MemoryRouter, but a data router, which `useBlocker` needs. One router
 * lives as long as the test's render, so `rerender` updates the view in place.
 */
export function DataRouter({
	initialEntries,
	children,
}: {
	initialEntries?: InitialEntry[];
	children?: ReactNode;
}) {
	const [router] = useState(() =>
		createMemoryRouter([{ path: "*", element: <ViewRoute /> }], {
			initialEntries,
		}),
	);
	return (
		<View value={children}>
			<RouterProvider router={router} />
		</View>
	);
}

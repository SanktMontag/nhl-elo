import { useEffect, useLayoutEffect } from "react";

const HOME = "Grey Area · Hockey numbers, honestly";
const title = (name?: string) => (name ? `${name} · Grey Area` : HOME);

/**
 * The route's title: "Name · Grey Area"; undefined gives the home title. A layout effect, so it always runs before
 * <PageTitle>: on player, team and game pages it is the stand-in shown while loading or if the data fails.
 */
export function useRouteTitle(name?: string) {
  useLayoutEffect(() => {
    document.title = title(name);
  }, [name]);
}

/** A page named after a player, team or game replaces the stand-in once its data is in. */
export function PageTitle({ name }: { name: string }) {
  const stand = title(name);
  useEffect(() => {
    document.title = stand;
  });
  return null;
}

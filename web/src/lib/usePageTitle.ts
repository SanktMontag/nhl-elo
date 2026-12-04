import { useEffect } from "react";

const HOME = "Grey Area · Hockey numbers, honestly";

/**
 * The tab / history / bookmark title: "Name · Grey Area". undefined gives the home title; null leaves the title alone
 * (pages named after a player, team or game set their own once the data is in, with <PageTitle>).
 */
export function usePageTitle(name?: string | null) {
  useEffect(() => {
    if (name !== null) document.title = name ? `${name} · Grey Area` : HOME;
  }, [name]);
}

export function PageTitle({ name }: { name: string }) {
  usePageTitle(name);
  return null;
}

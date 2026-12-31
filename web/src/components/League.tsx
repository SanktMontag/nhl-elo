// Which league the panels below are drawn for. The PWHL pages wrap NHL panels in <Women>, which switches their team colours, links
// and pronouns, so both leagues share one set of panels.
import { createContext, useContext, type ReactNode } from "react";

const Pwhl = createContext(false);
export const Women = ({ children }: { children: ReactNode }) => <Pwhl.Provider value>{children}</Pwhl.Provider>;
export const useWomen = () => useContext(Pwhl);
/** "/pwhl" on the PWHL side, "" on the NHL's: goes in front of /player, /teams and /game. */
export const useBase = () => (useContext(Pwhl) ? "/pwhl" : "");
/** her / his, her / him, she / he. */
export const usePronoun = () => (useContext(Pwhl) ? { his: "her", him: "her", he: "she", His: "Her" } : { his: "his", him: "him", he: "he", His: "His" });

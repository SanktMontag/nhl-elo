/** How a position is shown everywhere on the site: LW, C, RW, D, G. NHL data writes wingers "L" and "R" (ESPN notes
 *  already say "LW"/"RW"); the data stays as it is and is converted for display. */
export const posLabel = (pos: string | null | undefined): string => (pos === "L" ? "LW" : pos === "R" ? "RW" : pos ?? "");

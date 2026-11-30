import { Table, Tooltip } from "@mantine/core";
import type { DataTableColumn } from "mantine-datatable";
import type { ComponentProps, ReactNode } from "react";
import { tipFor } from "../lib/glossary";

/** A column header with its definition in a hover / tap / focus pop-up (plain text when there's no definition). */
export function HeadTip({ label, tip }: { label: ReactNode; tip?: string }) {
  if (!tip) return <>{label}</>;
  return (
    <Tooltip label={tip} multiline w={280} withArrow openDelay={150} events={{ hover: true, focus: true, touch: true }}
      position="top" zIndex={300}>
      <span className="has-tip" tabIndex={0}>{label}</span>
    </Tooltip>
  );
}

/** Gives every DataTable column whose title is a string the tip for that title. */
export function withTips<T>(columns: DataTableColumn<T>[], page?: Map<string, string>): DataTableColumn<T>[] {
  return columns.map((c) => (typeof c.title === "string" && tipFor(c.title, page)
    ? { ...c, title: <HeadTip label={c.title} tip={tipFor(c.title, page)} /> }
    : c));
}

/** A plain table header cell with the glossary tip for its text. */
export function Th({ children, tips, ...rest }: ComponentProps<typeof Table.Th> & { children: ReactNode; tips?: Map<string, string> }) {
  return (
    <Table.Th {...rest}>
      {typeof children === "string" ? <HeadTip label={children} tip={tipFor(children, tips)} /> : children}
    </Table.Th>
  );
}

import type { ReactNode } from "react";
import type { NodeKind } from "../../core/types";
import type { ViewerCopy } from "../i18n";

export const KINDS: Array<"all" | NodeKind> = ["all", "index", "concept", "source", "note"];

export function kindLabel(copy: ViewerCopy, kind: "all" | NodeKind): string {
  return copy.kinds[kind];
}

export function Icon({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

export const mapIcon = (
  <Icon>
    <circle cx="12" cy="12" r="2.5" />
    <circle cx="5" cy="6" r="2" />
    <circle cx="19" cy="6" r="2" />
    <path d="m6.7 7 3.5 3.4M17.3 7l-3.5 3.4M12 14.5V20" />
  </Icon>
);

export const healthIcon = (
  <Icon>
    <path d="M4 12h4l2-6 4 12 2-6h4" />
  </Icon>
);

export const draftsIcon = (
  <Icon>
    <path d="M7 3h8l3 3v15H7z" />
    <path d="M15 3v4h4M10 11h5M10 15h5" />
    <path d="M4 7v13" />
  </Icon>
);

export const changesIcon = (
  <Icon>
    <path d="M7 4h10M7 12h10M7 20h10" />
    <circle cx="4" cy="4" r="1" fill="currentColor" stroke="none" />
    <circle cx="4" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="4" cy="20" r="1" fill="currentColor" stroke="none" />
  </Icon>
);

export async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall back for local browsers that deny async clipboard permission.
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
  }
}

export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'"'"'`)}'`;
}

export function readableDate(value?: string): string {
  if (!value) return "Not declared";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "UTC" }).format(date);
}

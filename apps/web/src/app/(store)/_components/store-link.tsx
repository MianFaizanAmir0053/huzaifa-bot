"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";

// Pages are built when they're asked for, which takes a moment on a slow phone connection. From the tap until the page
// is there, `data-busy` is somewhere on the page, and store.css shows it: a yellow line under the header, and what was
// tapped already looks picked.
const Busy = ({ on }: { on: boolean }) => (on ? <span data-busy="" hidden /> : null);

function LinkBusy() {
  return <Busy on={useLinkStatus().pending} />;
}

// Inside a <Form>.
export function FormBusy() {
  return <Busy on={useFormStatus().pending} />;
}

// A link within the site. Fetching ahead gets nothing for pages like these but costs a request per link in view.
export function StoreLink({ children, prefetch = false, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link prefetch={prefetch} {...props}>
      {children}
      <LinkBusy />
    </Link>
  );
}

"use client";

import { Tabs } from "@base-ui/react/tabs";
import { useState } from "react";
import type { PhotoPicks } from "@/photos/types";
import { PhotoDesk } from "./photo-desk";
import { SizeDesk } from "./size-desk";

const TABS = { photos: "Photos", sizes: "Sizes" } as const;
export type WorkerTab = keyof typeof TABS;

// What a worker can do here. Both stay as they are while the other one is open, also a photo that isn't saved yet.
export function WorkerTabs({ photoKey, first, start }: { photoKey: string; first: PhotoPicks; start: WorkerTab }) {
  const [tab, setTab] = useState(start);

  function open(next: WorkerTab) {
    setTab(next);
    // In the address as well, so that loading the page again opens the same one.
    window.history.replaceState(null, "", next === "photos" ? window.location.pathname : `?tab=${next}`);
  }

  return (
    <Tabs.Root value={tab} onValueChange={open} className="min-h-svh">
      <div className="mx-auto max-w-xl px-4 pt-4">
        <Tabs.List aria-label="What to add" className="grid grid-cols-2 border border-foreground">
          {Object.entries(TABS).map(([value, label]) => (
            <Tabs.Tab key={value} value={value} className="h-12 cursor-pointer font-semibold hover:bg-muted data-active:bg-foreground data-active:text-background">
              {label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </div>
      <Tabs.Panel value="photos" keepMounted>
        <PhotoDesk photoKey={photoKey} first={first} />
      </Tabs.Panel>
      <Tabs.Panel value="sizes" keepMounted>
        <SizeDesk photoKey={photoKey} open={tab === "sizes"} />
      </Tabs.Panel>
    </Tabs.Root>
  );
}

"use client";

import { useEffect } from "react";

// What has `data-rise` comes in when the customer scrolls to it (store.css: "wait", then "in"). Only what is still below
// the screen waits, so nothing on the first screen blinks, and without JavaScript everything is simply there.
export function Motion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // Those that come in together follow each other.
        entries.filter((entry) => entry.isIntersecting).forEach(({ target }, index) => {
          const element = target as HTMLElement;
          element.style.setProperty("--at", String(Math.min(index, 6)));
          element.dataset.rise = "in";
          observer.unobserve(element);
        });
      },
      // A little before it's on the screen, so someone who scrolls fast doesn't meet an empty place.
      { rootMargin: "0px 0px 5% 0px" },
    );
    const watch = (root: ParentNode) => {
      for (const element of root.querySelectorAll<HTMLElement>('[data-rise=""]')) {
        if (element.getBoundingClientRect().top < window.innerHeight) {
          element.dataset.rise = "seen";
          continue;
        }
        element.dataset.rise = "wait";
        observer.observe(element);
      }
    };
    watch(document);
    // Back to a page they have seen: everything is there at once, as the browser only then scrolls to where they were.
    let back: ReturnType<typeof setTimeout> | undefined;
    const onBack = () => {
      clearTimeout(back);
      back = setTimeout(() => (back = undefined), 1500);
    };
    window.addEventListener("popstate", onBack);
    // Another page, or more of a list.
    const pages = new MutationObserver((changes) => {
      if (!changes.some(({ addedNodes }) => addedNodes.length)) return;
      if (back) for (const element of document.querySelectorAll<HTMLElement>('[data-rise=""]')) element.dataset.rise = "seen";
      else watch(document);
    });
    const content = document.getElementById("content");
    if (content) pages.observe(content, { childList: true, subtree: true });
    return () => {
      clearTimeout(back);
      window.removeEventListener("popstate", onBack);
      pages.disconnect();
      observer.disconnect();
      // Nothing may stay hidden once nobody is watching it.
      for (const element of document.querySelectorAll<HTMLElement>('[data-rise="wait"]')) element.dataset.rise = "";
    };
  }, []);
  return null;
}

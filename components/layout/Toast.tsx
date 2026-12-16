"use client";

import { useEffect, useState } from "react";

export function toast(message: string) {
  window.dispatchEvent(new CustomEvent("model-notice", { detail: message }));
}

export function Toast() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    let timer: number;
    function show(event: Event) {
      setMessage((event as CustomEvent<string>).detail);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(""), 4000);
    }
    window.addEventListener("model-notice", show);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("model-notice", show);
    };
  }, []);
  return <div role="status" className="pointer-events-none fixed right-4 bottom-4 z-[60] max-w-[min(24rem,90vw)] rounded-lg bg-foreground px-4 py-3 text-background shadow-md empty:hidden">
    {message}
  </div>;
}

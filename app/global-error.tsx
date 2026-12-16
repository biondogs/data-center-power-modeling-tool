"use client";

export default function GlobalError({ reset }: { reset: () => void }) {
  return <html lang="en"><body style={{ fontFamily: "system-ui", padding: "2rem" }}>
    <h1>DC Power Modeler could not start</h1>
    <button onClick={reset} style={{ padding: "0.75rem" }}>Try again</button>
  </body></html>;
}

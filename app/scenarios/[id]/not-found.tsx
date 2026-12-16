import Link from "next/link";

export default function MissingScenario() {
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Scenario not found</h1>
      <Link className="underline underline-offset-4" href="/scenarios">
        Back to scenarios
      </Link>
    </section>
  );
}

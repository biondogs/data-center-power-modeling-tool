"use client";

import { useState } from "react";
import type { CatalogItem } from "@prisma/client";
import { Input } from "@/components/ui/input";
import { DeleteSelection } from "@/components/layout/DeleteSelection";
import { CatalogDialog } from "./CatalogDialog";

export function CatalogList({ initialItems }: { initialItems: CatalogItem[] }) {
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const rows = initialItems.filter(item => [item.name, item.vendor, item.category, item.model]
    .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const selected = rows.filter(item => ids.includes(item.id));
  function deleted(messages: string[]) {
    setIds([]);
    setErrors(messages);
  }
  return <section className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Hardware catalog</h1>
      <CatalogDialog />
    </div>
    <div className="flex flex-wrap items-center gap-4">
      <Input type="search" aria-label="Search hardware" placeholder="Search hardware" className="sm:max-w-xs"
        value={query} onChange={e => { setQuery(e.target.value); setIds([]); setErrors([]); }} />
      {!!rows.length && <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-5 accent-primary" checked={selected.length === rows.length}
          onChange={e => setIds(e.target.checked ? rows.map(item => item.id) : [])} />
        Select all ({rows.length})
      </label>}
      {!!selected.length && <DeleteSelection kind="hardware" selected={selected} onResult={deleted} />}
    </div>
    {!!errors.length && <div role="alert" className="text-destructive [overflow-wrap:anywhere]">
      {errors.map((error, index) => <p key={index}>{error}</p>)}
    </div>}
    {!rows.length ? <p>{initialItems.length ? "No matches. Try a different search." : "Add hardware to start your catalog."}</p> :
      <div className="panel overflow-hidden">
        <table className="model-table block xl:table">
          <thead className="hidden xl:table-header-group"><tr>
            <th>Hardware</th><th>Category</th><th>kW / server</th><th>Servers / block</th>
            <th>Capacity / server</th><th>Cost / server</th><th>Actions</th>
          </tr></thead>
          <tbody className="block xl:table-row-group">{rows.map(item => {
            const values = [
              ["Category", item.category],
              ["kW / server", item.powerKw.toLocaleString("en-US", { maximumSignificantDigits: 5 })],
              ["Servers / block", item.serversPerBlock],
              ["Capacity / server", item.capacityVal == null ? "—" : `${item.capacityVal.toLocaleString("en-US", { maximumSignificantDigits: 6 })} ${item.capacityType ?? ""}`],
              ["Cost / server", item.cost.toLocaleString("en-US", { style: "currency", currency: "USD" })],
            ];
            return <tr key={item.id} className="block py-2 xl:table-row [overflow-wrap:anywhere]">
              <th scope="row" className="block xl:table-cell">
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="size-5 shrink-0 accent-primary" aria-label={`Select ${item.name}`}
                    checked={ids.includes(item.id)} onChange={e => setIds(e.target.checked ? [...ids, item.id] : ids.filter(id => id !== item.id))} />
                  <span>{item.name}<span className="block text-xs font-normal text-muted-foreground">{[item.vendor, item.model].filter(Boolean).join(" · ")}</span></span>
                </label>
              </th>
              {values.map(([label, value]) => <td key={label} className="flex justify-between gap-4 py-1 xl:table-cell xl:py-3">
                <span className="shrink-0 text-muted-foreground xl:hidden">{label}</span>{value}
              </td>)}
              <td className="block xl:table-cell"><div className="flex gap-2">
                <CatalogDialog item={item} />
                <DeleteSelection kind="hardware" single selected={[item]} onResult={deleted} />
              </div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
  </section>;
}

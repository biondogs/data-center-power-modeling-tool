"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Database, FileSpreadsheet, GitCompare, LayoutDashboard, Menu, Zap } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ExportAllButton } from "@/components/ExportAllButton";

const routes = [
  ["/", "Dashboard", LayoutDashboard],
  ["/scenarios", "Scenarios", FileSpreadsheet],
  ["/scenarios/compare", "Compare", GitCompare],
  ["/catalog", "Catalog", Database],
] as const;

export function AppSidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const active = pathname.startsWith("/scenarios/") && pathname !== "/scenarios/compare"
    ? "/scenarios" : pathname;
  const title = <span className="flex items-center gap-2 font-semibold">
    <Zap className="size-5 text-primary" aria-hidden />DC Power Modeler
  </span>;
  const navigation = <>
    <nav aria-label="Main" className="grid gap-1">
      {routes.map(([href, label, Icon]) => (
        <Link key={href} href={href} onClick={() => setOpen(false)}
          aria-current={active === href ? "page" : undefined}
          className="flex min-h-11 items-center gap-3 rounded-md px-3 font-medium hover:bg-accent aria-[current=page]:bg-selected aria-[current=page]:text-selected-foreground">
          <Icon className="size-4" aria-hidden />{label}
        </Link>
      ))}
    </nav>
    <div className="mt-auto"><ExportAllButton /></div>
  </>;
  return <>
    <aside className="sticky top-0 hidden h-dvh flex-col gap-6 overflow-auto border-r bg-sidebar p-4 md:flex">
      <div className="pt-3 pl-2">{title}</div>
      {navigation}
    </aside>
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-sidebar px-2 md:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger className="grid size-11 place-items-center" aria-label="Open navigation" title="Open navigation">
          <Menu className="size-5" />
        </SheetTrigger>
        <SheetContent side="left" className="overflow-auto bg-sidebar p-4">
          <SheetTitle>Navigation</SheetTitle>
          <SheetDescription className="sr-only">Choose a page or export all data.</SheetDescription>
          {navigation}
        </SheetContent>
      </Sheet>
      {title}
    </header>
  </>;
}

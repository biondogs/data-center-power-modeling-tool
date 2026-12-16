import { getCatalogItems } from "@/lib/services/data";
import { CatalogList } from "@/components/catalog/CatalogList";

export const dynamic = "force-dynamic";

export default async function CatalogPage() {
  return <CatalogList initialItems={await getCatalogItems()} />;
}

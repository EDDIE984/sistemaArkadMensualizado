import "server-only";

import type { SummaryScope } from "@/lib/channel/summary";
import { BRANCHES, isBranch, type Branch } from "@/lib/quotes/branch";
import { createAdminClient } from "@/lib/supabase/admin";

export type InsurerSummarySearch = { canal?: string | string[]; productos?: string | string[]; ramo?: string | string[] };
export type ScopeChannel = { id: string; nombre: string };
export type ScopeProduct = { id: string; nombre: string; canal_id: string; canal: string | null; branch: string | null };

const single = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
const many = (value: string | string[] | undefined) => [...new Set((Array.isArray(value) ? value : value ? [value] : []).filter(Boolean))].slice(0, 200);

const first = <T,>(value: T | T[] | null | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Lista únicamente datos activos de la aseguradora autenticada y descarta todo
 * id ajeno o incompatible con el canal. Se comparte entre página y Excel para
 * que la URL nunca amplíe el tenant al que se accede.
 *
 * Un ramo sin productos elegidos equivale a todos sus productos, incluidos los
 * inactivos, que pueden tener pólizas. `branches` son los ramos de la aseguradora.
 */
export async function resolveInsurerSummaryScope(insurerId: string, search: InsurerSummarySearch) {
  const db = createAdminClient();
  const [{ data: channelRows = [] }, { data: productRows = [] }] = await Promise.all([
    db.from("canal").select("id,nombre").eq("aseguradora_id", insurerId).eq("activo", true).order("nombre"),
    db.from("producto").select("id,nombre,canal_id,activo,canal(nombre),aseguradora_ramo(ramo_base(nombre))").eq("aseguradora_id", insurerId).order("nombre"),
  ]);
  const channels = (channelRows ?? []) as ScopeChannel[];
  const selectedChannelId = channels.some((channel) => channel.id === single(search.canal)) ? single(search.canal)! : null;
  const allProducts = (productRows ?? []).map((product) => ({
    id: product.id,
    nombre: product.nombre,
    activo: product.activo as boolean,
    canal_id: product.canal_id,
    branch: first(first(product.aseguradora_ramo)?.ramo_base)?.nombre ?? null,
    canal: (Array.isArray(product.canal) ? product.canal[0] : product.canal)?.nombre ?? null,
  })) as (ScopeProduct & { activo: boolean })[];
  const products: ScopeProduct[] = allProducts.filter((product) => product.activo);
  const branches: Branch[] = BRANCHES.filter((branch) => allProducts.some((product) => product.branch === branch));
  const requestedBranch = single(search.ramo);
  const selectedBranch = isBranch(requestedBranch) && branches.includes(requestedBranch) ? requestedBranch : null;
  const eligibleProducts = products.filter((product) => (!selectedChannelId || product.canal_id === selectedChannelId) && (!selectedBranch || product.branch === selectedBranch));
  const requestedProducts = new Set(many(search.productos));
  const selectedProductIds = eligibleProducts.filter((product) => requestedProducts.has(product.id)).map((product) => product.id);
  let productIds = selectedProductIds;
  if (selectedBranch && !productIds.length) {
    productIds = allProducts.filter((product) => product.branch === selectedBranch).map((product) => product.id);
  }
  const scope: SummaryScope = { insurerId, channelId: selectedChannelId, productIds };
  return { scope, channels, products, branches, selectedBranch, selectedChannelId, selectedProductIds };
}

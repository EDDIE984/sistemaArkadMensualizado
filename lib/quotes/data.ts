import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { BRANCHES, type Branch } from "@/lib/quotes/branch";
import type { QuoteFormData } from "@/lib/quotes/types";

export async function getQuoteFormData(clientId: string, scope?: { insurerId: string; channelId: string }): Promise<QuoteFormData> {
  const db = createAdminClient();
  let productQuery = db
    .from("producto")
    .select(`
      id,nombre,aseguradora!inner(nombre_comercial,activo),canal!inner(nombre,activo),
      aseguradora_ramo!inner(activo,ramo_base!inner(nombre)),
      tipo_vehiculo(id,descripcion),
      riesgo_modelo(marca,modelo),
      riesgo_color(color),
      producto_cobertura(id,valor_o_porcentaje,condicion,orden,activo,cobertura_base(nombre,descripcion_generica,activo))
    `)
    .eq("activo", true)
    .eq("canal.activo", true)
    .eq("aseguradora.activo", true)
    .eq("aseguradora_ramo.activo", true)
    .in("aseguradora_ramo.ramo_base.nombre", [...BRANCHES]);
  productQuery = scope
    ? productQuery.eq("aseguradora_id", scope.insurerId).eq("canal_id", scope.channelId)
    : productQuery.eq("canal.nombre", "INDIVIDUAL");
  const { data: products, error } = await productQuery;
  if (error) throw error;

  // Regla 21: un canal solo ve los bienes de sus propias órdenes, aunque el cliente
  // también compre en otros canales. El cliente en autogestión ve todos los suyos.
  let ownAssetIds: string[] | null = null;
  if (scope) {
    const { data: quoted, error: quotedError } = await db
      .from("cotizacion")
      .select("vehiculo_id")
      .eq("cliente_id", clientId)
      .eq("canal_id", scope.channelId);
    if (quotedError) throw quotedError;
    ownAssetIds = [...new Set((quoted || []).map((row) => row.vehiculo_id).filter((id): id is string => Boolean(id)))];
  }
  let vehicleQuery = db
    .from("vehiculo")
    .select("id,tipo_vehiculo_id,marca,modelo,anio,color,valor_asegurado,estado_vh,uso,placa,tipo_bien,imei")
    .eq("cliente_id", clientId)
    .order("marca");
  if (ownAssetIds) vehicleQuery = vehicleQuery.in("id", ownAssetIds);
  const { data: vehicles, error: vehicleError } = ownAssetIds?.length === 0 ? { data: [], error: null } : await vehicleQuery;
  if (vehicleError) throw vehicleError;

  return {
    products: (products || []).map((product) => {
      const insurer = Array.isArray(product.aseguradora) ? product.aseguradora[0] : product.aseguradora;
      const branchLink = Array.isArray(product.aseguradora_ramo) ? product.aseguradora_ramo[0] : product.aseguradora_ramo;
      const branchBase = Array.isArray(branchLink?.ramo_base) ? branchLink.ramo_base[0] : branchLink?.ramo_base;
      const branch = (branchBase?.nombre ?? "VEHICULO") as Branch;
      const isPhone = branch === "ASISTENCIA_CELULAR";
      return {
        id: product.id,
        branch,
        name: product.nombre,
        insurerName: insurer?.nombre_comercial || "Aseguradora",
        vehicleTypes: (product.tipo_vehiculo || []).map((item) => ({ id: item.id, description: item.descripcion })),
        models: (product.riesgo_modelo || []).map((item) => ({ brand: item.marca, model: item.modelo })),
        colors: (product.riesgo_color || []).map((item) => item.color).sort(),
        coverages: (product.producto_cobertura || [])
          .map((item) => ({ ...item, base: Array.isArray(item.cobertura_base) ? item.cobertura_base[0] : item.cobertura_base }))
          // Celulares: el paquete cerrado son las coberturas activas en el producto y en el catálogo.
          .filter((item) => item.activo && item.base && (!isPhone || item.base.activo))
          .sort((a, b) => a.orden - b.orden)
          .map(({ base: coverage, ...item }) => {
            return {
              id: item.id,
              name: coverage?.nombre || "Cobertura",
              description: item.condicion || coverage?.descripcion_generica || null,
              value: item.valor_o_porcentaje === null ? null : Number(item.valor_o_porcentaje),
            };
          }),
      };
    }),
    vehicles: (vehicles || []).map((vehicle) => ({
      id: vehicle.id,
      kind: vehicle.tipo_bien,
      typeId: vehicle.tipo_vehiculo_id,
      brand: vehicle.marca,
      model: vehicle.modelo,
      year: vehicle.anio,
      color: vehicle.color,
      insuredValue: Number(vehicle.valor_asegurado),
      status: vehicle.estado_vh,
      use: vehicle.uso,
      plate: vehicle.placa,
      imei: vehicle.imei,
    })),
  };
}

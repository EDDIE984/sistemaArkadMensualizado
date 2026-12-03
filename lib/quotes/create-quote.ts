import "server-only";

import type { PoolClient } from "pg";
import { getDbPool } from "@/lib/db/pool";
import { buildAmortization } from "@/lib/quotes/amortization";
import { assetErrors, assetSchema, BRANCHES, kindOfBranch, type AssetKind, type Branch } from "@/lib/quotes/branch";

export type CreateQuoteInput = {
  clientId: string;
  productId: string;
  existingVehicleId?: string;
  assetKind?: AssetKind;
  vehicleTypeId?: string;
  brand?: string;
  model?: string;
  year?: number;
  color?: string;
  insuredValue?: number;
  vehicleStatus?: "NUEVO" | "USADO";
  use?: "COMERCIAL" | "PARTICULAR" | "CORPORATIVO";
  plate?: string;
  imei?: string;
  durationYears: number;
  coverageIds: string[];
  assistedBy?: { userId: string; insurerId: string; channelId: string };
  coverageStartDate?: string;
  /** Cuando viene, se recalcula esa cotización EN SITIO (sólo si está PENDIENTE y sin póliza). */
  editQuoteId?: string;
  /** Requerido con editQuoteId: la aseguradora dueña que autoriza el recálculo. */
  editInsurerId?: string;
  /** Restringe el recálculo a una Orden de Emisión del canal indicado. */
  editChannelId?: string;
  /** Opcional con editQuoteId: usuario (aseguradora) que ejecuta el recálculo, para auditoría. */
  editUserId?: string;
};

type ClientProfile = {
  ciudad_id: string;
  fecha_nacimiento: string;
  genero: "HOMBRE" | "MUJER";
  estado_civil: string;
};

type Vehicle = {
  id: string;
  tipo_vehiculo_id: string;
  marca: string;
  modelo: string;
  color: string;
  valor_asegurado: string;
  estado_vh: "NUEVO" | "USADO";
  uso: "COMERCIAL" | "PARTICULAR" | "CORPORATIVO" | null;
};

type ExistingQuote = {
  id: string;
  aseguradora_id: string;
  cliente_id: string;
  vehiculo_id: string;
  canal_id: string | null;
  usuario_id: string | null;
  origen: "AUTOGESTION" | "CANAL";
  estado: string;
};

export class QuoteConfigurationError extends Error {}

async function one<T>(client: PoolClient, sql: string, values: unknown[], label: string): Promise<T> {
  const result = await client.query<T & Record<string, unknown>>(sql, values);
  if (result.rowCount !== 1) throw new QuoteConfigurationError(`No existe configuración para ${label}.`);
  return result.rows[0] as T;
}

export async function createSelfServiceQuote(input: CreateQuoteInput) {
  const connection = await getDbPool().connect();
  try {
    await connection.query("begin");
    const quoteId = await createQuoteWithConnection(connection, input);
    await connection.query("commit");
    return quoteId;
  } catch (error) {
    await connection.query("rollback");
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Calcula y guarda la cotización usando una conexión con transacción ya abierta
 * (no hace begin/commit). Lo usa `createSelfServiceQuote` y la carga masiva del
 * canal, que agrupa varias cotizaciones en una sola transacción.
 */
export async function createQuoteWithConnection(connection: PoolClient, input: CreateQuoteInput) {
  // ── Modo recálculo: cargar y bloquear la cotización existente ──────────────
  let existingQuote: ExistingQuote | null = null;
  if (input.editQuoteId) {
    if (!input.editInsurerId) throw new QuoteConfigurationError("Falta la aseguradora que autoriza el recálculo.");
    existingQuote = await one<ExistingQuote>(connection, `
      select id, aseguradora_id, cliente_id, vehiculo_id, canal_id, usuario_id, origen, estado
      from cotizacion
      where id=$1 and aseguradora_id=$2
        and ($3::uuid is null or (canal_id=$3 and origen='CANAL'))
      for update
    `, [input.editQuoteId, input.editInsurerId, input.editChannelId || null], "la cotización a recalcular");
    if (existingQuote.estado !== "PENDIENTE") {
      throw new QuoteConfigurationError(`La cotización está en estado ${existingQuote.estado}; sólo se recalculan cotizaciones pendientes.`);
    }
    const hasPolicy = await connection.query("select 1 from poliza where cotizacion_id=$1", [input.editQuoteId]);
    if (hasPolicy.rowCount) throw new QuoteConfigurationError("La cotización ya tiene una póliza emitida; no puede recalcularse.");
  }

  const isCanal = existingQuote ? existingQuote.origen === "CANAL" : Boolean(input.assistedBy);
  if ((input.assistedBy || (existingQuote && isCanal)) && !input.coverageStartDate) {
    throw new QuoteConfigurationError("Define la fecha de inicio de vigencia.");
  }

  const effectiveClientId = existingQuote ? existingQuote.cliente_id : input.clientId;
  const scopeInsurerId = existingQuote ? existingQuote.aseguradora_id : input.assistedBy?.insurerId ?? null;
  const scopeChannelId = existingQuote ? existingQuote.canal_id : input.assistedBy?.channelId ?? null;
  const allowedRegistro = existingQuote || input.assistedBy ? ["ACTIVO", "SIN_ACCESO"] : ["ACTIVO"];

  const profile = await one<ClientProfile>(connection, `
    select ciudad_id, fecha_nacimiento, genero, estado_civil
    from cliente
    where id=$1 and activo=true and estado_registro = any($2::text[])
      and identificacion is not null and telefono is not null
      and ciudad_id is not null and fecha_nacimiento is not null
      and genero is not null and estado_civil is not null
    for update
  `, [effectiveClientId, allowedRegistro], "el perfil completo del cliente");

  const product = await one<{ aseguradora_id: string; canal_id: string; comision_canal_pct: string | null; ramo: Branch; tasa_mensual: string | null }>(connection, `
    select p.aseguradora_id,p.canal_id,p.comision_canal_pct,rb.nombre as ramo,p.tasa_mensual
    from producto p
    join aseguradora a on a.id=p.aseguradora_id and a.activo=true
    join canal c on c.id=p.canal_id and c.activo=true
    join aseguradora_ramo ar on ar.id=p.aseguradora_ramo_id and ar.activo=true
    join ramo_base rb on rb.id=ar.ramo_base_id and rb.nombre=any($5::text[])
    where p.id=$1 and p.activo=true
      and ($3::uuid is null or p.aseguradora_id=$3)
      and ($4::uuid is null or p.canal_id=$4)
      and ($4::uuid is not null or c.nombre='INDIVIDUAL')
      and (p.aplica_todas_ciudades=true or exists (
        select 1 from producto_ciudad pc where pc.producto_id=p.id and pc.ciudad_id=$2
      ))
  `, [input.productId, profile.ciudad_id, scopeInsurerId, scopeChannelId, [...BRANCHES]], "un producto disponible para el canal y la ciudad del cliente");

  // Comisión interna del canal sobre la prima neta mensual. No altera ningún valor del cliente.
  const commissionPct = Math.min(1, Math.max(0, Number(product.comision_canal_pct ?? 0) || 0));

  if (scopeChannelId) {
    await one(connection, `select 1 from canal_cliente where canal_id=$1 and cliente_id=$2`, [scopeChannelId, effectiveClientId], "la vinculación del cliente con el canal");
  }

  const kind = kindOfBranch(product.ramo);
  const isPhone = kind === "CELULAR";
  if (input.assetKind && input.assetKind !== kind) throw new QuoteConfigurationError("Los datos del bien no corresponden al ramo del producto.");
  if (existingQuote) {
    const current = await one<{ tipo_bien: AssetKind }>(connection, "select tipo_bien from vehiculo where id=$1", [existingQuote.vehiculo_id], "el bien asegurado");
    if (current.tipo_bien !== kind) throw new QuoteConfigurationError("No se puede cambiar el ramo de una cotización; elige un producto del mismo ramo.");
  }

  // Al editar se corrige el bien de la orden; si otra cotización o póliza lo usa, se registra uno nuevo y el de la otra no cambia.
  let ownAssetId: string | null = null;
  if (existingQuote) {
    const shared = await connection.query("select 1 from cotizacion where vehiculo_id=$1 and id<>$2 limit 1", [existingQuote.vehiculo_id, existingQuote.id]);
    if (!shared.rowCount) ownAssetId = existingQuote.vehiculo_id;
  }
  const reusedAssetId = existingQuote ? undefined : input.existingVehicleId;

  let vehicle: Vehicle;
  if (isPhone) {
    vehicle = await resolvePhone(connection, input, effectiveClientId, ownAssetId, reusedAssetId, scopeChannelId);
  } else if (ownAssetId) {
    await one(connection, `select 1 from tipo_vehiculo where id=$1 and producto_id=$2`, [input.vehicleTypeId, input.productId], "el tipo de vehículo del producto");
    const updated = await connection.query<Vehicle>(`
      update vehiculo set
        tipo_vehiculo_id=$2,marca=$3,modelo=$4,anio=$5,color=$6,valor_asegurado=$7,estado_vh=$8,uso=$9,placa=nullif($10,'')
      where id=$1 and cliente_id=$11
      returning id,tipo_vehiculo_id,marca,modelo,color,valor_asegurado,estado_vh,uso
    `, [ownAssetId, input.vehicleTypeId, input.brand, input.model, input.year, input.color,
      input.insuredValue, input.vehicleStatus, input.use, input.plate || "", effectiveClientId]);
    if (updated.rowCount !== 1) throw new QuoteConfigurationError("No pudimos actualizar el vehículo de la cotización.");
    vehicle = updated.rows[0];
  } else if (reusedAssetId) {
    vehicle = await one<Vehicle>(connection, `
      select v.id,v.tipo_vehiculo_id,v.marca,v.modelo,v.color,v.valor_asegurado,v.estado_vh,v.uso
      from vehiculo v join tipo_vehiculo tv on tv.id=v.tipo_vehiculo_id and tv.producto_id=$3
      where v.id=$1 and v.cliente_id=$2 and v.tipo_bien='VEHICULO' and v.color is not null and ${ownChannelAsset(4)}
    `, [reusedAssetId, effectiveClientId, input.productId, scopeChannelId], "el vehículo seleccionado para este producto");
  } else {
    const inserted = await connection.query<Vehicle>(`
      insert into vehiculo (
        cliente_id,tipo_vehiculo_id,marca,modelo,anio,color,valor_asegurado,estado_vh,uso,placa
      )
      select $1,tv.id,$3,$4,$5,$6,$7,$8,$9,nullif($10,'')
      from tipo_vehiculo tv where tv.id=$2 and tv.producto_id=$11
      returning id,tipo_vehiculo_id,marca,modelo,color,valor_asegurado,estado_vh,uso
    `, [effectiveClientId, input.vehicleTypeId, input.brand, input.model, input.year, input.color,
      input.insuredValue, input.vehicleStatus, input.use, input.plate || "", input.productId]);
    if (inserted.rowCount !== 1) throw new QuoteConfigurationError("El tipo de vehículo no pertenece al producto seleccionado.");
    vehicle = inserted.rows[0];
  }

  const ageResult = await one<{ edad: number }>(connection,
    "select extract(year from age(current_date,$1::date))::int as edad",
    [profile.fecha_nacimiento], "la edad del cliente");
  if (ageResult.edad < 16) throw new QuoteConfigurationError("El titular debe tener al menos 16 años para cotizar.");

  const pricing = isPhone ? phonePricing(product.tasa_mensual) : await vehiclePricing(connection, input, profile, vehicle, ageResult.edad);

  const params = await one<{ super_bancos_pct: string; seguro_campesino_pct: string; derechos_emision_valor: string; iva_pct: string }>(connection,
    "select super_bancos_pct,seguro_campesino_pct,derechos_emision_valor,iva_pct from parametro_modelo_mensual where producto_id=$1",
    [input.productId], "los parámetros mensuales");
  const depreciationRows = await connection.query<{ tipo: string; porcentaje: string }>(
    "select tipo,porcentaje from tabla_depreciacion where producto_id=$1", [input.productId]);
  const depreciation = new Map(depreciationRows.rows.map((row) => [row.tipo, Number(row.porcentaje)]));
  const firstDepKey = `${vehicle.estado_vh}_1ER_ANIO`;
  const laterDepKey = `${vehicle.estado_vh}_DESDE_2DO`;
  if (!depreciation.has(firstDepKey) || !depreciation.has(laterDepKey)) throw new QuoteConfigurationError("Falta la tabla de depreciación del producto.");

  const { rows: monthlyRows, fixedPayment } = buildAmortization({
    insuredValue: Number(vehicle.valor_asegurado),
    years: input.durationYears,
    annualRate: pricing.annualRate,
    firstDepreciation: depreciation.get(firstDepKey)!,
    laterDepreciation: depreciation.get(laterDepKey)!,
    commissionPct,
    charges: {
      banksPct: Number(params.super_bancos_pct), farmerPct: Number(params.seguro_campesino_pct),
      issuance: Number(params.derechos_emision_valor), vatPct: Number(params.iva_pct),
    },
  });

  const coverageResult = await connection.query<{ id: string; valor_o_porcentaje: string | null; condicion: string | null }>(`
    select pc.id,pc.valor_o_porcentaje,coalesce(pc.condicion,cb.descripcion_generica) as condicion
    from producto_cobertura pc join cobertura_base cb on cb.id=pc.cobertura_base_id
    where pc.producto_id=$1 and pc.activo=true and pc.id=any($2::uuid[])
  `, [input.productId, input.coverageIds]);
  if (coverageResult.rowCount !== input.coverageIds.length) throw new QuoteConfigurationError("Una de las coberturas seleccionadas ya no está disponible.");

  if (isPhone) {
    // Cobertura cerrada (regla 20): el paquete completo del producto, sin quitar ninguna.
    const closed = await connection.query<{ total: number }>(`
      select count(*)::int as total from producto_cobertura pc
      join cobertura_base cb on cb.id=pc.cobertura_base_id and cb.activo=true
      where pc.producto_id=$1 and pc.activo=true
    `, [input.productId]);
    if (closed.rows[0].total !== input.coverageIds.length) throw new QuoteConfigurationError("Este producto es de cobertura cerrada: incluye todas sus coberturas. Actualiza la página y vuelve a intentarlo.");
  }

  let quoteId: string;
  if (existingQuote) {
    const startDate = isCanal ? input.coverageStartDate || null : null;
    const updatedQuote = await connection.query<{ id: string }>(`
      update cotizacion set
        producto_id=$1, ciudad_id=$2, anios_vigencia=$3, tasa_promedio=$4, nivel_riesgo=$5,
        cuota_fija_mensual=$6, comision_canal_pct=$7,
        fecha_inicio_vigencia=$8::date,
        fecha_fin_vigencia = case when $8::date is null then null else ($8::date + make_interval(years=>$3) - interval '1 day')::date end,
        vehiculo_id=$10
      where id=$9
      returning id
    `, [input.productId, profile.ciudad_id, input.durationYears, pricing.averageRate, pricing.riskLevel,
      fixedPayment, commissionPct, startDate, existingQuote.id, vehicle.id]);
    quoteId = updatedQuote.rows[0].id;
    await connection.query("delete from cotizacion_deducible where cotizacion_id=$1", [quoteId]);
    await connection.query("delete from cotizacion_cobertura where cotizacion_id=$1", [quoteId]);
    await connection.query("delete from amortizacion_mensual where cotizacion_id=$1", [quoteId]);
  } else {
    const quoteResult = await connection.query<{ id: string }>(`
      insert into cotizacion (
        aseguradora_id,producto_id,cliente_id,vehiculo_id,usuario_id,canal_id,ciudad_id,origen,
        anios_vigencia,tasa_promedio,nivel_riesgo,cuota_fija_mensual,comision_canal_pct,
        fecha_inicio_vigencia,fecha_fin_vigencia,estado
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$14,$13::date,
        case when $13::date is null then null else ($13::date + make_interval(years=>$9) - interval '1 day')::date end,
        'PENDIENTE') returning id
    `, [product.aseguradora_id, input.productId, input.clientId, vehicle.id,
      input.assistedBy?.userId || null, input.assistedBy?.channelId || null, profile.ciudad_id,
      input.assistedBy ? "CANAL" : "AUTOGESTION", input.durationYears, pricing.averageRate, pricing.riskLevel, fixedPayment,
      input.coverageStartDate || null, commissionPct]);
    quoteId = quoteResult.rows[0].id;
  }

  const quoteCoverageIds = new Map<string, string>();
  for (const coverage of coverageResult.rows) {
    const insertedCoverage = await connection.query<{ id: string }>(`
      insert into cotizacion_cobertura (cotizacion_id,producto_cobertura_id,valor_aplicado,condicion_aplicada)
      values ($1,$2,$3,$4) returning id
    `, [quoteId, coverage.id, coverage.valor_o_porcentaje, isPhone ? coverage.condicion : null]);
    quoteCoverageIds.set(coverage.id, insertedCoverage.rows[0].id);
  }

  const deductibleRows = await connection.query<{ id: string; producto_cobertura_id: string | null; valor: string }>(`
    select id,producto_cobertura_id,valor from producto_deducible
    where producto_id=$1 and activo=true
      and (producto_cobertura_id is null or producto_cobertura_id=any($2::uuid[]))
  `, [input.productId, input.coverageIds]);
  for (const deductible of deductibleRows.rows) {
    const quoteCoverageId = deductible.producto_cobertura_id ? quoteCoverageIds.get(deductible.producto_cobertura_id) : null;
    await connection.query(`
      insert into cotizacion_deducible (
        cotizacion_id,producto_deducible_id,cotizacion_cobertura_id,valor_aplicado
      ) values ($1,$2,$3,$4)
    `, [quoteId, deductible.id, quoteCoverageId ?? null, deductible.valor]);
  }

  const mesArr: number[] = [];
  const valorAseguradoArr: number[] = [];
  const primaNetaArr: number[] = [];
  const comisionArr: number[] = [];
  const bancosArr: number[] = [];
  const campesinoArr: number[] = [];
  const derechosArr: number[] = [];
  const subtotalArr: number[] = [];
  const ivaArr: number[] = [];
  const primaTotalArr: number[] = [];
  const cuotaFijaArr: number[] = [];
  const diferenciaArr: number[] = [];
  const nivelacionArr: number[] = [];
  for (let index = 0; index < monthlyRows.length; index += 1) {
    const row = monthlyRows[index];
    mesArr.push(index + 1);
    valorAseguradoArr.push(row.insuredValue);
    primaNetaArr.push(row.netPremium);
    comisionArr.push(row.commission);
    bancosArr.push(row.banks);
    campesinoArr.push(row.farmerInsurance);
    derechosArr.push(row.issuance);
    subtotalArr.push(row.subtotal);
    ivaArr.push(row.vat);
    primaTotalArr.push(row.total);
    cuotaFijaArr.push(fixedPayment);
    diferenciaArr.push(row.difference);
    nivelacionArr.push(row.leveling);
  }
  await connection.query(`
    insert into amortizacion_mensual (
      cotizacion_id,mes,valor_asegurado_mes,prima_neta_mes,comision_canal,super_bancos,
      seguro_campesino,derechos_emision,subtotal,iva,prima_total_mes,
      cuota_fija,diferencia,nivelacion_acumulada
    )
    select $1::uuid,u.mes,u.valor_asegurado_mes,u.prima_neta_mes,u.comision_canal,u.super_bancos,
           u.seguro_campesino,u.derechos_emision,u.subtotal,u.iva,u.prima_total_mes,
           u.cuota_fija,u.diferencia,u.nivelacion_acumulada
    from unnest(
      $2::int[],$3::numeric[],$4::numeric[],$5::numeric[],$6::numeric[],
      $7::numeric[],$8::numeric[],$9::numeric[],$10::numeric[],$11::numeric[],
      $12::numeric[],$13::numeric[],$14::numeric[]
    ) as u(mes,valor_asegurado_mes,prima_neta_mes,comision_canal,super_bancos,
           seguro_campesino,derechos_emision,subtotal,iva,prima_total_mes,
           cuota_fija,diferencia,nivelacion_acumulada)
  `, [quoteId,mesArr,valorAseguradoArr,primaNetaArr,comisionArr,bancosArr,
    campesinoArr,derechosArr,subtotalArr,ivaArr,primaTotalArr,cuotaFijaArr,diferenciaArr,nivelacionArr]);

  if (existingQuote) {
    await connection.query(`
      insert into auditoria (entidad,entidad_id,accion,datos_nuevos,usuario_id)
      values ('COTIZACION',$1,'EDICION',jsonb_build_object(
        'recalculo',true,'cuota_fija_mensual',$2::numeric,'comision_canal_pct',$3::numeric
      ),$4)
    `, [quoteId, fixedPayment, commissionPct, input.editUserId || null]);
  } else {
    await connection.query(`
      insert into auditoria (entidad,entidad_id,accion,datos_nuevos,usuario_id)
      values ('COTIZACION',$1,'CREACION',jsonb_build_object(
        'origen',$3::text,'cliente_id',$2::text,'canal_id',$4::text,'estado','PENDIENTE'
      ),$5)
    `, [quoteId, input.clientId, input.assistedBy ? "CANAL" : "AUTOGESTION", input.assistedBy?.channelId || null, input.assistedBy?.userId || null]);
  }

  return quoteId;
}

/** Regla 21: en una orden de canal (parámetro `$n`) solo se reutiliza un bien que ya está en una cotización de ese canal. */
const ownChannelAsset = (n: number) => `($${n}::uuid is null or exists (select 1 from cotizacion q where q.vehiculo_id=v.id and q.canal_id=$${n}))`;

type Pricing = { averageRate: number; riskLevel: number | null; annualRate: (year: number) => number };

/** Asistencia Celular (regla 20): una tasa mensual por producto, igual todos los años. */
function phonePricing(monthlyRate: string | null): Pricing {
  const annual = Number(monthlyRate ?? 0) * 12;
  if (!(annual > 0)) throw new QuoteConfigurationError("El producto no tiene configurada su tasa mensual.");
  return { averageRate: annual, riskLevel: null, annualRate: () => annual };
}

/** Registra, corrige o reutiliza el celular asegurado. */
async function resolvePhone(connection: PoolClient, input: CreateQuoteInput, clientId: string, quotedId: string | null, reusedId: string | undefined, channelId: string | null): Promise<Vehicle> {
  const columns = "id,tipo_vehiculo_id,marca,modelo,color,valor_asegurado,estado_vh,uso";
  if (reusedId) {
    return one<Vehicle>(connection, `
      select ${columns} from vehiculo v where v.id=$1 and v.cliente_id=$2 and v.tipo_bien='CELULAR' and ${ownChannelAsset(3)}
    `, [reusedId, clientId, channelId], "el equipo seleccionado");
  }
  const parsed = assetSchema.safeParse({ ...input, assetKind: "CELULAR" });
  const missing = parsed.success ? assetErrors(parsed.data) : null;
  if (!parsed.success || missing?.length) {
    throw new QuoteConfigurationError(missing?.find(([field]) => field === "imei")?.[1] ?? "Completa marca, modelo, color, valor asegurado y estado del equipo.");
  }
  const d = parsed.data;
  const values = [d.brand, d.model, d.color, d.insuredValue, d.vehicleStatus, d.imei];
  const saved = quotedId
    ? await connection.query<Vehicle>(`
        update vehiculo set marca=$1,modelo=$2,color=$3,valor_asegurado=$4,estado_vh=$5,imei=$6
        where id=$7 and cliente_id=$8 and tipo_bien='CELULAR' returning ${columns}
      `, [...values, quotedId, clientId])
    : await connection.query<Vehicle>(`
        insert into vehiculo (marca,modelo,color,valor_asegurado,estado_vh,imei,tipo_bien,cliente_id)
        values ($1,$2,$3,$4,$5,$6,'CELULAR',$7) returning ${columns}
      `, [...values, clientId]);
  if (saved.rowCount !== 1) throw new QuoteConfigurationError("No pudimos guardar el equipo de la cotización.");
  return saved.rows[0];
}

/** Vehículos: promedio de los 9 factores de riesgo y tasas configuradas para los años 2 a 5. */
async function vehiclePricing(connection: PoolClient, input: CreateQuoteInput, profile: ClientProfile, vehicle: Vehicle, age: number): Promise<Pricing> {
  const [modelRisk, cityRisk, genderRisk, useRisk, amountRisk, colorRisk, maritalRisk, ageRisk] = await Promise.all([
    one<{ nivel_riesgo: number }>(connection, `select nivel_riesgo from riesgo_modelo where producto_id=$1 and lower(marca)=lower($2) and lower(modelo)=lower($3) limit 1`, [input.productId, vehicle.marca, vehicle.modelo], "el modelo del vehículo"),
    one<{ nivel_riesgo: number }>(connection, `select nivel_riesgo from riesgo_ciudad where producto_id=$1 and ciudad_id=$2`, [input.productId, profile.ciudad_id], "la ciudad"),
    one<{ nivel_riesgo: number }>(connection, `select nivel_riesgo from riesgo_genero where producto_id=$1 and genero=$2`, [input.productId, profile.genero], "el género"),
    one<{ nivel_riesgo: number }>(connection, `select nivel_riesgo from riesgo_uso where producto_id=$1 and uso=$2`, [input.productId, vehicle.uso], "el uso del vehículo"),
    one<{ nivel_riesgo: number }>(connection, `select nivel_riesgo from riesgo_monto_asegurado where producto_id=$1 and monto_desde <= $2 and (monto_hasta is null or monto_hasta >= $2) order by monto_desde desc limit 1`, [input.productId, vehicle.valor_asegurado], "el valor asegurado"),
    one<{ nivel_riesgo: number }>(connection, `select nivel_riesgo from riesgo_color where producto_id=$1 and upper(color)=upper($2)`, [input.productId, vehicle.color], "el color"),
    one<{ nivel_riesgo: number }>(connection, `select nivel_riesgo from riesgo_estado_civil where producto_id=$1 and upper(estado_civil)=upper($2)`, [input.productId, profile.estado_civil], "el estado civil"),
    one<{ nivel_riesgo: number }>(connection, `select nivel_riesgo from riesgo_edad where producto_id=$1 and edad_desde <= $2 and (edad_hasta is null or edad_hasta >= $2) order by edad_desde desc limit 1`, [input.productId, age], "la edad"),
  ]);

  const levels = [modelRisk, useRisk, cityRisk, genderRisk, colorRisk, maritalRisk, ageRisk, amountRisk]
    .map((item) => Number(item.nivel_riesgo));
  const rateRows = await connection.query<{ nivel_riesgo: number; tasa: string }>(
    "select nivel_riesgo,tasa from tasa_por_nivel_riesgo where producto_id=$1", [input.productId]);
  const rates = new Map(rateRows.rows.map((row) => [Number(row.nivel_riesgo), Number(row.tasa)]));
  const sharedRates = levels.map((level) => rates.get(level));
  if (sharedRates.some((rate) => rate === undefined)) throw new QuoteConfigurationError("Falta la escala de tasas del producto.");

  const timeBand = input.durationYears <= 2 ? "HASTA 2 AÑOS" : "HASTA 3 A 5 AÑOS";
  const baseRate = await one<{ tasa: string }>(connection, `
    select tasa from tarifa_base
    where producto_id=$1 and tipo_vehiculo_id=$2
      and tiempo_credito in ($3,'DE 1 A 5 AÑOS')
      and riesgo_marca=$4 and riesgo_ciudad=$5 and riesgo_genero=$6 and riesgo_uso=$7
    order by case when tiempo_credito=$3 then 0 else 1 end limit 1
  `, [input.productId, vehicle.tipo_vehiculo_id, timeBand, modelRisk.nivel_riesgo,
    cityRisk.nivel_riesgo, genderRisk.nivel_riesgo, useRisk.nivel_riesgo], "la tarifa base");
  const averageRate = ([...(sharedRates as number[]), Number(baseRate.tasa)]).reduce((sum, rate) => sum + rate, 0) / 9;

  const annualRateRows = await connection.query<{ numero_anio: number; tasa: string }>(
    "select numero_anio,tasa from tasa_anual_producto where producto_id=$1 order by numero_anio", [input.productId]);
  const annualRates = new Map(annualRateRows.rows.map((row) => [Number(row.numero_anio), Number(row.tasa)]));
  const annualRate = (year: number) => {
    if (year === 1) return averageRate;
    // Sin tasa para ese año se repite la del último año configurado.
    for (let y = year; y > 1; y -= 1) if (annualRates.has(y)) return annualRates.get(y)!;
    return averageRate;
  };
  return { averageRate, riskLevel: modelRisk.nivel_riesgo, annualRate };
}

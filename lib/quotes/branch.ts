import { z } from "zod";

/** Ramos que opera la plataforma (`RAMO_BASE.nombre`) y el bien que asegura cada uno (`VEHICULO.tipo_bien`). */
export const BRANCHES = ["VEHICULO", "ASISTENCIA_CELULAR"] as const;
export type Branch = (typeof BRANCHES)[number];
export type AssetKind = "VEHICULO" | "CELULAR";

export const BRANCH_LABELS: Record<Branch, string> = { VEHICULO: "Vehículo", ASISTENCIA_CELULAR: "Asistencia Celular" };

export const isBranch = (value: unknown): value is Branch => BRANCHES.includes(value as Branch);
export const kindOfBranch = (branch: Branch): AssetKind => (branch === "ASISTENCIA_CELULAR" ? "CELULAR" : "VEHICULO");
export const branchOfKind = (kind: AssetKind): Branch => (kind === "CELULAR" ? "ASISTENCIA_CELULAR" : "VEHICULO");
/** Nombre legible del ramo, también para los que aún no se operan (`ASISTENCIA_MEDICA` → "Asistencia medica"). */
export const branchName = (value: string | null | undefined) =>
  isBranch(value) ? BRANCH_LABELS[value] : value ? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ") : "—";

/** Tasa mensual (%) de un celular a partir de la tasa anual que guarda la cotización. */
export const monthlyRateLabel = (annualRate: number | string) =>
  `${((Number(annualRate) / 12) * 100).toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} %`;

/** Textos del bien según su tipo: cómo se llama y cómo se identifica. */
export const ASSET_LABELS: Record<AssetKind, { asset: string; id: string; noId: string }> = {
  VEHICULO: { asset: "Vehículo", id: "Placa", noId: "Sin placa" },
  CELULAR: { asset: "Equipo", id: "IMEI", noId: "Sin IMEI" },
};

export const IMEI_PATTERN = /^\d{15}$/;
export const normalizeImei = (value: string) => value.replace(/[\s-]/g, "");

/**
 * Datos del bien en los formularios de cotización. El esquema acepta ambos
 * ramos; `assetErrors` dice qué falta según el tipo de bien.
 */
const assetShape = {
  assetKind: z.enum(["VEHICULO", "CELULAR"]).catch("VEHICULO"),
  vehicleTypeId: z.string().uuid().optional().or(z.literal("")),
  brand: z.string().trim().max(80).optional(),
  model: z.string().trim().max(80).optional(),
  year: z.coerce.number().int().min(1950).max(new Date().getFullYear() + 1).optional(),
  color: z.string().trim().max(50).optional(),
  insuredValue: z.coerce.number().positive().max(5_000_000).optional(),
  vehicleStatus: z.enum(["NUEVO", "USADO"]).optional(),
  use: z.enum(["COMERCIAL", "PARTICULAR", "CORPORATIVO"]).optional(),
  plate: z.string().trim().max(15).optional(),
  imei: z.string().transform(normalizeImei).optional(),
};
export const assetSchema = z.object(assetShape);
export type AssetData = z.output<typeof assetSchema>;
export { assetShape };

/** Lee del formulario los campos del bien (los vacíos quedan como no enviados). */
export function readAsset(formData: FormData) {
  const text = (key: string) => formData.get(key) || "";
  const optional = (key: string) => formData.get(key) || undefined;
  return {
    assetKind: formData.get("assetKind"), vehicleTypeId: text("vehicleTypeId"), brand: text("brand"), model: text("model"),
    year: optional("year"), color: text("color"), insuredValue: optional("insuredValue"), vehicleStatus: optional("vehicleStatus"),
    use: optional("use"), plate: text("plate"), imei: text("imei"),
  };
}

type AssetField = Exclude<keyof AssetData, "assetKind">;
const REQUIRED: Record<AssetKind, AssetField[]> = {
  VEHICULO: ["vehicleTypeId", "brand", "model", "year", "color", "insuredValue", "vehicleStatus", "use"],
  CELULAR: ["brand", "model", "color", "insuredValue", "vehicleStatus"],
};

/** Campos del bien que faltan o no son válidos para su tipo, como `[campo, mensaje]`. */
export function assetErrors(data: AssetData): [AssetField, string][] {
  const errors: [AssetField, string][] = REQUIRED[data.assetKind]
    .filter((field) => data[field] === undefined || data[field] === "")
    .map((field) => [field, "Este campo es obligatorio."]);
  if (data.assetKind === "CELULAR" && !IMEI_PATTERN.test(data.imei ?? "")) errors.push(["imei", "El IMEI debe tener 15 dígitos."]);
  return errors;
}

/** Datos del bien en la forma que recibe el motor; descarta los que no son de su tipo. */
export function assetInput(data: AssetData) {
  const common = { assetKind: data.assetKind, brand: data.brand, model: data.model, color: data.color, insuredValue: data.insuredValue, vehicleStatus: data.vehicleStatus };
  return data.assetKind === "CELULAR"
    ? { ...common, imei: data.imei }
    : { ...common, vehicleTypeId: data.vehicleTypeId || undefined, year: data.year, use: data.use, plate: data.plate };
}

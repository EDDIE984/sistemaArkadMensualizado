import type { AssetKind, Branch } from "@/lib/quotes/branch";

export type QuoteProductOption = {
  id: string;
  branch: Branch;
  name: string;
  insurerName: string;
  vehicleTypes: { id: string; description: string }[];
  models: { brand: string; model: string }[];
  colors: string[];
  coverages: { id: string; name: string; description: string | null; value: number | null }[];
};

export type ExistingVehicle = {
  id: string;
  kind: AssetKind;
  typeId: string | null;
  brand: string;
  model: string;
  year: number | null;
  color: string | null;
  insuredValue: number;
  status: "NUEVO" | "USADO";
  use: "COMERCIAL" | "PARTICULAR" | "CORPORATIVO" | null;
  plate: string | null;
  imei: string | null;
};

export type QuoteFormData = {
  products: QuoteProductOption[];
  vehicles: ExistingVehicle[];
};

export type QuoteActionState = {
  status: "idle" | "error" | "preview";
  message?: string;
  fields?: Record<string, string[]>;
  /** Solo canal: vista previa del certificado (PDF en base64) antes de enviar y registrar. */
  preview?: { pdf: string; clientName: string; email: string; phone: string | null };
};

export const initialQuoteState: QuoteActionState = { status: "idle" };

import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { rgb } from "pdf-lib";

/** Marca y medidas comunes de las plantillas del certificado. */
export const NAVY = rgb(23 / 255, 50 / 255, 80 / 255);
export const TEAL = rgb(2 / 255, 199 / 255, 179 / 255);
export const TEAL_TEXT = rgb(0, 137 / 255, 123 / 255);
export const MUTED = rgb(91 / 255, 107 / 255, 127 / 255);
export const SUBTLE = rgb(116 / 255, 131 / 255, 154 / 255);
export const LINE = rgb(227 / 255, 233 / 255, 240 / 255);
export const SURFACE = rgb(245 / 255, 248 / 255, 251 / 255);
export const TEAL_SOFT = rgb(230 / 255, 249 / 255, 247 / 255);
export const WHITE = rgb(1, 1, 1);

export const W = 595.28;
export const H = 841.89;
export const M = 42;

export const money = (n: number) => new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(n);
export const day = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
export const today = (d: Date) => new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
export const title = (v: string) => v.toLowerCase().replace(/(^|[\s_])\p{L}/gu, (m) => m.toUpperCase()).replace(/_/g, " ");

export const NOTES = [
  "Documento generado electrónicamente; no requiere firma. La póliza será emitida por la aseguradora conforme a sus",
  "condiciones generales y particulares. Ante cualquier consulta comunícate con tu asesor; este documento se envía desde",
  "una dirección automática, por favor no respondas al mensaje.",
];

let logoBytes: Promise<Buffer> | null = null;
export const loadLogo = () => (logoBytes ??= readFile(path.join(process.cwd(), "public/images/logo-kuantiq.png")));

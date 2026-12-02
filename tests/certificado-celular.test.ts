/*
 * Certificado de Asistencia Celular (ER, reglas 17 y 20) sin base de datos:
 * una página con 11 y 12 coberturas, y página 2 cuando los textos no caben.
 *
 * Ejecutar: npx tsx --tsconfig tests/tsconfig.json tests/certificado-celular.test.ts [carpeta para guardar los PDF]
 */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import type { CertificateData } from "@/lib/certificates/data";
import { renderCertificatePdf } from "@/lib/certificates/pdf";

const CONDITIONS: [string, string | null][] = [
  ["Robo del equipo", "Desde el inicio de vigencia, sin carencia"],
  ["Rotura de pantalla", "Reparación con display incluido"],
  ["Daños por líquidos", "Diagnóstico y reparación"],
  ["Daños por arena", "Limpieza y reparación de componentes"],
  ["Caídas e impactos", "Reparación de daños parciales"],
  ["Abrasión", "Reparación de daños estéticos o funcionales, según evaluación"],
  ["Piezas defectuosas", "Sustitución de componentes"],
  ["Bloqueo de patrón", "Asistencia técnica para recuperación de acceso"],
  ["Garantía de fábrica", "Gestión, seguimiento y coordinación"],
  ["Daño total irreparable", "Reposición del dispositivo"],
  ["Robo", "Reposición por equipo equivalente o indemnización"],
  ["Desgravamen", null],
];
const base = (product: string, count: number, monthly: number): CertificateData => ({
  quoteId: "muestra", number: "KX-2026-000123", issuedAt: new Date("2026-12-02T15:00:00Z"), insurer: "Aseguradora de muestra", product, channel: "CANAL DE MUESTRA",
  client: { name: "Nombre Apellido de Muestra", identification: "1700000000", email: "cliente@correo.com", phone: "0991234567", city: "Quito" },
  vehicle: { kind: "CELULAR", imei: "356789012345678", brand: "Samsung", model: "Galaxy S24", year: null, color: "Negro", plate: null, use: "", status: "NUEVO", insuredValue: 800 },
  term: { years: 1, start: "2026-12-02", end: "2027-12-01", installments: 12 },
  coverages: CONDITIONS.slice(0, count).map(([name, condition]) => ({ name, condition, value: null })),
  monthlyPayment: monthly, totalTerm: monthly * 12,
});

async function main() {
  const out = process.argv[2];
  const render = async (file: string, data: CertificateData, pages: number, preview = false) => {
    const pdf = await renderCertificatePdf(data, { preview });
    assert.equal((await PDFDocument.load(pdf)).getPageCount(), pages, file);
    if (out) writeFileSync(path.join(out, file), pdf);
    console.log(`  ✓ ${file}: ${pages} ${pages === 1 ? "página" : "páginas"}`);
  };
  const p2 = base("Cobertura Cerrada + Desgravamen", 12, 8.04);
  await render("producto-1-cobertura-cerrada.pdf", base("Cobertura Cerrada", 11, 5.17), 1);
  await render("producto-2-con-desgravamen.pdf", p2, 1);
  await render("producto-2-vista-previa.pdf", p2, 1, true);
  const long = "Reparación de daños estéticos o funcionales del equipo, según evaluación del centro técnico autorizado y con los límites de la póliza";
  await render("textos-largos-dos-paginas.pdf", { ...p2, coverages: [...p2.coverages, ...p2.coverages].map((c) => ({ ...c, condition: long })), vehicle: { ...p2.vehicle, model: "Galaxy 📱 S24" } }, 2);
  await render("sin-coberturas.pdf", { ...p2, coverages: [] }, 1);
}

main().catch((error) => { console.error(error); process.exit(1); });

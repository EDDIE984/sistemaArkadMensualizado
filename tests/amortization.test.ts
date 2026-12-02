/*
 * Cálculo mensual (ER §8.2) sin base de datos: el caso vehicular de referencia
 * no cambia y Asistencia Celular (regla 20) usa su tasa única.
 *
 * Ejecutar: npx tsx --tsconfig tests/tsconfig.json tests/amortization.test.ts
 */
import assert from "node:assert/strict";
import { buildAmortization } from "@/lib/quotes/amortization";
import { assetErrors, assetSchema, normalizeImei } from "@/lib/quotes/branch";

const charges = { banksPct: 0.035, farmerPct: 0.005, issuance: 0.5, vatPct: 0.15 };
const near = (actual: number, expected: number, tolerance = 0.005) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} no es ≈ ${expected}`);
let passed = 0;
const step = (name: string, fn: () => void) => { fn(); passed++; console.log(`  ✓ ${name}`); };

step("vehículo de referencia: cuota 101,768 y nivelación final 0", () => {
  // Seed del caso de prueba: usado, depreciación 15 % el primer año y 18 % desde el segundo.
  const { rows, fixedPayment } = buildAmortization({
    insuredValue: 40000, years: 4, annualRate: (y) => (y === 1 ? 0.32 / 9 : 0.0352),
    firstDepreciation: 0.15, laterDepreciation: 0.18, commissionPct: 0.1, charges,
  });
  assert.equal(rows.length, 48);
  near(rows[0].total, 142.323148, 0.00001);
  near(rows[12].insuredValue, 34000, 0.00001);
  near(rows[13].total, 118.066851, 0.00001);
  near(fixedPayment, 101.768041, 0.00001);
  near(rows[47].leveling, 0, 0.0001);
  near(rows[0].commission, rows[0].netPremium * 0.1, 1e-9);
});

const phone = (rate: number, years = 1, first = 0, later = 0) => buildAmortization({
  insuredValue: 800, years, annualRate: () => rate * 12, firstDepreciation: first, laterDepreciation: later, commissionPct: 0, charges,
});

step("celular $800, 1 año, sin depreciación: $5,17 y $8,04", () => {
  near(phone(0.0048).fixedPayment, 5.17);
  near(phone(0.0078).fixedPayment, 8.04);
  near(phone(0.0048).rows[0].netPremium, 3.84, 1e-9);
});

step("celular a 2 años: el mes 13 parte del valor depreciado con la misma tasa", () => {
  const { rows } = phone(0.0048, 2, 0.2, 0.1);
  near(rows[12].insuredValue, 640, 1e-9);
  near(rows[12].netPremium, 640 * 0.0048, 1e-9);
  near(rows[13].insuredValue, 640 - (640 * 0.1) / 12, 1e-9);
});

const raw = { vehicleTypeId: "", brand: "Samsung", model: "Galaxy S24", year: undefined, color: "Negro", insuredValue: "800", vehicleStatus: "NUEVO", use: undefined, plate: "" };
const errors = (data: Record<string, unknown>) => assetErrors(assetSchema.parse(data)).map(([field]) => field);

step("celular: exige IMEI de 15 dígitos y no pide tipo, año ni uso", () => {
  assert.deepEqual(errors({ ...raw, assetKind: "CELULAR", imei: "356789-01-234567-8" }), []);
  assert.deepEqual(errors({ ...raw, assetKind: "CELULAR", imei: "" }), ["imei"]);
  assert.deepEqual(errors({ ...raw, assetKind: "CELULAR", imei: "35678901234567" }), ["imei"]);
  assert.deepEqual(errors({ ...raw, assetKind: "CELULAR", imei: "356789012345678", color: "" }), ["color"]);
  assert.equal(normalizeImei("356789-01 234567-8"), "356789012345678");
});

step("vehículo: exige tipo, año y uso, y no pide IMEI", () => {
  assert.deepEqual(errors({ ...raw, assetKind: "VEHICULO" }), ["vehicleTypeId", "year", "use"]);
  assert.deepEqual(errors({ ...raw, assetKind: "VEHICULO", vehicleTypeId: "8b3c3f0e-9a52-4f0e-8d1b-0d7c6f0f9a11", year: "2022", use: "PARTICULAR" }), []);
});

console.log(`${passed} pruebas correctas`);

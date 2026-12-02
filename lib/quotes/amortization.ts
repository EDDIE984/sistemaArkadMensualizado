/** Cargos e impuestos mensuales del producto (`PARAMETRO_MODELO_MENSUAL`). */
export type MonthlyCharges = { banksPct: number; farmerPct: number; issuance: number; vatPct: number };

export type AmortizationInput = {
  insuredValue: number;
  years: number;
  /** Tasa anual de cada año de vigencia (1..años). */
  annualRate: (year: number) => number;
  firstDepreciation: number;
  laterDepreciation: number;
  commissionPct: number;
  charges: MonthlyCharges;
};

export type AmortizationRow = {
  insuredValue: number; netPremium: number; commission: number; banks: number; farmerInsurance: number;
  issuance: number; subtotal: number; vat: number; total: number; difference: number; leveling: number;
};

/** Cronograma mensual (ER §8.2), común a todos los ramos: solo cambia de dónde sale la tasa. */
export function buildAmortization(input: AmortizationInput): { rows: AmortizationRow[]; fixedPayment: number } {
  const { charges } = input;
  const months: Omit<AmortizationRow, "difference" | "leveling">[] = [];
  let yearStartValue = input.insuredValue;
  for (let year = 1; year <= input.years; year += 1) {
    const annualRate = input.annualRate(year);
    const depreciationRate = year === 1 ? input.firstDepreciation : input.laterDepreciation;
    const monthlyDepreciation = yearStartValue * depreciationRate / 12;
    for (let month = 0; month < 12; month += 1) {
      const insuredValue = yearStartValue - monthlyDepreciation * month;
      const netPremium = insuredValue * annualRate / 12;
      const commission = netPremium * input.commissionPct;
      const banks = netPremium * charges.banksPct;
      const farmerInsurance = netPremium * charges.farmerPct;
      const issuance = charges.issuance;
      const subtotal = netPremium + banks + farmerInsurance + issuance;
      const vat = subtotal * charges.vatPct;
      months.push({ insuredValue, netPremium, commission, banks, farmerInsurance, issuance, subtotal, vat, total: subtotal + vat });
    }
    yearStartValue -= yearStartValue * depreciationRate;
  }
  const fixedPayment = months.reduce((sum, row) => sum + row.total, 0) / months.length;
  let leveling = 0;
  const rows = months.map((row) => {
    const difference = fixedPayment - row.total;
    leveling += difference;
    return { ...row, difference, leveling };
  });
  return { rows, fixedPayment };
}

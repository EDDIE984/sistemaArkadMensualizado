import "server-only";

import { degrees, PDFDocument, StandardFonts, type PDFFont } from "pdf-lib";
import type { CertificateData } from "@/lib/certificates/data";
import { day, H, LINE, loadLogo, M, money, MUTED, NAVY, NOTES, SUBTLE, SURFACE, TEAL, TEAL_SOFT, TEAL_TEXT, title, today, W, WHITE } from "@/lib/certificates/pdf-theme";

const FULL = W - 2 * M;
const FOOTER_TOP = M + 44;
const NAME_W = 158;
const PAY_H = 54;

/** Las fuentes estándar del PDF no admiten todos los caracteres (marca, modelo y condición son texto libre). */
const safe = (s: string) => s.replace(/[^\x20-\x7E -ÿ–—‘’“”•…€™]/g, "?");

/** Certificado de Asistencia Celular (ER, regla 20): equipo con IMEI y coberturas con su condición. */
export async function renderPhoneCertificatePdf(data: CertificateData, opts: { preview?: boolean } = {}) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Certificado de asistencia celular ${data.number}`);
  doc.setAuthor("Kuantiq");
  doc.setSubject(`${data.product} · ${data.insurer}`);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await doc.embedPng(await loadLogo());
  let page = doc.addPage([W, H]);

  const text = (s: string, x: number, y: number, size: number, font: PDFFont, color = NAVY) => page.drawText(safe(s), { x, y, size, font, color });
  const right = (s: string, x: number, y: number, size: number, font: PDFFont, color = NAVY) => text(s, x - font.widthOfTextAtSize(safe(s), size), y, size, font, color);
  const fit = (raw: string, font: PDFFont, size: number, max: number) => {
    const s = safe(raw);
    if (font.widthOfTextAtSize(s, size) <= max) return s;
    let out = s;
    while (out.length > 1 && font.widthOfTextAtSize(out + "…", size) > max) out = out.slice(0, -1);
    return out + "…";
  };
  const wrap = (raw: string, font: PDFFont, size: number, max: number) => {
    const lines: string[] = [];
    let line = "";
    for (const word of safe(raw).split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(next, size) > max) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
    return lines.map((l) => fit(l, font, size, max));
  };
  const box = (top: number, h: number, heading: string, x = M, w = FULL) => {
    page.drawRectangle({ x, y: top - h, width: w, height: h, color: WHITE, borderColor: LINE, borderWidth: 1 });
    page.drawRectangle({ x, y: top - 22, width: w, height: 22, color: SURFACE });
    page.drawRectangle({ x, y: top - 22, width: 3, height: 22, color: TEAL });
    text(heading, x + 12, top - 15, 8, bold);
  };
  const footer = () => {
    NOTES.forEach((n, i) => text(n, M, M + 30 - i * 11, 7.5, regular, SUBTLE));
    page.drawLine({ start: { x: M, y: FOOTER_TOP }, end: { x: W - M, y: FOOTER_TOP }, thickness: 0.6, color: LINE });
    right("Kuantiq · Tecnología confiable", W - M, M - 6, 7.5, bold, TEAL_TEXT);
    text(opts.preview ? "Vista previa" : `Nº ${data.number}`, M, M - 6, 7.5, regular, SUBTLE);
    if (opts.preview) page.drawText("VISTA PREVIA", { x: 120, y: 300, size: 72, font: bold, color: TEAL, opacity: 0.08, rotate: degrees(35) });
  };
  const nextPage = () => {
    footer();
    page = doc.addPage([W, H]);
    text("CERTIFICADO DE ASISTENCIA CELULAR", M, H - M - 8, 8, bold, TEAL_TEXT);
    right(opts.preview ? "Vista previa" : `Nº ${data.number}`, W - M, H - M - 8, 9, bold);
    page.drawRectangle({ x: M, y: H - M - 18, width: FULL, height: 2, color: TEAL });
    return H - M - 34;
  };

  // ── Encabezado ──
  const logoH = 40;
  page.drawImage(logo, { x: M, y: H - M - logoH, width: (logo.width / logo.height) * logoH, height: logoH });
  right("CERTIFICADO DE ASISTENCIA CELULAR", W - M, H - M - 8, 8, bold, TEAL_TEXT);
  right(opts.preview ? "Nº se asigna al enviar" : `Nº ${data.number}`, W - M, H - M - 27, 15, bold);
  right(`Emitido el ${today(data.issuedAt)}`, W - M, H - M - 41, 9, regular, MUTED);
  let y = H - M - logoH - 18;
  page.drawRectangle({ x: M, y, width: FULL, height: 2.5, color: TEAL });
  y -= 22;
  const intro = `Certificamos que el equipo celular descrito a continuación cuenta con las coberturas indicadas, contratadas con ${data.insurer} mediante el producto ${data.product}.`;
  for (const line of wrap(intro, regular, 9.5, FULL)) { text(line, M, y, 9.5, regular, MUTED); y -= 13; }
  y -= 5;

  // ── Bloques de datos (dos columnas) ──
  const colW = (FULL - 14) / 2;
  const section = (heading: string, x: number, top: number, rows: [string, string][]) => {
    const h = 28 + rows.length * 23;
    box(top, h, heading.toUpperCase(), x, colW);
    rows.forEach(([k, v], i) => {
      const ry = top - 33 - i * 23;
      text(k.toUpperCase(), x + 12, ry, 6.5, bold, SUBTLE);
      text(fit(v || "—", regular, 9.5, colW - 24), x + 12, ry - 10.5, 9.5, regular);
    });
    return h;
  };
  const h1 = section("Datos del asegurado", M, y, [
    ["Asegurado", data.client.name], ["Cédula / RUC", data.client.identification], ["Correo", data.client.email],
    ["Teléfono", data.client.phone], ["Ciudad", data.client.city],
  ]);
  section("Datos del equipo", M + colW + 14, y, [
    ["Equipo", `${data.vehicle.brand} ${data.vehicle.model}`], ["IMEI", data.vehicle.imei ?? ""], ["Color", title(data.vehicle.color)],
    ["Estado", title(data.vehicle.status)], ["Valor asegurado", money(data.vehicle.insuredValue)],
  ]);
  y -= h1 + 10;
  const h2 = section("Producto", M, y, [
    ["Aseguradora", data.insurer], ["Producto", data.product], ["Canal", data.channel ? title(data.channel) : "—"],
  ]);
  section("Vigencia", M + colW + 14, y, [
    ["Inicio de vigencia", day(data.term.start)], ["Fin de vigencia", day(data.term.end)],
    ["Plazo", `${data.term.years} ${data.term.years === 1 ? "año" : "años"} · ${data.term.installments} cuotas`],
  ]);
  y -= h2 + 10;

  // ── Coberturas y condiciones ── (continúa en otra página antes que invadir el pie)
  const rows = data.coverages.map((c) => {
    const name = wrap(c.name, bold, 9, NAME_W - 22);
    const condition = wrap(c.condition ?? "Incluida", regular, 9, FULL - NAME_W - 24);
    return { name, condition, h: 17 + (Math.max(name.length, condition.length) - 1) * 11 };
  });
  for (let i = 0; i < rows.length || i === 0; ) {
    const bottom = FOOTER_TOP + 10;
    let h = 28;
    let last = i;
    while (last < rows.length && y - h - rows[last].h >= bottom) h += rows[last++].h;
    if (last === i && rows.length) { y = nextPage(); continue; }
    box(y, h, i === 0 ? "COBERTURAS" : "COBERTURAS (CONTINUACIÓN)");
    text("CONDICIÓN", M + NAME_W, y - 15, 7, bold, SUBTLE);
    let ry = y - 35;
    for (; i < last; i++) {
      const row = rows[i];
      if (ry < y - 35) page.drawLine({ start: { x: M + 12, y: ry + 12 }, end: { x: M + FULL - 12, y: ry + 12 }, thickness: 0.6, color: LINE });
      page.drawCircle({ x: M + 16, y: ry + 3, size: 2, color: TEAL });
      row.name.forEach((l, n) => text(l, M + 24, ry - n * 11, 9, bold));
      row.condition.forEach((l, n) => text(l, M + NAME_W, ry - n * 11, 9, regular));
      ry -= row.h;
    }
    y -= h + 10;
    if (!rows.length) break;
    if (i < rows.length) y = nextPage();
  }

  // ── Resumen de pago ──
  if (y - PAY_H < FOOTER_TOP + 6) y = nextPage();
  page.drawRectangle({ x: M, y: y - PAY_H, width: FULL, height: PAY_H, color: TEAL_SOFT, borderColor: TEAL, borderWidth: 1 });
  text("CUOTA MENSUAL", M + 16, y - 17, 7.5, bold, TEAL_TEXT);
  text(money(data.monthlyPayment), M + 16, y - 40, 20, bold);
  const tx = M + FULL - 16;
  right("TOTAL DE LA VIGENCIA", tx, y - 17, 7.5, bold, TEAL_TEXT);
  right(money(data.totalTerm), tx, y - 34, 14, bold);
  right(`${data.term.installments} cuotas mensuales`, tx, y - 46, 8.5, regular, MUTED);

  footer();
  return doc.save();
}

// Los formularios de ingreso no societario y de descarte, como paneles del camino
// elegido (spec 2026-11-29-bandeja-de-que-es). Se prueba el marcado renderizado.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Las actions tocan Prisma y Auth.js al importarse: acá sólo importa el marcado.
vi.mock("@/app/admin/tesoreria/sin-conciliar/[id]/actions", () => ({
  dismissUnmatchedAction: vi.fn(),
  registerAsOtherIncomeAction: vi.fn(),
}));

import { DismissForm, OtherIncomeForm } from "@/app/admin/tesoreria/sin-conciliar/[id]/resolve-form";
import { VOIDED_INCOME_NOTICE } from "@/lib/admin/unmatched-resolve";
import { INCOME_CONCEPT_SUGGESTIONS } from "@/lib/treasury/labels";

const income = (voidedIncomeId: number | null = null) =>
  renderToStaticMarkup(
    createElement(OtherIncomeForm, { rowId: 7, amount: 20000, paidAt: "07/10/2026", voidedIncomeId }),
  );
const dismiss = (offerIncome: boolean) =>
  renderToStaticMarkup(createElement(DismissForm, { rowId: 7, offerIncome }));

describe("INCOME_CONCEPT_SUGGESTIONS", () => {
  it("son los siete conceptos rápidos, en orden", () => {
    expect(INCOME_CONCEPT_SUGGESTIONS).toEqual([
      "Alquiler del salón",
      "Alquiler de stand",
      "Taller, evento o actividad",
      "Rifa o bono contribución",
      "Buffet o cantina",
      "Donación",
      "Subsidio",
    ]);
  });
});

describe("OtherIncomeForm", () => {
  it("sin registro anulado: panel con botones rápidos y los campos de siempre", () => {
    const html = income();
    expect(html).toContain("Registrar como ingreso no societario");
    for (const s of INCOME_CONCEPT_SUGGESTIONS) {
      expect(html).toMatch(new RegExp(`<button[^>]*type="button"[^>]*aria-pressed="false"[^>]*>${s}</button>`));
    }
    expect(html).toContain('aria-label="Conceptos frecuentes"');
    expect(html).toContain('name="concept"');
    expect(html).toContain('name="note"');
    expect(html).toContain('name="rowId"');
    expect(html).toContain("$ 20.000,00");
    expect(html).toContain("07/10/2026");
    expect(html).toContain("Registrar el ingreso");
    expect(html).not.toContain("<details");
    expect(html).not.toContain("<datalist");
  });

  it("la etiqueta Concepto va ARRIBA de los atajos y apunta al input", () => {
    const html = income();
    const label = html.indexOf(">Concepto</label>");
    const group = html.indexOf('aria-label="Conceptos frecuentes"');
    const input = html.indexOf('name="concept"');
    expect(label).toBeGreaterThan(-1);
    expect(label).toBeLessThan(group);
    expect(group).toBeLessThan(input);
    expect(html).toContain('for="income-concept"');
    expect(html).toContain('id="income-concept"');
    // La etiqueta no se repite para el lector de pantalla.
    expect(html.match(/>Concepto<\/label>/g)).toHaveLength(1);
  });

  it("con un ingreso anulado: sólo el aviso y el enlace, sin formulario", () => {
    const html = income(41);
    expect(html).toContain(VOIDED_INCOME_NOTICE);
    expect(html).toContain("?ingreso=41");
    expect(html).toContain("Ver ese ingreso");
    expect(html).not.toContain('name="concept"');
    expect(html).not.toContain("<form");
  });
});

describe("DismissForm", () => {
  it("ofreciendo el ingreso: panel con motivo y enlace al camino de ingreso", () => {
    const html = dismiss(true);
    expect(html).toContain("Descartar este cobro");
    expect(html).toContain('name="reason"');
    expect(html).toContain('name="rowId"');
    expect(html).toContain('href="/admin/tesoreria/sin-conciliar/7?es=ingreso"');
    expect(html).toContain("registrala como ingreso no societario");
    expect(html).not.toContain("<details");
    expect(html).not.toContain("arriba");
  });

  it("sin ofrecerlo (vista Reembolsado): no hay enlace al ingreso", () => {
    const html = dismiss(false);
    expect(html).toContain("Descartar este cobro");
    expect(html).not.toContain("?es=ingreso");
    expect(html).not.toContain("registrala");
  });
});

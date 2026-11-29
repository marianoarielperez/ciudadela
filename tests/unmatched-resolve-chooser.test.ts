// Tarjetas de "¿De qué es este cobro?" y la línea de la salida elegida
// (spec 2026-11-29-bandeja-de-que-es, §6.3 y §6.4). Se prueba el marcado
// renderizado y, de fuente, la regla de atenuación (nunca `opacity` sobre texto).
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ResolveChooser, ResolveChosenLine } from "@/app/admin/tesoreria/sin-conciliar/[id]/resolve-chooser";
import { VOIDED_INCOME_NOTICE } from "@/lib/admin/unmatched-resolve";
import { MAX_SPLIT_PARTS } from "@/lib/treasury/split-group";

type Props = Parameters<typeof ResolveChooser>[0];
const BASE: Props = { rowId: 7, payerMatches: 0, unlinkedSubscription: false, voidedIncomeId: null };
const render = (over: Partial<Props> = {}) =>
  renderToStaticMarkup(createElement(ResolveChooser, { ...BASE, ...over }));

describe("ResolveChooser", () => {
  it("caso base: pregunta, tres salidas, sin pista ni aviso", () => {
    const html = render();
    expect(html).toContain("¿De qué es este cobro?");
    expect(html).toContain("Hasta que confirmes, no se registra nada.");
    expect(html).toContain('href="/admin/tesoreria/sin-conciliar/7?es=socios"');
    expect(html).toContain('href="/admin/tesoreria/sin-conciliar/7?es=ingreso"');
    expect(html).toContain('href="/admin/tesoreria/sin-conciliar/7?es=descartar"');
    expect(html).toContain("Descartar este cobro");
    expect(html).toContain("Emite un recibo por socio");
    expect(html).toContain("Va a Otros ingresos, sin recibo");
    expect(html).not.toContain("email del pagador");
    expect(html).not.toContain("Suscripciones");
  });

  it("pista de email del pagador, en singular y en plural", () => {
    expect(render({ payerMatches: 1 })).toContain("1 socio tiene cargado el email del pagador.");
    expect(render({ payerMatches: 2 })).toContain("2 socios tienen cargado el email del pagador.");
  });

  it("suscripción sin vincular: aviso con enlace a Suscripciones", () => {
    const html = render({ unlinkedSubscription: true });
    expect(html).toContain('href="/admin/tesoreria/suscripciones"');
    expect(html).toContain("vincularla en Suscripciones");
  });

  it("ingreso anulado: la tarjeta no es enlace y explica por qué", () => {
    const html = render({ voidedIncomeId: 41 });
    expect(html).not.toContain("?es=ingreso");
    expect(html).toContain(VOIDED_INCOME_NOTICE);
    expect(html).toContain('href="/admin/tesoreria/otros-ingresos?ingreso=41"');
    expect(html).toContain("Ver ese ingreso");
    // Sin "Elegir" en esa tarjeta: queda sólo el de socios.
    expect(html.match(/Elegir/g)).toHaveLength(1);
  });

  it("dice el tope del reparto desde la constante", () => {
    expect(render()).toContain(`hasta ${MAX_SPLIT_PARTS} socios`);
    expect(MAX_SPLIT_PARTS).toBe(5);
  });

  it("el archivo no atenúa con opacity (sólo por superficie y control)", () => {
    const src = readFileSync("src/app/admin/tesoreria/sin-conciliar/[id]/resolve-chooser.tsx", "utf8");
    expect(src).not.toContain("opacity-");
  });
});

describe("ResolveChosenLine", () => {
  it("nombra la salida y ofrece cambiarla", () => {
    const html = renderToStaticMarkup(createElement(ResolveChosenLine, { rowId: 7, path: "ingreso" }));
    expect(html).toContain("Este cobro es:");
    expect(html).toContain("Ingreso no societario");
    expect(html).toContain('href="/admin/tesoreria/sin-conciliar/7"');
    expect(html).toContain("Cambiar");
  });

  it("titula la columna con un h2 que no incluye el enlace Cambiar", () => {
    const html = renderToStaticMarkup(createElement(ResolveChosenLine, { rowId: 7, path: "ingreso" }));
    const h2 = html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
    expect(h2).not.toBeNull();
    expect(h2![1]).toContain("Este cobro es:");
    expect(h2![1]).toContain("Ingreso no societario");
    expect(h2![1]).not.toContain("Cambiar");
  });
});

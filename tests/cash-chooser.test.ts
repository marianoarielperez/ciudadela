// "¿Qué vas a cobrar?" en la pestaña Efectivo (spec
// 2026-11-30-efectivo-que-vas-a-cobrar, §6.5 y §6.6). Se prueba el marcado
// renderizado de la pregunta y de la línea del camino elegido, y de FUENTE lo que
// la función pura `cashDeskView` no cubre: que la página la use, que buscar no
// vuelva a la pregunta, y que los enlaces que llevan al buscador digan `?es=socio`.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CashChooser, CashChosenLine } from "@/app/admin/tesoreria/efectivo/cash-chooser";
import { CASH_PATH_LABELS } from "@/lib/admin/cash-desk";

describe("CashChooser", () => {
  const html = renderToStaticMarkup(createElement(CashChooser));

  it("pregunta en un h2 y avisa que elegir no registra nada", () => {
    expect(html).toMatch(/<h2[^>]*>¿Qué vas a cobrar\?<\/h2>/);
    expect(html).toContain("Elegí una opción para seguir. Hasta que confirmes, no se registra nada.");
  });

  it("dos tarjetas que navegan a cada salida", () => {
    expect(html).toContain('href="/admin/tesoreria/efectivo?es=socio"');
    expect(html).toContain('href="/admin/tesoreria/efectivo?es=ingreso"');
    expect(html).toMatch(new RegExp(`<h3[^>]*>${CASH_PATH_LABELS.socio}</h3>`));
    expect(html).toMatch(new RegExp(`<h3[^>]*>${CASH_PATH_LABELS.ingreso}</h3>`));
    expect(html.match(/Elegir/g)).toHaveLength(2);
  });

  it("cada tarjeta dice qué cubre y qué pasa al elegirla", () => {
    expect(html).toContain("Cuotas sociales, un aporte voluntario o extraordinario.");
    expect(html).toContain("Emite recibo");
    expect(html).toContain(
      "Alquiler del salón, un evento, una rifa, una donación: plata de la asociación que no es de ningún socio.",
    );
    expect(html).toContain("Va a Otros ingresos, sin recibo");
  });

  it("es navegación, no un interruptor, y el mostrador no tiene descartar", () => {
    expect(html).not.toContain("aria-pressed");
    expect(html).not.toContain("Descartar");
  });

  it("el archivo no atenúa con opacity", () => {
    const src = readFileSync("src/app/admin/tesoreria/efectivo/cash-chooser.tsx", "utf8");
    expect(src).not.toContain("opacity-");
  });
});

describe("CashChosenLine", () => {
  const line = (path: "socio" | "ingreso") =>
    renderToStaticMarkup(createElement(CashChosenLine, { path }));

  it.each(["socio", "ingreso"] as const)("titula con un h2 sin el Cambiar (%s)", (path) => {
    const h2 = line(path).match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
    expect(h2).not.toBeNull();
    expect(h2![1]).toContain("Estás cobrando:");
    expect(h2![1]).toContain(CASH_PATH_LABELS[path]);
    expect(h2![1]).not.toContain("Cambiar");
  });

  it("Cambiar vuelve a la pregunta (la base pelada)", () => {
    expect(line("ingreso")).toMatch(/<a[^>]*href="\/admin\/tesoreria\/efectivo"[^>]*>Cambiar<\/a>/);
  });
});

describe("la página de Efectivo arma las cuatro vistas", () => {
  const src = readFileSync("src/app/admin/tesoreria/efectivo/page.tsx", "utf8");

  it("decide la vista con cashDeskView", () => {
    expect(src).toContain("cashDeskView(");
  });

  it("buscar no vuelve a la pregunta: el formulario GET lleva es=socio", () => {
    // Adentro del formulario, no en cualquier lado de la página: un oculto suelto
    // no viaja con el GET.
    const start = src.indexOf('method="get"');
    expect(start).toBeGreaterThan(-1);
    const end = src.indexOf("</form>", start);
    expect(end).toBeGreaterThan(start);
    const form = src.slice(start, end);
    expect(form).toMatch(/<input\b[^>]*\btype="hidden"[^>]*>/);
    const hidden = form.match(/<input\b[^>]*\btype="hidden"[^>]*>/)![0];
    expect(hidden).toContain('name="es"');
    expect(hidden).toContain('value="socio"');
  });

  it("Elegir otro socio vuelve al buscador, no a la pregunta", () => {
    expect(src).toMatch(
      /href=\{cashHref\(\{ es: "socio" \}\)\}>Elegir otro socio<|href="\/admin\/tesoreria\/efectivo\?es=socio">Elegir otro socio</,
    );
  });

  it("la salida del pie se fue: la pregunta y Cambiar la reemplazan", () => {
    expect(src).not.toContain("¿Cobraste algo que no es de un socio");
  });

  it("el ingreso no societario usa el formulario de Otros ingresos con la fecha de hoy", () => {
    expect(src).toContain('from "../otros-ingresos/income-forms"');
    expect(src).toMatch(/<CardTitle as="h3">Registrar un ingreso no societario<\/CardTitle>/);
    const tag = src.match(/<RegisterIncomeForm\b[^>]*\/>/);
    expect(tag).not.toBeNull();
    expect(tag![0]).toMatch(/\btoday=\{isoCivilDay\(\)\}/);
    expect(tag![0]).toMatch(/\sautoFocus(?=[\s/])/);
    expect(src).toContain(
      "Al registrarlo vas a Otros ingresos, donde queda en el ejercicio de la fecha que cargaste.",
    );
  });
});

describe("los enlaces que llevan al buscador dicen ?es=socio", () => {
  it.each([
    ["recibos", "src/app/admin/tesoreria/recibos/page.tsx"],
    ["otros-ingresos", "src/app/admin/tesoreria/otros-ingresos/page.tsx"],
  ])("%s", (_name, file) => {
    const src = readFileSync(file, "utf8");
    expect(src).toContain('href="/admin/tesoreria/efectivo?es=socio"');
    expect(src).not.toMatch(/href="\/admin\/tesoreria\/efectivo"/);
  });
});

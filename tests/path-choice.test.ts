// Tarjetas compartidas de "elegí un camino" (spec 2026-11-30-efectivo-que-vas-a-cobrar,
// §6.2): las usan la bandeja ("¿De qué es este cobro?") y el mostrador de Efectivo
// ("¿Qué vas a cobrar?"). Se prueba el marcado renderizado y, de fuente, la regla de
// atenuación (nunca `opacity` sobre texto).
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Building2, User } from "lucide-react";
import { describe, expect, it } from "vitest";

import { PathChoiceCard, PathChoiceCardDisabled, PathChosenLine } from "@/components/admin/path-choice";

const card = (children?: string) =>
  renderToStaticMarkup(
    createElement(
      PathChoiceCard,
      {
        href: "/admin/tesoreria/efectivo?es=socio",
        icon: User,
        title: "De un socio",
        description: "Cuotas sociales, un aporte voluntario o extraordinario.",
        foot: "Emite recibo",
      },
      children,
    ),
  );

describe("PathChoiceCard", () => {
  it("es un enlace entero con el título en un h3, la descripción, el pie y Elegir", () => {
    const html = card();
    expect(html.startsWith('<a ')).toBe(true);
    expect(html).toContain('href="/admin/tesoreria/efectivo?es=socio"');
    expect(html).toMatch(/<h3[^>]*>De un socio<\/h3>/);
    expect(html).toContain("Cuotas sociales, un aporte voluntario o extraordinario.");
    expect(html).toContain("Emite recibo");
    expect(html).toContain("Elegir");
    expect(html).toContain("min-h-11");
    expect(html).toContain("focus-visible:ring-2");
  });

  it("el nombre accesible sale del contenido: sin aria-label", () => {
    expect(card()).not.toContain("aria-label");
  });

  it("el ícono va decorativo", () => {
    expect(card()).toMatch(/<span[^>]*aria-hidden="true"[^>]*><svg/);
  });

  it("el contenido extra va entre la descripción y el pie", () => {
    const html = card("Pista del email");
    const description = html.indexOf("Cuotas sociales");
    const extra = html.indexOf("Pista del email");
    const foot = html.indexOf("Emite recibo");
    expect(description).toBeGreaterThan(-1);
    expect(extra).toBeGreaterThan(description);
    expect(foot).toBeGreaterThan(extra);
  });
});

describe("PathChoiceCardDisabled", () => {
  const html = renderToStaticMarkup(
    createElement(PathChoiceCardDisabled, {
      icon: Building2,
      title: "Ingreso no societario",
      description: "No se puede elegir por ahora.",
      foot: "Motivo al pie",
    }),
  );

  it("no es enlace y no ofrece Elegir", () => {
    expect(html).not.toContain("<a");
    expect(html).not.toContain("Elegir");
  });

  it("dice el título, el motivo y el pie, atenuada por la superficie", () => {
    expect(html).toMatch(/<h3[^>]*>Ingreso no societario<\/h3>/);
    expect(html).toContain("No se puede elegir por ahora.");
    // La superficie: borde punteado y fondo apagado en la tarjeta misma.
    expect(html).toMatch(/^<div class="[^"]*\bborder-dashed\b[^"]*\bbg-muted\/40(?=[\s"])/);
  });

  it("el ícono va a medias en su caja, nunca el texto", () => {
    expect(html).toMatch(/<span class="[^"]*\btext-primary\/50(?=[\s"])[^"]*" aria-hidden="true"><svg/);
  });

  it("el pie va dentro del párrafo con el filete de arriba", () => {
    expect(html).toMatch(/<p class="[^"]*\bborder-t\b[^"]*">Motivo al pie<\/p>/);
  });
});

describe("PathChosenLine", () => {
  const html = renderToStaticMarkup(
    createElement(PathChosenLine, {
      lead: "Estás cobrando:",
      icon: User,
      label: "De un socio",
      changeHref: "/admin/tesoreria/efectivo",
    }),
  );

  it("titula con un h2 que nombra la salida y no incluye Cambiar", () => {
    const h2 = html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
    expect(h2).not.toBeNull();
    expect(h2![1]).toContain("Estás cobrando:");
    expect(h2![1]).toContain("De un socio");
    expect(h2![1]).not.toContain("Cambiar");
  });

  it("ofrece volver a la pregunta con Cambiar", () => {
    expect(html).toMatch(/<a[^>]*href="\/admin\/tesoreria\/efectivo"[^>]*>Cambiar<\/a>/);
  });
});

describe("path-choice.tsx (fuente)", () => {
  it("no atenúa con opacity (sólo por superficie y control)", () => {
    const src = readFileSync("src/components/admin/path-choice.tsx", "utf8");
    expect(src).not.toContain("opacity-");
  });
});

// El campo de concepto compartido de los ingresos no societarios (spec
// 2026-11-30-efectivo-que-vas-a-cobrar, §6.3 y §6.4): lo usan el panel de ingreso
// de la bandeja y `RegisterIncomeForm` (Otros ingresos, y desde la tarea 4 también
// Efectivo). Se prueba el marcado renderizado con un `field` fijo.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Las actions tocan Prisma y Auth.js al importarse: acá sólo importa el marcado.
vi.mock("@/app/admin/tesoreria/otros-ingresos/actions", () => ({
  editOtherIncomeAction: vi.fn(),
  registerOtherIncomeAction: vi.fn(),
  voidOtherIncomeAction: vi.fn(),
}));

import { RegisterIncomeForm } from "@/app/admin/tesoreria/otros-ingresos/income-forms";
import { IncomeConceptField } from "@/components/admin/income-concept-field";
import { INCOME_CONCEPT_HINT, INCOME_CONCEPT_SUGGESTIONS } from "@/lib/treasury/labels";

const render = (value: string) =>
  renderToStaticMarkup(
    createElement(IncomeConceptField, {
      field: { id: "prueba-concept", name: "concept", value, onChange: () => {} },
      onPick: () => {},
      inputClassName: "max-w-md",
      placeholder: "Alquiler del salón, rifa, evento…",
    }),
  );

/** Los botones en el orden en que aparecen, con su texto y su estado. */
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map(([, attrs, text]) => ({
    text,
    type: /type="([^"]*)"/.exec(attrs)?.[1],
    pressed: /aria-pressed="([^"]*)"/.exec(attrs)?.[1],
  }));

describe("IncomeConceptField", () => {
  it("los siete botones rápidos, type=button, en el orden de la constante", () => {
    const bs = buttons(render(""));
    expect(bs.map((b) => b.text)).toEqual(INCOME_CONCEPT_SUGGESTIONS);
    expect(bs.every((b) => b.type === "button")).toBe(true);
  });

  it("el grupo de atajos tiene nombre propio", () => {
    expect(render("")).toContain('<div role="group" aria-label="Conceptos frecuentes"');
  });

  it("la etiqueta va arriba de los atajos y apunta al input, que va debajo", () => {
    const html = render("");
    expect(html).toMatch(/<label[^>]*for="prueba-concept"[^>]*>Concepto<\/label>/);
    expect(html).toMatch(/<input[^>]*id="prueba-concept"[^>]*name="concept"/);
    const label = html.indexOf(">Concepto</label>");
    const group = html.indexOf('aria-label="Conceptos frecuentes"');
    const input = html.indexOf('name="concept"');
    expect(label).toBeLessThan(group);
    expect(group).toBeLessThan(input);
    // La etiqueta no se repite para el lector de pantalla.
    expect(html.match(/>Concepto<\/label>/g)).toHaveLength(1);
  });

  it("con el texto exacto de un atajo, sólo ese botón está pulsado", () => {
    const bs = buttons(render("Donación"));
    expect(bs.filter((b) => b.pressed === "true").map((b) => b.text)).toEqual(["Donación"]);
    expect(bs.filter((b) => b.pressed === "false")).toHaveLength(INCOME_CONCEPT_SUGGESTIONS.length - 1);
  });

  it("con un texto que sólo empieza como un atajo, ninguno está pulsado", () => {
    const bs = buttons(render("Donación extra"));
    expect(bs.every((b) => b.pressed === "false")).toBe(true);
  });

  it("un toque escribe el atajo y después le da el foco al campo", () => {
    // Sin DOM (el entorno es node): el componente no tiene hooks, así que se
    // llama como función y se aprietan los botones del árbol que devuelve.
    type El = { type: unknown; props: { children?: unknown; onClick?: () => void } };
    const hostButtons = (node: unknown): El[] => {
      if (Array.isArray(node)) return node.flatMap(hostButtons);
      if (!node || typeof node !== "object" || !("props" in node)) return [];
      const el = node as El;
      return [...(el.type === "button" ? [el] : []), ...hostButtons(el.props.children)];
    };
    const log: string[] = [];
    vi.stubGlobal("document", {
      getElementById: (id: string) => ({ focus: () => log.push(`focus:${id}`) }),
    });
    try {
      const tree = IncomeConceptField({
        field: { id: "prueba-concept", name: "concept", value: "", onChange: () => {} },
        onPick: (s) => log.push(`pick:${s}`),
      });
      const bs = hostButtons(tree);
      expect(bs).toHaveLength(INCOME_CONCEPT_SUGGESTIONS.length);
      bs[INCOME_CONCEPT_SUGGESTIONS.indexOf("Donación")].props.onClick?.();
      expect(log).toEqual(["pick:Donación", "focus:prueba-concept"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("el input lleva el valor, el ancho y el placeholder que recibe, y abajo el hint", () => {
    const html = render("Donación extra");
    expect(html).toMatch(/<input[^>]*class="[^"]*max-w-md"[^>]*placeholder="Alquiler del salón, rifa, evento…"[^>]*value="Donación extra"/);
    expect(html).toContain(INCOME_CONCEPT_HINT);
    expect(html.indexOf('name="concept"')).toBeLessThan(html.indexOf(INCOME_CONCEPT_HINT));
  });
});

describe("RegisterIncomeForm (Otros ingresos)", () => {
  const html = renderToStaticMarkup(createElement(RegisterIncomeForm, { today: "2026-11-30" }));

  it("usa los botones rápidos en lugar del desplegable de sugerencias", () => {
    expect(buttons(html).filter((b) => b.type === "button").map((b) => b.text)).toEqual(
      INCOME_CONCEPT_SUGGESTIONS,
    );
    expect(html).not.toContain("<datalist");
  });

  it("monto y fecha arriba, después el concepto y al final la nota, con los mismos name", () => {
    const at = (name: string) => html.indexOf(`name="${name}"`);
    for (const name of ["amount", "receivedAt", "concept", "note"]) expect(at(name)).toBeGreaterThan(-1);
    expect(at("amount")).toBeLessThan(at("receivedAt"));
    expect(at("receivedAt")).toBeLessThan(html.indexOf('aria-label="Conceptos frecuentes"'));
    expect(at("concept")).toBeLessThan(at("note"));
    expect(html).toContain("El día en que entró la plata, no el día en que se carga.");
  });

  it("el ejemplo del concepto no es el texto de un atajo", () => {
    // "Alquiler del salón" solo, en gris, hacía parecer lleno un campo vacío.
    expect(html).toMatch(/<input[^>]*placeholder="Alquiler del salón, rifa, evento…"[^>]*name="concept"/);
  });
});

describe("los dos formularios cablean el atajo al CONCEPTO (fuente)", () => {
  // El marcado no lo ve: un `onPick` que escribiera otro campo renderiza igual y
  // sólo se nota al tocar un botón. Se lee la fuente de cada llamador.
  it.each([
    "src/app/admin/tesoreria/otros-ingresos/income-forms.tsx",
    "src/app/admin/tesoreria/sin-conciliar/[id]/resolve-form.tsx",
  ])("%s", (path) => {
    const src = readFileSync(path, "utf8");
    expect(src).toContain('onPick={(s) => setValue("concept", s)}');
  });
});

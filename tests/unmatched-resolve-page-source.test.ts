// Prueba de FUENTE del detalle de una fila de la bandeja
// (spec 2026-11-29-bandeja-de-que-es, §6.1, §6.2 y §6.7). La página es un server
// component con Prisma: lo que la función pura `resolveView` no cubre —que la
// página la use, que el reparto no vuelva a la pregunta y los textos que dejaron
// de suponer— se fija leyendo el archivo.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/app/admin/tesoreria/sin-conciliar/[id]/page.tsx", "utf8");

describe("detalle de la bandeja: la página arma las vistas", () => {
  it("decide la vista con resolveView y arma los enlaces con resolveHref", () => {
    expect(src).toContain("resolveView(");
    expect(src).toContain("resolveHref(");
    expect(src).not.toContain("function hrefWith");
  });

  it("el reparto no vuelve a la pregunta: el buscador y agregar/quitar llevan es=socios", () => {
    expect(src).toContain('<input type="hidden" name="es" value="socios"');
    // Quitar al ÚLTIMO socio deja la lista vacía: sin `es`, la URL quedaría pelada.
    expect(src).toMatch(/removeHref: resolveHref\(rowId, \{ es: "socios"/);
    expect(src).toMatch(/addHref = \(mid: number\) => resolveHref\(row\.id, \{ es: "socios"/);
  });

  it("la evidencia se llama Cobro de Mercado Pago y queda a la vista en pantalla ancha", () => {
    // Es texto de JSX: se busca sin comillas, que en la fuente no las lleva.
    expect(src).toContain("Cobro de Mercado Pago");
    expect(src).not.toContain("Pago de Mercado Pago");
    expect(src).toContain("lg:grid-cols-[20rem_minmax(0,1fr)]");
    expect(src).toContain("lg:sticky lg:top-4");
  });

  it("el motivo Sin referencia ya no supone que es de un socio", () => {
    expect(src).toContain("no sabe de quién es ni a qué corresponde");
    expect(src).not.toContain("no hay forma de saber de qué socio es");
  });

  it("las salidas no societarias ya no viven al pie", () => {
    expect(src).not.toContain("Si no es de un socio");
  });
});

// Módulo puro de la pestaña Efectivo (spec 2026-11-30-efectivo-que-vas-a-cobrar):
// qué vista toca según lo que trae la URL, cómo se arma el enlace de cada salida
// y el "hoy" civil argentino que comparten Efectivo y Otros ingresos.
import { describe, expect, it } from "vitest";

import {
  CASH_BASE,
  CASH_PATH_LABELS,
  cashDeskView,
  cashHref,
  parseCashPath,
} from "@/lib/admin/cash-desk";
import { isoCivilDay } from "@/lib/admin/iso-civil-day";

describe("parseCashPath", () => {
  it.each(["socio", "ingreso"] as const)("accepts %s", (v) => {
    expect(parseCashPath(v)).toBe(v);
  });

  it.each([undefined, "", "foo", "SOCIO", " socio", "socios"])("rejects %j", (v) => {
    expect(parseCashPath(v)).toBeNull();
  });
});

describe("constants", () => {
  it("has the exact base and labels", () => {
    expect(CASH_BASE).toBe("/admin/tesoreria/efectivo");
    expect(CASH_PATH_LABELS).toEqual({
      socio: "De un socio",
      ingreso: "Ingreso no societario",
    });
  });
});

describe("cashDeskView", () => {
  // Regla 1: un socio en la URL manda sobre todo. Es lo que traen la ficha, la
  // cuenta corriente, Exenciones y el link de pago, y no pasan por la pregunta.
  const withMember: Array<[string | undefined, string]> = [
    [undefined, ""],
    [undefined, "ana"],
    ["ingreso", ""],
    ["ingreso", "ana"],
    ["socio", ""],
    ["socio", "ana"],
    ["foo", ""],
    ["foo", "ana"],
  ];
  it.each(withMember)("member wins: es=%j q=%j with socio 5", (es, q) => {
    expect(cashDeskView({ es, socio: 5, q })).toBe("member");
  });

  // Regla 2: un `es` válido es la salida, aunque haya texto en el buscador.
  it("explicit socio without a member stays on the search", () => {
    expect(cashDeskView({ es: "socio", socio: null, q: "" })).toBe("socio");
  });

  it("explicit ingreso wins over a search text", () => {
    expect(cashDeskView({ es: "ingreso", socio: null, q: "ana" })).toBe("ingreso");
  });

  // Regla 3: una búsqueda compartida sin `es` es la salida "socio".
  it("a search without es is the socio path", () => {
    expect(cashDeskView({ es: undefined, socio: null, q: "ana" })).toBe("socio");
  });

  // Regla 4: todo lo demás es la pregunta.
  it("whitespace-only search stays on the question", () => {
    expect(cashDeskView({ es: undefined, socio: null, q: "   " })).toBe("ask");
  });

  it("an invalid es counts as absent", () => {
    expect(cashDeskView({ es: "foo", socio: null, q: "" })).toBe("ask");
  });

  it("an invalid es with a search falls back to the socio path", () => {
    expect(cashDeskView({ es: "foo", socio: null, q: "ana" })).toBe("socio");
  });

  it("everything empty is the question", () => {
    expect(cashDeskView({ es: undefined, socio: null, q: "" })).toBe("ask");
  });
});

describe("cashHref", () => {
  it("is the bare base (the question) with no options", () => {
    expect(cashHref()).toBe("/admin/tesoreria/efectivo");
  });

  it("carries the path", () => {
    expect(cashHref({ es: "socio" })).toBe("/admin/tesoreria/efectivo?es=socio");
    expect(cashHref({ es: "ingreso" })).toBe("/admin/tesoreria/efectivo?es=ingreso");
  });

  it("carries the search, encoded like a form GET", () => {
    expect(cashHref({ es: "socio", q: "Pérez Ana" })).toBe(
      "/admin/tesoreria/efectivo?es=socio&q=P%C3%A9rez+Ana",
    );
  });

  it("drops an empty search", () => {
    expect(cashHref({ q: "" })).toBe("/admin/tesoreria/efectivo");
    expect(cashHref({ es: "socio", q: "" })).toBe("/admin/tesoreria/efectivo?es=socio");
  });
});

describe("isoCivilDay", () => {
  // 02:30Z es 23:30 del 30/11 en Argentina (UTC-3): el ISO en UTC diría 01/12.
  it("is still the previous civil day at 23:30 in Argentina", () => {
    expect(isoCivilDay(new Date("2026-12-01T02:30:00Z"))).toBe("2026-11-30");
  });

  it("turns over at 00:00 in Argentina (03:00Z)", () => {
    expect(isoCivilDay(new Date("2026-12-01T03:30:00Z"))).toBe("2026-12-01");
  });

  it("defaults to now and is a well-formed date", () => {
    expect(isoCivilDay()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

// Módulo puro de la pantalla de resolución de la bandeja (spec
// 2026-11-29-bandeja-de-que-es): qué vista toca según estado y URL, y cómo se
// arma el enlace de vuelta a cada camino.
import { describe, expect, it } from "vitest";

import type { UnmatchedStatus } from "@/generated/prisma/client";
import {
  RESOLVE_BASE,
  RESOLVE_PATH_LABELS,
  VOIDED_INCOME_NOTICE,
  parseResolvePath,
  resolveHref,
  resolveView,
  type ResolveView,
} from "@/lib/admin/unmatched-resolve";

describe("parseResolvePath", () => {
  it.each(["socios", "ingreso", "descartar"] as const)("accepts %s", (v) => {
    expect(parseResolvePath(v)).toBe(v);
  });

  it.each([undefined, "", "foo", "SOCIOS", " socios"])("rejects %j", (v) => {
    expect(parseResolvePath(v)).toBeNull();
  });
});

describe("constants", () => {
  it("has the exact labels and notice", () => {
    expect(RESOLVE_BASE).toBe("/admin/tesoreria/sin-conciliar");
    expect(RESOLVE_PATH_LABELS).toEqual({
      socios: "De uno o más socios",
      ingreso: "Ingreso no societario",
      descartar: "No es plata de la vecinal",
    });
    expect(VOIDED_INCOME_NOTICE).toBe(
      "Este cobro ya se registró como ingreso no societario y ese registro se anuló: no se puede registrar de nuevo.",
    );
  });
});

type Input = Parameters<typeof resolveView>[0];
const base: Input = { status: "open", refunded: false, es: undefined, socios: [], q: "" };

describe("resolveView", () => {
  it.each(["matched", "dismissed", "other_income"] as UnmatchedStatus[])(
    "%s is always resolved",
    (status) => {
      expect(resolveView({ ...base, status })).toBe("resolved");
      expect(
        resolveView({ status, refunded: true, es: "ingreso", socios: [3], q: "x" }),
      ).toBe("resolved");
    },
  );

  const cases: Array<[string, Partial<Input>, ResolveView]> = [
    ["open + refunded + es ingreso", { refunded: true, es: "ingreso" }, "refunded"],
    ["open + refunded + socios", { refunded: true, socios: [3] }, "refunded"],
    ["partial + es ingreso", { status: "partial", es: "ingreso" }, "rest"],
    ["partial + nothing", { status: "partial" }, "rest"],
    ["open + es ingreso", { es: "ingreso" }, "ingreso"],
    ["open + es descartar", { es: "descartar" }, "descartar"],
    ["open + es socios", { es: "socios" }, "socios"],
    ["open + socios list", { socios: [3] }, "socios"],
    ["open + q", { q: "Gomez" }, "socios"],
    ["open + es ingreso + socios (es wins)", { es: "ingreso", socios: [3] }, "ingreso"],
    ["open + nothing", {}, "ask"],
    ["open + es foo", { es: "foo" }, "ask"],
    ["open + blank q", { q: "   " }, "ask"],
  ];

  it.each(cases)("%s", (_name, over, expected) => {
    expect(resolveView({ ...base, ...over })).toBe(expected);
  });
});

describe("resolveHref", () => {
  it("builds the bare link", () => {
    expect(resolveHref(7)).toBe(`${RESOLVE_BASE}/7`);
  });

  it("adds es", () => {
    expect(resolveHref(7, { es: "socios" })).toBe(`${RESOLVE_BASE}/7?es=socios`);
  });

  it("omits empty socios", () => {
    expect(resolveHref(7, { es: "socios", socios: [] })).toBe(`${RESOLVE_BASE}/7?es=socios`);
  });

  it("orders es, socios, q and encodes", () => {
    expect(resolveHref(7, { es: "socios", socios: [192, 193], q: "Pérez" })).toBe(
      `${RESOLVE_BASE}/7?es=socios&socios=192%2C193&q=P%C3%A9rez`,
    );
  });
});

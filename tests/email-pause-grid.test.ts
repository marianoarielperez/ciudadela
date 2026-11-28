// La grilla de correos de Configuración → Avisos (spec 2026-11-28 §5.5),
// renderizada de verdad.
//
// Lo que se afirma acá es lo que no se ve desde el dominio:
//  - la grilla vive DENTRO del `<form>` de `updateConfigAction`, que escribe sus
//    nueve claves siempre y trata un campo ausente como vacío: así que no puede
//    sumar ningún control con `name` ni ningún botón que envíe el formulario;
//  - cada interruptor dice su estado a un lector de pantalla y lleva su nombre;
//  - los 22 correos que no se pueden pausar figuran, con su motivo y sin interruptor;
//  - qué pasa con lo que devuelve (o tira) la action, y que el redirect SÍ se traga (Next ya navegó y relanzarlo remonta el formulario).
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { notFound, redirect } from "next/navigation";
import { describe, expect, it, vi } from "vitest";

// `useTransition` es lo único de React que se reemplaza, para poder renderizar la
// grilla "con una llamada en vuelo" sin un DOM: el resto de los hooks es el real.
const transition = vi.hoisted(() => ({ pending: false }));
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  useTransition: () => [transition.pending, (fn: () => void) => { fn(); }] as const,
}));

// La grilla importa la action, que arrastraría Prisma y la sesión a este test.
vi.mock("@/app/admin/configuracion/actions", () => ({
  setEmailPauseAction: vi.fn(),
  updateConfigAction: vi.fn(),
}));
// `redirect` y `unstable_rethrow` quedan REALES: lo que se prueba es que el error
// de redirección de Next sale intacto. Sólo se reemplazan los hooks del router.
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  usePathname: () => "/admin/configuracion",
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("tab=avisos"),
}));

import { ConfigTabs } from "@/app/admin/configuracion/config-tabs";
import { changeEmailPause, EmailPauseGrid, PAUSE_SAVE_FAILED } from "@/app/admin/configuracion/email-pause-grid";
import { StatusStrip } from "@/app/admin/configuracion/status-strip";
import { buildEmailPauseRows } from "@/lib/admin/email-pause-view";
import { ALWAYS_ON_EMAIL_GROUPS, PAUSABLE_EMAILS } from "@/lib/email/kinds";
import type { EmailPauseState } from "@/lib/email/pauses";

const NOW = new Date("2026-11-28T15:00:00Z");

// Como nace el sistema: los dos recordatorios pausados de fábrica; el resumen
// pausado por Ana el 28/11; la alerta de reporte, activa.
const STATES: EmailPauseState[] = [
  { kind: "fee_reminder", paused: true, explicit: false, updatedAt: null, updatedBy: null },
  { kind: "application_payment_reminder", paused: true, explicit: false, updatedAt: null, updatedBy: null },
  { kind: "board_digest", paused: true, explicit: true, updatedAt: new Date("2026-11-28T15:30:00Z"), updatedBy: 7 },
  { kind: "report_board_alert", paused: false, explicit: false, updatedAt: null, updatedBy: null },
];
const ROWS = buildEmailPauseRows(STATES, new Map([[7, "Ana Ruiz"]]), NOW);

const grid = (rows = ROWS) => renderToStaticMarkup(createElement(EmailPauseGrid, { rows }));

describe("EmailPauseGrid: los cuatro interruptores", () => {
  const html = grid();
  const switches = html.match(/<button[^>]*role="switch"[^>]*>/g) ?? [];

  it("hay exactamente cuatro, uno por correo pausable, con su nombre como etiqueta", () => {
    expect(switches).toHaveLength(4);
    for (const e of PAUSABLE_EMAILS) {
      expect(switches.filter((s) => s.includes(`aria-label="${e.label}"`))).toHaveLength(1);
    }
  });

  it("aria-checked dice si el correo SALE: activo = true, pausado = false", () => {
    const checked = (label: string) =>
      switches.find((s) => s.includes(`aria-label="${label}"`))?.match(/aria-checked="(true|false)"/)?.[1];
    expect(checked("Recordatorio de vencimiento de cuota")).toBe("false");
    expect(checked("Recordatorio de pago a solicitudes")).toBe("false");
    expect(checked("Resumen diario a la Comisión")).toBe("false");
    expect(checked("Alerta de reporte nuevo a la Comisión")).toBe("true");
  });

  it("son botones que NO envían el formulario", () => {
    for (const s of switches) expect(s).toContain('type="button"');
    // Ningún botón de la grilla es submit ni queda sin tipo (el tipo por defecto de
    // un <button> dentro de un <form> es submit).
    const buttons = html.match(/<button\b[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const b of buttons) expect(b).toContain('type="button"');
  });

  it("cada interruptor mide al menos 44 px de lado", () => {
    for (const s of switches) {
      expect(s).toContain("min-h-11");
      expect(s).toContain("min-w-11");
    }
  });

  it("el estado también está en texto: Activo y Pausado, y la nota de quién lo pausó", () => {
    expect(html.match(/>Pausado</g)).toHaveLength(3);
    expect(html.match(/>Activo</g)).toHaveLength(1);
    expect(html).toContain("Pausado de fábrica");
    expect(html).toContain("Pausado el 28/11/2026 por Ana Ruiz");
    expect(html).toContain("Próximo envío: lunes 30/11/2026 a las 10:00 · no va a salir");
  });

  it("dice cuándo sale y a quién, con el texto del catálogo", () => {
    expect(html).toContain("El último día del mes a las 10:00 · socios con la cuota del mes impaga");
    expect(html).toContain("Al entrar un reporte · destinatarios del resumen diario");
  });

  it("el estado no se pinta de ámbar ni de rojo: pausar es una decisión, no una rotura", () => {
    expect(html).not.toMatch(/text-warning|bg-warning|border-warning|text-destructive|bg-destructive|amber|text-red/);
  });

  it("lleva el encabezado del bloque con su explicación", () => {
    expect(html).toContain("Correos que manda el sistema");
    expect(html).toContain(
      "Un correo pausado no sale y no se manda después al reanudar. Cuántos no salieron lo dice cada tarea en Salud. El cambio aplica al instante.",
    );
  });

  it("el diálogo de reanudar no está en el HTML hasta que se lo pide", () => {
    expect(html).not.toContain("Reanudar");
    expect(html).not.toContain('role="dialog"');
  });
});

describe("EmailPauseGrid: con una llamada en vuelo", () => {
  const switchesOf = (html: string) => html.match(/<button[^>]*role="switch"[^>]*>/g) ?? [];
  const source = readFileSync("src/app/admin/configuracion/email-pause-grid.tsx", "utf8");

  it("los cuatro interruptores quedan aria-disabled=true, y NO `disabled` (que le quitaría el foco al del teclado)", () => {
    transition.pending = true;
    try {
      const switches = switchesOf(grid());
      expect(switches).toHaveLength(4);
      for (const s of switches) {
        expect(s).toContain('aria-disabled="true"');
        expect(s).not.toMatch(/\sdisabled[\s=>]/);
      }
    } finally {
      transition.pending = false;
    }
  });

  it("sin llamada en vuelo, ninguno está deshabilitado", () => {
    for (const s of switchesOf(grid())) expect(s).toContain('aria-disabled="false"');
  });

  // El clic de un `aria-disabled` SÍ llega al handler: la guarda tiene que estar
  // en el código. No hay DOM para clickear, así que se fija de fuente (mismo
  // criterio que tests/section-tabs.test.ts).
  it("de fuente: el clic y el cambio no hacen nada mientras corre una llamada, y 'Reanudar' va deshabilitado", () => {
    expect(source).toMatch(/function toggle\(row: EmailPauseRow\) \{[^}]*?if \(pending\) return;/);
    expect(source).toMatch(/function change\([^)]*\) \{\s*if \(pending\) return;/);
    expect(source).toMatch(/<Button[^>]*type="button"[^>]*disabled=\{pending\}/);
  });

  it("de fuente: al cerrar el diálogo el foco vuelve al interruptor del correo, y el inicial queda en Cancelar", () => {
    expect(source).toContain("onCloseAutoFocus");
    expect(source).toContain("switchRefs.current[target.kind]?.focus()");
    // Radix pone el foco inicial en el primer control del contenido: "Cancelar"
    // tiene que seguir siendo el primero y no llevar `autoFocus` en otro lado.
    expect(source).not.toContain("autoFocus");
    expect(source.indexOf(">Cancelar<")).toBeLessThan(source.search(/Reanudar\s*<\/Button>/));
  });
});

describe("EmailPauseGrid: los que siempre están activos", () => {
  const html = grid();
  const total = ALWAYS_ON_EMAIL_GROUPS.reduce((n, g) => n + g.emails.length, 0);

  it("el desplegable dice cuántos son: 22", () => {
    expect(total).toBe(22);
    expect(html).toContain("Siempre activos (22)");
    expect(html).toMatch(/<details\b/);
  });

  it("figuran los 22 nombres, con el título y el motivo de cada grupo", () => {
    for (const group of ALWAYS_ON_EMAIL_GROUPS) {
      expect(html).toContain(group.title);
      expect(html).toContain(group.reason);
      for (const email of group.emails) expect(html).toContain(email.label);
    }
  });

  it("no tienen interruptor: los únicos role=switch son los cuatro pausables", () => {
    expect(html.match(/role="switch"/g)).toHaveLength(4);
  });

  it("el desplegable nace cerrado", () => {
    expect(html).not.toMatch(/<details[^>]*\sopen/);
  });
});

describe("EmailPauseGrid: no toca el formulario de las nueve claves", () => {
  // El panel Avisos vive dentro del <form> de updateConfigAction: un campo con
  // `name` acá viajaría en cada "Guardar", y uno que faltara se guardaría vacío.
  it("la grilla sola no tiene ningún atributo name, ni input, ni form", () => {
    const html = grid();
    expect(html).not.toMatch(/\sname="/);
    expect(html).not.toMatch(/<input\b/);
    expect(html).not.toMatch(/<form\b/);
    expect(html).not.toMatch(/<textarea\b|<select\b/);
  });

  it("dentro de Configuración los únicos campos con name son las nueve claves de siempre", () => {
    const html = renderToStaticMarkup(
      createElement(ConfigTabs, {
        initial: "sitio",
        configInitial: {
          asociateActivo: true, collaboratorEnabled: false, contactPhone: "", contactEmail: "",
          termsText: "", privacyConsentText: "", mpPlanActiveId: "", mpPlanSharedId: "",
          digestRecipients: "a@b.com",
        },
        tesoreria: createElement("div"),
        feriados: createElement("div"),
        emailPauses: createElement(EmailPauseGrid, { rows: ROWS }),
      }),
    );
    const names = [...html.matchAll(/\sname="([^"]+)"/g)].map((m) => m[1]).sort();
    expect(names).toEqual([
      "asociateActivo", "collaboratorEnabled", "contactPhone", "contactEmail",
      "termsText", "privacyConsentText", "mpPlanActiveId", "mpPlanSharedId", "digestRecipients",
    ].sort());
    // `?tab=avisos` (lo que trae el redirect de la action) alcanza para aterrizar
    // en Avisos: `initialConfigTab` no necesita conocer `?correo=`.
    expect(html).toMatch(/aria-selected="true"[^>]*id="[^"]*-trigger-avisos"/);
    // …y la grilla está, arriba de los destinatarios, dentro del panel Avisos.
    expect(html.indexOf("Correos que manda el sistema")).toBeGreaterThan(-1);
    expect(html.indexOf("Correos que manda el sistema")).toBeLessThan(html.indexOf("Avisos internos"));
  });
});

describe("changeEmailPause", () => {
  it("devuelve el error de la action tal cual, para mostrarlo", async () => {
    const action = vi.fn(async () => ({ error: "Ese correo no se puede pausar." }));
    await expect(changeEmailPause(action, "board_digest", true)).resolves.toBe("Ese correo no se puede pausar.");
    expect(action).toHaveBeenCalledWith({ kind: "board_digest", paused: true });
  });

  it("si la action no devuelve nada, no hay error", async () => {
    const action = vi.fn(async () => ({}));
    await expect(changeEmailPause(action, "fee_reminder", false)).resolves.toBeNull();
    expect(action).toHaveBeenCalledWith({ kind: "fee_reminder", paused: false });
  });

  it("si la action falla por la base, dice que no se guardó", async () => {
    const action = vi.fn(async () => { throw new Error("connect ECONNREFUSED"); });
    await expect(changeEmailPause(action, "board_digest", true)).resolves.toBe(PAUSE_SAVE_FAILED);
    expect(PAUSE_SAVE_FAILED).toBe("No se pudo guardar el cambio. Probá de nuevo.");
  });

  // El redirect es el camino FELIZ de esta action: Next ya navega solo, y
  // re-lanzar el error de redirección remontaría el formulario de las nueve claves
  // y le borraría al operador lo que tenía escrito sin guardar.
  it("el redirect de la action NO se re-lanza ni deja ningún error en pantalla", async () => {
    let redirectError: unknown;
    try {
      redirect("/admin/configuracion?tab=avisos&correo=pausado");
    } catch (e) {
      redirectError = e;
    }
    expect(redirectError).toBeInstanceOf(Error);
    const action = vi.fn(async () => { throw redirectError; });
    await expect(changeEmailPause(action, "board_digest", true)).resolves.toBeNull();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("un error de la base no es un redirect: dice que no se guardó", async () => {
    const action = vi.fn(async () => { throw new Error("Can't reach database server"); });
    await expect(changeEmailPause(action, "report_board_alert", false)).resolves.toBe(
      "No se pudo guardar el cambio. Probá de nuevo.",
    );
  });

  it("otro error interno de Next (notFound) sí se re-lanza: le toca a su frontera", async () => {
    let notFoundError: unknown;
    try {
      notFound();
    } catch (e) {
      notFoundError = e;
    }
    expect(notFoundError).toBeInstanceOf(Error);
    const action = vi.fn(async () => { throw notFoundError; });
    await expect(changeEmailPause(action, "board_digest", true)).rejects.toBe(notFoundError);
  });
});

describe("la tarjeta «Correos pausados» de la tira de estado", () => {
  const strip = (pausedEmailCount: number) =>
    renderToStaticMarkup(
      createElement(StatusStrip, {
        current: null,
        asociateActivo: true,
        collaboratorEnabled: false,
        coverage: [[2026, 16]],
        digestCount: 3,
        pausedEmailCount,
      }),
    );
  // La tarjeta es un <li> con su enlace estirado: se la aísla por su etiqueta.
  const tile = (html: string) =>
    (html.match(/<li>[\s\S]*?<\/li>/g) ?? []).find((li) => li.includes("Correos pausados")) ?? "";

  it("dice «N de 4» y enlaza a Avisos", () => {
    expect(tile(strip(2))).toContain("2 de 4");
    expect(tile(strip(4))).toContain("4 de 4");
    expect(tile(strip(2))).toContain('href="?tab=avisos"');
  });

  it("sin ninguno pausado dice «Ninguno»", () => {
    expect(tile(strip(0))).toContain("Ninguno");
    expect(tile(strip(0))).not.toContain("de 4");
  });

  it("nunca se pinta de ámbar: pausar es una decisión, no una rotura", () => {
    for (const n of [0, 1, 2, 4]) expect(tile(strip(n))).not.toContain("text-warning");
  });

  it("son seis tarjetas y la tira no pasa de tres columnas (seis en fila cortan las etiquetas)", () => {
    const html = strip(2);
    expect(html.match(/<li>/g)).toHaveLength(6);
    expect(html).toContain("sm:grid-cols-2");
    expect(html).toContain("lg:grid-cols-3");
    expect(html).not.toMatch(/xl:grid-cols-\d/);
  });
});

describe("la tira de estado a ancho de teléfono", () => {
  // Sin plantilla de columnas por debajo de `sm`, la pista implícita toma el
  // max-content de la tarjeta de la cuota y la página scrollea de costado (medido
  // a 390 px). `grid-cols-1` es `minmax(0, 1fr)`: la tarjeta se achica y el valor
  // se trunca, que es para lo que está el `truncate`.
  it("tiene una sola columna base, que no se ensancha con su contenido", () => {
    const html = renderToStaticMarkup(
      createElement(StatusStrip, {
        current: null, asociateActivo: true, collaboratorEnabled: false,
        coverage: [], digestCount: 0, pausedEmailCount: 0,
      }),
    );
    const ul = html.match(/<ul class="([^"]*)"/)?.[1] ?? "";
    expect(ul.split(" ")).toContain("grid-cols-1");
    expect(ul).toContain("sm:grid-cols-2");
    expect(ul).toContain("lg:grid-cols-3");
  });
});

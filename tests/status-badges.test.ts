import { describe, expect, it } from "vitest";
import {
  activityBadgeVariant, applicationStatusBadgeVariant, arrearsBadgeVariant, backupStateBadgeVariant,
  cronStateBadgeVariant, emailPauseBadgeVariant, feeStatusBadgeVariant, memberStatusBadgeVariant, newsStatusBadgeVariant,
  pendingReceiptBadgeVariant, receiptBadgeVariant, unmatchedStatusBadgeVariant,
  userAccountBadgeVariant, userRoleBadgeVariant, type BadgeVariant,
} from "@/lib/admin/status-badges";
import { UNMATCHED_STATUS_LABELS } from "@/lib/admin/unmatched-labels";
import { APPLICATION_STATUS_LABELS } from "@/lib/applications/labels";
import { NEWS_STATUS_LABELS } from "@/lib/news/labels";

describe("memberStatusBadgeVariant", () => {
  // El mapa canónico es el que usaba el padrón; la ficha había divergido
  // (colapsaba suspended en outline). Un suspendido se ve IGUAL en todos lados.
  it("maps each member status", () => {
    expect(memberStatusBadgeVariant("active")).toBe("default");
    expect(memberStatusBadgeVariant("suspended")).toBe("secondary");
    expect(memberStatusBadgeVariant("withdrawn")).toBe("outline");
  });
});

describe("newsStatusBadgeVariant", () => {
  it("maps each news status", () => {
    expect(newsStatusBadgeVariant("published")).toBe("default");
    expect(newsStatusBadgeVariant("draft")).toBe("secondary");
  });
});

describe("activityBadgeVariant", () => {
  it("maps active flag", () => {
    expect(activityBadgeVariant(true)).toBe("default");
    expect(activityBadgeVariant(false)).toBe("secondary");
  });
});

describe("applicationStatusBadgeVariant", () => {
  // La bandeja tiene que resaltar lo accionable: lo que espera acta es lo único
  // celeste, lo terminal (completada, vencida, iniciada sin avanzar) va apagado.
  it("maps every application status", () => {
    expect(applicationStatusBadgeVariant("approved_pending_minute")).toBe("default");
    expect(applicationStatusBadgeVariant("pending_board")).toBe("secondary");
    expect(applicationStatusBadgeVariant("pending_payment")).toBe("secondary");
    expect(applicationStatusBadgeVariant("rejected")).toBe("destructive");
    expect(applicationStatusBadgeVariant("started")).toBe("outline");
    expect(applicationStatusBadgeVariant("completed")).toBe("outline");
    expect(applicationStatusBadgeVariant("expired")).toBe("outline");
  });
});

describe("APPLICATION_STATUS_LABELS", () => {
  // El Record<ApplicationStatus, string> lo exige tsc; lo que se fija acá es que
  // ninguna etiqueta quede vacía ni repetida (dos estados con el mismo nombre
  // vuelven la bandeja ilegible).
  it("covers the seven statuses with distinct es-AR labels", () => {
    const labels = Object.values(APPLICATION_STATUS_LABELS);
    expect(labels).toHaveLength(7);
    expect(new Set(labels).size).toBe(7);
    for (const label of labels) expect(label.trim().length).toBeGreaterThan(0);
    expect(APPLICATION_STATUS_LABELS.started).toBe("Iniciada");
    expect(APPLICATION_STATUS_LABELS.pending_payment).toBe("Esperando pago");
    expect(APPLICATION_STATUS_LABELS.rejected).toBe("Rechazada");
  });
});

describe("NEWS_STATUS_LABELS", () => {
  it("covers both statuses in es-AR", () => {
    expect(NEWS_STATUS_LABELS.draft).toBe("Borrador");
    expect(NEWS_STATUS_LABELS.published).toBe("Publicada");
  });
});

describe("treasury badges", () => {
  it("la mora escala: 1 secondary, 2 default, 4 destructive", () => {
    expect(arrearsBadgeVariant(0)).toBe("outline");
    expect(arrearsBadgeVariant(1)).toBe("secondary");
    expect(arrearsBadgeVariant(2)).toBe("default");
    expect(arrearsBadgeVariant(4)).toBe("destructive");
  });
  it("recibo anulado es destructive; cuota pagada default, pendiente secondary", () => {
    expect(receiptBadgeVariant(true)).toBe("destructive");
    expect(receiptBadgeVariant(false)).toBe("default");
    expect(feeStatusBadgeVariant("paid")).toBe("default");
    expect(feeStatusBadgeVariant("pending")).toBe("secondary");
    expect(feeStatusBadgeVariant("voided")).toBe("outline");
  });
});

describe("unmatchedStatusBadgeVariant", () => {
  // Las vidas de una fila de la bandeja se ven distintas: la que espera decisión
  // (celeste), la aplicada a un socio, la descartada y el ingreso no societario.
  // `partial` (reparto con plata sin asignar, spec 2026-09-10) comparte el RELLENO
  // de `open` a propósito: es trabajo pendiente y se lee igual desde lejos; el
  // rótulo "Parcial" es lo que la distingue de cerca.
  it("le da una variante propia a cada estado, y parcial comparte la de pendiente", () => {
    const variants = (["open", "matched", "dismissed", "other_income", "partial"] as const).map(unmatchedStatusBadgeVariant);
    expect(variants).toEqual(["default", "outline", "secondary", "success", "default"]);
    expect(new Set(variants).size).toBe(4);
  });
  it("ninguna es 'ghost': esa variante no se ve como pastilla", () => {
    // `ghost` no tiene fondo y su borde es transparente: en la columna Estado
    // se leía como texto suelto de 12 px al lado de una pastilla de verdad.
    const variants = (["open", "matched", "dismissed", "other_income", "partial"] as const).map(unmatchedStatusBadgeVariant);
    expect(variants).not.toContain("ghost");
  });
  it("cada estado tiene su etiqueta en es-AR y ninguna se repite", () => {
    const labels = Object.values(UNMATCHED_STATUS_LABELS);
    expect(labels).toHaveLength(5);
    expect(new Set(labels).size).toBe(5);
    expect(UNMATCHED_STATUS_LABELS.other_income).toBe("Ingreso no societario");
    expect(UNMATCHED_STATUS_LABELS.partial).toBe("Parcial");
  });
});

// Las variantes que el componente Badge sabe pintar. Un estado nuevo que caiga
// en una variante inventada se ve como texto suelto y nadie lo nota.
const VARIANTS: BadgeVariant[] = ["default", "secondary", "destructive", "outline", "ghost", "success", "link"];

describe("cronStateBadgeVariant", () => {
  // Rojo significa "algo se rompió", y por eso no lo usan ni "stale" ni "never":
  // un devengo que todavía no corrió, o un resumen sin novedades hace días, no
  // son un fallo. Si el tablero arranca en rojo por diseño, el operador aprende
  // a no mirarlo.
  it("sólo lo que se rompió va en rojo", () => {
    expect(cronStateBadgeVariant("hung")).toBe("destructive");
    expect(cronStateBadgeVariant("errors")).toBe("destructive");
    expect(cronStateBadgeVariant("stale")).toBe("secondary");
    expect(cronStateBadgeVariant("never")).toBe("secondary");
  });
  it("'ok' es el único verde y ningún estado sale del catálogo de variantes", () => {
    const states = ["ok", "errors", "stale", "hung", "never"] as const;
    expect(states.filter((s) => cronStateBadgeVariant(s) === "success")).toEqual(["ok"]);
    for (const s of states) expect(VARIANTS).toContain(cronStateBadgeVariant(s));
  });
});

describe("backupStateBadgeVariant", () => {
  it("'fresh' es el único verde, y 'sin configurar' no acusa un backup roto", () => {
    const states = ["fresh", "stale", "missing", "unreadable", "unconfigured"] as const;
    expect(states.filter((s) => backupStateBadgeVariant(s) === "success")).toEqual(["fresh"]);
    expect(backupStateBadgeVariant("missing")).toBe("destructive");
    expect(backupStateBadgeVariant("unconfigured")).toBe("outline");
    // Un backup que no se puede LEER no es un backup roto: gris, nunca rojo.
    expect(backupStateBadgeVariant("unreadable")).toBe("secondary");
    for (const s of states) expect(VARIANTS).toContain(backupStateBadgeVariant(s));
  });
});

describe("pendingReceiptBadgeVariant", () => {
  it("los dos que piden una acción se ven de lejos, y el que ya salió no", () => {
    expect(pendingReceiptBadgeVariant("failed")).toBe("destructive");
    expect(pendingReceiptBadgeVariant("not_attempted")).toBe("default");
    expect(pendingReceiptBadgeVariant("no_email")).toBe("secondary");
    expect(pendingReceiptBadgeVariant("sent")).toBe("outline");
    for (const s of ["not_attempted", "failed", "no_email", "sent"] as const) {
      expect(VARIANTS).toContain(pendingReceiptBadgeVariant(s));
    }
  });
});

describe("userRoleBadgeVariant", () => {
  // La escala es de PESO: el único que puede tocar todo lleva el relleno
  // celeste, el admin va gris con relleno y el socio con borde fino. Si el
  // superadmin dejara de ser el único "default", la columna Roles ya no
  // distinguiría de un vistazo dónde está el poder.
  it("'superadmin' es el único con relleno celeste", () => {
    const roles = ["superadmin", "admin", "socio"] as const;
    expect(roles.filter((r) => userRoleBadgeVariant(r) === "default")).toEqual(["superadmin"]);
    expect(userRoleBadgeVariant("admin")).toBe("secondary");
    expect(userRoleBadgeVariant("socio")).toBe("outline");
    for (const r of roles) expect(VARIANTS).toContain(userRoleBadgeVariant(r));
  });
  it("un rol desconocido cae en 'outline', nunca en el celeste del superadmin", () => {
    // El argumento es un string, no un enum: un rol nuevo en la base llega acá
    // sin que nadie toque el mapa, y tiene que verse como el más liviano.
    for (const r of ["tesorero", "", "SUPERADMIN"]) {
      expect(userRoleBadgeVariant(r)).toBe("outline");
    }
  });
});

describe("userAccountBadgeVariant", () => {
  // Mismo criterio que el tablero de salud: el verde es el desenlace bueno y el
  // celeste es "acá hay trabajo". Lo accionable de esta columna son las DOS
  // cuentas de gestión que no pueden entrar y que el superadmin resuelve
  // reenviándoles la invitación: la vencida y la que se quedó sin ninguna
  // (`no_access`). La invitación viva todavía no ocurrió y va con borde fino.
  const ACCOUNT_STATES = ["active", "disabled", "invited", "invitation_expired", "no_access"] as const;

  it("'active' es el único verde y los dos accionables son los celestes", () => {
    expect(ACCOUNT_STATES.filter((s) => userAccountBadgeVariant(s) === "success")).toEqual(["active"]);
    expect(ACCOUNT_STATES.filter((s) => userAccountBadgeVariant(s) === "default"))
      .toEqual(["invitation_expired", "no_access"]);
    expect(userAccountBadgeVariant("invited")).toBe("outline");
    expect(userAccountBadgeVariant("disabled")).toBe("secondary");
    for (const s of ACCOUNT_STATES) expect(VARIANTS).toContain(userAccountBadgeVariant(s));
  });

  // El hallazgo que estrenó `no_access`: la cuenta de gestión sin contraseña y
  // sin ninguna invitación NO puede entrar, así que lo único que no puede ser es
  // el verde de "Activa" — que es lo que mostraba antes.
  it("'no_access' no comparte el verde con 'active'", () => {
    expect(userAccountBadgeVariant("no_access")).not.toBe("success");
    expect(userAccountBadgeVariant("no_access")).toBe("default");
  });

  it("ninguno de los cinco es 'ghost' ni 'destructive'", () => {
    // `ghost` se lee como texto suelto (misma lección que la bandeja), y una
    // cuenta desactivada o una invitación vencida no son un fallo del sistema:
    // el rojo de esta pantalla no lo usa ningún estado.
    const variants = ACCOUNT_STATES.map(userAccountBadgeVariant);
    expect(variants).not.toContain("ghost");
    expect(variants).not.toContain("destructive");
  });
});

describe("emailPauseBadgeVariant", () => {
  // Pausado es una decisión, no una rotura: borde fino, jamás rojo ni el relleno
  // celeste de "acá hay trabajo". Activo en verde, como el resto de lo vigente.
  it("activo en verde, pausado en borde fino", () => {
    expect(emailPauseBadgeVariant(false)).toBe("success");
    expect(emailPauseBadgeVariant(true)).toBe("outline");
  });
});

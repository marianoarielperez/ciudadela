# Pausa de correos por tipo — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que un superadmin pueda pausar y reanudar, desde Configuración → Avisos y sin desplegar, cuatro correos del sistema; dos de ellos (los recordatorios) nacen pausados por código.

**Architecture:** Un catálogo puro (`src/lib/email/kinds.ts`) dice qué correos existen y cuáles se pausan. Las cuatro plantillas pausables marcan su mensaje con `pauseKind`; el mailer, único punto de salida, consulta una fila booleana de `Configuration` y, si está pausado, lanza un error con código propio antes de tocar el transporte. Los cuatro llamadores reconocen ese código y lo cuentan aparte. Una action propia escribe la pausa y la audita. Sin migración.

**Tech Stack:** Next.js 16 (App Router, server actions), TypeScript, Prisma 7 + MariaDB, vitest, Radix (Dialog, Tabs), Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-28-pausa-correos-design.md` (aprobada el 28/11/2026). **Maqueta:** `docs/mockups/2026-11-28-pausa-correos.html`. El ejecutor lee las dos.

## Global Constraints

- **Proceso:** `docs/proceso-de-trabajo.md`. Cada tarea: prueba en rojo, código, revisión con Opus, correcciones, revisión otra vez hasta limpia. Avance en `.superpowers/sdd/2026-11-28-pausa-correos/progress.md`. **Commit y push de la rama después de cada tarea.** Tarea sensible: esfuerzo `xhigh`.
- **Turno recibido el 28/11/2026.** `origin/main` (`32d6daa`, con la mudanza) ya está unido a la rama (`65ddf62`). Despliegue nuevo: `docs/infra/runbook.md` 4.1, como el usuario `sigev`; rige "Despliegue sin esperar a Mariano" de `docs/proceso-de-trabajo.md`, pero **unir y desplegar esperan el aviso de la coordinadora** (después de la primera noche de la mudanza). El crontab vive en `deploy/cron/sigev.crontab`: la Task 1 ata sus horas al catálogo. `package-lock.json` no cambió.
- **Plata:** en `src/lib/treasury` cambia **solo** `reminder.ts`. En `src/lib/mp` y en `prisma/`: **nada**. Se audita con `git diff --stat` en la Task 9.
- **Sin migración, sin variables de entorno nuevas, sin tocar el crontab.**
- **Next.js de este repo no es el conocido:** leer la guía de `node_modules/next/dist/docs/` antes de escribir una action o un componente (`AGENTS.md`).
- **Idioma:** interfaz en español de Argentina ("vos", `DD/MM/AAAA`); código, nombres y commits en inglés.
- **Ley 25.326:** a logs, asientos y resúmenes va el código del error, nunca una dirección de correo ni un nombre.
- **Pruebas de integración** (`npm run test:integration`) solo con el turno de código.
- **Panel:** `PageHeader`, `FormMessage`, `EmptyState`, tokens `--success`/`--warning`; objetivos táctiles ≥ 44 px; `outline-hidden` + `focus-visible:ring-*`.
- **Dobles de base:** tienen que honrar el `where` que reciben. Cada guarda se verifica por mutación (borrarla, ver la prueba en rojo, restaurarla).
- **Mails de prueba:** solo las dos direcciones que la coordinadora pasó en el encargo. Nunca se prueba un envío en producción.

## Review Focus

1. **Valor basura en la fila de pausa** (`"true"`, `1`, `null`, un objeto): tiene que resolver al valor de fábrica, nunca a "activo" por accidente para los dos recordatorios. → Task 1.
2. **La lectura de la pausa falla** (base caída un instante) al mandar un correo pausable: el correo no sale y el llamador lo ve como error, no como enviado ni como pausado. → Task 2.
3. **Un guardado del formulario de 9 claves** con la grilla en pantalla no cambia ninguna pausa, tampoco con un POST armado a mano que traiga campos de más. → Task 5.
4. **Reanudar después de la hora del cron:** nada sale solo; `?force=1` lo manda porque la pausa no dejó fila que la dedupe confunda con un aviso. → Task 3.
5. **Clave de un correo no pausable** escrita a mano en la base, o pedida a la action: se ignora y se rechaza; un correo legal sale igual. → Tasks 2 y 5.

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `src/lib/email/kinds.ts` (nuevo, puro) | Catálogo, clave de configuración, resolución de la pausa, código y predicado del error |
| `src/lib/email/pauses.ts` (nuevo) | Lector de la pausa sobre `Configuration` (inyectado) y su singleton |
| `src/lib/email/templates.ts` | Las cuatro plantillas pausables marcan `pauseKind` |
| `src/lib/email/index.ts` | La guarda del mailer |
| `src/lib/treasury/reminder.ts`, `src/lib/applications/cron.ts`, `src/lib/admin/digest.ts`, `src/lib/reports/notify.ts` | Cuentan la pausa aparte |
| `src/lib/admin/email-pause-view.ts` (nuevo, puro) | Arma las filas de la grilla y calcula el próximo recordatorio |
| `src/app/admin/configuracion/email-pause-grid.tsx` (nuevo, cliente) | La grilla con sus interruptores y la confirmación |
| `src/app/admin/configuracion/{actions.ts,page.tsx,config-tabs.tsx,config-form.tsx,status-strip.tsx}` | Action, datos, ubicación de la grilla, sexta tarjeta |
| `src/lib/admin/health.ts`, `src/components/admin/health-panels.tsx`, `src/app/admin/salud/page.tsx` | El renglón neutro y los textos que dejan de afirmar que salió todo |
| `src/app/admin/tesoreria/deudores/gestion-manual/{page,sheet}.tsx` | El texto que decía que el recordatorio sale solo |

---

### Task 1: Catálogo y estado de la pausa

**Modelo:** Sonnet, `xhigh`.

**Files:**
- Create: `src/lib/email/kinds.ts`, `src/lib/email/pauses.ts`
- Test: `tests/email-kinds.test.ts`, `tests/email-pauses.test.ts`

**Interfaces — Produces** (`kinds.ts`, sin ningún import de Prisma, Next ni `@/lib/*` con efectos):

```ts
export const PAUSABLE_EMAIL_KINDS = ["fee_reminder", "application_payment_reminder", "board_digest", "report_board_alert"] as const;
export type PausableEmailKind = (typeof PAUSABLE_EMAIL_KINDS)[number];
export type PausableEmail = { kind: PausableEmailKind; label: string; template: string; when: string; to: string; pausedByDefault: boolean };
export const PAUSABLE_EMAILS: readonly PausableEmail[];          // en el orden de arriba
export type AlwaysOnGroup = { title: string; reason: string; emails: ReadonlyArray<{ label: string; template: string }> };
export const ALWAYS_ON_EMAIL_GROUPS: readonly AlwaysOnGroup[];   // 9 + 7 + 6
export const EMAIL_PAUSE_KEY_PREFIX = "correo_pausado:";
export function emailPauseKey(kind: PausableEmailKind): string;
export function isPausableEmailKind(v: unknown): v is PausableEmailKind;
export function resolvePause(kind: PausableEmailKind, value: unknown): boolean; // true/false tal cual; cualquier otra cosa → pausedByDefault
export const EMAIL_PAUSED_CODE = "EMAIL_PAUSED";
export function emailPausedError(kind: PausableEmailKind): Error & { code: string };
export function isEmailPaused(e: unknown): boolean;              // e?.code === EMAIL_PAUSED_CODE
```

Cada `PausableEmail` lleva además `cronJob: "reminder" | "applications" | "digest" | null` (`null` para la alerta de reportes) y `cronTime: "HH:MM" | null`, que es la hora que `when` dice.

`pauses.ts`:

```ts
export type EmailPauseState = { kind: PausableEmailKind; paused: boolean; explicit: boolean; updatedAt: Date | null; updatedBy: number | null };
export function makeEmailPauses(db: Pick<PrismaClient, "configuration">): {
  isPaused(kind: PausableEmailKind): Promise<boolean>; // un findUnique por la clave; sin caché; si tira, propaga
  list(): Promise<EmailPauseState[]>;                   // un findMany por las cuatro claves; siempre devuelve las cuatro, en orden
};
export const emailPauses = makeEmailPauses(prisma);
```

Textos y valores exactos: los de la spec §5.1 (nombres, `when`, `to`, plantillas, grupos y motivos). `pausedByDefault` es `true` solo en `fee_reminder` y `application_payment_reminder`. `explicit` es `true` cuando hay fila con valor booleano. Un comentario en `kinds.ts` dice que las horas salen del crontab (`docs/11` Parte H) y no del código.

- [ ] **Step 1: Pruebas en rojo de `kinds.ts`** (`tests/email-kinds.test.ts`)

```ts
it("son exactamente cuatro pausables, y nacen pausados los dos recordatorios", () => {
  expect(PAUSABLE_EMAILS.map((e) => e.kind)).toEqual(["fee_reminder", "application_payment_reminder", "board_digest", "report_board_alert"]);
  expect(PAUSABLE_EMAILS.filter((e) => e.pausedByDefault).map((e) => e.kind)).toEqual(["fee_reminder", "application_payment_reminder"]);
});
it("los siempre activos son 22, en tres grupos de 9, 7 y 6", () => {
  expect(ALWAYS_ON_EMAIL_GROUPS.map((g) => g.emails.length)).toEqual([9, 7, 6]);
});
it("cada clave de configuración entra en la columna de 64", () => {
  for (const k of PAUSABLE_EMAIL_KINDS) expect(emailPauseKey(k).length).toBeLessThanOrEqual(64);
  expect(emailPauseKey("fee_reminder")).toBe("correo_pausado:fee_reminder");
});
it.each([["true", true], [1, true], [null, true], [{}, true], [undefined, true]])("un valor que no es booleano (%j) cae al de fábrica", (value, expected) => {
  expect(resolvePause("fee_reminder", value)).toBe(expected);
  expect(resolvePause("board_digest", value)).toBe(false);
});
it("true y false mandan sobre el valor de fábrica", () => {
  expect(resolvePause("fee_reminder", false)).toBe(false);
  expect(resolvePause("board_digest", true)).toBe(true);
});
it("isPausableEmailKind rechaza lo que no es de los cuatro", () => {
  for (const v of ["receipt", "reregistration_call", "", 3, null, "__proto__"]) expect(isPausableEmailKind(v)).toBe(false);
});
it("isEmailPaused reconoce sólo el código propio", () => {
  expect(isEmailPaused(emailPausedError("fee_reminder"))).toBe(true);
  expect(isEmailPaused(Object.assign(new Error("x"), { code: "EMAIL_ALLOWLIST" }))).toBe(false);
  expect(isEmailPaused(null)).toBe(false);
});
```

Y la que ata el catálogo al crontab del repo:

```ts
it("la hora de cada correo de cron es la de deploy/cron/sigev.crontab", () => {
  const tab = readFileSync("deploy/cron/sigev.crontab", "utf8");
  for (const e of PAUSABLE_EMAILS.filter((x) => x.cronJob)) {
    const line = tab.split("
").find((l) => l.includes(`/api/cron/${e.cronJob} `))!;
    const [min, hour] = line.trim().split(/\s+/);
    expect(`${hour.padStart(2, "0")}:${min.padStart(2, "0")}`).toBe(e.cronTime);
    expect(e.when).toContain(e.cronTime!);
  }
});
```

- [ ] **Step 2: Correr y ver el rojo.** `npx vitest run tests/email-kinds.test.ts` → falla por módulo inexistente.
- [ ] **Step 3: Implementar `kinds.ts`.**
- [ ] **Step 4: Pruebas en rojo de `pauses.ts`** (`tests/email-pauses.test.ts`), con un doble de `configuration` que guarda filas en un `Map` y **honra el `where`** (`findUnique` por `key`; `findMany` por `key: { in }` o `startsWith`, según lo que el código pida):

```ts
it("sin fila, los recordatorios están pausados y los otros dos activos", async () => { /* isPaused de los cuatro */ });
it("una fila false reanuda un recordatorio; una fila true pausa el resumen", async () => { /* … */ });
it("list() devuelve las cuatro en orden, con explicit, updatedAt y updatedBy", async () => {
  // fila { key: "correo_pausado:fee_reminder", value: false, updatedBy: 7, updatedAt: D }
  // → [{ kind: "fee_reminder", paused: false, explicit: true, updatedAt: D, updatedBy: 7 }, { kind: "application_payment_reminder", paused: true, explicit: false, updatedAt: null, updatedBy: null }, …]
});
it("isPaused propaga el error de la base", async () => { /* findUnique rechaza → la promesa rechaza */ });
it("una fila de otra clave (correo_pausado:reregistration_call) no aparece en list()", async () => { /* … */ });
```

- [ ] **Step 5: Implementar `pauses.ts`**, correr las dos suites → verde.
- [ ] **Step 6: Commit y push.** `feat(email): catalog of e-mail kinds and pause state reader`

---

### Task 2: La guarda del mailer

**Modelo:** Opus, `xhigh`.

**Files:**
- Modify: `src/lib/email/templates.ts` (tipo `Rendered` y las cuatro plantillas), `src/lib/email/index.ts`
- Test: `tests/email.test.ts`, `tests/application-emails.test.ts` (sus `makeMailer` ganan `pauses`), `tests/email-kinds.test.ts` (cobertura del catálogo)

**Interfaces:**
- Consumes: Task 1 (`PausableEmailKind`, `emailPausedError`, `makeEmailPauses`, `emailPauses`).
- Produces: `Rendered` gana `pauseKind?: PausableEmailKind`. `feeReminderEmail`, `paymentReminderEmail`, `boardDigestEmail` y `reportBoardAlertEmail` lo devuelven con su clave; ninguna otra plantilla lo trae. `makeMailer(deps)` exige `deps.pauses: { isPaused(kind: PausableEmailKind): Promise<boolean> }`; el `message` de `sendToMember` / `sendToApplication` / `sendToReport` acepta `pauseKind?`. El singleton `mailer` se arma con `emailPauses`.

Comportamiento de `send`, en este orden: (1) si el mensaje trae `pauseKind`, `await deps.pauses.isPaused(kind)`; si tira, propaga sin escribir nada; (2) si está pausado, `throw emailPausedError(kind)` **sin** llamar al transporte y **sin** escribir ninguna `Notification`; (3) si no, lo de hoy, pasando al transporte el mensaje **sin** `pauseKind`.

- [ ] **Step 1: Pruebas en rojo** en `tests/email.test.ts` (bloque nuevo "pausa por tipo"):

```ts
const paused = { isPaused: vi.fn(async () => true) };
const active = { isPaused: vi.fn(async () => false) };
const msg = { subject: "s", text: "t", html: "<p>t</p>" };

it("pausado: no toca el transporte, no escribe ninguna fila y lanza EMAIL_PAUSED", async () => {
  const send = vi.fn(); const create = vi.fn();
  const m = makeMailer({ transport: { send }, db: { notification: { create } } as never, pauses: paused });
  await expect(m.sendToMember({ memberId: 1, to: "a@b.c", type: "fee_reminder", message: { ...msg, pauseKind: "fee_reminder" }, summary: "x" }))
    .rejects.toMatchObject({ code: "EMAIL_PAUSED" });
  expect(send).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});
it("activo: manda, y pauseKind no llega al transporte", async () => {
  /* send resuelve { messageId: "m" }; expect(send.mock.calls[0][0]).not.toHaveProperty("pauseKind"); create llamado una vez con status "sent" */
});
it("un mensaje sin pauseKind no consulta la pausa", async () => {
  /* pauses.isPaused rechazaría si lo llamaran; el envío sale igual y isPaused no fue llamado */
});
it("si la lectura de la pausa falla, el correo pausable no sale y no queda fila", async () => {
  /* isPaused rechaza con Error("db") → rejects ese error; send y create sin llamar */
});
```

En `tests/email-kinds.test.ts`:

```ts
import * as templates from "@/lib/email/templates";
it("toda plantilla exportada figura una sola vez en el catálogo", () => {
  const exported = Object.keys(templates).filter((k) => typeof (templates as Record<string, unknown>)[k] === "function" && !["verifyUrl", "portalInvite"].includes(k)).sort();
  const listed = [...PAUSABLE_EMAILS.map((e) => e.template), ...ALWAYS_ON_EMAIL_GROUPS.flatMap((g) => g.emails.map((e) => e.template))].sort();
  expect(listed).toEqual(exported);
});
it("sólo las cuatro plantillas pausables marcan pauseKind", () => {
  /* llamar las cuatro con argumentos mínimos y comprobar su pauseKind; llamar receiptEmail y verificationEmail y comprobar que no lo traen */
});
```

- [ ] **Step 2: Correr y ver el rojo.** `npx vitest run tests/email.test.ts tests/email-kinds.test.ts`
- [ ] **Step 3: Implementar** en `templates.ts` e `index.ts`. Actualizar los `makeMailer(...)` existentes de `tests/email.test.ts` y `tests/application-emails.test.ts` pasando `pauses: { isPaused: async () => false }`.
- [ ] **Step 4: Costura.** Una prueba que arma `makeMailer` con `makeEmailPauses` real sobre el doble de `configuration` de la Task 1: sin filas, `feeReminderEmail(...)` no sale y `boardDigestEmail(...)` sale; con la fila `correo_pausado:fee_reminder = false`, sale.
- [ ] **Step 5: Suite entera.** `npm test`. Las pruebas que usan el `mailer` real contra un Prisma falso sin `configuration` y mandan uno de los cuatro correos se arreglan agregando `configuration: { findUnique: vi.fn(async () => null) }` al doble. Ninguna prueba se debilita.
- [ ] **Step 6: Mutación.** Borrar la rama que lanza en `send` → las pruebas "pausado" y la costura quedan en rojo. Restaurar.
- [ ] **Step 7: Commit y push.** `feat(email): mailer refuses a paused kind before touching the transport`

---

### Task 3: El recordatorio de vencimiento cuenta la pausa

**Modelo:** Opus, `xhigh` (archivo de tesorería).

**Files:**
- Modify: `src/lib/treasury/reminder.ts` (tipo `ReminderSummary`, su inicialización y el `catch` del bucle; nada más)
- Test: `tests/treasury-reminder.test.ts`, `tests/reminder-route.test.ts` (solo si su resumen fijo necesita el campo)

**Interfaces:**
- Consumes: `isEmailPaused` de `@/lib/email/kinds`.
- Produces: `ReminderSummary.paused: number`.

En el `catch`: si `isEmailPaused(e)` → `s.paused++`, `budget.refund()`, `continue`; antes de la rama de `fail()`. La consulta de dedupe y todo lo demás quedan byte a byte.

- [ ] **Step 1: Pruebas en rojo** (`tests/treasury-reminder.test.ts`):

```ts
const pausedError = () => Object.assign(new Error("paused"), { code: "EMAIL_PAUSED" });
it("pausado: cuenta paused, no entra en errors y no suma sent", async () => {
  const send = vi.fn(async () => { throw pausedError(); });
  const { cron } = build([member(1), member(2)], { send });
  const s = await cron.run();
  expect(s).toMatchObject({ candidates: 2, sent: 0, paused: 2, allowlistBlocked: 0, errors: [], deferred: 0 });
});
it("pausado: devuelve el cupo, así que ninguno queda diferido con MAIL_BATCH_CAP=1", async () => {
  process.env.MAIL_BATCH_CAP = "1";
  /* tres socios, send siempre lanza pausa → paused: 3, deferred: 0 */
});
it("después de reanudar, una corrida forzada del mismo período manda: la pausa no dejó fila que la dedupe vea", async () => {
  /* primera corrida con send lanzando pausa; segunda con el mismo db (notified vacío) y send ok → sent: 1, alreadyNotified: 0 */
});
```

(`member(n)` es el armado de socio que el archivo ya usa; reusar el suyo.)

- [ ] **Step 2: Correr y ver el rojo.** `npx vitest run tests/treasury-reminder.test.ts`
- [ ] **Step 3: Implementar** el campo y la rama.
- [ ] **Step 4: Verde**, y `npx vitest run tests/reminder-route.test.ts`.
- [ ] **Step 5: Mutación.** Sacar la rama de pausa → la primera prueba queda en rojo (`errors` con dos entradas). Restaurar.
- [ ] **Step 6: Auditoría del diff.** `git diff --stat main -- src/lib/treasury src/lib/mp prisma` muestra **solo** `src/lib/treasury/reminder.ts`.
- [ ] **Step 7: Commit y push.** `feat(treasury): fee reminder counts paused sends apart and refunds the budget`

---

### Task 4: Solicitudes, resumen diario y alerta de reportes

**Modelo:** Sonnet, `xhigh`.

**Files:**
- Modify: `src/lib/applications/cron.ts`, `src/app/api/cron/applications/route.ts` (el valor por defecto del parcial), `src/lib/admin/digest.ts`, `src/lib/reports/notify.ts`
- Test: `tests/applications-cron.test.ts`, `tests/applications-cron-route.test.ts`, `tests/admin-digest.test.ts`, `tests/digest-route.test.ts`, `tests/reports-notify.test.ts`

**Interfaces:**
- Consumes: `isEmailPaused`.
- Produces: `ApplicationsCronResult = { reminded: number; paused: number; expired: number; errors: number }`; `DigestSendSummary.paused: number`.

Comportamiento:
- `applications/cron.ts`: en el `catch` del recordatorio, si `!sent && isEmailPaused(e)` → `paused++` y sigue con la próxima solicitud, sin `errors++`, sin log de error. No se llama a `commitResumeToken` ni se sella `remindedAt` (ya es así: van después del envío). `paused` viaja también en el parcial de `ApplicationsCronFailure` y en el valor por defecto de la ruta.
- `digest.ts`: en el `catch` por destinatario, si `isEmailPaused(e)` → `s.paused++`, `continue`; antes de `failed++`.
- `reports/notify.ts` (`sendBoardAlert`): la pausa sigue de largo igual que la allowlist, sin `failed++` ni log.

- [ ] **Step 1: Pruebas en rojo.**

```ts
// applications-cron.test.ts
it("recordatorio pausado: no sella remindedAt, no persiste el enlace y no es un error", async () => {
  /* una solicitud en ventana; send lanza { code: "EMAIL_PAUSED" } */
  expect(result).toEqual({ reminded: 0, paused: 1, expired: 0, errors: 0 });
  expect(commitResumeToken).not.toHaveBeenCalled();
  expect(db.application.update).not.toHaveBeenCalled();
});
// admin-digest.test.ts
it("resumen pausado: cuenta paused por destinatario y no failed", async () => {
  /* dos destinatarios, send lanza pausa */ expect(s).toMatchObject({ recipients: 2, sent: 0, paused: 2, failed: 0, errors: [] });
});
// reports-notify.test.ts
it("alerta pausada: no cuenta como fallida", async () => {
  /* dos destinatarios, sendToReport lanza pausa */ expect(out).toEqual({ sent: 0, failed: 0 });
});
```

Actualizar las aserciones exactas existentes de `ApplicationsCronResult` (cinco en `applications-cron.test.ts`, y las de la ruta) sumando `paused: 0`. No se relaja ninguna a `toMatchObject`.

- [ ] **Step 2: Correr y ver el rojo.**
- [ ] **Step 3: Implementar** los tres archivos y el valor por defecto de la ruta.
- [ ] **Step 4: Verde** en las cinco suites.
- [ ] **Step 5: Mutación.** Sacar la rama de `applications/cron.ts` → la prueba nueva queda en rojo (`errors: 1`). Restaurar.
- [ ] **Step 6: Commit y push.** `feat(email): application reminder, board digest and report alert count paused sends apart`

**Corte desplegable.** Con las Tasks 1 a 4 en la rama, los dos recordatorios ya no salen y sus corridas cierran en verde. Si el tiempo no alcanzara para lo que sigue antes del lunes 30/11 a las 10:00, se avisa a la coordinadora con este punto: la decisión de desplegar en dos partes es de Mariano.

---

### Task 5: La action que pausa y reanuda

**Modelo:** Opus, `xhigh` (endpoint que decide si un correo sale).

**Files:**
- Modify: `src/app/admin/configuracion/actions.ts`
- Test: `tests/email-pause-action.test.ts` (nuevo), `tests/config-actions.test.ts`

**Interfaces:**
- Consumes: `isPausableEmailKind`, `emailPauseKey`, `resolvePause`.
- Produces:

```ts
export async function setEmailPauseAction(raw: unknown): Promise<{ error?: string }>;
// raw esperado: { kind: PausableEmailKind; paused: boolean }
```

Comportamiento, en este orden: `requireSuperadmin()` (si falla devuelve su `error`, sin leer ni escribir); validar con zod que `raw` sea `{ kind: string, paused: boolean }` y que `isPausableEmailKind(kind)` (si no: `{ error: "Ese correo no se puede pausar." }`); leer la fila; `from = resolvePause(kind, fila?.value)`; si `from === paused` no escribe ni audita y redirige igual; si cambia, `upsert` con `value: paused` y `updatedBy: actor.actorId`, y después `audit({ userId, action: paused ? "email_pause" : "email_resume", entity: "configuration", entityId: emailPauseKey(kind), detail: { kind, from, to: paused }, ip })` con la IP de `x-real-ip`. Termina con `redirect("/admin/configuracion?tab=avisos&correo=" + (paused ? "pausado" : "reanudado"))`. No invalida ninguna caché: nada cacheado lee estas claves.

- [ ] **Step 1: Pruebas en rojo** (`tests/email-pause-action.test.ts`, con los mocks de `tests/config-actions-auth.test.ts` como molde):

```ts
it("sin superadmin: rechaza sin leer, escribir, auditar ni redirigir", async () => { /* … */ });
it.each(["receipt", "reregistration_call", "withdrawal_declared", "", "__proto__"])("rechaza %j: no es uno de los cuatro", async (kind) => {
  expect(await setEmailPauseAction({ kind, paused: true })).toEqual({ error: "Ese correo no se puede pausar." });
  expect(prismaMock.configuration.upsert).not.toHaveBeenCalled();
});
it("rechaza un pedido mal formado (paused no booleano, raw nulo)", async () => { /* "on", 1, undefined, null */ });
it("reanudar un recordatorio sin fila: escribe false y asienta email_resume con from de fábrica", async () => {
  await setEmailPauseAction({ kind: "fee_reminder", paused: false });
  expect(prismaMock.configuration.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { key: "correo_pausado:fee_reminder" }, create: expect.objectContaining({ value: false, updatedBy: 7 }) }));
  expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "email_resume", entityId: "correo_pausado:fee_reminder", detail: { kind: "fee_reminder", from: true, to: false } }));
  expect(redirect).toHaveBeenCalledWith("/admin/configuracion?tab=avisos&correo=reanudado");
});
it("pausar un recordatorio que ya está pausado de fábrica: ni escribe ni asienta", async () => { /* upsert y audit sin llamar */ });
it("pausar el resumen diario: escribe true y asienta email_pause", async () => { /* … */ });
```

En `tests/config-actions.test.ts`:

```ts
it("guardar las 9 claves no toca ninguna clave de pausa, tampoco si el POST trae campos de más", async () => {
  /* form con las 9 + append("correo_pausado:fee_reminder", "false") + append("kind", "fee_reminder") */
  for (const call of prismaMock.configuration.upsert.mock.calls) expect(call[0].where.key.startsWith("correo_pausado:")).toBe(false);
});
```

- [ ] **Step 2: Correr y ver el rojo.**
- [ ] **Step 3: Implementar `setEmailPauseAction`.**
- [ ] **Step 4: Verde**, y `npx vitest run tests/config-actions.test.ts tests/config-actions-auth.test.ts`.
- [ ] **Step 5: Mutación.** Sacar el `requireSuperadmin` de la action nueva → la primera prueba queda en rojo. Restaurar.
- [ ] **Step 6: Commit y push.** `feat(config): superadmin action to pause or resume an e-mail kind, audited`

---

### Task 6: La grilla en Configuración → Avisos

**Modelo:** Sonnet, `xhigh`.

**Files:**
- Create: `src/lib/admin/email-pause-view.ts`, `src/app/admin/configuracion/email-pause-grid.tsx`
- Modify: `src/app/admin/configuracion/page.tsx`, `config-tabs.tsx`, `config-form.tsx`, `status-strip.tsx`
- Test: `tests/email-pause-view.test.ts` (nuevo), `tests/email-pause-grid.test.tsx` o el estilo de render que ya use el repo para componentes (ver `tests/admin-health-screen.test.ts`), `tests/section-tabs.test.ts` (tiene que seguir pasando)

**Interfaces:**
- Consumes: `emailPauses.list()`, `PAUSABLE_EMAILS`, `ALWAYS_ON_EMAIL_GROUPS`, `setEmailPauseAction`.
- Produces (`email-pause-view.ts`, puro):

```ts
export function nextFeeReminderAt(now: Date): Date;
// El último día civil argentino del mes a las 10:00 de Argentina (13:00 UTC); si ya pasó, el del mes siguiente.
export type EmailPauseRow = { kind: PausableEmailKind; label: string; when: string; to: string; paused: boolean; pausedNote: string | null; nextNote: string | null };
export function buildEmailPauseRows(states: EmailPauseState[], userNames: Map<number, string>, now: Date): EmailPauseRow[];
// pausedNote: null si está activo; "Pausado de fábrica" si !explicit; "Pausado el DD/MM/AAAA por {nombre}" si explicit ("por una cuenta que ya no existe" si el id no está en el mapa).
// nextNote: sólo para fee_reminder: "Próximo envío: lunes 30/11/2026 a las 10:00" y, pausado, se le agrega " · no va a salir".
```

Pantalla (ver la maqueta, pantalla 1 y 2):
- `page.tsx` llama a `emailPauses.list()`, busca los nombres de los `updatedBy` en `User`, arma las filas y se las pasa a la grilla. Con `sp.correo === "pausado" | "reanudado"` muestra `FormMessage kind="success" box` "Envío pausado." / "Envío reanudado."
- La grilla va **arriba** del bloque "Avisos internos", dentro del panel `avisos`. Como ese panel vive dentro del `<form>` de 9 claves, la grilla **no agrega ningún campo con `name`** y sus controles son `<button type="button">`. Llega a `ConfigForm` como un `ReactNode` (igual que `tesoreria` y `feriados` llegan a `ConfigTabs`).
- Cada fila: `<button type="button" role="switch" aria-checked={!paused} aria-label={label}>` con objetivo ≥ 44 px, nombre, "cuándo · a quién", notas, y el estado en texto ("Activo" con `--success`; "Pausado" neutro, nunca ámbar).
- Pausar: llama a la action dentro de `startTransition`. Reanudar: abre el `Dialog` de `@/components/ui/dialog` con el título `¿Reanudar "{label}"?`, el texto "Desde ahora vuelve a salir. Lo que no salió mientras estuvo pausado no se manda." y los botones "Cancelar" y "Reanudar". Si la action devuelve `error`, se muestra con `FormMessage kind="error"` en la grilla. Mientras hay una llamada en curso, los interruptores quedan deshabilitados.
- Debajo: `<details>` "Siempre activos (22)" con los tres grupos, su motivo y sus nombres, sin interruptor.
- `PanelHeader` del bloque: título "Correos que manda el sistema", descripción "Un correo pausado no sale y no se manda después al reanudar. Cuántos no salieron lo dice cada tarea en Salud. El cambio aplica al instante."
- `status-strip.tsx`: sexta tarjeta "Correos pausados", valor "N de 4" o "Ninguno", `href="?tab=avisos"`, `warning: false` siempre. La grilla de tarjetas pasa a acomodar seis (`xl:grid-cols-6`, o tres columnas en dos filas si a 1280 px el valor se corta: decidirlo mirando el navegador).

- [ ] **Step 1: Pruebas en rojo** de `email-pause-view.ts`:

```ts
it.each([
  ["2026-11-28T15:00:00Z", "2026-11-30T13:00:00.000Z"],   // sábado 28/11 → lunes 30/11 10:00 AR
  ["2026-11-30T12:59:00Z", "2026-11-30T13:00:00.000Z"],   // el mismo día, antes de las 10:00
  ["2026-11-30T13:00:01Z", "2026-12-31T13:00:00.000Z"],   // pasada la hora → el mes que viene
  ["2027-02-01T03:30:00Z", "2027-02-28T13:00:00.000Z"],   // febrero
  ["2026-12-01T02:30:00Z", "2026-12-31T13:00:00.000Z"],   // 30/11 23:30 AR: ya es diciembre en UTC, y el envío del 30 ya pasó
])("nextFeeReminderAt(%s) = %s", (now, expected) => {
  expect(nextFeeReminderAt(new Date(now)).toISOString()).toBe(expected);
});
it("arma las cuatro filas: de fábrica, pausada por alguien, activa", () => {
  /* fee_reminder sin fila → pausedNote "Pausado de fábrica", nextNote "Próximo envío: lunes 30/11/2026 a las 10:00 · no va a salir"
     board_digest explícito true, updatedBy 7 → "Pausado el 28/11/2026 por Ana Ruiz"; con el mapa vacío → "… por una cuenta que ya no existe"
     report_board_alert activo → pausedNote null, nextNote null */
});
```

- [ ] **Step 2: Rojo, implementar, verde.**
- [ ] **Step 3: Prueba de render de la grilla:** muestra las cuatro filas con su `role="switch"` y `aria-checked` correcto, los 22 nombres de siempre activos, y **ningún elemento con atributo `name`** (`expect(html).not.toMatch(/\sname="/)`).
- [ ] **Step 4: Implementar** la grilla, el cableado de `page.tsx`, `config-tabs.tsx`, `config-form.tsx` y la tarjeta.
- [ ] **Step 5: En el navegador** (servidor de desarrollo, base local): Avisos muestra la grilla; pausar el resumen aplica y deja el cartel; reanudar un recordatorio pide confirmación; "Cancelar" no cambia nada; con un cambio sin guardar en "Destinatarios del resumen diario", tocar un interruptor no guarda ese campo ni lo borra; guardar el formulario no cambia ninguna pausa; teclado (Tab, Espacio, Escape en el diálogo) y foco visible; modo oscuro; ancho de teléfono. Captura como prueba.
- [ ] **Step 6: Suite.** `npx vitest run tests/section-tabs.test.ts tests/config-tabs.test.ts tests/config-actions.test.ts` y las nuevas.
- [ ] **Step 7: Commit y push.** `feat(config): e-mail pause grid in the Avisos tab and a status tile`

---

### Task 7: Salud dice que hay correos pausados

**Modelo:** Opus, `xhigh` (las pruebas de salud son finas).

**Files:**
- Modify: `src/lib/admin/health.ts`, `src/components/admin/health-panels.tsx`, `src/app/admin/salud/page.tsx`
- Test: `tests/admin-health.test.ts`, `tests/admin-health-screen.test.ts`

**Interfaces:**
- Consumes: `PAUSABLE_EMAILS`, `EMAIL_PAUSE_KEY_PREFIX`, `emailPauseKey`, `resolvePause` (todo de `kinds.ts`, puro: `health.ts` **no** importa `pauses.ts` ni `@/lib/config`).
- Produces: `HealthDb` gana `"configuration"`; `HealthSnapshot.pausedEmails: Array<{ kind: PausableEmailKind; label: string }>` (los que están pausados hoy, en el orden del catálogo). `HealthVerdict` y `FailedNoticesPanel` reciben `pausedEmails`.

Textos:
- Renglón nuevo, arriba del panel de avisos y solo si hay alguno pausado, con `FormMessage kind="neutral" box` y `role="none"`: "{N} correos pausados: {nombres en minúscula, unidos con coma e «y»}. Cuántos no salieron lo dice cada tarea." (con uno: "1 correo pausado: …") y un enlace "Configuración → Avisos" a `/admin/configuracion?tab=avisos`. No es un `Section` ni lleva `<h2>`.
- Vacío del panel de avisos con alguno pausado: "Ningún aviso falló. Hay correos pausados: los que no salieron por eso no aparecen acá." Sin pausas, el texto de hoy.
- Veredicto verde con alguno pausado: "…Mercado Pago sigue avisando y ningún email falló. Hay correos pausados." Sin pausas, el texto de hoy.
- `health-alerts.ts` **no cambia**: la pausa no genera `act` ni `review`.

- [ ] **Step 1: Pruebas en rojo.**

```ts
// admin-health.test.ts (el doble de configuration honra el where)
it("pausedEmails: sin filas trae los dos recordatorios; con una fila false, uno; una clave ajena no cuenta", async () => { /* … */ });
// admin-health-screen.test.ts
it("con correos pausados no hay ni act ni review por eso", () => {
  expect(healthAlerts(snapshot({ pausedEmails: TWO }), backupOk)).toEqual({ act: [], review: [] });
});
it("el renglón nombra los pausados y enlaza a Configuración → Avisos", () => { /* render de la pestaña Correo */ });
it("con pausas, el veredicto verde y el vacío de avisos no afirman que salió todo", () => {
  /* no contiene "no quedó ningún email sin salir" ni "Todos los avisos salieron" */
});
it("siguen siendo siete paneles", () => { /* la aserción existente de los 7 h2, con pausedEmails cargado */ });
```

El `snapshot()` base de `admin-health-screen.test.ts` gana `pausedEmails: []`: sin pausas, todas las aserciones existentes quedan iguales.

- [ ] **Step 2: Rojo, implementar, verde** en las dos suites y en `tests/salud-tabs.test.ts`.
- [ ] **Step 3: En el navegador:** con los dos recordatorios de fábrica, Salud → Correo muestra el renglón y el banner sigue sin rojo ni pendientes por la pausa.
- [ ] **Step 4: Commit y push.** `feat(health): neutral line for paused e-mail kinds; empty states stop claiming everything was sent`

---

### Task 8: Gestión manual deja de decir que el recordatorio sale solo

**Modelo:** Sonnet, `high`.

**Files:**
- Modify: `src/app/admin/tesoreria/deudores/gestion-manual/page.tsx`, `sheet.tsx`
- Test: `tests/treasury-manual-collection.test.ts` (o el archivo de render de esa hoja, si existe aparte)

**Interfaces:**
- Consumes: `emailPauses.isPaused("fee_reminder")`.
- Produces: `ManualCollectionSheet` gana la prop `reminderPaused: boolean`.

Textos con `reminderPaused`:
- Estado vacío: "Todos los socios con deuda tienen una casilla de correo utilizable, pero el recordatorio por mail está pausado: hoy no le llega a nadie."
- Bajada del encabezado de la página, una oración más: "El recordatorio por mail está pausado: hoy no le llega a nadie, tampoco a quienes tienen casilla."

Sin pausa, los dos textos quedan como hoy. La lista no cambia. Si la lectura de la pausa falla, la página no se cae: trata el recordatorio como pausado (es lo que haría el mailer).

- [ ] **Step 1: Prueba en rojo:** el estado vacío con `reminderPaused` dice "está pausado" y no dice "les llega solo"; sin pausa, dice lo de hoy.
- [ ] **Step 2: Implementar, verde.**
- [ ] **Step 3: Commit y push.** `fix(treasury-ui): manual collection sheet says when the fee reminder is paused`

---

### Task 9: Documentación, revisión de la rama y verificación completa

**Modelo:** documentación con Sonnet `high`; revisión de toda la rama con **Fable en `high`** (rama sensible); correcciones con Opus `xhigh`.

**Files:**
- Modify: `docs/manuales/usuario/M1-manual-del-operador.md` (§12, Configuración, Salud), `docs/manuales/tecnica/T3-…` (§3, §6, §8), `T5-…` (§8.1, §9), `T7-…` (§9), `docs/mapa/2-…`, `6-…`, `9-…` y `README.md` del mapa, `docs/05-flujos-funcionales.md` §9, `docs/11-…` (escotillas de los crons), `docs/infra/runbook.md` (si nombra qué dice la corrida del recordatorio), `CLAUDE.md`
- Create: captura de la pestaña Avisos en `docs/manuales/img/m1/` y su entrada en `scripts/docs/capture-plan.ts`; `.superpowers/sdd/2026-11-28-pausa-correos/verificacion.md`

- [ ] **Step 1: Manuales y mapas.** Qué correos se pueden pausar y cómo; que los recordatorios nacen pausados; qué dice cada corrida (`paused`); los asientos `email_pause` / `email_resume`; la tabla de claves de `Configuration` con "si falta"; que `?force=1` después de reanudar manda el recordatorio. Corregir los dos hallazgos de la spec §10 (lista blanca; emisor de `loginEmail*` en el mapa 6). Captura con datos inventados (`docs/manuales/img/SIEMBRA.md`), `npm run docs:build`. Markdown, PNG y Word en el mismo commit.
- [ ] **Step 2: `CLAUDE.md`.** Un apartado corto "Patrones que estrenó la pausa de correos" (la clave sale de la plantilla; la guarda tira con código propio y no deja fila; clave ausente = valor de fábrica; reanudar escribe `false`) y la corrección de lo que dice sobre `EMAIL_ALLOWLIST`. "Prioridad actual" se actualiza al cerrar, después del despliegue.
- [ ] **Step 3: Revisión de toda la rama** contra la spec y este plan. Corregir y volver a revisar hasta que quede limpia.
- [ ] **Step 4: Verificación completa**, con la salida a la vista:
  - `npm run lint`
  - `npx tsc --noEmit`
  - `npm test`, con el conteo comparado contra la línea de base de `main`
  - `npm run test:integration` (con el turno)
  - `npm run build`
  - `git diff --stat main...HEAD` contra la lista de archivos de la spec §12; `git diff --stat main...HEAD -- src/lib/treasury src/lib/mp prisma` muestra **solo** `src/lib/treasury/reminder.ts`
  - En el navegador, base local: los estados de las Tasks 6, 7 y 8, y una corrida local de cada cron con `curl` (`docs/infra/runbook.md` y `docs/11`): `reminder` con `?force=1` da 200 con `sent: 0` y `paused` > 0 sin escribir filas en `notifications`; reanudado, la misma corrida manda (transporte de consola o las dos direcciones de prueba); `applications` da 200 con `paused`
  - Las cinco líneas de "Review Focus", cada una con su prueba nombrada
- [ ] **Step 5: Informe** en `.superpowers/sdd/2026-11-28-pausa-correos/verificacion.md`: cada punto con su resultado real, incluidos los que fallaron.
- [ ] **Step 6: Commit y push.** Avisar a la coordinadora con el commit. Sigue el paso 7 del proceso (unir, Freno 2, desplegar, comprobar en producción en solo lectura, bitácora, "Prioridad actual").

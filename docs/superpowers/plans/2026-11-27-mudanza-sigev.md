# Mudanza de SIGeV a un usuario propio: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dejar en el repo todo lo que hace falta para que SIGeV corra en el servidor compartido como el usuario `sigev` (su PM2, su crontab, su script de despliegue, sus dos backups, su archivo de Nginx y un runbook único con pruebas), y después hacer la mudanza en el servidor, fase por fase. Cada fase avanza solo si la anterior quedó en verde, con un aviso a Mariano en cada una (ver "Luz verde de Mariano", más abajo). El sitio, la base, los archivos subidos y Mercado Pago quedan donde están.

**Architecture:** Una carpeta nueva `deploy/` con cinco tipos de archivo (PM2, crontab, script de despliegue, backups, Nginx) y `docs/infra/runbook.md` como único lugar con los comandos del servidor. `tests/deploy-files.test.ts` vigila todo eso: lee los archivos como texto y además corre de verdad, con programas de mentira, `deploy.sh`, los dos scripts de backup y el script del corte. La sección de la mudanza del runbook se genera de la spec con un script, para que ningún bloque de comandos cambie al copiarlo. El resto de la documentación deja de traer comandos y remite al runbook.

**Tech Stack:** bash (Git for Windows en la PC, Ubuntu 22.04 en el servidor), PM2 6, cron, gpg, rclone, Nginx 1.18, MariaDB 10.11, vitest 4 (`npm test`), Next.js 16.3.1 (solo cambia el script `start`). Sin migración, sin dependencias nuevas, sin cambios de código en `src/` salvo dos comentarios.

**Spec:** `docs/superpowers/specs/2026-11-27-mudanza-sigev-design.md` (aprobada por Mariano el 28/11/2026, commit `8bbe621`; su sección 13 lista lo que se ajustó después de la aprobación, y donde contradice al resto de la spec, vale la 13). **Se lee entera antes de la Parte 0.** Este plan no rediseña nada: la convierte en tareas. Si algo de la spec no se puede hacer como dice, no se arregla en silencio: se frena y se le muestra a Mariano.

**Rama:** `claude/mudanza-sigev-af9655`, en la carpeta de trabajo `C:\git\ciudadela\.claude\worktrees\mudanza-sigev-af9655`.

**Quién ejecuta:** la sesión de la mudanza, cuando la coordinadora le dé el turno de código (`docs/proceso-de-trabajo.md`, paso 6). El turno incluye la unión a `main` y las fases del servidor.

## Luz verde de Mariano (28/11/2026)

El 28/11/2026, después de aprobar la spec, Mariano escribió en la sesión de la mudanza, textual:

> "Yo me voy a dormir. Tienes luz verde, habiendo visto las specs confío en que harás bien el plan de implementación así que una vez que lo tengas y todo esté en verde arranca. No esperes mi okey, ya lo tienes. Y el resto de las tareas también, continúa sin mi. Siempre que todo de verde continúa"

Qué quiere decir para este plan (es lo mismo que dice la spec, sección 13, punto 1):

- **Avanza sin esperar su OK, mientras todo esté en verde:** el turno de código (Parte 1), la verificación completa (Tarea 12), la unión a `main` (Tarea 13) y las fases del servidor (Parte 2 y fase G). Donde la spec o el runbook dicen que una fase lleva "un OK de Mariano", vale esto, salvo para la fase C, el paso E3 y la fase H (abajo).
- **En cada fase se le manda igual el aviso al teléfono**, con lo que se hizo y lo que sigue.
- **"En verde" es todo esto a la vez:** cada bloque terminó sin error y sin una línea `FRENAR`; cada "Esperado" de la tarea dio lo que dice; el `diff` de las fotos muestra solo lo esperado para esa fase; y se cumplen las reglas del reloj. **Si algo no da verde, se frena, no se improvisa y se le avisa.** Un freno no se levanta solo: lo levanta Mariano.
- **Dos cosas solo las puede hacer él, y por eso sí detienen:** pegar en GitHub la clave pública nueva (paso A2: sin eso no hay clon) y entrar al panel a probar (paso B5). Por eso **el corte (fase B) y todo lo que viene después se hacen con Mariano presente**. Mientras duerme, la sesión llega **como máximo** hasta generar la clave en A2 (su primer bloque) y dejarle la línea pública lista; ahí espera.
- **Las reglas de horario de la spec siguen valiendo todas:** a más de 30 minutos de cualquier tarea programada, nunca el día 1, C y E el mismo día que B, E antes de las 04:00, F después de E.
- **La fase C y el paso E3 esperan su sí en el momento.** La fase C conserva su comprobación previa (C1 y la guarda de C2) y su OK explícito y aparte (decisión del 27/11: `pm2 delete sigev` y `pm2 save` en el PM2 de root); lo mismo E3, que cambia el crontab de root. Las dos se hacen el mismo día que B, con él presente (spec, sección 13, punto 1, corregido en la revisión de la rama).
- **La fase H no cambia** (lectura conservadora: la luz verde se dio para el día del corte, y H borra para siempre): a los 7 días, con su confirmación de que tiene las credenciales, su elección de lo que se borra y su OK sobre la lista.
- **Lo que hace solo él, además:** pedir que nadie publique desde A6 hasta el final de D, mirar el registro DNS en Cloudflare después de F, y borrar en GitHub la deploy key vieja en H.

## Modelos

Toda la tarea es sensible (despliegue, cron, backup y un servidor compartido), así que **todo va en esfuerzo Extra** (`effort: "xhigh"`). Es la regla de `docs/proceso-de-trabajo.md` aplicada acá:

| Etapa | Modelo | Esfuerzo |
|---|---|---|
| Código de una tarea simple o media | Sonnet (`model: "sonnet"`) | Extra (`effort: "xhigh"`) |
| Código de una tarea difícil (ante la duda, es difícil) | Opus (`model: "opus"`) | Extra |
| Revisión de cada tarea | Opus | Extra |
| Correcciones | Opus | Extra |
| Revisión de toda la rama (Tarea 12) y del cambio de Nginx (Tarea 20) | Fable (`model: "fable"`) | Alto (`effort: "high"`) |

| Tarea | Modelo del código | Por qué |
|---|---|---|
| 1. Andamiaje de pruebas, `.gitattributes`, ecosystem, `npm start` | Sonnet | Media: el contenido está dado entero |
| 2. Crontab | Sonnet | Simple: el archivo está dado entero y las pruebas son de texto |
| 3. `deploy.sh` | Opus | Difícil: es el script que despliega producción |
| 4. Backup nocturno | Opus | Difícil: vuelca también las bases de CB Infra y de sir |
| 5. Backup previo | Opus | Difícil (ante la duda): corre como root y decide si un backup vale |
| 6. Archivo de Nginx | Sonnet | Simple: copia exacta más una `location` |
| 7. Runbook | Opus | Difícil: son los comandos de root en un servidor compartido |
| 8. `docs/10` y `docs/11` | Sonnet | Media: cada texto nuevo está dado |
| 9. Manuales y Word | Sonnet | Media: cada texto nuevo está dado |
| 10. Resto de la documentación y dos comentarios de `src/` | Sonnet | Media: cada texto nuevo está dado |
| 11. Verificación local (el ingreso detrás de un proxy, el volcado de verdad) | Opus | Difícil: hay que leer bien lo que pasa |
| 12. Revisión de la rama y verificación completa | Fable en Alto la revisión; Opus las correcciones | Regla del proceso para una rama sensible |

Las fases del servidor (Tareas 14 a 24) las hace la sesión principal, sin subagentes de código: copia bloques del runbook y los corre, cada fase solo si la anterior quedó en verde ("Luz verde de Mariano", arriba).

## Global Constraints

- **No se toca:** `src/lib/treasury`, `src/lib/mp`, `prisma`. En el resto de `src/` solo cambian dos archivos y solo en líneas de comentario: `src/lib/admin/health-backup.ts` y `src/app/api/cron/accrual/route.ts` (Tarea 10).
- **Nunca `git add -A` ni `git add .`**: se agregan los archivos por nombre. La lista completa de archivos de la rama está al final del plan.
- **Prueba primero.** Cada prueba se escribe, se corre y se ve fallar por el motivo esperado; recién entonces se escribe el archivo. En las tareas 2 a 7, además, una **mutación**: se rompe a propósito lo que la prueba cuida, se ve la prueba en rojo y se restaura (`git checkout -- <archivo>` o deshacer la edición). La mutación se anota en `progress.md`.
- **Los archivos de `deploy/` y los textos de este plan se copian tal cual.** Los scripts y las pruebas de este plan ya se corrieron en la PC antes de escribirlo: si una prueba falla, lo primero que se revisa es si el archivo quedó igual al del plan.
- **Ningún secreto, hash ni dato personal** en el repo, en el chat ni en un log. Ningún comando que muestre un `.env`, la cabecera de las tareas ni `pm2 jlist` crudo.
- **Idioma:** documentación, comentarios y mensajes de los scripts en castellano de Argentina; nombres de código y mensajes de commit en inglés. Cada commit termina con la línea `Co-Authored-By:` de la sesión que lo hace.
- **Commit y push de la rama después de cada tarea** (hay cortes de luz): `git push -u origin claude/mudanza-sigev-af9655`. Si se rompe el índice de git: `mv .git/index .git/index.roto && git reset`, y después leer `progress.md` y `git log` antes de seguir.
- **Avance:** `.superpowers/sdd/2026-11-27-mudanza-sigev/progress.md` (fuera de git). Las fotos del servidor van en la misma carpeta: `.superpowers/sdd/2026-11-27-mudanza-sigev/fotos/` (una sola carpeta para todo; así lo dice el bloque de la foto de la spec §6.0 desde su sección 13).
- **Las pruebas necesitan bash y gpg.** En Windows los trae Git for Windows. Sin ellos las pruebas que corren scripts se saltean con un nombre que lo dice: en esta tarea **no se aceptan salteadas por ese motivo**. Las únicas dos que se saltean en Windows son las de permisos (`644` y `600`), que se comprueban en el servidor en la fase E1.
- **Conteo de pruebas:** el archivo nuevo suma **74 pruebas** (en Windows, 72 pasan y 2 se saltean). La línea de base se mide en la Parte 0 y el cierre tiene que dar exactamente la base más eso.
- **En el servidor, los comandos se copian del runbook ya unido a `main`** (`docs/infra/runbook.md`, sección 3), nunca de este plan ni de memoria. Este plan nombra cada paso; no vuelve a copiar sus bloques.

## Estructura de archivos

| Archivo | Qué es | Tarea |
|---|---|---|
| `tests/deploy-files.test.ts` (crear) | Las pruebas de `deploy/`, del runbook y de `docs/10` y `docs/11` | 1 a 8 |
| `.gitattributes` (modificar) | Fin de línea LF para `.crontab`, `.cjs` y el archivo de Nginx | 1 |
| `deploy/ecosystem.config.cjs` (crear) | La app en el PM2 de `sigev`: una instancia, `127.0.0.1:3006` | 1 |
| `package.json` (modificar) | `start` con `-H 127.0.0.1` | 1 |
| `deploy/cron/sigev.crontab` (crear) | Las cinco tareas, por `127.0.0.1:3006` | 2 |
| `deploy/scripts/deploy.sh` (crear) y `deploy.sh` (borrar) | El script de despliegue | 3 |
| `deploy/backup/sigev-backup.sh` (mover desde `scripts/backup.sh` y cambiar) | El backup nocturno, con los seis cambios de la spec §5.1 y el séptimo de su sección 13 | 4 |
| `deploy/backup/sigev-backup-predeploy.sh` (crear) | El backup previo a cada despliegue | 5 |
| `deploy/nginx/vecinalciudadela.ar.conf` (crear) | El archivo del servidor más `location /api/cron/` | 6 |
| `docs/infra/runbook.md` (crear) | El runbook: reglas, foto, la mudanza y la operación | 7 |
| `docs/10-…md`, `docs/11-…md` (modificar) | Dejan de traer comandos viejos y remiten al runbook | 8 |
| `docs/manuales/**` (modificar) y sus siete Word | T3 entero y menciones en R2, T1, T2, T4, T5, T7 y HALLAZGOS | 9 |
| `docs/mapa/*`, `docs/03` a `docs/09`, `README.md`, `CLAUDE.md`, `docs/proceso-de-trabajo.md`, `.env.example`, dos comentarios de `src/` (modificar) | El resto de la documentación | 10 |
| `.superpowers/sdd/2026-11-27-mudanza-sigev/*` (crear, fuera de git) | Avance e informes | 0, 11, 12 |

---

# Parte 0. Al recibir el turno

**Modelo:** la sesión principal. **Files:** ninguno del repo; se crea `.superpowers/sdd/2026-11-27-mudanza-sigev/progress.md`.

- [ ] **Paso 0.0: Dejar el plan y la spec en la rama**

El borrador del plan quedó commiteado antes de su revisión independiente (`04ad890`). Las correcciones de esa revisión y los ajustes de la spec (su sección 13) pueden estar todavía sin commitear. Se suben antes de empezar, por nombre:

```bash
cd /c/git/ciudadela/.claude/worktrees/mudanza-sigev-af9655
git status --short
git add docs/superpowers/plans/2026-11-27-mudanza-sigev.md docs/superpowers/specs/2026-11-27-mudanza-sigev-design.md
git diff --cached --stat
git commit -m "docs(plan): move plan after its independent review; spec section 13 lists the post-approval adjustments"
git push -u origin claude/mudanza-sigev-af9655
```

Esperado: el primer `git status --short` lista solo esos dos archivos, modificados (` M`), o ninguno si ya estaban commiteados (en ese caso no hay nada que agregar y se sigue). **Cualquier otro archivo modificado o sin seguimiento: se frena y se mira qué es antes de seguir.**

- [ ] **Paso 0.1: Traer `main` y unirlo a la rama**

```bash
cd /c/git/ciudadela/.claude/worktrees/mudanza-sigev-af9655
git status --short
git fetch origin
git log --oneline HEAD..origin/main
git merge origin/main
```

Esperado: `git status --short` sin nada. Si `git log HEAD..origin/main` no lista nada, `main` no se movió desde la spec y el `merge` dice `Already up to date.`

- [ ] **Paso 0.2: Mirar qué cambió en `main` desde que se escribió este plan**

```bash
git diff --stat 2fddbac origin/main -- deploy.sh scripts/backup.sh package.json .gitattributes .env.example CLAUDE.md README.md docs/ src/lib/admin/health-backup.ts src/app/api/cron/ tests/
git diff --stat 2fddbac origin/main -- src/ prisma/ | tail -n 3
```

Esperado si `main` no se movió: solo los archivos de `docs/superpowers/` de esta misma tarea, o nada. **Si aparece cualquier archivo de la lista del final del plan**: los números de línea de las Tareas 8, 9 y 10 ya no valen para ese archivo. Ahí manda el texto de `desde`, `hasta` y `hoy` de cada edición, no el número. Si el cambio contradice un texto nuevo de este plan (por ejemplo, otra sesión reescribió una sección de `docs/10`), se frena y se le muestra a Mariano. Si entró una **migración** nueva (`prisma/migrations/`), se anota en `progress.md` y se le avisa a Mariano **antes de la Parte 2**: el paso A6 de la mudanza frena si la base de producción tiene una migración pendiente, y la spec no dice cómo se sigue en ese caso.

- [ ] **Paso 0.3: `.env`, dependencias y la base de desarrollo**

```bash
test -f .env || cp /c/git/ciudadela/.env .env
test -s .env && echo ".env listo"
npm ci
docker start sigev-db
docker ps --filter name=sigev-db --format '{{.Names}} {{.Status}}'
```

Esperado: `.env listo` (el archivo no se muestra ni se abre), `npm ci` termina sin errores, y `sigev-db Up …`. Si el contenedor no existe, se crea con `docker compose up -d db` desde la carpeta de trabajo.

- [ ] **Paso 0.4: Que estén bash y gpg**

```bash
bash --version | head -n 1
bash -c 'gpg --version | head -n 1'
```

Esperado: `GNU bash, version 5…` y `gpg (GnuPG) 2…`. Si falta alguno, se frena: sin ellos las pruebas de esta tarea se saltean y no prueban nada.

- [ ] **Paso 0.5: Medir la línea de base**

La rama, antes de tocar nada, es `main` más documentos de `docs/superpowers/`. Se comprueba y se mide ahí:

```bash
git diff --stat origin/main..HEAD
npm test 2>&1 | tail -n 8
```

Esperado: el `diff` lista solo archivos de `docs/superpowers/`, y `npm test` termina en verde. Se anotan en `progress.md` los dos números tal cual salen: `Test Files  N passed | M skipped (T)` y `Tests  N passed | M skipped (T)`. Son la base contra la que se compara en la Tarea 12.

- [ ] **Paso 0.6: Crear el registro de avance**

Crear `.superpowers/sdd/2026-11-27-mudanza-sigev/progress.md` con este contenido, completando lo que está entre corchetes:

```markdown
# Mudanza de SIGeV: avance

Plan: docs/superpowers/plans/2026-11-27-mudanza-sigev.md
Rama: claude/mudanza-sigev-af9655
Turno recibido: [fecha y hora]
origin/main al empezar: [commit]
Línea de base (npm test): [Test Files …] / [Tests …]
Migraciones nuevas en main desde 2fddbac: [ninguna, o cuáles]

## Tareas del repo
| Tarea | Estado | Commit | Mutación comprobada | Revisión |
|---|---|---|---|---|

## Fases del servidor
| Fase | Aviso a Mariano (hora) y si estaba presente | Empezó | Terminó | En verde (sí, o qué frenó) | Foto: diferencias | Bitácora |
|---|---|---|---|---|---|---|

## Dudas y decisiones tomadas
```

---

# Parte 1. El repo

## Task 1: Andamiaje de pruebas, `.gitattributes`, `deploy/ecosystem.config.cjs` y `npm start`

**Modelo:** Sonnet, esfuerzo Extra. Revisión: Opus, Extra.

**Files:**
- Create: `tests/deploy-files.test.ts`
- Modify: `.gitattributes` (hoy una línea: `*.sh text eol=lf`)
- Create: `deploy/ecosystem.config.cjs`
- Modify: `package.json` (línea 8, el script `start`)

**Interfaces:**
- Produces: en `tests/deploy-files.test.ts`, los ayudantes que usan todas las tareas siguientes: `RAIZ`, `leer`, `existe`, `sinComentarios`, `paraBash`, `BASH`, `GPG`, `WINDOWS`, `conBash`, `conGpg`, `bash`, `enCarpetaTemporal`, `programasDeMentira` y `secciones`. Hasta la Tarea 7 algunos quedan sin usar: `npm run lint` puede avisar de variables sin usar (aviso, no error). Al final de la Tarea 8 no queda ninguno.

- [ ] **Paso 1: Escribir las pruebas**

Crear `tests/deploy-files.test.ts` con este contenido exacto:

````ts
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// Los archivos de despliegue (deploy/) y el runbook (docs/infra/runbook.md). Se
// prueban acá porque un error en ellos se descubre recién en el servidor, que
// es compartido con los sistemas de otras personas, y no hay CI.
//
// Varias pruebas corren bash de verdad: `bash -n`, los dos scripts de backup,
// deploy.sh y el script del corte, estos con programas de mentira adelante en el
// PATH. En Windows `bash` puede ser el lanzador de WSL (que falla sin
// distribución): se busca primero el de Git for Windows. Sin bash, o sin gpg
// para los de backup, esas pruebas se saltean con un nombre que lo dice. Las
// aserciones de permisos se saltean además en Windows, donde chmod no hace nada.

// En Windows cada arranque de bash es lento, y más con el resto de la suite al
// lado: con el límite de 5 s por defecto fallarían por demora y no por error.
vi.setConfig({ testTimeout: 120_000 });

const RAIZ = path.resolve(import.meta.dirname, "..");
/** Un archivo del repo como texto, con los fines de línea de Windows normalizados. */
const leer = (...partes: string[]) => readFileSync(path.join(RAIZ, ...partes), "utf8").replaceAll("\r\n", "\n");
const existe = (...partes: string[]) => existsSync(path.join(RAIZ, ...partes));
/** Un script de shell o un crontab sin sus líneas de comentario: lo que de verdad se ejecuta. */
const sinComentarios = (texto: string) =>
  texto
    .split("\n")
    .filter((linea) => !/^\s*#/.test(linea))
    .join("\n");
/** La ruta de un archivo del repo como la entiende bash, también el de Git for Windows. */
const paraBash = (...partes: string[]) => path.join(RAIZ, ...partes).replaceAll("\\", "/");

/** Un bash que funcione, o null. */
function buscarBash(): string | null {
  const candidatos: string[] = [];
  if (process.platform === "win32") {
    // git --exec-path → <Git>/mingw64/libexec/git-core; bin/bash.exe arma el PATH con sed, awk, etc.
    const git = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
    if (git.status === 0) candidatos.push(path.resolve(git.stdout.trim(), "../../../bin/bash.exe"));
    candidatos.push("C:\\Program Files\\Git\\bin\\bash.exe");
  }
  candidatos.push("bash");
  for (const candidato of candidatos) {
    if (candidato !== "bash" && !existsSync(candidato)) continue;
    const prueba = spawnSync(candidato, ["-c", "echo ok"], { encoding: "utf8" });
    if (prueba.status === 0 && prueba.stdout.trim() === "ok") return candidato;
  }
  return null;
}

const BASH = buscarBash();
const GPG = BASH !== null && spawnSync(BASH, ["-c", "gpg --version"], { encoding: "utf8" }).status === 0;
const WINDOWS = process.platform === "win32";

const conBash = (nombre: string) => (BASH ? nombre : `${nombre} (SE SALTEA: no se encontró bash)`);
const conGpg = (nombre: string) => (BASH && GPG ? nombre : `${nombre} (SE SALTEA: no se encontró ${BASH ? "gpg" : "bash"})`);

type Corrida = { status: number | null; stdout: string; stderr: string };

/** Corre un script de bash en una carpeta, con variables de entorno de más. */
function bash(script: string, cwd: string, env: Record<string, string> = {}): Corrida {
  const r = spawnSync(BASH!, ["-c", script], { cwd, encoding: "utf8", env: { ...process.env, ...env } });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** Una carpeta temporal para una prueba; se borra al terminar. */
function enCarpetaTemporal<T>(prueba: (carpeta: string) => T): T {
  const carpeta = mkdtempSync(path.join(tmpdir(), "sigev-deploy-"));
  try {
    return prueba(carpeta);
  } finally {
    rmSync(carpeta, { recursive: true, force: true });
  }
}

/** Deja en `carpeta/bin` programas de mentira (scripts de bash), para ponerlos adelante en el PATH. */
function programasDeMentira(carpeta: string, programas: Record<string, string>) {
  mkdirSync(path.join(carpeta, "bin"), { recursive: true });
  for (const [nombre, cuerpo] of Object.entries(programas)) {
    writeFileSync(path.join(carpeta, "bin", nombre), `#!/usr/bin/env bash\n${cuerpo}\n`, { mode: 0o755 });
  }
}

/** Parte una salida con marcas `@@nombre` en secciones: { nombre: [líneas] }. */
function secciones(salida: string): Record<string, string[]> {
  const resultado: Record<string, string[]> = {};
  let actual = "";
  for (const linea of salida.replaceAll("\r\n", "\n").split("\n")) {
    if (linea.startsWith("@@")) {
      actual = linea.slice(2);
      resultado[actual] = [];
    } else if (actual && linea !== "") resultado[actual].push(linea);
  }
  return resultado;
}

// ───────────────────────────── .gitattributes ─────────────────────────────

describe("archivos de deploy/: fin de línea LF", () => {
  it(".gitattributes fuerza LF en los scripts, el crontab, el ecosystem y el archivo de Nginx", () => {
    const atributos = leer(".gitattributes");

    expect(atributos).toMatch(/^\*\.sh\s+text\s+eol=lf$/m);
    expect(atributos).toMatch(/^\*\.crontab\s+text\s+eol=lf$/m);
    expect(atributos).toMatch(/^\*\.cjs\s+text\s+eol=lf$/m);
    expect(atributos).toMatch(/^deploy\/nginx\/\*\.conf\s+text\s+eol=lf$/m);
  });

  it("ningún archivo de deploy/ tiene fin de línea de Windows (un crontab con \\r rompe las líneas)", () => {
    const archivos: string[] = [];
    const recorrer = (carpeta: string) => {
      for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
        const ruta = path.join(carpeta, entrada.name);
        if (entrada.isDirectory()) recorrer(ruta);
        else archivos.push(ruta);
      }
    };
    recorrer(path.join(RAIZ, "deploy"));

    expect(archivos.length).toBeGreaterThan(0);
    for (const archivo of archivos) expect(readFileSync(archivo, "utf8"), archivo).not.toContain("\r");
  });
});

// ───────────────────────────── ecosystem ─────────────────────────────

describe("deploy/ecosystem.config.cjs", () => {
  const require = createRequire(import.meta.url);
  const { apps } = require(path.join(RAIZ, "deploy", "ecosystem.config.cjs")) as {
    apps: Array<Record<string, unknown> & { args: string; env?: Record<string, string> }>;
  };

  it("una sola app, sigev, en modo fork y con una sola instancia, desde /srv/sigev/app", () => {
    expect(apps).toHaveLength(1);
    const [app] = apps;
    expect(app.name).toBe("sigev");
    expect(app.cwd).toBe("/srv/sigev/app");
    expect(app.script).toBe("node_modules/next/dist/bin/next");
    // Los candados por DNI y por socio y los limitadores viven en la memoria del proceso (docs/03).
    expect(app.exec_mode).toBe("fork");
    expect(app.instances).toBe(1);
    expect(app.max_memory_restart).toBe("1G");
    expect(app.env?.NODE_ENV).toBe("production");
  });

  it("atiende solo en 127.0.0.1:3006: nunca 0.0.0.0 ni localhost", () => {
    const [app] = apps;
    // `-H 127.0.0.1` literal: Next arma con ese valor el origen interno al que se pide
    // a sí mismo la página de un redirect() de server action (el ingreso, por ejemplo).
    expect(app.args).toBe("start -p 3006 -H 127.0.0.1");
    expect(app.args).not.toMatch(/0\.0\.0\.0|localhost/);
  });

  it("ningún secreto en env: los secretos están en el .env", () => {
    expect(Object.keys(apps[0].env ?? {}).sort()).toEqual(["NEXT_TELEMETRY_DISABLED", "NODE_ENV"]);
    expect(Object.keys(apps[0]).filter((k) => k.startsWith("env"))).toEqual(["env"]);
  });

  it("package.json#scripts.start usa el mismo puerto y el mismo host que PM2", () => {
    const start = (JSON.parse(leer("package.json")) as { scripts: { start: string } }).scripts.start;
    const puertoYHost = (texto: string) => [/-p (\d+)/.exec(texto)?.[1], /-H (\S+)/.exec(texto)?.[1]];

    expect(start).toBe("next start -p 3006 -H 127.0.0.1");
    expect(puertoYHost(start)).toEqual(puertoYHost(apps[0].args));
  });
});
````

- [ ] **Paso 2: Correr y ver fallar**

```bash
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 15
```

Esperado: FALLA al cargar el archivo, con `Cannot find module` y la ruta de `deploy/ecosystem.config.cjs` (el `require` está al nivel del `describe`).

- [ ] **Paso 3: `.gitattributes`, antes de crear ningún archivo de `deploy/`**

Reemplazar el contenido de `.gitattributes` por:

```text
*.sh text eol=lf
*.crontab text eol=lf
*.cjs text eol=lf
deploy/nginx/*.conf text eol=lf
```

- [ ] **Paso 4: Crear `deploy/ecosystem.config.cjs`**

Contenido completo (el de la spec, §5.1):

````js
// La app en el PM2 del usuario sigev (servicio pm2-sigev; el PM2 de root y sus
// apps no se tocan). La arranca y la recarga deploy/scripts/deploy.sh:
//   pm2 startOrReload deploy/ecosystem.config.cjs --update-env && pm2 save
//
// - Una sola instancia, en modo fork: los candados por DNI y por socio y los
//   limitadores de pedidos viven en la memoria del proceso (docs/03). Con dos
//   instancias dejan de valer. Nunca más de una.
// - Solo en 127.0.0.1:3006 (nunca 0.0.0.0 ni todas las interfaces): desde
//   afuera se llega por Nginx, que apunta a http://127.0.0.1:3006.
//   Se escribe `-H 127.0.0.1` y no `-H localhost`: Next arma con ese valor el
//   origen interno (__NEXT_PRIVATE_ORIGIN) al que se pide a sí mismo la página
//   de un redirect() de server action, y así coincide con donde escucha sin
//   resolver ningún nombre. SIGeV no reescribe rutas en proxy.ts: el motivo por
//   el que drmartin usa `localhost` no aplica.
// - cwd es la carpeta de la app: los PDF leen assets/logo.png desde ahí, y Next
//   y los scripts leen el .env de ahí.
// - Tope de memoria: hoy el proceso ocupa unos 400 MB. Es una red contra una
//   fuga en un servidor compartido.
// - Acá solo va lo que no es secreto: los secretos están en el .env.
module.exports = {
  apps: [
    {
      name: 'sigev',
      cwd: '/srv/sigev/app',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3006 -H 127.0.0.1',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      // Si pasa de 1 GB, PM2 la reinicia (un corte de segundos).
      max_memory_restart: '1G',
      // Fecha y hora en cada línea de `pm2 logs sigev`.
      time: true,
      env: {
        NODE_ENV: 'production',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
}
````

- [ ] **Paso 5: `package.json`**

En `package.json`, línea 8:

```text
de: "start": "next start -p 3006",
 a: "start": "next start -p 3006 -H 127.0.0.1",
```

- [ ] **Paso 6: Correr y ver pasar**

```bash
git add .gitattributes deploy/ecosystem.config.cjs package.json tests/deploy-files.test.ts
git ls-files --eol deploy/ecosystem.config.cjs
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 6
npx tsc --noEmit
```

Esperado: `i/lf    w/lf    attr/text eol=lf` para el ecosystem; `Tests  6 passed (6)`; `tsc` sin salida.

- [ ] **Paso 7: Revisión con Opus (Extra) y correcciones**

Despachar un subagente (`model: "opus"`, `effort: "xhigh"`) con: la spec §5.1 (`deploy/ecosystem.config.cjs`) y §5.2, este Task, y el `git diff --cached`. Que compruebe: que el ecosystem es letra por letra el de la spec; que `package.json` solo cambió en esa línea; que `.gitattributes` tiene las cuatro reglas; y que el archivo de pruebas es el del plan. Las correcciones las hace Opus (Extra) y se revisa de nuevo hasta que quede limpio.

- [ ] **Paso 8: Commit y push**

```bash
git commit -m "feat(deploy): PM2 ecosystem for the sigev user on 127.0.0.1:3006, npm start bound to the same host, tests scaffold"
git push -u origin claude/mudanza-sigev-af9655
```

Anotar la tarea en `progress.md`.

---

## Task 2: `deploy/cron/sigev.crontab`

**Modelo:** Sonnet, esfuerzo Extra. Revisión: Opus, Extra.

**Files:**
- Create: `deploy/cron/sigev.crontab`
- Modify: `tests/deploy-files.test.ts` (se agrega una sección al final)

- [ ] **Paso 1: Agregar las pruebas al final de `tests/deploy-files.test.ts`**

````ts
// ───────────────────────────── crontab ─────────────────────────────

/** Los problemas de una línea de crontab con el %: sin escapar (cron corta ahí el comando), o entre comillas. */
function problemasConPorcentaje(linea: string): string[] {
  const problemas: string[] = [];
  let comilla: string | null = null;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (comilla) {
      if (c === comilla) comilla = null;
      else if (c === "%") problemas.push(`% entre comillas en la columna ${i + 1}`);
    } else if (c === '"' || c === "'") comilla = c;
    else if (c === "%" && linea[i - 1] !== "\\") problemas.push(`% sin escapar en la columna ${i + 1}`);
  }
  return problemas;
}

describe("deploy/cron/sigev.crontab", () => {
  const TAREAS: Record<string, string> = {
    accrual: "30 0 * * *",
    reconcile: "17 3 * * *",
    digest: "30 7 * * *",
    applications: "5 8 * * *",
    reminder: "0 10 * * *",
  };
  /** Las líneas de tareas (sin comentarios, líneas en blanco ni variables). */
  const lineas = () =>
    leer("deploy", "cron", "sigev.crontab")
      .split("\n")
      .filter((linea) => linea.trim() && !linea.trim().startsWith("#") && !/^\w+=/.test(linea));

  it("exactamente las cinco tareas, cada una a su hora y con su log", () => {
    expect(leer("deploy", "cron", "sigev.crontab")).toMatch(/^PATH=\/usr\/local\/bin:\/usr\/bin:\/bin$/m);
    expect(lineas()).toHaveLength(5);
    for (const [tarea, hora] of Object.entries(TAREAS)) {
      const suyas = lineas().filter((linea) => linea.includes(`/api/cron/${tarea} `));
      expect(suyas, tarea).toHaveLength(1);
      // La línea entera: un -f, un --fail o un -o /dev/null en cualquier lugar la cambia.
      expect(suyas[0], tarea).toBe(
        `${hora} { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/${tarea} --max-time 900 -w ' ['\\%'{http_code}]\\n'; } >> /srv/sigev/logs/cron-${tarea}.log 2>&1`,
      );
    }
  });

  it("cada tarea del crontab existe como ruta de la app, y no falta ninguna ruta", () => {
    const rutas = readdirSync(path.join(RAIZ, "src", "app", "api", "cron"), { withFileTypes: true })
      .filter((entrada) => entrada.isDirectory() && existe("src", "app", "api", "cron", entrada.name, "route.ts"))
      .map((entrada) => entrada.name)
      .sort();

    expect(rutas).toEqual(Object.keys(TAREAS).sort());
  });

  it("llama a la app por 127.0.0.1:3006 con POST, tiempo máximo y el secreto en el archivo de la cabecera: nunca en la línea de comandos", () => {
    for (const linea of lineas()) {
      expect(linea).toContain(
        'curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/',
      );
      expect(linea).toMatch(/ --max-time \d+ /);
      // Sin -f: el cuerpo de un 207 o de un 500 tiene que quedar en el log.
      expect(linea).not.toMatch(/curl -[a-zA-Z]*f/);
      expect(linea).not.toMatch(/Bearer|\$\(cat|https:\/\/|\/root/);
    }
  });

  it("ningún % sin escapar ni entre comillas: el código HTTP se pide con ' ['\\%'{http_code}]\\n'", () => {
    for (const linea of lineas()) {
      expect(problemasConPorcentaje(linea), linea).toEqual([]);
      expect(linea).toContain(` -w ' ['\\%'{http_code}]\\n'; }`);
    }
    // La guarda detecta las tres formas que fallan en algún cron.
    expect(problemasConPorcentaje(`curl -w ' [%{http_code}]\\n'`)).not.toEqual([]);
    expect(problemasConPorcentaje(`curl -w ' [\\%{http_code}]\\n'`)).not.toEqual([]);
    expect(problemasConPorcentaje(`curl -w " [\\%{http_code}]\\n"`)).not.toEqual([]);
    expect(problemasConPorcentaje(`date +%F`)).not.toEqual([]);
  });
});
````

- [ ] **Paso 2: Correr y ver fallar**

```bash
npx vitest run tests/deploy-files.test.ts -t "sigev.crontab" 2>&1 | tail -n 12
```

Esperado: fallan tres de las cuatro con `ENOENT` y la ruta de `deploy/cron/sigev.crontab`. La de "cada tarea del crontab existe como ruta de la app" pasa: no lee el crontab.

- [ ] **Paso 3: Crear `deploy/cron/sigev.crontab`**

Contenido completo (el de la spec, §5.1). **Ojo con las cinco líneas de tareas: son largas y van cada una en una sola línea.** El archivo termina con un salto de línea.

````text
# Tareas programadas de SIGeV. Van en el crontab del usuario sigev (nunca en
# el de root). Se instalan con los bloques de docs/infra/runbook.md, que traen
# este archivo del último commit, muestran la diferencia y lo instalan con el
# OK de Mariano. Instalarlo reemplaza TODO el crontab de sigev por este archivo.
#
# El servidor se llama a sí mismo por 127.0.0.1:3006: no pasa por Cloudflare
# (que corta a los 100 s con un 524) ni por Nginx (que desde internet contesta
# 404 a /api/cron/). El secreto es CRON_SECRET del .env: curl lo manda leyendo
# la cabecera entera de /srv/sigev/.cron-header (-H @archivo, permisos 600),
# así no queda escrito en la línea de comandos, donde cualquier usuario del
# servidor lo vería con ps. Sin -f a propósito: el cuerpo de un 207 o de un 500
# tiene que quedar en el log. Horas en la zona horaria del servidor.
#
# Ojo con el porcentaje: en un crontab, un % sin escapar corta el comando y
# manda el resto por la entrada estándar (la línea quedaría con una comilla sin
# cerrar y fallaría siempre). Por eso va \% y, además, FUERA de las comillas
# (' ['\%'{http_code}]\n'): hay versiones de cron que le sacan la barra y otras
# que no, y dentro de comillas simples la consola tampoco la saca. Así curl
# recibe %{http_code} en los dos casos. Una prueba (tests/deploy-files.test.ts)
# controla que ningún % quede sin escapar ni entre comillas.
#
# El backup de las 04:00 no está acá: lo corre root (/etc/sigev/backup.sh),
# porque vuelca también las bases de CB Infra y de sir.

PATH=/usr/local/bin:/usr/bin:/bin

# Devengo de cuotas: corre todos los días y actúa el día 1.
30 0 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/accrual --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-accrual.log 2>&1

# Conciliación con Mercado Pago, al minuto 17 (esquiva la hora en punto).
17 3 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/reconcile --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-reconcile.log 2>&1

# Resumen diario a la Comisión: sin novedades no envía.
30 7 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/digest --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-digest.log 2>&1

# Mantenimiento de solicitudes de alta.
5 8 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/applications --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-applications.log 2>&1

# Recordatorio de cuota: corre todos los días y actúa el último día del mes.
0 10 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/reminder --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-reminder.log 2>&1
````

- [ ] **Paso 4: Correr y ver pasar**

```bash
git add deploy/cron/sigev.crontab tests/deploy-files.test.ts
git ls-files --eol deploy/cron/sigev.crontab
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 6
```

Esperado: `i/lf    w/lf    attr/text eol=lf`; `Tests  10 passed (10)`.

- [ ] **Paso 5: Mutación**

En una de las cinco líneas, cambiar `-w ' ['\%'{http_code}]\n'` por `-w ' [\%{http_code}]\n'` (el porcentaje adentro de las comillas) y correr `npx vitest run tests/deploy-files.test.ts -t "ningún % sin escapar"`. Esperado: `1 failed`. Restaurar con `git checkout -- deploy/cron/sigev.crontab` y volver a correr: `1 passed`.

- [ ] **Paso 6: Revisión con Opus (Extra) y correcciones**

Subagente (`model: "opus"`, `effort: "xhigh"`) con la spec §5.1 (`deploy/cron/sigev.crontab`) y §10.1 (Crontab), y el `git diff --cached`. Que compruebe: que el archivo es letra por letra el de la spec; las cinco horas contra el crontab de hoy (spec §3: 00:30, 03:17, 07:30, 08:05, 10:00); y que ninguna línea trae el secreto.

- [ ] **Paso 7: Commit y push**

```bash
git commit -m "feat(deploy): crontab for the sigev user, five jobs over 127.0.0.1:3006 with the secret in a header file"
git push
```

---

## Task 3: `deploy/scripts/deploy.sh` (y se borra `deploy.sh` de la raíz)

**Modelo:** Opus, esfuerzo Extra (difícil: es el script que despliega producción). Revisión: Opus, Extra.

**Files:**
- Create: `deploy/scripts/deploy.sh` (modo `100755` en el índice)
- Delete: `deploy.sh`
- Modify: `tests/deploy-files.test.ts` (dos secciones al final)

**Interfaces:**
- Produces: `deploy/scripts/deploy.sh` con cuatro funciones antes de `main`: `leer_env VARIABLE`, `revisar_env`, `codigo_http MÉTODO ruta [opciones de curl]` y `exigir CÓDIGO pista MÉTODO ruta [opciones de curl]`. Termina con una línea `Listo: <commit> …`, que es la que busca el runbook. En las pruebas, la constante `SCRIPTS`, que las Tareas 4 y 5 extienden.

- [ ] **Paso 1: Agregar las pruebas al final de `tests/deploy-files.test.ts`**

````ts
// ───────────────────────────── deploy.sh ─────────────────────────────

describe("deploy/scripts/deploy.sh", () => {
  const script = () => leer("deploy", "scripts", "deploy.sh");
  const codigo = () => sinComentarios(script());
  /** Una función del script, tal cual está escrita. */
  const funcion = (nombre: string) => new RegExp(`^${nombre}\\(\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, "m").exec(script())?.[0];

  it("se niega a correr si no es el usuario sigev, y dice el comando correcto", () => {
    expect(codigo()).toContain('if [ "$(id -un)" != sigev ]; then');
    expect(codigo()).toContain("sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh");
    expect(codigo()).toContain('HOME="$(getent passwd sigev | cut -d: -f6)"');
  });

  it("hace los pasos en orden: código, dependencias, migraciones, semilla, caché, compilación, PM2 y verificación", () => {
    const pasos = [
      "set -euo pipefail",
      "for comando in git node npm npx pm2 curl flock ss; do",
      "[ -f .env ]",
      "flock -n 9",
      "\n  revisar_env\n",
      "git pull --ff-only",
      "npm ci --no-audit --no-fund",
      "npx prisma migrate deploy",
      "NODE_ENV=production npx prisma db seed",
      "rm -rf .next/cache/fetch-cache",
      "npm run build",
      "pm2 startOrReload deploy/ecosystem.config.cjs --update-env",
      "pm2 save",
      'echo "==> Verificación"',
      'echo "Listo: ',
    ];
    const main = codigo().slice(codigo().indexOf("main() {"));
    const posiciones = pasos.map((paso) => main.indexOf(paso));

    pasos.forEach((paso, i) => expect(posiciones[i], paso).toBeGreaterThanOrEqual(0));
    expect([...posiciones].sort((a, b) => a - b)).toEqual(posiciones);
  });

  it("no poda las devDependencies, no usa db push y pone NODE_ENV=production solo en la línea de la semilla", () => {
    expect(codigo()).not.toMatch(/--omit=dev|db push/);
    expect(codigo().match(/NODE_ENV=production/g)).toHaveLength(1);
    expect(codigo()).not.toMatch(/export [^\n]*NODE_ENV/);
  });

  it("todo va dentro de funciones y el archivo termina con main y exit (git pull puede reemplazarlo mientras corre)", () => {
    expect(script().endsWith('\nmain "$@"\nexit\n')).toBe(true);
    for (const nombre of ["leer_env", "revisar_env", "codigo_http", "exigir"]) {
      expect(funcion(nombre), nombre).toBeDefined();
      expect(script().indexOf(`${nombre}() {`), nombre).toBeLessThan(script().indexOf("main() {"));
    }
    // Fuera de las funciones solo quedan las dos últimas líneas.
    const fuera = codigo()
      .replace(/^[a-z_]+\(\) \{\n[\s\S]*?\n\}\n/gm, "")
      .split("\n")
      .filter((linea) => linea.trim());
    expect(fuera).toEqual(['main "$@"', "exit"]);
  });

  it("la verificación pide /, /ingresar, el 401 de la tarea sin secreto, la sonda con la cabecera (solo si existe) y 127.0.0.1 en el puerto", () => {
    const verificacion = codigo().slice(codigo().indexOf('echo "==> Verificación"'));

    expect(verificacion).toMatch(/exigir 200 "[^"\n]*" GET \/\n/);
    expect(verificacion).toMatch(/exigir 200 "[^"\n]*" GET \/ingresar\n/);
    expect(verificacion).toMatch(/exigir 401 "[^"\n]*503[^"\n]*CRON_SECRET[^"\n]*" POST \/api\/cron\/accrual\n/);
    expect(verificacion).toMatch(
      /if \[ -f "\$HOME\/\.cron-header" \]; then\n\s+exigir 400 "[^\n]*" POST '\/api\/cron\/accrual\?force=no' -H @"\$HOME\/\.cron-header"\n/,
    );
    expect(verificacion).toContain(`ss -tlnH | awk '{print $4}' | grep -E ':3006$'`);
    expect(verificacion).toContain('if [ "$escucha" != "127.0.0.1:3006 " ]; then');
    // Los pedidos van directo a la app, con el Host del sitio.
    expect(funcion("codigo_http")).toContain(`-H 'Host: vecinalciudadela.ar' "$@" "http://127.0.0.1:3006$ruta"`);
  });

  it("cada curl tiene un tiempo máximo, y el script no nombra ninguna ruta de /root", () => {
    const curls = codigo()
      .split("\n")
      .filter((linea) => /^\s*curl\s/.test(linea));

    expect(curls.length).toBeGreaterThanOrEqual(2);
    for (const linea of curls) expect(linea, linea.trim()).toMatch(/\s(-m\s+\d+|--max-time\s+\d+)\b/);
    expect(codigo()).not.toContain("/root");
  });

  it("lee el .env con sed, sin ejecutarlo, y los mensajes no muestran valores", () => {
    expect(funcion("leer_env")).toContain(`sed -n "s/^$1=//p" .env | tail -n 1 | sed -e 's/\\r$//' -e 's/[[:space:]]*#.*$//'`);
    expect(codigo()).not.toMatch(/\b(source|eval)\b|^\s*\.\s+\S*\.env/m);
    // Ningún mensaje de revisar_env interpola el valor leído.
    const mensajes = (funcion("revisar_env") ?? "").split("\n").filter((linea) => /^\s*echo /.test(linea));
    expect(mensajes.length).toBeGreaterThanOrEqual(5);
    for (const mensaje of mensajes) {
      expect(mensaje).not.toContain("$valor");
      expect(mensaje).toContain("No se cambió nada.");
    }
  });

  it.skipIf(!BASH)(conBash("leer_env lee como dotenv: comentario en la línea, espacios a los costados, comillas, fin de línea de Windows y variable repetida"), () => {
    enCarpetaTemporal((carpeta) => {
      writeFileSync(
        path.join(carpeta, ".env"),
        [
          "UPLOADS_DIR=/var/sigev/uploads             # dev: ./uploads (gitignored)",
          'RECEIPTS_DIR="/var/sigev/recibos"',
          "BACKUP_DIR=/var/sigev/backups\r",
          "REPETIDA=/la/primera",
          "REPETIDA=/la/ultima   # vale esta",
          "SIMPLES='/con/simples'",
          "ADELANTE=   /con/espacios/adelante   # dotenv los saca",
          "VACIA=",
          "",
        ].join("\n"),
      );
      const variables = ["UPLOADS_DIR", "RECEIPTS_DIR", "BACKUP_DIR", "REPETIDA", "SIMPLES", "ADELANTE", "VACIA", "NO_ESTA"];
      const r = bash(`${funcion("leer_env")}\nfor v in ${variables.join(" ")}; do printf '%s=[%s]\\n' "$v" "$(leer_env "$v")"; done`, carpeta);

      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout.trim().split("\n")).toEqual([
        "UPLOADS_DIR=[/var/sigev/uploads]",
        "RECEIPTS_DIR=[/var/sigev/recibos]",
        "BACKUP_DIR=[/var/sigev/backups]",
        "REPETIDA=[/la/ultima]",
        "SIMPLES=[/con/simples]",
        "ADELANTE=[/con/espacios/adelante]",
        "VACIA=[]",
        "NO_ESTA=[]",
      ]);
    });
  });

  it.skipIf(!BASH)(conBash("revisar_env: pasa con las tres carpetas; frena, nombrando la variable, si falta, es relativa o no existe"), () => {
    enCarpetaTemporal((carpeta) => {
      // El .env se arma adentro de bash para que las rutas sean las de bash ($PWD).
      const correr = (env: string) =>
        bash(
          `mkdir -p u r b\nprintf '%b' "${env}" > .env\n${funcion("leer_env")}\n${funcion("revisar_env")}\nset -euo pipefail\nrevisar_env`,
          carpeta,
        );

      const bien = correr("UPLOADS_DIR=$PWD/u   # comentario\\nRECEIPTS_DIR=\\\"$PWD/r\\\"\\r\\nBACKUP_DIR=$PWD/b\\n");
      expect(bien.status, bien.stderr).toBe(0);
      expect(bien.stdout + bien.stderr).toBe("");

      for (const [env, variable, mensaje] of [
        ["UPLOADS_DIR=$PWD/u\\nRECEIPTS_DIR=$PWD/r\\n", "BACKUP_DIR", "falta BACKUP_DIR"],
        ["UPLOADS_DIR=\\nRECEIPTS_DIR=$PWD/r\\nBACKUP_DIR=$PWD/b\\n", "UPLOADS_DIR", "falta UPLOADS_DIR"],
        ["UPLOADS_DIR=./uploads\\nRECEIPTS_DIR=$PWD/r\\nBACKUP_DIR=$PWD/b\\n", "UPLOADS_DIR", "ruta absoluta"],
        ["UPLOADS_DIR=$PWD/u\\nRECEIPTS_DIR=/\\nBACKUP_DIR=$PWD/b\\n", "RECEIPTS_DIR", "ruta absoluta"],
        ["UPLOADS_DIR=$PWD/u\\nRECEIPTS_DIR=$PWD/no-existe\\nBACKUP_DIR=$PWD/b\\n", "RECEIPTS_DIR", "no existe"],
      ]) {
        const r = correr(env);
        expect(r.status, env).toBe(1);
        expect(r.stderr, env).toContain(variable);
        expect(r.stderr, env).toContain(mensaje);
        expect(r.stderr, env).toContain("No se cambió nada.");
        // Nunca muestra el valor (una ruta de la carpeta de la prueba).
        expect(r.stderr, env).not.toContain("sigev-deploy-");
      }
    });
  });

  /** Arma una carpeta con una copia de deploy.sh, un .env, y git, npm, npx, pm2, curl, flock, ss, id y getent de mentira. */
  const ENSAYO = `
mkdir -p app/deploy/scripts casa u r b
cp "$SCRIPT" app/deploy/scripts/deploy.sh
printf 'UPLOADS_DIR=%s   # comentario\\nRECEIPTS_DIR="%s"\\r\\nBACKUP_DIR=%s\\n' "$PWD/u" "$PWD/r" "$PWD/b" > app/.env
echo "Authorization: Bearer de-prueba" > casa/.cron-header
: > llamadas
export LLAMADAS="$PWD/llamadas" CASA="$PWD/casa" PATH="$PWD/bin:$PATH"
bash app/deploy/scripts/deploy.sh > salida.txt 2> errores.txt
ESTADO=$?
echo "@@estado"; echo "$ESTADO"
echo "@@salida"; cat salida.txt
echo "@@errores"; cat errores.txt
echo "@@llamadas"; cat llamadas
`;
  const PROGRAMAS: Record<string, string> = {
    id: 'echo "${USUARIO:-sigev}"',
    getent: 'echo "sigev:x:999:999::$CASA:/bin/bash"',
    git: [
      'echo "git $*" >> "$LLAMADAS"',
      'case "$1" in',
      '  symbolic-ref) [ -z "${HEAD_SEPARADO:-}" ] ;;',
      '  log) echo "Desplegando abc1234 un commit de prueba" ;;',
      "  rev-parse) echo abc1234 ;;",
      "esac",
    ].join("\n"),
    npm: 'echo "npm $* [NODE_ENV=${NODE_ENV:-}]" >> "$LLAMADAS"\n[ "${FALLA:-} $1" != "build run" ] || exit 1',
    npx: 'echo "npx $* [NODE_ENV=${NODE_ENV:-}]" >> "$LLAMADAS"\n[ "${FALLA:-} $2" != "migrate migrate" ] || exit 1',
    pm2: 'echo "pm2 $*" >> "$LLAMADAS"',
    flock: 'echo "flock $*" >> "$LLAMADAS"',
    sleep: "exit 0",
    ss: 'echo "LISTEN 0 511 ${ESCUCHA:-127.0.0.1:3006} 0.0.0.0:*"; echo "LISTEN 0 128 0.0.0.0:2222 0.0.0.0:*"',
    // Contesta como la app: 200 en / y en /ingresar, 401 a la tarea sin secreto y 400 a la sonda con la cabecera.
    curl: [
      'echo "curl $*" >> "$LLAMADAS"',
      "metodo=GET; codigo=; falla=; cabecera=; url=",
      "while [ $# -gt 0 ]; do",
      '  case "$1" in',
      "    -X) metodo=$2; shift ;;",
      "    -w) codigo=1; shift ;;",
      '    -H) case "$2" in @*) cabecera=1 ;; esac; shift ;;',
      "    -m|--max-time|-o) shift ;;",
      "    -fs|-fsS|-f) falla=1 ;;",
      "    http://*) url=$1 ;;",
      "  esac",
      "  shift",
      "done",
      'case "$metodo $url" in',
      '  "GET http://127.0.0.1:3006/") c=200 ;;',
      '  "GET http://127.0.0.1:3006/ingresar") c=200 ;;',
      '  "POST http://127.0.0.1:3006/api/cron/accrual") c=${SIN_SECRETO:-401} ;;',
      '  "POST http://127.0.0.1:3006/api/cron/accrual?force=no") if [ -n "$cabecera" ]; then c=${CON_CABECERA:-400}; else c=401; fi ;;',
      "  *) c=999 ;;",
      "esac",
      '[ -n "$codigo" ] && printf "%s" "$c"',
      'if [ -n "$falla" ] && [ "$c" -ge 400 ]; then exit 22; fi',
      "exit 0",
    ].join("\n"),
  };
  const ensayar = (env: Record<string, string> = {}) =>
    enCarpetaTemporal((carpeta) => {
      programasDeMentira(carpeta, PROGRAMAS);
      // vitest corre con NODE_ENV=test: el ensayo arranca sin NODE_ENV, como la consola de sigev.
      const r = bash(ENSAYO, carpeta, { SCRIPT: paraBash("deploy", "scripts", "deploy.sh"), NODE_ENV: "", ...env });
      const s = secciones(r.stdout);
      return { estado: s.estado?.[0], salida: s.salida ?? [], errores: (s.errores ?? []).join("\n"), llamadas: s.llamadas ?? [] };
    });

  it.skipIf(!BASH)(conBash("corrido de verdad con programas de mentira: los pasos salen en orden y termina en Listo"), () => {
    // Con un NODE_ENV=production heredado: el script lo saca, y npm ci instala igual las devDependencies.
    const r = ensayar({ NODE_ENV: "production" });

    expect(r.estado, r.errores).toBe("0");
    expect(r.errores).toBe("");
    expect(r.llamadas.filter((linea) => !linea.startsWith("curl "))).toEqual([
      "flock -n 9",
      "git symbolic-ref -q HEAD",
      "git pull --ff-only",
      "git log -1 --format=Desplegando %h %s (%ci)",
      "npm ci --no-audit --no-fund [NODE_ENV=]",
      "npx prisma migrate deploy [NODE_ENV=]",
      "npx prisma db seed [NODE_ENV=production]",
      "npm run build [NODE_ENV=]",
      "pm2 startOrReload deploy/ecosystem.config.cjs --update-env",
      "pm2 save",
      "git rev-parse --short HEAD",
    ]);
    // La sonda de la cabecera lee el archivo de la carpeta de sigev, no lo pasa por la línea de comandos.
    expect(r.llamadas.filter((linea) => linea.includes("force=no"))).toEqual([
      expect.stringMatching(/^curl .* -X POST -H Host: vecinalciudadela\.ar -H @\S+\/casa\/\.cron-header http:\/\/127\.0\.0\.1:3006\/api\/cron\/accrual\?force=no$/),
    ]);
    expect(r.salida.at(-1)).toMatch(/^Listo: abc1234 /);
  });

  it.skipIf(!BASH)(conBash("corrido como otro usuario se niega antes de llamar a nada"), () => {
    const r = ensayar({ USUARIO: "root" });

    expect(r.estado).toBe("1");
    expect(r.errores).toContain("correr como sigev: sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh");
    expect(r.llamadas).toEqual([]);
  });

  it.skipIf(!BASH)(conBash("la verificación frena si la cabecera no coincide, si falta CRON_SECRET o si el puerto escucha en todas las direcciones"), () => {
    const cabecera = ensayar({ CON_CABECERA: "401" });
    expect(cabecera.estado).toBe("1");
    expect(cabecera.errores).toMatch(/force=no respondió 401 y tenía que responder 400.*\.cron-header y CRON_SECRET/);

    const secreto = ensayar({ SIN_SECRETO: "503" });
    expect(secreto.estado).toBe("1");
    expect(secreto.errores).toMatch(/respondió 503 y tenía que responder 401.*falta CRON_SECRET/);

    const abierto = ensayar({ ESCUCHA: "*:3006" });
    expect(abierto.estado).toBe("1");
    expect(abierto.errores).toContain("tiene que escuchar solo en 127.0.0.1");
    for (const r of [cabecera, secreto, abierto]) expect(r.salida.join("\n")).not.toContain("Listo:");
  });

  it.skipIf(!BASH)(conBash("con el HEAD separado (una vuelta atrás) no hace git pull"), () => {
    const r = ensayar({ HEAD_SEPARADO: "1" });

    expect(r.estado, r.errores).toBe("0");
    expect(r.llamadas).not.toContain("git pull --ff-only");
    expect(r.salida.join("\n")).toContain("HEAD separado (vuelta atrás): no se hace git pull.");
  });

  it.skipIf(!BASH)(conBash("si falla un paso se detiene ahí: las migraciones o la compilación"), () => {
    for (const [falla, ultima] of [
      ["migrate", "npx prisma migrate deploy [NODE_ENV=]"],
      ["build", "npm run build [NODE_ENV=]"],
    ]) {
      const r = ensayar({ FALLA: falla });
      expect(r.estado, falla).not.toBe("0");
      expect(r.llamadas.at(-1), falla).toBe(ultima);
      expect(r.salida.join("\n"), falla).not.toContain("Listo:");
    }
  });
});

// ───────────────────────────── los scripts ─────────────────────────────

/** Los scripts de deploy/. Cada tarea que suma uno lo agrega acá, en orden alfabético. */
const SCRIPTS = ["deploy/scripts/deploy.sh"];

describe("scripts de deploy/", () => {
  it("son los esperados, ni uno más ni uno menos, y los viejos ya no están", () => {
    const enDisco = ["deploy/scripts", "deploy/backup"].flatMap((carpeta) =>
      existe(carpeta)
        ? readdirSync(path.join(RAIZ, carpeta))
            .filter((archivo) => archivo.endsWith(".sh"))
            .map((archivo) => `${carpeta}/${archivo}`)
        : [],
    );

    expect(enDisco.sort()).toEqual(SCRIPTS);
    expect(existe("deploy.sh")).toBe(false);
  });

  it("están en el índice de git con modo ejecutable (100755)", () => {
    const git = spawnSync("git", ["ls-files", "-s", "--", ...SCRIPTS], { cwd: RAIZ, encoding: "utf8" });

    expect(git.status, git.stderr).toBe(0);
    const modos = git.stdout
      .split("\n")
      .filter(Boolean)
      .map((linea) => `${linea.split(" ")[0]} ${linea.split("\t")[1]}`);
    expect(modos).toEqual(SCRIPTS.map((script) => `100755 ${script}`));
  });

  it.skipIf(!BASH)(conBash("todos pasan bash -n"), () => {
    for (const script of SCRIPTS) {
      const r = bash(`bash -n "${script}"`, RAIZ);
      expect(r.stderr, script).toBe("");
      expect(r.status, script).toBe(0);
    }
  });
});
````

- [ ] **Paso 2: Correr y ver fallar**

```bash
npx vitest run tests/deploy-files.test.ts -t "deploy.sh|scripts de deploy" 2>&1 | tail -n 15
```

Esperado: fallan con `ENOENT` y la ruta de `deploy/scripts/deploy.sh`; "son los esperados" falla porque todavía existe `deploy.sh` en la raíz y no hay ninguno en `deploy/scripts`.

- [ ] **Paso 3: Crear `deploy/scripts/deploy.sh`**

Sigue paso por paso la spec §5.1 (los 16 puntos) y el modelo de drmartin. Contenido completo:

````bash
#!/usr/bin/env bash
# Despliegue de SIGeV en el VPS. Lo corre el usuario sigev (nunca root):
#
#   sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh
#
# En el servidor se corre desprendido de la sesión, con nohup y la salida en un
# log de /root (docs/infra/runbook.md, "Desplegar"): así un corte de luz o de
# la sesión SSH no lo deja a la mitad.
#
# Revisa el .env (UPLOADS_DIR, RECEIPTS_DIR y BACKUP_DIR), trae el código
# (git pull --ff-only), instala dependencias, aplica las migraciones, corre la
# semilla, compila CON el .env del servidor, recarga la app en el PM2 de sigev
# y comprueba que responde. Si un paso falla, se detiene ahí.
#
# Vuelta atrás: `git checkout <commit>` y correr este script; con el HEAD
# separado no hace git pull (docs/infra/runbook.md, "Volver atrás").
#
# Por qué se compila acá y no en otra máquina: AUTH_URL y
# NEXT_PUBLIC_TURNSTILE_SITE_KEY quedan escritas al compilar. Por eso, después
# de cambiar el .env, hay que volver a correr este script.
#
# Mientras compila (uno a tres minutos) la app vieja sigue en PM2, pero ya sin
# sus archivos: el sitio puede dar errores hasta que termina. Desplegar en un
# horario tranquilo.

# Todo va dentro de funciones (main y las que usa, definidas antes): bash lee
# el script de a pedazos, y git pull puede reemplazar este archivo mientras
# corre. Una función se lee entera antes de ejecutarse.

# El valor de una variable del .env de la carpeta actual, leído sin ejecutar el
# archivo y como lo lee la app (las reglas de dotenv): vale la última línea de
# esa variable; sin comillas, el valor termina en el primer # y se le sacan los
# espacios de los costados; entre comillas, se le sacan las comillas; y no
# cuenta el fin de línea de Windows. Nunca se muestra en pantalla.
leer_env() {
  sed -n "s/^$1=//p" .env | tail -n 1 | sed -e 's/\r$//' -e 's/[[:space:]]*#.*$//' -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}

# Las tres carpetas del .env, antes de cambiar nada. Es la guarda contra la
# caída silenciosa a ./uploads y ./recibos dentro de la app (docs/10 §3): ahí
# los archivos quedan fuera del backup y la app deja de ver los que ya había.
# - UPLOADS_DIR y RECEIPTS_DIR: rutas absolutas de carpetas que existen y en
#   las que este usuario puede escribir (en el servidor, /var/sigev/uploads y
#   /var/sigev/recibos).
# - BACKUP_DIR: ruta absoluta de una carpeta que este usuario puede leer (en el
#   servidor, /var/sigev/backups: de ahí lee /admin/salud el sello LAST_OK).
# Los mensajes nombran la variable y nunca su valor.
revisar_env() {
  local variable valor
  for variable in UPLOADS_DIR RECEIPTS_DIR BACKUP_DIR; do
    valor=$(leer_env "$variable")
    case "$valor" in
      /?*) ;;
      "")
        echo "deploy.sh: falta $variable en .env (docs/infra/runbook.md, \"Cambiar el .env\"). No se cambió nada." >&2
        exit 1
        ;;
      *)
        echo "deploy.sh: $variable en .env tiene que ser una ruta absoluta, fuera de la app (docs/infra/runbook.md, \"Cambiar el .env\"). No se cambió nada." >&2
        exit 1
        ;;
    esac
    if [ ! -d "$valor" ]; then
      echo "deploy.sh: la carpeta de $variable (.env) no existe o no es una carpeta. No se crea: docs/infra/runbook.md, \"Cambiar el .env\". No se cambió nada." >&2
      exit 1
    fi
    if [ "$variable" = BACKUP_DIR ]; then
      if ! { [ -r "$valor" ] && [ -x "$valor" ]; }; then
        echo "deploy.sh: $(id -un) no puede leer la carpeta de $variable (.env). No se cambió nada." >&2
        exit 1
      fi
    elif ! { [ -w "$valor" ] && [ -x "$valor" ]; }; then
      echo "deploy.sh: $(id -un) no puede escribir en la carpeta de $variable (.env). No se cambió nada." >&2
      exit 1
    fi
  done
}

# El código HTTP de un pedido a la app por 127.0.0.1:3006, con el Host del
# sitio (000 si no contestó). Con tiempo máximo: una app colgada no deja el
# script esperando. -q: sin ~/.curlrc.
#   codigo_http <MÉTODO> <ruta> [más opciones de curl]
codigo_http() {
  local metodo=$1 ruta=$2
  shift 2
  curl -q -s -o /dev/null --max-time 10 -w '%{http_code}' -X "$metodo" -H 'Host: vecinalciudadela.ar' "$@" "http://127.0.0.1:3006$ruta" || true
}

# Frena el despliegue si un pedido no responde el código esperado.
#   exigir <código> <qué significa otro código> <MÉTODO> <ruta> [más opciones de curl]
exigir() {
  local esperado=$1 pista=$2
  shift 2
  local obtenido
  obtenido=$(codigo_http "$@")
  if [ "$obtenido" != "$esperado" ]; then
    echo "deploy.sh: $1 $2 respondió $obtenido y tenía que responder $esperado. $pista" >&2
    exit 1
  fi
  echo "$1 $2 $obtenido"
}

main() {
  set -euo pipefail

  local app_dir
  app_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  cd "$app_dir"

  if [ "$(id -un)" != sigev ]; then
    echo "deploy.sh: correr como sigev: sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh" >&2
    exit 1
  fi
  # El HOME de sigev aunque falte el -H de sudo: de él salen la clave de GitHub
  # (~/.ssh), el PM2 de sigev (~/.pm2) y la cabecera de las tareas.
  HOME="$(getent passwd sigev | cut -d: -f6)"
  export HOME

  local comando
  for comando in git node npm npx pm2 curl flock ss; do
    command -v "$comando" >/dev/null || { echo "deploy.sh: falta '$comando' en el PATH" >&2; exit 1; }
  done
  node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)' ||
    { echo "deploy.sh: hace falta Node 22.13 o más (hay $(node -v))" >&2; exit 1; }

  [ -f .env ] || { echo "deploy.sh: falta $app_dir/.env (ver docs/infra/runbook.md)" >&2; exit 1; }

  # Un despliegue a la vez.
  exec 9>"$HOME/.deploy.lock"
  flock -n 9 || { echo "deploy.sh: ya hay un despliegue en curso" >&2; exit 1; }

  # Sin telemetría de Next ni avisos de Prisma hacia afuera.
  export NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1
  # Con un NODE_ENV=production heredado, npm ci no instala las devDependencies, y prisma generate y la semilla fallan con node_modules ya reemplazado.
  unset NODE_ENV

  revisar_env

  echo "==> Código"
  if git symbolic-ref -q HEAD >/dev/null; then
    git pull --ff-only
  else
    echo "HEAD separado (vuelta atrás): no se hace git pull."
  fi
  git log -1 --format='Desplegando %h %s (%ci)'

  echo "==> Dependencias"
  # OJO: sin --omit=dev y sin NODE_ENV=production. Las devDependencies hacen
  # falta en el servidor: el `postinstall` corre `prisma generate` (el CLI
  # `prisma` y `dotenv` son devDependencies) y `prisma db seed` corre con `tsx`
  # (también devDependency). Podarlas rompe el despliegue.
  npm ci --no-audit --no-fund

  echo "==> Base de datos"
  npx prisma migrate deploy
  # La semilla SÍ corre en cada despliegue, y tiene que correr acá: es
  # idempotente (todos sus upsert llevan `update: {}`, nunca pisan lo que el
  # superadmin editó desde el panel) y es lo único que crea las claves de
  # `configuration` que estrena cada módulo. Sin este paso, una clave nueva
  # -por ejemplo `terms_text` y `privacy_consent_text` del M3- simplemente no
  # existe en el servidor, y el panel le muestra al operador un formulario
  # vacío donde docs/10 le dice que revise los textos legales.
  #
  # Va ANTES de compilar a propósito: /asociate se prerenderiza leyendo esos
  # textos.
  #
  # NODE_ENV=production SOLO en esta línea (no exportada: el `npm ci` de arriba
  # tiene que seguir instalando las devDependencies). Es cinturón y tirantes:
  # la guarda real de las cuentas de prueba es el opt-in explícito
  # SEED_ALLOW_TEST_USERS (ver prisma/seed-guard.ts), que ya falla cerrado sin
  # esta variable; con NODE_ENV=production además la semilla ROMPE el
  # despliegue si alguien activara el opt-in en el .env del servidor, en vez de
  # crear un admin con contraseña conocida.
  NODE_ENV=production npx prisma db seed

  echo "==> Compilación"
  # La caché de datos (unstable_cache: configuración pública, noticias y
  # actividades) sobrevive a `next build`, que borra .next salvo la carpeta
  # cache, y no tiene vencimiento. Se borra para que las páginas se armen
  # leyendo la base; la app la vuelve a llenar sola.
  rm -rf .next/cache/fetch-cache
  npm run build

  echo "==> PM2"
  # El PM2 de sigev: este script nunca corre como root.
  pm2 startOrReload deploy/ecosystem.config.cjs --update-env
  pm2 save

  echo "==> Verificación"
  local intento
  for intento in $(seq 1 30); do
    curl -q -fs -o /dev/null -m 5 -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/ && break
    [ "$intento" = 30 ] || sleep 2
  done
  exigir 200 "La app no contesta bien: sudo -u sigev -H bash -lc 'pm2 logs sigev --lines 50 --nostream'." GET /
  exigir 200 "La app no contesta bien: sudo -u sigev -H bash -lc 'pm2 logs sigev --lines 50 --nostream'." GET /ingresar
  # Sin secreto, la guarda de las tareas programadas contesta 401.
  exigir 401 "Un 503 quiere decir que falta CRON_SECRET en el .env." POST /api/cron/accrual
  # La cabecera de las tareas y el CRON_SECRET del .env tienen que coincidir.
  # Es una sonda: con un parámetro que la app no acepta, comprueba el secreto y
  # responde 400 sin correr nada, ningún día (src/app/api/cron/accrual/route.ts).
  if [ -f "$HOME/.cron-header" ]; then
    exigir 400 "Un 401 quiere decir que $HOME/.cron-header y CRON_SECRET del .env no coinciden (docs/infra/runbook.md, \"Tareas programadas\")." POST '/api/cron/accrual?force=no' -H @"$HOME/.cron-header"
  else
    echo "No existe $HOME/.cron-header: no se prueba la cabecera de las tareas programadas."
  fi
  # Solo en 127.0.0.1: desde afuera se llega por Nginx.
  local escucha
  escucha=$(ss -tlnH | awk '{print $4}' | grep -E ':3006$' | sort -u | tr '\n' ' ' || true)
  if [ "$escucha" != "127.0.0.1:3006 " ]; then
    echo "deploy.sh: el 3006 tiene que escuchar solo en 127.0.0.1 y escucha en: ${escucha:-nada}" >&2
    exit 1
  fi
  echo "Escucha en 127.0.0.1:3006"
  echo "Listo: $(git rev-parse --short HEAD) desplegado; /, /ingresar y la guarda de las tareas programadas responden."
}

main "$@"
exit
````

Notas para quien lo escribe y para quien lo revisa:
- El lector del `.env` es la forma de la spec (punto 9) más un `-e 's/^[[:space:]]*//'` después del que corta el comentario: saca los espacios del principio del valor, como dotenv (spec, sección 13, punto 11). Tiene un límite conocido: un valor **entre comillas** que tenga un `#` adentro se corta en el `#`. Para las tres rutas no importa, y falla cerrado (la carpeta no existiría).
- Los mensajes de `revisar_env` nombran la variable y nunca su valor: la spec pide que no se impriman valores.
- `unset NODE_ENV` va junto al `export` del punto 8 (spec, sección 13, punto 11): con un `NODE_ENV=production` heredado, `npm ci` no instalaría las devDependencies. El único `NODE_ENV=production` del código sigue siendo el de la semilla.
- `set -euo pipefail` va adentro de `main`, como en drmartin: fuera de las funciones solo quedan `main "$@"` y `exit`.

- [ ] **Paso 4: Borrar el viejo y dejar el nuevo ejecutable en el índice**

```bash
git rm -q deploy.sh
git add deploy/scripts/deploy.sh tests/deploy-files.test.ts
git update-index --chmod=+x deploy/scripts/deploy.sh
git ls-files -s deploy/scripts/deploy.sh
git ls-files --eol deploy/scripts/deploy.sh
```

Esperado: `100755 … deploy/scripts/deploy.sh` y `i/lf    w/lf    attr/text eol=lf`.

- [ ] **Paso 5: Correr y ver pasar**

```bash
bash -n deploy/scripts/deploy.sh && echo "sintaxis OK"
bash deploy/scripts/deploy.sh; echo "salida=$?"
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 6
```

Esperado: `sintaxis OK`; el segundo comando dice `deploy.sh: correr como sigev: sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh` y `salida=1` (en la PC el usuario no es `sigev`: se niega antes de hacer nada); `Tests  27 passed (27)`.

- [ ] **Paso 6: Mutación (tres)**

1. En `deploy/scripts/deploy.sh`, cambiar `if [ "$(id -un)" != sigev ]; then` por `if false; then` y correr `npx vitest run tests/deploy-files.test.ts -t "se niega|otro usuario"`. Esperado: `2 failed`. Restaurar.
2. Intercambiar las líneas `NODE_ENV=production npx prisma db seed` y `npm run build` (con su `rm -rf` y sus comentarios) y correr `npx vitest run tests/deploy-files.test.ts -t "pasos"`. Esperado: fallan la de texto y la que lo corre. Restaurar con `git checkout -- deploy/scripts/deploy.sh` y `git update-index --chmod=+x deploy/scripts/deploy.sh`, y comprobar que todo vuelve a verde.
3. Cambiar `npx prisma migrate deploy` por `npx prisma migrate deploy || true` y correr `npx vitest run tests/deploy-files.test.ts -t "si falla un paso"`. Esperado: `1 failed` (las demás pruebas de `deploy.sh` siguen en verde: esta es la única que hace fallar un paso). Restaurar como en la 2.

- [ ] **Paso 7: Revisión con Opus (Extra) y correcciones**

Subagente (`model: "opus"`, `effort: "xhigh"`) con la spec §5.1 (`deploy/scripts/deploy.sh`, los 16 puntos) y §10.1, `C:\git\drmartin\deploy\scripts\deploy.sh` como modelo, y el `git diff --cached`. Que recorra los 16 puntos uno por uno contra el script, y que busque: algún camino en que el script cambie algo antes de `revisar_env`; algún mensaje que muestre un valor del `.env`; algún `curl` sin tiempo máximo; y cualquier cosa que con `set -euo pipefail` corte donde no debe.

- [ ] **Paso 8: Commit y push**

```bash
git commit -m "feat(deploy): deploy.sh runs as sigev, checks the .env folders before changing anything and verifies the app, the cron guard and the bind address"
git push
```

---

## Task 4: `deploy/backup/sigev-backup.sh` (el backup nocturno, con los seis cambios de la spec y el séptimo de su sección 13)

**Modelo:** Opus, esfuerzo Extra (difícil: vuelca también las bases de CB Infra y de sir). Revisión: Opus, Extra.

**Files:**
- Move: `scripts/backup.sh` → `deploy/backup/sigev-backup.sh` (`git mv`), y después se cambia su contenido
- Modify: `tests/deploy-files.test.ts` (la constante `SCRIPTS`, una línea en "son los esperados" y dos secciones al final)

**Interfaces:**
- Produces: el script acepta `SIGEV_BACKUP_WORK`, `SIGEV_BACKUP_PASS_FILE`, `SIGEV_BACKUP_DATA` (con `${VAR:-valor}`) y `SIGEV_BACKUP_REMOTE` (con `${VAR-valor}`: vacía quiere decir "sin remoto"). Sus dos salidas son `[backup] OK <fecha>` y `[backup] FAILED at line <n>`, que son las que buscan el runbook y la fase E1. En las pruebas: `PREPARAR_ENSAYO`, `INFORMAR_ENSAYO`, `MENTIRAS`, `Ensayo` e `informe`, que la Tarea 5 reutiliza.

- [ ] **Paso 1: Mover el archivo, sin cambiarlo todavía**

```bash
git mv scripts/backup.sh deploy/backup/sigev-backup.sh
git ls-files -s deploy/backup/sigev-backup.sh
```

Esperado: `100755 … deploy/backup/sigev-backup.sh` (el `git mv` conserva el modo).

- [ ] **Paso 2: Las pruebas**

En `tests/deploy-files.test.ts`, dos cambios en la sección "los scripts":

```text
de: const SCRIPTS = ["deploy/scripts/deploy.sh"];
 a: const SCRIPTS = ["deploy/backup/sigev-backup.sh", "deploy/scripts/deploy.sh"];
```

y, en la prueba "son los esperados, ni uno más ni uno menos, y los viejos ya no están", después de la línea `expect(existe("deploy.sh")).toBe(false);`, agregar:

```ts
    expect(existe("scripts", "backup.sh")).toBe(false);
```

Y agregar al final del archivo:

````ts
// ───────────────────────────── backups: el ensayo ─────────────────────────────

// Lo que arma cada ensayo: carpetas de prueba, una clave de prueba, GNUPGHOME propio (en /tmp: gpg-agent
// no arranca si la ruta de su carpeta es larga) y, adelante en el PATH, un mysqldump que anota qué base le
// pidieron y escribe un volcado chico, y un rclone que solo anota que lo llamaron.
const PREPARAR_ENSAYO = `
set -u
mkdir -p bin work data/uploads/news data/recibos
echo foto > data/uploads/news/a.jpg; echo pdf > data/recibos/1.pdf
printf 'clave-de-prueba' > clave
: > bases.log; : > rclone.log
G=$(mktemp -d /tmp/sg-XXXXXX)
export GNUPGHOME="$G" PATH="$PWD/bin:$PATH" BASES="$PWD/bases.log" RCLONE="$PWD/rclone.log"
HOY=$(date +%F)
eval "\${PREPARAR:-:}"
`;
const INFORMAR_ENSAYO = `
echo "@@salida"; cat salida.txt
echo "@@bases"; cat bases.log
echo "@@rclone"; cat rclone.log
echo "@@datos"; ls -A data
echo "@@descifrado"
for f in "$DESTINO"/*.gpg; do
  [ -e "$f" ] || continue
  if gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file clave "$f" > claro.tmp 2>/dev/null; then
    printf '%s ok %s\\n' "\${f##*/}" "$(gunzip -c claro.tmp 2>/dev/null | tail -n 1 | tr -cd '[:print:]' | cut -c1-17)"
  else
    printf '%s NO-DESCIFRA\\n' "\${f##*/}"
  fi
done
echo "@@modos"; ( cd "$DESTINO" 2>/dev/null && stat -c '%a %n' * )
gpgconf --kill gpg-agent 2>/dev/null; rm -rf "$G"
`;
const MENTIRAS: Record<string, string> = {
  mysqldump: [
    'for base in "$@"; do :; done',
    'echo "$base" >> "$BASES"',
    'echo "-- volcado de mentira de $base"',
    'echo "CREATE TABLE t (id INT);"',
    'if [ -z "${VOLCADO_CORTADO:-}" ]; then echo "-- Dump completed on 2026-11-28 10:00:00"; fi',
  ].join("\n"),
  rclone: 'echo "rclone $*" >> "$RCLONE"',
};
type Ensayo = { estado: string; salida: string; carpeta: string[]; bases: string[]; rclone: string[]; datos: string[]; descifrado: string[]; modos: string[] };
const informe = (r: Corrida): Ensayo => {
  const s = secciones(r.stdout);
  return {
    estado: s.estado?.[0] ?? `sin estado: ${r.stderr}`,
    salida: (s.salida ?? []).join("\n"),
    carpeta: (s.carpeta ?? []).sort(),
    bases: s.bases ?? [],
    rclone: s.rclone ?? [],
    datos: (s.datos ?? []).sort(),
    descifrado: (s.descifrado ?? []).sort(),
    modos: (s.modos ?? []).sort(),
  };
};

// ───────────────────────────── backup nocturno ─────────────────────────────

describe("deploy/backup: el nocturno", () => {
  const nocturno = () => leer("deploy", "backup", "sigev-backup.sh");

  it("el nocturno sigue volcando las tres bases (nadie saca una sin querer), con el mismo cifrado y la misma retención", () => {
    const codigo = sinComentarios(nocturno());

    expect(codigo).toContain("for db in sigev cbinfra sir_database; do");
    expect(codigo).toContain('mysqldump --single-transaction --routines "$db" | gzip > "$TMP/$db-$STAMP.sql.gz"');
    expect(codigo).toContain('gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase-file "$PASS_FILE"');
    expect(codigo).toContain('rclone copy "$WORK" "$REMOTE" --include "*-$STAMP*.gpg"');
    expect(codigo).toContain("RETENTION_DAYS=30");
    expect(codigo).toContain(`find "$WORK" -name '*.gpg' -mtime +"$RETENTION_DAYS" -delete`);
    // Acotado a *.gpg: sin el filtro borraría cualquier archivo viejo del Drive.
    expect(codigo).toContain('rclone delete "$REMOTE" --min-age "${RETENTION_DAYS}d" --include "*.gpg"');
    expect(codigo).toContain("set -euo pipefail");
    expect(codigo).toContain(`trap 'echo "[backup] FAILED at line $LINENO" >&2' ERR`);
  });

  it("el nocturno: umask 077, los volcados en claro en una carpeta privada que se borra siempre, y de ahí solo salen los .gpg", () => {
    const codigo = sinComentarios(nocturno());

    expect(codigo.indexOf("umask 077")).toBeGreaterThan(0);
    expect(codigo.indexOf("umask 077")).toBeLessThan(codigo.indexOf("STAMP="));
    expect(codigo).toContain('TMP=$(mktemp -d "$WORK/.trabajo-XXXXXX")');
    expect(codigo).toContain(`trap 'rm -rf "$TMP"' EXIT`);
    // Los restos de una corrida cortada se borran antes de crear la carpeta privada.
    expect(codigo.indexOf('rm -rf "$WORK"/.trabajo-*')).toBeGreaterThan(0);
    expect(codigo.indexOf('rm -rf "$WORK"/.trabajo-*')).toBeLessThan(codigo.indexOf("TMP=$(mktemp"));
    // Nada en claro se escribe directo en la carpeta de trabajo.
    expect(codigo).not.toMatch(/(>|-czf|-o)\s*"\$WORK\/[^"\n]*\.(sql|gz)"/);
    expect(codigo).toContain('tar -czf "$TMP/files-$STAMP.tar.gz" -C "$DATA" uploads recibos');
    expect(codigo).toContain('mv "$TMP/$1.gpg" "$WORK/$1.gpg"');
    // La lista cerrada de las líneas que nombran la carpeta de trabajo: un cp "$TMP/x.sql.gz" "$WORK/" o un
    // > "${WORK}/x.sql.gz" que la regex de arriba no ve suma una línea y da rojo.
    expect(codigo.split("\n").map((linea) => linea.trim()).filter((linea) => /\$\{?WORK\b/.test(linea))).toEqual([
      expect.stringMatching(/^\[ -d "\$WORK" \] \|\| cortar /),
      'rm -rf "$WORK"/.trabajo-*',
      'TMP=$(mktemp -d "$WORK/.trabajo-XXXXXX")',
      'mv "$TMP/$1.gpg" "$WORK/$1.gpg"',
      'rclone copy "$WORK" "$REMOTE" --include "*-$STAMP*.gpg"',
      `find "$WORK" -name '*.gpg' -mtime +"$RETENTION_DAYS" -delete`,
      'mv "$TMP/LAST_OK" "$WORK/LAST_OK"',
    ]);
  });

  it("el nocturno: las bases se suben antes de mirar uploads y recibos, y LAST_OK (644) es lo último que escribe", () => {
    const codigo = sinComentarios(nocturno());
    const cuerpo = codigo.slice(codigo.indexOf("for db in sigev cbinfra sir_database; do"));
    // El sello va después de todo, también de la poda del remoto: si algo falla antes, no hay LAST_OK nuevo.
    const orden = ["for db in", "\nsubir\n", 'for d in uploads recibos; do', 'tar -czf "$TMP/files-', "\nsubir\n", "find \"$WORK\"", 'rclone delete "$REMOTE"', 'date -u +%FT%TZ > "$TMP/LAST_OK"', 'chmod 644 "$TMP/LAST_OK"', 'mv "$TMP/LAST_OK" "$WORK/LAST_OK"', 'echo "[backup] OK $STAMP"'];
    let desde = 0;
    for (const paso of orden) {
      const posicion = cuerpo.indexOf(paso, desde);
      expect(posicion, paso).toBeGreaterThanOrEqual(0);
      desde = posicion + 1;
    }
    expect(codigo.trimEnd().endsWith('echo "[backup] OK $STAMP"')).toBe(true);
  });

  it("el nocturno no crea ninguna carpeta: ni uploads, ni recibos, ni la de trabajo", () => {
    const codigo = sinComentarios(nocturno());

    expect(codigo).not.toMatch(/\bmkdir\b|\binstall\s+-d\b/);
    expect(codigo).toContain('[ -d "$WORK" ] || cortar "no existe la carpeta de trabajo $WORK.');
    expect(codigo).toContain('[ -d "$DATA/$d" ] || cortar "falta la carpeta $DATA/$d.');
  });

  it("el nocturno: las tres rutas se leen con ${VAR:-valor} y el remoto con ${VAR-valor}, y los valores por defecto son los de siempre", () => {
    const codigo = sinComentarios(nocturno());

    expect(codigo).toContain("WORK=${SIGEV_BACKUP_WORK:-/var/sigev/backups}");
    expect(codigo).toContain("PASS_FILE=${SIGEV_BACKUP_PASS_FILE:-/root/.sigev_backup_pass}");
    expect(codigo).toContain("DATA=${SIGEV_BACKUP_DATA:-/var/sigev}");
    // Sin los dos puntos: definido vacío quiere decir "sin remoto".
    expect(codigo).toContain("REMOTE=${SIGEV_BACKUP_REMOTE-gdrive:sigev-backups}");
    expect(codigo.match(/\[ -n "\$REMOTE" \]/g)).toHaveLength(2);
  });

  /** Corre el backup nocturno de verdad. `preparar` es bash que corre antes; `remoto`, el valor de SIGEV_BACKUP_REMOTE. */
  const ensayarNocturno = (preparar = ":", remoto = "", mentiras = MENTIRAS) =>
    enCarpetaTemporal((carpeta) => {
      programasDeMentira(carpeta, mentiras);
      const script = `${PREPARAR_ENSAYO}
export SIGEV_BACKUP_WORK="$PWD/work" SIGEV_BACKUP_PASS_FILE="$PWD/clave" SIGEV_BACKUP_DATA="$PWD/data" SIGEV_BACKUP_REMOTE="$REMOTO"
DESTINO="$PWD/work"
bash "$SCRIPT" > salida.txt 2>&1
ESTADO=$?
echo "@@estado"; echo "$ESTADO"
echo "@@carpeta"; ls -A work 2>/dev/null
${INFORMAR_ENSAYO}`;
      return informe(bash(script, carpeta, { SCRIPT: paraBash("deploy", "backup", "sigev-backup.sh"), PREPARAR: preparar, REMOTO: remoto }));
    });
  const hoy = () => new Date().toLocaleDateString("sv-SE");

  it.skipIf(!BASH || !GPG)(conGpg("el nocturno, corrido de verdad: pide las tres bases, deja solo los .gpg y LAST_OK, y sin remoto no llama a rclone"), () => {
    // De antemano: un resto de una corrida cortada y un .gpg del mismo día que no es un backup.
    const r = ensayarNocturno('mkdir work/.trabajo-viejo; echo claro > work/.trabajo-viejo/cbinfra.sql.gz; echo "no es un gpg" > "work/sigev-$HOY.sql.gz.gpg"');

    expect(r.estado, r.salida).toBe("0");
    expect(r.salida).toContain("[backup] OK ");
    expect(r.bases).toEqual(["sigev", "cbinfra", "sir_database"]);
    // Sin remoto no sube ni borra nada: el rclone de mentira no llega a ser invocado.
    expect(r.rclone).toEqual([]);
    const fecha = /^\[backup\] OK (\d{4}-\d{2}-\d{2})$/m.exec(r.salida)?.[1] ?? hoy();
    // Nada en claro, sin la carpeta privada, y sin el resto de la corrida cortada.
    expect(r.carpeta).toEqual(
      ["LAST_OK", `cbinfra-${fecha}.sql.gz.gpg`, `files-${fecha}.tar.gz.gpg`, `sigev-${fecha}.sql.gz.gpg`, `sir_database-${fecha}.sql.gz.gpg`].sort(),
    );
    // Cada .gpg se descifra con la clave de prueba; el del mismo día quedó reemplazado por el nuevo.
    expect(r.descifrado).toHaveLength(4);
    for (const linea of r.descifrado) expect(linea).toContain(" ok ");
    for (const base of ["sigev", "cbinfra", "sir_database"]) {
      expect(r.descifrado).toContain(`${base}-${fecha}.sql.gz.gpg ok -- Dump completed`);
    }
  });

  it.skipIf(!BASH || !GPG)(conGpg("el nocturno deja en LAST_OK una fecha que la app sabe leer"), () => {
    enCarpetaTemporal((carpeta) => {
      programasDeMentira(carpeta, MENTIRAS);
      const r = bash(
        `${PREPARAR_ENSAYO}
export SIGEV_BACKUP_WORK="$PWD/work" SIGEV_BACKUP_PASS_FILE="$PWD/clave" SIGEV_BACKUP_DATA="$PWD/data" SIGEV_BACKUP_REMOTE=
bash "$SCRIPT" > salida.txt 2>&1
cat work/LAST_OK
gpgconf --kill gpg-agent 2>/dev/null; rm -rf "$G"`,
        carpeta,
        { SCRIPT: paraBash("deploy", "backup", "sigev-backup.sh") },
      );
      const sello = r.stdout.trim();

      expect(sello).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
      // Es lo que hace src/lib/admin/health-backup.ts con el contenido del archivo.
      expect(Math.abs(Date.now() - new Date(sello).getTime())).toBeLessThan(5 * 60_000);
    });
  });

  it.skipIf(!BASH || !GPG)(conGpg("el nocturno con remoto: sube las bases, después los archivos, y recién entonces poda el remoto acotado a *.gpg"), () => {
    const r = ensayarNocturno(":", "mentira:destino");
    const fecha = /^\[backup\] OK (\d{4}-\d{2}-\d{2})$/m.exec(r.salida)?.[1];

    expect(r.estado, r.salida).toBe("0");
    expect(r.rclone).toEqual([
      expect.stringMatching(new RegExp(`^rclone copy \\S+/work mentira:destino --include \\*-${fecha}\\*\\.gpg$`)),
      expect.stringMatching(new RegExp(`^rclone copy \\S+/work mentira:destino --include \\*-${fecha}\\*\\.gpg$`)),
      "rclone delete mentira:destino --min-age 30d --include *.gpg",
    ]);
  });

  it.skipIf(!BASH || !GPG)(conGpg("si falta uploads o recibos: quedan las tres bases cifradas y subidas, no hay archivo de archivos ni LAST_OK, falla nombrando la carpeta y no la crea"), () => {
    for (const falta of ["uploads", "recibos"]) {
      const r = ensayarNocturno(`rm -rf data/${falta}`, "mentira:destino");

      expect(r.estado, falta).toBe("1");
      expect(r.salida, falta).toMatch(new RegExp(`\\[backup\\] falta la carpeta \\S+/data/${falta}\\. No se crea\\.`));
      expect(r.salida, falta).toMatch(/\[backup\] FAILED at line \d+/);
      expect(r.bases, falta).toEqual(["sigev", "cbinfra", "sir_database"]);
      expect(r.carpeta.filter((nombre) => nombre.endsWith(".sql.gz.gpg")), falta).toHaveLength(3);
      expect(r.carpeta.filter((nombre) => !nombre.endsWith(".sql.gz.gpg")), falta).toEqual([]);
      // Las bases se subieron antes de mirar las carpetas; no hubo poda del remoto.
      expect(r.rclone, falta).toHaveLength(1);
      expect(r.rclone[0], falta).toMatch(/^rclone copy /);
      expect(r.datos, falta).toEqual(falta === "uploads" ? ["recibos"] : ["uploads"]);
    }
  });

  it.skipIf(!BASH || !GPG)(conGpg("si falla el rclone copy, sale con error y la línea FAILED aunque el fallo sea adentro de una función, sin LAST_OK ni archivo de archivos"), () => {
    // El rclone copy corre adentro de subir(): sin set -o errtrace el trap de error no lo ve.
    const r = ensayarNocturno(":", "mentira:destino", { ...MENTIRAS, rclone: 'echo "rclone $*" >> "$RCLONE"; exit 1' });

    expect(r.estado, r.salida).toBe("1");
    expect(r.salida).toMatch(/\[backup\] FAILED at line \d+/);
    expect(r.bases).toEqual(["sigev", "cbinfra", "sir_database"]);
    expect(r.rclone).toHaveLength(1);
    expect(r.carpeta.filter((nombre) => !nombre.endsWith(".sql.gz.gpg"))).toEqual([]);
  });

  it.skipIf(!BASH)(conBash("si falta la carpeta de trabajo, el nocturno falla al empezar con un mensaje claro y no la crea"), () => {
    const r = ensayarNocturno("rmdir work");

    expect(r.estado).toBe("1");
    expect(r.salida).toMatch(/\[backup\] no existe la carpeta de trabajo \S+\/work\. No se crea/);
    expect(r.salida).toMatch(/\[backup\] FAILED at line \d+/);
    expect(r.bases).toEqual([]);
    expect(r.carpeta).toEqual([]);
  });

  it.skipIf(!BASH || !GPG || WINDOWS)(
    WINDOWS
      ? "permisos: LAST_OK en 644 y cada .gpg en 600 (SE SALTEA en Windows: chmod no hace nada; se comprueba en el servidor, fase E1)"
      : conGpg("permisos: LAST_OK en 644 y cada .gpg en 600, también el que reemplaza a uno legible por todos"),
    () => {
      const r = ensayarNocturno('echo viejo > "work/sigev-$HOY.sql.gz.gpg"; chmod 644 "work/sigev-$HOY.sql.gz.gpg"');
      const cifrados = r.modos.filter((linea) => linea.endsWith(".gpg"));

      expect(r.estado, r.salida).toBe("0");
      expect(r.modos).toContain("644 LAST_OK");
      expect(cifrados).toHaveLength(4);
      for (const linea of cifrados) expect(linea).toMatch(/^600 /);
    },
  );
});
````

- [ ] **Paso 3: Correr y ver fallar**

**Solo las pruebas de texto.** Las que corren el script todavía no: el archivo es el viejo, que no entiende las variables de prueba y escribiría en `/var/sigev` de la PC.

```bash
npx vitest run tests/deploy-files.test.ts -t "el nocturno sigue|el nocturno: |el nocturno no crea" 2>&1 | grep -E "✓|×|Tests "
```

Esperado: `5 failed`. El archivo existe (es el viejo, movido) y falla por contenido: no tiene `umask 077`, ni la carpeta privada, ni las variables de entorno, y crea carpetas con `mkdir`.

- [ ] **Paso 4: Reemplazar el contenido de `deploy/backup/sigev-backup.sh`**

Son los seis cambios de la spec §5.1 más el séptimo de su sección 13 (`set -o errtrace` y la función `cortar`), y ninguno más. Contenido completo:

````bash
#!/usr/bin/env bash
# Backup nocturno: dumps de MariaDB + uploads y recibos, cifrado GPG, subida a
# Drive. Respalda TAMBIÉN cbinfra y sir_database (docs/09: el VPS no tiene
# ningún otro backup de esas bases).
#
# Dónde vive y quién lo corre: en el servidor corre la COPIA de root
# /etc/sigev/backup.sh, desde la única línea del crontab de root:
#   0 4 * * * /etc/sigev/backup.sh >> /var/log/sigev-backup.log 2>&1
# Nunca se ejecuta desde /srv/sigev: lo que está ahí lo puede cambiar el usuario
# sigev, y root no ejecuta archivos que sigev puede modificar. La copia se
# instala y se actualiza con los bloques de docs/infra/runbook.md ("Backups").
#
# Variables de entorno, solo para probarlo fuera del servidor
# (tests/deploy-files.test.ts). La línea del crontab no define ninguna: en el
# servidor corre siempre con los valores por defecto.
#   SIGEV_BACKUP_WORK       carpeta de trabajo       (/var/sigev/backups)
#   SIGEV_BACKUP_PASS_FILE  archivo de la clave      (/root/.sigev_backup_pass)
#   SIGEV_BACKUP_DATA       de donde salen uploads y recibos  (/var/sigev)
#   SIGEV_BACKUP_REMOTE     remoto de rclone         (gdrive:sigev-backups)
# Las tres rutas, sin definir o vacías, valen la de siempre. El remoto es
# distinto: sin definir vale el de siempre, y definido VACÍO quiere decir "sin
# remoto": no sube ni borra nada en Drive.
#
# No tiene candado: dos corridas a la vez pisarían los mismos archivos. A mano
# se corre lejos de las 04:00 (docs/infra/runbook.md, "Backups").
set -euo pipefail
# Todo lo que este script crea nace legible solo por root.
umask 077
# Sin esto, un fallo a mitad de camino sale mudo salvo por el exit code: el log
# del cron no dice en qué paso se cortó. Con errtrace el aviso vale también
# para lo que falla adentro de una función.
set -o errtrace
trap 'echo "[backup] FAILED at line $LINENO" >&2' ERR

STAMP=$(date +%F)
WORK=${SIGEV_BACKUP_WORK:-/var/sigev/backups}
PASS_FILE=${SIGEV_BACKUP_PASS_FILE:-/root/.sigev_backup_pass}
DATA=${SIGEV_BACKUP_DATA:-/var/sigev}
REMOTE=${SIGEV_BACKUP_REMOTE-gdrive:sigev-backups}
RETENTION_DAYS=30

# Corta con un mensaje y con la misma línea que deja el trap de error.
cortar() {
  echo "[backup] $1" >&2
  echo "[backup] FAILED at line ${BASH_LINENO[0]}" >&2
  exit 1
}

# Este script no crea ninguna carpeta. Como root, y con el umask de arriba, una
# carpeta de trabajo nueva quedaría en 700 y /admin/salud no podría leer el
# sello; y `uploads` o `recibos` quedarían de root, y la app perdería la
# escritura. Si falta la de trabajo, falla acá y no la crea.
[ -d "$WORK" ] || cortar "no existe la carpeta de trabajo $WORK. No se crea: tiene que ser root:sigev 750 (docs/infra/runbook.md)."

# Restos de una corrida cortada.
rm -rf "$WORK"/.trabajo-*

# Los volcados en claro se escriben y se cifran en una carpeta privada (700,
# de root), que se borra siempre al salir. La carpeta de trabajo es legible por
# el grupo sigev (para el sello), y ahí solo pueden quedar los .gpg.
TMP=$(mktemp -d "$WORK/.trabajo-XXXXXX")
trap 'rm -rf "$TMP"' EXIT

# Cifra un archivo de la carpeta privada y deja solo el .gpg, en la de trabajo.
# El mv reemplaza al del mismo día si ya había uno: queda en 600 aunque el
# anterior tuviera otros permisos.
cifrar() {
  gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase-file "$PASS_FILE" "$TMP/$1"
  rm "$TMP/$1"
  mv "$TMP/$1.gpg" "$WORK/$1.gpg"
}

# Sube al remoto los .gpg de hoy. Cuando corre, en la carpeta privada no queda
# ningún .gpg: el --include coincide a cualquier profundidad y los subiría dos
# veces.
subir() {
  [ -n "$REMOTE" ] || return 0
  rclone copy "$WORK" "$REMOTE" --include "*-$STAMP*.gpg"
}

# Las bases van primero y se respaldan siempre: una carpeta de SIGeV que falte
# no puede dejar sin backup a las bases de CB Infra y de sir.
for db in sigev cbinfra sir_database; do
  mysqldump --single-transaction --routines "$db" | gzip > "$TMP/$db-$STAMP.sql.gz"
  cifrar "$db-$STAMP.sql.gz"
done
subir

# Recién ahora, los archivos de SIGeV. Si falta una carpeta no se crea: las
# bases ya están subidas, no se arma el archivo de archivos y no se escribe
# LAST_OK (Salud lo marca cuando pasan 26 horas sin un backup completo).
for d in uploads recibos; do
  [ -d "$DATA/$d" ] || cortar "falta la carpeta $DATA/$d. No se crea. Las tres bases ya quedaron respaldadas; no se respaldaron los archivos ni se escribió LAST_OK (docs/infra/runbook.md)."
done
tar -czf "$TMP/files-$STAMP.tar.gz" -C "$DATA" uploads recibos
cifrar "files-$STAMP.tar.gz"
subir

find "$WORK" -name '*.gpg' -mtime +"$RETENTION_DAYS" -delete
# Acotado a *.gpg: sin el filtro, la poda por antigüedad barre cualquier archivo
# que viva en el remoto, no solo los backups que sube este script.
if [ -n "$REMOTE" ]; then
  rclone delete "$REMOTE" --min-age "${RETENTION_DAYS}d" --include "*.gpg"
fi

# Sello de última corrida buena: /admin/salud lee su antigüedad para avisar si
# los backups se cortaron sin que nadie mire el log. Lo lee el usuario sigev:
# por eso 644 explícito (con el umask de arriba nacería en 600 y el panel diría
# "sin permiso"). Es lo último que se escribe.
date -u +%FT%TZ > "$TMP/LAST_OK"
chmod 644 "$TMP/LAST_OK"
mv "$TMP/LAST_OK" "$WORK/LAST_OK"
echo "[backup] OK $STAMP"
````

Dónde está cada uno de los seis cambios:

| Cambio de la spec | Dónde |
|---|---|
| 1. `umask 077`, carpeta privada `.trabajo-*` que se borra siempre, de ahí solo salen los `.gpg` con `mv`, y se borran los restos al empezar | `umask 077`; `rm -rf "$WORK"/.trabajo-*`; `TMP=$(mktemp -d …)`; `trap 'rm -rf "$TMP"' EXIT`; la función `cifrar` |
| 2. `LAST_OK` con `chmod 644` explícito | las tres últimas líneas antes del `echo` final (se escribe en la carpeta privada, se le da `644` y se mueve) |
| 3. No crea ninguna carpeta; si falta la de trabajo falla al empezar | no hay `mkdir`; `[ -d "$WORK" ] \|\| cortar …` |
| 4. Las bases primero y siempre; recién después `uploads` y `recibos` | el `for db in …` con su `subir`, antes del `for d in uploads recibos` |
| 5. Cuatro variables de entorno | las cuatro líneas `WORK=`, `PASS_FILE=`, `DATA=`, `REMOTE=` y los dos `[ -n "$REMOTE" ]` |
| 6. Comentarios al día | el encabezado |

**El séptimo cambio.** No está entre los seis de la spec §5.1; quedó aceptado el 28/11/2026 y anotado en la spec, sección 13. Son dos cosas que hicieron falta para cumplir los otros seis (medidas en la PC), y nada más:
- `set -o errtrace`: sin eso, un fallo adentro de una función (`cifrar`, `subir`) no dispara el `trap … ERR`, y el log quedaría sin la línea `[backup] FAILED at line`, que es la que la fase E1 busca.
- La función `cortar`: los dos cortes propios (falta la carpeta de trabajo, falta `uploads` o `recibos`) escriben su mensaje y la misma línea `[backup] FAILED at line`.

Lo que **no** cambió y conviene saber: igual que el script de hoy, se detiene en el primer comando que falla. Si el volcado de una base falla, las que venían después no se vuelcan esa noche y no se sube nada; `LAST_OK` no se escribe y `/admin/salud` lo marca a las 26 horas. Y si lo mata una señal (un apagado), no deja la línea `[backup] FAILED`: se ve porque tampoco está la de `[backup] OK`. Los dos casos se corrieron en la revisión del plan, en un contenedor Ubuntu 22.04 con permisos de verdad: en ninguno quedó nada en claro en la carpeta de trabajo.

- [ ] **Paso 5: Correr y ver pasar**

```bash
git add deploy/backup/sigev-backup.sh tests/deploy-files.test.ts
bash -n deploy/backup/sigev-backup.sh && echo "sintaxis OK"
git ls-files -s deploy/backup/sigev-backup.sh
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 6
```

Esperado: `sintaxis OK`; `100755`; en Windows `Tests  38 passed | 1 skipped (39)` (la que se saltea es la de permisos; en Linux, `39 passed`). Ninguna puede decir `SE SALTEA: no se encontró`.

- [ ] **Paso 6: Mutación (seis)**

1. Sacar `sir_database` del `for db in sigev cbinfra sir_database; do` y correr `npx vitest run tests/deploy-files.test.ts -t "las tres bases"`. Esperado: `3 failed` (la de texto, la que lo corre y "si falta uploads o recibos: quedan las tres bases…", que también las cuenta). Restaurar.
2. Borrar la línea `umask 077` y correr `npx vitest run tests/deploy-files.test.ts -t "umask 077"`. Esperado: `1 failed`. Restaurar.
3. Mover las tres líneas del sello (`date -u +%FT%TZ > "$TMP/LAST_OK"`, `chmod 644 …` y `mv …`) arriba del `if [ -n "$REMOTE" ]; then` de la poda del remoto y correr `npx vitest run tests/deploy-files.test.ts -t "es lo último que escribe"`. Esperado: `1 failed` (un `LAST_OK` escrito antes de la poda diría "backup completo" aunque la poda falle). Restaurar con `git checkout -- deploy/backup/sigev-backup.sh` y comprobar que todo vuelve a verde.
4. Borrar la línea `set -o errtrace` y correr `npx vitest run tests/deploy-files.test.ts -t "nocturno|rclone copy|uploads o recibos|carpeta de trabajo"`. Esperado: `1 failed`, solo "si falla el rclone copy…": el fallo es adentro de `subir` y, sin `errtrace`, sale con error pero sin la línea `[backup] FAILED at line`. Restaurar.
5. Agregar `  cp "$TMP/$db-$STAMP.sql.gz" "$WORK/"` arriba de `  cifrar "$db-$STAMP.sql.gz"` y correr `npx vitest run tests/deploy-files.test.ts -t "nocturno"`. Esperado: en rojo "el nocturno: umask 077…" (la lista cerrada de las líneas que nombran `WORK`; la regex de `(>|-czf|-o)` no ve un `cp`), y además las que lo corren y miran la carpeta. Restaurar.
6. Agregar `echo x > "${WORK}/x.sql.gz"` debajo de la línea `tar -czf …` y correr `npx vitest run tests/deploy-files.test.ts -t "nocturno"`. Esperado: `2 failed` (la de texto, por la misma lista, y la que lo corre). Restaurar como en la 3.

- [ ] **Paso 7: Revisión con Opus (Extra) y correcciones**

Subagente (`model: "opus"`, `effort: "xhigh"`) con la spec §5.1 (`deploy/backup/sigev-backup.sh`: los seis cambios y el párrafo "Sigue igual"), su sección 13 (el séptimo cambio) y §10.1, y `git diff origin/main -M -- scripts/backup.sh deploy/backup/sigev-backup.sh`. Que compruebe, línea por línea contra el script viejo: que lo que la spec dice que sigue igual, sigue igual (las tres bases, `mysqldump --single-transaction --routines`, gzip, gpg AES256 con `--passphrase-file`, `rclone copy` con el mismo `--include`, la retención de 30 días local y remota acotada a `*.gpg`, el sello, el `trap` con el número de línea); que no hay ningún momento en que un volcado sin cifrar quede en la carpeta de trabajo; y que con `SIGEV_BACKUP_REMOTE` sin definir (el servidor) el remoto es `gdrive:sigev-backups`.

- [ ] **Paso 8: Commit y push**

```bash
git commit -m "feat(deploy): nightly backup moves to deploy/backup, dumps in a private folder, databases first, never creates folders, LAST_OK readable by the app"
git push
```

---

## Task 5: `deploy/backup/sigev-backup-predeploy.sh` (el backup previo a cada despliegue)

**Modelo:** Opus, esfuerzo Extra (ante la duda, difícil: corre como root y decide si un backup vale). Revisión: Opus, Extra.

**Files:**
- Create: `deploy/backup/sigev-backup-predeploy.sh` (modo `100755` en el índice)
- Modify: `tests/deploy-files.test.ts` (la constante `SCRIPTS` y una sección al final)

**Interfaces:**
- Consumes: `PREPARAR_ENSAYO`, `INFORMAR_ENSAYO`, `MENTIRAS`, `informe` (Tarea 4).
- Produces: el script acepta `SIGEV_PREDEPLOY_DIR` y `SIGEV_BACKUP_PASS_FILE`. Su última línea es `[backup-predeploy] OK <ruta del archivo>`, que es la que mira el runbook antes de cada despliegue.

- [ ] **Paso 1: Las pruebas**

En `tests/deploy-files.test.ts`:

```text
de: const SCRIPTS = ["deploy/backup/sigev-backup.sh", "deploy/scripts/deploy.sh"];
 a: const SCRIPTS = ["deploy/backup/sigev-backup-predeploy.sh", "deploy/backup/sigev-backup.sh", "deploy/scripts/deploy.sh"];
```

Y agregar al final del archivo:

````ts
// ───────────────────────────── backup previo ─────────────────────────────

describe("deploy/backup: el previo a cada despliegue", () => {
  const previo = () => leer("deploy", "backup", "sigev-backup-predeploy.sh");

  it("el previo: solo la base sigev, verifica el final del volcado, fuera de /var/sigev/backups, y exige root salvo en la prueba", () => {
    const codigo = sinComentarios(previo());

    expect(codigo).toContain("set -euo pipefail");
    expect(codigo).toContain("umask 077");
    expect(codigo).toContain(`trap 'echo "[backup-predeploy] FAILED at line $LINENO" >&2' ERR`);
    expect(codigo.match(/\bmysqldump\b/g)).toHaveLength(1);
    // La tubería entera: una línea de más abajo del mysqldump (un --databases otra sigev) volcaría otra base.
    expect(codigo).toContain(
      'mysqldump --single-transaction --routines sigev \\\n  | gzip \\\n  | gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase-file "$PASS_FILE" -o "$PARCIAL"\n',
    );
    expect(codigo).not.toMatch(/cbinfra|sir_database|rclone/);
    expect(codigo).toContain("DEST=${SIGEV_PREDEPLOY_DIR:-/var/backups/sigev-predeploy}");
    expect(codigo).toContain("PASS_FILE=${SIGEV_BACKUP_PASS_FILE:-/root/.sigev_backup_pass}");
    expect(codigo).not.toContain("/var/sigev/backups");
    // Exige root (y corta, no solo avisa); se saltea únicamente si la carpeta de destino viene por variable.
    expect(codigo).toContain(
      'if [ -z "${SIGEV_PREDEPLOY_DIR:-}" ] && [ "$(id -u)" != 0 ]; then\n  cortar "hay que correrlo como root: /etc/sigev/backup-predeploy.sh"\nfi\n',
    );
    expect(codigo.indexOf('[ "$(id -u)" != 0 ]')).toBeLessThan(codigo.indexOf("mkdir -p"));
    expect(codigo.indexOf('[ "$(id -u)" != 0 ]')).toBeLessThan(codigo.indexOf("mysqldump "));
    expect(codigo).toContain('"-- Dump completed"*) ;;');
    expect(codigo).toMatch(/^KEEP=10$/m);
  });

  it("el previo: el parcial es de esta corrida, se publica con un enlace que nunca pisa, llega al disco antes del OK y la retención no borra el recién creado", () => {
    const codigo = sinComentarios(previo());
    const orden = [
      'PARCIAL=""\n',
      '[ ! -e "$OUT" ] || cortar "ya existe $OUT (un backup de este mismo minuto) y no se pisa.',
      `trap '[ -z "$PARCIAL" ] || rm -f -- "$PARCIAL"' EXIT\n`,
      'PARCIAL=$(mktemp "$OUT.parcial.XXXXXX")\n',
      "mysqldump --single-transaction --routines sigev \\\n",
      'FINAL=$(gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file "$PASS_FILE" "$PARCIAL" | gunzip | tail -n 1)\n',
      'ln -- "$PARCIAL" "$OUT" || cortar "ya existe $OUT (otra corrida de este mismo minuto) y no se pisa."\n',
      'sync -- "$OUT" "$DEST" || sync\n',
      // Los parciales no terminan en .gpg: no cuentan entre los últimos 10.
      'ls -1 "$DEST"/sigev-*.sql.gz.gpg | sort -r | tail -n +"$((KEEP + 1))" | while IFS= read -r viejo; do\n',
      '  [ "$viejo" = "$OUT" ] || rm -f -- "$viejo"\n',
      'echo "[backup-predeploy] OK $OUT"',
    ];
    let desde = 0;
    for (const paso of orden) {
      const posicion = codigo.indexOf(paso, desde);
      expect(posicion, paso).toBeGreaterThanOrEqual(0);
      desde = posicion + 1;
    }
    expect(codigo.trimEnd().endsWith('echo "[backup-predeploy] OK $OUT"')).toBe(true);
    // Nada se publica con mv, que reemplaza sin avisar.
    expect(codigo).not.toMatch(/\bmv\b/);
  });

  /** Corre el backup previo de verdad, con la carpeta de destino por variable (así no exige root). */
  const ensayarPrevio = (preparar = ":", env: Record<string, string> = {}, mentiras = MENTIRAS) =>
    enCarpetaTemporal((carpeta) => {
      programasDeMentira(carpeta, mentiras);
      const script = `${PREPARAR_ENSAYO}
export SIGEV_PREDEPLOY_DIR="$PWD/destino" SIGEV_BACKUP_PASS_FILE="$PWD/clave"
DESTINO="$PWD/destino"
bash "$SCRIPT" > salida.txt 2>&1
ESTADO=$?
echo "@@estado"; echo "$ESTADO"
echo "@@carpeta"; ls -A destino 2>/dev/null
${INFORMAR_ENSAYO}`;
      return informe(bash(script, carpeta, { SCRIPT: paraBash("deploy", "backup", "sigev-backup-predeploy.sh"), PREPARAR: preparar, ...env }));
    });

  it.skipIf(!BASH || !GPG)(conGpg("el previo, corrido de verdad: pide solo sigev, deja su archivo, escribe su ruta y no llama a rclone"), () => {
    const r = ensayarPrevio();

    expect(r.estado, r.salida).toBe("0");
    expect(r.bases).toEqual(["sigev"]);
    expect(r.rclone).toEqual([]);
    expect(r.carpeta).toHaveLength(1);
    expect(r.carpeta[0]).toMatch(/^sigev-\d{4}-\d{2}-\d{2}-\d{4}\.sql\.gz\.gpg$/);
    expect(r.salida).toMatch(new RegExp(`^\\[backup-predeploy\\] OK \\S+/destino/${r.carpeta[0].replaceAll(".", "\\.")}$`, "m"));
    expect(r.descifrado).toEqual([`${r.carpeta[0]} ok -- Dump completed`]);
  });

  it.skipIf(!BASH || !GPG)(conGpg("el previo rechaza un volcado que no termina en Dump completed, y no deja ningún archivo"), () => {
    const r = ensayarPrevio(":", { VOLCADO_CORTADO: "1" });

    expect(r.estado).toBe("1");
    expect(r.salida).toContain("el volcado no termina en '-- Dump completed'");
    expect(r.salida).toMatch(/\[backup-predeploy\] FAILED at line \d+/);
    expect(r.carpeta).toEqual([]);
  });

  it.skipIf(!BASH || !GPG)(conGpg("el previo falla si mysqldump sale con error aunque el volcado parezca completo, y no deja ningún archivo"), () => {
    // Sin pipefail la tubería valdría lo que sale gpg, y el final "-- Dump completed" no alcanza para saber que salió bien.
    const r = ensayarPrevio(":", {}, { ...MENTIRAS, mysqldump: `${MENTIRAS.mysqldump}\nexit 2` });

    expect(r.estado).not.toBe("0");
    expect(r.salida).toMatch(/\[backup-predeploy\] FAILED at line \d+/);
    expect(r.salida).not.toContain("[backup-predeploy] OK");
    expect(r.bases).toEqual(["sigev"]);
    expect(r.carpeta).toEqual([]);
  });

  it.skipIf(!BASH || !GPG)(conGpg("el previo conserva los últimos 10 y no toca lo que no es suyo"), () => {
    const r = ensayarPrevio('mkdir destino; for d in 01 02 03 04 05 06 07 08 09 10 11 12; do echo x > "destino/sigev-2026-01-$d-0000.sql.gz.gpg"; done; echo otro > destino/otro.txt');
    const backups = r.carpeta.filter((nombre) => nombre.startsWith("sigev-"));

    expect(r.estado, r.salida).toBe("0");
    expect(backups).toHaveLength(10);
    expect(backups).not.toContain("sigev-2026-01-01-0000.sql.gz.gpg");
    expect(backups).not.toContain("sigev-2026-01-03-0000.sql.gz.gpg");
    expect(backups).toContain("sigev-2026-01-04-0000.sql.gz.gpg");
    expect(r.carpeta).toContain("otro.txt");
  });

  it.skipIf(!BASH || !GPG)(conGpg("el previo nunca borra el que acaba de crear, aunque haya 10 con nombres posteriores (el reloj volvió atrás)"), () => {
    const r = ensayarPrevio('mkdir destino; for d in 01 02 03 04 05 06 07 08 09 10; do echo x > "destino/sigev-2099-01-$d-0000.sql.gz.gpg"; done');
    const nuevo = /^\[backup-predeploy\] OK \S+\/destino\/(\S+)$/m.exec(r.salida)?.[1];

    expect(r.estado, r.salida).toBe("0");
    expect(nuevo).toMatch(/^sigev-\d{4}-\d{2}-\d{2}-\d{4}\.sql\.gz\.gpg$/);
    expect(r.carpeta).toHaveLength(11);
    expect(r.descifrado).toContain(`${nuevo} ok -- Dump completed`);
  });

  it.skipIf(!BASH || !GPG)(conGpg("el previo no pisa un backup del mismo minuto: frena antes de volcar y lo deja como estaba"), () => {
    // Uno con el nombre de este minuto y otro con el del que viene, sacados de una sola lectura del reloj: el
    // script lee el suyo después, así que su minuto es uno de los dos.
    const r = ensayarPrevio('mkdir destino; T=$(date +%s); for m in "$(date -d "@$T" +%F-%H%M)" "$(date -d "@$((T + 60))" +%F-%H%M)"; do echo anterior > "destino/sigev-$m.sql.gz.gpg"; done');

    expect(r.estado).toBe("1");
    expect(r.salida).toMatch(/\[backup-predeploy\] ya existe \S+\/destino\/sigev-\S+\.sql\.gz\.gpg \(un backup de este mismo minuto\) y no se pisa/);
    expect(r.salida).toMatch(/\[backup-predeploy\] FAILED at line \d+/);
    expect(r.bases).toEqual([]);
    expect(r.carpeta).toHaveLength(2);
    // Los dos siguen siendo los de antes: ninguno pasó a ser un .gpg de verdad.
    expect(r.descifrado).toEqual(r.carpeta.map((nombre) => `${nombre} NO-DESCIFRA`));
  });

  it.skipIf(!BASH || !GPG)(conGpg("el previo frena si otra corrida del mismo minuto publica su archivo mientras este vuelca, y no lo pisa"), () => {
    // El mysqldump de mentira hace de la otra corrida: deja el archivo final cuando la guarda de "ya existe" ya pasó.
    const otraCorrida = 'for p in "$SIGEV_PREDEPLOY_DIR"/sigev-*.parcial*; do [ -e "$p" ] && echo "otra corrida" > "${p%.parcial*}"; done';
    const r = ensayarPrevio(":", {}, { ...MENTIRAS, mysqldump: `${otraCorrida}\n${MENTIRAS.mysqldump}` });

    expect(r.estado).toBe("1");
    expect(r.salida).toMatch(/\[backup-predeploy\] ya existe \S+\/destino\/sigev-\S+\.sql\.gz\.gpg \(otra corrida de este mismo minuto\) y no se pisa/);
    expect(r.salida).toMatch(/\[backup-predeploy\] FAILED at line \d+/);
    // Queda solo el de la otra corrida, como estaba, y ningún parcial.
    expect(r.carpeta).toHaveLength(1);
    expect(r.descifrado).toEqual([`${r.carpeta[0]} NO-DESCIFRA`]);
  });

  it.skipIf(!BASH || !GPG || WINDOWS)(
    WINDOWS ? "permisos: el archivo queda en 600 (SE SALTEA en Windows: chmod no hace nada)" : conGpg("permisos: el archivo queda en 600"),
    () => {
      const r = ensayarPrevio();

      expect(r.estado, r.salida).toBe("0");
      expect(r.modos).toHaveLength(1);
      expect(r.modos[0]).toMatch(/^600 sigev-/);
    },
  );
});
````

- [ ] **Paso 2: Correr y ver fallar**

```bash
npx vitest run tests/deploy-files.test.ts -t "el previo|scripts de deploy" 2>&1 | grep -E "✓|×|↓|Tests " | head -n 12
```

Esperado: fallan las del previo (no existe el archivo) y las tres de "scripts de deploy/" (falta uno de los esperados).

- [ ] **Paso 3: Crear `deploy/backup/sigev-backup-predeploy.sh`**

Sigue los ocho puntos de la spec §5.1, más los de su sección 13: no pisa un backup del mismo minuto (punto 8), y el parcial propio de cada corrida, la publicación con `ln`, el `sync` y la retención que no borra el recién creado (punto 12). Contenido completo:

````bash
#!/usr/bin/env bash
# Backup previo a cada despliegue: solo la base `sigev`, comprimida y cifrada
# con la misma clave del backup nocturno, con el final del volcado verificado.
# Guarda los últimos 10. No sube nada a Drive.
#
# Dónde vive y quién lo corre: en el servidor corre la COPIA de root
# /etc/sigev/backup-predeploy.sh, a mano y antes de cada despliegue
# (docs/infra/runbook.md, "Desplegar"). Nunca se ejecuta desde /srv/sigev: lo
# que está ahí lo puede cambiar el usuario sigev, y root no ejecuta archivos
# que sigev puede modificar.
#
# Deja los archivos en /var/backups/sigev-predeploy (700, de root), fuera de
# /var/sigev/backups a propósito: la limpieza por antigüedad y la subida a
# Drive del backup nocturno recorren esa carpeta.
#
# Variables de entorno, solo para probarlo fuera del servidor
# (tests/deploy-files.test.ts). En el servidor nadie las define: corre siempre
# con los valores por defecto. Sin definir o vacías, valen la de siempre.
#   SIGEV_PREDEPLOY_DIR     carpeta de destino     (/var/backups/sigev-predeploy)
#   SIGEV_BACKUP_PASS_FILE  archivo de la clave    (/root/.sigev_backup_pass)
set -euo pipefail
# Todo lo que este script crea nace legible solo por root.
umask 077
trap 'echo "[backup-predeploy] FAILED at line $LINENO" >&2' ERR

DEST=${SIGEV_PREDEPLOY_DIR:-/var/backups/sigev-predeploy}
PASS_FILE=${SIGEV_BACKUP_PASS_FILE:-/root/.sigev_backup_pass}
KEEP=10

# Corta con un mensaje y con la misma línea que deja el trap de error.
cortar() {
  echo "[backup-predeploy] $1" >&2
  echo "[backup-predeploy] FAILED at line ${BASH_LINENO[0]}" >&2
  exit 1
}

# Exige root. Se saltea solo cuando la carpeta de destino viene por variable,
# que es el caso de la prueba; en el servidor nadie la define.
if [ -z "${SIGEV_PREDEPLOY_DIR:-}" ] && [ "$(id -u)" != 0 ]; then
  cortar "hay que correrlo como root: /etc/sigev/backup-predeploy.sh"
fi
[ -s "$PASS_FILE" ] || cortar "falta el archivo de la clave ($PASS_FILE)."

# La carpeta de destino, solo para root (700), si todavía no existe.
if [ ! -d "$DEST" ]; then
  mkdir -p "$DEST"
  chmod 700 "$DEST"
fi

OUT="$DEST/sigev-$(date +%F-%H%M).sql.gz.gpg"
PARCIAL=""
# Nunca pisa un backup. El nombre lleva la hora y el minuto: uno del mismo
# minuto puede ser el único que guarda el estado anterior (el que se sacó
# recién, antes de restaurar la base, por ejemplo).
[ ! -e "$OUT" ] || cortar "ya existe $OUT (un backup de este mismo minuto) y no se pisa. Esperar un minuto y volver a correrlo."
# Si algo falla, no queda un archivo a medias con nombre de backup. El parcial
# tiene un nombre propio de esta corrida: dos corridas del mismo minuto nunca
# escriben en el mismo archivo.
trap '[ -z "$PARCIAL" ] || rm -f -- "$PARCIAL"' EXIT
PARCIAL=$(mktemp "$OUT.parcial.XXXXXX")

# El volcado nunca toca el disco sin cifrar.
mysqldump --single-transaction --routines sigev \
  | gzip \
  | gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase-file "$PASS_FILE" -o "$PARCIAL"

# Se vuelve a abrir: un .gpg que no descifra, o cuyo volcado no llega hasta el
# final, no es un backup. --no-symkey-cache: que descifre con el archivo de la
# clave y no con lo que gpg-agent recuerde del cifrado de recién.
FINAL=$(gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file "$PASS_FILE" "$PARCIAL" | gunzip | tail -n 1)
case "$FINAL" in
  "-- Dump completed"*) ;;
  *) cortar "el volcado no termina en '-- Dump completed': ese archivo no cuenta como backup y se borró. No desplegar." ;;
esac
# Se publica con un enlace y no con mv: ln nunca reemplaza. Si otra corrida de
# este mismo minuto publicó el suyo después de la guarda de arriba, esta frena
# y el de la otra queda como estaba. El parcial lo borra el trap al salir.
ln -- "$PARCIAL" "$OUT" || cortar "ya existe $OUT (otra corrida de este mismo minuto) y no se pisa."
# El archivo y su entrada en la carpeta, al disco antes de decir OK: si el
# servidor se cae enseguida, sin esto puede quedar vacío con su nombre final.
# Donde sync no puede con un archivo (en Git Bash, en la prueba, da "Permission
# denied"), sync a secas, que baja todo.
sync -- "$OUT" "$DEST" || sync

# Quedan los últimos $KEEP (el nombre lleva la fecha y la hora: el orden por
# nombre es el orden en el tiempo; los parciales no terminan en .gpg y no
# cuentan). El recién creado nunca se borra: si el reloj volvió atrás, su
# nombre ordena antes que los de antes y sería el primero en irse.
ls -1 "$DEST"/sigev-*.sql.gz.gpg | sort -r | tail -n +"$((KEEP + 1))" | while IFS= read -r viejo; do
  [ "$viejo" = "$OUT" ] || rm -f -- "$viejo"
done

echo "[backup-predeploy] OK $OUT"
````

Notas:
- La carpeta de destino se crea con `mkdir -p` y `chmod 700` y no con `install -d -m 700`: en Git for Windows `install -d -m` falla, y la prueba corre el script de verdad.
- El volcado nunca toca el disco sin cifrar: va por una tubería hasta `gpg`.
- `--no-symkey-cache` en la comprobación: sin eso, `gpg-agent` puede descifrar con lo que recuerda del cifrado de recién y la comprobación no probaría el archivo de la clave.
- **Nunca pisa un backup del mismo minuto** (spec, sección 13). Salió de la revisión del plan, corriendo "Restaurar la base" del runbook contra una MariaDB 10.11 de verdad: el bloque saca un backup previo antes de tocar la base; si la carga falla y se lo vuelve a correr dentro del mismo minuto, el segundo backup tenía el mismo nombre y pisaba al primero, que era la única copia del estado anterior. Ahora el segundo frena antes de volcar.
- **Tampoco lo pisa otra corrida que termina mientras esta vuelca** (spec, sección 13, punto 12). Cada corrida escribe en su propio parcial (`mktemp "$OUT.parcial.XXXXXX"`) y publica con `ln`, que a diferencia de `mv` nunca reemplaza: si el archivo final apareció después de la guarda de "ya existe", frena y el de la otra queda como estaba. El parcial lo borra el `trap` al salir, también cuando todo sale bien (el archivo final es otro nombre del mismo contenido). Sin `flock` a propósito: Git for Windows no lo trae, y la prueba corre el script de verdad. `ln` hace un enlace duro de verdad en Git Bash y en Ubuntu 22.04 (medido: dos nombres, el mismo número de inodo; borrado el parcial, el final sigue entero), y el archivo final queda en `600`.
- **`sync -- "$OUT" "$DEST" || sync` antes del OK** (punto 12): sin eso, si el servidor se cae enseguida, en ext4 el archivo puede quedar vacío con su nombre final. En Ubuntu 22.04 (coreutils 8.32) `sync` con argumentos sincroniza el archivo y la carpeta y termina en 0 (medido como root en un contenedor 22.04). En Git Bash, en la prueba, el primero falla con `Permission denied` (no puede sincronizar un archivo abierto solo para leer) y corre `sync` a secas, que baja todo; un `sync` de coreutils anterior a 8.24 ignora los argumentos y termina en 0. En ningún caso el `sync` hace fallar el script.
- **La retención nunca borra el recién creado** (punto 12): si el reloj volvió atrás (o cambió la zona horaria) y ya había 10 con nombres que ordenan después, el nuevo era el primero en irse y el script decía OK con un archivo que ya no existía. Los parciales no cuentan: no terminan en `.gpg`.

- [ ] **Paso 4: Correr y ver pasar**

```bash
git add deploy/backup/sigev-backup-predeploy.sh tests/deploy-files.test.ts
git update-index --chmod=+x deploy/backup/sigev-backup-predeploy.sh
bash -n deploy/backup/sigev-backup-predeploy.sh && echo "sintaxis OK"
git ls-files -s deploy/backup/
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 6
```

Esperado: `sintaxis OK`; los dos scripts de `deploy/backup/` en `100755`; en Windows `Tests  47 passed | 2 skipped (49)` (en Linux, `49 passed`).

- [ ] **Paso 5: Mutación (nueve)**

Todas con `npx vitest run tests/deploy-files.test.ts -t "el previo"` salvo las dos primeras, que usan su propio filtro.

1. Cambiar `"-- Dump completed"*) ;;` por `*) ;;` (deja pasar cualquier volcado) y correr con `-t "rechaza un volcado|verifica el final"`. Esperado: `2 failed`. Restaurar. (Un `*"-"*) ;;` no sirve de mutación: la última línea del volcado cortado de mentira no tiene ningún `-` y el script lo sigue rechazando.)
2. Borrar la línea que empieza con `[ ! -e "$OUT" ] || cortar "ya existe` y correr con `-t "no pisa un backup"`. Esperado: `1 failed`. Restaurar.
3. Cambiar `ln -- "$PARCIAL" "$OUT" || cortar "ya existe $OUT (otra corrida de este mismo minuto) y no se pisa."` por `mv -- "$PARCIAL" "$OUT"`. Esperado: `2 failed` (la de texto del parcial y la de la otra corrida que publica mientras esta vuelca: su archivo queda pisado). Restaurar.
4. Cambiar `PARCIAL=$(mktemp "$OUT.parcial.XXXXXX")` por `PARCIAL="$OUT.parcial"`. Esperado: en rojo la de texto del parcial (y, según quién llegue primero, la de la otra corrida). Restaurar.
5. Borrar la línea `sync -- "$OUT" "$DEST" || sync`. Esperado: `1 failed`, la de texto del parcial (lo que hace el `sync` no se ve en la prueba). Restaurar.
6. Cambiar `  [ "$viejo" = "$OUT" ] || rm -f -- "$viejo"` por `  rm -f -- "$viejo"`. Esperado: `2 failed` (la de texto y "nunca borra el que acaba de crear…"). Restaurar.
7. Agregar `  --databases otra sigev \` debajo de `mysqldump --single-transaction --routines sigev \`. Esperado: `1 failed`, la primera de texto, que fija la tubería entera (el `mysqldump` de mentira toma el último argumento y no lo ve). Restaurar.
8. Cambiar `KEEP=10` por `KEEP=10${SIGEV_KEEP:-}`. Esperado: `1 failed`, la primera de texto (`^KEEP=10$`): con la variable sin definir vale 10 y la que lo corre pasa. Restaurar.
9. Agregar `set +o pipefail` debajo de `umask 077`. Esperado: `1 failed`, "falla si mysqldump sale con error aunque el volcado parezca completo…": la línea `set -euo pipefail` sigue ahí, pero la tubería valdría lo que sale `gpg`. Restaurar con `git checkout -- deploy/backup/sigev-backup-predeploy.sh` y `git update-index --chmod=+x deploy/backup/sigev-backup-predeploy.sh`, y comprobar que todo vuelve a verde.

- [ ] **Paso 6: Revisión con Opus (Extra) y correcciones**

Subagente (`model: "opus"`, `effort: "xhigh"`) con la spec §5.1 (`deploy/backup/sigev-backup-predeploy.sh`, los ocho puntos), el bloque de backup de `docs/10` §4.1 que este script reemplaza (`git show origin/main:docs/10-runbook-dominio-produccion.md`, líneas 292 a 301) y el `git diff --cached`. Que recorra los ocho puntos y los de la sección 13 (puntos 8 y 12), y que busque: un camino en que quede un archivo a medias con nombre de backup; un camino en que se borre o se pise un backup bueno antes de tener el nuevo; y si la exigencia de root se puede saltear en el servidor.

- [ ] **Paso 7: Commit y push**

```bash
git commit -m "feat(deploy): pre-deploy backup script, sigev database only, verifies the dump reaches its end and keeps the last ten"
git push
```

---

## Task 6: `deploy/nginx/vecinalciudadela.ar.conf`

**Modelo:** Sonnet, esfuerzo Extra. Revisión: Opus, Extra.

**Files:**
- Create: `deploy/nginx/vecinalciudadela.ar.conf`
- Modify: `tests/deploy-files.test.ts` (una sección al final)

- [ ] **Paso 1: Agregar las pruebas al final de `tests/deploy-files.test.ts`**

````ts
// ───────────────────────────── Nginx ─────────────────────────────

describe("deploy/nginx/vecinalciudadela.ar.conf", () => {
  const conf = () => leer("deploy", "nginx", "vecinalciudadela.ar.conf");
  /** El cuerpo de una location, sin comentarios. */
  const location = (ruta: string) => {
    const desde = conf().indexOf(`    location ${ruta} {\n`);
    return desde < 0 ? undefined : sinComentarios(conf().slice(desde, conf().indexOf("\n    }\n", desde)));
  };

  it("las tareas programadas no se alcanzan desde internet: /api/cron/ devuelve 404 sin pasar por la app", () => {
    expect(location("/api/cron/")).toBeDefined();
    expect(location("/api/cron/")).toContain("return 404;");
    expect(location("/api/cron/")).not.toContain("proxy_pass");
    // Antes de location /, dentro del server del dominio.
    expect(conf().indexOf("location /api/cron/ {")).toBeGreaterThan(conf().indexOf("server_name vecinalciudadela.ar;"));
    expect(conf().indexOf("location /api/cron/ {")).toBeLessThan(conf().indexOf("location / {"));
  });

  it("entre real_ip_header y location / no hay nada más que la location nueva", () => {
    // Un `return 404;` a nivel server en vez de un comentario tiraría el sitio entero, y la guarda de A8 no lo ve.
    const desde = conf().indexOf("    real_ip_header CF-Connecting-IP;\n");
    const hasta = conf().indexOf("    location / {\n");

    expect(desde).toBeGreaterThan(0);
    expect(sinComentarios(conf().slice(desde, hasta))).toBe(
      "    real_ip_header CF-Connecting-IP;\n\n    location /api/cron/ {\n        return 404;\n    }\n\n",
    );
  });

  it("todo lo demás, también el aviso de Mercado Pago (/api/webhooks/mp), lo atiende location / hacia 127.0.0.1:3006", () => {
    expect(conf().match(/^\s*location\s/gm)).toHaveLength(2);
    expect(location("/")).toContain("proxy_pass http://127.0.0.1:3006;");
    expect(conf().match(/proxy_pass /g)).toHaveLength(1);
  });

  it("siguen las cabeceras que lee la app: X-Real-IP, X-Forwarded-Proto https y la de Cloudflare vaciada", () => {
    // El limitador del ingreso y la auditoría leen x-real-ip.
    expect(location("/")).toMatch(/proxy_set_header X-Real-IP\s+\$remote_addr;/);
    expect(location("/")).toContain('proxy_set_header CF-Connecting-IP "";');
    expect(location("/")).toMatch(/proxy_set_header X-Forwarded-Proto https;/);
    expect(location("/")).toMatch(/proxy_set_header Host\s+\$host;/);
    expect(conf()).toContain("real_ip_header CF-Connecting-IP;");
    expect(conf().match(/^\s*set_real_ip_from /gm)).toHaveLength(22);
  });

  it("usa la sintaxis de Nginx 1.18 para HTTP/2 y no se declara servidor por defecto", () => {
    expect(conf().match(/listen 443 ssl http2;/g)).toHaveLength(2);
    expect(conf()).not.toMatch(/http2 on;|default_server/);
    expect(conf()).toContain("client_max_body_size 15M;");
  });
});
````

- [ ] **Paso 2: Correr y ver fallar**

```bash
npx vitest run tests/deploy-files.test.ts -t "vecinalciudadela.ar.conf" 2>&1 | tail -n 10
```

Esperado: `5 failed`, con `ENOENT`.

- [ ] **Paso 3: Crear `deploy/nginx/vecinalciudadela.ar.conf`**

Es el archivo que está hoy en el servidor (medido el 27/11/2026) más la `location /api/cron/` con su comentario y una línea en blanco: siete líneas, después de la línea en blanco que sigue a `real_ip_header`. **Nada más cambia.** Contenido completo:

````nginx
server {
    listen 80;
    listen [::]:80;
    server_name vecinalciudadela.ar www.vecinalciudadela.ar;
    return 301 https://vecinalciudadela.ar$request_uri;
}

# www -> raíz, para no tener el sitio duplicado en dos direcciones.
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name www.vecinalciudadela.ar;

    ssl_certificate     /etc/ssl/cloudflare/vecinalciudadela.ar.pem;
    ssl_certificate_key /etc/ssl/cloudflare/vecinalciudadela.ar.key;

    return 301 https://vecinalciudadela.ar$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name vecinalciudadela.ar;

    ssl_certificate     /etc/ssl/cloudflare/vecinalciudadela.ar.pem;
    ssl_certificate_key /etc/ssl/cloudflare/vecinalciudadela.ar.key;

    # TEMPORAL: no indexar hasta que la CD apruebe los textos legales y se
    # active el lanzamiento (docs/07). QUITAR ESTA LÍNEA ese día.
    add_header X-Robots-Tag "noindex, nofollow" always;

    client_max_body_size 15M;   # portadas de noticias, DNIs y anexos

    # Cloudflare real IP (https://www.cloudflare.com/ips/).
    # Sin esto $remote_addr es el edge de CF y TODOS los visitantes comparten
    # IP: cinco intentos fallidos de login de cualquiera dejan afuera al resto.
    set_real_ip_from 173.245.48.0/20;
    set_real_ip_from 103.21.244.0/22;
    set_real_ip_from 103.22.200.0/22;
    set_real_ip_from 103.31.4.0/22;
    set_real_ip_from 141.101.64.0/18;
    set_real_ip_from 108.162.192.0/18;
    set_real_ip_from 190.93.240.0/20;
    set_real_ip_from 188.114.96.0/20;
    set_real_ip_from 197.234.240.0/22;
    set_real_ip_from 198.41.128.0/17;
    set_real_ip_from 162.158.0.0/15;
    set_real_ip_from 104.16.0.0/13;
    set_real_ip_from 104.24.0.0/14;
    set_real_ip_from 172.64.0.0/13;
    set_real_ip_from 131.0.72.0/22;
    set_real_ip_from 2400:cb00::/32;
    set_real_ip_from 2606:4700::/32;
    set_real_ip_from 2803:f800::/32;
    set_real_ip_from 2405:b500::/32;
    set_real_ip_from 2405:8100::/32;
    set_real_ip_from 2a06:98c0::/29;
    set_real_ip_from 2c0f:f248::/32;
    real_ip_header CF-Connecting-IP;

    # Las tareas programadas llaman a la app desde el mismo servidor, por
    # 127.0.0.1:3006 (crontab del usuario sigev). Desde internet /api/cron/ no
    # existe: Nginx contesta 404 sin pasarle el pedido a la app.
    location /api/cron/ {
        return 404;
    }

    location / {
        proxy_pass http://127.0.0.1:3006;
        proxy_http_version 1.1;
        # Se descarta la cabecera que mande el cliente: solo vale la que
        # resolvió realip a partir de las redes de Cloudflare de arriba.
        proxy_set_header CF-Connecting-IP "";
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header Upgrade    $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 300s;
    }
}
````

- [ ] **Paso 4: Correr y ver pasar**

```bash
git add deploy/nginx/vecinalciudadela.ar.conf tests/deploy-files.test.ts
git ls-files --eol deploy/nginx/vecinalciudadela.ar.conf
wc -l deploy/nginx/vecinalciudadela.ar.conf
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 6
```

Esperado: `i/lf    w/lf    attr/text eol=lf`; `83 deploy/nginx/vecinalciudadela.ar.conf`; en Windows `Tests  52 passed | 2 skipped (54)`.

- [ ] **Paso 5: Comparar con la copia del archivo del servidor**

La copia del archivo real del servidor quedó en las notas de la sesión. Si esa carpeta sigue existiendo:

```bash
NOTAS="/c/Users/Mariano/AppData/Roaming/Claude/side-session-notes/local_9627fdc6-a92a-4e48-93fd-026aaca57ff6/mudanza-sigev-nginx-vecinalciudadela-actual.conf"
test -f "$NOTAS" && diff "$NOTAS" deploy/nginx/vecinalciudadela.ar.conf | head -n 3
```

Esperado: la primera línea es `60a61,67` y las que siguen empiezan con `>`. Si la carpeta de notas ya no existe, este paso no se puede hacer en la PC: la comparación que vale es la del servidor (fase A8), que frena sola si hay otra diferencia.

- [ ] **Paso 6: Mutación (tres)**

Las tres con `npx vitest run tests/deploy-files.test.ts -t "vecinalciudadela.ar.conf"`, y cada una se restaura con `git checkout -- deploy/nginx/vecinalciudadela.ar.conf`.

1. Cambiar `        return 404;` por `        proxy_pass http://127.0.0.1:3006;`. Esperado: `3 failed` (la de `/api/cron/`, la de las líneas entre `real_ip_header` y `location /`, y la que cuenta un solo `proxy_pass`).
2. Cambiar la primera línea del comentario de la `location` nueva (`    # Las tareas programadas llaman a la app desde el mismo servidor, por`) por `    return 404;`, que a nivel server tiraría el sitio entero. Esperado: `1 failed`, "entre real_ip_header y location / no hay nada más que la location nueva" (la `location` sigue intacta y la guarda de A8 tampoco lo ve).
3. Agregar `        add_header X-Prueba 1;` arriba del `return 404;` de la `location` nueva. Esperado: `1 failed`, la misma.

- [ ] **Paso 7: Revisión con Opus (Extra) y correcciones**

Subagente (`model: "opus"`, `effort: "xhigh"`) con la spec §5.1 (`deploy/nginx/vecinalciudadela.ar.conf`) y el archivo. Que compare letra por letra el bloque de la spec con el archivo, y que cuente: 83 líneas, 22 `set_real_ip_from`, dos `location`.

- [ ] **Paso 8: Commit y push**

```bash
git commit -m "feat(deploy): Nginx file for vecinalciudadela.ar as it is on the server, plus a 404 for /api/cron/ from the internet"
git push
```

---

## Task 7: `docs/infra/runbook.md`

**Modelo:** Opus, esfuerzo Extra (difícil: son los comandos de root en un servidor compartido). Revisión: Opus, Extra.

**Files:**
- Create: `docs/infra/runbook.md`
- Modify: `tests/deploy-files.test.ts` (una sección al final)
- Temporales, en el scratchpad de la sesión, **no se commitean**: `generar-seccion-mudanza.mjs`, `parte-1.md`, `parte-3-intro.md`, `seccion-3.md`, `parte-4.md`

El runbook tiene cuatro secciones (spec §5.1). Las secciones 1, 2 y 4 están escritas enteras en este Task. **La sección 3 (la mudanza) no se escribe a mano: se genera de la spec con un script**, que copia tal cual sus secciones 6, 7 y 8 y solo cambia, fuera de los bloques de código, tres títulos y las remisiones a secciones de la spec. Así ningún bloque de comandos cambia al copiarlo.

- [ ] **Paso 1: Agregar las pruebas al final de `tests/deploy-files.test.ts`**

````ts
// ───────────────────────────── runbook ─────────────────────────────

describe("docs/infra/runbook.md", () => {
  const runbook = () => leer("docs", "infra", "runbook.md");
  /** Los bloques de comandos de un texto (lo que se copia y se pega). */
  const bloques = (texto: string) => [...texto.matchAll(/^```bash\n([\s\S]*?)^```/gm)].map((m) => m[1]);
  /** Las líneas de los bloques, sin las que son solo comentario. */
  const comandos = (texto: string) =>
    bloques(texto)
      .flatMap((bloque) => bloque.split("\n"))
      .filter((linea) => linea.trim() && !/^\s*#/.test(linea));
  /** Una sección de primer nivel ("## 3. ..."), hasta la siguiente. */
  const seccion = (numero: number) => {
    const texto = runbook();
    const desde = texto.indexOf(`\n## ${numero}. `);
    const hasta = texto.indexOf(`\n## ${numero + 1}. `);
    return desde < 0 ? "" : texto.slice(desde, hasta < 0 ? undefined : hasta);
  };
  const mudanza = () => seccion(3);
  const fueraDeLaMudanza = () => runbook().replace(mudanza(), "");
  /** Un script guardado con un heredoc (`<<'MARCA'` ... `MARCA`) dentro de la sección de la mudanza. */
  const heredoc = (marca: string) => new RegExp(`<<'${marca}'\\n([\\s\\S]*?)\\n${marca}\\n`).exec(mudanza())?.[1];

  it("tiene las secciones del diseño: reglas, foto, la mudanza con sus nueve fases, y la operación", () => {
    const titulos = runbook().match(/^#{2,4} .*$/gm) ?? [];

    for (const titulo of [
      "## 1. Reglas y dónde queda cada cosa",
      "## 2. Foto del estado",
      "## 3. La mudanza",
      "### 3.0 Cómo se leen los bloques",
      "### 3.10 Qué es compartido en cada fase y cómo se comprueba que lo ajeno no cambió",
      "### 3.11 Vuelta atrás, resumida",
      "## 4. Operación",
      "### 4.1 Desplegar",
      "### 4.2 Volver atrás a un commit anterior",
      "### 4.3 Si `deploy.sh` falla",
      "### 4.4 Logs",
      "### 4.5 Verificaciones de salud",
      "### 4.6 Cambiar el `.env`",
      "### 4.7 Tareas programadas",
      "### 4.8 Backups",
      "### 4.9 Nginx propio",
      "### 4.10 Correr un script del repo",
      "### 4.11 Lo que nunca se hace",
    ]) {
      expect(titulos, titulo).toContain(titulo);
    }
    expect(titulos.filter((titulo) => /^### Fase [0A-H]\. /.test(titulo)).map((titulo) => titulo.slice(9, 10))).toEqual([..."0ABCDEFGH"]);
    for (const paso of ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "B0", "B1 a B4", "B5", "B6", "C1", "C2", "E1", "E2", "E3", "E4", "F0", "F1", "F2", "F3", "F4"]) {
      expect(titulos.filter((titulo) => titulo.startsWith(`#### ${paso}. `)), paso).toHaveLength(1);
    }
  });

  it("ningún bloque trae lo prohibido", () => {
    const prohibido: Array<[string, RegExp]> = [
      ["pm2 kill", /\bpm2\s+kill\b/],
      ["pm2 delete all", /\bpm2\s+delete\s+all\b/],
      ["pm2 stop all", /\bpm2\s+stop\s+all\b/],
      ["pm2 update", /\bpm2\s+update\b/],
      ["pm2 unstartup sin -u sigev", /\bpm2\s+unstartup\b(?!.*-u sigev)/],
      ["pm2 env", /\bpm2\s+env\b/],
      ["reiniciar Nginx", /systemctl\s+(restart|stop|start)\s+nginx|service\s+nginx\s+restart|nginx\s+-s\s+(stop|quit)/],
      ["certbot --nginx", /certbot\s+--nginx/],
      ["db push", /\bdb\s+push\b/],
      ["docker ... prune", /\bdocker\b.*\bprune\b/],
      // Mostrar, no escribir: `cat > archivo` (A3) no cuenta.
      ["mostrar el .env", /\b(cat|less|more|head|tail)\s+[^|<>\n]*\.env\b/],
      ["mostrar la cabecera", /\b(cat|less|more|head|tail)\s+[^|<>\n]*\.cron-header/],
      // Un texto para completar entre < y >: bash lo lee como dos redirecciones, y la segunda puede vaciar un
      // archivo. Lo que se completa a mano va como PEGAR_ALGO o AAAA-MM-DD, que frenan si se pegan sin editar.
      ["un texto entre < y > para completar", /<[A-Za-zÁÉÍÓÚáéíóúñ][^<>]*>/],
    ];
    const lineas = comandos(runbook());

    expect(lineas.length).toBeGreaterThan(300);
    for (const [nombre, patron] of prohibido) {
      expect(lineas.filter((linea) => patron.test(linea)), nombre).toEqual([]);
    }
    expect(runbook()).toContain("systemctl reload nginx");
    // Ningún grep, sed, awk... muestra un valor del .env, de la cabecera o de una clave. Pasan solo las tres lecturas
    // de 4.6: un conteo, los nombres de las variables (sin el valor) y la de las dos variables de las cuentas de
    // prueba, cuyo valor no es un secreto. Un grep -o con otro patrón sí puede mostrar un valor.
    const sinLecturasQueNoMuestran = (linea: string) =>
      linea
        .replace(/\bgrep -c '[^']*' \S+/g, "")
        .replace(/\bgrep -o '\^\[A-Z_\]\[A-Z0-9_\]\*=' \S+/g, "")
        .replace(/\bgrep -n 'SEED_TEST_USERS\\\|SEED_ALLOW_TEST_USERS' \S+/g, "");
    expect(
      lineas
        .map(sinLecturasQueNoMuestran)
        .filter((linea) => /(\.env|\.cron-header|\.sigev_backup_pass|\.sigev-cron-secret)\b/.test(linea) && /\b(grep|sed|awk|cut|strings|xxd|od)\b/.test(linea)),
    ).toEqual([]);
    // Nginx se recarga solo después de un nginx -t, en el mismo bloque.
    for (const bloque of bloques(runbook())) {
      const i = bloque.indexOf("systemctl reload nginx");
      if (i >= 0) expect(bloque.slice(0, i), bloque.slice(0, 80)).toContain("nginx -t");
    }
    // El crontab de root es compartido: fuera de la mudanza (fase E) root solo lo lee (crontab -l). El único
    // crontab que la operación instala o borra es el de sigev, con `sudo -u sigev crontab ...`.
    const escribeUnCrontabComoRoot = (linea: string) => {
      // Sin los mensajes ni el comentario del final de la línea, que también dicen "crontab".
      const comando = linea.replace(/\b(echo|volver|frenar) "[^"]*"/g, "").replace(/\s+#\s.*$/, "");
      return [...comando.matchAll(/(?<![\w./-])crontab\s+(?!(?:-u\s+\S+\s+)?-l\b)/g)].some((m) => !comando.slice(0, m.index).endsWith("sudo -u sigev "));
    };
    expect(comandos(fueraDeLaMudanza()).filter(escribeUnCrontabComoRoot)).toEqual([]);
    expect(comandos(mudanza()).filter(escribeUnCrontabComoRoot).map((linea) => linea.trim())).toEqual([
      'crontab - < "$R"',
      "crontab /root/crontab-root.antes-mudanza-sigev",
    ]);
  });

  /** Las líneas con un pm2 que cambia algo y que no corre como sigev (no va después de `sudo -u sigev -H` en la misma línea). */
  const pm2DeRoot = (texto: string) =>
    comandos(texto)
      .filter((linea) =>
        [...linea.matchAll(/\bpm2\s+(start|stop|restart|reload|startOrReload|delete|save|install|set|flush)\b/g)].some(
          (m) => !linea.slice(0, m.index).includes("sudo -u sigev -H "),
        ),
      )
      .map((linea) => linea.trim());

  it("todo pm2 que cambia algo corre como sigev; las excepciones son las de la mudanza, contadas y con nombre", () => {
    expect(pm2DeRoot(fueraDeLaMudanza())).toEqual([]);
    expect(pm2DeRoot(mudanza()).sort()).toEqual(
      [
        // B2, dentro del script del corte: detiene el SIGeV viejo en el PM2 de root.
        'pm2 stop sigev || volver "pm2 stop sigev dio error"',
        // La vuelta atrás de B, dentro del script del corte y a mano.
        'pm2 start sigev || echo "FRENAR YA: el viejo no arrancó (pm2 start sigev): avisar enseguida"',
        'pm2 start sigev || { echo "FRENAR YA: el viejo no arrancó (pm2 start sigev): avisar enseguida"; exit 1; }',
        // C2: saca a SIGeV del PM2 de root y guarda la lista. Paso único.
        "0) pm2 delete sigev ;;",
        "pm2 save",
        // La vuelta atrás de C: vuelve a crear el viejo.
        `( cd /root/dev/ciudadela && pm2 start npm --name sigev -- start ) || echo "(pm2 no lo creó: si dice 'Script already launched', ya estaba creado; el código de abajo dice si atiende)"`,
      ].sort(),
    );
    // A5: la única vez que root corre pm2 sobre lo de sigev, y siempre con -u sigev.
    expect(comandos(runbook()).filter((linea) => /\bstartup\b/.test(linea)).map((linea) => linea.trim())).toEqual([
      'env PATH="$NODE_DIR:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" "$PM2_BIN" startup systemd -u sigev --hp /srv/sigev',
    ]);
    // Y ningún otro pm2 de root, tampoco uno que la lista de arriba no nombra (resurrect, scale, reset...). Sacando
    // los mensajes (echo, volver y frenar): fuera de la mudanza root no le pide nada a ningún PM2, y adentro, además
    // de las excepciones, solo `pm2 jlist`, que lee.
    const verbosDeRoot = (texto: string) =>
      [
        ...new Set(
          comandos(texto)
            .map((linea) => linea.replace(/\b(echo|volver|frenar) "[^"]*"/g, ""))
            .flatMap((linea) =>
              [...linea.matchAll(/\bpm2\s+([a-zA-Z]+)/g)].filter((m) => !linea.slice(0, m.index).includes("sudo -u sigev -H ")).map((m) => m[1]),
            ),
        ),
      ].sort();
    expect(verbosDeRoot(fueraDeLaMudanza())).toEqual([]);
    expect(verbosDeRoot(mudanza())).toEqual(["delete", "jlist", "save", "start", "stop"]);
  });

  it("todo sudo es al usuario sigev, y lo de PM2 de sigev va con -H (sin -H buscaría la carpeta de root)", () => {
    const lineas = comandos(runbook());

    for (const linea of lineas) {
      for (const m of linea.matchAll(/\bsudo\s+(-u\s+(\S+))?/g)) expect(m[2], linea.trim()).toBe("sigev");
      // Un comando de pm2 (`pm2 start`, `pm2 logs`...), no una ruta como ~/.pm2/dump.pm2.
      if (/sudo -u sigev\b.*\bpm2 [a-zA-Z]/.test(linea)) expect(linea, linea.trim()).toMatch(/sudo -u sigev -H bash -lc '[^']*\bpm2 [a-zA-Z]/);
    }
  });

  it("pm2 jlist nunca crudo: siempre seguido del filtro de node; y el de root, solo con pm2-root activo", () => {
    let vistos = 0;
    for (const bloque of bloques(runbook())) {
      bloque.split("\n").forEach((linea, i, lineas) => {
        if (/^\s*#/.test(linea) || !linea.includes("pm2 jlist")) return;
        vistos++;
        expect(linea, linea.trim()).toMatch(/pm2 jlist'? \| node -e /);
        if (!linea.includes("sudo -u sigev -H bash -lc 'pm2 jlist'")) {
          expect(lineas.slice(0, i + 1).join("\n"), linea.trim()).toContain("systemctl is-active --quiet pm2-root");
        }
      });
    }
    expect(vistos).toBeGreaterThanOrEqual(10);
  });

  it("lo que no se puede cortar a la mitad corre desprendido de la sesión: nohup y la salida a un log de /root", () => {
    for (const prefijo of ["sigev-deploy-", "sigev-a6-", "sigev-corte-", "sigev-backup-a-mano-"]) {
      const suyos = bloques(runbook()).filter((bloque) => bloque.includes(`L=/root/${prefijo}$(date +%F-%H%M%S).log`));
      expect(suyos.length, prefijo).toBeGreaterThan(0);
      for (const bloque of suyos) expect(bloque, prefijo).toMatch(/\n\s*nohup [^\n]* > "\$L" 2>&1 < \/dev\/null &\n/);
    }
    const lineas = comandos(runbook());
    // deploy.sh se lanza siempre con nohup y como sigev; el backup nocturno, siempre con nohup.
    const despliegues = lineas.filter((linea) => /\bbash \/srv\/sigev\/app\/deploy\/scripts\/deploy\.sh/.test(linea));
    expect(despliegues.length).toBeGreaterThanOrEqual(4);
    for (const linea of despliegues) expect(linea.trim()).toBe('nohup sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh > "$L" 2>&1 < /dev/null &');
    // Y ninguna otra forma de lanzarlo (sin bash, sin nohup, sin sudo): toda línea que nombra deploy.sh es esa misma,
    // salvo las que solo comprueban que el archivo existe.
    const sinMensajes = (linea: string) => linea.replace(/\b(echo|volver|frenar) "[^"]*"/g, "");
    const lanzan = lineas.map(sinMensajes).filter((linea) => /deploy\/scripts\/deploy\.sh/.test(linea) && !/\b(test -f|cat-file -e)\b|^\s*for f in /.test(linea));
    for (const linea of lanzan) expect(linea.trim()).toBe('nohup sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh > "$L" 2>&1 < /dev/null &');
    expect(lineas.filter((linea) => linea.trim().startsWith("/etc/sigev/backup.sh"))).toEqual([]);
    expect(lineas.filter((linea) => linea.trim().startsWith("nohup /etc/sigev/backup.sh ")).length).toBeGreaterThanOrEqual(2);
  });

  it("antes de cada despliegue va el backup previo, en el mismo bloque", () => {
    const conDespliegue = bloques(runbook()).filter((bloque) => bloque.includes("deploy/scripts/deploy.sh >"));

    expect(conDespliegue.length).toBeGreaterThanOrEqual(4);
    for (const bloque of conDespliegue) {
      expect(bloque.indexOf("\n  /etc/sigev/backup-predeploy.sh\n")).toBeGreaterThan(0);
      expect(bloque.indexOf("\n  /etc/sigev/backup-predeploy.sh\n")).toBeLessThan(bloque.indexOf("nohup sudo -u sigev -H bash"));
      expect(bloque.startsWith("# En el servidor, como root")).toBe(true);
      expect(bloque).toContain("( set -e\n");
    }
  });

  it("ningún bloque ( set -e ... ) va seguido de && o de ||, ni dentro de un if", () => {
    let vistos = 0;
    for (const bloque of bloques(runbook())) {
      const lineas = bloque.split("\n");
      lineas.forEach((linea, i) => {
        if (/^\( set -e\b/.test(linea)) vistos++;
        expect(linea, linea).not.toMatch(/^\)\s*(&&|\|\|)/);
        if (linea === ")") expect(lineas[i + 1] ?? "", bloque).not.toMatch(/^\s*(&&|\|\|)/);
        expect(linea, linea).not.toMatch(/\bif\s+\(\s*set -e/);
      });
    }
    expect(vistos).toBeGreaterThanOrEqual(40);
  });

  it("cada bloque dice en su primera línea dónde se corre", () => {
    for (const bloque of bloques(runbook())) {
      expect(bloque.split("\n")[0], bloque.slice(0, 80)).toMatch(/^# En (el servidor, como root|la PC, en Git Bash)/);
    }
  });

  it("las vueltas atrás de B y de C no llevan set -e, toleran que la app no esté y borran la lista guardada del PM2 de sigev", () => {
    const vueltas = bloques(mudanza()).filter((bloque) => /^# En el servidor, como root\. Vuelve al SIGeV viejo( después de la fase C)?\. Se puede correr más de una vez\.\n/.test(bloque));

    expect(vueltas).toHaveLength(2);
    for (const bloque of vueltas) {
      expect(bloque).not.toContain("set -e");
      expect(bloque).toContain(`sudo -u sigev -H bash -lc 'pm2 delete sigev' || echo "(el PM2 de sigev no tenía la app: se sigue)"`);
      expect(bloque).toContain("sudo -u sigev -H rm -f /srv/sigev/.pm2/dump.pm2 /srv/sigev/.pm2/dump.pm2.bak");
      expect(bloque).toContain("rm -rf /root/dev/ciudadela/.next/cache/fetch-cache");
      expect(bloque.trimEnd().split("\n").at(-2)).toContain("-w 'GET / %{http_code}\\n'");
    }
    expect(vueltas[0]).toContain("pm2 start sigev || {");
    expect(vueltas[1]).toContain("( cd /root/dev/ciudadela && pm2 start npm --name sigev -- start ) ||");
  });

  it("los comandos nombran los mismos archivos, puerto, usuario y sitio que deploy/", () => {
    const texto = runbook();
    // Todo archivo de deploy/ que el runbook nombra existe en el repo.
    const nombrados = new Set([...texto.matchAll(/\bdeploy\/[\w./-]*[\w]\.(?:sh|cjs|crontab|conf)\b/g)].map((m) => m[0]));
    expect([...nombrados].sort()).toEqual([
      "deploy/backup/sigev-backup-predeploy.sh",
      "deploy/backup/sigev-backup.sh",
      "deploy/cron/sigev.crontab",
      "deploy/ecosystem.config.cjs",
      "deploy/nginx/vecinalciudadela.ar.conf",
      "deploy/scripts/deploy.sh",
    ]);
    for (const archivo of nombrados) expect(existe(archivo), archivo).toBe(true);
    for (const m of texto.matchAll(/HEAD:(deploy\/[\w/-]+\/)\$f/g)) expect(existe(m[1]), m[1]).toBe(true);
    // El puerto de la app (el 3003 es el provisorio de la fase A7) y el Host de los pedidos directos.
    const lineas = comandos(texto);
    const puertos = new Set(lineas.flatMap((linea) => [...linea.matchAll(/127\.0\.0\.1:(\d+)\b(?!:)/g)].map((m) => m[1])));
    expect([...puertos].sort()).toEqual(["3003", "3006"]);
    for (const linea of lineas.filter((una) => una.includes("http://127.0.0.1:300"))) {
      expect(linea, linea.trim()).toMatch(/-H ['"]Host: vecinalciudadela\.ar['"]/);
    }
    // Las copias de root y la cabecera, con los nombres que usan el crontab y deploy.sh.
    expect(texto).toContain("install -o root -g root -m 700 \"$N/sigev-backup.sh\" /etc/sigev/backup.sh");
    expect(texto).toContain("install -o root -g root -m 700 \"$N/sigev-backup-predeploy.sh\" /etc/sigev/backup-predeploy.sh");
    expect(texto).toContain("'0 4 * * * /etc/sigev/backup.sh >> /var/log/sigev-backup.log 2>&1'");
    expect(leer("deploy", "cron", "sigev.crontab")).toContain("-H @/srv/sigev/.cron-header");
    expect(texto).toContain("-H @/srv/sigev/.cron-header");
    expect(texto).toContain("pm2 start deploy/ecosystem.config.cjs && pm2 save");
    // Las rutas de datos que los bloques dan por sabidas, en los archivos de deploy/ que las fijan.
    for (const tarea of ["accrual", "reconcile", "digest", "applications", "reminder"]) {
      expect(leer("deploy", "cron", "sigev.crontab")).toContain(`>> /srv/sigev/logs/cron-${tarea}.log 2>&1`);
    }
    expect(leer("deploy", "backup", "sigev-backup-predeploy.sh")).toContain("DEST=${SIGEV_PREDEPLOY_DIR:-/var/backups/sigev-predeploy}");
    expect(leer("deploy", "backup", "sigev-backup.sh")).toContain("WORK=${SIGEV_BACKUP_WORK:-/var/sigev/backups}");
    expect(leer("deploy", "ecosystem.config.cjs")).toContain("cwd: '/srv/sigev/app'");
    // Restaurar la base: lo único que carga un volcado lo carga en la base sigev, y una sola vez. Los dos bloques
    // (el que comprueba y el que restaura) frenan si el archivo no es un volcado de sigev. El que restaura copia el
    // archivo aparte ANTES del backup previo (que conserva los últimos 10 y puede borrarlo), saca el previo, detiene
    // la app, carga la copia y la borra, y arranca la app recién después.
    expect(texto.match(/\|\s*mysql\b[^\n]*/g)).toEqual(["| mysql sigev"]);
    const restaurar = bloques(texto).filter((bloque) => bloque.includes("PEGAR_ARCHIVO"));
    expect(restaurar).toHaveLength(2);
    for (const bloque of restaurar) expect(bloque).toContain('case "${F##*/}" in sigev-*.sql.gz.gpg) ;;');
    const copia = '\n  cp -- "$F" "$R"\n';
    const enOrden = [
      "\n  R=$(umask 077; mktemp /root/sigev-a-restaurar-XXXXXX.sql.gz.gpg)\n",
      copia,
      "\n  /etc/sigev/backup-predeploy.sh\n",
      "'pm2 stop sigev'\n",
      ' "$R" | gunzip | mysql sigev\n',
      '\n  rm -f -- "$R"\n',
      "pm2 start deploy/ecosystem.config.cjs && pm2 save'\n",
    ].map((paso) => restaurar[1].indexOf(paso));
    expect(Math.min(...enOrden)).toBeGreaterThan(0);
    expect([...enOrden].sort((a, b) => a - b)).toEqual(enOrden);
    // Después de la copia el bloque ya no lee F: el backup previo pudo haberlo borrado.
    expect(restaurar[1].slice(restaurar[1].indexOf(copia) + copia.length)).not.toContain("$F");
  });

  it.skipIf(!BASH)(conBash("todos los bloques pasan bash -n, y también el script del corte y el de A6"), () => {
    enCarpetaTemporal((carpeta) => {
      const todos = [...bloques(runbook()), heredoc("CORTE") ?? "exit 1 # falta el script del corte", heredoc("A6") ?? "exit 1 # falta el script de A6"];
      todos.forEach((bloque, i) => writeFileSync(path.join(carpeta, `${String(i + 1).padStart(3, "0")}.sh`), bloque));
      const r = bash('for f in *.sh; do bash -n "$f" 2>&1 | sed "s/^/$f: /"; done; ls | wc -l', carpeta);

      expect(heredoc("CORTE")).toBeDefined();
      expect(heredoc("A6")).toBeDefined();
      expect(todos.length).toBeGreaterThan(100);
      expect(r.stdout.trim()).toBe(String(todos.length));
    });
  });

  // El script del corte, corrido de verdad con programas de mentira. Cada uno anota su llamada; ss y curl
  // contestan según lo último que pasó: escucha el viejo (*:3006), el nuevo (127.0.0.1:3006) o nadie.
  const MENTIRAS_DEL_CORTE: Record<string, string> = {
    date: 'case "$1" in +%d) echo "${DIA:-15}" ;; +%H) echo "${HORA:-14}" ;; +%M) echo "${MINUTO:-00}" ;; *) echo "${HORA:-14}:${MINUTO:-00}:00" ;; esac',
    id: 'echo "id $*" >> "$LLAMADAS"',
    systemctl: 'echo "systemctl $*" >> "$LLAMADAS"',
    chown: 'echo "chown $*" >> "$LLAMADAS"',
    chgrp: 'echo "chgrp $*" >> "$LLAMADAS"',
    find: 'echo "find $*" >> "$LLAMADAS"',
    sleep: "exit 0",
    pm2: 'echo "pm2 $*" >> "$LLAMADAS"',
    sudo: 'echo "sudo $*" >> "$LLAMADAS"',
    ss: [
      "ultimo=$(grep -E '^(pm2 (stop|start) sigev|sudo .*pm2 (start deploy/ecosystem|delete sigev))' \"$LLAMADAS\" | tail -n 1)",
      'case "$ultimo" in',
      '  ""|"pm2 start sigev") echo "LISTEN 0 511 *:3006 *:*" ;;',
      '  *"pm2 start deploy/ecosystem"*) echo "LISTEN 0 511 127.0.0.1:3006 0.0.0.0:*" ;;',
      "esac",
      "exit 0",
    ].join("\n"),
    curl: [
      'echo "curl $*" >> "$LLAMADAS"',
      'if grep -qx "pm2 start sigev" "$LLAMADAS"; then printf "%s" "${VIEJA:-200}"; else printf "%s" "${NUEVA:-200}"; fi',
    ].join("\n"),
  };
  const cortar = (env: Record<string, string> = {}) =>
    enCarpetaTemporal((carpeta) => {
      programasDeMentira(carpeta, MENTIRAS_DEL_CORTE);
      writeFileSync(path.join(carpeta, "corte.sh"), `${heredoc("CORTE")}\n`);
      const r = bash(
        ': > llamadas; export LLAMADAS="$PWD/llamadas" PATH="$PWD/bin:$PATH"; bash corte.sh > salida.txt 2>&1; ESTADO=$?; echo "@@estado"; echo "$ESTADO"; echo "@@salida"; cat salida.txt; echo "@@llamadas"; grep -vE "^(curl|id|systemctl) " llamadas',
        carpeta,
        env,
      );
      const s = secciones(r.stdout);
      return { estado: s.estado?.[0], salida: s.salida ?? [], llamadas: s.llamadas ?? [] };
    });

  it.skipIf(!BASH)(conBash("el script del corte, con todo bien: cambia los dueños, detiene el viejo, arranca el nuevo y termina en Listo"), () => {
    const r = cortar();

    expect(r.estado, r.salida.join("\n")).toBe("0");
    expect(r.salida.at(-1)).toBe("Listo: GET / 200 con la app nueva");
    expect(r.llamadas).toEqual([
      "sudo -u sigev -H test -f /srv/sigev/app/.next/BUILD_ID",
      "sudo -u sigev test -s /srv/sigev/app/.env",
      "chgrp sigev /var/sigev /var/sigev/backups",
      "chown -R sigev:sigev /var/sigev/uploads /var/sigev/recibos",
      "find /var/sigev/backups -maxdepth 1 -type f -name *.gpg -exec chmod 600 {} +",
      "sudo -u sigev test -w /var/sigev/uploads",
      "sudo -u sigev test -w /var/sigev/recibos",
      "sudo -u sigev test -r /var/sigev/backups/LAST_OK",
      "sudo -u sigev -H rm -rf /srv/sigev/app/.next/cache/fetch-cache",
      "pm2 stop sigev",
      // Lo que el viejo haya creado entre el primer chown y el stop quedó de root.
      "chown -R sigev:sigev /var/sigev/uploads /var/sigev/recibos",
      "sudo -u sigev -H bash -lc cd /srv/sigev/app && pm2 start deploy/ecosystem.config.cjs && pm2 save",
    ]);
  });

  it.skipIf(!BASH)(conBash("el script del corte, si GET / nunca da 200: vuelve solo al SIGeV viejo y termina con FRENAR"), () => {
    const r = cortar({ NUEVA: "503" });

    expect(r.estado).toBe("1");
    expect(r.llamadas.slice(-3)).toEqual([
      "sudo -u sigev -H bash -lc pm2 delete sigev",
      "sudo -u sigev -H rm -f /srv/sigev/.pm2/dump.pm2 /srv/sigev/.pm2/dump.pm2.bak",
      "pm2 start sigev",
    ]);
    expect(r.salida.at(-1)).toMatch(/^FRENAR: el corte no se hizo y volvió el SIGeV viejo \(GET \/ 200\)\. Motivo: a los 60 segundos GET \/ dio 503 y no 200$/);
    expect(r.salida.join("\n")).not.toContain("Listo:");

    // Si el viejo tampoco contesta, lo dice con FRENAR YA.
    const peor = cortar({ NUEVA: "503", VIEJA: "502" });
    expect(peor.estado).toBe("1");
    expect(peor.salida.at(-1)).toMatch(/^FRENAR YA: el corte no se hizo y el SIGeV viejo no contesta \(GET \/ 502\)/);
  });

  it.skipIf(!BASH)(conBash("el script del corte frena sin tocar nada el día 1 o a menos de 30 minutos de una tarea programada"), () => {
    for (const [env, mensaje] of [
      [{ DIA: "01" }, "FRENAR: hoy es día 1"],
      [{ HORA: "03", MINUTO: "50" }, "FRENAR: es a 10 minutos de una tarea programada"],
      [{ HORA: "00", MINUTO: "45" }, "FRENAR: es a 15 minutos de una tarea programada"],
      [{ HORA: "00", MINUTO: "10" }, "FRENAR: es a 20 minutos de una tarea programada"],
      [{ HORA: "10", MINUTO: "29" }, "FRENAR: es a 29 minutos de una tarea programada"],
    ] as Array<[Record<string, string>, string]>) {
      const r = cortar(env);
      expect(r.estado, mensaje).toBe("1");
      expect(r.salida.at(-1), mensaje).toContain(mensaje);
      // Ni pm2, ni chown, ni chgrp: solo las guardas, que no cambian nada.
      expect(r.llamadas.filter((linea) => /^(pm2|chown|chgrp|find) |pm2 /.test(linea)), mensaje).toEqual([]);
    }
    // Justo a 30 minutos, o cruzando la medianoche lejos de las 00:30, deja pasar.
    for (const env of [{ HORA: "04", MINUTO: "30" }, { HORA: "23", MINUTO: "50" }]) {
      expect(cortar(env).salida.at(-1)).toBe("Listo: GET / 200 con la app nueva");
    }
  });

  // Los bloques que despliegan (el de 4.1 y los dos de 4.2) y el que restaura la base (4.8), corridos con programas de
  // mentira. Para correrlos acá, el backup previo y el log de /root pasan a la carpeta de la prueba y el despliegue no
  // va de fondo; el resto del bloque, tal cual. sudo contesta la rama (RAMA; vacía es el HEAD separado) y pgrep, si hay
  // un despliegue (DESPLEGANDO) o un backup (RESPALDANDO) en curso.
  const MENTIRAS_DE_LA_OPERACION: Record<string, string> = {
    date: 'case "$1" in +%d) echo "${DIA:-15}" ;; +%H) echo "${HORA:-14}" ;; +%M) echo "${MINUTO:-00}" ;; *) echo "2026-12-15-140000" ;; esac',
    pgrep: 'case "$*" in *"[d]eploy/scripts/deploy.sh"*) [ -n "${DESPLEGANDO:-}" ] ;; *"[/]etc/sigev/backup"*) [ -n "${RESPALDANDO:-}" ] ;; *) exit 1 ;; esac',
    sudo: [
      'echo "sudo $*" >> "$LLAMADAS"',
      'case "$*" in *" symbolic-ref "*) if [ -n "${RAMA-main}" ]; then echo "${RAMA-main}"; else exit 1; fi ;; esac',
      "exit 0",
    ].join("\n"),
    nohup: 'echo "nohup $*" >> "$LLAMADAS"',
    "backup-predeploy": 'echo "backup-predeploy" >> "$LLAMADAS"; echo "[backup-predeploy] OK"',
  };
  const correrDeLaOperacion = (bloque: string, env: Record<string, string> = {}) =>
    enCarpetaTemporal((carpeta) => {
      const aca = bloque
        .replaceAll("/etc/sigev/backup-predeploy.sh", "backup-predeploy")
        .replaceAll("L=/root/", "L=./")
        .replaceAll(' 2>&1 < /dev/null &\n', " 2>&1 < /dev/null\n");
      expect(aca).not.toMatch(/\/etc\/sigev\/backup-predeploy|L=\/root\/| < \/dev\/null &/);
      programasDeMentira(carpeta, MENTIRAS_DE_LA_OPERACION);
      writeFileSync(path.join(carpeta, "bloque.sh"), aca);
      const r = bash(
        ': > llamadas; export LLAMADAS="$PWD/llamadas" PATH="$PWD/bin:$PATH"; bash bloque.sh > salida.txt 2>&1; ESTADO=$?; echo "@@estado"; echo "$ESTADO"; echo "@@salida"; cat salida.txt; echo "@@llamadas"; cat llamadas',
        carpeta,
        env,
      );
      const s = secciones(r.stdout);
      return { estado: s.estado?.[0], salida: s.salida ?? [], llamadas: s.llamadas ?? [] };
    });

  it.skipIf(!BASH)(
    conBash("desplegar, volver atrás y restaurar la base frenan antes de cambiar nada: el día 1, cerca de una tarea, fuera de main, o con un despliegue o un backup en curso"),
    () => {
      const subseccion = (numero: string) => {
        const texto = runbook();
        const desde = texto.indexOf(`\n### ${numero} `);
        return desde < 0 ? "" : texto.slice(desde, texto.indexOf("\n### ", desde + 1));
      };
      const despliegan = (numero: string) => bloques(subseccion(numero)).filter((bloque) => bloque.includes("deploy/scripts/deploy.sh >"));
      const [desplegar, ...otros41] = despliegan("4.1");
      const [volverAtras, volverANormal, ...otros42] = despliegan("4.2");
      const restaurar = bloques(subseccion("4.8")).filter((bloque) => bloque.includes("REEMPLAZA la base sigev"));
      expect([otros41.length, otros42.length, restaurar.length]).toEqual([0, 0, 1]);
      expect(bloques(mudanza()).filter((bloque) => bloque.includes("deploy/scripts/deploy.sh >"))).toEqual([desplegar]);
      expect(volverAtras).toContain("  COMMIT=PEGAR_COMMIT\n");
      expect(volverANormal).toContain(" checkout main\n");

      const LANZA = "nohup sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh";
      /** Termina en 1, con el mensaje, y sin haber llamado al backup previo, a git checkout, a pm2 ni al despliegue. */
      const frena = (bloque: string, env: Record<string, string>, mensaje: string) => {
        const r = correrDeLaOperacion(bloque, env);
        expect(r.estado, mensaje).toBe("1");
        expect(r.salida.at(-1), mensaje).toContain(mensaje);
        expect(r.llamadas.filter((linea) => /^(backup-predeploy|nohup)\b| checkout |\bpm2\b/.test(linea)), mensaje).toEqual([]);
      };

      // Desplegar (4.1).
      expect(correrDeLaOperacion(desplegar).llamadas).toEqual(["sudo -u sigev -H git -C /srv/sigev/app symbolic-ref -q --short HEAD", "backup-predeploy", LANZA]);
      frena(desplegar, { DIA: "01" }, "FRENAR: hoy es día 1");
      frena(desplegar, { HORA: "03", MINUTO: "50" }, "FRENAR: es a 10 minutos de una tarea programada");
      frena(desplegar, { HORA: "00", MINUTO: "10" }, "FRENAR: es a 20 minutos de una tarea programada");
      frena(desplegar, { HORA: "08", MINUTO: "20" }, "FRENAR: es a 15 minutos de una tarea programada");
      frena(desplegar, { RAMA: "" }, "FRENAR: /srv/sigev/app no está en main");
      frena(desplegar, { DESPLEGANDO: "1" }, "FRENAR: ya hay un despliegue en curso");
      // Justo a 30 minutos, o cruzando la medianoche lejos de las 00:30, deja pasar.
      for (const env of [{ HORA: "04", MINUTO: "30" }, { HORA: "23", MINUTO: "50" }]) {
        expect(correrDeLaOperacion(desplegar, env).llamadas.at(-1)).toBe(LANZA);
      }

      // Volver atrás (4.2) es una emergencia: no mira el día ni la hora, pero no se cruza con otro despliegue.
      frena(volverAtras, { DESPLEGANDO: "1" }, "FRENAR: hay un despliegue en curso");
      expect(correrDeLaOperacion(volverAtras, { DIA: "01", HORA: "03", MINUTO: "50" }).llamadas.slice(-3)).toEqual([
        "backup-predeploy",
        "sudo -u sigev -H git -C /srv/sigev/app checkout --detach PEGAR_COMMIT",
        LANZA,
      ]);

      // Volver a la versión normal (4.2) es un despliegue común, y es el que vuelve a main: no pide estar en main.
      frena(volverANormal, { DESPLEGANDO: "1" }, "FRENAR: hay un despliegue en curso");
      frena(volverANormal, { DIA: "01" }, "FRENAR: hoy es día 1");
      frena(volverANormal, { HORA: "09", MINUTO: "45" }, "FRENAR: es a 15 minutos de una tarea programada");
      expect(correrDeLaOperacion(volverANormal, { RAMA: "" }).llamadas).toEqual(["backup-predeploy", "sudo -u sigev -H git -C /srv/sigev/app checkout main", LANZA]);

      // Restaurar la base (4.8): ni con un despliegue ni con un backup en curso. Sin ninguno de los dos sigue a sus
      // comprobaciones, y acá frena en la primera (el archivo de PEGAR_ARCHIVO no existe), sin haber llamado a nada.
      const [restaurarLaBase] = restaurar;
      frena(restaurarLaBase, { DESPLEGANDO: "1" }, "FRENAR: hay un despliegue en curso");
      frena(restaurarLaBase, { RESPALDANDO: "1" }, "FRENAR: hay un backup corriendo");
      const sinNadaEnCurso = correrDeLaOperacion(restaurarLaBase);
      expect(sinNadaEnCurso.salida.at(-1)).toBe("FRENAR: no existe /var/backups/sigev-predeploy/PEGAR_ARCHIVO");
      expect(sinNadaEnCurso.llamadas).toEqual([]);
    },
  );

  it("los bloques de la mudanza son los aprobados: idénticos a los de la spec, secciones 6 a 8", () => {
    const spec = leer("docs", "superpowers", "specs", "2026-11-27-mudanza-sigev-design.md");
    expect(bloques(mudanza())).toEqual(bloques(spec.slice(spec.indexOf("\n## 6. "), spec.indexOf("\n## 9. "))));
  });

  it("C2 solo toca el PM2 de root con la lista exacta; E3 no pisa un crontab de root que cambió; Nginx no se recarga con cambios ajenos", () => {
    const c2 = bloques(mudanza()).find((b) => b.includes("GUARDA='"))!;
    const guarda = /GUARDA='([^']+)'/.exec(c2)![1];
    const correr = (lista: Array<[string, string]>) =>
      spawnSync(process.execPath, ["-e", guarda], { input: JSON.stringify(lista.map(([name, status]) => ({ name, pm2_env: { status } }))), encoding: "utf8" }).status;
    const otros: Array<[string, string]> = [["sir", "online"], ["cbinfra", "online"], ["hydro", "online"], ["pm2-logrotate", "online"]];
    expect(correr([...otros, ["sigev", "stopped"]])).toBe(0);
    expect(correr(otros)).toBe(3);
    expect(correr([...otros, ["sigev", "online"]])).toBe(1);
    expect(correr([...otros.slice(1), ["sigev", "stopped"]])).toBe(1);
    expect(correr([...otros, ["sigev", "stopped"], ["otro", "online"]])).toBe(1);
    expect(correr([["sir", "stopped"], ...otros.slice(1), ["sigev", "stopped"]])).toBe(1);
    expect(c2).toContain('  R=0; pm2 jlist | node -e "$GUARDA" || R=$?\n  case "$R" in\n    0) pm2 delete sigev ;;\n    3) echo "sigev ya no estaba en el PM2 de root: solo falta guardar la lista" ;;\n    *) exit 1 ;;\n  esac\n  pm2 save\n');

    const e3 = bloques(mudanza()).find((b) => b.includes('crontab - < "$R"'))!;
    const guardaE3 = e3.indexOf("diff -q <(crontab -l) /root/crontab-root.antes-mudanza-sigev >/dev/null || {");
    expect(guardaE3).toBeGreaterThan(0);
    expect(guardaE3).toBeLessThan(e3.indexOf('sudo -u sigev crontab - < "$N"'));

    const recargan = bloques(runbook()).filter((b) => b.includes("systemctl reload nginx") && !b.includes("Vuelve a la anterior") && !b.includes("sigev.redaccion.ar"));
    expect(recargan).toHaveLength(2);
    for (const b of recargan) {
      const i = b.indexOf('[ "$P" = /etc/nginx/sites-available/vecinalciudadela.ar ] || {');
      expect(i).toBeGreaterThan(0);
      expect(i).toBeLessThan(b.indexOf("systemctl reload nginx"));
    }
    const sinCambios = bloques(runbook()).filter((b) => b.includes("systemctl reload nginx") && b.includes('[ -z "$P" ] ||'));
    expect(sinCambios).toHaveLength(2);
    for (const b of sinCambios) expect(b.indexOf('[ -z "$P" ] ||')).toBeLessThan(b.search(/\n\s*(rm|install) /));
  });
});
````

- [ ] **Paso 2: Correr y ver fallar**

```bash
npx vitest run tests/deploy-files.test.ts -t "runbook.md" 2>&1 | tail -n 8
```

Esperado: `18 failed`, con `ENOENT` y la ruta de `docs/infra/runbook.md`.

- [ ] **Paso 3: Guardar el generador en el scratchpad**

En el scratchpad de la sesión, crear una carpeta `runbook/` y adentro `generar-seccion-mudanza.mjs`:

````js
// Arma la sección 3 del runbook ("La mudanza") a partir de la spec, sin tocar
// ningún bloque de comandos. Uso (desde la raíz del repo):
//   node generar-seccion-mudanza.mjs docs/superpowers/specs/2026-11-27-mudanza-sigev-design.md > seccion-3.md
// Copia tal cual las secciones 6, 7 y 8 de la spec. Solo cambia, y solo fuera
// de los bloques de código: los títulos de 6.0, 7 y 8 (pasan a 3.0, 3.10 y
// 3.11) y las remisiones a secciones de la spec, que en el runbook no existen.
import { readFileSync } from 'node:fs'

const spec = readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n').split('\n')
const desde = spec.indexOf('### 6.0 Cómo se leen los bloques')
const hasta = spec.indexOf('## 9. Documentación que se reescribe')
if (desde < 0 || hasta < 0 || hasta < desde) throw new Error('no se encontraron los títulos 6.0 y 9 de la spec')

// [lo que dice la spec, lo que dice el runbook, cuántas veces tiene que aparecer]
const CAMBIOS = [
  ['### 6.0 Cómo se leen los bloques', '### 3.0 Cómo se leen los bloques', 1],
  ['## 7. Qué es compartido en cada fase y cómo se comprueba que lo ajeno no cambió', '### 3.10 Qué es compartido en cada fase y cómo se comprueba que lo ajeno no cambió', 1],
  ['## 8. Vuelta atrás, resumida', '### 3.11 Vuelta atrás, resumida', 1],
  ['están en la sección 7.', 'están en 3.10.', 1],
  ['(ver 6.0)', '(ver 3.0)', 1],
  ['en su momento (6.0)', 'en su momento (3.0)', 1],
  ['al siguiente, ver 6.0)', 'al siguiente, ver 3.0)', 1],
  ['de esta fase: ver 6.0)', 'de esta fase: ver 3.0)', 1],
  ['"Despliegue sin esperar a Mariano" (sección 9)', '"Despliegue sin esperar a Mariano" (`docs/proceso-de-trabajo.md`)', 1],
  ['se saltean en Windows (sección 10)', 'se saltean en Windows (`tests/deploy-files.test.ts`)', 1],
  ['con los seis cambios de 5.1 y', 'con los cambios de la mudanza (están comentados en `deploy/backup/sigev-backup.sh`) y', 1],
  ['en `relevamientos/` (sección 9.9)', 'en `relevamientos/` (spec de la mudanza, 9.9)', 1],
  ['en cada paso de la sección 6.', 'en cada paso de esta sección.', 1],
]
const usados = CAMBIOS.map(() => 0)

let enBloque = false
const salida = []
for (const original of spec.slice(desde, hasta)) {
  let linea = original
  if (/^\s*```/.test(linea)) enBloque = !enBloque
  else if (!enBloque) {
    CAMBIOS.forEach(([de, a], i) => {
      while (linea.includes(de)) {
        linea = linea.replace(de, a)
        usados[i]++
      }
    })
  }
  salida.push(linea)
}
if (enBloque) throw new Error('quedó un bloque de código sin cerrar')
CAMBIOS.forEach(([de, , veces], i) => {
  if (usados[i] !== veces) throw new Error(`"${de}" tenía que aparecer ${veces} vez y apareció ${usados[i]}: la spec cambió, revisar`)
})
// Ninguna remisión a una sección de la spec puede quedar en la prosa.
enBloque = false
salida.forEach((linea, i) => {
  if (/^\s*```/.test(linea)) enBloque = !enBloque
  else if (!enBloque && /\b6\.0\b|\bsección (5|6|7|9|10)\b/.test(linea)) throw new Error(`queda una remisión a la spec en la línea ${i + 1}: ${linea}`)
})
while (salida.at(-1) === '') salida.pop()
process.stdout.write(salida.join('\n') + '\n')
````

El generador falla, y dice por qué, si la spec cambió desde que se escribió este plan (un título que ya no está, o una remisión que aparece más o menos veces de las esperadas). Si falla, se frena y se mira qué cambió en la spec: no se toca el generador para que pase.

- [ ] **Paso 4: Guardar las tres partes escritas**

En la misma carpeta `runbook/` del scratchpad, tres archivos.

`parte-1.md` (el encabezado y las secciones 1 y 2):

````markdown
# Runbook operativo de SIGeV

Es el único lugar con los comandos para operar SIGeV en el servidor compartido (Contabo, `167.86.71.102`). Los demás documentos (`docs/10`, `docs/11`, el manual T3) cuentan la historia y explican el porqué, y remiten acá. Los comandos se copian de este archivo: nunca se escriben de memoria.

Antes de tocar el servidor se lee `C:\git\vps-contabo\VPS.md` y las últimas entradas de `C:\git\vps-contabo\bitacora.md`. Se entra con `ssh vps-ciudadela` (usuario root, puerto 2222). Leer no necesita permiso. Qué cambios esperan el OK de Mariano y cuáles salen solos lo dice `docs/proceso-de-trabajo.md`.

`tests/deploy-files.test.ts` controla el texto de este archivo y de `deploy/`: si se cambia un comando acá, se corre `npm test`.

## 1. Reglas y dónde queda cada cosa

### 1.1 Dónde queda cada cosa

| Qué | Dónde | Dueño y permisos |
|---|---|---|
| Usuario del sistema | `sigev`: sin contraseña, no entra por SSH, nunca en el grupo `docker`. Su carpeta es `/srv/sigev`. | `700` |
| App (clon de `main`) | `/srv/sigev/app` | `sigev`, `700` |
| Variables y secretos | `/srv/sigev/app/.env` | `sigev`, `600` |
| Clave de GitHub (solo lectura) | `/srv/sigev/.ssh/github_deploy`, comentario `sigev-vps-deploy` | `sigev`, `600` |
| Cabecera con el secreto de las tareas | `/srv/sigev/.cron-header`, con `Authorization: Bearer <CRON_SECRET>` | `sigev`, `600` |
| Logs de las tareas | `/srv/sigev/logs/cron-<tarea>.log` | `sigev`, carpeta `700` |
| PM2 | Servicio `pm2-sigev`, carpeta de PM2 `/srv/sigev/.pm2`, app `sigev`, con su propio `pm2-logrotate` | `sigev` |
| Dónde atiende | `127.0.0.1:3006` | |
| Datos | `/var/sigev` (`root:sigev 750`). `uploads` y `recibos`: `sigev:sigev`, con todo lo de adentro. `backups`: `root:sigev 750`; lo escribe root y `sigev` solo lee `LAST_OK`. | |
| Backup nocturno | `/etc/sigev/backup.sh`, copia de root de `deploy/backup/sigev-backup.sh`, a las 04:00, en la única línea del crontab de root. Vuelca `sigev`, `cbinfra` y `sir_database` y sube a `gdrive:sigev-backups` con el rclone de root y `/root/.sigev_backup_pass`. Su log es `/var/log/sigev-backup.log`. | `root` |
| Backup previo a cada despliegue | `/etc/sigev/backup-predeploy.sh`, copia de root de `deploy/backup/sigev-backup-predeploy.sh`: solo la base `sigev`, cifrada, en `/var/backups/sigev-predeploy/` (`700 root`), los últimos 10, con el final del volcado verificado | `root` |
| Tareas programadas | Crontab del usuario `sigev` (`deploy/cron/sigev.crontab`): cinco líneas | `sigev` |
| Nginx | `/etc/nginx/sites-available/vecinalciudadela.ar`, copia de `deploy/nginx/vecinalciudadela.ar.conf`. `sigev.redaccion.ar` está deshabilitado: sin enlace en `sites-enabled`. | `root` |
| PM2 de root | `sir`, `cbinfra`, `hydro` y su `pm2-logrotate`. SIGeV no está ahí. | |
| MariaDB | La base `sigev` y el usuario `sigev@localhost` de la MariaDB compartida. Las bases `cbinfra` y `sir_database` son de otros sistemas. | |

Lo que sigue siendo compartido con otros sistemas: la MariaDB, Nginx (una recarga es para todos los sitios), el backup nocturno (vuelca también las bases de CB Infra y de sir), el crontab de root, `/root/.config/rclone` y `/root/.sigev_backup_pass`.

### 1.2 Reglas

- **Root nunca ejecuta archivos que `sigev` puede modificar.** Todo lo que está en `/srv/sigev` lo puede cambiar `sigev`; si la app fuera vulnerada, el atacante podría cambiar esos archivos, y si root los ejecutara pasaría a ser root. Por eso los scripts del repo se corren como `sigev` (`sudo -u sigev -H ...`), y lo que usa root (los scripts de backup, el archivo de Nginx) sale del último commit con `git show` corrido como `sigev`, va a una copia de root, se lee, y se instala esa copia. La única excepción fue `pm2 startup` en la instalación (fase A5 de la mudanza), con el usuario recién creado y antes de que corriera nada.
- Todo lo de PM2 de `sigev` va con `sudo -u sigev -H bash -lc '...'`. Sin `-H`, `pm2` buscaría la carpeta de root.
- Nunca, en ningún bloque: `pm2 kill`, `pm2 delete all`, `pm2 stop all`, `pm2 update`, ni `pm2 unstartup` sin `-u sigev`.
- Todo `pm2` que cambia algo (`start`, `stop`, `restart`, `reload`, `startOrReload`, `delete`, `save`, `install`, `set`, `flush`) va con `sudo -u sigev -H`. Las únicas excepciones están en la sección de la mudanza (3), contadas y con nombre: `pm2 startup` de A5, `pm2 stop sigev` de B2 (dentro del script del corte), `pm2 delete sigev` y `pm2 save` de C2, y los `pm2 start` de las vueltas atrás de B y de C (la de B está también dentro del script del corte).
- `pm2 jlist` como root, solo con el filtro de `node` que saca nombres y estados, nunca crudo, y solo si `pm2-root` está activo (si no, arrancaría un PM2 de root nuevo).
- Nunca se compila como root en `/srv/sigev/app`: la app escribe en `.next` también mientras corre, y un `.next` de root la rompería.
- Nunca se copia un `.next` compilado en otra máquina: `AUTH_URL` y otras variables quedan escritas al compilar.
- Una sola instancia de la app, siempre: los candados por DNI y por socio y los limitadores de pedidos viven en la memoria del proceso (`docs/03`). No se toca `instances` en `deploy/ecosystem.config.cjs`.
- Nginx se recarga (`systemctl reload nginx`) después de `nginx -t` OK, nunca se reinicia.
- Ningún secreto en pantalla: ningún `cat` del `.env` ni de la cabecera; PM2 se lista con el filtro de `foto-estado.sh`, nunca con `pm2 env` ni con `pm2 jlist` crudo.
- Nunca se prueba un cobro en producción. El circuito de pagos se prueba en el sandbox local (`docs/11` Parte J).
- Los datos personales de los vecinos (nombres, DNIs, correos, domicilios) no se copian al chat ni a un archivo: se informan cantidades, estados e ids.
- Los comandos de la base que usan `mysql` o `mysqldump` sin contraseña se corren como root (por su consola); el usuario `sigev` del sistema no puede.
- Nunca `prisma db push`. Migraciones siempre, y solo con `migrate deploy`, que corre `deploy/scripts/deploy.sh`.
- Un bloque `( set -e ... )` se pega suelto: nunca seguido de `&&` o de `||`, ni dentro de un `if`. En esos lugares bash ignora el `set -e` de adentro y el bloque no frena en el primer error.
- Lo que tarda minutos, o no se puede cortar a la mitad (desplegar, el backup nocturno a mano), corre desprendido de la sesión, con `nohup` y su salida en un log de `/root`.
- Los bloques que vuelven al SIGeV viejo (las vueltas atrás de las fases B y C de la mudanza) no llevan `set -e` y toleran que la app no esté: una vuelta atrás tiene que llegar hasta el final.

### 1.3 Cómo se leen los bloques

- Cada bloque dice en su primera línea dónde se corre. "En el servidor, como root" se pega en una sesión `ssh vps-ciudadela`, o se manda entero desde Git Bash con `ssh vps-ciudadela 'bash -s' <<'FIN'` al principio y `FIN` sola en la última línea. Nunca como argumento de `ssh` (`ssh vps-ciudadela '…'`): los bloques que miran si hay un despliegue o un backup en curso se encontrarían a sí mismos y frenarían siempre. "En la PC, en Git Bash" se corre en la PC.
- Cada envío con `ssh vps-ciudadela 'bash -s'` es una consola nueva: una variable definida en un envío no existe en el siguiente. Por eso cada bloque define lo que usa.
- Si un bloque muestra un error o una línea que empieza con `FRENAR`, no se sigue con el siguiente: se lee el mensaje y se avisa.
- Una palabra en mayúsculas que empieza con `PEGAR_`, o una fecha `AAAA-MM-DD` (o un mes `AAAA-MM`), es lo único que se edita a mano en un bloque, y va siempre arriba, en su propia línea. Pegado sin editar, un bloque así frena sin hacer nada. Ningún bloque lleva un texto entre `<` y `>` para completar: bash los lee como redirecciones.
- `sudo -u sigev -H bash -lc '...'` corre lo de adentro como el usuario `sigev`, con su carpeta y su configuración.

La versión larga de estas reglas de lectura, con los motivos, está en 3.0.

## 2. Foto del estado

Antes y después de cada cambio en el servidor se saca una foto del estado con el script del kit, `C:\git\vps-contabo\scripts\foto-estado.sh`. Solo lee: anota cómo contesta cada sitio del servidor, qué procesos corren, qué puertos están abiertos y las huellas del crontab de root, del firewall y de SSH. Comparando la de antes con la de después se ve si cambió algo ajeno. La foto no trae el crontab de drmartin, así que se le suma su huella.

```bash
# En la PC, en Git Bash, desde la carpeta de trabajo de la sesión. ETAPA nombra la foto: antes o despues.
FOTOS="$PWD/.superpowers/sdd/fotos"
mkdir -p "$FOTOS"
ETAPA=antes
ssh vps-ciudadela 'bash -s' < /c/git/vps-contabo/scripts/foto-estado.sh > "$FOTOS/$ETAPA.txt"
ssh vps-ciudadela 'printf "crontab-drmartin %s\n" "$(crontab -u drmartin -l 2>/dev/null | md5sum | cut -c1-12)"' >> "$FOTOS/$ETAPA.txt"
cat "$FOTOS/$ETAPA.txt"
```

Después del cambio se repite con `ETAPA=despues` y se comparan:

```bash
# En la PC, en Git Bash, desde la carpeta de trabajo de la sesión.
diff "$PWD/.superpowers/sdd/fotos/antes.txt" "$PWD/.superpowers/sdd/fotos/despues.txt"
```

Un despliegue normal no cambia nada en la foto. Cualquier diferencia que no sea de SIGeV: frenar y avisar a Mariano. La carpeta `.superpowers/` está fuera de git.
````

`parte-3-intro.md` (el título de la sección 3 y su párrafo):

````markdown
## 3. La mudanza

Es el procedimiento con el que SIGeV pasa del PM2 de root a su usuario propio, tal como lo aprobó Mariano el 28/11/2026 (`docs/superpowers/specs/2026-11-27-mudanza-sigev-design.md`; cuando esta sección dice "el diseño", es esa spec). Las fases 0 y de la A a la G se pueden hacer el día del corte; el paso A1 y el primer bloque de A2 pueden hacerse antes (spec, sección 13); la H, a los 7 días. Hecha la fase H, esta sección queda como historia: la operación de todos los días es la sección 4.

Donde esta sección dice que una fase lleva el OK de Mariano, vale lo que él decidió el 28/11/2026, después de aprobar el diseño (sección 13 de la spec): mientras todo dé verde, la fase 0, el paso A1 y el primer bloque de A2 avanzan sin esperarlo, con un aviso a su teléfono. Desde que pega la clave en GitHub (A2) Mariano está presente, y el resto se hace con él: las fases siguen avanzando en verde con un aviso en cada una, **salvo tres cosas, que esperan su sí en el momento**: la fase C (`pm2 delete` y `pm2 save` en el PM2 de root: "explícito y aparte"), E3 (el crontab de root) y todo lo de la fase H. Lo que solo él puede hacer también lo espera (pegar la clave en A2, probar el panel en B5). Si algo no da verde, se frena y se le avisa.
````

`parte-4.md` (la sección 4, la operación):

````markdown
## 4. Operación

### 4.1 Desplegar

El despliegue lo hace `deploy/scripts/deploy.sh`, corrido como `sigev`. En orden, y frenando ante el primer error: revisa el `.env` (`UPLOADS_DIR`, `RECEIPTS_DIR` y `BACKUP_DIR`), `git pull --ff-only`, `npm ci`, `npx prisma migrate deploy`, la semilla (`NODE_ENV=production npx prisma db seed`), borra `.next/cache/fetch-cache`, `npm run build`, `pm2 startOrReload deploy/ecosystem.config.cjs --update-env`, `pm2 save`, y comprueba que `/` e `/ingresar` responden 200, que la guarda de las tareas responde 401 sin secreto y 400 a la sonda con la cabecera, y que el 3006 escucha solo en `127.0.0.1`.

- Frena **antes de cambiar nada** si el `.env` está mal. El error nombra la variable y dice "No se cambió nada".
- **Mientras compila (uno a tres minutos) el sitio puede dar errores**: la app vieja sigue en PM2, pero ya sin sus archivos. Se despliega en un horario tranquilo, a más de 30 minutos de una tarea programada (00:30, 03:17, 04:00, 07:30, 08:05 y 10:00) y nunca el día 1: el bloque de desplegar lo comprueba y, si no se cumple, frena sin cambiar nada.
- Quien tenía el panel abierto tiene que recargar la página.
- `deploy.sh` corre de principio a fin **la versión que había antes** de su `git pull` (bash ya la leyó). Si el cambio trae un `deploy.sh` nuevo, primero se trae el código y recién después se despliega: así corre el nuevo.
- Lo que cambie en `deploy/` fuera del código de la app (el crontab, los scripts de backup, el archivo de Nginx) **no se aplica con el despliegue**: son pasos aparte (4.7, 4.8 y 4.9).

Primero, qué va a entrar:

```bash
# En el servidor, como root (corre como sigev). No cambia lo desplegado: solo trae las referencias de GitHub.
sudo -u sigev -H git -C /srv/sigev/app fetch -q origin
sudo -u sigev -H git -C /srv/sigev/app log --oneline HEAD..origin/main                                    # los commits que van a entrar
sudo -u sigev -H git -C /srv/sigev/app diff --stat HEAD..origin/main -- deploy/ prisma/migrations/        # si cambia deploy/ o hay una migración
```

Si en esa lista aparece `deploy/scripts/deploy.sh`, se trae el código antes de desplegar:

```bash
# En el servidor, como root. Solo si el cambio trae un deploy.sh nuevo.
sudo -u sigev -H git -C /srv/sigev/app pull --ff-only
```

Después, la foto de antes (sección 2) y el despliegue. Antes de cambiar nada, el bloque frena si es día 1, si está a menos de 30 minutos de una tarea programada, si `/srv/sigev/app` no está en `main` (queda así después de una vuelta atrás, 4.2: se vuelve con el segundo bloque de esa sección, no con este) o si ya hay un despliegue en curso. El backup previo va **siempre**, haya o no migración, y si falla no se despliega. El despliegue corre con `nohup` y su salida va a un log de `/root`: si se corta la luz o la sesión SSH, sigue hasta el final.

```bash
# En el servidor, como root (el despliegue corre como sigev).
( set -e
  if [ "$(date +%d)" = 01 ]; then echo "FRENAR: hoy es día 1: no se despliega (no se cambió nada)"; exit 1; fi
  M=$((10#$(date +%H)*60 + 10#$(date +%M)))
  for t in 30 197 240 450 485 600; do
    d=$((t-M)); if [ "$d" -lt 0 ]; then d=$((-d)); fi
    if [ "$d" -gt 720 ]; then d=$((1440-d)); fi
    if [ "$d" -lt 30 ]; then echo "FRENAR: es a $d minutos de una tarea programada (tienen que ser 30 o más; no se cambió nada)"; exit 1; fi
  done
  [ "$(sudo -u sigev -H git -C /srv/sigev/app symbolic-ref -q --short HEAD || true)" = main ] || { echo "FRENAR: /srv/sigev/app no está en main (quedó así de una vuelta atrás): para volver, el segundo bloque de 4.2 (no se cambió nada)"; exit 1; }
  if pgrep -f '[d]eploy/scripts/deploy.sh' >/dev/null; then echo "FRENAR: ya hay un despliegue en curso (no se cambió nada)"; exit 1; fi
  /etc/sigev/backup-predeploy.sh
  L=/root/sigev-deploy-$(date +%F-%H%M%S).log
  nohup sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh > "$L" 2>&1 < /dev/null &
  echo "Despliegue en marcha. Log: $L"
)
```

El bloque tiene que mostrar la línea `[backup-predeploy] OK` con la ruta del archivo que dejó. Si en cambio dice que ya existe un backup de este mismo minuto, no se desplegó nada: se espera un minuto y se vuelve a correr (el backup previo nunca pisa uno anterior). La guarda del despliegue en curso ve también uno de drmartin, que usa la misma ruta relativa: si frena y no hay uno de SIGeV, `pgrep -af '[d]eploy/scripts/deploy.sh'` dice de quién es; se espera a que termine y se vuelve a correr. Para seguir el despliegue (Ctrl+C deja de mirar; el despliegue sigue):

```bash
# En el servidor, como root.
tail -n +1 -f "$(ls -t /root/sigev-deploy-*.log | head -n 1)"
```

Terminó cuando el log tiene una línea que empieza con `Listo:` (salió bien) o un error después del último `==>` (salió mal: 4.3), y `pgrep -f '[d]eploy/scripts/deploy.sh'` ya no devuelve nada.

Después se comprueba en producción, en solo lectura:

```bash
# En el servidor, como root. Solo lee.
LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
sudo -u sigev -H bash -lc 'pm2 jlist' | node -e "$LISTAR"                      # pm2-logrotate y sigev: online
sudo -u sigev -H git -C /srv/sigev/app log -1 --oneline                        # el commit desplegado
curl -sk -o /dev/null -m 10 -w 'por Nginx %{http_code}\n' --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/   # 200
sudo -u sigev -H bash -lc 'pm2 logs sigev --err --lines 50 --nostream'         # nada nuevo
```

```bash
# En la PC, en Git Bash.
curl -sI https://vecinalciudadela.ar | grep -i 'content-security-policy'      # llega entera
curl -sI https://vecinalciudadela.ar | grep -i 'strict-transport-security'    # si vuelve vacío, falta prenderlo en Cloudflare
curl -s  https://vecinalciudadela.ar/robots.txt | tail -2                     # Sitemap: https://vecinalciudadela.ar/...
```

Si la última línea del `robots.txt` dice otro dominio, la compilación se hizo con el `AUTH_URL` equivocado (`docs/10` §4.6). Se entra además a `/ingresar` desde el navegador. Por último, la foto de después, el `diff` de las dos fotos (no tiene que haber diferencias) y la anotación en `C:\git\vps-contabo\bitacora.md`.

Los logs `/root/sigev-deploy-*.log` no tienen secretos (el script nunca muestra el `.env`) y no se borran solos.

### 4.2 Volver atrás a un commit anterior

Volver atrás es desplegar un commit anterior con el mismo script: con el HEAD separado, `deploy.sh` no hace `git pull`. Sirve para cualquier commit posterior a la mudanza; uno anterior no tiene `deploy/` y el bloque frena sin cambiar nada (volver a como corría SIGeV antes de la mudanza es otra cosa: la sección 3). Es para una emergencia: el bloque no mira el día ni la hora, pero frena sin cambiar nada si hay un despliegue en curso.

```bash
# En el servidor, como root. Solo lee.
sudo -u sigev -H git -C /srv/sigev/app log --oneline -15
sudo -u sigev -H git -C /srv/sigev/app reflog -5                               # el anterior es la línea que sigue a "pull --ff-only: Fast-forward"
```

```bash
# En el servidor, como root (corre como sigev). COMMIT se copia tal cual del listado de arriba.
( set -e
  COMMIT=PEGAR_COMMIT
  if pgrep -f '[d]eploy/scripts/deploy.sh' >/dev/null; then echo "FRENAR: hay un despliegue en curso: esperar a que termine (4.1) (no se cambió nada)"; exit 1; fi
  sudo -u sigev -H git -C /srv/sigev/app cat-file -e "$COMMIT^{commit}" || { echo "FRENAR: el commit $COMMIT no existe en el servidor (no se cambió nada)"; exit 1; }
  sudo -u sigev -H git -C /srv/sigev/app cat-file -e "$COMMIT:deploy/scripts/deploy.sh" || { echo "FRENAR: el commit $COMMIT es anterior a la mudanza (no tiene deploy/scripts/deploy.sh) y no se puede desplegar así (no se cambió nada)"; exit 1; }
  /etc/sigev/backup-predeploy.sh
  sudo -u sigev -H git -C /srv/sigev/app checkout --detach "$COMMIT"
  L=/root/sigev-deploy-$(date +%F-%H%M%S).log
  nohup sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh > "$L" 2>&1 < /dev/null &
  echo "Vuelta atrás en marcha. Log: $L"
)
```

Si dice que ya existe un backup de este mismo minuto, no se cambió nada: se espera un minuto y se vuelve a correr. Se sigue con el mismo `tail` de 4.1. Volver a la versión normal ya no es una emergencia: el bloque frena sin cambiar nada si hay un despliegue en curso, si es día 1 o si está a menos de 30 minutos de una tarea programada. A diferencia del de 4.1, no pide que `/srv/sigev/app` esté en `main`: es el que lo vuelve a poner ahí.

```bash
# En el servidor, como root (corre como sigev).
( set -e
  if pgrep -f '[d]eploy/scripts/deploy.sh' >/dev/null; then echo "FRENAR: hay un despliegue en curso: esperar a que termine (4.1) (no se cambió nada)"; exit 1; fi
  if [ "$(date +%d)" = 01 ]; then echo "FRENAR: hoy es día 1: no se despliega (no se cambió nada)"; exit 1; fi
  M=$((10#$(date +%H)*60 + 10#$(date +%M)))
  for t in 30 197 240 450 485 600; do
    d=$((t-M)); if [ "$d" -lt 0 ]; then d=$((-d)); fi
    if [ "$d" -gt 720 ]; then d=$((1440-d)); fi
    if [ "$d" -lt 30 ]; then echo "FRENAR: es a $d minutos de una tarea programada (tienen que ser 30 o más; no se cambió nada)"; exit 1; fi
  done
  /etc/sigev/backup-predeploy.sh
  sudo -u sigev -H git -C /srv/sigev/app checkout main
  L=/root/sigev-deploy-$(date +%F-%H%M%S).log
  nohup sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh > "$L" 2>&1 < /dev/null &
  echo "Despliegue en marcha. Log: $L"
)
```

**Ojo con las migraciones**: volver atrás el código no deshace los cambios en la base. Si el despliegue malo traía una migración nueva, se consulta antes de volver atrás. Restaurar la base (4.8) es un paso aparte y solo con el OK de Mariano. La advertencia sobre las actividades de Cocina y de Aulas está en `docs/10` §4.1.

### 4.3 Si `deploy.sh` falla

Según dónde se detuvo:

- **Antes de `==> Dependencias`** (corrió con otro usuario, falta un comando, el `.env` está mal, `git pull` no pudo): no se tocó nada.
- **En `==> Dependencias` o después** (`npm ci`, las migraciones, la compilación): `npm ci` ya reemplazó las dependencias y la compilación borra y rehace `.next` con la app vieja corriendo. **El sitio puede quedar roto hasta que un despliegue termine bien.** No se deja así.
- **En `==> Verificación`**: la app nueva ya está corriendo. El mensaje dice qué pedido falló y qué significa.

Qué hacer: leer el error desde el último `==>` del log. Si la causa es obvia (una variable mal escrita, por ejemplo), se corrige y se vuelve a desplegar (4.1). Si no, se vuelve al commit anterior (4.2), se comprueba que el sitio responde, se avisa a Mariano y recién después se investiga.

Para investigar hace falta: la última línea `==>` y las últimas 30 líneas del log, y esto:

```bash
# En el servidor, como root. Solo lee.
LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
tail -n 30 "$(ls -t /root/sigev-deploy-*.log | head -n 1)"
sudo -u sigev -H git -C /srv/sigev/app log -1 --oneline
sudo -u sigev -H git -C /srv/sigev/app status --short
sudo -u sigev -H bash -lc 'pm2 jlist' | node -e "$LISTAR"
```

**Nunca** el contenido del `.env`.

### 4.4 Logs

```bash
# En el servidor, como root. Solo lee.
sudo -u sigev -H bash -lc 'pm2 logs sigev --lines 200 --nostream'              # la app
sudo -u sigev -H bash -lc 'pm2 logs sigev --err --lines 50 --nostream'         # solo los errores
for t in accrual reconcile digest applications reminder; do echo "== $t"; sudo -u sigev -H tail -n 4 "/srv/sigev/logs/cron-$t.log"; done
grep '\[backup\]' /var/log/sigev-backup.log | tail -n 5                        # el backup de cada noche
grep -F 'vecinalciudadela.ar' /var/log/nginx/error.log | tail -n 50 | sed -E 's/, client: .*$//'            # los errores de Nginx de este sitio, sin la dirección del visitante ni la URL
ls -t /root/sigev-deploy-*.log | head -n 3                                     # los últimos despliegues
```

En cada log de las tareas, una corrida son dos líneas: la fecha y la respuesta con su código entre corchetes. Qué significa cada respuesta (200, 207, 401, 503 y los `skipped`) está en `docs/11` Parte H. Los logs de Nginx son los comunes a todos los sitios del servidor (`/var/log/nginx/error.log` y `access.log`) y los lee root: se filtran por el nombre del sitio, y de ahí al chat van cantidades y códigos, no las direcciones de los visitantes.

El log de PM2 no se vacía al reiniciar la app. Para vaciarlo antes de reproducir un problema:

```bash
# En el servidor, como root (corre como sigev).
sudo -u sigev -H bash -lc 'pm2 flush sigev'
```

### 4.5 Verificaciones de salud

```bash
# En el servidor, como root. Solo lee.
LISTAR='let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,p.pid)})'
systemctl is-active pm2-sigev pm2-root nginx mariadb                           # active, cuatro veces
sudo -u sigev -H bash -lc 'pm2 jlist' | node -e "$LISTAR"                      # pm2-logrotate y sigev: online
ss -tlnH | awk '{print $4}' | grep -E ':3006$'                                 # solo 127.0.0.1:3006
for p in / /ingresar; do curl -s -o /dev/null -m 10 -w "$p %{http_code}\n" -H 'Host: vecinalciudadela.ar' "http://127.0.0.1:3006$p"; done   # 200 y 200
curl -sk -o /dev/null -m 10 -w 'por Nginx %{http_code}\n' --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/   # 200
curl -s -o /dev/null -m 10 -w 'cron sin secreto %{http_code}\n' -X POST -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/api/cron/accrual   # 401
curl -sk -o /dev/null -m 10 -w 'cron por Nginx %{http_code}\n' -X POST --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/api/cron/accrual   # 404
sudo -u sigev cat /var/sigev/backups/LAST_OK                                   # la fecha del último backup completo
grep '\[backup\]' /var/log/sigev-backup.log | tail -n 3                        # [backup] OK
sudo -u sigev crontab -l | grep -c '^[^#].*/api/cron/'                         # 5
crontab -l | grep -c '/etc/sigev/backup.sh'                                    # 1
ls /var/backups/sigev-predeploy/ | tail -n 3                                   # los últimos backups previos
df -h /srv /var
sudo -u sigev -H du -sh /srv/sigev/app/.next/cache /var/sigev/uploads /var/sigev/recibos
```

Y en el panel, `/admin/salud` (superadmin): las cinco tareas y el backup sin alertas.

### 4.6 Cambiar el `.env`

Lo hace **Mariano**, en su propia terminal: los valores nunca pasan por el chat.

```bash
# En el servidor, como root (edita sigev). Lo corre Mariano.
sudo -u sigev -H nano /srv/sigev/app/.env
```

El valor se pega justo después del `=`. Se guarda con `Ctrl+O`, `Enter`, y se sale con `Ctrl+X`. Después:

```bash
# En el servidor, como root. No muestra ningún valor.
stat -c '%a %U %n' /srv/sigev/app/.env                                         # 600 sigev
sudo -u sigev -H grep -o '^[A-Z_][A-Z0-9_]*=' /srv/sigev/app/.env | sort | uniq -d   # nada: ninguna variable repetida
```

Y **siempre un despliegue** (4.1): `AUTH_URL` y `NEXT_PUBLIC_TURNSTILE_SITE_KEY` quedan escritas al compilar, y un reinicio de la app no alcanza.

Lo que `deploy.sh` exige del `.env` antes de cambiar nada:

| Variable | En el servidor | Qué exige `deploy.sh` |
|---|---|---|
| `UPLOADS_DIR` | `/var/sigev/uploads` | Ruta absoluta de una carpeta que existe y en la que `sigev` puede escribir |
| `RECEIPTS_DIR` | `/var/sigev/recibos` | Lo mismo |
| `BACKUP_DIR` | `/var/sigev/backups` | Ruta absoluta de una carpeta que existe y que `sigev` puede leer |

Si faltara una de las dos primeras, la app caería en silencio a `./uploads` o `./recibos` dentro de `/srv/sigev/app`, fuera del backup (`docs/10` §3). `deploy.sh` no crea ninguna carpeta: las tres existen desde la mudanza.

Tres comprobaciones que no muestran secretos:

```bash
# En el servidor, como root. Solo lee.
sudo -u sigev -H grep -n 'SEED_TEST_USERS\|SEED_ALLOW_TEST_USERS' /srv/sigev/app/.env   # nada, o a lo sumo SEED_TEST_USERS="false" (docs/10 §4.0)
sudo -u sigev -H grep -c '^ALLOW_LOCALHOST_BASE_URL=' /srv/sigev/app/.env               # 0
sudo -u sigev -H grep -c '^EMAIL_ALLOWLIST=' /srv/sigev/app/.env                        # 1 hasta el lanzamiento; 0 después
```

`CRON_SECRET` no se cambia a mano: `/srv/sigev/.cron-header` tiene que decir el mismo valor, y rotarlo es una tarea aparte. Si `deploy.sh` termina diciendo que la sonda respondió 401, la cabecera y el `.env` dejaron de coincidir: avisar a Mariano.

### 4.7 Tareas programadas

Las cinco tareas están en el crontab del usuario `sigev` y llaman a la app por `127.0.0.1:3006`, con el secreto en `/srv/sigev/.cron-header`. Desde internet, `/api/cron/` no existe (Nginx contesta 404): ya no se pueden disparar desde la PC. El backup de las 04:00 no está ahí: es la única línea del crontab de root (4.8).

| Hora | Tarea | Cuándo actúa |
|---|---|---|
| 00:30 | `/api/cron/accrual` | El día 1 |
| 03:17 | `/api/cron/reconcile` | Todos los días |
| 07:30 | `/api/cron/digest` | Todos los días; sin novedades no envía |
| 08:05 | `/api/cron/applications` | Todos los días |
| 10:00 | `/api/cron/reminder` | El último día del mes |

#### Instalar o actualizar el crontab de `sigev`

Instalarlo reemplaza **todo** el crontab de `sigev` por `deploy/cron/sigev.crontab`. Primero se trae del último commit a una copia de root y se muestra la diferencia con el instalado:

```bash
# En el servidor, como root. El crontab de sigev: lo trae y lo compara (no instala).
( set -e -o pipefail
  timedatectl | grep 'Time zone'                     # las horas del crontab son de esta zona
  N=/root/sigev-crontab-nuevo
  sudo -u sigev -H git -C /srv/sigev/app show HEAD:deploy/cron/sigev.crontab > "$N.tmp"
  test -s "$N.tmp"
  mv "$N.tmp" "$N"
  diff <(sudo -u sigev crontab -l 2>/dev/null) "$N" || true
)
```

Con el OK de Mariano sobre esa diferencia, se instala. A más de 30 minutos de cualquier tarea programada.

```bash
# En el servidor, como root. Instala el crontab de sigev (lo reemplaza entero).
( set -e
  N=/root/sigev-crontab-nuevo
  test -s "$N" || { echo "FRENAR: falta $N (volver a traerlo)"; exit 1; }
  [ "$(stat -c '%a %U' /srv/sigev/.cron-header)" = "600 sigev" ] || { echo "FRENAR: /srv/sigev/.cron-header tiene que ser 600 de sigev"; exit 1; }
  ( umask 077; sudo -u sigev crontab -l > /root/sigev-crontab.anterior 2>/dev/null || true )
  sudo -u sigev crontab - < "$N"
  rm "$N"
  sudo -u sigev crontab -l
)
```

Vuelta atrás: `sudo -u sigev crontab - < /root/sigev-crontab.anterior`.

El crontab de root no se toca en la operación normal: tiene una sola línea, la del backup. Cambiarla es un paso de root con el OK de Mariano, que se prepara aparte. Nunca se instala un archivo entero sobre el crontab de root sin compararlo antes con el instalado: otro sistema puede haber agregado líneas.

#### Probar la cabecera, sin correr nada

Con un parámetro que la app no acepta (`?force=no`), el devengo comprueba primero el secreto y después rechaza el parámetro, antes de mirar el calendario y de tocar la base. Sirve cualquier día.

```bash
# En el servidor, como root (los pedidos salen como sigev). No escribe nada.
sudo -u sigev -H curl -q -sS -m 60 -X POST -H 'Host: vecinalciudadela.ar' -H @/srv/sigev/.cron-header 'http://127.0.0.1:3006/api/cron/accrual?force=no' -w ' [%{http_code}]\n'   # {"error":"bad_force",...} [400]
sudo -u sigev -H curl -q -s -o /dev/null -m 10 -w 'sin cabecera %{http_code}\n' -X POST -H 'Host: vecinalciudadela.ar' 'http://127.0.0.1:3006/api/cron/accrual?force=no'   # 401
```

Un `[401]` en la primera quiere decir que la cabecera y `CRON_SECRET` del `.env` no coinciden. Un `503`, que falta `CRON_SECRET` en el `.env`.

#### Correr una tarea a mano

Como la correría el crontab, como `sigev` y dejando su log. Sirve para las tres tareas que actúan todos los días. **Ojo**: `reconcile` habla con Mercado Pago y registra los pagos que recupera, y `digest` manda el resumen de verdad si hubo novedades. **Con el OK de Mariano**: correr una tarea a mano no es un despliegue, y "Despliegue sin esperar a Mariano" no lo cubre.

```bash
# En el servidor, como root (corre como sigev). TAREA: reconcile, applications o digest.
( set -e
  TAREA=PEGAR_TAREA
  case "$TAREA" in
    reconcile|applications|digest) ;;
    *) echo "FRENAR: TAREA tiene que ser reconcile, applications o digest (para accrual y reminder están las dos escotillas)"; exit 1 ;;
  esac
  sudo -u sigev -H env TAREA="$TAREA" bash -c '{ date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header "http://127.0.0.1:3006/api/cron/$TAREA" --max-time 900 -w " [%{http_code}]\n"; } >> "/srv/sigev/logs/cron-$TAREA.log" 2>&1'
  sudo -u sigev -H tail -n 2 "/srv/sigev/logs/cron-$TAREA.log"
)
```

`[200]` es una corrida sin errores. `[207]` es que corrió entera pero algún paso falló: los motivos están en `errors` de la respuesta y en `/admin/salud`.

#### Las dos escotillas: el devengo y el recordatorio

`accrual` y `reminder` actúan un solo día del mes. Si esa corrida se perdió, `?force=1` la dispara cualquier día. **Actúan de verdad**: el devengo crea las cuotas del mes vencido y el recordatorio manda correos. **Solo con el OK de Mariano.** Volver a correrlos no duplica nada (`docs/11` Parte H explica qué esperar de cada uno).

```bash
# En el servidor, como root (corre como sigev). El devengo perdido.
sudo -u sigev -H bash -c '{ date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header "http://127.0.0.1:3006/api/cron/accrual?force=1" --max-time 900 -w " [%{http_code}]\n"; } >> /srv/sigev/logs/cron-accrual.log 2>&1'
sudo -u sigev -H tail -n 2 /srv/sigev/logs/cron-accrual.log                    # el resumen con "forced":true y [200]
```

Para devengar solo hasta un mes (el piso y el techo los valida la app: fuera de rango responde 400 con el rango):

```bash
# En el servidor, como root (corre como sigev). HASTA es el último mes a devengar, AAAA-MM.
( set -e
  HASTA=AAAA-MM
  case "$HASTA" in 20[0-9][0-9]-[01][0-9]) ;; *) echo "FRENAR: HASTA tiene que ser AAAA-MM"; exit 1 ;; esac
  sudo -u sigev -H env HASTA="$HASTA" bash -c '{ date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header "http://127.0.0.1:3006/api/cron/accrual?force=1&upTo=$HASTA" --max-time 900 -w " [%{http_code}]\n"; } >> /srv/sigev/logs/cron-accrual.log 2>&1'
  sudo -u sigev -H tail -n 2 /srv/sigev/logs/cron-accrual.log
)
```

```bash
# En el servidor, como root (corre como sigev). El recordatorio perdido. Manda correos.
sudo -u sigev -H bash -c '{ date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header "http://127.0.0.1:3006/api/cron/reminder?force=1" --max-time 900 -w " [%{http_code}]\n"; } >> /srv/sigev/logs/cron-reminder.log 2>&1'
sudo -u sigev -H tail -n 2 /srv/sigev/logs/cron-reminder.log                   # el resumen con "forced":true y [200]
```

`digest` no tiene escotilla: su ventana es el día anterior, y forzarlo sería volver a mandar el resumen de ayer.

### 4.8 Backups

Hay dos, y los dos los corre root desde copias suyas en `/etc/sigev` (regla de 1.2: root no ejecuta nada de `/srv/sigev`).

- **El nocturno**, `/etc/sigev/backup.sh`, a las 04:00 desde el crontab de root. Vuelca las bases `sigev`, `cbinfra` y `sir_database` y empaqueta `uploads` y `recibos`; cifra los cuatro archivos con gpg y la clave de `/root/.sigev_backup_pass`; los deja en `/var/sigev/backups` (30 días) y los sube a `gdrive:sigev-backups` con el rclone de root (30 días). Al terminar bien escribe el sello `/var/sigev/backups/LAST_OK`, que lee `/admin/salud`. Los volcados sin cifrar viven unos segundos en una carpeta privada de root (`.trabajo-*`) y nunca quedan en la carpeta. **Respalda también las bases de CB Infra y de sir**: cambiarlo es un cambio compartido, con el OK de Mariano. No tiene candado: dos corridas a la vez pisarían los mismos archivos.
- **El previo a cada despliegue**, `/etc/sigev/backup-predeploy.sh`: solo la base `sigev`, cifrada con la misma clave, en `/var/backups/sigev-predeploy/` (`700 root`). Comprueba que el volcado llega hasta el final y guarda los últimos 10. Nunca pisa uno que ya existe: su nombre lleva la hora y el minuto, y si ya hay uno de ese mismo minuto frena y pide esperar. No sube nada a Drive.

Si en una noche faltara `uploads` o `recibos`, el nocturno respalda y sube igual las tres bases, no arma el archivo de archivos, no escribe `LAST_OK` y termina con error: `/admin/salud` lo marca cuando pasan 26 horas sin un backup completo. Ninguno de los dos scripts crea carpetas en `/var/sigev`.

#### Instalar o actualizar las copias de `/etc/sigev`

Cuando cambia un script en el repo, primero se despliega (o se trae el código, 4.1), y después se traen las copias del último commit a una carpeta de root y se comparan con las instaladas:

```bash
# En el servidor, como root. Trae las copias y las compara con las instaladas (no instala).
( set -e
  N=/root/sigev-backup-nuevo
  rm -rf "$N"; install -d -m 700 "$N"
  for f in sigev-backup.sh sigev-backup-predeploy.sh; do
    sudo -u sigev -H git -C /srv/sigev/app show "HEAD:deploy/backup/$f" > "$N/$f.tmp"
    mv "$N/$f.tmp" "$N/$f"
  done
  diff /etc/sigev/backup.sh "$N/sigev-backup.sh" || true
  diff /etc/sigev/backup-predeploy.sh "$N/sigev-backup-predeploy.sh" || true
)
```

Se leen las dos copias (`cat /root/sigev-backup-nuevo/sigev-backup.sh` y `cat /root/sigev-backup-nuevo/sigev-backup-predeploy.sh`, que no tienen secretos) y se le muestran a Mariano con sus diferencias. Con su OK se instala exactamente lo que se leyó, lejos de las 04:00:

```bash
# En el servidor, como root. Instala las dos copias, guardando las anteriores.
( set -e
  N=/root/sigev-backup-nuevo
  for f in sigev-backup.sh sigev-backup-predeploy.sh; do
    [ -s "$N/$f" ] || { echo "FRENAR: falta $N/$f (volver a traerlos)"; exit 1; }
    bash -n "$N/$f" || { echo "FRENAR: $N/$f no pasa bash -n (no se instaló nada)"; exit 1; }
  done
  if pgrep -f '[/]etc/sigev/backup' >/dev/null; then echo "FRENAR: hay un backup corriendo"; exit 1; fi
  case "$(date +%H)" in 03|04) echo "FRENAR: muy cerca del backup de las 04:00"; exit 1 ;; esac
  A=/root/sigev-backup-anterior-$(date +%F-%H%M%S)
  install -d -m 700 "$A"
  cp -p /etc/sigev/backup.sh /etc/sigev/backup-predeploy.sh "$A/"
  install -o root -g root -m 700 "$N/sigev-backup.sh" /etc/sigev/backup.sh
  install -o root -g root -m 700 "$N/sigev-backup-predeploy.sh" /etc/sigev/backup-predeploy.sh
  rm -r "$N"
  ls -l /etc/sigev
  echo "Las anteriores quedaron en $A"
)
```

Vuelta atrás: `install -o root -g root -m 700 /root/sigev-backup-anterior-PEGAR_FECHA/backup.sh /etc/sigev/backup.sh`, y lo mismo con `backup-predeploy.sh`. La carpeta es la que nombró el bloque al terminar ("Las anteriores quedaron en …"). Después de cambiar el nocturno se corre una vez a mano, con sus comprobaciones (abajo): es la única forma de saber que el de las 04:00 va a andar.

#### Correr el nocturno a mano

Desprendido de la sesión, con su salida en un log de `/root` (no en `/var/log/sigev-backup.log`, que queda solo para las corridas de cada noche). El bloque frena si ya hay uno corriendo o si es entre las 03:00 y las 05:00.

```bash
# En el servidor, como root. Vuelca las tres bases y sube a Drive. Corre desprendido de la sesión.
( set -e
  if pgrep -f '[/]etc/sigev/backup.sh|[/]scripts/backup.sh' >/dev/null; then echo "FRENAR: ya hay un backup corriendo"; exit 1; fi
  case "$(date +%H)" in 03|04) echo "FRENAR: muy cerca del backup de las 04:00 (el script no tiene candado)"; exit 1 ;; esac
  L=/root/sigev-backup-a-mano-$(date +%F-%H%M%S).log
  nohup /etc/sigev/backup.sh > "$L" 2>&1 < /dev/null &
  echo "Backup en marcha. Log: $L"
)
```

```bash
# En el servidor, como root.
tail -n +1 -f "$(ls -t /root/sigev-backup-a-mano-*.log | head -n 1)"
```

Terminó cuando el log dice `[backup] OK` con la fecha (salió bien) o `[backup] FAILED at line` (salió mal). Después, las comprobaciones, que frenan solas:

```bash
# En el servidor, como root. Solo lee. Se corre dentro de los 30 minutos del backup de recién.
( set -e
  D=$(date +%F)
  B=/var/sigev/backups
  for f in "sigev-$D.sql.gz.gpg" "cbinfra-$D.sql.gz.gpg" "sir_database-$D.sql.gz.gpg" "files-$D.tar.gz.gpg"; do
    [ "$(stat -c '%a %U' "$B/$f" 2>/dev/null)" = "600 root" ] || { echo "FRENAR: $B/$f falta o no es 600 de root"; exit 1; }
    [ -n "$(find "$B/$f" -mmin -30)" ] || { echo "FRENAR: $B/$f no es de recién"; exit 1; }
  done
  C=$(find "$B" \( -name '*.gz' -o -name '.trabajo-*' \) -print)
  [ -z "$C" ] || { echo "FRENAR: quedó algo sin cifrar en $B:"; printf '%s\n' "$C"; exit 1; }
  [ "$(stat -c '%a %U' "$B/LAST_OK")" = "644 root" ] || { echo "FRENAR: LAST_OK tiene que ser 644 de root"; exit 1; }
  [ -n "$(find "$B/LAST_OK" -mmin -30)" ] || { echo "FRENAR: LAST_OK no es de recién"; exit 1; }
  sudo -u sigev cat "$B/LAST_OK" || { echo "FRENAR: sigev no puede leer LAST_OK"; exit 1; }
  N=$(rclone lsf gdrive:sigev-backups --include "*-$D*.gpg" | wc -l)
  [ "$N" -eq 4 ] || { echo "FRENAR: en Drive hay $N archivos de hoy y tienen que ser 4"; exit 1; }
  echo "OK: los cuatro .gpg de hoy están en el servidor (600 root) y en Drive, no quedó nada en claro y sigev lee LAST_OK (644)"
)
```

#### Correr el previo a mano

Es el primer paso de todo despliegue (4.1). Suelto:

```bash
# En el servidor, como root.
/etc/sigev/backup-predeploy.sh
ls -l /var/backups/sigev-predeploy/
```

Tiene que terminar con `[backup-predeploy] OK` y la ruta del archivo. Si dice que el volcado no termina en `-- Dump completed`, ese archivo no cuenta como backup y no se despliega.

#### Restaurar la base

**Reemplaza la base `sigev` entera.** Solo con el OK de Mariano, y sabiendo qué se pierde: todo lo que entró después del backup elegido. La falla peligrosa no es escribir mal el nombre (un archivo que no existe frena el bloque) sino **elegir el backup equivocado**: uno viejo que sí existe se restaura sin chistar. Por eso primero se listan, después se comprueba el elegido, y recién al final se toca la base.

```bash
# En el servidor, como root. Solo lee. Los previos a cada despliegue y los de cada noche.
ls -l --time-style=long-iso /var/backups/sigev-predeploy/
ls -l --time-style=long-iso /var/sigev/backups/ | grep ' sigev-' | tail -n 7
```

```bash
# En el servidor, como root. Solo lee. F se copia tal cual del listado de arriba, con su carpeta.
( set -e -o pipefail
  F=/var/backups/sigev-predeploy/PEGAR_ARCHIVO
  test -s "$F" || { echo "FRENAR: no existe $F"; exit 1; }
  case "${F##*/}" in sigev-*.sql.gz.gpg) ;; *) echo "FRENAR: $F no es un backup de la base sigev (su nombre tiene que empezar con sigev-)"; exit 1 ;; esac
  ls -l --time-style=long-iso "$F"
  gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file /root/.sigev_backup_pass "$F" | gunzip | tail -n 1
)
```

La última línea tiene que decir `-- Dump completed on` con la fecha y la hora del backup que se quiere restaurar. Si no descifra, si no dice eso o si la fecha no es la esperada, se frena acá: todavía no se tocó nada.

**Solo backups de la base `sigev`.** En `/var/sigev/backups` están también los volcados de `cbinfra` y de `sir_database`: cargar uno de esos sobre la base `sigev` no da ningún error, le agrega tablas ajenas y reemplaza las que se llamen igual. Por eso los dos bloques frenan si el nombre del archivo no empieza con `sigev-`. (Los backups previos de antes de la mudanza, `/root/backup-pre-deploy-*`, tampoco pasan esa guarda: si hiciera falta uno, se consulta.)

Con el OK de Mariano, el bloque que restaura. Vuelve a comprobar el archivo, lo copia aparte, guarda el estado de ahora con el backup previo, detiene la app, carga la copia y la borra, borra la caché de datos y arranca la app. La copia hace falta porque el backup previo conserva los últimos 10: si el elegido es el más viejo de ellos, el previo lo borra, y la carga se cortaría con la app ya detenida. Tarda segundos. Se corre a más de 30 minutos de una tarea programada: mientras dura, la app está detenida y una tarea que caiga en ese rato falla.

```bash
# En el servidor, como root. REEMPLAZA la base sigev. F es el mismo archivo del bloque anterior.
( set -e -o pipefail
  F=/var/backups/sigev-predeploy/PEGAR_ARCHIVO
  if pgrep -f '[d]eploy/scripts/deploy.sh' >/dev/null; then echo "FRENAR: hay un despliegue en curso: volvería a arrancar la app a mitad de la carga (no se tocó nada)"; exit 1; fi
  if pgrep -f '[/]etc/sigev/backup' >/dev/null; then echo "FRENAR: hay un backup corriendo (no se tocó nada)"; exit 1; fi
  test -s "$F" || { echo "FRENAR: no existe $F"; exit 1; }
  case "${F##*/}" in sigev-*.sql.gz.gpg) ;; *) echo "FRENAR: $F no es un backup de la base sigev (no se tocó nada)"; exit 1 ;; esac
  FINAL=$(gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file /root/.sigev_backup_pass "$F" | gunzip | tail -n 1)
  case "$FINAL" in
    "-- Dump completed"*) echo "$FINAL" ;;
    *) echo "FRENAR: $F no es un volcado completo (no se tocó nada)"; exit 1 ;;
  esac
  # Se carga una copia: el backup previo de abajo conserva los últimos 10 y puede borrar el elegido.
  R=$(umask 077; mktemp /root/sigev-a-restaurar-XXXXXX.sql.gz.gpg)
  cp -- "$F" "$R"
  echo "Copia para cargar: $R"
  /etc/sigev/backup-predeploy.sh
  sudo -u sigev -H bash -lc 'pm2 stop sigev'
  gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file /root/.sigev_backup_pass "$R" | gunzip | mysql sigev
  rm -f -- "$R"
  sudo -u sigev -H rm -rf /srv/sigev/app/.next/cache/fetch-cache
  sudo -u sigev -H bash -lc 'cd /srv/sigev/app && pm2 start deploy/ecosystem.config.cjs && pm2 save'
  for i in $(seq 1 30); do
    curl -fs -o /dev/null -m 5 -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/ && break
    sleep 2
  done
  curl -s -o /dev/null -m 10 -w 'GET / %{http_code}\n' -H 'Host: vecinalciudadela.ar' http://127.0.0.1:3006/
)
```

El bloque frena antes de tocar la base si el archivo no es un volcado completo, si no se pudo copiar, si el backup previo falla (también si ya hay uno de este mismo minuto: no lo pisa) o si la app no se pudo detener.

**La copia, `R`.** Es `/root/sigev-a-restaurar-XXXXXX.sql.gz.gpg` (cifrada como el original y legible solo por root; la ruta exacta sale en la línea `Copia para cargar:`), y el bloque la borra apenas termina bien la carga. **Si el bloque se corta después de copiarla, `R` queda en `/root`, a propósito**: puede ser la única copia que queda del backup elegido, porque el backup previo del propio bloque pudo haber borrado `F` al conservar los últimos 10. Para volver a intentar con ese mismo backup se pega la ruta de `R` en `F` (su nombre empieza con `sigev-` y pasa la guarda). Cuando la base quedó bien y ya no hace falta, se borra con `rm -f --` y esa ruta.

**Si se cortó después de detener la app** (por ejemplo, el volcado dio un error a mitad de la carga), la app queda detenida a propósito: la base puede haber quedado a medio cargar, y **no se arranca la app contra una base así**. El estado de antes está en el backup que el propio bloque sacó al empezar (la línea `[backup-predeploy] OK` de su salida, con la ruta): se avisa a Mariano y, con su OK, se vuelve a correr el bloque con ese archivo en `F`. Si esa carga termina bien, el bloque arranca la app solo. Arrancarla a mano (`sudo -u sigev -H bash -lc 'cd /srv/sigev/app && pm2 start deploy/ecosystem.config.cjs && pm2 save'`) queda para cuando se sabe que la base está entera.

Lo que restaurar la base **no** hace:

- No borra las tablas que se crearon después del backup. Si entre el backup y ahora se aplicó una migración que crea tablas, esas tablas quedan, la lista de migraciones aplicadas vuelve a la del backup, y el próximo `migrate deploy` falla al querer crearlas de nuevo: se consulta antes de volver a desplegar.
- No vuelve atrás el código (4.2) ni los archivos subidos (abajo).

El rearmado de la base desde cero es otra cosa: es historia, y está en `docs/10` §4.2.

#### Restaurar archivos

Los archivos de `uploads` y `recibos` de cada noche están en `/var/sigev/backups/files-<fecha>.tar.gz.gpg`. Se abren en una carpeta de root, sin pisar nada:

```bash
# En el servidor, como root. Abre el archivo de un día en una carpeta de root. DIA es la fecha del backup.
( set -e -o pipefail
  DIA=AAAA-MM-DD
  F=/var/sigev/backups/files-$DIA.tar.gz.gpg
  D=/root/sigev-restaurar-$DIA
  test -s "$F" || { echo "FRENAR: no existe $F"; exit 1; }
  if [ -e "$D" ]; then echo "FRENAR: ya existe $D"; exit 1; fi
  install -d -m 700 "$D"
  gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file /root/.sigev_backup_pass "$F" | tar -xzf - -C "$D"
  find "$D" -type f | wc -l
  du -sh "$D/uploads" "$D/recibos"
)
```

**Esa carpeta tiene DNIs sin cifrar.** Se usa y se borra en la misma sesión. Para volver a poner un archivo o una carpeta en su lugar, con el OK de Mariano: lo escribe `sigev` (un archivo escrito por root quedaría de root y la app no podría cambiarlo), y no pisa lo que ya existe.

```bash
# En el servidor, como root (escribe sigev). RUTA es relativa y empieza con uploads/ o recibos/.
( set -e -o pipefail
  DIA=AAAA-MM-DD
  RUTA=uploads/PEGAR_RUTA
  D=/root/sigev-restaurar-$DIA
  case "$RUTA" in *..*) echo "FRENAR: RUTA no puede tener .."; exit 1 ;; esac
  case "$RUTA" in uploads/?*|recibos/?*) ;; *) echo "FRENAR: RUTA tiene que empezar con uploads/ o recibos/"; exit 1 ;; esac
  test -e "$D/$RUTA" || { echo "FRENAR: no existe $D/$RUTA"; exit 1; }
  tar -C "$D" -cf - "$RUTA" | sudo -u sigev tar -C /var/sigev --skip-old-files -xf -
  sudo -u sigev ls -ld "/var/sigev/$RUTA"
)
```

Al terminar:

```bash
# En el servidor, como root. Borra la carpeta con los archivos sin cifrar.
( set -e
  DIA=AAAA-MM-DD
  D=/root/sigev-restaurar-$DIA
  case "$D" in /root/sigev-restaurar-20[0-9][0-9]-[01][0-9]-[0-3][0-9]) ;; *) echo "FRENAR: DIA tiene que ser una fecha AAAA-MM-DD"; exit 1 ;; esac
  rm -rf "$D"
  if [ -e "$D" ]; then echo "FRENAR: sigue existiendo $D"; else echo "ya no existe $D"; fi
)
```

Si lo que falta es el propio servidor, los mismos cuatro archivos de cada día están en Drive:

```bash
# En el servidor, como root. Baja de Drive los archivos de un día a una carpeta de root.
( set -e
  DIA=AAAA-MM-DD
  D=/root/sigev-de-drive-$DIA
  case "$DIA" in 20[0-9][0-9]-[01][0-9]-[0-3][0-9]) ;; *) echo "FRENAR: DIA tiene que ser una fecha AAAA-MM-DD"; exit 1 ;; esac
  if [ -e "$D" ]; then echo "FRENAR: ya existe $D"; exit 1; fi
  install -d -m 700 "$D"
  rclone copy gdrive:sigev-backups "$D" --include "*-$DIA*.gpg"
  ls -l "$D"
)
```

Sin el archivo de la clave (`/root/.sigev_backup_pass`) los backups no se pueden abrir: Mariano la guarda también en su gestor de contraseñas.

### 4.9 Nginx propio

SIGeV tiene un solo archivo: `/etc/nginx/sites-available/vecinalciudadela.ar`, copia de `deploy/nginx/vecinalciudadela.ar.conf`. Nunca se toca el de otro sitio ni `nginx.conf`, y nunca se usa `certbot --nginx`. Una recarga de Nginx es para todos los sitios del servidor: por eso cada paso comprueba antes. Las condiciones para que este cambio salga sin esperar a Mariano están en `docs/proceso-de-trabajo.md`.

Primero, una copia de toda la configuración y las comprobaciones previas. La copia se crea legible solo por root: adentro va todo `/etc/nginx`, también un archivo con un secreto de otro sistema.

```bash
# En el servidor, como root.
( set -e
  B=/root/nginx-antes-sigev-$(date +%F-%H%M%S).tgz
  ( umask 077; tar czf "$B" /etc/nginx )
  ls -l "$B"                                         # -rw------- root
  nginx -t
)
grep -RnE 'listen[^;]*443' /etc/nginx/sites-enabled/
```

`nginx -t` tiene que decir `test is successful`, y en la salida del `grep` tiene que haber líneas con `http2` de otros sitios (HTTP/2 es del puerto 443 entero, no de cada sitio).

Después se trae el archivo del último commit a una copia de root y se muestra la diferencia con el instalado:

```bash
# En el servidor, como root. El archivo de Nginx: lo trae y lo compara (no instala).
( set -e
  sudo -u sigev -H git -C /srv/sigev/app show HEAD:deploy/nginx/vecinalciudadela.ar.conf > /root/sigev-vecinalciudadela.ar.conf.tmp
  test -s /root/sigev-vecinalciudadela.ar.conf.tmp
  mv /root/sigev-vecinalciudadela.ar.conf.tmp /root/sigev-vecinalciudadela.ar.conf
  diff /etc/nginx/sites-available/vecinalciudadela.ar /root/sigev-vecinalciudadela.ar.conf || true
)
```

Si la diferencia es la esperada, se instala guardando la anterior con fecha y hora. Si `nginx -t` ya falla antes, no toca nada; si la nueva ya está instalada, no hace nada; si la nueva no pasa, vuelve sola a la anterior. No recarga.

```bash
# En el servidor, como root.
( set -e
  test -s /root/sigev-vecinalciudadela.ar.conf || { echo "FRENAR: falta /root/sigev-vecinalciudadela.ar.conf (volver a traerla)"; exit 1; }
  nginx -t || { echo "FRENAR: nginx -t ya falla antes de cambiar nada (no se tocó nada): avisar"; exit 1; }
  if cmp -s /root/sigev-vecinalciudadela.ar.conf /etc/nginx/sites-available/vecinalciudadela.ar; then echo "La nueva ya está instalada: no se hace nada. Si no se recargó, falta recargar."; exit 0; fi
  A=/root/sigev-vecinalciudadela.ar.conf.anterior-$(date +%F-%H%M%S)
  cp /etc/nginx/sites-available/vecinalciudadela.ar "$A"
  install -o root -g root -m 644 /root/sigev-vecinalciudadela.ar.conf /etc/nginx/sites-available/vecinalciudadela.ar
  if nginx -t; then
    echo "OK: la nueva pasa nginx -t. La anterior quedó en $A. Falta recargar."
  else
    install -o root -g root -m 644 "$A" /etc/nginx/sites-available/vecinalciudadela.ar
    nginx -t || echo "FRENAR YA: tampoco pasa con la anterior: avisar enseguida"
    echo "FRENAR: la nueva no pasa nginx -t y volvió la anterior ($A). No se recargó nada: avisar."
    exit 1
  fi
)
```

Si terminó en `OK`, se recarga. Antes, la guarda: lo único que cambió en `/etc/nginx` desde la última recarga tiene que ser el archivo de SIGeV. Si otra sesión dejó un cambio instalado sin recargar, esta recarga lo pondría en marcha.

```bash
# En el servidor, como root.
( set -e
  nginx -t
  W=$(ps -eo pid=,args= | awk '/nginx: worker process/ && !/shutting down/ && !/awk/ {print $1; exit}')
  T=$(ps -o lstart= -p "$W" 2>/dev/null || true)
  [ -n "$T" ] || { echo "FRENAR: la guarda de cambios sin recargar no sirvió (no encontró el trabajador de Nginx): comparar a ojo"; exit 1; }
  P=$(find /etc/nginx \( -type f -o -type l \) -newermt "$T" -print)
  printf '%s\n' "$P"
  [ "$P" = /etc/nginx/sites-available/vecinalciudadela.ar ] || { echo "FRENAR: en /etc/nginx hay otros cambios sin recargar, o falta el de SIGeV: avisar"; exit 1; }
  systemctl reload nginx
)
```

La comparación a ojo, si la guarda no sirve: la hora de la última recarga se mira en `journalctl -u nginx -n 20 --no-pager`, y se corre `find /etc/nginx \( -type f -o -type l \) -newermt '<fecha y hora de la última recarga>' -print`, que tiene que listar solo el archivo de SIGeV. Recién entonces, `nginx -t && systemctl reload nginx`. Lo que la guarda no ve: un enlace quitado de `sites-enabled` sin recargar (no deja ningún archivo más nuevo).

Después se comprueba, y se saca la foto de después: los demás sitios tienen que responder igual que en la de antes.

```bash
# En el servidor, como root. Solo lee.
curl -sk -o /dev/null -m 10 -w 'raíz %{http_code}\n' --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/                                   # 200
curl -sk -o /dev/null -m 10 -w 'cron por Nginx %{http_code}\n' -X POST --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/api/cron/accrual   # 404
curl -sk -o /dev/null -m 10 -w 'webhook %{http_code}\n' -X POST --resolve vecinalciudadela.ar:443:127.0.0.1 https://vecinalciudadela.ar/api/webhooks/mp          # 400: sin topic= no se audita ni se escribe nada
```

Vuelta atrás después de recargar (`ls -t /root/sigev-vecinalciudadela.ar.conf.anterior-*` las lista, la más nueva primero):

```bash
# En el servidor, como root. Vuelve a la anterior más nueva.
( set -e
  A=$(ls -t /root/sigev-vecinalciudadela.ar.conf.anterior-* | head -n 1)
  test -s "$A" || { echo "FRENAR: no hay una anterior guardada"; exit 1; }
  W=$(ps -eo pid=,args= | awk '/nginx: worker process/ && !/shutting down/ && !/awk/ {print $1; exit}')
  T=$(ps -o lstart= -p "$W" 2>/dev/null || true)
  [ -n "$T" ] || { echo "FRENAR: la guarda de cambios sin recargar no sirvió (no encontró el trabajador de Nginx): comparar a ojo, como arriba (no se tocó nada)"; exit 1; }
  P=$(find /etc/nginx \( -type f -o -type l \) -newermt "$T" -print)
  [ -z "$P" ] || [ "$P" = /etc/nginx/sites-available/vecinalciudadela.ar ] || { echo "FRENAR: en /etc/nginx hay cambios de otros sin recargar (no se tocó nada): avisar"; printf '%s\n' "$P"; exit 1; }
  D=$(mktemp /root/sigev-vecinalciudadela.ar.conf.deshacer-XXXXXX)
  cp /etc/nginx/sites-available/vecinalciudadela.ar "$D"
  install -o root -g root -m 644 "$A" /etc/nginx/sites-available/vecinalciudadela.ar
  if nginx -t; then
    systemctl reload nginx
    rm -f "$D"
    echo "Volvió $A"
  else
    install -o root -g root -m 644 "$D" /etc/nginx/sites-available/vecinalciudadela.ar
    rm -f "$D"
    echo "FRENAR: la anterior ($A) no pasa nginx -t. Quedó instalada la que estaba y no se recargó nada: avisar."
    exit 1
  fi
)
```

Las copias `/root/nginx-antes-sigev-*.tgz` guardan todo `/etc/nginx`: sirven para comparar o para recuperar un archivo puntual, nunca para restaurar todo `/etc/nginx` (pisaría los cambios que otros sitios hayan hecho después). Se borran cuando ya no hacen falta.

### 4.10 Correr un script del repo

Siempre como `sigev` y desde la carpeta de la app; **root nunca los corre** (regla de 1.2). Los scripts leen el `.env` y escriben desde esa carpeta (por ejemplo `padron-import-report.txt`, o en `UPLOADS_DIR`).

```bash
# En el servidor, como root (corre como sigev, desde la carpeta de la app). NOMBRE es el archivo de scripts/, sin la extensión.
( set -e
  NOMBRE=PEGAR_NOMBRE
  sudo -u sigev -H test -f "/srv/sigev/app/scripts/$NOMBRE.ts" || { echo "FRENAR: no existe scripts/$NOMBRE.ts en el servidor"; exit 1; }
  sudo -u sigev -H env NOMBRE="$NOMBRE" bash -lc 'cd /srv/sigev/app && npx tsx "scripts/$NOMBRE.ts"'
)
```

Un script que escribe en la base va **con el OK de Mariano** y lleva antes el backup previo (`/etc/sigev/backup-predeploy.sh`). Si la salida nombra socios, se lee en el servidor: al chat van cantidades, estados e ids.

El que sigue pendiente desde el Módulo 6 es `scripts/fix-withdrawal-reasons.ts` (manual T3, §10.6). Primero en seco, que no cambia nada:

```bash
# En el servidor, como root (corre como sigev). En seco: informa y no cambia nada.
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/fix-withdrawal-reasons.ts'
```

Con el informe leído y el OK de Mariano, se aplica:

```bash
# En el servidor, como root. Backup previo, y después aplica (corre como sigev).
( set -e
  /etc/sigev/backup-predeploy.sh
  sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/fix-withdrawal-reasons.ts --apply'
)
```

Las consultas a la base se hacen como root, con `mysql sigev -e '...'`: el usuario `sigev` del sistema no entra a `mysql` sin contraseña. Solo lecturas: en la base de producción no se escribe a mano. El estado de las migraciones se mira como `sigev`:

```bash
# En el servidor, como root (corre como sigev). Solo lee.
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx prisma migrate status'
```

### 4.11 Lo que nunca se hace

- **PM2**: `pm2 kill`, `pm2 delete all`, `pm2 stop all`, `pm2 update`, `pm2 unstartup` sin `-u sigev`, ni ningún `pm2` como root que cambie algo. El PM2 de root es de CB Infra, Hydro y sir. `pm2 env` y `pm2 jlist` crudo muestran secretos.
- **Más de una instancia** de la app, o `instances` distinto de 1.
- **Root ejecutando o abriendo archivos de `/srv/sigev`**, o compilando ahí.
- **Copiar un `.next`** compilado en otra máquina.
- **Nginx**: reiniciarlo (`systemctl restart nginx`; se recarga con `systemctl reload nginx`), recargar sin `nginx -t` OK, tocar el archivo de otro sitio, `certbot --nginx`.
- **La base**: `prisma db push`; escribir a mano en producción; un `DELETE` o un `UPDATE` con un dato a completar adentro de un bloque copiable; restaurar un backup sin haber comprobado cuál es.
- **Un backup sin verificar**: un `.gpg` que no descifra, o cuyo volcado no termina en `-- Dump completed`, no es un backup.
- **Dos backups nocturnos a la vez**, o uno a mano entre las 03:00 y las 05:00.
- **Docker**: `docker system prune`, `docker volume prune` (son de otros sistemas). El usuario `sigev` nunca entra al grupo `docker`.
- **Secretos en pantalla**: `cat` del `.env`, de `/srv/sigev/.cron-header` o de `/root/.sigev_backup_pass`.
- **Probar un cobro en producción.**
- **Tocar lo ajeno**: el crontab de root (salvo su única línea, con OK de Mariano), `/root/.config/rclone`, ufw, SSH, las bases `cbinfra` y `sir_database`, reiniciar el servidor.
````

- [ ] **Paso 5: Armar el runbook**

Desde la carpeta de trabajo, con `R` apuntando a la carpeta `runbook/` del scratchpad:

```bash
R="PEGAR_LA_RUTA_DEL_SCRATCHPAD/runbook"
node "$R/generar-seccion-mudanza.mjs" docs/superpowers/specs/2026-11-27-mudanza-sigev-design.md > "$R/seccion-3.md"
mkdir -p docs/infra
{ cat "$R/parte-1.md"; echo; cat "$R/parte-3-intro.md"; echo; cat "$R/seccion-3.md"; echo; cat "$R/parte-4.md"; } > docs/infra/runbook.md
grep -n '^## ' docs/infra/runbook.md
grep -c '^```bash' docs/infra/runbook.md
```

Esperado: cuatro títulos (`## 1. Reglas y dónde queda cada cosa`, `## 2. Foto del estado`, `## 3. La mudanza`, `## 4. Operación`) y `106` bloques de comandos. Si `R` quedó sin reemplazar, `node` falla con "Cannot find module": no se cambió nada.

- [ ] **Paso 6: Comprobar que ningún bloque de la mudanza cambió**

```bash
node -e '
const fs = require("fs");
const bloques = (t) => [...t.replace(/\r\n/g, "\n").matchAll(/^```bash\n([\s\S]*?)^```/gm)].map((m) => m[1]);
const spec = fs.readFileSync("docs/superpowers/specs/2026-11-27-mudanza-sigev-design.md", "utf8").replace(/\r\n/g, "\n");
const s = spec.slice(spec.indexOf("### 6.0 "), spec.indexOf("## 9. "));
const r = fs.readFileSync("docs/infra/runbook.md", "utf8").replace(/\r\n/g, "\n");
const m = r.slice(r.indexOf("\n## 3. "), r.indexOf("\n## 4. "));
const a = bloques(s), b = bloques(m);
console.log(a.length, b.length, JSON.stringify(a) === JSON.stringify(b) ? "IGUALES" : "DISTINTOS");
'
```

Esperado: `58 58 IGUALES`.

- [ ] **Paso 7: Correr y ver pasar**

```bash
git add docs/infra/runbook.md tests/deploy-files.test.ts
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 6
```

Esperado: en Windows `Tests  70 passed | 2 skipped (72)`. Tarda alrededor de un minuto: varias pruebas corren bash muchas veces.

- [ ] **Paso 8: Mutación (seis)**

1. En `docs/infra/runbook.md`, sección 4.4, cambiar la línea `sudo -u sigev -H bash -lc 'pm2 flush sigev'` por `pm2 restart sigev` y correr `npx vitest run tests/deploy-files.test.ts -t "todo pm2 que cambia algo"`. Esperado: `1 failed`. Repetir cambiándola por `pm2 resurrect` (un verbo que la lista de la spec no nombra): también `1 failed`. Restaurar.
2. En "Restaurar la base" (sección 4.8), en el bloque que restaura, mover la línea `  cp -- "$F" "$R"` abajo de `  /etc/sigev/backup-predeploy.sh` y correr `npx vitest run tests/deploy-files.test.ts -t "los comandos nombran"`. Esperado: `1 failed` (la copia va antes del backup previo, que puede borrar el elegido). Repetir cambiando `"$R" | gunzip | mysql sigev` por `"$F" | gunzip | mysql sigev`: también `1 failed`. Restaurar.
3. En el script del corte (sección 3, B1 a B4), borrar la línea `if [ "$(date +%d)" = 01 ]; then frenar "hoy es día 1"; fi` y correr `npx vitest run tests/deploy-files.test.ts -t "frena sin tocar nada"`. Esperado: `1 failed`. Restaurar con `git checkout -- docs/infra/runbook.md` y comprobar que todo vuelve a verde.
4. En el bloque de desplegar de 4.1, borrar la línea del día 1 (`if [ "$(date +%d)" = 01 ]; then echo "FRENAR: hoy es día 1: no se despliega (no se cambió nada)"; exit 1; fi`) y correr `npx vitest run tests/deploy-files.test.ts -t "frenan antes de cambiar nada"`. Esperado: `1 failed`. Repetir, de a una, con cada una de las otras guardas que esa prueba cuida: en 4.1, `-lt 30` cambiado por `-lt 3`, y sin la línea de `main` o sin la del despliegue en curso; en los dos bloques de 4.2, sin la del despliegue en curso, y en el de volver a la versión normal, sin la del día 1 o con `-lt 3`; en "Restaurar la base", sin la del despliegue en curso o sin la del backup corriendo. Cada una: `1 failed`. Restaurar.
5. Los huecos que cerró la revisión de esta tarea, con `-t "runbook.md"`, cada uno `1 failed` en una sola prueba: una línea `sudo -u sigev -H /srv/sigev/app/deploy/scripts/deploy.sh` (sin `bash` ni `nohup`) en el bloque de `--apply` de 4.10 ("lo que no se puede cortar a la mitad"); en 4.6, `sudo -u sigev -H grep '^CRON_SECRET=' /srv/sigev/app/.env`, el mismo con `grep -o 'CRON_SECRET=.*'` o `sudo -u sigev -H sed -n 's/^CRON_SECRET=//p' /srv/sigev/app/.env` ("ningún bloque trae lo prohibido"); y un `systemctl reload nginx` antes de cualquier `nginx -t` en la vuelta atrás de 4.9 (la misma). Y en `deploy/`, con el archivo entero de pruebas: la carpeta por defecto del backup previo, la de trabajo del nocturno, el `cwd` del ecosystem o el log de una tarea, cambiados de a uno: cada uno da `2 failed`, la prueba de su archivo (que ya lo fijaba) y "los comandos nombran…". Restaurar cada archivo byte a byte.
6. Las dos pruebas que sumó la revisión de toda la rama (Tarea 12), con `-t "runbook.md"`: en la guarda de C2, `"sigev stopped"` cambiado por `"sigev online"`; en E3, sin la línea que frena si el crontab de root cambió desde la copia de E2; y en el bloque que recarga de 4.9, sin la línea `[ "$P" = /etc/nginx/sites-available/vecinalciudadela.ar ] || …`. Hechas en el runbook y en la spec a la vez (para que los bloques sigan iguales), las dos primeras dan `1 failed`, en "C2 solo toca el PM2 de root…"; hechas solo en el runbook, `2 failed`, esa y "los bloques de la mudanza son los aprobados…". La de 4.9 (sección 4, que no está en la spec): `1 failed`, en "C2 solo toca…". Y un solo carácter cambiado en un bloque de la sección 3 del runbook (por ejemplo, el comentario `# 600 root` de E2): `1 failed`, en "los bloques de la mudanza son los aprobados…". Y las tres que endureció la segunda pasada de esa revisión, cada una `1 failed` (con las pruebas de antes, las tres pasaban): en C2, `|| R=$?` cambiado por `|| true`, en el runbook y en la spec a la vez ("C2 solo toca…"); un carácter del bloque de la fase D (`Log:` por `log:`), en el runbook y en la spec a la vez, para que deje de ser el de 4.1 ("desplegar, volver atrás y restaurar la base frenan…"); y en la vuelta atrás de 4.9, sin `[ -z "$P" ] ||` ("C2 solo toca…"). Restaurar cada archivo byte a byte.

- [ ] **Paso 9: Revisión con Opus (Extra) y correcciones**

Subagente (`model: "opus"`, `effort: "xhigh"`) con la spec §5.1 (`docs/infra/runbook.md`: secciones y reglas), §4.1 y §6, `C:\git\vps-contabo\VPS.md`, las secciones 4 y 6 del runbook de drmartin (`C:\git\drmartin\docs\infra\runbook.md`) como modelo, y el runbook nuevo. Que revise la **sección 4 bloque por bloque** (la 3 es la spec, ya revisada): que cada bloque diga dónde se corre; que ninguno haga algo de la lista "Lo que nunca se hace" de `VPS.md`; que los que cambian algo frenen en el primer error y no se puedan pegar a medias; que lo que es de root y lo que es de `sigev` esté bien repartido (regla de 1.2); que los bloques que borran o reemplazan (restaurar la base, restaurar archivos, instalar el crontab) comprueben antes lo que tienen que comprobar; y que la tabla de 1.1 sea la de la spec §4.1.

- [ ] **Paso 10: Commit y push**

```bash
git commit -m "docs(infra): server runbook for SIGeV: rules, the move to the sigev user phase by phase, and day-to-day operation, with tests that run its cut-over script"
git push
```

---

## Cómo se leen las ediciones de las Tareas 8, 9 y 10

Las tres tareas de documentación traen, archivo por archivo, cada edición con esta forma:

- **Líneas N a M**, y qué parte del documento es.
- Un bloque `desde:` / `hasta:` (o `hoy:` si es una sola línea) con el principio de la primera y de la última línea que se reemplazan, tal como están hoy. Sirve para ubicarlas sin contar.
- **Queda así:** el texto nuevo, entero, que reemplaza a esas líneas. O "Se borra".
- Los "cambios dentro de una línea" dicen el tramo que cambia (`de:` / `a:`); el resto de la línea queda igual.

Reglas:

1. Los números de línea son los del archivo en el commit `2fddbac`, que es el `main` sobre el que se escribió el plan. Si el Paso 0.2 mostró que el archivo cambió, manda el texto de `desde`, `hasta` y `hoy`, no el número.
2. **Las ediciones de cada archivo se aplican de abajo hacia arriba** (de la última a la primera): así los números de las de arriba no se corren.
3. No se cambia nada que no esté en la lista. Si al leer el documento aparece otra mención vieja que la lista no trae, se anota en `progress.md` y se resuelve en la revisión de la tarea, no por cuenta propia.
4. El texto nuevo se pega tal cual, con sus líneas en blanco. **También las del principio y las del final del bloque**: en trece ediciones (las notas "Histórico" de `docs/03`, `docs/08` y `docs/09`, la nota de `docs/10` §4.2 y un párrafo de R2) el texto nuevo empieza y termina con una línea en blanco, y cada una lo dice arriba de su bloque. Sin la del final, la nota queda pegada a lo que sigue: en Markdown eso mete el párrafo siguiente adentro de la nota y rompe la tabla que venga después.

---

## Task 8: `docs/10` y `docs/11`

**Modelo:** Sonnet, esfuerzo Extra. Revisión: Opus, Extra.

**Files:**
- Modify: `docs/10-runbook-dominio-produccion.md` (31 ediciones de rango y 2 cambios dentro de una línea)
- Modify: `docs/11-preparacion-mp-sandbox-turnstile.md` (7 ediciones; la Parte H se reescribe entera)
- Modify: `tests/deploy-files.test.ts` (una sección al final)

Criterio (spec §9): los comandos operativos viven en un solo lugar, `docs/infra/runbook.md`. Estos dos documentos conservan la historia y las explicaciones, y remiten al runbook, sin bloques viejos que alguien pueda copiar y pegar.

- [ ] **Paso 1: Agregar las pruebas al final de `tests/deploy-files.test.ts`**

````ts
// ───────────────────────────── docs/10 y docs/11 ─────────────────────────────

describe("docs/10 y docs/11: los comandos viejos no quedan para copiar", () => {
  /** Lo que se puede copiar y pegar de un documento: los bloques con cerco (también dentro de una cita) y las líneas con sangría de código. */
  const copiable = (texto: string) => {
    const cerco = /^(?:> ?)* *```[^\n]*\n([\s\S]*?)^(?:> ?)* *```/gm;
    const cercados = [...texto.matchAll(cerco)].map((m) => m[1]);
    const sangrados = texto
      .replace(cerco, "")
      .split("\n")
      .filter((linea) => /^ {4}\S/.test(linea));
    return [...cercados, ...sangrados].join("\n");
  };

  it.each(["docs/10-runbook-dominio-produccion.md", "docs/11-preparacion-mp-sandbox-turnstile.md"])("%s", (documento) => {
    const texto = leer(documento);
    const pegable = copiable(texto);

    // La línea vieja de despliegue, en cualquiera de sus formas.
    expect(pegable).not.toMatch(/pm2 restart sigev|git pull --ff-only && npm ci|bash deploy\.sh/);
    // La carpeta vieja, el secreto en la línea de comandos y las tareas llamadas por internet.
    expect(pegable).not.toContain("/root/dev/ciudadela");
    expect(pegable).not.toMatch(/Bearer \$\(cat|\/root\/\.sigev-cron-secret|https:\/\/vecinalciudadela\.ar\/api\/cron\b/);
    expect(pegable).not.toMatch(/\/var\/log\/sigev-cron\.log|scripts\/backup\.sh|crontab -e/);
    // Todo pm2 que queda para copiar corre como sigev: adentro de las comillas del sudo.
    for (const linea of pegable.split("\n").filter((una) => /\bpm2\s+\w/.test(una))) {
      expect(linea.replace(/sudo -u sigev -H bash -lc '[^']*'/g, ""), linea.trim()).not.toMatch(/\bpm2\s+\w/);
    }
    // Lo que toca la carpeta de la app o corre npm/npx, también como sigev.
    for (const linea of pegable.split("\n").filter((una) => /\/srv\/sigev\/app|\bnpx\s|\bnpm\s/.test(una))) {
      expect(linea, linea.trim()).toMatch(/^[>\s]*sudo -u sigev -H /);
    }
    // Y dicen dónde están los comandos de hoy.
    expect(texto).toContain("docs/infra/runbook.md");
  });
});
````

- [ ] **Paso 2: Correr y ver fallar**

```bash
npx vitest run tests/deploy-files.test.ts -t "docs/10 y docs/11" 2>&1 | grep -E "×|✓|Tests "
```

Esperado: `2 failed`. Los dos documentos todavía traen la línea vieja de despliegue, `/root/dev/ciudadela` y las tareas llamadas por el dominio.

- [ ] **Paso 3: Aplicar las ediciones de `docs/10`, de abajo hacia arriba**

#### `docs/10-runbook-dominio-produccion.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 818
  de: `pm2 restart` con el `.env` mutilado sigue siendo posible.
   a: reinicio de la app con el `.env` mutilado sigue siendo posible.
línea 827
  de: > `pm2 restart` y la corrida del script,
   a: > despliegue y la corrida del script,
````

**Líneas 3 a 6.** Encabezado.

````text
desde: Procedimiento para publicar SIGeV en el dominio productivo. Los comandos del VPS
hasta: el nombre `sigev`.
````

Queda así:

````markdown
Cómo se publicó SIGeV en el dominio productivo, y lo propio de cada despliegue
que vino después. Es historia y explicación: **los comandos para operar el
servidor están en `docs/infra/runbook.md`**, y se copian de ahí.

Desde la mudanza al usuario `sigev` (`docs/infra/runbook.md`, sección 3) la app ya
no corre como root: corre como el usuario `sigev`, vive en **`/srv/sigev/app`** y
la mantiene su propio PM2 (servicio `pm2-sigev`), solo en **`127.0.0.1:3006`**. Al
servidor se entra con `ssh vps-ciudadela` (root, puerto **2222**, IP
**167.86.71.102**). Donde este documento cuenta un paso hecho como root en la
carpeta vieja (`/root/dev/ciudadela`), cuenta cómo se hizo en su momento.
````

**Líneas 122 a 204.** §2 Nginx: el texto y el bloque `nginx` entero.

````text
desde: Crear `/etc/nginx/sites-available/vecinalciudadela.ar`. Es el mismo patrón del
hasta: ```
````

Queda así:

````markdown
El archivo es `/etc/nginx/sites-available/vecinalciudadela.ar`, y su copia vive en
el repo: **`deploy/nginx/vecinalciudadela.ar.conf`**. Es el mismo patrón del server
block de staging, con el certificado propio del dominio. Tres cosas que conviene
saber antes de leerlo:

- **Manda la cabecera `X-Robots-Tag: noindex, nofollow`**, y es temporal: se quita
  el día del lanzamiento (`docs/07`). El `robots.txt` que emite la app ya bloquea
  `/admin`, `/mi` y `/api`.
- **El bloque `set_real_ip_from` es obligatorio** con el proxy naranja y va dentro
  del `server`, no es global: sin él `$remote_addr` es el borde de Cloudflare,
  todos los visitantes comparten IP y el limitador del ingreso no distingue a
  nadie.
- **`location /api/cron/` devuelve 404**: las tareas programadas llaman a la app
  desde el mismo servidor, por `127.0.0.1:3006`, y desde internet esa ruta no
  existe.

Cómo se cambia ese archivo (copia, diferencias, `nginx -t`, recarga y vuelta
atrás): `docs/infra/runbook.md`, 4.9.
````

**Línea 209.** §2: la línea «Activar:».

````text
hoy: Activar:
````

Queda así:

````markdown
Así se activó el 20/08/2026 (hoy un cambio de Nginx se hace con
`docs/infra/runbook.md`, 4.9):
````

**Línea 220.** §3: la línea «Editar `/root/dev/ciudadela/.env`:».

````text
hoy: Editar `/root/dev/ciudadela/.env`:
````

Queda así:

````markdown
El `.env` del servidor es `/srv/sigev/app/.env` (`600`, del usuario `sigev`) y lo
edita Mariano: `docs/infra/runbook.md`, 4.6. Lo que tiene que decir:
````

**Líneas 267 a 273.** §4.0: el primer párrafo y su bloque `grep`.

````text
desde: `deploy.sh` corre `npx prisma db seed` en cada despliegue. Antes de que eso pase
hasta: ```
````

Queda así:

````markdown
`deploy/scripts/deploy.sh` corre `npx prisma db seed` en cada despliegue. Antes de
que eso pasara por primera vez sobre la base con los socios reales se verificó a
mano que el `.env` del servidor no pidiera las cuentas de prueba. La comprobación
sigue valiendo y hoy está en `docs/infra/runbook.md`, 4.6: el `grep` de
`SEED_TEST_USERS` y `SEED_ALLOW_TEST_USERS`, corrido como `sigev`.
````

**Línea 282.** §4.0: una línea que nombra `deploy.sh`.

````text
hoy: `deploy.sh` corre el seed con `NODE_ENV=production`, que las prohíbe aunque el
````

Queda así:

````markdown
`deploy/scripts/deploy.sh` corre el seed con `NODE_ENV=production`, que las prohíbe aunque el
````

**Líneas 286 a 373.** §4.1 entera, hasta «Y volvé el código al commit anterior…» (se conserva la advertencia de las actividades, 375-382).

````text
desde: ### 4.1 Despliegue normal (cambios de código + migraciones)
hasta: pull te da a cuál).
````

Queda así:

````markdown
### 4.1 Despliegue normal (cambios de código + migraciones)

Es lo que se hace **siempre**. Es repetible y no destruye nada. **Los comandos
están en `docs/infra/runbook.md`**:

| Qué | Dónde |
|---|---|
| Desplegar: qué va a entrar, el backup previo, `deploy/scripts/deploy.sh` y la comprobación | runbook, 4.1 |
| Volver atrás a un commit anterior | runbook, 4.2 |
| Si `deploy.sh` falla | runbook, 4.3 |
| Restaurar la base desde un backup | runbook, 4.8 |

Lo que no cambió con la mudanza, y por qué:

- **Backup primero, siempre**, aunque la migración parezca inofensiva. Hoy lo hace
  `/etc/sigev/backup-predeploy.sh`, que además comprueba que el volcado termine en
  `-- Dump completed`. Si falla, no se despliega.
- **Restaurar**: la falla peligrosa **no** es tipear mal el nombre —un archivo que
  no existe frena el bloque— sino **elegir el backup equivocado**. Uno viejo que sí
  existe se restaura sin chistar sobre la base viva y se lleva puesto todo lo
  posterior. Por eso el procedimiento del runbook primero **lista** los candidatos,
  después comprueba el elegido, y recién al final toca la base.

Paso por paso, lo que corre `deploy/scripts/deploy.sh`:

| Paso | Por qué |
|---|---|
| `git pull --ff-only` | nunca un merge en el servidor |
| `npm ci` | **sin** `--omit=dev`: `prisma` y `tsx` son devDependencies |
| `prisma migrate deploy` | aplica lo que falte. **Nunca `db push`** |
| `db seed` | claves nuevas de `configuration`; es idempotente y no pisa lo cargado |
| borrar `.next/cache/fetch-cache` | la caché de datos sobrevive a la compilación y no tiene vencimiento |
| `npm run build` | acá se **hornean** `AUTH_URL` y `NEXT_PUBLIC_TURNSTILE_SITE_KEY` |
| `pm2 startOrReload … --update-env` | recarga la app en el PM2 de `sigev`, con el `.env` nuevo |
| verificación | `/` e `/ingresar` en 200, la guarda de las tareas, y el puerto solo en `127.0.0.1` |

Hasta la mudanza al usuario `sigev` este apartado traía el backup, la línea de
despliegue y la restauración como bloques para pegar como root en la carpeta
vieja. Quedaron en el historial:
`git show 2fddbac:docs/10-runbook-dominio-produccion.md`.
````

**Línea 398.** §4.2: una nota nueva antes de «**Antes de tipear nada**» (la línea 398 está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (ocho líneas: una en blanco, las seis de la nota y **otra en blanco al final**, que también va):

````markdown

> **Quién corre cada bloque de este apartado.** Los de `mysql` y `mysqldump` se
> corren como root, que entra a la base sin contraseña desde su consola. Los que
> empiezan con `sudo -u sigev -H` corren como el usuario de la app, desde
> `/srv/sigev/app`: root no ejecuta nada de esa carpeta (`docs/infra/runbook.md`,
> 1.2). Este procedimiento se corrió una sola vez, el 22/08/2026, cuando la app
> todavía vivía en la carpeta de root.

````

**Línea 418.** §4.2 paso 1: la línea `install -d -m 750 /var/sigev/recibos` (como root dejaría la carpeta de root).

````text
hoy: install -d -m 750 /var/sigev/recibos
````

Se borra, sin dejar nada en su lugar.

**Línea 470.** §4.2 paso 4: el comando.

````text
hoy: cd /root/dev/ciudadela && npx prisma migrate deploy
````

Queda así:

````markdown
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx prisma migrate deploy'
````

**Línea 512.** §4.2 paso 6: el comando.

````text
hoy: cd /root/dev/ciudadela && NODE_ENV=production npx prisma db seed
````

Queda así:

````markdown
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && NODE_ENV=production npx prisma db seed'
````

**Líneas 519 a 522.** §4.2 paso 7: las cuatro líneas del bloque.

````text
desde: cd /root/dev/ciudadela
hasta: npx tsx scripts/import-deuda.ts
````

Queda así:

````markdown
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/import-calles.ts'
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/import-padron.ts --prune --yes'
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/import-deuda.ts'
````

**Líneas 574 a 575.** §4.3: la regla de `instances`, y dos reglas nuevas después.

````text
desde: - **NO tocar `instances` de PM2.** El sistema asume **un solo proceso**: mutex por
hasta:   DNI, mutex por socio y rate limiters viven en memoria (`docs/03`).
````

Queda así:

````markdown
- **NO tocar `instances` de PM2** (`deploy/ecosystem.config.cjs`). El sistema asume
  **un solo proceso**: mutex por DNI, mutex por socio y rate limiters viven en
  memoria (`docs/03`).
- **PM2, siempre como `sigev`.** Todo comando de PM2 de SIGeV va con
  `sudo -u sigev -H bash -lc '...'`. Nunca `pm2` como root (el PM2 de root es de CB
  Infra, Hydro y sir), y nunca `pm2 kill`, `pm2 delete all`, `pm2 stop all` ni
  `pm2 update`. La lista completa está en `docs/infra/runbook.md`, 1.2 y 4.11.
- **Root no ejecuta nada de `/srv/sigev`, ni compila ahí.** Los scripts del repo se
  corren como `sigev` (`docs/infra/runbook.md`, 4.10).
````

**Líneas 602 a 632.** §4.4 punto 3 entero (el bloque del crontab y sus tres párrafos).

````text
desde: **3. Segunda línea del crontab** — la conciliación diaria. Sin ella no hay red si un
hasta: > había en el VPS al escribirlo.
````

Queda así:

````markdown
**3. Segunda línea del crontab** — la conciliación diaria. Sin ella no hay red si un
aviso de MP se pierde. Al desplegar la 4B se agregó al crontab de root, con el
secreto leído de un archivo de root; al desplegar la 4C las líneas pasaron a ser
seis (§4.5). **Desde la mudanza al usuario `sigev` las cinco tareas están en el
crontab de `sigev`** (`deploy/cron/sigev.crontab`): llaman a la app por
`127.0.0.1:3006` con el secreto en `/srv/sigev/.cron-header`, y el backup quedó
como única línea del crontab de root. Cómo se instala y cómo se comprueba:
`docs/infra/runbook.md`, 4.7.
````

**Líneas 643 a 649.** §4.4 punto 5: el encabezado y su bloque `curl`.

````text
desde: **5. Correr la conciliación una vez a mano** y leer el resumen:
hasta: ```
````

Queda así:

````markdown
**5. Correr la conciliación una vez a mano** y leer el resumen. Hoy se corre desde
el servidor, como `sigev`: `docs/infra/runbook.md`, 4.7 ("Correr una tarea a
mano", con `TAREA=reconcile`).
````

**Líneas 653 a 657.** §4.4 punto 5: la viñeta del 524.

````text
desde: - **Un `524` no es un fallo de la corrida.** El `--max-time 900` es del `curl`, pero
hasta:   lado del servidor**. No la relances: el resultado real queda en `cron_runs`.
````

Queda así:

````markdown
- **El `524` de Cloudflare ya no aplica.** Hasta la mudanza las tareas se llamaban
  por el dominio, y Cloudflare cortaba la conexión a los ~100 s con un 524
  **mientras la corrida seguía del lado del servidor**. Desde que se llaman por
  `127.0.0.1:3006`, el único tope es el `--max-time 900` del `curl`. Lo que pasó
  de verdad en una corrida está siempre en `cron_runs`.
````

**Líneas 695 a 709.** §4.5 punto 2: el encabezado, el bloque que escribía el `.env` y la viñeta de `BACKUP_DIR`.

````text
desde: **2. Variables de entorno**: dos, y **ninguna es obligatoria** (las dos tienen
hasta:   dice **"Sin rastro"**, que es peor porque parece un backup roto.
````

Queda así:

````markdown
**2. Variables de entorno**: dos. Se agregaron al `.env` del servidor antes del
build, con estos valores: `BACKUP_DIR=/var/sigev/backups` y `MAIL_BATCH_CAP=50`.
Hoy el `.env` lo edita Mariano (`docs/infra/runbook.md`, 4.6).

- **`BACKUP_DIR`** tiene que ser **la misma carpeta que escribe el backup nocturno**
  (`deploy/backup/sigev-backup.sh`, que en el servidor corre desde su copia
  `/etc/sigev/backup.sh`; su carpeta de trabajo es `/var/sigev/backups`), porque lo
  que la pantalla lee es el sello `LAST_OK` que ese script deja ahí. Si no está,
  `/admin/salud` dice **"Sin configurar"**; si apunta a otra carpeta, dice **"Sin
  rastro"**, que es peor porque parece un backup roto. Desde la mudanza
  `deploy/scripts/deploy.sh` la exige: frena antes de cambiar nada si falta o si
  `sigev` no puede leer esa carpeta.
````

**Líneas 717 a 721.** §4.5 punto 3: el encabezado y la línea vieja de despliegue.

````text
desde: **3. El deploy**, que es el de 4.1 sin nada agregado (backup previo primero):
hasta: ```
````

Queda así:

````markdown
**3. El deploy**, que es el de 4.1 sin nada agregado (backup previo primero).
````

**Líneas 746 a 748.** §4.5 punto 6.

````text
desde: **6. Las líneas del crontab** — el bloque idempotente de `docs/11` Parte H, "El
hasta: 04:00, `applications` 08:05, `accrual` 00:30, `digest` 07:30 y `reminder` 10:00.
````

Queda así:

````markdown
**6. Las líneas del crontab.** Al desplegar la 4C quedaron **seis** en el crontab
de root: `reconcile` 03:17, backup 04:00, `applications` 08:05, `accrual` 00:30,
`digest` 07:30 y `reminder` 10:00. Desde la mudanza son cinco en el crontab de
`sigev` y la del backup en el de root (`docs/infra/runbook.md`, 4.7 y 4.8).
````

**Líneas 750 a 759.** §4.5 punto 7: el encabezado y su bloque `curl`.

````text
desde: **7. Prueba en seco de los tres endpoints nuevos**, sin esperar al horario:
hasta: ```
````

Queda así:

````markdown
**7. Prueba en seco de los tres endpoints nuevos**, sin esperar al horario. Se
hizo con un `curl` a cada uno. La forma de hoy está en `docs/infra/runbook.md`,
4.7: la sonda que prueba el secreto sin correr nada, y "Correr una tarea a mano"
para `digest`.
````

**Líneas 777 a 788.** §4.5 punto 8 entero.

````text
desde: **8. La verificación que cierra la fecha dura.** El 01/10/2026, después de las
hasta: **volver a correr sin duplicar nada**.
````

Queda así:

````markdown
**8. La verificación que cerró la fecha dura.** El 01/10/2026, después de las
00:30, el devengo tenía que tener su corrida: la del día 1 **no** dice `skipped`,
dice el summary con `feesCreated`, y en `/admin/salud` el job "Devengo de cuotas"
pasa de "Nunca corrió" a su última corrida. Hoy el log del devengo es
`/srv/sigev/logs/cron-accrual.log` (`docs/infra/runbook.md`, 4.4). Si un día 1 no
corre, la escotilla está en el runbook, 4.7 ("Las dos escotillas"):
`POST /api/cron/accrual?force=1`, que se puede disparar cualquier día del mes y
**volver a correr sin duplicar nada**. Qué responde cada una: `docs/11` Parte H.
````

**Líneas 839 a 843.** §4.7 punto 2: el encabezado y la línea vieja de despliegue.

````text
desde: **2. El deploy**, que es el de 4.1 sin nada agregado (backup previo primero):
hasta: ```
````

Queda así:

````markdown
**2. El deploy**, que es el de 4.1 sin nada agregado (backup previo primero).
````

**Líneas 845 a 849.** §4.7 punto 3: el encabezado y su bloque.

````text
desde: **3. Importar el estatuto — INMEDIATAMENTE después del restart.** Una sola vez:
hasta: ```
````

Queda así:

````markdown
**3. Importar el estatuto — INMEDIATAMENTE después del deploy.** Una sola vez (se
corrió el 30/08/2026). Los scripts del repo se corren como `sigev`
(`docs/infra/runbook.md`, 4.10):

```bash
sudo -u sigev -H bash -lc 'cd /srv/sigev/app && npx tsx scripts/import-estatuto.ts'
```
````

**Líneas 894 a 896.** §4.8: tres líneas del síntoma.

````text
desde: navegador se ve un **403** contra la URL de la página. En el VPS **no aparece
hasta: aplicación.
````

Queda así:

````markdown
navegador se ve un **403** contra la URL de la página. En el servidor **no aparece
nada**: el log de la app (`docs/infra/runbook.md`, 4.4) no registra el request,
porque nunca llegó a la aplicación.
````

**Líneas 1009 a 1013.** §4.9 punto 2: el encabezado y la línea vieja de despliegue.

````text
desde: **2. El deploy**, que es el de 4.1 sin nada agregado (backup previo primero):
hasta: ```
````

Queda así:

````markdown
**2. El deploy**, que es el de 4.1 sin nada agregado (backup previo primero).
````

**Línea 1019.** §4.9 punto 3: una línea que nombra `scripts/backup.sh`.

````text
hoy:   crearla ni cambiarle permisos, y `scripts/backup.sh` ya la cubre porque respalda
````

Queda así:

````markdown
  crearla ni cambiarle permisos, y el backup nocturno (`deploy/backup/sigev-backup.sh`) ya la cubre porque respalda
````

**Línea 1078.** §4.9 punto 5: la última línea.

````text
hoy: adelantado. Un 403 sin rastro en `pm2 logs` es Cloudflare, no la app.
````

Queda así:

````markdown
adelantado. Un 403 sin rastro en el log de la app es Cloudflare, no la app.
````

**Línea 1084.** §4.10: una línea que nombra `deploy.sh`.

````text
hoy: `mp_unmatched_payments.status`). `deploy.sh` la aplica; no hay backfill ni script.
````

Queda así:

````markdown
`mp_unmatched_payments.status`). `deploy/scripts/deploy.sh` la aplica; no hay backfill ni script.
````

**Líneas 1106 a 1107.** §4.10 punto 4: las dos últimas líneas.

````text
desde:    transacción. Revisar `pm2 logs sigev --lines 50 --nostream` por
hasta:    `[treasury]` y volver a intentar desde la misma fila.
````

Queda así:

````markdown
   transacción. Revisar el log de la app (`docs/infra/runbook.md`, 4.4) por
   `[treasury]` y volver a intentar desde la misma fila.
````

**Líneas 1111 a 1112.** §4.11: las dos primeras líneas.

````text
desde: Sin migración ni variable de entorno: `git pull`, `npm run build`, `pm2 restart`
hasta: según §4.1. Antes o después, en la bandeja, **descartar** la fila de $ 94,88 del
````

Queda así:

````markdown
Sin migración ni variable de entorno: un despliegue normal (§4.1). Antes o
después, en la bandeja, **descartar** la fila de $ 94,88 del
````

**Línea 1119.** §4.11 punto 1: la primera línea.

````text
hoy: 1. Corrida manual del reconcile con el `curl` de `docs/11` Parte H → HTTP **200**,
````

Queda así:

````markdown
1. Corrida manual del reconcile (`docs/infra/runbook.md`, 4.7, "Correr una tarea a mano") → HTTP **200**,
````

- [ ] **Paso 4: Aplicar las ediciones de `docs/11`, de abajo hacia arriba**

#### `docs/11-preparacion-mp-sandbox-turnstile.md`

**Línea 215.** Parte F: la fila de `CRON_SECRET`.

````text
hoy: | `CRON_SECRET` | lo generás vos: `openssl rand -hex 32` (cualquier cadena larga y aleatoria sirve) | `.env` del VPS **y** el crontab de la Parte H — 
````

Queda así:

````markdown
| `CRON_SECRET` | lo generás vos: `openssl rand -hex 32` (cualquier cadena larga y aleatoria sirve) | `.env` del servidor (`/srv/sigev/app/.env`) **y** `/srv/sigev/.cron-header`, la cabecera que mandan las tareas — los dos tienen que decir lo mismo |
````

**Líneas 268 a 506.** Parte H entera, desde su título hasta el `---` que la separa de la Parte I.

````text
desde: ## Parte H — Crontab del VPS
hasta: ---
````

Queda así:

````markdown
## Parte H — Tareas programadas

> **Los comandos están en `docs/infra/runbook.md`, 4.7**: instalar o actualizar el
> crontab, probar el secreto, correr una tarea a mano y las dos escotillas. Esta
> parte explica qué hace cada tarea y cómo se lee lo que responde.

Desde la mudanza al usuario `sigev`, las cinco tareas de la app están en el
crontab de **`sigev`** y el backup es la única línea del crontab de **root**. La
fuente de las cinco es `deploy/cron/sigev.crontab`: una prueba controla sus horas
y que cada ruta exista.

| Hora | Qué | Cadencia real | Crontab |
|---|---|---|---|
| `30 0 * * *` | `/api/cron/accrual` | todos los días, **actúa el día 1** | `sigev` |
| `17 3 * * *` | `/api/cron/reconcile` | todos los días, actúa todos los días | `sigev` |
| `0 4 * * *` | `/etc/sigev/backup.sh` | todos los días (**no** es un endpoint) | root |
| `30 7 * * *` | `/api/cron/digest` | todos los días, **sin novedades no envía** | `sigev` |
| `5 8 * * *` | `/api/cron/applications` | todos los días, actúa todos los días | `sigev` |
| `0 10 * * *` | `/api/cron/reminder` | todos los días, **actúa el último día del mes** | `sigev` |

Cada tarea llama a la app **desde el mismo servidor**, por `http://127.0.0.1:3006`,
y manda el secreto leyendo la cabecera entera de `/srv/sigev/.cron-header` (`600`,
de `sigev`): así el secreto no queda escrito en la línea de comandos, donde
cualquier usuario del servidor lo vería con `ps`. Desde internet `/api/cron/` no
existe: Nginx contesta 404. Cada corrida deja en su log
(`/srv/sigev/logs/cron-<tarea>.log`) dos líneas: la fecha, y la respuesta con su
código entre corchetes.

El secreto es `CRON_SECRET` del `.env` del servidor, y la cabecera tiene que decir
lo mismo. Sin crontab las tareas **no corren solas**: las solicitudes abandonadas
se quedan vivas para siempre, el débito de una que nadie completó nunca se cancela,
y un aviso perdido de Mercado Pago no lo repara nada.

El backup de las 04:00 **no** es un endpoint: es el script de shell que deja el
sello `LAST_OK` que `/admin/salud` lee, y lo corre root porque vuelca también las
bases de CB Infra y de sir (`docs/infra/runbook.md`, 4.8). Si nunca corrió, el
panel dice **"Sin rastro"** —que es distinto de "Atrasado"—.

### Qué hace cada una

- **`applications`** (Módulo 3) manda el recordatorio de pago a las solicitudes
  creadas hace 3 días o más, y expira las creadas hace 7 días o más (el corte va
  por fecha de creación, no por última actividad), cancelando la suscripción en MP.
  Cada corrida deja `{"reminded":N,"expired":N,"errors":N}`.
- **`reconcile`** (fase 4B) es **la red de contención de la plata**: recupera los
  pagos y los débitos cuyo webhook no llegó, sincroniza el estado de las
  suscripciones contra MP y avisa de divergencias de monto. Cada corrida escribe
  una fila en `cron_runs` con el resumen completo (`paymentsRecovered`,
  `debitsRecovered`, `subscriptionsSynced`, `amountDivergent`, `errors`…), que se
  lee desde `/admin/salud`.
- **`accrual`**, **`reminder`** y **`digest`** (fase 4C) corren todos los días y
  **deciden adentro** si actúan:
  - `accrual` responde `{"skipped":"not_first_day"}` los días 2 a 31,
  - `reminder` responde `{"skipped":"not_last_day"}` salvo el último día del mes,
  - `digest` responde `{"skipped":"no_news"}` los días sin novedades.

Ninguna de esas tres respuestas escribe una fila en `cron_runs`, y eso es a
propósito: `/admin/salud` muestra la última corrida **efectiva**, y 29 filas vacías
por mes taparían la única que importa. **Un `skipped` en el log es una corrida
sana.**

Por eso la pantalla tampoco los mide a los cinco con la misma vara: `reconcile` y
`applications` se esperan cada 24 h, `accrual` y `reminder` **cada 31 días**, y
`digest` cada 7 (con 160 vigentes y el débito concentrado alrededor del 10, el día
sin novedades va a ser la regla, no la excepción).

### Cómo se lee una respuesta

**200 / 207 / 401 / 503 significan lo mismo en los cinco**:

- **HTTP 200** = corrida sin errores. **HTTP 207** = corrió entera pero algún paso
  falló, y los motivos están en `errors[]` del cuerpo y de `cron_runs.summary`.
  **207 no es "casi 200": es la única señal de que la red se rompió.**
- Un `401` significa que el secreto de la cabecera no coincide con `CRON_SECRET`
  del `.env`; un `503`, que la variable no está definida en el `.env` del servidor.

### Por qué `--max-time 900`, y por qué el minuto 17

> **Por qué `--max-time 900` y no el default.** La **primera** corrida de
> `applications` arrastra el backlog acumulado desde el despliegue: cada solicitud
> vencida con suscripción dispara un `cancelPreapproval` contra Mercado Pago, y van
> **en serie**. Y el paso 2 de `reconcile` recorre **una búsqueda por cada
> suscripción viva** contra la API de MP, también en serie. Quince minutos es
> holgado a propósito.
>
> Y si aun así se corta por tiempo, **eso no es un fallo**: lo que la corrida
> alcanzó a hacer quedó hecho y asentado en la auditoría, y la corrida del día
> siguiente termina el resto. No la relances a mano en bucle.

`reconcile` va de madrugada y no a las 08:05 por dos razones: es el hueco más
tranquilo y deja cinco horas de margen antes de que corra el mantenimiento de
solicitudes, que también habla con Mercado Pago. Y al minuto **17, no en punto**:
la cuota que corta el 429 `local_rate_limited` es **compartida** entre clientes de
MP (lo dice su propia FAQ), y a las horas redondas se amontonan los crons de todo
el mundo — las corridas del 24/08 y del 30/08/2026 se comieron 429 con menos de
diez llamadas. Correr a un minuto "feo" esquiva esa estampida; el reintento con
jitter de `src/lib/mp/retry.ts` es la otra mitad del mismo arreglo.

### Las dos escotillas: volver a disparar el devengo y el recordatorio

`accrual` y `reminder` **actúan un solo día del mes**. Si esa corrida se pierde —el
servidor caído, un hipo de la base—, sin escotilla el devengo recién se recuperaba
el mes siguiente y el aviso de ese mes no salía nunca. Las dos escotillas viajan
detrás del **mismo `CRON_SECRET`**: no hay barrera nueva. Los comandos están en
`docs/infra/runbook.md`, 4.7.

**Devengo** — `?force=1` saltea la guarda del día 1; `?upTo=AAAA-MM` elige hasta
qué mes devengar (opcional: sin él usa el mes vencido).

- **Qué esperar**: el summary de la corrida con `"forced":true`, y una fila nueva en
  `cron_runs` visible en `/admin/salud` (una corrida forzada **es** una corrida).
- **Volver a correrlo no duplica nada**: `feesCreated` da 0 la segunda vez.
- **`upTo` tiene rango**: piso `IMPORT_COVERAGE_FLOOR`, techo el mes vencido. Fuera
  de rango es **400 con el rango en el cuerpo**, no un 500 ni un silencio.
- Ojo con las mayúsculas: `?FORCE=1` y `?upto=` **se ignoran en silencio**.

**Recordatorio** — `?force=1` saltea la guarda del último día del mes.

- **Qué esperar**: el summary con `"forced":true`, y el **texto del correo adaptado
  por calendario**: forzado el mismo último día sale "vence mañana"; forzado
  después, **"tu cuota de septiembre venció y quedó impaga"**. El aviso sigue
  sirviendo y no le miente al vecino sobre la fecha.
- **Alcance de un mes**: el recordatorio avisa por el período que corresponde **al
  día en que se lo corre**. Si el aviso se pierde el 30/09 y se fuerza el 31/10,
  avisa **octubre** — septiembre queda irrecuperable por esta vía.
- Corrido dos veces, la dedupe corta: en la segunda corrida `sent` queda en 0 y los
  mismos socios se cuentan en `alreadyNotified`.

**`digest` no tiene escotilla**, a propósito: corre todos los días y su ventana es
el día civil anterior, así que "forzarlo" sería volver a mandar el resumen de ayer.

En los dos, `?force=` sólo acepta `1` o `true`; cualquier otro valor es un **400**,
y la validación corre **antes** de tocar la base y antes de abrir el `CronRun`. De
ahí sale la sonda del runbook: `?force=no` con la cabecera responde 400 si el
secreto es el correcto y 401 si no, sin correr nada, ningún día.

### Cómo era antes de la mudanza

Hasta la mudanza al usuario `sigev`, las seis líneas estaban en el crontab de
root. Las cinco tareas llamaban a la app por el dominio, con el secreto leído de
un archivo de root en la misma línea de comandos, y todas escribían en un solo
log, sin fecha ni salto de línea. Dos consecuencias de entonces que ya no valen:

- **El 524 de Cloudflare.** El dominio está detrás de Cloudflare, que corta la
  conexión al origen a los ~100 s y devuelve **524** mientras la corrida sigue del
  lado del servidor. Un 524 en el log no significaba que no hubiera corrido. Por
  `127.0.0.1` las tareas ya no pasan por Cloudflare.
- **Dispararlas desde la PC.** Con `/api/cron/` cerrado en Nginx, una tarea solo
  se puede disparar desde el servidor.

El texto anterior de esta parte, con sus bloques, está en el historial:
`git show 2fddbac:docs/11-preparacion-mp-sandbox-turnstile.md`.

---
````

**Líneas 589 a 591.** Parte I §7: la línea en blanco, el inicio del bloque y su primera línea (`cd /root/dev/ciudadela`).

````text
desde: (línea en blanco)
hasta: cd /root/dev/ciudadela
````

Queda así:

````markdown

En local se corre desde la carpeta del proyecto. En el servidor se corre como el
usuario `sigev` y desde la carpeta de la app (root no abre el `.env` de
`/srv/sigev`): primero `sudo -u sigev -H bash -l`, después `cd /srv/sigev/app`, y
recién entonces se pega el bloque.

```bash
````

**Línea 669.** Parte I §8: la línea «Cómo se diagnostica».

````text
hoy: **Cómo se diagnostica** (dos minutos, y evita perder un día):
````

Queda así:

````markdown
**Cómo se diagnostica** (dos minutos, y evita perder un día). Los dos comandos se
corren como root: el log de accesos de Nginx y `mysql` sin contraseña son suyos.
````

**Líneas 706 a 707.** Parte I §9: las dos líneas del bloque.

````text
desde: pm2 flush sigev   # el log de PM2 NO se vacía al reiniciar: sin esto se mezcla lo viejo
hasta: pm2 logs sigev --lines 30 --nostream --raw | grep -i "mp:" | tail -3
````

Queda así:

````markdown
sudo -u sigev -H bash -lc 'pm2 flush sigev'   # el log de PM2 NO se vacía al reiniciar: sin esto se mezcla lo viejo
sudo -u sigev -H bash -lc 'pm2 logs sigev --lines 30 --nostream --raw' | grep -i "mp:" | tail -3
````

**Línea 1007.** Parte J.7: la línea «Para inspeccionar a mano…».

````text
hoy: Para inspeccionar a mano, desde la carpeta de la app en el VPS (no hay `jq`):
````

Queda así:

````markdown
Para inspeccionar a mano, en el servidor, como el usuario `sigev` y desde la carpeta de la app (`sudo -u sigev -H bash -l` y `cd /srv/sigev/app`; no hay `jq`):
````

**Línea 1040.** Parte J.8: la línea «Cómo mirarlo».

````text
hoy: - Cómo mirarlo (ruta por defecto de Nginx; ajustar si el server block usa otra):
````

Queda así:

````markdown
- Cómo mirarlo, como root (ruta por defecto de Nginx; ajustar si el server block usa otra):
````

- [ ] **Paso 5: Correr y ver pasar**

```bash
git add docs/10-runbook-dominio-produccion.md docs/11-preparacion-mp-sandbox-turnstile.md tests/deploy-files.test.ts
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 6
grep -c "" docs/10-runbook-dominio-produccion.md docs/11-preparacion-mp-sandbox-turnstile.md
```

Esperado: en Windows `Tests  72 passed | 2 skipped (74)`. Si `main` no se movió, los documentos quedan en 1005 y 965 líneas (medido en la revisión del plan, aplicando estas ediciones a los archivos de `2fddbac`).

- [ ] **Paso 6: Lo que la prueba no mira**

```bash
grep -n "deploy\.sh" docs/10-runbook-dominio-produccion.md | grep -v "deploy/scripts/deploy.sh" | grep -v "backup-predeploy.sh" | grep -v "Si \`deploy.sh\` falla"
grep -n "scripts/backup\.sh\|sigev-cron\.log\|crontab de root (SSH" docs/10-runbook-dominio-produccion.md docs/11-preparacion-mp-sandbox-turnstile.md
awk '{ sub(/\r$/, "") } p && $0 != "" { print FILENAME ":" FNR ": falta la línea en blanco después de la nota" } { p = /^> todavía vivía en la carpeta de root\.$/ }' docs/10-runbook-dominio-produccion.md
```

Esperado: el primero lista solo el título de §4.0 (`### 4.0 Antes del PRIMER \`deploy.sh\` …`), que es historia y queda. El segundo no lista nada. El tercero tampoco: si lista una línea, a la nota de §4.2 le falta la línea en blanco del final y el párrafo que sigue queda adentro de la nota.

- [ ] **Paso 7: Revisión con Opus (Extra) y correcciones**

Subagente (`model: "opus"`, `effort: "xhigh"`) con la spec §9.1 y §9.2 (las dos tablas), `docs/infra/runbook.md` y `git diff --cached -- docs/10-runbook-dominio-produccion.md docs/11-preparacion-mp-sandbox-turnstile.md`. Que recorra las dos tablas de la spec fila por fila y marque cada una como hecha; que compruebe que cada remisión ("runbook, 4.7") lleva a una sección que existe y que dice eso; que no se perdió ninguna explicación que la spec pide conservar (qué significa 200, 207, 401, 503 y `skipped`; por qué el minuto 17; por qué `--max-time 900`); y que la advertencia de las actividades de `docs/10` §4.1 sigue.

- [ ] **Paso 8: Commit y push**

```bash
git commit -m "docs: docs/10 and docs/11 keep the history and point to the server runbook; no stale deploy line, old app folder or cron-by-domain left to copy"
git push
```

---

## Task 9: Manuales (`docs/manuales/`) y sus Word

**Modelo:** Sonnet, esfuerzo Extra. Revisión: Opus, Extra.

**Files:**
- Modify: `docs/manuales/tecnica/T3-instalacion-despliegue-operacion.md` (el grueso), `docs/manuales/resumen/R2-resumen-tecnico.md`, `docs/manuales/tecnica/T1-vision-y-panorama.md`, `T2-arquitectura-y-codigo.md`, `T4-modelo-de-datos.md`, `T5-tesoreria-y-mercadopago.md`, `T7-seguridad-privacidad-calidad.md`, `docs/manuales/HALLAZGOS-2026-09-11.md`
- Regenerar: los siete Word de `docs/manuales/word/` que corresponden a T1, T2, T3, T4, T5, T7 y R2

No cambia ninguna pantalla: no hay capturas que rehacer. `HALLAZGOS` no tiene Word.

- [ ] **Paso 1: Aplicar las ediciones, de abajo hacia arriba en cada archivo**

En los siete documentos con Word, además de lo que sigue, la línea 7 del encabezado (`date:`) pasa a la fecha del día en que se hace este paso, con la forma `DD/MM/AAAA`. La línea 6 (`version:`) pasa de `1.0` a `1.1`: está en la lista.

#### `docs/manuales/tecnica/T3-instalacion-despliegue-operacion.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 6
  de: version: 1.0
   a: version: 1.1
línea 180
  de: `deploy.sh` no los ejecuta.
   a: el script de despliegue no los ejecuta.
línea 726
  de: el log de PM2 ni registra el
   a: el log de la aplicación ni registra el
````

**Líneas 238 a 240.** §2: las filas de `UPLOADS_DIR`, `RECEIPTS_DIR` y `BACKUP_DIR`.

````text
desde: | `UPLOADS_DIR` | sí en producción | `/var/sigev/uploads` | Cae **en silencio** dentro del árbol del repositorio, y ahí queda fuera del backup |
hasta: | `BACKUP_DIR` | recomendada | `/var/sigev/backups` | La pantalla de salud dice "sin configurar" |
````

Queda así:

````markdown
| `UPLOADS_DIR` | sí en producción | `/var/sigev/uploads`, del usuario `sigev` | La aplicación caería **en silencio** dentro del árbol del repositorio, fuera del backup. Por eso el script de despliegue la exige y frena antes de cambiar nada |
| `RECEIPTS_DIR` | sí en producción | `/var/sigev/recibos`, del usuario `sigev` | Misma falla silenciosa, y la misma guarda del script de despliegue |
| `BACKUP_DIR` | sí en producción | `/var/sigev/backups`, de root; `sigev` solo la lee | La pantalla de salud diría "sin configurar". El script de despliegue la exige |
````

**Línea 243.** §2: la fila de `APP_DIR` (la variable ya no existe).

````text
hoy: | `APP_DIR` | opcional | por defecto `/root/dev/ciudadela` | La usa el script de despliegue |
````

Se borra, sin dejar nada en su lugar.

**Líneas 247 a 249.** §2: el final del párrafo que sigue a la tabla.

````text
desde: la clave pública del captcha. Y dos cosas **no** son variables de entorno, porque cambiarlas
hasta: `package.json`, y las claves de configuración del capítulo siguiente.
````

Queda así:

````markdown
la clave pública del captcha. Y dos cosas **no** son variables de entorno, porque cambiarlas
no puede depender de un archivo que no se versiona: el puerto y la dirección de producción,
que viven en `deploy/ecosystem.config.cjs` y en el script de arranque de `package.json`, y
las claves de configuración del capítulo siguiente.
````

**Líneas 297 a 309.** §4.1 entero.

````text
desde: ## 4.1 El servidor
hasta: agregar un proceso hay que guardar la lista.
````

Queda así:

````markdown
## 4.1 El servidor

Es un servidor compartido con otros sistemas. SIGeV corre como un usuario propio del
sistema, `sigev`, sin contraseña y sin acceso por SSH: su carpeta es `/srv/sigev`, la
aplicación está en `/srv/sigev/app` y la mantiene su propio PM2 (servicio `pm2-sigev`),
con el proceso `sigev` atendiendo solo en `127.0.0.1:3006`. MariaDB corre en el host, no
en contenedor, y es compartida. El dominio es `vecinalciudadela.ar`. Al servidor se entra
por SSH al puerto 2222 como root, y todo lo de la aplicación se corre como `sigev`: root
no ejecuta nada de `/srv/sigev`, porque lo que está ahí lo puede cambiar el usuario de la
aplicación.

El puerto y la dirección **viven en `deploy/ecosystem.config.cjs`**
(`start -p 3006 -H 127.0.0.1`) y en el script `start` de `package.json`, no en el archivo
de entorno: ninguna variable los gobierna, una prueba exige que los dos coincidan, y si
alguien cambia el puerto, Nginx pasa a proxear hacia un puerto muerto. La dirección es
`127.0.0.1` literal a propósito: Next arma con ese valor el origen al que se pide a sí
mismo la página de destino de una acción de servidor que redirige, como el ingreso.

**PM2 corre una sola instancia, y no se toca.** El proyecto asume un único proceso: los
candados por documento y los limitadores de frecuencia viven en memoria. Subir `instances`
los multiplicaría y cada réplica tendría su propio conteo. El servicio `pm2-sigev` está
habilitado en systemd, así que la aplicación levanta sola tras un reinicio del servidor.
Tiene un tope de memoria de 1 GB: si lo pasa, PM2 la reinicia.

Dónde queda cada cosa en el servidor, con su dueño y sus permisos, está en
`docs/infra/runbook.md`, sección 1.
````

**Líneas 313 a 330.** §4.2: todo salvo el título.

````text
desde: Nginx 1.18.0 —no soporta la directiva `http2 on;`, hay que usar la forma vieja en la línea
hasta: aplicaciones en producción en el mismo servidor.
````

Queda así:

````markdown
Nginx 1.18.0 —no soporta la directiva `http2 on;`, hay que usar la forma vieja en la línea
de escucha—. Tres bloques de servidor: el puerto 80 redirige a HTTPS, el subdominio `www`
redirige a la raíz, y el real proxea a `http://127.0.0.1:3006`. Cinco piezas que no son
opcionales:

- Un cuerpo máximo de 15 MB, por las portadas, los documentos y los anexos.
- La cabecera `X-Forwarded-Proto` en `https`: sin ella Auth.js cree que la petición es HTTP
  y rompe las cookies de sesión.
- Las **22 líneas de rangos de Cloudflare** con la cabecera de IP real, **dentro del bloque
  de servidor**, no globales. Sin eso la dirección remota es el borde de Cloudflare, todos
  los visitantes comparten una IP y cinco intentos fallidos de cualquiera dejan afuera al
  barrio entero. Es además la única fuente de dirección IP del proyecto: los asientos de
  auditoría la leen de `X-Real-IP`, que Nginx sobrescribe.
- Vaciar la cabecera de IP que manda el cliente antes de proxear, para que sólo valga la que
  resolvió el módulo de IP real.
- La regla que devuelve **404 a todo `/api/cron/`**: las tareas programadas llaman a la
  aplicación desde el mismo servidor, y desde internet esa ruta no existe.

El archivo vive en el repositorio, `deploy/nginx/vecinalciudadela.ar.conf`, y se instala
desde una copia de root, con `nginx -t` y **recarga, nunca reinicio**: hay otros sistemas en
producción en el mismo servidor. El procedimiento está en `docs/infra/runbook.md`, 4.9.
````

**Línea 367.** §4.5: la última línea de la primera oración.

````text
hoy: reinicio de PM2 no alcanza.
````

Queda así:

````markdown
reinicio de PM2 no alcanza, hay que volver a desplegar.
````

**Líneas 373 a 375.** §4, «Dónde está en el código».

````text
desde: `package.json` (script `start`), `deploy.sh`, `next.config.ts`, `src/lib/turnstile.ts`,
hasta: repositorio: están en `docs/10` §1 y §2.
````

Queda así:

````markdown
`package.json` (script `start`), `deploy/ecosystem.config.cjs`, `deploy/scripts/deploy.sh`,
`deploy/nginx/vecinalciudadela.ar.conf`, `next.config.ts`, `src/lib/turnstile.ts`,
`src/lib/mp/gateway.ts`, `src/lib/email/transport.ts`. Cloudflare no vive en el
repositorio: está en `docs/10` §1.
````

**Líneas 381 a 493.** §5.1 a §5.5 y su «Dónde está en el código», enteros.

````text
desde: ## 5.1 El script
hasta: diario de cada fase, está en `docs/10` §4.
````

Queda así:

````markdown
## 5.1 El script

El despliegue es basado en Git: se empuja a GitHub, se trae en el servidor, se construye y
se recarga el proceso. Lo hace `deploy/scripts/deploy.sh`, que corre como el usuario
`sigev` —se niega a correr con otro— y de a un despliegue a la vez. Los comandos para
lanzarlo están en `docs/infra/runbook.md`, 4.1: primero el backup previo, y después el
script desprendido de la sesión, con su salida en un archivo de log, para que un corte de
luz o de la conexión no lo deje a la mitad.

| Paso | Por qué |
|---|---|
| Revisar el archivo de entorno | Las tres carpetas (`UPLOADS_DIR`, `RECEIPTS_DIR` y `BACKUP_DIR`) tienen que ser rutas absolutas de carpetas que existen. Si no, frena **antes de cambiar nada** |
| `git pull --ff-only` | Nunca un merge en el servidor. Con el repositorio parado en un commit anterior, que es una vuelta atrás, no trae nada |
| `npm ci` | **A secas**, sin podar las dependencias de desarrollo: el `postinstall` genera el cliente con el CLI de Prisma y la semilla corre con `tsx`. Las dos son dependencias de desarrollo, y podarlas rompe el despliegue |
| `npx prisma migrate deploy` | Aplica lo que falte. **Nunca `db push`** |
| `NODE_ENV=production npx prisma db seed` | Crea las claves de configuración que estrena cada módulo. Va **antes** del build porque el alta pública se prerenderiza leyendo los textos legales |
| Borrar `.next/cache/fetch-cache` | La caché de datos del sitio público sobrevive a la compilación y no tiene vencimiento: se borra para que las páginas se armen leyendo la base |
| `npm run build` | Acá se hornean las dos variables del capítulo 4.5 |
| `pm2 startOrReload` y `pm2 save` | Recarga el proceso en el PM2 de `sigev` con el entorno nuevo, y lo deja registrado para el próximo reinicio del servidor |
| Verificación | Espera a que la aplicación conteste y exige: la portada y el ingreso en 200, la guarda de las tareas programadas en 401 sin secreto y en 400 con la cabecera, y el puerto escuchando solo en `127.0.0.1` |

La variable de entorno de producción se pone **sólo en la línea de la semilla**, sin
exportar: exportarla haría que el `npm ci` de arriba dejara de instalar las dependencias de
desarrollo. Es cinturón y tirantes sobre la guarda real, que es el opt-in explícito de las
cuentas de prueba.

El script termina con una línea que empieza con `Listo:` y dice el commit desplegado. Tres
cosas que conviene saber:

- Corre de principio a fin **la versión que había antes** de traer el código. Si un cambio
  trae un script de despliegue nuevo, primero se trae el código y después se despliega.
- Mientras compila, de uno a tres minutos, la aplicación vieja sigue corriendo pero ya sin
  sus archivos: el sitio puede dar errores. Se despliega en un horario tranquilo.
- Lo que cambie en `deploy/` fuera del código de la aplicación —el crontab, los scripts de
  backup, el archivo de Nginx— **no se aplica con el despliegue**: son pasos aparte del
  runbook.

## 5.2 El backup previo

**Backup primero, siempre, haya o no migración.** Lo hace `/etc/sigev/backup-predeploy.sh`,
la copia de root de `deploy/backup/sigev-backup-predeploy.sh`: vuelca sólo la base del
sistema, la comprime y la cifra con la misma clave del backup nocturno, la vuelve a abrir y
exige que la última línea del volcado empiece con `-- Dump completed`. **Si no, ese archivo
no cuenta como backup y no se sigue.** Guarda los últimos diez en
`/var/backups/sigev-predeploy/`, una carpeta de root que está fuera de la del backup
nocturno a propósito: la limpieza y la subida de cada noche recorren aquella. Y nunca pisa
un backup que ya existe: si ya hay uno de ese mismo minuto, frena antes de volcar.

Después, el despliegue normal: `migrate deploy` aplica las migraciones que falten, en
orden, en el mismo script de siempre.

## 5.3 Verificación post-despliegue

El script ya verifica lo suyo. Desde afuera, vale para cualquier despliegue (`docs/10`
§4.6):

```bash
curl -sI https://vecinalciudadela.ar | grep -i 'content-security-policy'
curl -sI https://vecinalciudadela.ar | grep -i 'strict-transport-security'
curl -s  https://vecinalciudadela.ar/robots.txt | tail -2
```

La política de seguridad de contenido tiene que llegar **entera**: la emite Next y tiene que
sobrevivir a Nginx y a Cloudflare. Si el encabezado de transporte estricto vuelve vacío,
falta prenderlo en Cloudflare. Y la última línea del archivo de robots apunta al sitemap:
**si dice otro dominio, el build se hizo con la base equivocada** y hay que rehacerlo. El
cuarto paso no es un comando: entrar a `/ingresar` desde el navegador, porque las dos claves
del captcha cierran el panel entero y la pública se hornea en el build.

Cada fase tuvo además su verificación propia, y sirven de modelo. El **Módulo 7** (§4.9)
trajo tres migraciones, la última con un relleno que **renumera** lo ya enviado, y cierra
con una consulta que comprueba que ningún reporte enviado quedó sin número. La **fase 4D**
(§4.10) trajo una migración aditiva y una verificación **por pantalla**. El arreglo de
**pagos ajenos** (§4.11) no trajo migración y se verifica con una corrida manual de la
conciliación. El patrón es siempre el mismo: qué migra, qué se mira en la base, qué se mira
en una pantalla.

## 5.4 Volver atrás

Son dos cosas distintas, y casi siempre alcanza con la primera.

**Volver atrás el código** es desplegar un commit anterior con el mismo script: se para el
repositorio del servidor en ese commit y se corre el despliegue, que en ese estado no trae
código nuevo (`docs/infra/runbook.md`, 4.2). No deshace las migraciones: si el despliegue
malo traía una, se consulta antes.

**Volver atrás la base** es restaurar un backup, y reemplaza la base entera
(`docs/infra/runbook.md`, 4.8). El riesgo real **no** es tipear mal el nombre del backup —un
archivo inexistente frena el procedimiento— sino **elegir el backup equivocado**: uno viejo
que sí existe se restaura sin chistar y se lleva puesto todo lo posterior. Por eso son tres
tiempos y no uno: **listar** los candidatos con su fecha y elegir mirando; **comprobar** que
el elegido descifra y que su última línea trae la fecha esperada; y recién ahí
**restaurarlo**, en un bloque que antes guarda el estado actual, detiene la aplicación,
carga el volcado y la vuelve a arrancar. Si la comprobación no dice lo esperado, se frena
ahí: todavía no se tocó nada.

Hay una trampa anotada al volver atrás el código: volver a un commit previo a los cuatro
espacios de actividades sólo es seguro mientras no exista ninguna actividad en los dos
espacios nuevos; con filas así en la base, el código viejo devuelve 500 en la página pública
de actividades.

## 5.5 Reglas que no se rompen

De `docs/10` §4.3 y del runbook: nunca un borrado o una actualización con un marcador de
posición dentro de un bloque copiable; nunca `prisma db push`; nunca un backup sin
verificar; no tocar `instances` de PM2; no se prueban cobros en producción; PM2 siempre como
el usuario `sigev` y nunca como root; y root no ejecuta ni compila nada de `/srv/sigev`.

> Corolario operativo, medido: tras un cambio de `next.config.ts` hay que **reiniciar el
> servidor de desarrollo antes de medir cabeceras**. Una configuración vieja en el proceso
> mostró la política global en una ruta que tiene la suya y pareció un error de código que
> no existía.

## Dónde está en el código

`deploy/scripts/deploy.sh`, `deploy/ecosystem.config.cjs`,
`deploy/backup/sigev-backup-predeploy.sh`, `prisma/migrations/`, `next.config.ts` y
`tests/deploy-files.test.ts`, que vigila esos archivos y el runbook. Los comandos están en
`docs/infra/runbook.md`; el diario de cada fase, en `docs/10` §4.
````

**Líneas 499 a 593.** §6.1 a §6.3 y su «Dónde está en el código», enteros.

````text
desde: ## 6.1 Las seis líneas del crontab
hasta: Parte H.
````

Queda así:

````markdown
## 6.1 Las cinco tareas y el backup

Las cinco tareas de la aplicación están en el crontab del usuario `sigev`, y su fuente es
`deploy/cron/sigev.crontab`. El backup es la única línea del crontab de root, porque vuelca
también las bases de otros dos sistemas del servidor.

| Hora AR | Qué | Qué hace | Cuándo saltea |
|---|---|---|---|
| 00:30 | `/api/cron/accrual` | Devenga las cuotas del mes vencido | Todos los días salvo el 1° |
| 03:17 | `/api/cron/reconcile` | Conciliación de cinco pasos con Mercado Pago | Nunca |
| 04:00 | `/etc/sigev/backup.sh` | Backup (no es un endpoint; crontab de root) | Nunca |
| 07:30 | `/api/cron/digest` | Purga de retención de reportes y resumen diario a la Comisión | Sin novedades |
| 08:05 | `/api/cron/applications` | Recordatorio de pago a los 3 días y expiración a los 7 de una solicitud de alta | Nunca |
| 10:00 | `/api/cron/reminder` | Recordatorio de vencimiento de la cuota del mes | Todos los días salvo el último del mes |

Las expresiones horarias, en el mismo orden: `30 0 * * *`, `17 3 * * *`, `0 4 * * *`,
`30 7 * * *`, `5 8 * * *` y `0 10 * * *`.

Cada corrida efectiva escribe una fila en `cron_runs` con su resumen y deja un asiento de
auditoría. El devengo y el recordatorio llevan siempre el campo de forzado en el resumen,
también en falso: si sólo apareciera al forzar, la pantalla no podría separar una corrida
automática de una fila vieja sin el campo.

Forma de cada línea del crontab de `sigev`:

```bash
17 3 * * * { date -Iseconds; curl -sS -X POST -H "Host: vecinalciudadela.ar" -H @/srv/sigev/.cron-header http://127.0.0.1:3006/api/cron/reconcile --max-time 900 -w ' ['\%'{http_code}]\n'; } >> /srv/sigev/logs/cron-reconcile.log 2>&1
```

Cuatro decisiones que se leen en esa línea:

- **Llama a la aplicación desde el mismo servidor**, por `127.0.0.1:3006`. No pasa por
  Cloudflare ni por Nginx, que desde internet contesta 404 a `/api/cron/`.
- **El secreto no está en la línea de comandos**, donde cualquier usuario del servidor lo
  vería mientras corre: `curl` lee la cabecera entera del archivo `/srv/sigev/.cron-header`,
  que sólo puede leer `sigev`.
- **Cada corrida deja dos líneas en su propio log**: la fecha, y la respuesta con su código
  entre corchetes. Sin la opción que hace fallar a `curl` ante un error, a propósito: el
  cuerpo de un 207 o de un 500 tiene que quedar escrito.
- **El signo de porcentaje va escapado y fuera de las comillas.** En un crontab, un
  porcentaje sin escapar corta el comando. Una prueba controla eso, las cinco horas y que
  cada ruta exista.

El minuto 17 y no en punto es deliberado: el rechazo por frecuencia de Mercado Pago es
cuota compartida entre clientes y a las horas redondas se amontonan las tareas de todo el
mundo. El tiempo máximo generoso también: la primera corrida de mantenimiento arrastra el
atraso y cada expiración con suscripción cancela en serie contra la API. **Un timeout no es
un fallo**: la corrida siguiente termina lo que quedó, y no hay que relanzar en bucle. El
crontab se instala entero desde el archivo del repositorio, mostrando antes la diferencia
con el instalado (`docs/infra/runbook.md`, 4.7).

## 6.2 Cómo se leen las respuestas

Los cuatro códigos significan lo mismo en los cinco endpoints: **200** es corrida sin
errores; **207** es que corrió entera pero algún paso falló, y es la **única señal** de que
la red de seguridad se rompió (no es "casi 200"); **401** es que el secreto de la cabecera
no coincide con el del archivo de entorno; **503** es que `CRON_SECRET` no está definida.

Dos reglas de lectura del log:

- **Un salteo es una corrida sana.** Las tres respuestas de salteo —no es día 1, no es el
  último día del mes, no hay novedades— **no escriben fila**, a propósito: la pantalla de
  salud muestra la última corrida **efectiva**, y 29 filas vacías por mes taparían la única
  que importa.
- **Lo que pasó de verdad está en la tabla de corridas.** Hasta la mudanza al usuario `sigev` las
  tareas se llamaban por el dominio, y Cloudflare cortaba a los ~100 segundos con un 524
  aunque la corrida siguiera en el servidor. Llamando por `127.0.0.1` ese corte ya no
  existe.

Todas las tareas abren su fila **antes** de trabajar: si el proceso muere, queda sin fecha
de fin y la pantalla la muestra como "Quedó colgada", que es distinto de haber corrido mal.
Los asientos de auditoría van **sin datos personales**.

## 6.3 Las dos escotillas y la sonda

El devengo y el recordatorio actúan un solo día del mes. Si esa corrida se pierde, sin
escotilla el devengo recién se recuperaba al mes siguiente y el aviso de ese mes no salía
nunca. Las dos viajan detrás del **mismo secreto**: no hay barrera nueva. Se disparan en el
servidor, como el usuario `sigev`, con los comandos de `docs/infra/runbook.md`, 4.7; desde
afuera ya no se puede.

Qué esperar y qué cuidar:

- **Una corrida forzada sí es una corrida**: deja fila y se ve en la pantalla de salud, y
  volver a correr el devengo no duplica nada (la segunda vez crea cero cuotas).
- El tope de mes tiene rango derivado —piso en el primer mes que la foto de deuda no cubre,
  techo en el mes vencido— y fuera de rango es un **400 con el rango en el cuerpo**, no un
  silencio ni un 500. Los parámetros se validan antes de mirar el calendario.
- Sólo se aceptan los valores `1` y `true`; cualquier otro es 400, y un parámetro mal
  escrito se ignora en silencio. La lista blanca es deliberada: leer un cero como "forzar"
  sería lo contrario de lo que escribió el operador.
- El recordatorio **adapta el texto por calendario, no por el parámetro**, y avisa por el
  período que corresponde al día en que se lo corre: perdido el aviso de septiembre y
  forzado en octubre, avisa octubre.

De esa validación sale una **sonda que no corre nada**: con un valor que la aplicación no
acepta, el devengo responde 400 si el secreto de la cabecera es el correcto y 401 si no,
cualquier día y sin tocar la base. El script de despliegue la manda al final de cada
despliegue, y así se entera si la cabecera y el archivo de entorno dejaron de coincidir.

El resumen diario **no tiene escotilla**: corre todos los días y su ventana es el día
anterior, así que forzarlo sería remandar lo mismo.

## Dónde está en el código

`src/app/api/cron/*/route.ts`, `src/lib/cron/auth.ts` (la guarda común, con comparación de
tiempo constante), `src/lib/treasury/accrual.ts`, `src/lib/treasury/reminder.ts`,
`src/lib/mp/reconcile.ts`, `src/lib/reports/retention.ts`, `deploy/cron/sigev.crontab` y
`tests/deploy-files.test.ts`. Qué responde cada tarea está en `docs/11` Parte H; los
comandos, en `docs/infra/runbook.md`, 4.7.
````

**Líneas 599 a 630.** §7.1, §7.2 y su «Dónde está en el código», enteros.

````text
desde: ## 7.1 Qué hace el script
hasta: `scripts/backup.sh`, `src/lib/admin/health-backup.ts` (el lector del sello).
````

Queda así:

````markdown
## 7.1 Qué hacen los scripts

Hay dos, y los dos los corre root desde copias propias en `/etc/sigev`: root no ejecuta
nada de la carpeta de la aplicación, que el usuario `sigev` puede modificar.

**El nocturno** (`deploy/backup/sigev-backup.sh`, instalado como `/etc/sigev/backup.sh`)
corre a las 04:00. Todo lo que crea nace legible sólo por root, e instala una trampa de
error que dice **en qué línea** se cortó —sin ella un fallo a mitad de camino sale mudo
salvo por el código de salida—. Vuelca **tres bases** (la del sistema y las de otras dos
aplicaciones del mismo servidor, que no tienen ningún otro backup) en una carpeta privada
que se borra siempre al salir, las cifra con GPG simétrico AES256 y las sube a Google
Drive. Recién después empaqueta las subidas y los recibos, los cifra y los sube. Poda local
y remota a **30 días**, la remota **acotada a los archivos cifrados**, porque sin ese filtro
barrería cualquier archivo del destino. Y escribe el sello `LAST_OK` con la fecha y hora
UTC, legible por la aplicación.

Tres decisiones del script que conviene conocer:

- **Las bases van primero y se respaldan siempre.** Si falta la carpeta de subidas o la de
  recibos, termina con error después de haber subido las bases y **sin** escribir el sello:
  la pantalla de salud lo marca cuando pasan 26 horas sin un backup completo.
- **No crea ninguna carpeta.** Como root, una carpeta nueva quedaría de root y la aplicación
  perdería la escritura.
- **En la carpeta de trabajo sólo quedan archivos cifrados.** La aplicación puede leer esa
  carpeta, por el sello. Los volcados sin cifrar de las tres bases existen sólo mientras dura
  la corrida, en una subcarpeta `.trabajo-*` de root que la aplicación no puede abrir y que
  se borra siempre al salir.

No tiene candado: dos corridas a la vez pisarían los mismos archivos. A mano se corre lejos
de las 04:00. **El previo a cada despliegue** es el del capítulo 5.2.

Ese sello es lo que lee la pantalla de salud, y por eso `BACKUP_DIR` tiene que apuntar
exactamente a la carpeta que el script escribe. Si no está, el panel dice "sin configurar";
si apunta a otra carpeta, dice "sin rastro", que es peor porque parece un backup roto.

## 7.2 Restaurar

Para restaurar la base del sistema desde un backup —el previo a un despliegue o el de una
noche— y para recuperar archivos subidos, los procedimientos están en
`docs/infra/runbook.md`, 4.8. El criterio es el del capítulo 5.4.

Para una restauración completa hay un antecedente con una lección cara: el rearmado de la
base del 22/08/2026 **perdió las actividades cargadas a mano**. De todas las tablas, sólo
seis sobreviven a un rearmado desde los archivos de datos: configuración, usuarios, roles,
asignación de roles, actividades y noticias. Las dos últimas son contenido cargado desde el
panel y **no hay ningún archivo que las reponga**. El procedimiento está en `docs/10` §4.2
y arranca por apagar el alta pública y no usar el panel hasta terminar.

Con datos reales cargados —278 socios, 3076 cuotas, recibos emitidos— el rearmado **no se
vuelve a correr nunca**: no hay forma de des-importar.

## Dónde está en el código

`deploy/backup/sigev-backup.sh`, `deploy/backup/sigev-backup-predeploy.sh`,
`src/lib/admin/health-backup.ts` (el lector del sello) y `tests/deploy-files.test.ts`, que
corre los dos scripts con programas de mentira.
````

**Línea 670.** §8.3: la fila del devengo.

````text
hoy: | Devengo en "Nunca corrió" y ya pasó un día 1 | La línea del crontab falta o falló | Verificar el crontab; correr la escotilla (runbook 10.2) |
````

Queda así:

````markdown
| Devengo en "Nunca corrió" y ya pasó un día 1 | La línea del crontab de `sigev` falta o falló | Mirar el crontab y el log de la tarea; correr la escotilla (capítulo 10.2) |
````

**Líneas 672 a 673.** §8.3: las filas de «Quedó colgada» y de «sin configurar».

````text
desde: | Una tarea en "Quedó colgada" | Empezó y el proceso murió | Revisar el log de PM2 de esa hora; volver a correrla si tiene escotilla |
hasta: | Backup "sin configurar" | Falta `BACKUP_DIR` | Agregarla y reiniciar el proceso actualizando el entorno |
````

Queda así:

````markdown
| Una tarea en "Quedó colgada" | Empezó y el proceso murió | Revisar el log de la aplicación de esa hora; volver a correrla si tiene escotilla |
| Backup "sin configurar" | Falta `BACKUP_DIR` | Agregarla y volver a desplegar: el script de despliegue la exige |
````

**Línea 675.** §8.3: la fila de «no se puede leer».

````text
hoy: | Backup "no se puede leer" | El sello está pero la aplicación no tiene permiso | Lo roto son los permisos de la pantalla, **no** el backup |
````

Queda así:

````markdown
| Backup "no se puede leer" | El sello está pero la aplicación no tiene permiso | Lo roto son los permisos de la pantalla, **no** el backup: la carpeta tiene que ser legible por el grupo `sigev` y el sello, por todos |
````

**Líneas 697 a 698.** §9.1: las filas de la aplicación y de las tareas, y dos filas nuevas.

````text
desde: | Aplicación | `pm2 logs sigev --lines 50 --nostream` | Errores y avisos del servidor |
hasta: | Tareas programadas | `/var/log/sigev-cron.log` | La respuesta cruda de cada corrida |
````

Queda así:

````markdown
| Aplicación | `sudo -u sigev -H bash -lc 'pm2 logs sigev --lines 50 --nostream'` | Errores y avisos del servidor |
| Tareas programadas | Los archivos `cron-*.log` de `/srv/sigev/logs/`, uno por tarea | Dos líneas por corrida: la fecha, y la respuesta con su código |
| Backup nocturno | `/var/log/sigev-backup.log` | Por noche, `[backup] OK` con la fecha; si se cortó, `[backup] FAILED at line …`, con el motivo o el error del paso que falló |
| Despliegues | Los archivos `sigev-deploy-*.log` de `/root/` | La salida entera de cada despliegue |
````

**Líneas 704 a 705.** §9.1: el párrafo que sigue a la tabla.

````text
desde: La rotación de logs de PM2 figuraba como **no instalada** en `docs/09` (17/08/2026), sin
hasta: confirmación posterior. Tampoco hay panel de espacio en disco.
````

Queda así:

````markdown
El PM2 de `sigev` tiene su propio rotador de logs (10 MB por archivo, diez archivos). Los
logs de las tareas no rotan: son dos líneas por corrida. No hay panel de espacio en disco.
Todos los comandos están en `docs/infra/runbook.md`, 4.4.
````

**Líneas 790 a 819.** §10.2 y §10.3 enteros.

````text
desde: ## 10.2 Correr un devengo o un recordatorio perdido
hasta: 4. Si aparecen filas nuevas en la bandeja, se resuelven desde Tesorería → Sin conciliar.
````

Queda así:

````markdown
## 10.2 Correr un devengo o un recordatorio perdido

Los comandos son las dos escotillas de `docs/infra/runbook.md`, 4.7. Se corren en el
servidor, como el usuario `sigev`: desde afuera, Nginx contesta 404 a `/api/cron/`.

1. Esperar 200 y un resumen con el forzado en verdadero, en el log de la tarea.
2. Comprobar en la pantalla de salud que el devengo pasó de "nunca corrió" a su última
   corrida.
3. Volver a correrlo no duplica nada: la segunda vez crea cero cuotas.
4. Para el recordatorio, la otra escotilla. Avisa por el período que corresponde **al día
   en que se lo corre**: un aviso perdido de un mes no se recupera al mes siguiente.

## 10.3 Correr la conciliación a mano

El comando está en `docs/infra/runbook.md`, 4.7 ("Correr una tarea a mano").

1. **200** con la lista de errores vacía es lo esperado; **207** significa que corrió entera
   pero algo falló.
2. El resumen trae los contadores de cada paso, entre ellos el de pagos ajenos.
3. Un pago recuperado por esta vía queda **idéntico** a uno aplicado por el aviso que se
   perdió: la conciliación reutiliza el mismo procesador.
4. Si aparecen filas nuevas en la bandeja, se resuelven desde Tesorería → Sin conciliar.
````

**Línea 852.** §10.6: el primer paso.

````text
hoy: 1. En el servidor, primero en seco: `npx tsx scripts/fix-withdrawal-reasons.ts`.
````

Queda así:

````markdown
1. En el servidor, como el usuario `sigev` y desde la carpeta de la aplicación, primero en
   seco. Los dos comandos están en `docs/infra/runbook.md`, 4.10; root no corre scripts del
   repositorio.
````

**Línea 856.** §10.6: el tercer paso.

````text
hoy: 3. Aplicar con `--apply`.
````

Queda así:

````markdown
3. Aplicar con `--apply`, con el backup previo antes.
````

**Líneas 863 a 865.** §10.7: el primer paso.

````text
desde: 1. **Borrar `EMAIL_ALLOWLIST`** del archivo de entorno del servidor y reiniciar el proceso
hasta:    eso incluye recordatorios y el resumen diario.
````

Queda así:

````markdown
1. **Borrar `EMAIL_ALLOWLIST`** del archivo de entorno del servidor y volver a desplegar
   (`docs/infra/runbook.md`, 4.6). Mientras siga definida, ningún correo sale fuera de la
   lista, y eso incluye recordatorios y el resumen diario.
````

**Líneas 870 a 872.** §10.7: el cuarto paso.

````text
desde: 4. Verificar que el archivo de entorno del servidor no pida las cuentas de prueba:
hasta:    devolver el opt-in, y a lo sumo la otra variable en falso (`docs/10` §4.0).
````

Queda así:

````markdown
4. Verificar que el archivo de entorno del servidor no pida las cuentas de prueba, con la
   comprobación de `docs/infra/runbook.md`, 4.6: no debe aparecer el opt-in, y a lo sumo la
   otra variable en falso (`docs/10` §4.0).
````

**Líneas 895 a 900.** «Documentos relacionados»: el último párrafo.

````text
desde: `docs/10-runbook-dominio-produccion.md` es **la fuente de todos los comandos de servidor de
hasta: Parte J el entorno de prueba de Mercado Pago.
````

Queda así:

````markdown
`docs/infra/runbook.md` es **la fuente de todos los comandos de servidor de este
documento**: dónde queda cada cosa, desplegar, volver atrás, los logs, el archivo de
entorno, las tareas programadas, los backups y Nginx. `docs/10-runbook-dominio-produccion.md`
conserva la historia del dominio y lo propio de cada despliegue: §3 variables, §4.2 el
rearmado, §4.3 las reglas, §4.4 a §4.11 las verificaciones por fase, §4.6 la verificación
general y §4.8 el bloqueo de Cloudflare. Y `docs/11-preparacion-mp-sandbox-turnstile.md`:
Parte H, qué responde cada tarea programada; Parte J, el entorno de prueba de Mercado Pago.
````

#### `docs/manuales/resumen/R2-resumen-tecnico.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 6
  de: version: 1.0
   a: version: 1.1
````

**Líneas 389 a 400.** §8: los dos primeros párrafos.

````text
desde: La aplicación corre bajo un gestor de procesos en el puerto **3006** —que vive en el script de
hasta: migración, el backup va primero y verificado, siempre.
````

Queda así:

````markdown
La aplicación corre como un usuario propio del sistema, bajo su propio gestor de procesos, en
el puerto **3006** y sólo en la dirección local del servidor —el puerto y la dirección viven en
la configuración del gestor y en el script de arranque del paquete, no en el entorno—, detrás
de Nginx y de Cloudflare, con MariaDB en el mismo host. De las piezas del bloque de Nginx que no
son opcionales, la más fácil de perder son las 22 líneas de rangos de Cloudflare con la cabecera
de IP real, que es la **única** fuente de dirección del proyecto: sin ellas, todos los
limitadores por IP colapsan en una clave y nada avisa.

El despliegue lo hace un script, que corre como el usuario de la aplicación y nunca como
administrador del servidor: revisar las carpetas del entorno, traer los cambios, instalar sin
podar las dependencias de desarrollo, aplicar migraciones —**nunca** sincronización directa del
esquema—, correr la semilla idempotente, compilar, recargar y verificar que la aplicación
contesta. Dos variables se **hornean en el build** y un reinicio no alcanza para cambiarlas: la
dirección pública del sitio y la clave pública del captcha. El backup de la base va primero y
verificado, siempre, haya o no migración. Los comandos están en un solo lugar,
`docs/infra/runbook.md`.
````

**Línea 402.** §8: el título de la tabla.

````text
hoy: ## Las seis líneas del crontab
````

Queda así:

````markdown
## Las cinco tareas programadas y el backup
````

**Línea 412.** §8: un párrafo nuevo después de la tabla (la línea 412 está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres del párrafo y **otra en blanco al final**, que también va: sin ella el párrafo se pega con el que sigue):

````markdown

Las cinco tareas están en el crontab del usuario de la aplicación y la llaman desde el mismo
servidor, sin pasar por Cloudflare; desde internet esa ruta no existe. El backup es la única
línea del crontab del administrador, porque vuelca también las bases de otros dos sistemas.

````

**Líneas 417 a 418.** §8: el final del párrafo del minuto 17.

````text
desde: **207** —y no 200— es la única señal de que terminó con errores, y un 524 de Cloudflare **no**
hasta: significa que no haya corrido: la verdad está en la tabla de corridas.
````

Queda así:

````markdown
**207** —y no 200— es la única señal de que terminó con errores. Lo que pasó de verdad en una
corrida está siempre en la tabla de corridas.
````

#### `docs/manuales/tecnica/T1-vision-y-panorama.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 6
  de: version: 1.0
   a: version: 1.1
````

**Línea 448.** «Dónde está en el código» del último capítulo.

````text
hoy: El contrato está en `CLAUDE.md`, en la raíz. Al lado vive el script de despliegue, `deploy.sh`.
````

Queda así:

````markdown
El contrato está en `CLAUDE.md`, en la raíz. Los archivos de despliegue viven en `deploy/` (el
script es `deploy/scripts/deploy.sh`) y el runbook del servidor, en `docs/infra/runbook.md`.
````

#### `docs/manuales/tecnica/T2-arquitectura-y-codigo.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 6
  de: version: 1.0
   a: version: 1.1
línea 127
  de: `start` en el puerto 3006).
   a: `start` en `127.0.0.1:3006`, igual que `deploy/ecosystem.config.cjs`).
````

**Líneas 860 a 861.** § de puesta en marcha: el paso 7.

````text
desde: 7. Arrancar con `npm run dev`. Levanta en el puerto 3000; el puerto 3006 es del comando de
hasta:    producción y está en el script, no en el entorno.
````

Queda así:

````markdown
7. Arrancar con `npm run dev`. Levanta en el puerto 3000; el puerto 3006 es el de producción
   y está en `deploy/ecosystem.config.cjs` y en el script `start`, no en el entorno.
````

**Línea 906.** lista de archivos: `deploy.sh`.

````text
hoy: - `deploy.sh` — el despliegue completo, que es el tema del documento T3.
````

Queda así:

````markdown
- `deploy/scripts/deploy.sh` — el despliegue completo, que es el tema del documento T3. A su
  lado, en `deploy/`: la configuración de PM2, el crontab, los dos scripts de backup y el
  archivo de Nginx.
````

#### `docs/manuales/tecnica/T4-modelo-de-datos.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 6
  de: version: 1.0
   a: version: 1.1
línea 604
  de: `deploy.sh` corre `prisma migrate deploy`
   a: el script de despliegue corre `prisma migrate deploy`
línea 618
  de: `deploy.sh` en la raíz, que es quien las aplica
   a: `deploy/scripts/deploy.sh`, que es quien las aplica
línea 619
  de: `docs/10-runbook-dominio-produccion.md` §4.1 para el procedimiento, §4.9 a §4.11 para lo
   a: `docs/infra/runbook.md` (4.1) para el procedimiento, y `docs/10` §4.9 a §4.11 para lo
línea 670
  de: (la base local, `deploy.sh` y qué verificar
   a: (la base local, `deploy/scripts/deploy.sh` y qué verificar
````

#### `docs/manuales/tecnica/T5-tesoreria-y-mercadopago.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 6
  de: version: 1.0
   a: version: 1.1
línea 914
  de: para el sandbox y el crontab.
   a: para el sandbox y para lo que responde cada tarea programada. Los comandos del servidor están en `docs/infra/runbook.md`.
````

#### `docs/manuales/tecnica/T7-seguridad-privacidad-calidad.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 6
  de: version: 1.0
   a: version: 1.1
línea 674
  de: `package.json`, `deploy.sh`.
   a: `package.json`, `deploy/scripts/deploy.sh`. `tests/deploy-files.test.ts` vigila los archivos de `deploy/` y el runbook del servidor.
````

#### `docs/manuales/HALLAZGOS-2026-09-11.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 102
  de: cambiar ese script deja a Nginx proxyando a un puerto muerto | doc | Anotarlo en `docs/03` y en `docs/10` |
   a: cambiar ese script deja a Nginx proxyando a un puerto muerto. **Desde la mudanza al usuario `sigev` (noviembre de 2026) vive también en `deploy/ecosystem.config.cjs`**, con la dirección `127.0.0.1`, y `tests/deploy-files.test.ts` exige que los dos coincidan | doc | Anotado en T3 §4.1 |
````

- [ ] **Paso 2: Regenerar los siete Word**

Antes, que el párrafo nuevo de R2 no haya quedado pegado al que sigue (un Word sale de ese Markdown):

```bash
awk '{ sub(/\r$/, "") } p && $0 != "" { print FILENAME ":" FNR ": falta la línea en blanco después del párrafo nuevo" } { p = /^línea del crontab del administrador, porque vuelca también las bases de otros dos sistemas\.$/ }' docs/manuales/resumen/R2-resumen-tecnico.md
```

Esperado: nada. Después se pasan los siete archivos a mano: sin argumentos, el comando regenera también los que no cambiaron.

```bash
npm run docs:build -- docs/manuales/tecnica/T1-vision-y-panorama.md docs/manuales/tecnica/T2-arquitectura-y-codigo.md docs/manuales/tecnica/T3-instalacion-despliegue-operacion.md docs/manuales/tecnica/T4-modelo-de-datos.md docs/manuales/tecnica/T5-tesoreria-y-mercadopago.md docs/manuales/tecnica/T7-seguridad-privacidad-calidad.md docs/manuales/resumen/R2-resumen-tecnico.md
git status --short docs/manuales/
```

Esperado: siete líneas `ok  …md → docs\manuales\word\SIGeV-….docx`, sin ninguna `error:`. Si el build corta con archivo y línea, es sintaxis de Markdown que el generador no admite (`docs/manuales/README.md`): se corrige esa línea y se vuelve a correr. `git status` lista 8 `.md` y 7 `.docx` modificados, y nada más.

El índice de cada Word lo actualiza Word por su cuenta, si está instalado. Si el comando dice `aviso: el índice no se actualizó`, se abre cada `.docx` en Word, clic en el índice, F9, y se guarda. **No se commitea un Word con el índice sin actualizar**: si no hay Word en la máquina, se frena y se le avisa a Mariano.

- [ ] **Paso 3: Comprobar**

```bash
grep -rn "/root/dev/ciudadela\|sigev-cron-secret\|sigev-cron\.log\|scripts/backup\.sh\|seis líneas del crontab" docs/manuales/tecnica docs/manuales/resumen docs/manuales/usuario
grep -n "^version:\|^date:" docs/manuales/tecnica/T[123457]-*.md docs/manuales/resumen/R2-resumen-tecnico.md
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 4
```

Esperado: el primer `grep` no lista nada; el segundo, `version: 1.1` y la fecha del día en los siete; las pruebas siguen en `72 passed | 2 skipped (74)`.

- [ ] **Paso 4: Revisión con Opus (Extra) y correcciones**

Subagente (`model: "opus"`, `effort: "xhigh"`) con la spec §9.3 (la tabla), `docs/infra/runbook.md`, `deploy/` y `git diff --cached -- docs/manuales/ ':!docs/manuales/word'`. Que recorra la tabla de la spec fila por fila; que compruebe que lo que T3 afirma del script de despliegue, del crontab y de los dos backups es lo que hacen los archivos de `deploy/` (no lo que hacían los viejos); y que las remisiones al runbook llevan a secciones que existen.

- [ ] **Paso 5: Commit y push**

```bash
git add docs/manuales/tecnica/T1-vision-y-panorama.md docs/manuales/tecnica/T2-arquitectura-y-codigo.md docs/manuales/tecnica/T3-instalacion-despliegue-operacion.md docs/manuales/tecnica/T4-modelo-de-datos.md docs/manuales/tecnica/T5-tesoreria-y-mercadopago.md docs/manuales/tecnica/T7-seguridad-privacidad-calidad.md docs/manuales/resumen/R2-resumen-tecnico.md docs/manuales/HALLAZGOS-2026-09-11.md
git add docs/manuales/word/SIGeV-T1-Vision-y-panorama.docx docs/manuales/word/SIGeV-T2-Arquitectura-y-codigo.docx docs/manuales/word/SIGeV-T3-Instalacion-despliegue-operacion.docx docs/manuales/word/SIGeV-T4-Modelo-de-datos.docx docs/manuales/word/SIGeV-T5-Tesoreria-y-mercadopago.docx docs/manuales/word/SIGeV-T7-Seguridad-privacidad-calidad.docx docs/manuales/word/SIGeV-R2-Resumen-tecnico.docx
git commit -m "docs(manuales): T3 describes the sigev user, the new deploy script, crontab and backups; R2, T1, T2, T4, T5, T7 follow; Word files rebuilt"
git push
```

---

## Task 10: El resto de la documentación y los dos comentarios de `src/`

**Modelo:** Sonnet, esfuerzo Extra. Revisión: Opus, Extra.

**Files:**
- Modify: `docs/mapa/9-datos-infra-pruebas.md`, `docs/mapa/6-mercadopago-crons-correo.md`, `docs/mapa/10-estado-pendientes.md`, `docs/mapa/README.md` (y `docs/mapa/1-publico-contenido.md`, en las correcciones de la revisión)
- Modify: `docs/03-arquitectura-e-infraestructura.md`, `docs/08-seguridad-y-privacidad.md`, `docs/09-relevamiento-vps.md` (una nota al principio de cada sección afectada; no se reescriben)
- Modify: `docs/05-flujos-funcionales.md`, `docs/06-integracion-mercadopago.md`, `docs/07-plan-de-etapas.md`
- Modify: `README.md`, `CLAUDE.md`, `docs/proceso-de-trabajo.md`, `.env.example`
- Modify (solo líneas de comentario): `src/lib/admin/health-backup.ts`, `src/app/api/cron/accrual/route.ts`

Dos menciones que la spec §9.5 manda revisar y **no** cambiar, porque siguen siendo ciertas: `docs/05-flujos-funcionales.md` línea 657 (el crontab usa `curl` sin `--fail`: el nuevo tampoco lo usa) y `docs/04-modelo-de-datos.md` línea 201 (`RECEIPTS_DIR` en `/var/sigev/recibos`: la ruta sigue).

La columna "Al día hasta" de `docs/mapa/README.md` no se toca acá: se actualiza al cerrar (Tarea 22), con el commit de `main`.

- [ ] **Paso 1: Aplicar las ediciones, de abajo hacia arriba en cada archivo**

#### `docs/mapa/9-datos-infra-pruebas.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 98
  de: Corre en CADA deploy (`deploy.sh`)
   a: Corre en CADA deploy (`deploy/scripts/deploy.sh`)
línea 99
  de: `deploy.sh` corre el seed con `NODE_ENV=production`
   a: `deploy/scripts/deploy.sh` corre el seed con `NODE_ENV=production`
línea 103
  de: `start` (`next start -p 3006` — el puerto de prod vive ACÁ, no en `.env`)
   a: `start` (`next start -p 3006 -H 127.0.0.1` — el puerto y el host de prod viven ACÁ y en `deploy/ecosystem.config.cjs`, no en `.env`; `tests/deploy-files.test.ts` exige que coincidan)
````

**Línea 122.** § de scripts: la viñeta «Operativo en el VPS».

````text
hoy: - **Operativo en el VPS**: `backup.sh` (cron 04:00 root: `mysqldump --single-transaction --routines` de `sigev`, `cbinfra`, `sir_database` + `tar` de 
````

Queda así:

````markdown
- **Operativo en el VPS** (ya no en `scripts/`: viven en `deploy/`, y en el servidor corren desde copias de root en `/etc/sigev`): `deploy/backup/sigev-backup.sh` (crontab de root, 04:00: `mysqldump --single-transaction --routines` de `sigev`, `cbinfra`, `sir_database` + `tar` de `/var/sigev/{uploads,recibos}`, cifrado GPG AES256 con `/root/.sigev_backup_pass`, `rclone copy` a `gdrive:sigev-backups`, retención 30 días, escribe `LAST_OK` (644) en `/var/sigev/backups`; los volcados en claro viven en una carpeta privada `.trabajo-*`; las bases van primero; no crea carpetas; cuatro variables `SIGEV_BACKUP_*` solo para las pruebas) y `deploy/backup/sigev-backup-predeploy.sh` (antes de cada despliegue: solo la base `sigev`, verifica `-- Dump completed`, guarda 10 en `/var/backups/sigev-predeploy`).
````

**Líneas 134 a 143.** §9 entero, con su título.

````text
desde: ## 9. Receta de despliegue (VPS compartido; Claude NO tiene SSH, Mariano ejecuta)
hasta: - Dominio/Nginx/Cloudflare: `docs/10` §1-2; VPS: `docs/09`. Antes de tocar el VPS compartido leer `C:\git\vps-contabo\VPS.md` (regla global de Mariano
````

Queda así:

````markdown
## 9. Receta de despliegue (VPS compartido; Claude entra con `ssh vps-ciudadela`)
Los comandos se copian de **`docs/infra/runbook.md`**, nunca de memoria. `tests/deploy-files.test.ts` vigila ese archivo y todo `deploy/`.
- **Cómo corre**: usuario `sigev` (sin contraseña ni SSH), app en `/srv/sigev/app`, PM2 propio `pm2-sigev`, una instancia, solo `127.0.0.1:3006` (`deploy/ecosystem.config.cjs`). Root no ejecuta nada de `/srv/sigev`; todo lo de la app va con `sudo -u sigev -H …` (runbook 1.2).
- **`deploy/`**: `ecosystem.config.cjs`, `scripts/deploy.sh` (se niega si no es `sigev`; revisa `UPLOADS_DIR`/`RECEIPTS_DIR`/`BACKUP_DIR` del `.env` sin ejecutarlo; `git pull --ff-only`, `npm ci`, `migrate deploy`, seed con `NODE_ENV=production`, borra `.next/cache/fetch-cache`, build, `pm2 startOrReload`, `pm2 save`, verificación con la sonda `?force=no`), `cron/sigev.crontab` (las cinco tareas por `127.0.0.1:3006`, secreto en `/srv/sigev/.cron-header`), `backup/` (los dos scripts, ver §scripts) y `nginx/vecinalciudadela.ar.conf` (copia del archivo del servidor; `/api/cron/` devuelve 404).
- **Desplegar** (runbook 4.1): foto del estado, `/etc/sigev/backup-predeploy.sh` **siempre**, `deploy.sh` con `nohup` y log en `/root/sigev-deploy-*.log`, comprobación en solo lectura, bitácora del kit. Volver atrás: runbook 4.2. Restaurar la base: runbook 4.8.
- **Lo que no se aplica con el despliegue**: crontab de `sigev` (runbook 4.7), copias de `/etc/sigev` (4.8) y Nginx (4.9). El crontab de root tiene una sola línea, la del backup.
- **Reglas duras** (runbook 1.2 y 4.11; `docs/10` §4.3): nunca `db push`, nunca tocar `instances`, nunca PM2 como root, nunca reiniciar Nginx, no probar cobros en prod, backups verificados.
- **La mudanza** (del PM2 de root al usuario `sigev`): runbook sección 3, fases 0 y A a H; spec `docs/superpowers/specs/2026-11-27-mudanza-sigev-design.md`.
- **Historia y lo propio de cada fase**: `docs/10` (§4.2 rearmado, §4.4 a §4.11 verificaciones por fase, §4.6 verificación post-deploy genérica, §4.8 Cloudflare 403 en subidas). Qué responde cada tarea programada y las escotillas `?force=1`: `docs/11` Parte H. Sandbox de MP: `docs/11` Parte J.
- Dominio/Nginx/Cloudflare: `docs/10` §1-2; relevamiento viejo del VPS: `docs/09`. Antes de tocar el VPS compartido leer `C:\git\vps-contabo\VPS.md` y su bitácora (regla global de Mariano).
````

#### `docs/mapa/6-mercadopago-crons-correo.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 24
  de: - `scripts/backup.sh`, `scripts/dev/seed-unmatched.ts`.
   a: - `deploy/backup/sigev-backup.sh` (antes `scripts/backup.sh`), `deploy/cron/sigev.crontab`, `scripts/dev/seed-unmatched.ts`.
línea 323
  de: Horarios esperados (crontab del VPS, `docs/11` Parte H; el código no los fija):
   a: Horarios (los fija `deploy/cron/sigev.crontab`, el crontab del usuario `sigev`; `tests/deploy-files.test.ts` controla las cinco horas y que cada ruta exista):
````

**Líneas 573 a 574.** la viñeta del backup y `BACKUP_DIR`.

````text
desde: - `scripts/backup.sh` fija `WORK=/var/sigev/backups` a mano; `/admin/salud` lee
hasta:   `LAST_OK` de `BACKUP_DIR`. Si el `.env` define otra ruta, el panel no ve el sello.
````

Queda así:

````markdown
- `deploy/backup/sigev-backup.sh` escribe en `/var/sigev/backups` (su valor por defecto; en
  el servidor nadie define otro); `/admin/salud` lee `LAST_OK` de `BACKUP_DIR`. Si el `.env`
  define otra ruta, el panel no ve el sello. `deploy/scripts/deploy.sh` exige que
  `BACKUP_DIR` exista y que `sigev` la pueda leer.
````

#### `docs/mapa/10-estado-pendientes.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 15
  de: crontab de 6 líneas instalado
   a: crontab instalado (desde la mudanza: 5 líneas en el del usuario `sigev` y la del backup en el de root)
línea 54
  de: `backup.sh` con paths hardcodeados y respalda también `cbinfra`/`sir_database` de otras personas
   a: `deploy/backup/sigev-backup.sh` respalda también `cbinfra`/`sir_database` de otras personas (sus rutas solo se cambian por variable en las pruebas)
línea 54
  de: y `deploy.sh` no corre tests
   a: y `deploy/scripts/deploy.sh` no corre tests
````

#### `docs/mapa/README.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 19
  de: cómo están armadas las pruebas, receta de despliegue, manuales Word
   a: cómo están armadas las pruebas, `deploy/` y la receta de despliegue, manuales Word
````

**Línea 25.** «Lo que hay que saber»: la viñeta de PM2.

````text
hoy: - **Un solo proceso de PM2.** Los mutex (`keyed-mutex.ts`) y todos los limitadores (`rate-limiter.ts`) viven en memoria. No tocar `instances`.
````

Queda así:

````markdown
- **Un solo proceso de PM2**, el del usuario `sigev` (`deploy/ecosystem.config.cjs`). Los mutex (`keyed-mutex.ts`) y todos los limitadores (`rate-limiter.ts`) viven en memoria. No tocar `instances`. Los comandos del servidor están en `docs/infra/runbook.md`, y root no ejecuta nada de `/srv/sigev`.
````

#### `docs/03-arquitectura-e-infraestructura.md`

**Línea 22.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres de la nota y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

````

**Línea 72.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (siete líneas: una en blanco, las tres de la nota, otra en blanco, la que dice qué subsecciones siguen valiendo y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

> Siguen valiendo, tal cual, las subsecciones «PM2 corre en UN SOLO PROCESO» y «Variables que se hornean en el build».

````

**Línea 150.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres de la nota y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

````

**Línea 190.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres de la nota y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

````

#### `docs/05-flujos-funcionales.md`

**Líneas 632 a 633.** §10: quién dispara la tarea.

````text
desde: 503). Lo dispara el crontab del VPS, no la app (`docs/03`, bloque copiable en
hasta: `docs/11`). Cada corrida:
````

Queda así:

````markdown
503). Lo dispara el crontab del usuario `sigev`, no la app (`deploy/cron/sigev.crontab`;
cómo se instala y cómo se corre a mano: `docs/infra/runbook.md`, 4.7). Cada corrida:
````

#### `docs/06-integracion-mercadopago.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 406
  de: crontab (`docs/11` Parte H), escribe
   a: crontab (el del usuario `sigev`: `docs/infra/runbook.md`, 4.7, y `docs/11` Parte H), escribe
````

#### `docs/07-plan-de-etapas.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 1435
  de: 11/09/2026; corrida efectiva del 01/09). Es independiente
   a: 11/09/2026; corrida efectiva del 01/09; desde la mudanza al usuario `sigev` está en el crontab de `sigev`). Es independiente
````

**Líneas 1423 a 1425.** checklist de lanzamiento: el paso del crontab.

````text
desde: en `/admin/configuracion`** → **crontab con sus seis líneas** (`docs/11`, Parte H:
hasta: `digest` 07:30 y `reminder` 10:00) → **`digest_recipients` cargada** en
````

Queda así:

````markdown
en `/admin/configuracion`** → **las cinco tareas programadas en el crontab de `sigev` y
el backup en el de root** (`docs/infra/runbook.md`, 4.7 y 4.8: `accrual` 00:30,
`reconcile` 03:17, backup 04:00, `digest` 07:30, `applications` 08:05 y `reminder`
10:00) → **`digest_recipients` cargada** en
````

#### `docs/08-seguridad-y-privacidad.md`

**Línea 117.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres de la nota y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

````

**Línea 125.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres de la nota y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

````

#### `docs/09-relevamiento-vps.md`

**Línea 65.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres de la nota y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

````

**Línea 80.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres de la nota y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

````

**Línea 120.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres de la nota y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

````

**Línea 168.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres de la nota y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

````

**Línea 198.** una nota después del título de la sección (la línea está en blanco).

````text
hoy: (línea en blanco)
````

Queda así (cinco líneas: una en blanco, las tres de la nota y **otra en blanco al final**, que también va):

````markdown

> **Histórico.** Esta sección describe el servidor como estaba, o como se pensó, en
> agosto de 2026. Desde la mudanza de SIGeV a un usuario propio (noviembre de 2026),
> lo que rige y los comandos están en `docs/infra/runbook.md`.

````

#### `README.md`

**Líneas 42 a 44.** «Estado institucional»: las tres últimas líneas.

````text
desde: ante la IGJ del Chubut. El sistema se desarrolla y prueba en staging
hasta: `vecinalciudadela.ar` se hace al oficializarse la reforma.
````

Queda así:

````markdown
ante la IGJ del Chubut. El sistema corre en un solo entorno, `vecinalciudadela.ar` (el
staging `sigev.redaccion.ar` se dio de baja el 20/08/2026), y se prueba en local; el
lanzamiento público se hace al oficializarse la reforma. Cómo se opera el servidor:
`docs/infra/runbook.md`.
````

#### `CLAUDE.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 60
  de: ya cubierto por `scripts/backup.sh`
   a: ya cubierto por `deploy/backup/sigev-backup.sh`
línea 680
  de: (gitignored). Ya lo respalda backup.sh
   a: (gitignored). Lo respalda el backup nocturno
línea 684
  de: # 4C: carpeta donde backup.sh deja el
   a: # 4C: carpeta donde el backup nocturno deja el
````

**Líneas 26 a 28.** «Antes de programar»: los documentos operativos.

````text
desde: Operativos (no son spec, son cómo se opera): `docs/09` relevamiento del VPS,
hasta: Turnstile (de dónde salen las credenciales y el crontab).
````

Queda así:

````markdown
Operativos (no son spec, son cómo se opera): **`docs/infra/runbook.md`**, el runbook del
servidor, que es de donde se copian los comandos; `docs/09` relevamiento del VPS
(histórico); `docs/10` la historia del dominio productivo y lo propio de cada
despliegue; `docs/11` preparación de MP sandbox y Turnstile (de dónde salen las
credenciales, y qué responde cada tarea programada).
````

**Línea 37.** «Stack»: la línea de PM2.

````text
hoy: - **PM2** en producción, puerto **3006**, detrás de Nginx + Cloudflare
````

Queda así:

````markdown
- **PM2** en producción: el PM2 propio del usuario `sigev` (servicio `pm2-sigev`), una sola
  instancia, sólo en `127.0.0.1:3006`, detrás de Nginx + Cloudflare
  (`deploy/ecosystem.config.cjs`)
````

**Líneas 618 a 624.** «Flujo de trabajo con el operador»: las tres primeras viñetas.

````text
desde: - Claude Code trabaja **localmente en Windows**: escribe código, corre dev server, commitea.
hasta: - El despliegue es git-based: push a GitHub (repo privado) → pull en el VPS → build → PM2 restart.
````

Queda así:

````markdown
- Claude Code trabaja **localmente en Windows**: escribe código, corre dev server, commitea.
- **Claude Code entra al VPS con `ssh vps-ciudadela`** (clave propia de Ciudadela, root,
  puerto 2222; desde el 27/11/2026). Antes de tocarlo se lee `C:\git\vps-contabo\VPS.md` y
  las últimas entradas de su bitácora. Los comandos se **copian** de
  `docs/infra/runbook.md`, nunca de memoria.
- **SIGeV corre como el usuario `sigev`**, no como root: la app en `/srv/sigev/app`, con su
  propio PM2 y su crontab. Todo lo de la app se corre con `sudo -u sigev -H …`; root no
  ejecuta ni compila nada de `/srv/sigev`. Qué sigue compartido con otros sistemas
  (MariaDB, Nginx, el backup nocturno, el crontab de root) y qué espera el OK de Mariano
  está en `docs/proceso-de-trabajo.md`.
- El despliegue es git-based: push a GitHub (repo privado) → en el servidor, el backup
  previo y `deploy/scripts/deploy.sh` como `sigev` (pull, `npm ci`, migraciones, semilla,
  build, recarga de PM2 y verificación), desprendido de la sesión.
````

**Líneas 777 a 781.** «Prioridad actual»: el párrafo del cron de devengo, y un párrafo nuevo sobre la mudanza.

````text
desde: El **cron de devengo ya está en el crontab del VPS** (confirmado el 11/09/2026:
hasta: y escotilla: `docs/10` §4.5 y `docs/11` Parte H.
````

Queda así:

````markdown
El **cron de devengo corre desde el 01/09/2026** (confirmado el 11/09/2026: `/admin/salud`
muestra la corrida efectiva del 01/09/2026 a las 00:30 con `forced no`). La primera
corrida que crea filas es la del 01/10/2026 (septiembre). Desde la mudanza su línea está
en el crontab del usuario `sigev` (`deploy/cron/sigev.crontab`). Procedimiento y
escotilla: `docs/infra/runbook.md`, 4.7, y `docs/11` Parte H.

La **mudanza de SIGeV a un usuario propio** (spec `2026-11-27-mudanza-sigev-design.md`)
tiene mergeado todo lo del repo: `deploy/` (la configuración de PM2, el crontab, el script
de despliegue, los dos scripts de backup y el archivo de Nginx), `docs/infra/runbook.md`
y `tests/deploy-files.test.ts`. Es lo único de este apartado que no está desplegado.
**Qué fases del servidor (0 y de la A a la H) están hechas lo dice la bitácora del kit
(`C:\git\vps-contabo\bitacora.md`), donde se anotan al hacerlas; este párrafo se actualiza
al cerrar la mudanza.** Hasta que el corte (fase B) esté anotado en la bitácora,
producción sigue en el PM2 de root, la sección 4 del runbook todavía no rige, y lo que
este archivo y `docs/proceso-de-trabajo.md` dicen del usuario `sigev` es cómo va a quedar.
Hasta que la fase D esté anotada en la bitácora con su `Listo:`, no rige "Despliegue sin
esperar a Mariano": vale el freno 2, y ninguna sesión une ni despliega nada fuera de la
mudanza (que sigue sus propias reglas: runbook, sección 3). Y desde la unión a `main`,
pase lo que pase con la mudanza, nadie corre `git pull` ni despliega en
`/root/dev/ciudadela`: `main` ya no tiene `deploy.sh` ni `scripts/backup.sh`, y traerlos
ahí borraría el script que el crontab de root corre a las 04:00 hasta la fase E (spec
§13.9).
````

#### `docs/proceso-de-trabajo.md`

Cambios dentro de una línea (el resto de la línea queda igual):

````text
línea 67
  de: y el mismo freno 2 antes de desplegar
   a: y las mismas reglas de despliegue del paso 7
````

**Líneas 41 a 50.** el paso 7 entero.

````text
desde: 7. **Unir, subir y desplegar.** Unir la rama a `main` y hacer push.
hasta:    Para cerrar: actualizar `docs/mapa/`, los manuales de `docs/manuales/` si cambió una pantalla, una regla o un cron, y "Prioridad actual" de `CLAUDE
````

Queda así:

````markdown
7. **Unir, subir y desplegar.** Unir la rama a `main` y hacer push.
   **Freno 2: antes de tocar el VPS** (se levanta cuando termine la fase D de la mudanza al usuario `sigev`: ver "Despliegue sin esperar a Mariano" más abajo; hasta entonces vale entero), mostrarle a Mariano los comandos exactos que se van a correr, si hay migración de la base y si algo toca una parte compartida del servidor. Con el OK, desplegar según `docs/infra/runbook.md` (4.1):
   - los comandos se **copian del runbook**, nunca se escriben de memoria;
   - foto del estado antes y después (`C:\git\vps-contabo\scripts\foto-estado.sh`, con `ssh vps-ciudadela`): cualquier diferencia que no sea de SIGeV, frenar y avisar;
   - backup antes, **siempre**, aunque no haya migración: `/etc/sigev/backup-predeploy.sh`, y comprobar que escribió la ruta de su archivo;
   - el despliegue corre como `sigev`, con `nohup` y su salida en un log de `/root`: un corte de luz o de la sesión no lo deja a la mitad;
   - si el commit cambia `deploy/scripts/deploy.sh`, primero se trae el código en el servidor (`git pull` como `sigev`) y después se despliega;
   - lo que cambie en `deploy/` fuera del código de la app (el crontab, los scripts de backup, el archivo de Nginx) **no se aplica con el despliegue**: son pasos aparte del runbook, cada uno con su diferencia a la vista. El crontab (el de `sigev` y el de root) y las copias de `/etc/sigev` esperan a Mariano; el archivo de Nginx propio sale con las condiciones de "Despliegue sin esperar a Mariano";
   - el build escribe sobre la misma carpeta que está sirviendo el sitio, así que puede dar errores de 1 a 3 minutos mientras compila: se despliega a más de 30 minutos de una tarea programada (00:30, 03:17, 04:00, 07:30, 08:05 y 10:00) y nunca el día 1 (runbook 4.1);
   - comprobar en producción que quedó bien, en solo lectura, y anotar el despliegue en `C:\git\vps-contabo\bitacora.md`.

   Entre la unión a `main` y el despliegue, ninguna otra sesión une ni despliega: el turno de código incluye el despliegue.
   Para cerrar: actualizar `docs/mapa/`, los manuales de `docs/manuales/` si cambió una pantalla, una regla o un cron, y "Prioridad actual" de `CLAUDE.md`; avisar a la coordinadora y borrar la carpeta de trabajo.
````

**Líneas 54 a 63.** la sección «El servidor es compartido, y SIGeV más que drmartin» entera, que pasa a ser dos secciones.

````text
desde: ## El servidor es compartido, y SIGeV más que drmartin
hasta: Cuando la mudanza esté hecha, esta sección se reescribe y se revisa con Mariano si el freno 2 se levanta, como en drmartin ("si todo va en verde, se d
````

Queda así:

````markdown
## Despliegue sin esperar a Mariano (desde la fase D de la mudanza)

El 27/11/2026 Mariano decidió, para después de la mudanza al usuario `sigev`: "Todo en verde sale solo, como drmartin". Rige desde que la fase D de la mudanza (el primer despliegue completo con `deploy/scripts/deploy.sh`) terminó en `Listo:` y quedó anotada en la bitácora. Desde ese momento, y mientras esta sección esté en el documento, el freno 2 se reemplaza por estas reglas; antes, vale entero. El freno 1 (aprobar la spec y la maqueta) sigue igual.

- **Solo en verde.** Se despliega si la revisión de toda la rama no dejó hallazgos abiertos y la verificación completa pasó, con la salida a la vista. Si algo no está en verde, no se despliega: se corrige o se frena.
- **El despliegue normal sale solo**, con todos los cuidados de siempre: foto del estado antes y después; backup previo **siempre**, con `/etc/sigev/backup-predeploy.sh`, haya o no migración, y comprobar que escribió la ruta de su archivo; `sudo -u sigev -H bash /srv/sigev/app/deploy/scripts/deploy.sh` corrido con `nohup` y su salida en `/root/sigev-deploy-<fecha-hora>.log` (un corte de luz o de la sesión SSH no lo corta a la mitad), seguido con `tail` hasta `Listo:`; comprobación en producción en solo lectura; anotación en la bitácora. Los comandos se copian de `docs/infra/runbook.md`, nunca se escriben de memoria.
- **Nunca se prueba un cobro en producción**, ni para comprobar un despliegue: ahí la plata es de un vecino. El circuito de pagos se prueba en el sandbox local (`docs/11` Parte J).
- **Nginx propio también sale solo, con el máximo cuidado por los otros sitios del servidor.** Antes de aplicarlo, un subagente con Fable en esfuerzo Alto revisa el diff y la secuencia exacta de comandos contra `C:\git\vps-contabo\VPS.md` y el runbook. Se toca únicamente el archivo de `vecinalciudadela.ar`, nunca el de otro sistema. Copia del archivo antes de cambiarlo; `nginx -t` antes de recargar y, si falla, se restaura la copia y no se recarga; se recarga, no se reinicia; y después se comprueba que los demás sitios del servidor responden igual que en la foto de antes. Todo anotado en la bitácora.
- **Lo demás que es compartido sigue esperando a Mariano**: el crontab de root y el del usuario `sigev` (son las tareas que devengan cuotas, concilian pagos y mandan correos: se instala o se actualiza con su diferencia a la vista y su OK), las copias de `/etc/sigev` (el backup nocturno vuelca también las bases de CB Infra y de sir), certbot y los certificados, las unidades de systemd, y cualquier cosa de MariaDB que no sea la base `sigev`. La sesión despliega todo lo que pueda sin ese paso, lo deja preparado con su diff y le avisa.
- **Si un despliegue sale mal**: volver al commit anterior con el mismo script (runbook, "volver atrás"), comprobar que el sitio responde, avisar a Mariano al teléfono y a la coordinadora, y frenar. Restaurar la base solo con el OK de Mariano. La coordinadora no le da el turno a nadie hasta que Mariano vuelva.
- **Ante una duda**, se toma la opción más conservadora que sea coherente con lo que Mariano ya contestó, y se deja anotada en el registro de avance y en el mensaje final.
- **Aviso al teléfono** al terminar cada despliegue y ante cualquier freno.

El turno de código lo da siempre la coordinadora: al terminar el despliegue, la sesión le avisa con el commit de `main`; la coordinadora lo comprueba, le da el turno a la siguiente, archiva la sesión y borra su rama.

## El servidor es compartido

Desde el corte de la mudanza (fase B; hasta entonces SIGeV sigue en el PM2 de root, ver "Prioridad actual" de `CLAUDE.md`) SIGeV corre como un usuario propio, `sigev`, con su carpeta (`/srv/sigev`), su PM2 (`pm2-sigev`) y su crontab: un despliegue de SIGeV ya no toca nada ajeno. Lo que **sigue siendo compartido** con otros sistemas:

- la MariaDB, que tiene también las bases de CB Infra y de sir;
- Nginx: una recarga es para todos los sitios del servidor;
- el backup nocturno (`/etc/sigev/backup.sh`), que vuelca también esas dos bases, y su línea, que es la única del crontab de root;
- `/root/.config/rclone` y `/root/.sigev_backup_pass`, que usa ese backup.

Reglas:

- **Todo lo de PM2 de SIGeV va con `sudo -u sigev -H bash -lc '...'`.** Nunca PM2 como root: nada de `pm2 kill`, `delete all`, `stop all`, `save`, `update` ni `unstartup` (la lista de `C:\git\vps-contabo\VPS.md`). El PM2 de root es de CB Infra, Hydro y sir. Las únicas excepciones son las de la mudanza, contadas y con nombre en `docs/infra/runbook.md` (1.2).
- **Root nunca ejecuta archivos de `/srv/sigev`**: lo que está en esa carpeta lo puede cambiar el usuario de la app. Lo que usa root (los scripts de backup, el archivo de Nginx) sale del último commit a una copia de root, se lee y se instala esa copia (`docs/infra/runbook.md`, 1.2).
- **Nunca se compila como root** en `/srv/sigev/app`: la app escribe en `.next` también mientras corre.
- **Si algo sale mal o hay una duda**: no se improvisa; se toma la opción más conservadora, se frena y se avisa a Mariano al teléfono y a la coordinadora.
````

#### `.env.example`

**Línea 84.** `UPLOADS_DIR`: dos líneas de comentario antes de la variable.

````text
hoy: UPLOADS_DIR=/var/sigev/uploads             # dev: ./uploads (gitignored)
````

Queda así:

````text
# En el servidor la carpeta es del usuario `sigev`. deploy/scripts/deploy.sh exige
# que exista y que se pueda escribir, y frena si no (no la crea).
UPLOADS_DIR=/var/sigev/uploads             # dev: ./uploads (gitignored)
````

**Línea 88.** `RECEIPTS_DIR`: el final del comentario.

````text
hoy: # autenticada. Si no se define, cae a ./recibos (gitignored).
````

Queda así:

````text
# autenticada. Si no se define, cae a ./recibos (gitignored). En el servidor es del
# usuario `sigev`, y deploy/scripts/deploy.sh la exige igual que UPLOADS_DIR.
````

**Líneas 92 a 94.** `BACKUP_DIR`: el comentario.

````text
desde: # Carpeta donde `scripts/backup.sh` deja el sello `LAST_OK` (docs/09). La usa
hasta: # dice "sin configurar" y no acusa un backup roto que no lo está.
````

Queda así:

````text
# Carpeta donde el backup nocturno deja el sello `LAST_OK`. En el servidor lo corre
# root desde /etc/sigev/backup.sh (copia de deploy/backup/sigev-backup.sh), y el
# usuario `sigev` solo lo lee. La usa /admin/salud para avisar si los backups se
# cortaron. Sin definir, el panel dice "sin configurar" y no acusa un backup roto
# que no lo está; en el servidor, deploy/scripts/deploy.sh la exige.
````

**Línea 109.** `CRON_SECRET`: dónde está el crontab.

````text
hoy: # El crontab del VPS (seis líneas, con el backup) está en docs/11 Parte H.
````

Queda así:

````text
# Las cinco tareas van en el crontab del usuario `sigev` (deploy/cron/sigev.crontab)
# y el backup en el de root: docs/infra/runbook.md, 4.7 y 4.8. En el servidor el
# mismo secreto está en /srv/sigev/.cron-header, la cabecera que mandan las tareas.
````

#### `src/lib/admin/health-backup.ts`

**Línea 3.** el comentario de cabecera: quién escribe `LAST_OK`.

````text
hoy: // `scripts/backup.sh:39-41` escribe `LAST_OK` con un ISO-8601 UTC al terminar
````

Queda así:

````ts
// El backup nocturno (`deploy/backup/sigev-backup.sh`, que en el servidor corre root
// desde su copia `/etc/sigev/backup.sh`) escribe `LAST_OK` con un ISO-8601 UTC al terminar
````

**Línea 16.** el comentario de `BACKUP_FRESH_HOURS`.

````text
hoy: /** El backup corre a las 04:00 (`scripts/backup.sh:3`). 26 h en vez de 24 le dan
````

Queda así:

````ts
/** El backup corre a las 04:00 (la única línea del crontab de root: `/etc/sigev/backup.sh`,
 *  copia de `deploy/backup/sigev-backup.sh`). 26 h en vez de 24 le dan
````

#### `src/app/api/cron/accrual/route.ts`

**Líneas 1 a 2.** las dos primeras líneas del comentario de cabecera.

````text
desde: // POST /api/cron/accrual — lo dispara el crontab del VPS todos los días a las
hasta: // 00:30 (docs/11, crontab final de 6 líneas). ACTÚA sólo el día 1: la decisión
````

Queda así:

````ts
// POST /api/cron/accrual — lo dispara el crontab del usuario `sigev` todos los días a
// las 00:30 (deploy/cron/sigev.crontab). ACTÚA sólo el día 1: la decisión
````

- [ ] **Paso 2: Comprobar que en `src/` solo cambiaron comentarios**

```bash
git add docs/mapa/9-datos-infra-pruebas.md docs/mapa/6-mercadopago-crons-correo.md docs/mapa/10-estado-pendientes.md docs/mapa/README.md docs/03-arquitectura-e-infraestructura.md docs/05-flujos-funcionales.md docs/06-integracion-mercadopago.md docs/07-plan-de-etapas.md docs/08-seguridad-y-privacidad.md docs/09-relevamiento-vps.md README.md CLAUDE.md docs/proceso-de-trabajo.md .env.example src/lib/admin/health-backup.ts src/app/api/cron/accrual/route.ts
git diff --cached --stat -- src/
git diff --cached -U0 -- src/ | grep '^[+-]' | grep -v '^+++\|^---' | grep -vE '^[+-]\s*(//|/\*\*| \*)'
```

Esperado: el `--stat` lista exactamente dos archivos (`src/app/api/cron/accrual/route.ts` y `src/lib/admin/health-backup.ts`), y el último comando no muestra ninguna línea: todo lo que cambió empieza con `//`, `/**` o ` *`.

- [ ] **Paso 3: Comprobar el resto**

```bash
npx tsc --noEmit
npx vitest run tests/deploy-files.test.ts tests/admin-health.test.ts tests/admin-health-screen.test.ts 2>&1 | tail -n 5
grep -rn "scripts/backup\.sh\|crontab de 6 líneas\|Claude NO tiene SSH" docs/mapa CLAUDE.md README.md .env.example docs/proceso-de-trabajo.md src/
grep -n "el mismo freno 2" docs/proceso-de-trabajo.md
grep -c "^## Despliegue sin esperar a Mariano (desde la fase D de la mudanza)$\|^## El servidor es compartido$" docs/proceso-de-trabajo.md
grep -c "el crontab de root y el del usuario \`sigev\`" docs/proceso-de-trabajo.md
grep -c '^> \*\*Histórico\.\*\*' docs/03-arquitectura-e-infraestructura.md docs/08-seguridad-y-privacidad.md docs/09-relevamiento-vps.md
awk '{ sub(/\r$/, "") } p && $0 != "" { print FILENAME ":" FNR ": falta la línea en blanco después de la nota" } { p = /^> lo que rige y los comandos están en `docs\/infra\/runbook\.md`\.$/ }' docs/03-arquitectura-e-infraestructura.md docs/08-seguridad-y-privacidad.md docs/09-relevamiento-vps.md
```

Esperado: `tsc` sin salida; las pruebas en verde (los dos archivos de `admin-health` son los que usan `health-backup.ts`); el primer `grep` lista una sola línea, la de `docs/mapa/6-mercadopago-crons-correo.md` que dice "(antes `scripts/backup.sh`)"; el segundo no lista nada; el tercero dice `2`; el cuarto, `1` (el crontab de `sigev` está entre lo que sigue esperando a Mariano); el quinto, `4`, `2` y `5` notas; y el `awk` no lista nada (si lista una línea, a esa nota le falta la línea en blanco del final).

- [ ] **Paso 4: Revisión con Opus (Extra) y correcciones**

Subagente (`model: "opus"`, `effort: "xhigh"`) con la spec §5.2 y §9.4 a §9.8, y `git diff --cached`. Que recorra cada tabla de la spec fila por fila; que compare la sección "Despliegue sin esperar a Mariano" con el texto propuesto en la spec §9.8, letra por letra, salvo la viñeta "Lo demás que es compartido sigue esperando a Mariano", que tiene que ser la de la sección 13 de la spec (suma el crontab del usuario `sigev`); que compruebe que `docs/proceso-de-trabajo.md` y `CLAUDE.md` no se contradicen entre sí ni con el runbook; y que el párrafo nuevo de "Prioridad actual" no afirma que la mudanza del servidor ya se hizo.

- [ ] **Paso 5: Commit y push**

```bash
git commit -m "docs: code map, CLAUDE.md, working process and .env.example describe the sigev user and point to the server runbook; two source comments name the new backup and crontab"
git push
```

---

## Task 11: Verificación local (spec §10.2)

**Modelo:** Opus, esfuerzo Extra (difícil: hay que leer bien lo que pasa). **Files:** ninguno del repo. Los dos archivos de apoyo viven en el scratchpad de la sesión y no se commitean. El resultado va a `.superpowers/sdd/2026-11-27-mudanza-sigev/verificacion-local.md`, con la salida real.

### 11.A El ingreso con `-H 127.0.0.1` detrás de un proxy

Qué prueba: con la app escuchando solo en `127.0.0.1`, el `redirect()` de una server action (el ingreso) funciona. Next se pide a sí mismo la página de destino en `http://127.0.0.1:3006`; si no pudiera, escribiría `failed to get redirect response`.

- [ ] **Paso 1: Guardar el proxy en el scratchpad**

En el scratchpad de la sesión, carpeta `verificacion/`, archivo `proxy-nginx.mjs`. Manda a la app las mismas cabeceras que el Nginx del servidor (`deploy/nginx/vecinalciudadela.ar.conf`):

````js
// Un proxy mínimo que le manda a la app las mismas cabeceras que el Nginx del servidor
// (deploy/nginx/vecinalciudadela.ar.conf). Solo para la verificación local: no se commitea.
//   node proxy-nginx.mjs          escucha en 127.0.0.1:3080 y reenvía a 127.0.0.1:3006
import http from "node:http";

const PUERTO = 3080;
const APP = { host: "127.0.0.1", port: 3006 };

http
  .createServer((pedido, respuesta) => {
    const ip = pedido.socket.remoteAddress ?? "127.0.0.1";
    const host = pedido.headers.host ?? `localhost:${PUERTO}`;
    const cabeceras = {
      ...pedido.headers,
      host, // proxy_set_header Host $host
      "x-real-ip": ip, // proxy_set_header X-Real-IP $remote_addr
      "x-forwarded-for": ip, // proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for
      "x-forwarded-proto": "https", // proxy_set_header X-Forwarded-Proto https
      "x-forwarded-host": host, // proxy_set_header X-Forwarded-Host $host
    };
    delete cabeceras["cf-connecting-ip"]; // proxy_set_header CF-Connecting-IP ""
    const haciaLaApp = http.request({ ...APP, method: pedido.method, path: pedido.url, headers: cabeceras }, (deLaApp) => {
      respuesta.writeHead(deLaApp.statusCode ?? 502, deLaApp.headers);
      deLaApp.pipe(respuesta);
    });
    haciaLaApp.on("error", (error) => {
      respuesta.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      respuesta.end(`La app no contesta en 127.0.0.1:${APP.port}: ${error.message}\n`);
    });
    pedido.pipe(haciaLaApp);
  })
  .listen(PUERTO, "127.0.0.1", () => console.log(`proxy: http://localhost:${PUERTO} -> http://127.0.0.1:${APP.port}`));
````

- [ ] **Paso 2: Compilar y arrancar como en producción**

Con el servidor de desarrollo apagado. La dirección pública de este ensayo es la del proxy, así que se compila y se arranca con esa (una variable del entorno le gana al `.env`, que no se toca). Primero, que los dos puertos estén libres, y la compilación:

```bash
netstat -ano | grep -E ':(3006|3080) .*LISTENING'
AUTH_URL=http://localhost:3080 ALLOW_LOCALHOST_BASE_URL=1 npm run build 2>&1 | tail -n 5
```

Esperado: el `netstat` no lista nada y el build termina bien.

Después se arrancan dos procesos **en segundo plano** (cada uno en su propio comando de la herramienta, con la opción de correr en segundo plano: tienen que seguir vivos mientras se prueba). La app, con los argumentos exactos del ecosystem:

```bash
AUTH_URL=http://localhost:3080 ALLOW_LOCALHOST_BASE_URL=1 node node_modules/next/dist/bin/next start -p 3006 -H 127.0.0.1 > .superpowers/sdd/2026-11-27-mudanza-sigev/next-start.log 2>&1
```

Y el proxy:

```bash
node "PEGAR_LA_RUTA_DEL_SCRATCHPAD/verificacion/proxy-nginx.mjs"
```

Con los dos andando:

```bash
head -n 12 .superpowers/sdd/2026-11-27-mudanza-sigev/next-start.log
netstat -ano | grep -E ':(3006|3080) .*LISTENING'
```

Esperado: el log de arranque nombra `http://127.0.0.1:3006`, y `netstat` muestra `127.0.0.1:3006` y `127.0.0.1:3080` (nunca `0.0.0.0:3006` ni `[::]:3006`).

- [ ] **Paso 3: Las dos direcciones contestan**

```bash
curl -s -o /dev/null -m 10 -w 'directo %{http_code}\n' http://127.0.0.1:3006/ingresar
curl -s -o /dev/null -m 10 -w 'por el proxy %{http_code}\n' http://localhost:3080/ingresar
curl -s -o /dev/null -m 10 -w 'cron sin secreto %{http_code}\n' -X POST http://localhost:3080/api/cron/accrual
```

Esperado: `200`, `200` y `401`.

- [ ] **Paso 4: Ingresar por el proxy, en el navegador**

En el panel del navegador de la sesión, abrir `http://localhost:3080/ingresar` e ingresar con el usuario de prueba del seed, `admin.prueba@sigev.local`, y la contraseña `SEED_TEST_PASSWORD` del `.env` local (no se copia al chat ni al informe). Tiene que terminar en el panel (`/admin`).

Después:

```bash
grep -c 'failed to get redirect response' .superpowers/sdd/2026-11-27-mudanza-sigev/next-start.log
grep -ciE 'error|ECONNREFUSED' .superpowers/sdd/2026-11-27-mudanza-sigev/next-start.log
```

Esperado: `0` en el primero. **Ese es el criterio.** El segundo se informa tal cual, con las líneas que tenga.

Si el ingreso no termina en el panel, se lee el motivo antes de sacar conclusiones. Dos cosas son propias del ensayo y no de la app: el proxy manda `X-Forwarded-Proto: https` sobre una conexión que en la PC es `http`, y la contraseña es la del seed local. Lo que este paso busca es una sola cosa: que no aparezca `failed to get redirect response`. Si aparece, **se frena**: es el riesgo 1 de la spec, y hay que mostrárselo a Mariano antes de unir la rama.

- [ ] **Paso 5: Apagar todo y dejar la carpeta como estaba**

```bash
for p in $(netstat -ano | grep -E ':(3006|3080) .*LISTENING' | awk '{print $NF}' | sort -u); do taskkill //PID "$p" //F; done
netstat -ano | grep -E ':(3006|3080) .*LISTENING'
rm -rf .next
```

Esperado: `taskkill` cierra dos procesos y el segundo `netstat` no lista nada. El `.next` se borra porque quedó armado con `AUTH_URL=http://localhost:3080`: no sirve para el servidor de desarrollo ni para la Tarea 12, que compila de nuevo.

### 11.B El final de un volcado de verdad

Qué prueba: que el script previo reconoce el final de un volcado real de MariaDB 10.11 (las pruebas de la suite usan un `mysqldump` de mentira).

- [ ] **Paso 6: Un `mysqldump` que llama al del contenedor de desarrollo**

En el scratchpad, carpeta `verificacion/bin/`, archivo `mysqldump`:

````bash
#!/usr/bin/env bash
# mysqldump que llama al del contenedor de desarrollo (sigev-db), con el usuario y la clave
# de DATABASE_URL del .env local. Solo para la verificación local. No muestra el .env ni la clave.
set -euo pipefail
URL=$(sed -n 's/^DATABASE_URL=//p' "$SIGEV_ENV" | tail -n 1 | sed -e 's/\r$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/")
[ -n "$URL" ] || { echo "mysqldump de prueba: no hay DATABASE_URL en $SIGEV_ENV" >&2; exit 1; }
USUARIO=$(node -e 'process.stdout.write(decodeURIComponent(new URL(process.argv[1]).username))' "$URL")
CLAVE=$(node -e 'process.stdout.write(decodeURIComponent(new URL(process.argv[1]).password))' "$URL")
exec docker exec -e MYSQL_PWD="$CLAVE" sigev-db mysqldump -u"$USUARIO" "$@"
````

- [ ] **Paso 7: Correr el script previo contra la base de desarrollo**

```bash
V="PEGAR_LA_RUTA_DEL_SCRATCHPAD/verificacion"
docker ps --filter name=sigev-db --format '{{.Names}} {{.Status}}'
printf 'clave-de-prueba' > "$V/clave"
G=$(mktemp -d /tmp/sg-XXXXXX)
SIGEV_ENV="$PWD/.env" SIGEV_PREDEPLOY_DIR="$V/destino" SIGEV_BACKUP_PASS_FILE="$V/clave" GNUPGHOME="$G" PATH="$V/bin:$PATH" bash deploy/backup/sigev-backup-predeploy.sh
F=$(ls "$V"/destino/sigev-*.sql.gz.gpg | tail -n 1)
GNUPGHOME="$G" gpg --batch --quiet --no-symkey-cache --decrypt --passphrase-file "$V/clave" "$F" | gunzip | tail -n 1
gpgconf --homedir "$G" --kill gpg-agent; rm -rf "$G" "$V/destino" "$V/clave"
```

Esperado: `sigev-db Up …`; el script termina con `[backup-predeploy] OK …/destino/sigev-<fecha-hora>.sql.gz.gpg`; y la última línea del volcado es `-- Dump completed on <fecha y hora>`. No se muestra nada más del volcado: la base de desarrollo puede tener datos del padrón. La última línea borra el archivo y la clave de prueba.

`GNUPGHOME` va en `/tmp` a propósito: `gpg-agent` no arranca si la ruta de su carpeta es larga, y la del scratchpad lo es.

- [ ] **Paso 8: Escribir el informe**

`.superpowers/sdd/2026-11-27-mudanza-sigev/verificacion-local.md`, con: la salida real de los pasos 2, 3, 4 y 7; los dos conteos del paso 4; y si algo no dio lo esperado, qué y por qué. Anotar la tarea en `progress.md`. No hay commit: esta tarea no cambia el repo (`git status --short` tiene que salir vacío).

---

## Task 12: Revisión de toda la rama y verificación completa

**Modelo:** la revisión, Fable en esfuerzo Alto (`model: "fable"`, `effort: "high"`): la rama es sensible entera. Las correcciones, Opus en Extra. La verificación la corre la sesión principal, con la salida a la vista.

**Files:** los que la revisión mande corregir; `.superpowers/sdd/2026-11-27-mudanza-sigev/verificacion.md` (fuera de git).

- [ ] **Paso 1: Revisión de toda la rama con Fable (Alto)**

Despachar un subagente (`model: "fable"`, `effort: "high"`) con: la spec entera, este plan, `C:\git\vps-contabo\VPS.md`, y `git diff origin/main...HEAD` (más `git diff origin/main...HEAD --stat`). No se le pasan conclusiones: se le pide que busque. Qué tiene que mirar:

- `deploy/scripts/deploy.sh` y los dos scripts de backup, línea por línea, como alguien que los va a correr en un servidor compartido: qué pasa si un comando falla en cada punto, qué queda a medias, qué se muestra en pantalla.
- La **sección 4 del runbook**, bloque por bloque, contra "Lo que nunca se hace" de `VPS.md` y contra la regla de que root no ejecuta nada de `/srv/sigev`.
- Que la sección 3 del runbook tenga los mismos bloques que la spec §6 (el comando del Paso 6 de la Tarea 7 lo comprueba: se le pide que lo corra).
- Que lo que dicen `docs/10`, `docs/11`, T3, el mapa, `CLAUDE.md` y `docs/proceso-de-trabajo.md` sea lo que hacen los archivos de `deploy/`.
- Los 19 criterios de aceptación de la spec §12: cuáles quedan cubiertos por la rama y cuáles dependen del servidor.
- Que las pruebas prueben lo que dicen: que elija tres al azar, rompa lo que cuidan y vea si fallan.

Que devuelva hallazgos con archivo y línea, separados en "bloquea la unión" y "menor".

- [ ] **Paso 2: Correcciones con Opus (Extra), y otra revisión**

Cada hallazgo que bloquea se corrige (subagente `model: "opus"`, `effort: "xhigh"`), con su prueba primero si cambia un script o el runbook. Si una corrección toca un bloque de la sección 3 del runbook, **no se corrige el runbook: se le muestra a Mariano**, porque es cambiar la spec que aprobó. Después de las correcciones, otra pasada de Fable (Alto) sobre lo corregido, hasta que no queden hallazgos que bloqueen. Commit y push de las correcciones:

```bash
git status --short
git commit -m "fix(deploy): branch review findings"
git push
```

(Los archivos se agregan por nombre antes del commit. Si no hubo correcciones, no hay commit.)

- [ ] **Paso 3: Verificación completa (proceso, paso 6)**

Con la base de desarrollo andando (`docker start sigev-db`) y sin el servidor de desarrollo corriendo. Cada comando se corre y su final se copia al informe:

```bash
npm run lint 2>&1 | tail -n 5
npx tsc --noEmit; echo "tsc=$?"
npm test 2>&1 | tail -n 8
npx vitest run tests/deploy-files.test.ts 2>&1 | tail -n 6
npm run test:integration 2>&1 | tail -n 8
npm run build 2>&1 | tail -n 12
```

Esperado:
- `lint`: sin errores y sin avisos nuevos (ninguna variable sin usar en `tests/deploy-files.test.ts`).
- `tsc=0`.
- `npm test`: contra la línea de base del Paso 0.5, **un archivo más y 74 pruebas más**. En Windows: los pasados suben 72 y los salteados 2. Ninguna prueba de `deploy-files` puede decir `SE SALTEA: no se encontró`.
- `tests/deploy-files.test.ts` solo: **exactamente `Tests  72 passed | 2 skipped (74)`** en Windows (las dos salteadas son las de permisos). Una corrida con unas 30 salteadas (sin bash o sin gpg) **no vale aunque dé verde**: no corrió lo que prueba los scripts. Como no hay CI, lo que lo delata es el conteo.
- `test:integration`: igual que en la línea de base (esta rama no toca nada que esas pruebas miren).
- `build`: en verde, sin avisos nuevos. Después, `rm -rf .next` si se va a volver al servidor de desarrollo.

- [ ] **Paso 4: El diff de la rama contra la lista de archivos del plan**

```bash
git diff --stat origin/main...HEAD -- src/lib/treasury src/lib/mp prisma
git diff --stat origin/main...HEAD -- src/
git diff -U0 origin/main...HEAD -- src/ | grep '^[+-]' | grep -v '^+++\|^---' | grep -vE '^[+-]\s*(//|/\*\*| \*)'
git diff --name-status -M origin/main...HEAD | sort -k2
```

Esperado: el primero, **vacío**. El segundo, exactamente dos archivos: `src/app/api/cron/accrual/route.ts` y `src/lib/admin/health-backup.ts`. El tercero, vacío (solo comentarios). El cuarto, **exactamente** la lista de "Lista completa de archivos" del final de este plan, ni uno más ni uno menos. Un archivo fuera de la lista se justifica en el informe o se revierte.

- [ ] **Paso 5: La prueba en el navegador**

Esta rama no cambia ninguna pantalla. La prueba en el navegador es la de la Tarea 11 (el ingreso detrás del proxy): su informe se enlaza acá. Si la Tarea 12 corrigió `package.json`, el ecosystem o algo de `src/`, la Tarea 11.A se repite.

- [ ] **Paso 6: El informe**

Escribir `.superpowers/sdd/2026-11-27-mudanza-sigev/verificacion.md` con cada punto y su resultado real, incluidos los que fallaron y cómo se resolvieron: los seis comandos del Paso 3 con sus números; los cuatro del Paso 4; las mutaciones de las Tareas 2 a 7; el resultado de la Tarea 11; los hallazgos de la revisión de Fable y qué se hizo con cada uno; y la tabla de los 19 criterios de aceptación con lo que ya está cumplido y lo que depende del servidor. **Sin este informe en verde, la rama no se une.**

- [ ] **Paso 7: Avisar**

Aviso al teléfono de Mariano: la rama está revisada y verificada, y lo que sigue es unirla a `main` y empezar en el servidor, sin esperar su OK mientras todo dé verde ("Luz verde de Mariano"). Se le recuerda lo que solo puede hacer él: pegar la clave pública en GitHub en el paso A2 (la sesión se la deja lista y espera ahí), pedir que nadie publique desde A6 hasta el final de D, estar presente desde el corte (fase B) en adelante y probar el panel en B5; y que la fase C y el paso E3 van a esperar su sí en el momento. No se espera respuesta a este aviso para seguir con la Tarea 13.

---

# Parte 2. Unir, subir y la mudanza en el servidor

## Reglas de toda la Parte 2

- **De dónde salen los comandos.** De `docs/infra/runbook.md` **ya unido a `main`**, sección 3, copiando el bloque del paso que se nombra. Nunca de este plan, de la spec ni de memoria. Cada bloque dice en su primera línea dónde se corre.
- **Cada fase avanza solo en verde, sin esperar el OK de Mariano** ("Luz verde de Mariano", al principio del plan; spec, sección 13). Donde el runbook o este plan decían "con el OK de Mariano" para una fase de la 0 a la G, vale esto (salvo la fase C y el paso E3: ver el punto siguiente): se corre si la fase anterior quedó en verde, y **antes y después de cada fase se le manda el aviso al teléfono** con los bloques que se corren, qué cambia, si hay corte del sitio, si se toca algo compartido (la tabla que abre cada fase en el runbook) y cómo quedó.
- **Lo que sí lo espera a él:** pegar la clave pública en GitHub (A2), probar el panel (B5), y su sí en el momento para la fase C (explícito y aparte: `pm2 delete sigev` y `pm2 save` en el PM2 de root) y para E3 (el crontab de root). **Mientras Mariano no esté presente, la sesión llega como máximo hasta el primer bloque de A2** (generar la clave y mostrar su línea pública) y ahí espera. **El corte (fase B) y todo lo que viene después se hacen con Mariano presente.** La fase H (Tarea 24) conserva su OK sobre la lista exacta.
- **Si un bloque muestra un error o una línea que empieza con `FRENAR`, o una comprobación no da lo esperado**, no está en verde: no se sigue con el siguiente. Se lee, se le avisa a Mariano y se espera a que él diga cómo se sigue. Nada de improvisar un comando ni de "arreglar" un bloque del runbook sobre la marcha.
- **La foto del estado, antes y después de cada fase**, con el bloque de 3.0 (cambiando `ETAPA`: `0-antes`, `A-antes`, `A-despues`, …). El `diff` de las dos fotos de una fase tiene que mostrar **solo** lo que dice la tabla de 3.10 para esa fase. La foto de antes de una fase se compara además con la de después de la anterior: tienen que ser iguales. Cualquier otra diferencia: frenar y avisar.
- **La bitácora del kit** (`C:\git\vps-contabo\bitacora.md`, la entrada más nueva arriba, con la forma de las que ya tiene: fecha, sistema, con el OK de quién, qué cambió y cómo se deshace; en "con el OK de quién" va "luz verde de Mariano del 28/11/2026", y si él estaba presente o no; en la entrada de cierre de C y en la de E va además "con el sí de Mariano en el momento", con la hora). Las fases **B, C, E y F** tocan algo compartido y se anotan **dos veces**, cada una con commit y push del kit: antes de empezar (qué se va a tocar) y al terminar (qué cambió y su vuelta atrás). Las demás, una vez, al terminar. El commit del kit:

```bash
git -C /c/git/vps-contabo pull --ff-only
git -C /c/git/vps-contabo add bitacora.md VPS.md
git -C /c/git/vps-contabo commit -m "docs: bitácora, mudanza de SIGeV (fase PEGAR_FASE)"
git -C /c/git/vps-contabo push
```

- **El reloj.** Antes de cada fase que corta o despliega se mira la hora del servidor (`ssh vps-ciudadela 'date "+%d/%m/%Y %H:%M %Z"'`). Las tareas programadas corren a las 00:30, 03:17, 04:00, 07:30, 08:05 y 10:00. Con 30 minutos de margen antes y después de cada una, las ventanas libres son:

| Ventana libre | Sirve para |
|---|---|
| 01:00 a 02:47 | B, D, E3 (E1 también) |
| 04:30 a 07:00 | B, D, E3 (E1 solo desde las 05:00) |
| 08:35 a 09:30 | B, D, E3, E1 |
| 10:30 a 24:00 | B, D, E3, E1: es la ventana de trabajo normal |

- **Nunca el día 1** del mes: ni el corte (B) ni el despliegue (D). El script del corte y el bloque de D lo comprueban solos.
- **C el mismo día que B.** El servidor tiene un reinicio pendiente: sin la fase C, un reinicio levantaría los dos SIGeV.
- **E el mismo día que B y antes de las 04:00** siguientes. Si no se llega, antes de esa hora se corre el bloque "Solo si E no se va a hacer antes de las 04:00" de la fase E del runbook, y se le devuelve la lectura a `sigev` al empezar E.
- **F después de E**, nunca antes: cerrar `/api/cron/` con las tareas todavía llamando por el dominio las dejaría en 404.
- **Desde A6 hasta el final de D nadie publica ni cambia configuración en el panel.** Se lo pide Mariano a quien lo use, antes de A6, y se le avisa cuando termina D.
- **Nadie de esta tarea reinicia el servidor.**
- **Entre la unión a `main` y el final de la fase D, ninguna otra sesión une ni despliega**: el turno de código incluye todo esto. Se le avisa a la coordinadora al empezar.
- **Desde la Tarea 13, nadie corre `git pull` ni despliega en la carpeta vieja (`/root/dev/ciudadela`)**, pase lo que pase con la mudanza: `main` ya no tiene `deploy.sh` ni `scripts/backup.sh`, y traerlo ahí borraría el script que el crontab de root sigue corriendo a las 04:00 hasta la fase E. Esa carpeta se queda en `09f8560` hasta la fase H.
- Cada fase se anota en `progress.md` al terminar: hora del aviso a Mariano y si estaba presente, hora de inicio y de fin, si quedó en verde (o qué frenó), el `diff` de las fotos y el commit del kit.

Para un corte el mismo día: empezar la fase 0 con tiempo para que B caiga dentro de la ventana de 10:30 a 24:00 y E termine antes de las 03:00. Las fases 0 y A no cortan nada y se pueden hacer a cualquier hora (A6 carga la máquina unos minutos: mejor lejos de las tareas).

---

## Task 13: Unir la rama a `main` y subir

**Modelo:** la sesión principal.

- [ ] **Paso 1: Que `main` no se haya movido**

```bash
cd /c/git/ciudadela/.claude/worktrees/mudanza-sigev-af9655
git fetch origin
git log --oneline HEAD..origin/main
```

Esperado: nada. **Si `main` se movió**, no se sube: primero se une `origin/main` a la rama (`git merge origin/main`), se repite el Paso 0.2 (qué cambió y si pisa algún archivo de la lista), se vuelve a correr **la verificación completa** (Tarea 12, pasos 3 y 4, y la revisión de Fable sobre lo que haya cambiado), se sube la rama, y recién entonces se vuelve a este Paso 1.

- [ ] **Paso 2: Unir y subir**

Unir la rama es adelantar `main` hasta la punta de la rama, y eso solo se puede si `origin/main` es un ancestro de la rama. Se hace desde la carpeta de trabajo, sin tocar `C:\git\ciudadela`, que es de la coordinadora. El `fetch` va otra vez, pegado al `push`: entre el Paso 1 y este puede haber pasado tiempo.

```bash
cd /c/git/ciudadela/.claude/worktrees/mudanza-sigev-af9655
git status --short
git fetch origin
if git merge-base --is-ancestor origin/main HEAD; then
  echo "la rama contiene a origin/main: se adelanta main"
  git push origin HEAD:main
else
  echo "FRENAR: origin/main se movió y no es ancestro de la rama. No se subió nada: volver al Paso 1."
fi
git fetch origin
git log -1 --oneline origin/main
git rev-parse --short HEAD
```

Esperado: `git status` sin nada; `la rama contiene a origin/main: se adelanta main`; el `push` avanza `main` **sin forzar** (nunca `--force`: si lo rechaza, `main` se movió en ese instante, y se vuelve al Paso 1); y los dos últimos comandos muestran el mismo commit. Se anota en `progress.md`: es el que se va a clonar en el servidor.

- [ ] **Paso 3: Avisar a la coordinadora**

Que `origin/main` quedó en ese commit; que **su `main` local (`C:\git\ciudadela`) quedó atrás** de `origin/main`, porque la unión se hizo con `git push origin HEAD:main` desde la carpeta de trabajo: tiene que traerlo (`git pull --ff-only`) antes de abrir otra sesión desde ahí; que el turno sigue tomado hasta el final de la fase D; y que nadie una ni despliegue mientras tanto.

---

## Task 14: Fase 0. Condiciones (no cambia nada)

**OK:** no lleva: solo lee. Su resultado va en el aviso a Mariano; si todo da lo esperado, se sigue con la fase A sin esperar respuesta. **Corte:** no. **Compartido:** no.

- [ ] **Paso 1: Leer el kit**

`C:\git\vps-contabo\VPS.md` entero y las entradas de `C:\git\vps-contabo\bitacora.md` posteriores a la del 27/11/2026 de la clave de Ciudadela. Si alguna entrada nueva toca el PM2 de root, el crontab de root, Nginx o el puerto 3003 o 3006: se frena y se le muestra a Mariano antes de seguir.

- [ ] **Paso 2: Correr los dos bloques de "Fase 0. Condiciones"** del runbook (uno en la PC y uno en el servidor) y sacar la foto `0-antes` (bloque de 3.0).

Esperado, en la PC: `origin/main` es un commit posterior a `2fddbac`, y siete líneas `está deploy/…` y `está docs/infra/runbook.md`, ningún `FRENAR`. En el servidor: `active` cuatro veces; `pm2-logrotate`, `sir`, `cbinfra`, `hydro` y `sigev` en `online`; `LAST_OK` y el último `[backup] OK` del backup de las 04:00 más reciente (**si la fase 0 se corre antes de las 04:00, son los de ayer**: lo que importa es que `LAST_OK` tenga menos de 26 horas; la hora que guarda está en UTC, tres horas más que la del servidor); el commit `09f8560` y sin cambios locales; `*:3006` y nada en el 3003; y no existen el usuario `sigev`, `/srv/sigev` ni `/etc/sigev`.

La fecha y la hora que muestra el primer comando se anotan. **Que sea día 1, o que falten menos de 30 minutos para una tarea, no frena la fase 0 ni la A** (no cortan nada): frena el corte (B) y el despliegue (D), y el script del corte y el bloque de D lo comprueban solos.

- [ ] **Paso 3: Informar a Mariano**

Aviso al teléfono con el resultado, la hora del servidor y el plan del día (a qué hora caería el corte, que necesita que él esté). Si todo dio lo esperado, se sigue con la fase A sin esperar respuesta. **Vuelta atrás:** no hace falta.

---

## Task 15: Fase A. Preparación, con el sitio andando

**OK:** no se espera (luz verde): aviso a Mariano al empezar, con los bloques de A1 a A8. **La fase se detiene en A2 hasta que Mariano pegue la clave en GitHub.** **Corte:** no. **Compartido:** no (son todas altas). **Bitácora:** una entrada al terminar; además, **antes de A7**, el puerto 3003 se anota en el registro de puertos de `VPS.md` y en la bitácora ("3003: SIGeV, prueba de minutos el día del corte"), con commit y push del kit.

- [ ] **Paso 1: Foto `A-antes`** y compararla con `0-antes` (iguales).

- [ ] **Paso 2: A1 a A5**, cada uno con su bloque del runbook y su comprobación:

| Paso del runbook | Qué se comprueba antes de seguir |
|---|---|
| A1. Usuario y carpetas | `700 sigev` en las cuatro carpetas, `L` en `passwd -S`, sin grupo `docker` |
| A2. Clave de GitHub y clon | La huella de GitHub es la que dice el runbook. **Mariano pega la clave pública en GitHub como deploy key, sin escritura.** Después: el "Hi …", y `clon completo` con el mismo commit de `main` de la Tarea 13 |
| A3. Secretos | `600 sigev` en los dos archivos; `[400]` con `bad_force`; `401` sin la cabecera; y, si no es día 1, `[200]` con `skipped` |
| A4. Copias de root de los dos scripts de backup | Se leen las dos copias antes de instalarlas y se comparan con las del repo: tienen que ser iguales a `deploy/backup/sigev-backup.sh` y `deploy/backup/sigev-backup-predeploy.sh` del commit de la Tarea 13 (se le mandan a Mariano en el aviso). `/etc/sigev` en `755 root` y los dos scripts en `700 root` |
| A5. PM2 propio | `pm2-sigev`, `pm2-root` y `pm2-drmartin` en `active`; `pm2-sigev` `enabled`; `pm2-logrotate online` en el PM2 de `sigev` |

**En A2 la sesión espera a Mariano.** Se corre el primer bloque de A2 (genera la clave, comprueba la huella de GitHub y muestra la línea pública), se le manda esa línea en el aviso (es la clave pública: no es secreta), con dónde pegarla (repo `marianoarielperez/ciudadela`, Settings, Deploy keys, título `sigev-vps-deploy`, **sin** "Allow write access"), y **no se corre nada más** hasta que avise que la pegó. Si la sesión llegó hasta acá mientras Mariano dormía, acá termina lo que se hace sin él: se anota en `progress.md`, se saca una foto (`A-hasta-A2`: tiene que ser igual a `A-antes`, porque A1 y A2 no cambian ningún sitio, proceso, puerto ni servicio), se deja una entrada en la bitácora del kit, con commit y push ("SIGeV: fase A de la mudanza empezada; ya existen el usuario `sigev` y `/srv/sigev`, con su clave de GitHub; falta el resto de la fase. Vuelta atrás: `userdel -r sigev`"), para que las otras sesiones que trabajan en el servidor se enteren, y se espera. Cuando vuelve, se retoma con el `ssh -T` y el clon.

- [ ] **Paso 3: Pedirle a Mariano que avise que nadie publique** (desde ahora hasta el final de la fase D), y **A6. Dependencias, estado de la base y compilación**.

A6 corre desprendido de la sesión: se sigue con el `tail` del runbook. Termina cuando el log dice `Listo: compilación lista`. Tiene que decir `Database schema is up to date!`. Si dice `FRENAR` por una migración pendiente: no se sigue; es que `main` trae una migración que producción no tiene, y eso cambia el orden (se le muestra a Mariano).

- [ ] **Paso 4: Anotar el 3003 en el kit** (registro de puertos de `VPS.md` y bitácora), commit y push del kit. Después, **A7. Prueba en el puerto provisorio 3003**.

Esperado: `GET / 200`, `GET /ingresar 200`, el 3003 en `127.0.0.1:3003` mientras corre, y `3003 libre otra vez`. Al terminar, el 3003 vuelve a figurar libre en `VPS.md` (con la nota de que se usó unos minutos ese día): va en el commit del kit del final de la fase.

- [ ] **Paso 5: A8. Dejar preparados el crontab de `sigev`, el de root y el archivo de Nginx** (tres bloques, ninguno instala).

Esperado: el primero muestra las cinco líneas nuevas; el segundo, que se van las seis de hoy y queda la del backup con la ruta nueva; el tercero termina en `OK: la única diferencia es la location nueva`. Los tres resultados se guardan para mostrárselos a Mariano en las fases E y F.

- [ ] **Paso 6: Foto `A-despues`, comparar, bitácora y aviso**

`diff` de `A-antes` y `A-despues`: solo aparecen la sección "PM2 de sigev" con `pm2-logrotate online` y `pm2-sigev active` en "Servicios". Entrada en la bitácora (todo lo que se creó, y su vuelta atrás: la fila "Fase A" de 3.11), `VPS.md` con el 3003 libre otra vez, commit y push del kit.

**Qué se le informa a Mariano:** que está todo preparado y nada de lo que existía cambió; el resultado de A7 (la app nueva levanta) y de A8 (las tres diferencias); y a qué hora se propone el corte. Aviso al teléfono.

**Vuelta atrás de la fase A:** la fila "Fase A, en cualquier paso" de 3.11 del runbook, y Mariano borra la deploy key nueva en GitHub.

---

## Task 16: Fase B. El corte

**OK:** no se espera (luz verde), pero **Mariano tiene que estar presente**: sin él no se empieza el corte, porque B5 necesita que entre al panel. Aviso al empezar, con el script del corte. **Corte:** de 10 a 30 segundos (B1 a B4), más 5 a 10 segundos en B6. Si la app nueva no levanta, vuelve sola la vieja: de 1 a 2 minutos. **Compartido:** el PM2 de root (`pm2 stop sigev`, solo ese nombre). **Bitácora:** antes y después.

- [ ] **Paso 1: Antes de empezar**

Mariano confirma que está y que puede entrar al panel en los próximos minutos. La hora del servidor (dentro de una ventana libre, no día 1). Foto `B-antes`, igual a `A-despues`. Entrada en la bitácora ("SIGeV: corte; se detiene `sigev` en el PM2 de root"), commit y push del kit. Aviso al teléfono de que empieza.

- [ ] **Paso 2: B0. Backup previo de la base**

Esperado: `[backup-predeploy] OK` con la ruta de un archivo en `/var/backups/sigev-predeploy/`. Si falla, no se sigue.

- [ ] **Paso 3: B1 a B4. El script del corte**

Se corre el bloque del runbook, que deja el corte en `/root/sigev-corte.sh` y lo lanza desprendido de la sesión. Se sigue con su `tail`. Termina de una de cuatro formas:

| Última línea del log | Qué pasó | Qué se hace |
|---|---|---|
| `Listo: GET / 200 con la app nueva` | El corte se hizo | Seguir con B5 |
| `FRENAR: …` sin "Vuelta atrás" antes | Una guarda frenó: no se cambió nada | Leer el motivo, avisar |
| `FRENAR: el corte no se hizo y volvió el SIGeV viejo …` | La app nueva no contestó y el script volvió solo al viejo | Avisar a Mariano; no se reintenta sin entender por qué (`pm2 logs` del PM2 de `sigev`) |
| `FRENAR YA: …` | El viejo tampoco contesta: el sitio está caído | **Avisar a Mariano en el acto**, al teléfono, y correr la vuelta atrás de la fase B del runbook |

- [ ] **Paso 4: B5. Verificación**

Los bloques de B5 (en el servidor y en la PC). Esperado: `pm2-logrotate` y `sigev` en `online` en el PM2 de `sigev`; en el de root, `sir`, `cbinfra` y `hydro` en `online` y `sigev` en `stopped`; el 3006 solo en `127.0.0.1`; 200 y 200; 401 sin secreto; `[400]` con la cabecera; `[200]` con `skipped` si no es día 1; 200 por Nginx; 200 la imagen de una noticia; `escritura OK`; `LAST_OK` con la fecha del último backup de las 04:00 (lo que importa acá es que `sigev` lo pueda leer); y nada nuevo en el log de errores.

**Mariano** entra al panel, abre Salud (la tarjeta del backup tiene que decir que está al día, no "sin permiso") y descarga un recibo en PDF. Después se corre el último bloque de B5: el conteo de `failed to get redirect response` tiene que dar `0`.

- [ ] **Paso 5: B6. Prueba de reinicio**

Esperado: los tres servicios `active`, `sigev online` con un número de proceso nuevo, 200 y 200, y `127.0.0.1:3006`.

- [ ] **Paso 6: Foto `B-despues`, comparar, bitácora y aviso**

`diff` de `B-antes` y `B-despues`: en "PM2 de root", `sigev` pasa de `online` a `stopped`; en "PM2 de sigev" aparece `sigev online`; en "Puertos en escucha", `*:3006` pasa a `127.0.0.1:3006`. Los demás sitios, con el mismo código y la misma versión de HTTP. Entrada en la bitácora (qué cambió y la vuelta atrás de la fase B), commit y push del kit.

**Qué se le informa a Mariano:** cuánto duró el corte (las dos horas del log), el resultado de B5 y B6, y que sigue la fase C, el mismo día y con él presente. Aviso al teléfono.

**Vuelta atrás de la fase B** (mientras no se hizo la C): el bloque "Vuelve al SIGeV viejo. Se puede correr más de una vez." del runbook. Si algo de B5 o B6 falla, se corre ese bloque y se avisa.

---

## Task 17: Fase C. Sacar a SIGeV del PM2 de root

**OK:** **el sí de Mariano, explícito y aparte, en el momento** (decisión del 27/11; la luz verde no lo cubre: "Luz verde de Mariano", al principio del plan). La fase conserva entera su comprobación previa y se hace **el mismo día que B, con Mariano presente**, y recién cuando B5 y B6 pasaron y él probó el panel. Aviso al empezar. **Corte:** no. **Compartido:** el PM2 de root (`pm2 delete sigev` y `pm2 save`, que `VPS.md` prohíbe como rutina: es un paso único). **Bitácora:** antes y después.

- [ ] **Paso 1: Antes de empezar**

Foto `C-antes`, igual a `B-despues`. Entrada en la bitácora ("SIGeV: `pm2 delete sigev` y `pm2 save` en el PM2 de root, paso único"), commit y push del kit. Se le mandan a Mariano los bloques de C1 y C2 en el aviso, y **no se corre nada hasta su sí**. La comprobación previa es C1 y la guarda del propio bloque de C2 (la lista viva del PM2 de root tiene que ser exactamente la conocida): si cualquiera de las dos dice `FRENAR`, no se toca nada y se le avisa.

- [ ] **Paso 2: C1. Comprobar y guardar una copia**

Esperado: `sir`, `cbinfra` y `hydro` en `online`, `sigev stopped`, y la copia del mismo tamaño que el original. Si dice `FRENAR` porque alguno no está `online`: no se sigue (un `pm2 save` guardaría ese estado).

- [ ] **Paso 3: C2. Sacarlo y guardar la lista**

Esperado: los nombres de la lista guardada son `cbinfra`, `hydro` y `sir`, y el `diff` muestra solo la línea de `sigev stopped` que se fue: los otros tres siguen con el mismo número de proceso.

- [ ] **Paso 4: Foto `C-despues`, comparar, bitácora y aviso**

`diff`: en "PM2 de root" desaparece la línea `sigev stopped`, y nada más. Entrada en la bitácora (qué cambió; la vuelta atrás es la de la fase C, y el residuo conocido: `/root/.pm2/dump.pm2.bak` y la copia de C1), commit y push del kit.

**Qué se le informa a Mariano:** que el PM2 de root quedó con `sir`, `cbinfra` y `hydro`, sin reinicios, y que un reinicio del servidor ya no levantaría el SIGeV viejo. Aviso al teléfono.

**Vuelta atrás después de la C:** el bloque "Vuelve al SIGeV viejo después de la fase C." del runbook.

---

## Task 18: Fase D. Primer despliegue completo con el script nuevo

**OK:** no se espera (luz verde); con Mariano presente, como todo desde el corte. Aviso al empezar. A más de 30 minutos de una tarea programada y nunca el día 1. **Corte:** el sitio puede dar errores de 1 a 3 minutos mientras compila; quien tenga el panel abierto tiene que recargar. **Compartido:** no. **Bitácora:** una entrada al terminar.

- [ ] **Paso 1: Foto `D-antes`**, igual a `C-despues`. La hora del servidor.

- [ ] **Paso 2: El bloque de la fase D** (es el de desplegar de 4.1, tal cual: sus guardas, el backup previo y `deploy.sh` con `nohup`), y seguirlo con su `tail`.

Si termina en `FRENAR` por una de sus guardas (día 1, a menos de 30 minutos de una tarea, fuera de `main`, un despliegue en curso), no se cambió nada y no corrió el backup previo. Si en cambio corta en el backup previo porque ya hay uno de ese mismo minuto, no dice `FRENAR` (dice `[backup-predeploy] ya existe …`) y tampoco se cambió nada: se espera un minuto y se vuelve a correr, como dice 4.1. Esperado: `[backup-predeploy] OK …`, y el log termina en una línea `Listo: <commit> desplegado; …`, con el commit de `main` de la Tarea 13. Antes, en el log: `GET / 200`, `GET /ingresar 200`, `POST /api/cron/accrual 401`, `POST /api/cron/accrual?force=no 400` y `Escucha en 127.0.0.1:3006`.

Si el log termina en un error:
- **antes de `==> Dependencias`** (casi siempre, el `.env`: falta `UPLOADS_DIR`, `RECEIPTS_DIR` o `BACKUP_DIR`, o no es una ruta absoluta): no se cambió nada y el sitio sigue con lo de la fase B. El `.env` lo corrige Mariano (runbook, 4.6) y se vuelve a correr el bloque. **No hay un chequeo previo de `BACKUP_DIR` en las fases anteriores, a propósito** (decisión del 28/11/2026; spec, sección 13): nadie leyó el `.env` del servidor, y si le falta esa variable se sabe acá, con el script frenado sin cambiar nada. En ese caso se le pide a Mariano que la agregue (`BACKUP_DIR=/var/sigev/backups`).
- **después**: la fila "Fase D falló" de 3.11.

Un caso que se cruza con la regla de las 04:00: si antes de D se corrió el bloque "Solo si E no se va a hacer antes de las 04:00" (la carpeta de backups quedó sin lectura para `sigev`), `deploy.sh` frena sin cambiar nada con `sigev no puede leer la carpeta de BACKUP_DIR` (comprobado en la revisión del plan, con un usuario `sigev` de verdad). No es un error del `.env`: D se hace con esa lectura devuelta, o sea, antes de sacarla o después del backup de las 04:00, con el bloque que la devuelve.

- [ ] **Paso 3: Comprobar en producción, en solo lectura**

El bloque "Después se comprueba en producción" de 4.1 del runbook (en el servidor y en la PC). Mariano recarga el panel y entra.

- [ ] **Paso 4: Foto `D-despues`, comparar, bitácora y aviso**

`diff` de `D-antes` y `D-despues`: **nada**. Entrada en la bitácora: el primer despliegue con `deploy/scripts/deploy.sh`, el commit, y que desde ahora rige "Despliegue sin esperar a Mariano" de `docs/proceso-de-trabajo.md`. Commit y push del kit.

**Qué se le informa a Mariano:** que el circuito de despliegue nuevo anduvo de punta a punta; que **ya se puede volver a publicar y a cambiar configuración en el panel**; y que siguen la fase E (antes de las 04:00) y la F. Se le avisa a la coordinadora que el despliegue terminó (el turno sigue tomado hasta cerrar F). Aviso al teléfono.

**Vuelta atrás:** la fila "Fase D falló" de 3.11.

---

## Task 19: Fase E. Tareas programadas y backup

**OK:** E1, E2 y E4 no lo esperan (luz verde); **E3 espera el sí de Mariano en el momento**, con las diferencias de los dos crontabs a la vista (cambia el crontab de root). Con Mariano presente. Aviso al empezar, con esas diferencias. **El mismo día que el corte y antes de las 04:00.** A más de 30 minutos de cualquier tarea programada, y el backup a mano nunca entre las 03:00 y las 05:00. **Corte:** no. **Compartido:** el crontab de root y el backup de `cbinfra` y `sir_database`. **Bitácora:** antes y después.

- [ ] **Paso 1: Antes de empezar**

La hora del servidor. Foto `E-antes`, igual a `D-despues`. Si se había corrido el bloque que le saca a `sigev` la lectura de la carpeta de backups, ahora se corre el que se la devuelve. Entrada en la bitácora ("SIGeV: cambia el crontab de root; queda solo la línea del backup, con `/etc/sigev/backup.sh`"), commit y push del kit.

- [ ] **Paso 2: E1. Probar el backup nuevo con la línea vieja todavía instalada**

El bloque que lo lanza, su `tail`, y el bloque de comprobaciones. Esperado: `[backup] OK` con la fecha en el log, y el bloque de comprobaciones termina en `OK: los cuatro .gpg de hoy están en el servidor (600 root) y en Drive, no quedó nada en claro y sigev lee LAST_OK (644)`. **Es la primera vez que los permisos se comprueban en el servidor** (en Windows esas pruebas se saltean; la revisión del plan corrió el script en un contenedor Ubuntu 22.04 y dieron bien, pero con un gpg de mentira). El backup y sus comprobaciones se hacen sin cruzar la medianoche del servidor: el bloque de comprobaciones busca los archivos con la fecha del día en que se lo corre. Si algo falla, no se sigue con E2: el crontab queda como está y el backup de las 04:00 sigue siendo el viejo.

- [ ] **Paso 3: E2. Copia del crontab de root.** Esperado: `600 root`.

- [ ] **Paso 4: E3. Instalar los dos crontabs en el mismo bloque**

Antes se vuelven a correr los **dos primeros** bloques de A8 y se le mandan a Mariano sus diferencias. Tienen que ser las mismas de la fase A (las cinco líneas nuevas en el de `sigev`; en el de root, se van las seis de hoy y queda la del backup): si alguna cambió, no está en verde. Con su sí, el bloque de E3. Esperado: el crontab de `sigev` con las cinco líneas de `deploy/cron/sigev.crontab`; el de root, solo la línea del backup con `/etc/sigev/backup.sh`; y ningún `.gpg` fuera de `600`.

- [ ] **Paso 5: E4. Probar la cabecera y una tarea a mano**

Esperado: `[400]` con `bad_force`; y, si no es día 1, la fecha y `{"skipped":"not_first_day"} [200]` en el log del devengo.

- [ ] **Paso 6: Foto `E-despues`, comparar, bitácora y aviso**

`diff`: cambia la huella `crontab-root`, y nada más (la de `crontab-drmartin` queda igual). Entrada en la bitácora (qué cambió; la vuelta atrás de E; y la nota de que el comentario del temporizador del backup de drmartin, que dice que esquiva "03:17 y 04:00 en el crontab de root", quedó viejo a medias: las 03:17 ahora están en el crontab de `sigev`). Commit y push del kit.

**Qué se le informa a Mariano:** que las tareas y el backup ya corren con la estructura nueva, y que **mañana después de las 10:00 se revisan los cinco logs** (Tarea 23). Aviso al teléfono.

**Vuelta atrás:** el bloque de vuelta atrás de E3 del runbook. Si la fase F ya se hizo, antes hay que deshacer F2. Con el script viejo de vuelta, antes de las 04:00 se le saca a `sigev` la lectura de la carpeta de backups.

---

## Task 20: Fase F. Nginx: dos cambios, solo en archivos de SIGeV

**OK:** no se espera (luz verde); con Mariano presente. **Antes, la revisión de un subagente con Fable en esfuerzo Alto: si encuentra algo, no está en verde y la fase no empieza.** Aviso al empezar. **Corte:** no (Nginx se recarga, no se reinicia). **Compartido:** Nginx: la recarga es para todos los sitios. **Bitácora:** antes y después.

- [ ] **Paso 1: Revisión con Fable (Alto) antes de empezar**

Subagente (`model: "fable"`, `effort: "high"`) con: `C:\git\vps-contabo\VPS.md`, la fase F del runbook entera (F0 a F4 y sus vueltas atrás), `deploy/nginx/vecinalciudadela.ar.conf`, el resultado del tercer bloque de A8 (la diferencia con el archivo del servidor) y las últimas entradas de la bitácora. Que revise el diff y la secuencia exacta de comandos contra `VPS.md` y diga si se puede aplicar: que solo se tocan archivos de SIGeV, que hay copia antes, `nginx -t` antes de cada recarga, que se recarga y no se reinicia, y qué pasa con los demás sitios en cada paso. Si encuentra algo, la fase no empieza: se le muestra a Mariano y se espera.

- [ ] **Paso 2: Antes de empezar**

Foto `F-antes`, igual a `E-despues`. Entrada en la bitácora ("SIGeV: cambia `vecinalciudadela.ar` en Nginx y se da de baja `sigev.redaccion.ar`; dos recargas"), commit y push del kit.

- [ ] **Paso 3: F0. Copia y comprobaciones previas**

Esperado: la copia en `-rw------- root`; `nginx -t` dice `test is successful`; y en el `grep` hay líneas con `http2` de sitios que no son `sigev.redaccion.ar`. Después, el bloque que prueba la guarda de cambios sin recargar: tiene que mostrar una hora creíble y el `find` no tiene que listar nada. **Si lista algo, hay cambios de otra sesión sin recargar: frenar y avisar.** Si la guarda no sirve, se anota: en F2 y en F4 se usa la comparación a ojo que describe el runbook.

- [ ] **Paso 4: F1. Medir antes.** Se anota el código del webhook (se espera 400) y el del cron (401).

- [ ] **Paso 5: F2. Instalar el `vecinalciudadela.ar` nuevo**

Primero se vuelve a correr el tercer bloque de A8 (tiene que terminar otra vez en `OK: la única diferencia es la location nueva`). Después el bloque que instala: termina en `OK: la nueva pasa nginx -t. …`. Después, el bloque que recarga, con su guarda: lo único que cambió en `/etc/nginx` tiene que ser el archivo de SIGeV.

- [ ] **Paso 6: F3. Comprobar**

Esperado, desde el servidor: 404 el cron por Nginx, 401 el cron directo, el webhook con el mismo código de F1, 200 la raíz. Desde la PC: 404 (o 403 si contesta Cloudflare: en ese caso vale la comprobación del servidor) y 200.

- [ ] **Paso 7: F4. Dar de baja `sigev.redaccion.ar`**

Esperado: el bloque termina sin `FRENAR` y el `curl` da `000`. **Mariano** mira después en Cloudflare si `sigev.redaccion.ar` tiene un registro DNS propio: si lo tiene, lo borra; si resuelve por el comodín `*.redaccion.ar`, no se toca nada.

- [ ] **Paso 8: Foto `F-despues`, comparar, bitácora y aviso**

`diff`: desaparecen las líneas de `sigev.redaccion.ar` en "Sitios" y su enlace en "Nginx: conf.d y sites-enabled", y nada más: **todos los demás sitios con el mismo código y la misma versión de HTTP**. Entrada en la bitácora (qué cambió, dónde quedaron la copia de `/etc/nginx` y la anterior del archivo, y la vuelta atrás de F2 y de F4). Commit y push del kit.

**Qué se le informa a Mariano:** que `/api/cron/` ya no existe desde internet y que el sitio viejo de prueba ya no muestra el productivo; lo de Cloudflare que le queda mirar; y que la mudanza del servidor está hecha salvo el retiro de lo viejo, a los 7 días. Aviso al teléfono.

**Vuelta atrás:** las dos de la fase F del runbook (la de F2 y la de F4). La de F2 se hace con el bloque de la vuelta atrás de 4.9 del runbook, como dice F2: elige sola la copia anterior más nueva del archivo (la que guardó el bloque que instala), frena si no hay ninguna y, antes de tocar nada, corre la guarda de cambios de otros sin recargar. No hay nada que completar a mano. Ojo: desde F2, volver al crontab viejo de root exige deshacer F2 primero.

---

# Parte 3. Cierre

## Task 21: Fase G. Dejarlo anotado en el kit del servidor

**OK:** no cambia el servidor. Los cambios del kit se le mandan a Mariano en el aviso (el `git diff`), y se suben sin esperar respuesta si el relevamiento no muestra ningún secreto ni dato personal (luz verde). **Files:** en `C:\git\vps-contabo` (otro repo): `VPS.md`, `bitacora.md` y un relevamiento nuevo en `relevamientos/`.

- [ ] **Paso 1: `VPS.md`**, con lo que dice la spec §9.9 (y su sección 13, punto 14), punto por punto:

| Parte de `VPS.md` | Qué cambia |
|---|---|
| "Reglas de trabajo", regla 1 ("Cualquier cambio en el servidor se hace … con su OK explícito") | Nombra la excepción de SIGeV desde la fase D: lo que "Despliegue sin esperar a Mariano" (`docs/proceso-de-trabajo.md` del repo de Ciudadela) deja salir solo, como ya pasa en los hechos con drmartin, que despliega sin esperar a Mariano. El `CLAUDE.md` global de Mariano dice lo mismo que la regla 1 y solo él puede cambiarlo: se le avisa en el aviso de esta fase |
| "El servidor", fila "Usuarios con shell" | `root`, `drmartin` y `sigev` |
| Inventario, fila de SIGeV | Dominios `vecinalciudadela.ar` (y `www`), sin `sigev.redaccion.ar`. Cómo corre: usuario `sigev`, PM2 propio `pm2-sigev`. Puerto 3006 en `127.0.0.1`. Datos: MariaDB `sigev` y `/var/sigev`; crontab de `sigev` con las cinco tareas por `127.0.0.1` y `/srv/sigev/.cron-header`; el backup en el crontab de root. En el servidor: `/srv/sigev` y `/etc/sigev`. Runbook: `docs/infra/runbook.md` |
| El párrafo "El backup de SIGeV no es solo de SIGeV" | Ahora es `/etc/sigev/backup.sh` (copia de root de `deploy/backup/sigev-backup.sh`), en la única línea del crontab de root; las otras cinco tareas pasaron al crontab de `sigev` |
| El párrafo de `pm2-logrotate` | También en el PM2 de `sigev` |
| Registro de puertos | El 3006 escucha en `127.0.0.1` y ya no depende de ufw. El 3003, libre, con la nota de que SIGeV lo usó unos minutos el día del corte |
| "Lo que nunca se hace", PM2 como root | El PM2 de root es de CB Infra, Hydro y sir (ya no de SIGeV) |
| "Lo que nunca se hace", Sistema | `/root/.config/rclone/` lo usa el backup de `/etc/sigev/backup.sh`, que respalda también CB Infra y sir: sigue sin tocarse |
| Hallazgo 3 | Las apps del PM2 de root que escuchan en todas las interfaces son las de 3002, 3004 y 3005 |
| Hallazgo 7 | Cerrado, con la fecha |
| "HTTP/2 es del puerto" | La lista de sitios que piden `http2` ya no tiene `sigev.redaccion.ar` |
| La primera línea ("Relevamiento más reciente") | Apunta al relevamiento nuevo |

- [ ] **Paso 2: La bitácora**

Revisar que estén todas las entradas de la mudanza, cada una con su vuelta atrás: una de antes y otra de después para B, C, E y F; una para 0/A, D y G; la del 3003 antes de A7. Y que el 3003 figure libre otra vez.

- [ ] **Paso 3: El relevamiento nuevo**

```bash
HOY=$(date +%F)
ssh vps-ciudadela 'bash -s' < /c/git/vps-contabo/scripts/relevamiento.sh > "/c/git/vps-contabo/relevamientos/$HOY.md"
grep -ciE 'bearer|password|passwd=|token|secret' "/c/git/vps-contabo/relevamientos/$HOY.md"
```

Se lee el archivo entero antes de subirlo, para confirmar que no quedó ningún secreto ni dato personal a la vista. El `grep` es una ayuda, no la comprobación: lo que encuentre se mira línea por línea (nombres de archivos como `.sigev-cron-secret` pueden aparecer; valores, no).

- [ ] **Paso 4: Mandarle a Mariano el `git diff` del kit, y subirlo**

```bash
git -C /c/git/vps-contabo diff --stat
git -C /c/git/vps-contabo add VPS.md bitacora.md "relevamientos/$(date +%F).md"
git -C /c/git/vps-contabo commit -m "docs: SIGeV mudado al usuario sigev (PM2, crontab y carpeta propios); relevamiento"
git -C /c/git/vps-contabo push
```

---

## Task 22: Cierre en el repo, memorias y aviso

**Modelo:** la sesión principal (son documentos: el texto final lo revisa un subagente Opus en Extra). **Files:** `docs/mapa/README.md`, `docs/mapa/10-estado-pendientes.md`, `CLAUDE.md`.

- [ ] **Paso 1: Lo que la realidad cambió**

Comparar lo que pasó en el servidor con lo que dicen el runbook, T3 y el mapa. Si algo salió distinto de lo escrito (un paso que hubo que hacer de otra forma, la guarda de F0 que no sirvió, una migración que entró en D), se corrige el documento que lo dice mal y se anota en `progress.md`. **Un cambio en un bloque del runbook lleva su prueba** y vuelve a pasar por `npm test`.

- [ ] **Paso 2: `docs/mapa/`**

En `docs/mapa/README.md`, la columna "Al día hasta" de los mapas 6, 9 y 10 pasa a decir el commit de `main` de la Tarea 13. En `docs/mapa/10-estado-pendientes.md`, se agregan a la tabla de estado y a los pendientes operativos: la mudanza (hecha, con su fecha) y lo que queda (la fase H a los 7 días; mirar los logs de las corridas mensuales; `scripts/fix-withdrawal-reasons.ts`, que sigue pendiente y ahora se corre como dice el runbook, 4.10; y el comentario de `src/app/api/cron/digest/route.ts:8`, que todavía nombra `/var/log/sigev-cron.log`, para corregirlo en una tarea aparte).

- [ ] **Paso 3: "Prioridad actual" de `CLAUDE.md`**

Se reemplaza el párrafo que agregó la Tarea 10 ("La **mudanza de SIGeV a un usuario propio** … (spec §13.9).") por uno con lo que pasó: la fecha del corte y cuánto duró; que SIGeV corre como `sigev` desde ese día; que el primer despliegue con `deploy/scripts/deploy.sh` terminó en `Listo:` y desde entonces rige "Despliegue sin esperar a Mariano"; que el crontab quedó partido en cinco líneas de `sigev` y una de root; que `/api/cron/` devuelve 404 desde internet y `sigev.redaccion.ar` está dado de baja; y **lo que queda**: la fase H (el retiro de lo viejo) en la fecha exacta, con sus condiciones. **El párrafo nuevo conserva, hasta la fase H, la regla de que nadie corre `git pull` ni despliega en `/root/dev/ciudadela`**: hasta entonces esa carpeta es la vuelta atrás al SIGeV viejo (spec §5.3 y §13.9). Y se actualiza la línea "Estado comprobado" con el commit de `main` y la fecha, sin el "salvo la mudanza, más abajo" que le sumó la revisión de la Tarea 10.

- [ ] **Paso 4: Unir, subir y desplegar el cierre**

Es solo documentación. Se commitea en la rama, se une a `main` y se sube como en la Tarea 13:

```bash
git add docs/mapa/README.md docs/mapa/10-estado-pendientes.md CLAUDE.md
git commit -m "docs: the move to the sigev user is done: state, what is left and where the commands live"
git push
git fetch origin
git merge-base --is-ancestor origin/main HEAD && git push origin HEAD:main
```

Si el último comando no sube nada, es que `origin/main` se movió (otra sesión unió algo después de la fase D): se une a la rama (`git merge origin/main`), se mira qué entró y se repite el bloque desde `git push`. Nunca `--force`.

No hace falta desplegar por un cambio de documentación: entra con el próximo despliegue.

- [ ] **Paso 5: Las memorias de la sesión**

En `C:\Users\Mariano\.claude\projects\C--git-ciudadela\memory\`: una memoria nueva con el estado de la mudanza (qué quedó dónde, la fecha del corte, la fecha de la fase H y sus condiciones), su línea en `MEMORY.md`, y se corrigen las que quedaron viejas: `sigev-acceso-vps.md` (el PM2 de root ya no es de SIGeV; `pm2 save` resuelto) y `sigev-comandos-vps-no-inventar.md` (los comandos se copian de `docs/infra/runbook.md`).

- [ ] **Paso 6: Aviso a la coordinadora**

Con el commit de `origin/main` (su `main` local quedó atrás otra vez: `git pull --ff-only`), que la mudanza está hecha salvo la fase H, la fecha de la fase H, y que el turno queda libre. La carpeta de trabajo no se borra todavía si la Tarea 23 la necesita (tiene las fotos y el avance, en `.superpowers/sdd/2026-11-27-mudanza-sigev/`); se borra después.

---

## Task 23: La mañana siguiente y las corridas mensuales

**Modelo:** la sesión principal (o una sesión nueva: solo lee). **OK:** no hace falta, solo lee.

- [ ] **Paso 1: La mañana siguiente a la fase E, después de las 10:00**

El segundo bloque de E4 del runbook ("A la mañana siguiente…"). Esperado: en los cinco logs de `/srv/sigev/logs/`, la fecha de hoy y la respuesta, y `código entre corchetes: OK` en los cinco; y `[backup] OK` de las 04:00 en `/var/log/sigev-backup.log`. **Acá se ve por primera vez si el porcentaje del crontab le llega bien a `curl`.** Si algún log dice `FRENAR` o termina en `[\%{http_code}]`, las tareas corrieron igual pero se perdió el código: se le muestra a Mariano; no se toca el crontab sin su OK.

Mariano abre `/admin/salud`: las cinco tareas y el backup, sin alertas nuevas.

- [ ] **Paso 2: Si el corte fue antes del 30/11/2026 a las 10:00: el recordatorio de ese día**

El 30/11/2026 es el último día del mes: el recordatorio de las 10:00 actúa. Ese día, después de las 10:30:

```bash
ssh vps-ciudadela 'sudo -u sigev -H tail -n 2 /srv/sigev/logs/cron-reminder.log'
```

Esperado: la fecha del 30/11 y el resumen de la corrida (no `skipped`), con `[200]` (o `[207]` si algún envío falló: se mira en `/admin/salud`). Si la fase E todavía no se había hecho ese día, la corrida está en `/var/log/sigev-cron.log`. Si no corrió, está la escotilla del runbook, 4.7, con el OK de Mariano (manda correos).

- [ ] **Paso 3: El devengo del 01/12/2026**

El 01/12/2026 después de las 01:00:

```bash
ssh vps-ciudadela 'sudo -u sigev -H tail -n 2 /srv/sigev/logs/cron-accrual.log'
```

Esperado: la fecha del 01/12 y el resumen con `feesCreated` y `"forced":false`, con `[200]`. Mariano lo mira además en `/admin/salud`, con `forced` en no. Si no corrió, la escotilla del runbook, 4.7, con el OK de Mariano. **Es una de las condiciones de la fase H.**

Los resultados se anotan en `progress.md` (o, si la carpeta ya no existe, en la memoria de la mudanza).

---

## Task 24: Fase H. Retiro de lo viejo, a los 7 días del corte

**Se agenda el día del corte**: la fecha (día del corte + 7) se anota en `progress.md`, en "Prioridad actual" de `CLAUDE.md` (Tarea 22), en la memoria de la mudanza y se le pasa a la coordinadora para su cola. La hace una sesión que lea el runbook, sección 3, "Fase H": la carpeta de trabajo de esta sesión puede no existir, así que las fotos de esta fase van en una carpeta de la sesión que la haga.

**OK:** uno de Mariano **sobre la lista exacta** de lo que se borra. **Corte:** no. **Compartido:** `/root/.ssh/config`, que tiene un bloque de Atenea. **No tiene vuelta atrás.**

**Condiciones, todas:**

1. Pasaron 7 días del corte.
2. Siete backups nocturnos seguidos con `[backup] OK`, todos posteriores a la fase E (con el script nuevo).
3. Si en esos 7 días cayó el último día del mes o el día 1, su corrida mensual está comprobada (Tarea 23): en el log, con su resumen y su código, y en `/admin/salud` con `forced` en no.
4. **Mariano confirmó que tiene en su gestor de contraseñas las credenciales del `.env`** (Mercado Pago, el correo, Turnstile, la base y `AUTH_SECRET`): con esta fase se borra la última copia de reserva del `.env` que queda en el servidor.

- [ ] **Paso 1: Leer el kit** (`VPS.md` y la bitácora desde la fase G) **y sacar la foto de antes.**

- [ ] **Paso 2: El primer bloque de la fase H** (solo lee, y deja la lista en `/root/sigev-retiro-lista.txt`).

Se le muestran a Mariano: los siete `[backup] OK`; las corridas mensuales que hubo; **la lista de lo que el diseño ya da por borrar**; y los dos grupos que decide él, archivo por archivo. Aviso al teléfono. Se espera su OK y su elección.

- [ ] **Paso 3: El bloque que arma la versión nueva de `/root/.ssh/config`** (no instala). Se le muestra la diferencia a Mariano: solo se va el bloque `Host github.com-sigev`; el de Atenea queda. Con su OK, el bloque que lo instala. Esperado: `grep -n '^Host '` muestra solo `github-atenea810`.

- [ ] **Paso 4: El bloque que borra lo que el diseño ya da por borrar.** Esperado: `ya no existe /root/dev/ciudadela` y `ya no existe /root/.sigev-cron-secret`, sin ningún `FRENAR`.

- [ ] **Paso 5: De los dos grupos, solo lo que Mariano eligió.** Las rutas se copian tal cual de `/root/sigev-retiro-lista.txt` a la lista `ELEGIDOS` del bloque. Si no eligió nada, este bloque no se corre.

- [ ] **Paso 6: Mariano borra en GitHub la deploy key vieja** (`sigev-deploy`).

- [ ] **Paso 7: Foto de después, comparar, kit y aviso**

`diff` de las dos fotos de esta fase: **nada**. En el kit: entrada en la bitácora (qué se borró, con el OK de quién; no tiene vuelta atrás) y `VPS.md` sin ninguna mención a `/root/dev/ciudadela`. Commit y push del kit. En el repo, "Prioridad actual" de `CLAUDE.md` deja de decir que queda la fase H (un commit de documentación, unido y subido). Aviso a Mariano y a la coordinadora: la mudanza está cerrada.

---

# Criterios de aceptación de la spec (§12): qué tarea cumple cada uno

| # | Criterio (resumido) | Tarea | Cómo se comprueba |
|---|---|---|---|
| 1 | El usuario `sigev` existe, sin contraseña, sin grupo `docker`, con `/srv/sigev` en `700` | 15 (A1) | La salida de A1: `L` en `passwd -S`, `id sigev`, `700 sigev` |
| 2 | `/srv/sigev/app` es un clon de `main`, de `sigev` y en `700`; `.env` y `.cron-header` en `600`; la clave con su comentario y sin escritura en GitHub | 15 (A1, A2, A3) | Las salidas de A1 a A3; Mariano confirma que no marcó "Allow write access" |
| 3 | El corte terminó en `Listo: GET / 200 con la app nueva`; `pm2-sigev` `active` y `enabled`; `sigev` y `pm2-logrotate` en `online`; volvió sola tras `systemctl restart pm2-sigev` | 16 (B1 a B6), 15 (A5) | El log `/root/sigev-corte-*.log`, B5 y B6 |
| 4 | El 3006 solo en `127.0.0.1` | 16 (B5), 18 (D) | `ss -tlnH` de B5; `deploy.sh` lo exige en cada despliegue; la foto `B-despues` |
| 5 | El PM2 de root con `sir`, `cbinfra` y `hydro` en `online`, con los mismos números de proceso, y su lista guardada con esos tres nombres | 17 (C1, C2) | La salida de C2: los nombres y el `diff` |
| 6 | `deploy.sh` con `nohup` en la fase D terminó en `Listo:`; que se niega a correr como otro usuario lo comprueba una prueba | 18 (D), 3 | El log `/root/sigev-deploy-*.log`; las pruebas "se niega…" y "corrido como otro usuario…" |
| 7 | La verificación local de §10.2 pasó, y después del corte no hay `failed to get redirect response` | 11, 16 (B5) | `verificacion-local.md`; el conteo `0` de B5 |
| 8 | Mariano entró al panel; Salud con el backup al día; descargó un recibo; una imagen de noticia en 200 | 16 (B5) | Mariano lo confirma; el `curl` de la imagen |
| 9 | El crontab de `sigev` con las cinco líneas; el de root, con la del backup; la huella del de `drmartin` sin cambio | 19 (E3) | La salida de E3; el `diff` de las fotos de E; la prueba del crontab (Tarea 2) |
| 10 | La mañana siguiente, los cinco logs con su corrida y su código entre corchetes, y `[backup] OK` de las 04:00; el día de E, las comprobaciones de E1 en `OK:` | 23 (Paso 1), 19 (E1) | El segundo bloque de E4; el bloque de comprobaciones de E1 |
| 11 | El archivo de Nginx del repo es el del servidor más la `location`; por Nginx 404, directo 401, el webhook igual que antes, `/` en 200; `sigev.redaccion.ar` sin enlace y con su archivo | 6, 15 (A8), 20 (F2 a F4) | El `OK` del tercer bloque de A8; F3; F4 |
| 12 | En cada fase, el `diff` de las fotos tiene solo lo esperado | 14 a 20, 24 | Las fotos de `.superpowers/sdd/2026-11-27-mudanza-sigev/fotos/` contra la tabla de 3.10 |
| 13 | `tests/deploy-files.test.ts` pasa; la verificación completa en verde con su informe; el diff vacío en `src/lib/treasury`, `src/lib/mp` y `prisma`, y en el resto de `src/` solo dos archivos y solo comentarios | 12 | `verificacion.md`: los pasos 3 y 4 |
| 14 | `docs/10` y `docs/11` sin la línea vieja ni `/root/dev/ciudadela` en un bloque; el runbook con sus secciones; los Word regenerados | 8, 7, 9 | Las pruebas "docs/10 y docs/11" y "tiene las secciones del diseño"; los siete `.docx` en el commit de la Tarea 9 |
| 15 | `VPS.md`, la bitácora y el relevamiento subidos al kit; dos entradas para B, C, E y F y una para las demás; el 3003 libre otra vez | 15 a 21 | `git -C /c/git/vps-contabo log` y la bitácora |
| 16 | El recordatorio del 30/11 si el corte fue antes; siete backups con el script nuevo antes de H; la corrida mensual en su log y en Salud; H con la lista a la vista, sin borrar nada fuera de ella, y `/root/.ssh/config` con el bloque de Atenea | 23, 24 | Los logs; el primer bloque de H; el `grep '^Host '` final |
| 17 | "Despliegue sin esperar a Mariano" rige recién desde la fase D, y así lo dice | 10, 18 | El texto de `docs/proceso-de-trabajo.md`; la entrada de la bitácora de D |
| 18 | E el mismo día que el corte y antes de las 04:00; o la carpeta de backups sin lectura para `sigev` esas 04:00 | 19 | Las horas en `progress.md` y en la bitácora |
| 19 | Desde A6 hasta el final de D no se publicó ni se cambió configuración; o se comprobó después que el sitio muestra lo último | 15 (Paso 3), 18 | Mariano lo confirma al cerrar D; si hubo un cambio, se mira esa página después de D |

---

# Lista completa de archivos de la rama

Es contra lo que se compara el `git diff --name-status -M origin/main...HEAD` de la Tarea 12 (la Tarea 22 suma después un commit de documentación sobre tres de estos mismos archivos).

**Se crean (9):**

```text
deploy/backup/sigev-backup-predeploy.sh
deploy/cron/sigev.crontab
deploy/ecosystem.config.cjs
deploy/nginx/vecinalciudadela.ar.conf
deploy/scripts/deploy.sh
docs/infra/runbook.md
docs/superpowers/plans/2026-11-27-mudanza-sigev.md
docs/superpowers/specs/2026-11-27-mudanza-sigev-design.md
tests/deploy-files.test.ts
```

**Se mueve y cambia (1).** Git puede mostrarlo como un renombrado (`R`) o como un borrado más un alta: el contenido cambió mucho. Las dos formas están bien.

```text
scripts/backup.sh -> deploy/backup/sigev-backup.sh
```

**Se borra (1):**

```text
deploy.sh
```

**Se modifican (38):**

```text
.env.example
.gitattributes
CLAUDE.md
README.md
docs/03-arquitectura-e-infraestructura.md
docs/05-flujos-funcionales.md
docs/06-integracion-mercadopago.md
docs/07-plan-de-etapas.md
docs/08-seguridad-y-privacidad.md
docs/09-relevamiento-vps.md
docs/10-runbook-dominio-produccion.md
docs/11-preparacion-mp-sandbox-turnstile.md
docs/manuales/HALLAZGOS-2026-09-11.md
docs/manuales/resumen/R2-resumen-tecnico.md
docs/manuales/tecnica/T1-vision-y-panorama.md
docs/manuales/tecnica/T2-arquitectura-y-codigo.md
docs/manuales/tecnica/T3-instalacion-despliegue-operacion.md
docs/manuales/tecnica/T4-modelo-de-datos.md
docs/manuales/tecnica/T5-tesoreria-y-mercadopago.md
docs/manuales/tecnica/T7-seguridad-privacidad-calidad.md
docs/manuales/word/SIGeV-R2-Resumen-tecnico.docx
docs/manuales/word/SIGeV-T1-Vision-y-panorama.docx
docs/manuales/word/SIGeV-T2-Arquitectura-y-codigo.docx
docs/manuales/word/SIGeV-T3-Instalacion-despliegue-operacion.docx
docs/manuales/word/SIGeV-T4-Modelo-de-datos.docx
docs/manuales/word/SIGeV-T5-Tesoreria-y-mercadopago.docx
docs/manuales/word/SIGeV-T7-Seguridad-privacidad-calidad.docx
docs/mapa/1-publico-contenido.md
docs/mapa/10-estado-pendientes.md
docs/mapa/6-mercadopago-crons-correo.md
docs/mapa/9-datos-infra-pruebas.md
docs/mapa/README.md
docs/proceso-de-trabajo.md
package.json
src/app/api/cron/accrual/route.ts
src/lib/admin/health-backup.ts
tests/presentation-actions.test.ts
tests/reempadronate-resume-key.test.ts
```

**No se tocan:** `src/lib/treasury/**`, `src/lib/mp/**`, `prisma/**`, `package-lock.json`, ningún otro archivo de `src/`, ningún otro de `tests/`.

---

# Riesgos de ejecución

Lo que puede trabar el turno, y qué se hace.

| Riesgo | Qué se hace |
|---|---|
| **bash en Windows.** `bash` puede ser el lanzador de WSL, que falla sin distribución | Las pruebas buscan primero el bash de Git for Windows. El Paso 0.4 lo comprueba antes de empezar |
| **gpg en Windows.** Viene con Git for Windows y solo se ve desde su bash. `gpg-agent` no arranca si la ruta de `GNUPGHOME` es larga (da `can't connect to the gpg-agent`) | Las pruebas arman `GNUPGHOME` en `/tmp/sg-XXXXXX`, que es corta. Si una prueba de backup falla con ese mensaje, es eso: no se toca el script |
| **Pruebas salteadas que parecen verdes.** Sin bash o sin gpg, las pruebas que corren scripts se saltean | Se mira el nombre de las salteadas: en Windows solo pueden ser las dos de permisos. Si alguna dice `SE SALTEA: no se encontró`, la tarea no está hecha |
| **Las pruebas de permisos no corren en Windows** (`chmod` no hace nada) | Las dos pruebas de vitest están escritas pero nunca se corrieron: se corren por primera vez si alguien pasa la suite en Linux. La revisión del plan sí corrió los dos scripts de backup y `deploy.sh` en un contenedor Ubuntu 22.04 (bash 5.1, el mismo sistema del servidor), como root y como un usuario `sigev` de verdad: los `.gpg` quedaron en `600`, `LAST_OK` en `644`, la carpeta privada en `700`, y `sigev` nunca pudo leer nada que no fuera `LAST_OK`. Ahí gpg fue de mentira (la imagen no trae `gpg-agent`): con gpg de verdad se probó solo en Windows (2.4.9; el servidor tiene 2.2.27). En el servidor, los permisos se comprueban en la fase E1, con un bloque que frena solo, y el gpg del servidor se prueba por primera vez en B0, antes del corte |
| **Comentarios de `src/` que la mudanza deja viejos y que esta rama no toca** (la spec limita `src/` a dos archivos): `src/app/api/cron/digest/route.ts:8` nombra `/var/log/sigev-cron.log` (desde la fase E el log es `/srv/sigev/logs/cron-digest.log`); otros comentarios de `src/`, `prisma/`, `tests/` y `next.config.ts` dicen `deploy.sh` o `backup.sh` a secas, que siguen siendo los nombres de los scripts | No se corrigen acá: ni la revisión de la rama los cuenta como un faltante, ni nadie los arregla por su cuenta (`src/lib/treasury/receipts-dir.ts` es uno de ellos, y esa carpeta no se toca). Se anotan en `docs/mapa/10-estado-pendientes.md` en la Tarea 22, para una tarea aparte |
| **Las pruebas nuevas tardan** (alrededor de un minuto en Windows: corren bash cientos de veces) | Tienen 120 segundos de límite por prueba. Con toda la suite al lado pueden tardar más: si una falla por tiempo y no por error, se vuelve a correr sola ese archivo |
| **CRLF.** En esta PC `core.autocrlf` está en `true` | `.gitattributes` se cambia **antes** de crear ningún archivo de `deploy/` (Tarea 1, Paso 3), y cada tarea comprueba `git ls-files --eol`. Los `.md` pueden quedar con CRLF en la carpeta de trabajo: las pruebas los normalizan |
| **El modo ejecutable.** En Windows un archivo nuevo no lo tiene | `git update-index --chmod=+x` después del `git add` (Tareas 3 y 5). Una prueba lo exige. Ojo: `git checkout -- <archivo>` en una mutación puede dejar el índice sin el modo: por eso las mutaciones de las Tareas 3 y 5 lo vuelven a poner |
| **El `git mv` del backup** puede no verse como renombrado | Es esperable (el contenido cambió mucho). Lo que importa es que `scripts/backup.sh` no exista y el nuevo esté en `100755` |
| **Los Word necesitan Word instalado** para actualizar el índice | Si `npm run docs:build` avisa que no lo actualizó: abrir cada `.docx`, clic en el índice, F9, guardar. Sin Word en la máquina, se frena en la Tarea 9 |
| **Las pruebas de integración comparten `sigev-db`** con todas las carpetas de trabajo | Solo una sesión escribe código a la vez: alcanza con respetar el turno. `docker start sigev-db` antes de correrlas |
| **`npm run build` y la Tarea 11 pisan `.next`** | `rm -rf .next` antes de volver al servidor de desarrollo |
| **`main` trae una migración que producción no tiene** | El paso A6 frena (`FRENAR: hay una migración pendiente…`) y la mudanza no sigue. La spec no dice cómo se resuelve: se le muestra a Mariano antes de empezar la Parte 2 (Paso 0.2) |
| **`main` se mueve durante el turno** | Paso 0.2 y Tarea 13, Paso 1: se une, se revisa lo que cambió y se vuelve a verificar. En las Tareas 8 a 10 manda el texto de `desde`/`hasta`, no el número de línea |
| **El `.env` real del servidor no cumple lo que `deploy.sh` exige** (por ejemplo, falta `BACKUP_DIR`). Nadie lo leyó | Se sabe recién en la fase D: el script frena antes de cambiar nada, con el nombre de la variable. Lo corrige Mariano (runbook, 4.6) y se vuelve a correr |
| **El tope de tiempo de la herramienta que manda los bloques** (2 minutos por defecto) | Lo que tarda (A6, el corte, el despliegue, el backup a mano) corre con `nohup` en el servidor y se sigue con `tail`. Un `tail -f` que la herramienta corta no corta lo que está corriendo |
| **Un corte de luz en medio de una fase** | Lo desprendido sigue solo. Al volver: leer `progress.md`, la bitácora y el log de `/root` de esa fase antes de correr nada |
| **Entre la unión a `main` (Tarea 13) y el corte, `main` describe un servidor que todavía no existe**: `CLAUDE.md`, `docs/proceso-de-trabajo.md`, `docs/10` y T3 ya dicen que SIGeV corre como `sigev`. Si la sesión se detiene en A2 esperando a Mariano, eso puede durar horas | El párrafo nuevo de "Prioridad actual" de `CLAUDE.md` lo dice ("Hasta que el corte (fase B) esté anotado, producción sigue en el PM2 de root, la sección 4 del runbook todavía no rige…", y hasta la fase D vale el freno 2), y el turno sigue tomado: nadie más une ni despliega. Si la mudanza quedara frenada más de un día, o se volviera atrás del todo, se le avisa a la coordinadora y se le propone a Mariano revertir en `main` los commits de la rama hasta retomarla. **Mientras tanto no se despliega nada en la carpeta vieja**: desde la Tarea 13, `main` ya no tiene `deploy.sh` ni `scripts/backup.sh`, y un `git pull` en `/root/dev/ciudadela` borraría el script que el crontab de root sigue corriendo a las 04:00 hasta la fase E (esa noche no habría backup de ninguna de las tres bases). La carpeta vieja se queda en `09f8560` hasta la fase H (spec §5.3) |
| **Se hace tarde y no se llega a E antes de las 04:00** | El bloque "Solo si E no se va a hacer antes de las 04:00" del runbook, antes de esa hora. Salud dice "sin permiso" hasta E; el backup corre igual |

---

# Self-review del plan (hecho al escribirlo)

- **Cobertura de la spec:** §5.1 → Tareas 1 a 7; §5.2 → Tareas 1 y 10; §5.3 → Tareas 3 y 4; §6 → Tareas 14 a 21 y 24 (los bloques, generados de la spec en la Tarea 7); §7 y §8 → sección 3.10 y 3.11 del runbook, usadas en cada fase; §9.1 y §9.2 → Tarea 8; §9.3 → Tarea 9; §9.4 a §9.8 → Tarea 10; §9.9 → Tarea 21; §10.1 → las pruebas de las Tareas 1 a 8; §10.2 → Tarea 11; §10.3 → Tarea 12; §12 → la tabla de criterios.
- **Lo que se probó en la PC antes de escribir el plan:** `deploy.sh` (con programas de mentira: el camino feliz y once fallas), el backup nocturno (siete escenarios, con gpg de verdad), el backup previo (seis escenarios, y uno contra el `mysqldump` real del contenedor de desarrollo), el script del corte sacado de la spec (dieciocho corridas con programas de mentira), `bash -n` de los 106 bloques del runbook, el archivo de pruebas entero (61 pasan y 2 se saltean en Windows; `tsc` y `eslint` limpios), siete mutaciones, las ediciones de las Tareas 8, 9 y 10 aplicadas a copias de los documentos, el build de los siete Word sin actualizar el índice, el proxy de la Tarea 11 contra un servidor de eco y el `mysqldump` de la Tarea 11.
- **Lo que no se pudo probar:** nada del servidor; el ingreso de la Tarea 11.A (necesita el `.env` local y un build); las dos pruebas de permisos (Linux); `npm test` de toda la suite con el archivo nuevo adentro; el índice de los Word.
- **Revisión independiente del plan (28/11/2026, Fable; el informe quedó en las notas de la sesión, `mudanza-sigev-revision-plan-fable.md`).** Volvió a armar desde este plan cada archivo de `deploy/`, el archivo de pruebas, el runbook y los documentos editados, y los probó así. Lo que cambió en el plan: la luz verde de Mariano (encabezado y Parte 2); la unión a `main` con su comprobación (Tarea 13); el commit del plan como Paso 0.0; el backup previo ya no pisa un backup del mismo minuto (con su prueba: el archivo pasa a 64 pruebas, 62 y 2 en Windows); "Restaurar la base" solo acepta volcados de `sigev` y ya no dice de arrancar la app después de una carga cortada; la vuelta atrás de Nginx repone el archivo que estaba si la anterior no pasa `nginx -t` (la misma del bloque de F2 de la spec); "Volver atrás" frena ante un commit anterior a la mudanza; cinco pruebas más estrictas (el sello después de la poda del remoto; ningún `pm2` de root fuera de las excepciones, tampoco `resurrect`; el backup previo corta si no es root; root no escribe ningún crontab fuera de la fase E; ningún texto entre `<` y `>` en un bloque) y una que cuida "Restaurar la base" (un solo `mysql`, a la base `sigev`, después del backup previo y con la app detenida); los bloques que se completan a mano frenan si se pegan sin editar (`TAREA`, `HASTA` y la fecha de la bajada de Drive); trece ediciones de documentos que habían perdido su línea en blanco final; los conteos de líneas de `docs/10` y `docs/11`; dos menciones de `pm2 restart` en `docs/10`; el crontab de `sigev` entre lo que espera a Mariano; y la regla de no traer `main` a la carpeta vieja. Lo que corrió además: 44 mutaciones sobre las pruebas (4 sobrevivían como estaban y ahora dan rojo); los dos scripts de backup, `deploy.sh`, los bloques de restaurar y varios de las fases A y H, en contenedores Ubuntu 22.04 con permisos de verdad y una MariaDB 10.11 de verdad (gpg de mentira ahí); y el archivo de Nginx y su vuelta atrás con Nginx 1.18 de verdad.
- **Revisiones por tarea de las Tareas 1 a 3 (28/11/2026, Opus; anotadas en `progress.md`).** Lo que cambió en el plan: tres pruebas más estrictas sin cambiar el conteo (la del ecosystem mira también `env_production` y cualquier otro `env_*`; la primera del crontab fija la línea entera de cada tarea, porque la guarda "sin -f" dejaba pasar un `-f` después de la URL, `--fail` o `-o /dev/null`; el ensayo entero de `deploy.sh` corre con un `NODE_ENV=production` heredado), un caso más en la del lector del `.env` (un valor con espacios adelante), una prueba nueva que hace fallar las migraciones y la compilación (antes, con `npx prisma migrate deploy || true` pasaban todas; el archivo pasa a 65 pruebas, 63 y 2 en Windows, y suben en uno los conteos de las Tareas 3 a 8) y dos cambios en `deploy.sh` (spec, sección 13, punto 11): `leer_env` saca los espacios del principio del valor y el script hace `unset NODE_ENV` antes de `npm ci`. Ocho mutaciones, cada una en rojo en una sola prueba.
- **Revisiones por tarea de las Tareas 4 a 6 (28/11/2026, Opus; anotadas en `progress.md`).** Lo que cambió en el plan: seis pruebas nuevas (el archivo pasa a 71, 69 y 2 en Windows; los conteos de las Tareas 4 a 9 y del cierre suben en lo que corresponde): en el nocturno, una que hace fallar el `rclone copy` adentro de `subir` (sin `set -o errtrace` salía con error pero sin la línea `FAILED`, y todas pasaban); en Nginx, una que fija lo que hay entre `real_ip_header` y `location /` (un `return 404;` a nivel server pasaba todo, también la guarda de A8); en el previo, una de texto (parcial propio, `ln`, `sync`, retención), una que hace salir con error al `mysqldump` con un volcado completo (fija `pipefail` de verdad), una con 10 backups de nombres posteriores y una que simula otra corrida del mismo minuto que publica mientras esta vuelca. Más estrictas sin cambiar el conteo: la lista cerrada de las líneas del nocturno que nombran `WORK` (la regex no veía un `cp … "$WORK/"` ni un `> "${WORK}/…"`), la tubería entera del previo (un `--databases otra sigev` pasaba), `^KEEP=10$`, y la de "no pisa un backup del mismo minuto" saca sus dos nombres de una sola lectura del reloj (fallaba una vez cada ~25: 30 de 30 después). Cuatro cambios de comportamiento (spec, sección 13, punto 12): en el previo, la retención nunca borra el recién creado, cada corrida escribe en su propio parcial y publica con `ln` sin pisar, y `sync -- "$OUT" "$DEST" || sync` antes del OK; y "Restaurar la base" copia el archivo elegido antes del backup previo y carga la copia (el previo podía borrar el elegido si era el más viejo de los 10). Las mutaciones de las Tareas 4, 5 y 6 se actualizaron (y se corrigieron dos que el plan traía mal: la 1 de la Tarea 4 da 3 rojas, no 2, y la 1 de la Tarea 5 es `*) ;;`, no `*"-"*) ;;`), y la Tarea 7 suma una.
- **Revisiones por tarea de las Tareas 7 a 10 (28/11/2026, Opus; anotadas en `progress.md`).** Lo que cambió en el plan: una prueba nueva en la Tarea 7, que corre con programas de mentira el bloque de desplegar de 4.1, los dos de 4.2 y el que restaura la base (el archivo pasa a 72, 70 y 2 en Windows; los conteos de las Tareas 7, 8 y 9 y del cierre suben en uno). Más estrictas sin cambiar el conteo, en la Tarea 7: toda línea que nombra `deploy.sh` (salvo las que comprueban que existe) es la de `nohup sudo -u sigev -H bash …`; ningún `grep`, `sed`, `awk`… muestra un valor del `.env`, de la cabecera o de una clave (pasan solo el conteo, el `grep -o` de los nombres y el de las cuentas de prueba: la excepción de la revisión dejaba pasar cualquier `grep -o`, y un `grep -o 'CRON_SECRET=.*'` muestra el secreto); ningún `systemctl reload nginx` sin un `nginx -t` antes en su bloque; y las rutas de datos que los bloques dan por sabidas (los logs de las tareas, las carpetas de los dos backups y el `cwd` del ecosystem), fijadas en `deploy/`. En la Tarea 8: el cerco ve también los bloques dentro de una cita, todo `pm2` va adentro de las comillas del `sudo`, lo que nombra `/srv/sigev/app` o corre `npm` o `npx` va como `sigev`, y no queda `/api/cron` sin barra, `crontab -e`, `/var/log/sigev-cron.log` ni `scripts/backup.sh`. Cambios del runbook (spec, sección 13, punto 13): las guardas de los bloques de desplegar, volver atrás y restaurar la base; la vuelta atrás de Nginx de 4.9 con la guarda de cambios sin recargar; el conteo de 4.5; la línea de Nginx de 4.11; y el párrafo de entrada de la sección 3. Los 58 bloques de la sección 3 no cambiaron (`58 58 IGUALES`). En la documentación, las ediciones de las Tareas 9 y 10 que la revisión corrigió quedaron corregidas en su lugar (T3 §6.2, §7.1, §8.3 y §9.1; HALLAZGOS 5.10; `docs/03` línea 72; el párrafo de la mudanza de `CLAUDE.md`; el paso 7 y "El servidor es compartido" de `docs/proceso-de-trabajo.md`). Las demás caen en líneas que esas tareas no tocaban y este plan no las lista: en `docs/10`, la comprobación de `ALLOW_LOCALHOST_BASE_URL`, el backup del paso 1 del rearmado y quién aplica las migraciones (el documento queda en 1004 líneas); en `docs/11`, el `awk` de la clave de Brevo, como `sigev` y con la ruta entera; en T1, T3 y T4, remisiones y descripciones (y sus tres Word, regenerados); en HALLAZGOS, una nota al final de la introducción; en `CLAUDE.md`, "Estado comprobado" (salvo la mudanza) y la escotilla del devengo; en `docs/proceso-de-trabajo.md`, las reglas fijas; y `docs/mapa/1`, `9` y `10`, `docs/03` y `docs/07`. Una de la lista no se aplicó: en HALLAZGOS 5.10, cambiar "(noviembre de 2026)" por "(desde la mudanza al usuario `sigev`)" repetía la frase, que ya empieza con "Desde la mudanza al usuario `sigev`". Veinticuatro mutaciones, cada una con un script que exige una sola ocurrencia del texto y restaura el archivo byte a byte (sha256): las cinco del cerco de la Tarea 8 (un bloque en una cita, `npm` y `npx` como root en `/srv/sigev/app`, `/api/cron` sin barra, `crontab -e` y un `pm2` fuera de las comillas del `sudo`), cada una `1 failed` en su documento; las diez de las guardas de los bloques, cada una `1 failed` en la prueba nueva; los cinco huecos del runbook, cada uno `1 failed` en una sola prueba; y las cuatro rutas de `deploy/`, cada una `2 failed`.
- **Revisión de toda la rama (Tarea 12, 28/11/2026, Fable; el informe quedó en `.superpowers/sdd/2026-11-27-mudanza-sigev/revision-rama-fable.md`).** Nada bloqueaba la unión; se aplicaron H1 a H3 y los menores M1 a M7, M9, M10 y M12 (M8, M11 y M13 quedan para después). Lo que cambió en el plan y en los archivos (spec, sección 13, punto 14): el bloque de la fase D pasó a ser el de desplegar de 4.1, tal cual (el único bloque de la sección 3 que cambió, en la spec y en el runbook a la vez); la fase C y el paso E3 esperan el sí de Mariano en el momento ("Luz verde de Mariano", el párrafo de entrada de la sección 3 del runbook, las reglas de la Parte 2 y las Tareas 12, 17 y 19); frases de la sección 3 (6.0, la fase E con su vuelta atrás y su fila de 3.11, F0 y la vuelta atrás de F2, que remite a la de 4.9) y de las secciones 1 y 4 (1.3; 4.2; el log de Nginx de 4.4; 4.7, 4.9 y 4.10); la frase de "Despliegue sin esperar a Mariano" y la de "Prioridad actual" de `CLAUDE.md` en la Tarea 10; la regla 1 de `VPS.md` en la Tarea 21; y la Tarea 12 exige ahora el conteo exacto de `tests/deploy-files.test.ts`. Dos pruebas nuevas en la Tarea 7 (el archivo pasa a 74, 72 y 2 en Windows; los conteos de las Tareas 7, 8, 9 y 12 suben en dos). Mutaciones: la 6 de la Tarea 7. La sección 3 del runbook sigue saliendo del generador sin tocarlo, y sus 58 bloques siguen iguales a los de la spec.
- **Nombres:** `leer_env`, `revisar_env`, `codigo_http`, `exigir` (deploy.sh); `SIGEV_BACKUP_WORK`, `SIGEV_BACKUP_PASS_FILE`, `SIGEV_BACKUP_DATA`, `SIGEV_BACKUP_REMOTE`, `SIGEV_PREDEPLOY_DIR` (backups); `SCRIPTS`, `PREPARAR_ENSAYO`, `INFORMAR_ENSAYO`, `MENTIRAS`, `informe`, `ensayarNocturno`, `ensayarPrevio` (pruebas): con la misma grafía en todas las tareas.

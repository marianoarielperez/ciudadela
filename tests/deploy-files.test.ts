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
  });

  it("package.json#scripts.start usa el mismo puerto y el mismo host que PM2", () => {
    const start = (JSON.parse(leer("package.json")) as { scripts: { start: string } }).scripts.start;
    const puertoYHost = (texto: string) => [/-p (\d+)/.exec(texto)?.[1], /-H (\S+)/.exec(texto)?.[1]];

    expect(start).toBe("next start -p 3006 -H 127.0.0.1");
    expect(puertoYHost(start)).toEqual(puertoYHost(apps[0].args));
  });
});

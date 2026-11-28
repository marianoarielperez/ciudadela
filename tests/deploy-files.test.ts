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
const SCRIPTS = ["deploy/backup/sigev-backup-predeploy.sh", "deploy/backup/sigev-backup.sh", "deploy/scripts/deploy.sh"];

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
    expect(existe("scripts", "backup.sh")).toBe(false);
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

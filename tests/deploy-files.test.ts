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
      expect(suyas[0].startsWith(`${hora} { date -Iseconds; curl `), tarea).toBe(true);
      expect(suyas[0].endsWith(`; } >> /srv/sigev/logs/cron-${tarea}.log 2>&1`), tarea).toBe(true);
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

  it.skipIf(!BASH)(conBash("leer_env lee como dotenv: comentario en la línea, comillas, fin de línea de Windows y variable repetida"), () => {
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
          "VACIA=",
          "",
        ].join("\n"),
      );
      const variables = ["UPLOADS_DIR", "RECEIPTS_DIR", "BACKUP_DIR", "REPETIDA", "SIMPLES", "VACIA", "NO_ESTA"];
      const r = bash(`${funcion("leer_env")}\nfor v in ${variables.join(" ")}; do printf '%s=[%s]\\n' "$v" "$(leer_env "$v")"; done`, carpeta);

      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout.trim().split("\n")).toEqual([
        "UPLOADS_DIR=[/var/sigev/uploads]",
        "RECEIPTS_DIR=[/var/sigev/recibos]",
        "BACKUP_DIR=[/var/sigev/backups]",
        "REPETIDA=[/la/ultima]",
        "SIMPLES=[/con/simples]",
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
    npm: 'echo "npm $* [NODE_ENV=${NODE_ENV:-}]" >> "$LLAMADAS"',
    npx: 'echo "npx $* [NODE_ENV=${NODE_ENV:-}]" >> "$LLAMADAS"',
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
    const r = ensayar();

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

# Proceso de trabajo

Lo sigue toda sesión de Claude que trabaje en este repositorio. Lo acordó Mariano el 27/11/2026, sobre el modelo que ya se usa en drmartin.

Hay una **sesión coordinadora** que recibe las features y mejoras de Mariano y abre **una sesión nueva por cada una**. La coordinadora no escribe código: arma el encargo, lleva la cola (`.superpowers/coordinacion/cola.md`, fuera de git) y da el turno para codificar.

## Modelos por etapa

| Etapa | Modelo | Esfuerzo |
|-------|--------|----------|
| Spec y plan | Opus | Alto o Extra |
| Código de una tarea simple o media | Sonnet | Alto o Extra |
| Código de una tarea difícil | Opus | Alto o Extra |
| Revisión de cada tarea | Opus | Alto o Extra |
| Correcciones | Opus | Alto o Extra |
| Revisión de toda la rama | Opus o Fable | Opus Extra o Fable Alto |

**Alto o Extra:** Alto por defecto. Extra cuando la tarea toca algo sensible: plata (`src/lib/treasury`, `src/lib/mp`, recibos, crons de cobro), ingreso y sesiones, datos personales (DNIs, documentos, la ficha del socio), migraciones de la base, reglas del estatuto (`docs/02`) o despliegue. La revisión de toda la rama va con Fable en Alto si la rama toca algo sensible, y con Opus en Extra si no.

Al despachar un subagente se pasan los dos parámetros: `model` (`sonnet`, `opus`, `fable`) y `effort` (`high` para Alto, `xhigh` para Extra). Ante la duda sobre si una tarea es difícil, es difícil.

## Pasos de una feature

1. **Traer `main`.** `git fetch`, y una carpeta de trabajo propia (worktree) con una rama nueva desde `origin/main` (no desde el `main` local, que puede estar atrasado). Nunca se trabaja en `C:\git\ciudadela`, que queda en `main` para la coordinadora. La carpeta nueva necesita su `.env` (copia del de `C:\git\ciudadela`) y su `npm ci` para poder correr pruebas.
2. **Escanear.** Leer `docs/mapa/README.md` y los mapas de las áreas que toca la feature, y los documentos de `docs/` que la rigen (`CLAUDE.md` dice cuáles tienen prioridad). Después, lanzar un equipo de agentes que escanee a fondo la zona de la feature y todo lo que cambió en `main` después del commit del mapa.
3. **Contexto.** Mientras corre el escaneo, Mariano puede sumar contexto.
4. **Preguntas y sugerencias.** Todas con `AskUserQuestion`, en las rondas que hagan falta, con la opción recomendada primero. No se pregunta en prosa ni se asume.
5. **Spec y plan.** La spec va a `docs/superpowers/specs/AAAA-MM-DD-<tema>-design.md`. Si la feature cambia o agrega una pantalla, se arma una maqueta HTML en `docs/mockups/` y se muestra junto con la spec.
   **Freno 1: Mariano aprueba la spec (y la maqueta).** Con el OK se escribe el plan en `docs/superpowers/plans/AAAA-MM-DD-<tema>.md`. El plan no frena. Su última tarea es siempre la verificación completa del paso 6.
6. **Turno, código y revisión.**
   - **Una sola sesión escribe código a la vez.** Con el plan listo, la sesión le avisa a la coordinadora y espera el turno. Preguntas, spec y plan sí avanzan en paralelo con otras sesiones.
   - Al recibir el turno: traer el `main` nuevo, unirlo a la rama, mirar qué cambió, volver a escanear lo afectado y ajustar el plan. Si el cambio obliga a tocar la spec, se le muestra a Mariano.
   - Cada tarea: prueba primero, código, revisión con Opus, correcciones con Opus, y otra revisión hasta que quede limpia. Avance anotado en `.superpowers/sdd/<plan>/progress.md`. **Commit y push de la rama después de cada tarea** (hay cortes de luz).
   - Al final: revisión de toda la rama y verificación completa, con la salida a la vista antes de decir que pasa:
     - `npm run lint`, `npx tsc --noEmit`, `npm test` (con el conteo comparado contra `main`), `npm run test:integration` y `npm run build`;
     - el `git diff --stat` de la rama contra la lista de archivos del plan, y vacío en `src/lib/treasury`, `src/lib/mp` y `prisma` cuando el plan no los toca;
     - prueba en el navegador en los estados que importan;
     - un informe escrito en `.superpowers/sdd/`, con cada punto y su resultado real, incluidos los que fallaron.

     No hay CI: esta verificación es la única red.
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

En cada freno, y al terminar el despliegue, la sesión manda un **aviso al teléfono** de Mariano.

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

## Camino corto para arreglos chicos

Un texto, un color, un error de pocas líneas: sin spec ni plan formales. Rama desde `main`, prueba que falla, arreglo, revisión con Opus, verificación completa, y las mismas reglas de despliegue del paso 7. También espera el turno de código. Si al escanear resulta más grande de lo que parecía, pasa al proceso completo y avisa.

## Reglas fijas

- **Secretos nunca por el chat ni en el repo.** Tokens, contraseñas, claves y enlaces de activación los carga Mariano en el servidor.
- **VPS compartido.** Antes de tocarlo, leer `C:\git\vps-contabo\VPS.md` y las últimas entradas de `bitacora.md`. Se entra con `ssh vps-ciudadela`; la clave de drmartin no se usa para trabajo de Ciudadela. Leer no necesita permiso; cualquier cambio se muestra antes y espera el OK, salvo lo que "Despliegue sin esperar a Mariano" deja salir solo una vez que rige.
- **Producción se lee, no se prueba.** Para comprobar un despliegue o diagnosticar se puede leer lo que haga falta (logs, respuestas HTTP, la base). Los datos personales de los vecinos (nombres, DNIs, correos, domicilios) no se copian al chat ni a un archivo: se informan cantidades, estados e ids. No se lee el `.env` del servidor ni las variables de PM2. **Nunca se prueba un cobro en producción** ni se escribe a mano en su base: el circuito de pagos se prueba en sandbox local (`docs/11` Parte J).
- **Pruebas de integración de a una sesión.** Escriben en la base de desarrollo del contenedor `sigev-db`, que comparten todas las carpetas de trabajo. Como solo una sesión escribe código a la vez, alcanza con respetar el turno.
- **La plata no se toca de costado.** `src/lib/treasury` y `src/lib/mp` solo cambian si la spec lo dice, y la verificación final lo audita con `git diff --stat`.
- **Los manuales acompañan al código.** Una feature que cambia una pantalla, una regla o un cron actualiza su Markdown de `docs/manuales/`, re-captura lo que cambió y regenera el Word (`npm run docs:build`) en el mismo commit. Las capturas salen de una copia local con datos inventados, nunca de producción.
- **Mails de prueba** solo a las direcciones que la coordinadora pasa en el encargo.
- **Idioma.** La interfaz, en español de Argentina; el código, las tablas y los commits, en inglés (`CLAUDE.md`).
- **Next.js de este proyecto** difiere del conocido: leer la guía en `node_modules/next/dist/docs/` antes de escribir código (ver `AGENTS.md`).
- **Si se rompe el índice de git** por un corte: `mv .git/index .git/index.roto && git reset`, y después leer el registro de avance y `git log` antes de redespachar nada.

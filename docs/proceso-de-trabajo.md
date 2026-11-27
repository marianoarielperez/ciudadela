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
   **Freno 2: antes de tocar el VPS**, mostrarle a Mariano los comandos exactos que se van a correr, si hay migración de la base y si algo toca una parte compartida del servidor. Con el OK, desplegar según `docs/10-runbook-dominio-produccion.md` §4.1:
   - los comandos se **copian del runbook**, nunca se escriben de memoria;
   - foto del estado antes y después (`C:\git\vps-contabo\scripts\foto-estado.sh`, con `ssh vps-ciudadela`): cualquier diferencia que no sea de SIGeV, frenar y avisar;
   - backup antes, **siempre**, aunque no haya migración (`docs/10` §4.1), y comprobar que terminó bien;
   - el build escribe sobre la misma carpeta que está sirviendo el sitio, así que puede dar errores mientras compila, y el reinicio lo corta unos segundos: avisarlo en el freno;
   - comprobar en producción que quedó bien, en solo lectura, y anotar el despliegue en `C:\git\vps-contabo\bitacora.md`.

   Entre la unión a `main` y el despliegue, ninguna otra sesión une ni despliega: el turno de código incluye el despliegue.
   Para cerrar: actualizar `docs/mapa/`, los manuales de `docs/manuales/` si cambió una pantalla, una regla o un cron, y "Prioridad actual" de `CLAUDE.md`; avisar a la coordinadora y borrar la carpeta de trabajo.

En cada freno, y al terminar el despliegue, la sesión manda un **aviso al teléfono** de Mariano.

## El servidor es compartido, y SIGeV más que drmartin

SIGeV corre como root dentro del PM2 de root, junto a CB Infra, Hydro y sir, y usa la MariaDB que comparte con CB Infra y sir. Hasta que se haga la mudanza a un usuario propio (primera tarea de la cola, pedida el 27/11/2026), valen estas reglas:

- **PM2 de root:** lo único que una sesión corre es `pm2 restart sigev --update-env`. Nada de `pm2 kill`, `delete`, `stop all`, `update` ni `unstartup`. `docs/10` §4.1 termina con `pm2 save` y `C:\git\vps-contabo\VPS.md` lo prohíbe como root: mientras no se resuelva, se nombra en el freno 2 y lo decide Mariano.
- **Siempre esperan a Mariano**, con su diff o su comando mostrado: el crontab de root, `scripts/backup.sh` (vuelca también las bases de CB Infra y de sir), Nginx, certificados, y cualquier cosa de MariaDB que no sea la base `sigev`.
- **Si un despliegue sale mal:** no improvisar. Mirar que el sitio responde, seguir "Restaurar" de `docs/10` §4.1 solo con el OK de Mariano, avisarle al teléfono y a la coordinadora, y frenar. La coordinadora no le da el turno a nadie hasta que Mariano vuelva.
- **Ante una duda**, se toma la opción más conservadora que sea coherente con lo que Mariano ya contestó, y se deja anotada en el registro de avance y en el mensaje final.

Cuando la mudanza esté hecha, esta sección se reescribe y se revisa con Mariano si el freno 2 se levanta, como en drmartin ("si todo va en verde, se despliega sin esperar").

## Camino corto para arreglos chicos

Un texto, un color, un error de pocas líneas: sin spec ni plan formales. Rama desde `main`, prueba que falla, arreglo, revisión con Opus, verificación completa, y el mismo freno 2 antes de desplegar. También espera el turno de código. Si al escanear resulta más grande de lo que parecía, pasa al proceso completo y avisa.

## Reglas fijas

- **Secretos nunca por el chat ni en el repo.** Tokens, contraseñas, claves y enlaces de activación los carga Mariano en el servidor.
- **VPS compartido.** Antes de tocarlo, leer `C:\git\vps-contabo\VPS.md` y las últimas entradas de `bitacora.md`. Se entra con `ssh vps-ciudadela`; la clave de drmartin no se usa para trabajo de Ciudadela. Leer no necesita permiso; cualquier cambio se muestra antes y espera el OK.
- **Producción se lee, no se prueba.** Para comprobar un despliegue o diagnosticar se puede leer lo que haga falta (logs, respuestas HTTP, la base). Los datos personales de los vecinos (nombres, DNIs, correos, domicilios) no se copian al chat ni a un archivo: se informan cantidades, estados e ids. No se lee el `.env` del servidor ni las variables de PM2. **Nunca se prueba un cobro en producción** ni se escribe a mano en su base: el circuito de pagos se prueba en sandbox local (`docs/11` Parte J).
- **Pruebas de integración de a una sesión.** Escriben en la base de desarrollo del contenedor `sigev-db`, que comparten todas las carpetas de trabajo. Como solo una sesión escribe código a la vez, alcanza con respetar el turno.
- **La plata no se toca de costado.** `src/lib/treasury` y `src/lib/mp` solo cambian si la spec lo dice, y la verificación final lo audita con `git diff --stat`.
- **Los manuales acompañan al código.** Una feature que cambia una pantalla, una regla o un cron actualiza su Markdown de `docs/manuales/`, re-captura lo que cambió y regenera el Word (`npm run docs:build`) en el mismo commit. Las capturas salen de una copia local con datos inventados, nunca de producción.
- **Mails de prueba** solo a las direcciones que la coordinadora pasa en el encargo.
- **Idioma.** La interfaz, en español de Argentina; el código, las tablas y los commits, en inglés (`CLAUDE.md`).
- **Next.js de este proyecto** difiere del conocido: leer la guía en `node_modules/next/dist/docs/` antes de escribir código (ver `AGENTS.md`).
- **Si se rompe el índice de git** por un corte: `mv .git/index .git/index.roto && git reset`, y después leer el registro de avance y `git log` antes de redespachar nada.

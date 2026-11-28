# Mapa 10 — Estado del proyecto y pendientes

Fuentes: `git log` (855 commits), `git branch`, `git status`, `docs/07-plan-de-etapas.md`, `CLAUDE.md` ("Prioridad actual"), `docs/10`, `docs/11`, `docs/manuales/HALLAZGOS-2026-09-11.md`.
**Todo tiene fecha tope 12/09/2026; hoy es 27/11/2026.** Lo que figura como "pendiente en producción" puede haberse hecho después sin que quede en el repo: preguntar a Mariano antes de darlo por abierto. Lo que digo de producción sale de los docs (no puedo ver el VPS).
`main` = `origin/main` = `d449b24` (28/11/2026), lo que corre en producción.

## 1. Módulos: estado según docs y log

| Módulo | Estado (docs) | Evidencia en `main` |
|---|---|---|
| M0 base, M1 padrón, M2 sitio público, shell del panel | cerrados y desplegados (CLAUDE.md/memoria) | merges `94f06ce` (M1), `8823350` (M2), `55a9167` (shell) |
| M3 ASOCIATE + MP | cerrado; sandbox probado; piloto real del socio 306 el 22/08 | merge `1687a06` (+ `c753795`, `34deeae`, `e6e5c9f`) |
| M4A tesorería | CERRADA 22/08 | merge `11021f5` |
| M4B Mercado Pago | CERRADA 23/08; desplegada | merge `672b4d5` |
| M4C crons, notificaciones, salud, padrón electoral | CERRADA 24/08; desplegada; crontab instalado (desde la mudanza: 5 líneas en el del usuario `sigev` y la del backup en el de root) | sin merge propio visible (entró fast-forward); docs/07:265 |
| M4D reparto de la bandeja | CERRADA 10/09; migración `payment_split` aplicada en prod (HALLAZGOS 6.2) | `1bdd302` en main (rama `unmatched-split` ya no existe) |
| Pagos ajenos en el reconcile | CERRADO/DESPLEGADO 11/09 | `243aa26` |
| IPN vieja responde 200 con JSON | CERRADO 12/09; desplegado según memoria (09f8560); falta verificar en nginx | `e15af44`, `09f8560` |
| M5 panel de socio (5A+5B) | COMPLETO 25/08 | merges `5767b61` (5A), `95da8c7` (5B) |
| M6 re-empadronamiento + cierre de libro | CERRADO; DESPLEGADO 27/08 | merge `6650731` |
| Exención de cuota (Art. 7 a.4) | CERRADA 27/08, mergeada y desplegada (HALLAZGOS 6.1) | merge `a609979` |
| M7 Reportes | CERRADO, MERGEADO, DESPLEGADO 03/09 (3 migraciones) | merges `0c883bf`, `b8bc6e9` (filtros del mapa) |
| Llave `colaborador_habilitado` | verificada, mergeada | `6ca79be` en main; informe en `docs/superpowers/verification/` |
| Pestañas "Carpeta", nav móvil de `/mi` | mergeadas 02/09 | `e9355fe`, `7f5fd62` en main |
| Mejoras visuales (home/admin, actividades, ubicación, configuración, salud, actas, padrón electoral), documentos institucionales, usuarios-roles, invitación por correo, paso DNI, admisión ASOCIATE (+ bloqueo por email) | mergeadas 27/08-01/09 | merges `faabbf8`, `a1a10ea`, `69aab91`, `d9416ad`, `504f682`, `d55e70b`, `039e882`, `3fe0623`, `f3ad0ee`, `5952027`, `69c6c56`, `d66180d`, `6a46f5d`, `01ca214`, `bed3d48` (retry 429 + cron 03:17) |
| Serie de manuales Word (T1-T7, M1-M3, R1-R2) | mergeada en ff 12/09 | `4372ff2` |
| Mudanza de SIGeV a un usuario propio (`sigev`, PM2 y crontab propios, `deploy/`, `docs/infra/runbook.md`) | hecha y desplegada el 28/11/2026 (fases 0 y A a G; corte de 8 segundos a las 12:18); falta la fase H, el retiro de lo viejo de root, desde el 05/12/2026 | `d449b24`; bitácora del kit (`C:\git\vps-contabo\bitacora.md`) |

Después del 12/09 no hay ningún módulo nuevo: lo único que entró a `main` es el mapa, el proceso de trabajo y la mudanza (27 y 28/11, hasta `d449b24`).

## 2. Lo prometido y no hecho (abierto según los docs)

**Operativo / verificación en producción (confirmar si ya se hizo)**
0. **Mudanza al usuario `sigev` (28/11/2026), lo que queda:** la fase H (retiro de lo viejo de root) desde el 05/12/2026, con el OK de Mariano y sus condiciones (`docs/infra/runbook.md`, sección 3, fase H); hasta entonces nadie hace `git pull` ni despliega en `/root/dev/ciudadela`. Mirar los logs de las primeras corridas con la estructura nueva (`/srv/sigev/logs/cron-<tarea>.log`): las diarias del 29/11, el recordatorio del 30/11 a las 10:00 y el devengo del 01/12 a las 00:30, y el `[backup] OK` de las 04:00 del 29/11 en `/var/log/sigev-backup.log`. El DNS de `sigev.redaccion.ar` en Cloudflare lo revisó Mariano el 28/11/2026 y lo dio por resuelto. Para una tarea aparte: el comentario de `src/app/api/cron/digest/route.ts:8` todavía nombra `/var/log/sigev-cron.log`, y el `pgrep` del despliegue en curso (runbook 4.1) ve también los despliegues de drmartin.
1. `scripts/fix-withdrawal-reasons.ts --apply` en el VPS, corrido como `sigev` (`docs/infra/runbook.md`, 4.10; pendiente de la 6A: docs/07:1172, docs/10:831 "pendiente hace semanas"). T3 (`docs/manuales/tecnica/T3-instalacion-despliegue-operacion.md:852`) lo describe: primero en seco, después `--apply`.
2. Débito del socio 14 del 10/09 "tiene que entrar solo" (CLAUDE.md, "Verificación real pendiente de la 4B"); CA 13 de docs/07:195 sigue en ⏳ ("suscripciones vinculadas y débito del 10/09 registrado"). Memoria: webhooks de MP llegan tarde o no llegan (ABIERTO); docs/07:~490 anota "el webhook que no llegó para uno de los dos débitos del 10/09".
3. IPN vieja: tras el deploy, `grep -h "Feed v2.0" /var/log/nginx/access.log | tail -5` debe mostrar 200 y MP dejar de reintentar las de agosto (docs/07:~519; memoria: "falta ver el primer reintento con 200").
4. Pagos ajenos (`docs/10` §4.11): descartar la fila de $94,88 del 10/09 en la bandeja y verificar `paymentsForeign` en la corrida siguiente a la factura mensual de MP (alrededor del 10).
5. 4D (`docs/10` §4.10): repartir la fila de $18.000 del 08/09 en 2+1; migración ya aplicada, la verificación de pantalla no consta como hecha.
6. Reportes (`docs/10` §4.9 punto 5): revisar Cloudflare Security -> Events por POST a `/reportes` la primera semana; igual pendiente sin dueño ni fecha: revisar si la regla WAF bloqueó POSTs a `/asociate` (§4.8; HALLAZGOS 5.14).
7. Reportes: la migración renumera (el "N° 16" pasó a N° 1): comunicar si ya se dio ese número (docs/10 §4.9).
8. Estatuto en producción: `import-estatuto.ts` + actualizar la descripción en `/admin/documentos` (el PDF es el texto reformado) — docs/10 §4.7, docs/07 checklist; memoria dice documentos institucionales desplegados 30/08.

**Checklist de lanzamiento (docs/07:1408, "cuando IGJ oficialice")** — no sé si la IGJ oficializó: confirmar que `EMAIL_ALLOWLIST` esté borrada del `.env` del VPS (los contadores de producción muestran que no bloquea nada desde al menos el 30/09/2026: deducido de las corridas, el `.env` no se leyó; definida, los avisos a socios NO salen) · SPF/DKIM/DMARC (Brevo ya autenticado) · carga completa de fichas (160 vigentes: 36 activos + 124 adherentes) · vincular suscripciones preexistentes (`docs/10` §4.4) · acta marco de admisión digital (REG-12) · textos legales aprobados por la CD y cargados en `/admin/configuracion` (el seed trae borradores marcados "[BORRADOR]") · las cinco tareas en el crontab de `sigev` y el backup en el de root (el devengo ya corría; se comprueban con `docs/infra/runbook.md`, 4.7 y 4.8, no con el `crontab -l` de root) · cargar `digest_recipients` (sin eso el resumen diario no se manda a nadie) · reanudar (o decidir) los dos recordatorios en Configuración → Avisos (nacen pausados y Salud no lo recuerda) · activar `asociate_activo` · prender `colaborador_habilitado` · actualizar descripción del estatuto · convocar re-empadronamiento dentro de los 90 días. Nota: con `asociate_activo` apagado y allowlist puesta "el sitio está publicado pero nadie lo conoce".

**Decisiones de producto abiertas**
- M7 (docs/07:1384), 6 puntos: texto propio de consentimiento de Reportes (hoy usa el de ASOCIATE), mostrar o no el motivo de desestimación, rotulado "Recibido"/"Sin presentar", si una iniciativa lleva organismo, marcador del mapa enfocable sin acción, Enter sin opción en `StreetPicker` (compartido con ASOCIATE).
- Copy que cita artículos de la reforma por cotejar contra el estatuto anterior (spec 2026-09-02 §9; CLAUDE.md "Prioridad actual"). El estatuto reformado sigue en trámite ante la IGJ (README) — dato viejo, puede haber cambiado.
- Importe BRUTO de MP asentado (3.000 entran netos 2.852,91): "decisión nunca tomada" (docs/07:~490).
- Sin camino: socio VIGENTE con dos débitos vivos (cancelar solo para dados de baja; `mp_subscriptions.member_id` no es unique); suscripción duplicada del socio 255; reimputar un débito anulado por mostrador fuera de la bandeja.

**Deuda técnica anotada**
- CLAUDE.md: 4 formularios y 9 `<select>` crudos sin migrar a `synced-fields` (planos en modo oscuro; HALLAZGOS 5.11: `components/ui/select.tsx` sin importadores); `AdminActor` no devuelve roles vivos (doble `auth()`); el layout de `/mi` hace una consulta extra por render; DNIs de ASOCIATE/REEMPADRONATE se guardan sin pasar por sharp (docs/08).
- docs/07: foco de `parseForm` sin consumir; `ARREARS_BATCH_MAX = 25` de cesantía cuenta socios, no llamadas de red (sigue en `src/lib/treasury/rules.ts`); navegación por ejercicio ausente en Deudores/Efectivo/Recibos; aviso `review` en `health.ts` por `paymentsForeign > 0` sin recuperados; etiquetas legibles para contadores del reconcile; seguimiento 4D "refund sobre fila vacía" (memoria).
- HALLAZGOS-2026-09-11: 20 filas "deuda" y 10 "duda", ver sus secciones 1-6 (p. ej. `MpSubscription.planId` muerto, `emailUsable` copiada 6 veces, tope de 60 cuotas escrito 3 veces, `startMemberPaymentAction` no audita el bloqueo por exención, `/mi/solicitudes` sin paginar, `reminder` diferido no se levanta solo, `X-Real-IP` depende de 22 `set_real_ip_from` de Nginx, `auditStrict` ya tiene 3 llamadores).
- Infra: no hay CI (ni `.github/`) y `deploy/scripts/deploy.sh` no corre tests; `DEV_TUNNEL_ORIGINS` hardcodeado en `next.config.ts`; `docs/09` conserva `[PENDIENTE]` de 17/08 sin re-verificar (ufw, rclone, pm2-logrotate, SSH sin password); `deploy/backup/sigev-backup.sh` respalda también `cbinfra`/`sir_database` de otras personas (sus rutas solo se cambian por variable en las pruebas).

## 3. Ramas y archivos sin commitear
- Ramas locales: `activities-revamp`, `feat/m4b-mercadopago`, `fix/mp-retry-jitter-retry-after`, `m5a-member-panel`, `m5b-debit-requests`, `usuarios-roles` — **las seis figuran en `git branch --merged main`** (y `--no-merged` está vacío): se pueden borrar sin perder nada (últimos commits 23/08-30/08). Remoto: solo `origin/main`. Sin worktrees extra ni stash (`git worktree list` solo `main`).
- `git status`: `M datos/padron_socios.xlsx` (binario modificado, no abierto; el diff es 40754 -> 40729 bytes: contiene datos personales, decidir con Mariano si se commitea); `?? assets/hero-2.jpg` (variante de hero sin usar; `hero-3.jpg` es la de la home, tracked); `?? est/` (un `.docx` descomprimido del estatuto, en raíz, de 31/08-02/09: basura de extracción, ya existe `datos/estatuto.docx`). `padron-import-report.txt` en la raíz está gitignored.
- Para sesiones nuevas: crear rama desde `main`, push por `ssh://git@ssh.github.com:443/...` con la deploy key (regla global); el commit/push de la rama lo pide Mariano tras cada tarea.

## 4. Contradicciones entre CLAUDE.md, docs, README y el log
1. **CLAUDE.md "Prioridad actual"**: exención "en la branch `fee-exemption`, sin mergear y sin desplegar" → falso: merge `a609979` y desplegada (HALLAZGOS 6.1).
2. **CLAUDE.md**: fase 4D "en la rama `unmatched-split`" con migración pendiente → mergeada (`1bdd302`) y migración aplicada en prod (HALLAZGOS 6.2). El texto sobre el 08/09 "esperan ese despliegue" es historia.
3. **CLAUDE.md**: llave `colaborador_habilitado` "implementada en la rama `collaborator-switch`" → ya está en main (`6ca79be`, `4f1e1c4`, `497ae34`); la rama no existe.
4. **docs/07:1261**: "Módulo 7 — Reportes — CERRADO (02/09/2026), sin mergear y sin desplegar" y título del archivo "Módulos 0 a 6" → M7 mergeado (`0c883bf`) y desplegado 03/09 (CLAUDE.md; HALLAZGOS 6.3).
5. **docs/07:1172** "Lo que queda del Módulo 6: revisión final, merge y despliegue" → ya mergeado (`6650731`) y desplegado 27/08.
6. **README.md**: "283 filas" (son 278), staging `sigev.redaccion.ar` y MP en modo prueba (staging dado de baja 20/08; MP productivo desde 22/08), lista de docs solo 01-08 y "Módulos 0-6" (HALLAZGOS 6.4-6.5). Es el doc más viejo del repo.
7. **docs/03**: "Next.js 15+" (es 16.3.1), tabla de crons de 5 filas con un cron de vitalicios que no existe (el real: cinco tareas en el crontab de `sigev` y el backup en el de root, `docs/infra/runbook.md` 4.7; la sección ya lleva la nota "Histórico"), `/admin/salud` con "espacio en disco" que no existe, y el flujo de deploy sin el paso `db seed` (HALLAZGOS 5.1-5.4). **docs/08**: "npm audit en CI básico" pero no hay CI (5.5); lista de Turnstile incompleta (5.6).
8. **CLAUDE.md §Stack** lista los formularios con Turnstile sin Reportes (paso 1) ni REEMPADRONATE (paso 1), que también lo llevan (HALLAZGOS 5.6). `docs/09` marca "LISTO PARA USAR" el server block del staging, ya dado de baja.
9. CLAUDE.md: "`scripts/docs`" y "docs:build" existen, pero `capture-plan.ts` remite a `.superpowers/sdd/manuales/siembra.md` (gitignored) mientras que lo versionado es `docs/manuales/img/SIEMBRA.md`.
10. T3/T7 y docs/07 dan cifras de tests distintas (3232 en M7 con 210 archivos; "unos 4169 casos" en T3; 4183 casos / 297 archivos en T7 el 11/09): medir de nuevo antes de citar.
11. CLAUDE.md dice 160 vigentes = 36 + 124 y 118 bajas; es la foto del import del 21/08: producción cambió desde entonces (altas web, convocatoria). No usar como dato vivo.
12. docs/07:1435 remite a `docs/10` §4.6 para el procedimiento del devengo, pero §4.6 es la verificación post-deploy genérica; el devengo está en §4.5 y `docs/11` Parte H (referencia desfasada).

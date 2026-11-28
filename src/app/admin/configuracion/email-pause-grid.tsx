"use client";
// La grilla de correos de Configuración → Avisos (pausa de correos, spec
// 2026-11-28 §5.5): los cuatro que se pueden pausar, con su interruptor, y debajo
// —en un desplegable— los veintidós que no.
//
// LA TRAMPA DE ESTE ARCHIVO: la grilla se renderiza DENTRO del `<form>` de
// `updateConfigAction` (el panel Avisos vive ahí; ver `config-form.tsx`), y esa
// action escribe sus nueve claves SIEMPRE y trata un campo ausente como vacío.
// Por eso la grilla no puede sumar ningún control con `name`, ni un `<input>`, ni
// un botón que envíe el formulario: cada interruptor es un `<button type="button">`
// que llama a `setEmailPauseAction` con un objeto, y un "Guardar" del formulario
// nunca toca una pausa (ni una pausa toca los destinatarios del resumen). Lo
// fija `tests/email-pause-grid.test.ts`.
//
// Pausar aplica al instante; reanudar pide confirmación, porque desde ese momento
// el correo le vuelve a llegar a la gente. Mientras hay una llamada en vuelo los
// cuatro interruptores quedan deshabilitados: un segundo clic escribiría un
// segundo asiento de auditoría, y dos primeros `upsert` de la misma clave se
// pisan.
import { useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { Lock, Mail } from "lucide-react";

import { FormMessage } from "@/components/admin/form-message";
import { PanelHeader } from "@/components/admin/panel-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { EmailPauseRow } from "@/lib/admin/email-pause-view";
import { emailPauseBadgeVariant } from "@/lib/admin/status-badges";
import { ALWAYS_ON_EMAIL_GROUPS, type PausableEmailKind } from "@/lib/email/kinds";
import { cn } from "@/lib/utils";
import { setEmailPauseAction } from "./actions";

export const PAUSE_SAVE_FAILED = "No se pudo guardar el cambio. Probá de nuevo.";

type PauseAction = (input: { kind: PausableEmailKind; paused: boolean }) => Promise<{ error?: string }>;

/** Llama a la action y devuelve el mensaje de error que hay que mostrar, o `null`.
 *
 *  Cuatro desenlaces:
 *  - la action DEVUELVE `{ error }` (sesión caída, pedido inválido): se muestra;
 *  - la action TIRA un error de la base o de red: se dice que no se guardó, sin el
 *    texto crudo;
 *  - la action TIRA un error interno de Next que no es una redirección
 *    (`notFound()`, etc.): `unstable_rethrow` lo deja pasar;
 *  - la action termina en `redirect(...)`: ver el comentario del `catch`. */
export async function changeEmailPause(
  action: PauseAction,
  kind: PausableEmailKind,
  paused: boolean,
): Promise<string | null> {
  try {
    const result = await action({ kind, paused });
    return result?.error ?? null;
  } catch (e) {
    // La redirección NO se re-lanza, a propósito. Llamada desde el cliente, la
    // promesa de la action se RECHAZA con un error de redirección marcado
    // `handled`, pero la navegación ya la disparó el reducer de Next
    // (server-action-reducer.js, ~241-259). Re-lanzarlo lo manda al
    // `RedirectBoundary`, cuyo `getDerivedStateFromError` REMONTA el subárbol
    // (redirect-boundary.js, ~57-67): el formulario de las nueve claves perdería
    // lo que el operador tenía escrito sin guardar. Un cambio sólo de
    // `searchParams` no remonta la página (layout-router.js, ~549), así que
    // tragarlo acá conserva los borradores y la pantalla igual navega al cartel.
    if (isRedirectError(e)) return null;
    // Cualquier OTRO error interno de Next (`notFound()`, etc.) sí tiene que
    // llegar a su frontera.
    unstable_rethrow(e);
    return PAUSE_SAVE_FAILED;
  }
}

// "El último día del mes a las 10:00 · socios con…": el "a quién" del catálogo
// empieza en mayúscula porque es un renglón suelto; pegado después del punto
// medio se lee como continuación.
function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

const ALWAYS_ON_TOTAL = ALWAYS_ON_EMAIL_GROUPS.reduce((n, g) => n + g.emails.length, 0);

export function EmailPauseGrid({ rows }: { rows: EmailPauseRow[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // El diálogo guarda a QUÉ correo se refiere aparte de si está abierto: al
  // cerrarse, Radix lo mantiene montado durante la animación de salida, y un
  // título que se vacía a mitad de camino parpadea.
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<{ kind: PausableEmailKind; label: string } | null>(null);
  // Un ref por interruptor, para devolverle el foco al cerrar el diálogo: sin
  // `DialogTrigger`, el `triggerRef` de Radix es null y el foco caería al <body>.
  const switchRefs = useRef<Partial<Record<PausableEmailKind, HTMLButtonElement | null>>>({});

  function change(kind: PausableEmailKind, paused: boolean) {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const message = await changeEmailPause(setEmailPauseAction, kind, paused);
      if (message) setError(message);
    });
  }

  function toggle(row: EmailPauseRow) {
    // `aria-disabled` no impide el clic como `disabled`: la guarda es ésta.
    if (pending) return;
    if (row.paused) {
      // Reanudar: se pregunta antes. Pausar aplica sin preguntar.
      setTarget({ kind: row.kind, label: row.label });
      setOpen(true);
    } else {
      change(row.kind, true);
    }
  }

  return (
    <section aria-labelledby="correos-sistema" className="space-y-4">
      <PanelHeader
        icon={Mail}
        titleId="correos-sistema"
        title="Correos que manda el sistema"
        description="Un correo pausado no sale y no se manda después al reanudar. Cuántos no salieron lo dice cada tarea en Salud. El cambio aplica al instante."
      />
      {error && <FormMessage kind="error" box>{error}</FormMessage>}
      <Card className="gap-0 py-0">
        <ul className="divide-y divide-border">
          {rows.map((row) => {
            const descId = `correo-${row.kind}-detalle`;
            return (
              <li
                key={row.kind}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 px-3 py-1 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={!row.paused}
                  aria-label={row.label}
                  aria-describedby={descId}
                  ref={(el) => { switchRefs.current[row.kind] = el; }}
                  aria-disabled={pending}
                  onClick={() => toggle(row)}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-disabled:cursor-wait aria-disabled:opacity-60"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "relative inline-flex h-6 w-10 shrink-0 rounded-full ring-1 ring-inset ring-border transition-colors motion-reduce:transition-none after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-background after:shadow-sm after:transition-transform motion-reduce:after:transition-none",
                      row.paused ? "bg-muted" : "bg-primary after:translate-x-4",
                    )}
                  />
                </button>
                <div className="min-w-0 py-3">
                  <p className="text-sm font-medium">{row.label}</p>
                  <div id={descId} className="space-y-0.5">
                    <p className="text-sm text-muted-foreground">
                      {row.when} · {lowerFirst(row.to)}
                    </p>
                    {(row.pausedNote || row.nextNote) && (
                      <p className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
                        {row.pausedNote && <span className="font-medium">{row.pausedNote}</span>}
                        {row.nextNote && <span className="text-muted-foreground">{row.nextNote}</span>}
                      </p>
                    )}
                  </div>
                </div>
                <Badge
                  variant={emailPauseBadgeVariant(row.paused)}
                  className="col-start-2 mb-2 justify-self-start sm:col-start-3 sm:mt-3 sm:mb-0"
                >
                  {row.paused ? "Pausado" : "Activo"}
                </Badge>
              </li>
            );
          })}
        </ul>
      </Card>

      <details className="group rounded-xl bg-card ring-1 ring-foreground/10">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2 text-sm font-medium outline-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
          <span>Siempre activos ({ALWAYS_ON_TOTAL})</span>
          <span aria-hidden className="text-primary group-open:hidden">Ver</span>
          <span aria-hidden className="hidden text-primary group-open:inline">Ocultar</span>
        </summary>
        <div className="space-y-4 border-t px-4 py-3">
          {ALWAYS_ON_EMAIL_GROUPS.map((group) => (
            <section key={group.title} className="space-y-1">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {group.title}
              </h3>
              <p className="max-w-prose text-sm text-muted-foreground">{group.reason}</p>
              <ul className="divide-y divide-border">
                {group.emails.map((email) => (
                  <li key={email.template} className="flex items-center gap-2 py-1.5 text-sm">
                    <Lock aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">{email.label}</span>
                    <span aria-hidden className="shrink-0 text-xs text-muted-foreground">Siempre activo</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </details>

      {/* DialogContent se monta en un portal, FUERA del <form>: nada de lo que
          hay acá abajo viaja con el formulario de las nueve claves. */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          // El foco inicial queda en "Cancelar" (lo que hace Radix); al cerrar,
          // vuelve al interruptor del correo, no al <body>.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (target) switchRefs.current[target.kind]?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{`¿Reanudar "${target?.label ?? ""}"?`}</DialogTitle>
            <DialogDescription>
              Desde ahora vuelve a salir. Lo que no salió mientras estuvo pausado no se manda.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" className="min-h-11">Cancelar</Button>
            </DialogClose>
            <Button
              type="button"
              className="min-h-11"
              disabled={pending}
              onClick={() => {
                if (pending) return;
                setOpen(false);
                if (target) change(target.kind, false);
              }}
            >
              Reanudar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

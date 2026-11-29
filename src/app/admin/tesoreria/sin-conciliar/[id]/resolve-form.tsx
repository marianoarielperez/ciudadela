"use client";
// Las dos salidas NO societarias de una fila abierta: registrarla como ingreso no
// societario, o descartarla.
//
// Ya no son dos <details> al pie de la pantalla: son el panel del CAMINO ELEGIDO.
// El operador responde antes "¿de qué es este cobro?" (`resolve-chooser.tsx`) y
// recién entonces ve el formulario de la salida que eligió, abierto y sin nada
// más compitiendo.
//
// Son dos formularios y no uno con un switch, porque son dos decisiones distintas
// y de peso distinto: una declara que la plata es de la asociación pero de ningún
// socio, y la otra que no se le atribuye a nadie. Cada una con su action, su
// estado y su botón.
//
// La primera salida —imputarle la plata a socios— es el REPARTO, y vive en
// `split-form.tsx`.
import Link from "next/link";
import { useActionState } from "react";
import { FormMessage } from "@/components/admin/form-message";
import { TextField, useSyncedForm } from "@/components/admin/synced-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INLINE_LINK } from "@/lib/admin/link-styles";
import { VOIDED_INCOME_NOTICE, resolveHref } from "@/lib/admin/unmatched-resolve";
import { formatARS } from "@/lib/format";
import { INCOME_CONCEPT_HINT, INCOME_CONCEPT_SUGGESTIONS } from "@/lib/treasury/labels";
import { cn } from "@/lib/utils";
import { dismissUnmatchedAction, registerAsOtherIncomeAction } from "./actions";

const PANEL = "space-y-4 rounded-xl border bg-card p-4";

export function DismissForm({ rowId, offerIncome }: {
  rowId: number;
  /** `false` en la vista Reembolsado: ahí no hay ingreso que ofrecer. */
  offerIncome: boolean;
}) {
  const [state, formAction, pending] = useActionState(dismissUnmatchedAction, {});
  // Controlado y sincronizado: el panel ya no se cierra al terminar la action, así
  // que un rechazo no puede borrarle al operador el motivo que escribió.
  const { formRef, field } = useSyncedForm({ reason: "" }, { idPrefix: "dismiss" });
  return (
    <section className={PANEL}>
      <h3 className="text-base font-semibold">Descartar este cobro</h3>
      <form ref={formRef} action={formAction} className="space-y-4">
        <input type="hidden" name="rowId" value={rowId} />
        <TextField
          label="Motivo"
          field={field("reason")}
          maxLength={200}
          className="max-w-md"
          placeholder="Por qué esta plata no se le imputa a nadie"
          hint={
            <>
              Queda escrito en la fila. Descartar es para lo que <strong>no</strong> es plata de la
              vecinal: un cobro de prueba, un error de Mercado Pago.
              {offerIncome && (
                <>
                  {" "}
                  Si la plata entró y es de la asociación,{" "}
                  <Link className={INLINE_LINK} href={resolveHref(rowId, { es: "ingreso" })}>
                    registrala como ingreso no societario
                  </Link>
                  .
                </>
              )}
            </>
          }
        />
        {state.error && <FormMessage kind="error">{state.error}</FormMessage>}
        <Button type="submit" variant="destructive" className="min-h-11 px-4" disabled={pending}>
          {pending ? "Descartando…" : "Descartar"}
        </Button>
      </form>
    </section>
  );
}

export function OtherIncomeForm({ rowId, amount, paidAt, voidedIncomeId }: {
  rowId: number;
  amount: number;
  /** Ya formateada en es-AR: el ingreso lleva el día en que MP cobró. */
  paidAt: string;
  /** El ingreso anulado que sigue ocupando este cobro, si lo hay. */
  voidedIncomeId: number | null;
}) {
  // Con un registro anulado el formulario no existe: la action lo rechazaría. Se
  // muestra el aviso y el enlace al ingreso, donde el concepto se corrige.
  if (voidedIncomeId !== null) {
    return (
      <section className={PANEL}>
        <h3 className="text-base font-semibold">Registrar como ingreso no societario</h3>
        {/* `role="none"`: es ayuda estática, no la respuesta a una acción; un
            `alert` interrumpiría al lector de pantalla apenas se abre el panel. */}
        <FormMessage kind="warning" box as="div" role="none">
          {VOIDED_INCOME_NOTICE}{" "}
          <Link className={INLINE_LINK} href={`/admin/tesoreria/otros-ingresos?ingreso=${voidedIncomeId}`}>
            Ver ese ingreso
          </Link>
        </FormMessage>
      </section>
    );
  }
  return <IncomeFormPanel rowId={rowId} amount={amount} paidAt={paidAt} />;
}

function IncomeFormPanel({ rowId, amount, paidAt }: { rowId: number; amount: number; paidAt: string }) {
  const [state, formAction, pending] = useActionState(registerAsOtherIncomeAction, {});
  const { values, setValue, formRef, field } = useSyncedForm({ concept: "", note: "" }, { idPrefix: "income" });
  return (
    <section className={PANEL}>
      <h3 className="text-base font-semibold">Registrar como ingreso no societario</h3>
      <form ref={formRef} action={formAction} className="space-y-4">
        <input type="hidden" name="rowId" value={rowId} />
        <div className="space-y-2">
          {/* La etiqueta va ARRIBA de los atajos y apunta al input (que está justo
              debajo de ellos): el grupo conserva su propio nombre accesible. */}
          <Label htmlFor={field("concept").id}>Concepto</Label>
          {/* Atajos de ortografía, no categorías: un toque completa el campo, que
              sigue siendo texto libre. Salen de la MISMA constante que el
              formulario de Otros ingresos. */}
          <div role="group" aria-label="Conceptos frecuentes" className="flex flex-wrap gap-2">
            {INCOME_CONCEPT_SUGGESTIONS.map((s) => {
              const pressed = values.concept === s;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={pressed}
                  className={cn(
                    "min-h-11 rounded-full border px-4 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                    // Pulsado con el par RELLENO: `text-primary` sobre `bg-primary/10`
                    // a 14px mide ~4,1:1 y no llega a AA (el proyecto ya rechazó ese par).
                    pressed ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary",
                  )}
                  onClick={() => {
                    setValue("concept", s);
                    document.getElementById(field("concept").id)?.focus();
                  }}
                >
                  {s}
                </button>
              );
            })}
          </div>
          <Input
            {...field("concept")}
            maxLength={200}
            autoComplete="off"
            className="max-w-md"
            placeholder="Alquiler del salón, rifa, evento…"
          />
          <p className="text-xs text-muted-foreground">{INCOME_CONCEPT_HINT}</p>
        </div>
        <TextField label="Nota (opcional)" field={field("note")} maxLength={200} className="max-w-md" />
        <p className="text-sm">
          Se registra un ingreso de{" "}
          <span className="font-mono font-semibold tabular-nums">{formatARS(amount)}</span>, fechado
          el {paidAt}, que es el día en que Mercado Pago lo cobró.{" "}
          <span className="text-muted-foreground">
            No emite recibo: la serie numerada es de las cuotas sociales.
          </span>
        </p>
        {/* El rechazo por un registro anterior anulado ya no es un callejón:
            lleva al ingreso del que habla, donde el concepto se corrige sin
            anular. Viaja el id, nunca el texto que escribió el operador. */}
        {state.error && (
          <FormMessage kind="error">
            {state.error}
            {state.income && (
              <>
                {" "}
                <Link
                  className={cn(INLINE_LINK, "font-medium underline underline-offset-2")}
                  href={`/admin/tesoreria/otros-ingresos?ingreso=${state.income.id}`}
                >
                  Ver ese ingreso en Otros ingresos
                </Link>
              </>
            )}
          </FormMessage>
        )}
        <Button type="submit" className="min-h-11 px-4" disabled={pending}>
          {pending ? "Registrando…" : "Registrar el ingreso"}
        </Button>
      </form>
    </section>
  );
}

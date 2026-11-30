"use client";
// El concepto de un ingreso NO societario, con sus botones rápidos.
//
// Lo usan el panel de ingreso de la bandeja (`sin-conciliar/[id]/resolve-form.tsx`)
// y `RegisterIncomeForm` (`otros-ingresos/income-forms.tsx`), que desde el spec
// 2026-11-30 también se carga en Efectivo. Es un componente y no un bloque copiado
// para que las pantallas no puedan divergir: los atajos resuelven la ORTOGRAFÍA
// (ver `INCOME_CONCEPT_SUGGESTIONS`), y eso sólo sirve si el operador encuentra los
// mismos botones, con el mismo comportamiento, en todas partes. Ojo: cambiar una
// clase cambia todas las pantallas, y la bandeja tiene que quedar igual por fuera.
//
// El estado no vive acá: el valor y el `id` llegan en el `field("concept")` de
// `useSyncedForm`, y `onPick` es su `setValue("concept", …)`. Así el campo sigue
// controlado por el formulario que lo contiene y el reset de React 19 no lo borra.
import type { FieldBinding } from "@/components/admin/synced-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INCOME_CONCEPT_HINT, INCOME_CONCEPT_SUGGESTIONS } from "@/lib/treasury/labels";
import { cn } from "@/lib/utils";

export function IncomeConceptField({ field, onPick, inputClassName, placeholder }: {
  /** `field("concept")` de `useSyncedForm`. */
  field: FieldBinding;
  /** `setValue("concept", s)`: un toque escribe el texto entero. */
  onPick: (concept: string) => void;
  inputClassName?: string;
  placeholder?: string;
}) {
  return (
    <div className="space-y-2">
      {/* La etiqueta va ARRIBA de los atajos y apunta al input (que está justo
          debajo de ellos): el grupo conserva su propio nombre accesible. */}
      <Label htmlFor={field.id}>Concepto</Label>
      {/* Atajos de ortografía, no categorías: un toque completa el campo, que
          sigue siendo texto libre. Pulsado sólo si el texto es EXACTAMENTE ese:
          "Donación extra" ya es otra cosa y ningún botón la representa. */}
      <div role="group" aria-label="Conceptos frecuentes" className="flex flex-wrap gap-2">
        {INCOME_CONCEPT_SUGGESTIONS.map((s) => {
          const pressed = field.value === s;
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
                onPick(s);
                // El foco va al campo: lo que sigue casi siempre es completar el
                // texto ("Alquiler del salón" → "… del 14/12, cumpleaños").
                document.getElementById(field.id)?.focus();
              }}
            >
              {s}
            </button>
          );
        })}
      </div>
      <Input
        {...field}
        maxLength={200}
        autoComplete="off"
        className={inputClassName}
        placeholder={placeholder}
      />
      <p className="text-xs text-muted-foreground">{INCOME_CONCEPT_HINT}</p>
    </div>
  );
}

// La pantalla del mostrador (spec 2026-11-30-efectivo-que-vas-a-cobrar, §6.5).
// Cuatro vistas en una sola URL, y las decide la función pura `cashDeskView`:
//
// - `ask` (la URL pelada, que es la pestaña): "¿Qué vas a cobrar?", dos tarjetas.
// - `socio` (`?es=socio`, o una búsqueda compartida sin `es`): el buscador. GET
//   plano, como el padrón: la búsqueda queda en la URL y se puede compartir o
//   recargar.
// - `member` (`?socio=`): la ficha corta más el formulario de cobro. Manda sobre
//   todo lo demás, porque es lo que traen la ficha, la cuenta corriente,
//   Exenciones y el link de pago, y ninguno pasa por la pregunta.
// - `ingreso` (`?es=ingreso`): el formulario de Otros ingresos, sin recibo.
//
// `member` e `ingreso` no se muestran nunca juntas, y no es sólo diseño: el
// formulario de cobro y el de ingresos usan `useSyncedForm` sin `idPrefix` y
// renderizan los mismos ids (`concept`, `amount`, `note`).
//
// El encabezado NO se escribe acá: lo pone el layout de Tesorería.
import Link from "next/link";
import { EmptyState } from "@/components/admin/empty-state";
import { FormMessage } from "@/components/admin/form-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cashDeskView, cashHref } from "@/lib/admin/cash-desk";
import { isoCivilDay } from "@/lib/admin/iso-civil-day";
import { memberStatusBadgeVariant } from "@/lib/admin/status-badges";
import { requireAdmin } from "@/lib/auth/require-admin";
import { formatARS } from "@/lib/format";
import { CATEGORY_LABELS, STATUS_LABELS } from "@/lib/members/labels";
import { prisma } from "@/lib/prisma";
import { fetchMemberAccount } from "@/lib/treasury/account";
import { activeExemption, adminExemptionNotice } from "@/lib/treasury/exemptions";
import { feeValueReader } from "@/lib/treasury/fee-values";
import { searchMembers } from "@/lib/treasury/member-search";
import { cashConceptsFor } from "@/lib/treasury/rules";
import { RegisterIncomeForm } from "../otros-ingresos/income-forms";
import { CashChooser, CashChosenLine } from "./cash-chooser";
import { CashForm } from "./cash-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Efectivo — SIGeV" };

export default async function EfectivoPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireAdmin();
  if (!actor.ok) return <FormMessage kind="error" box>{actor.error}</FormMessage>;
  const sp = await props.searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim() ?? "";
  const es = Array.isArray(sp.es) ? sp.es[0] : sp.es;
  const socio = Number(Array.isArray(sp.socio) ? sp.socio[0] : sp.socio);
  const memberId = Number.isInteger(socio) && socio > 0 ? socio : null;
  const view = cashDeskView({ es, socio: memberId, q });

  if (view === "ask") return <CashChooser />;

  if (view === "ingreso") {
    return (
      <div className="space-y-4">
        <CashChosenLine path="ingreso" />
        <Card>
          {/* h3: cuelga del h2 de la línea "Estás cobrando", que titula la vista. */}
          <CardHeader><CardTitle as="h3">Registrar un ingreso no societario</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {/* El mismo formulario de Otros ingresos, no una copia: la action
                registra y redirige allá, que es donde el operador ve el
                ingreso asentado. Sin aviso arriba, así que el foco va al monto. */}
            <RegisterIncomeForm today={isoCivilDay()} autoFocus />
            <p className="text-sm text-muted-foreground">
              Al registrarlo vas a Otros ingresos, donde queda en el ejercicio de la fecha que cargaste.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Cada vista lee sólo lo suyo: la ficha no busca en el padrón y el buscador
  // no lee ninguna ficha. `member` sale sólo con un `?socio=` válido; el
  // `memberId !== null` lo repite para que el tipo lo sepa sin un `!`.
  const member = view === "member" && memberId !== null
    ? await prisma.member.findUnique({
        where: { id: memberId },
        include: { memberships: { include: { book: true } } },
      })
    : null;

  if (member) {
    // Solo se leen cuando hace falta: en modo búsqueda nadie mira estos datos y
    // esperarlos alargaba cada tecleo del buscador para nada.
    const [feeValue, exemption] = await Promise.all([
      feeValueReader.current(),
      // La MISMA función que corta en la action: lo que acá se esconde es
      // exactamente lo que el servidor rechaza (defensa en profundidad, no dos
      // criterios distintos).
      activeExemption(prisma, member.id),
    ]);
    const account = await fetchMemberAccount(prisma, member, feeValue);
    const number = member.memberships.find((m) => m.book.status === "open")?.memberNumber ?? null;
    // Al cesante sólo se le cobran las cuotas congeladas: el voluntario y el
    // extraordinario son del que hoy es socio (el servicio los rechaza), y sin
    // pendientes tampoco hay cuotas que cobrarle, porque no devenga nuevas.
    // Al eximido NO se le recortan conceptos acá: el aviso de más abajo
    // reemplaza al formulario ENTERO, así que este valor ni se mira. Un solo
    // mecanismo esconde el cobro, no dos.
    const withdrawn = member.status === "withdrawn";
    const concepts = withdrawn
      ? (account.pendingCount > 0 ? cashConceptsFor(member.category).filter((c) => c === "fees") : [])
      : cashConceptsFor(member.category);
    return (
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{member.fullName}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>N° {number ?? "—"} · {CATEGORY_LABELS[member.category]} · {STATUS_LABELS[member.status]}</p>
            <p>
              Cuotas pendientes: <span className="font-mono tabular-nums">{account.pendingCount}</span>
              {account.debt !== null && account.pendingCount > 0 && (
                <> · deuda <span className="font-mono tabular-nums">{formatARS(account.debt)}</span> a valor vigente</>
              )}
            </p>
            {account.feeAmount !== null && (
              <p>Valor de la cuota: <span className="font-mono tabular-nums">{formatARS(account.feeAmount)}</span></p>
            )}
            <p className="flex gap-3">
              <Link className="text-primary hover:underline" href={`/admin/socios/${member.id}?tab=cuenta`}>Ver cuenta corriente</Link>
              <Link className="text-primary hover:underline" href={cashHref({ es: "socio" })}>Elegir otro socio</Link>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Registrar pago en efectivo</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {withdrawn && (
              // Art. 9 inc. c (REG-16): el cesante salda la deuda ANTES de que la
              // Comisión pueda readmitirlo, así que acá se cobra. El aviso dice
              // las dos cosas que el operador tiene que saber: que el pago es
              // válido y que NO lo reincorpora.
              <FormMessage kind="warning" box as="div">
                <p>
                  Está dado de baja. Podés cobrarle las cuotas que le quedaron pendientes, valuadas
                  al valor vigente de su categoría (Art. 9 inc. c). El pago salda la deuda y le
                  emite recibo, pero <strong>no</strong> lo reincorpora.
                </p>
                <p className="mt-2">
                  Con la deuda en cero, el reingreso se registra con acta desde{" "}
                  <Link className="underline" href={`/admin/socios/${member.id}/reingreso`}>
                    la ficha del socio
                  </Link>.
                </p>
              </FormMessage>
            )}
            {exemption ? (
              // El aviso reemplaza al formulario ENTERO —tampoco un voluntario
              // ni un extraordinario: el aporte que la Comisión le aceptó a
              // cambio consta en el acta, no en tesorería (Art. 7 inc. a.4)—, y
              // no es un `EmptyState` genérico: acá hay un HECHO que el
              // operador tiene que poder leer
              // —hasta cuándo y bajo qué acta—, no una lista vacía. Neutral y no
              // ámbar: no está pasando nada malo, es una decisión de la Comisión.
              <FormMessage kind="neutral" box as="div">
                <p>{adminExemptionNotice(exemption)}</p>
                <p className="mt-2">
                  Mientras la exención esté vigente no se le cobra nada en esta pantalla. Si la
                  Comisión la dejó sin efecto, anulala con su acta desde{" "}
                  <Link className="underline" href={`/admin/tesoreria/exenciones?socio=${member.id}`}>
                    Tesorería → Exenciones
                  </Link>.
                </p>
              </FormMessage>
            ) : concepts.length === 0 ? (
              // Un cesante sin cuotas pendientes (o de una categoría que no paga
              // cuota) no tiene nada que pagar acá: los aportes se le rechazan.
              <EmptyState size="card" description="No hay nada para cobrarle en esta pantalla." />
            ) : (
              <CashForm
                memberId={member.id}
                concepts={concepts}
                feeAmount={account.feeAmount}
                hasEmail={Boolean(member.email) && member.emailStatus !== "bounced"}
                pendingCount={account.pendingCount}
              />
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // `?socio=` apuntaba a un id que ya no existe (o nunca existió): sin este
  // aviso, el operador vuelve al buscador vacío sin saber por qué perdió la
  // ficha que acababa de abrir. Cae en el buscador y no en la pregunta: ya
  // había elegido cobrarle a un socio.
  const notFound = view === "member";
  const hits = view === "socio" ? await searchMembers(prisma, q) : [];

  return (
    <div className="space-y-4">
      <CashChosenLine path="socio" />
      {/* El `es` oculto hace que buscar —también con el campo vacío— se quede
          en el buscador: sin él, la URL quedaría pelada y volvería la pregunta. */}
      <form className="flex flex-wrap items-end gap-2" method="get">
        <input type="hidden" name="es" value="socio" />
        <Input name="q" placeholder="Número, apellido o DNI" defaultValue={q} className="w-64" autoFocus />
        <Button type="submit" variant="secondary">Buscar socio</Button>
      </form>
      {notFound && (
        <FormMessage kind="error" box>No encontramos a ese socio. Probá buscarlo de nuevo.</FormMessage>
      )}
      {q === "" ? (
        <EmptyState size="card" description="Buscá al socio que está pagando en la sede." />
      ) : hits.length === 0 ? (
        // La búsqueda trae los tres estados a propósito (también las bajas):
        // no se puede prometer "vigente" en el estado vacío.
        <EmptyState description="Ningún socio coincide con la búsqueda." />
      ) : (
        <ul className="divide-y rounded-xl border">
          {hits.map((h) => (
            <li key={h.id}>
              <Link
                href={`/admin/tesoreria/efectivo?socio=${h.id}`}
                className="flex min-h-11 flex-wrap items-center gap-x-3 px-3 py-2 text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring outline-hidden"
              >
                <span className="font-mono tabular-nums">N° {h.memberNumber}</span>
                <span className="font-medium">{h.fullName}</span>
                <span className="text-muted-foreground">{h.dni ?? "sin DNI"} · {CATEGORY_LABELS[h.category]}</span>
                {/* La búsqueda trae suspendidos y bajas a propósito: el badge
                    es lo único que los distingue en esta lista, y es la
                    pantalla que cobra. */}
                <Badge variant={memberStatusBadgeVariant(h.status)}>{STATUS_LABELS[h.status]}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

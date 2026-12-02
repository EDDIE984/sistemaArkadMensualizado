import { Car, RectangleHorizontal, Smartphone, type LucideIcon } from "lucide-react";
import { ASSET_LABELS, type AssetKind } from "@/lib/quotes/branch";

/** Dato de la fila: ícono + etiqueta + valor, con el mismo formato para todos. */
export function Meta({ icon: Icon, label, value, mono = false }: { icon: LucideIcon; label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand-text">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <dt className="text-[9px] font-bold uppercase tracking-[0.12em] text-ink-subtle">{label}</dt>
        <dd className={`truncate text-xs font-semibold text-ink ${mono ? "tracking-wider" : ""}`} title={value}>{value}</dd>
      </div>
    </div>
  );
}

/** Bien asegurado y su identificador: vehículo con placa, o equipo con IMEI. */
export function AssetMeta({ kind, name, plate, imei }: { kind: AssetKind; name: string; plate: string | null; imei: string | null }) {
  const labels = ASSET_LABELS[kind];
  const id = kind === "CELULAR" ? imei : plate?.toUpperCase();
  return (
    <>
      <Meta icon={kind === "CELULAR" ? Smartphone : Car} label={labels.asset} value={name || "—"} />
      <Meta icon={RectangleHorizontal} label={labels.id} value={id || labels.noId} mono={Boolean(id)} />
    </>
  );
}

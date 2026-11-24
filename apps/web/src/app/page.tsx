import { ApiStatus } from "@/components/api-status";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
        VirtusGov Intelligence
      </p>
      <h1 className="text-3xl font-semibold leading-tight text-balance">
        Inteligência pública para a administração brasileira
      </h1>
      <p className="max-w-prose text-muted-foreground">
        Ambiente em construção. Os módulos de emendas, transferências, compras, fiscal e
        dossiês serão disponibilizados nas próximas etapas, sempre com fonte, cobertura e data
        de atualização visíveis.
      </p>
      <div className="border-t pt-4">
        <ApiStatus />
      </div>
    </main>
  );
}

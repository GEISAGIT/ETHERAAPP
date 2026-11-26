'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="pt-BR">
      <body className="flex min-h-screen items-center justify-center p-4 bg-slate-900 text-white font-sans">
        <div className="max-w-md w-full bg-slate-800 p-6 rounded-xl border border-red-500/30 text-center space-y-4 shadow-xl">
          <h2 className="text-xl font-bold text-red-400">Falha ao Iniciar a Aplicação</h2>
          <p className="text-xs text-slate-300">
            {error?.message || 'Ocorreu um erro fatal durante a inicialização.'}
          </p>
          <button
            onClick={() => reset()}
            className="w-full py-2 px-4 bg-emerald-600 hover:bg-emerald-500 rounded-lg font-medium text-sm transition-colors text-white"
          >
            Recarregar Aplicação
          </button>
        </div>
      </body>
    </html>
  );
}


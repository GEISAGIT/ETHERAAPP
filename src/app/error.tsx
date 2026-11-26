'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import Link from 'next/link';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Next.js Client Error:', error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-background text-foreground">
      <Card className="max-w-md w-full border-destructive/30 shadow-lg">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-8 w-8" />
          </div>
          <CardTitle className="font-headline text-xl">
            Ocorreu um erro ao carregar a página
          </CardTitle>
          <CardDescription className="text-xs mt-1">
            Houve uma falha inesperada na renderização do aplicativo.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pt-2">
          {error?.message && (
            <div className="p-3 bg-muted/50 rounded-lg border text-xs font-mono text-muted-foreground break-all max-h-32 overflow-y-auto">
              {error.message}
            </div>
          )}
        </CardContent>
        <CardFooter className="flex flex-col sm:flex-row gap-2 pt-2 border-t">
          <Button
            variant="default"
            className="w-full gap-2 text-xs"
            onClick={() => reset()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tentar Novamente
          </Button>
          <Button variant="outline" asChild className="w-full text-xs">
            <Link href="/home">
              <Home className="h-3.5 w-3.5 mr-1" />
              Ir para o Início
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}


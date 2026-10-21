'use client';

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertTriangle, RefreshCw, Home, ShieldAlert } from 'lucide-react';
import Link from 'next/link';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackDescription?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary capturou um erro no cliente:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      const errorMsg = this.state.error?.message || '';
      const isPermissionError = errorMsg.includes('permission-denied') || errorMsg.includes('permission') || errorMsg.includes('Missing or insufficient permissions');

      return (
        <div className="flex min-h-[60vh] items-center justify-center p-4">
          <Card className="max-w-md w-full border-destructive/30 shadow-lg">
            <CardHeader className="text-center pb-2">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                {isPermissionError ? (
                  <ShieldAlert className="h-8 w-8" />
                ) : (
                  <AlertTriangle className="h-8 w-8" />
                )}
              </div>
              <CardTitle className="font-headline text-xl">
                {isPermissionError ? 'Permissão de Acesso Insuficiente' : (this.props.fallbackTitle || 'Ocorreu um erro ao carregar esta tela')}
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                {isPermissionError 
                  ? 'O seu usuário atual no Firebase não possui permissão de leitura para esta coleção ou seu cadastro de usuário ainda não foi sincronizado.'
                  : (this.props.fallbackDescription || 'Houve uma falha inesperada na renderização dos dados.')
                }
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-3 pt-2">
              {errorMsg && (
                <div className="p-3 bg-muted/50 rounded-lg border text-xs font-mono text-muted-foreground break-all max-h-32 overflow-y-auto">
                  {errorMsg}
                </div>
              )}

              {isPermissionError && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-amber-900 dark:text-amber-200">
                  <p className="font-semibold mb-1">Dica de Administrador:</p>
                  <p>Certifique-se de estar conectado com um dos e-mails Master (ex: <code>angeloricardo_9@hotmail.com</code> ou <code>grupodallax@gmail.com</code>) para ter acesso completo a todas as áreas.</p>
                </div>
              )}
            </CardContent>

            <CardFooter className="flex flex-col sm:flex-row gap-2 pt-2 border-t">
              <Button
                variant="default"
                className="w-full gap-2 text-xs"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                  window.location.reload();
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Recarregar Página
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

    return this.props.children;
  }
}

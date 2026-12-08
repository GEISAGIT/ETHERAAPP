'use client';

import { useMemo } from 'react';
import { AppLayout } from '@/components/layout/app-layout';
import { ProfessionalStatementView } from '@/components/payouts/professional-statement-view';
import { useCollection, useDoc, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc, query, where } from 'firebase/firestore';
import type {
  ProfessionalPayout,
  ProfessionalPayoutConfig,
  UserProfile,
} from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent } from '@/components/ui/card';
import { ReceiptText, Info } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function MyPayoutsPage() {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();

  const userDocRef = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user]);

  const { data: userProfile, isLoading: profileLoading } = useDoc<UserProfile>(userDocRef);

  const userEmail = user?.email || '';
  const userEmailLower = userEmail.trim().toLowerCase();

  // Busca repasses vinculados por UID
  const payoutsByUidQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(
      collection(firestore, 'professionalPayouts'),
      where('linkedUserId', '==', user.uid)
    );
  }, [firestore, user]);

  // Fallback por e-mail (alinhado exatamente com request.auth.token.email nas regras do Firestore)
  const payoutsByEmailQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userEmail) return null;
    return query(
      collection(firestore, 'professionalPayouts'),
      where('linkedUserEmail', '==', userEmail)
    );
  }, [firestore, user, userEmail]);

  const configByUidQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(
      collection(firestore, 'professionalPayoutConfigs'),
      where('linkedUserId', '==', user.uid)
    );
  }, [firestore, user]);

  const configByEmailQuery = useMemoFirebase(() => {
    if (!firestore || !user || !userEmail) return null;
    return query(
      collection(firestore, 'professionalPayoutConfigs'),
      where('linkedUserEmail', '==', userEmail)
    );
  }, [firestore, user, userEmail]);

  const { data: payoutsByUid, isLoading: uidLoading } =
    useCollection<ProfessionalPayout>(payoutsByUidQuery);
  const { data: payoutsByEmail, isLoading: emailLoading } =
    useCollection<ProfessionalPayout>(payoutsByEmailQuery);
  const { data: configsByUid, isLoading: cfgUidLoading } =
    useCollection<ProfessionalPayoutConfig>(configByUidQuery);
  const { data: configsByEmail, isLoading: cfgEmailLoading } =
    useCollection<ProfessionalPayoutConfig>(configByEmailQuery);

  const mergedPayouts = useMemo(() => {
    const map = new Map<string, ProfessionalPayout>();
    (payoutsByUid ?? []).forEach((p) => map.set(p.id, p));
    (payoutsByEmail ?? []).forEach((p) => map.set(p.id, p));
    return Array.from(map.values());
  }, [payoutsByUid, payoutsByEmail]);

  const activeConfig = useMemo(() => {
    return (configsByUid && configsByUid[0]) || (configsByEmail && configsByEmail[0]) || null;
  }, [configsByUid, configsByEmail]);

  const isLoading =
    isUserLoading || profileLoading || uidLoading || emailLoading || cfgUidLoading || cfgEmailLoading;

  const isAdmin =
    userProfile?.role === 'admin' ||
    ['grupodallax@gmail.com', 'vasin71888@him6.com', 'angeloricardo_9@hotmail.com'].includes(
      userEmailLower
    );

  const displayName =
    activeConfig?.professionalName ||
    mergedPayouts[0]?.professionalName ||
    userProfile?.displayName ||
    user?.displayName ||
    'Meu Extrato';

  return (
    <AppLayout>
      <div className="space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-headline text-3xl font-bold tracking-tight text-primary flex items-center gap-2">
              <ReceiptText className="h-7 w-7" />
              Meus Repasses e Comissões
            </h1>
            <p className="text-muted-foreground">
              Acompanhe seu extrato individual de atendimentos realizados, comissões, valores já
              recebidos e saldo a receber.
            </p>
          </div>
          {isAdmin && (
            <Button variant="outline" asChild>
              <Link href="/payouts">Abrir Painel Completo (Admin)</Link>
            </Button>
          )}
        </header>

        {isLoading ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
            </div>
            <Skeleton className="h-80 w-full" />
          </div>
        ) : !activeConfig && mergedPayouts.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-14 text-center space-y-3">
              <Info className="h-10 w-10 text-muted-foreground/60" />
              <div className="space-y-1 max-w-md">
                <h3 className="text-lg font-semibold">Nenhum repasse vinculado à sua conta</h3>
                <p className="text-sm text-muted-foreground">
                  Ainda não há serviços realizados ou configuração de repasse vinculada ao seu
                  usuário ({user?.email}). Peça ao administrador para vincular sua conta no
                  Configurador de Repasses.
                </p>
              </div>
              {isAdmin && (
                <Button asChild className="mt-2">
                  <Link href="/payouts">Ir para Repasses e Comissões</Link>
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <ProfessionalStatementView
            professionalName={displayName}
            payouts={mergedPayouts}
            config={activeConfig}
            canManage={false}
          />
        )}
      </div>
    </AppLayout>
  );
}

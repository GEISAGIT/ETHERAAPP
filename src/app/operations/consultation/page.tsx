'use client';

import { AppLayout } from '@/components/layout/app-layout';
import { ConsultationClient } from '@/components/operations/consultation-client';
import { useCollection, useFirestore, useUser, useMemoFirebase, useDoc } from '@/firebase';
import { collection, query, doc, where, Timestamp, orderBy, setDoc } from 'firebase/firestore';
import type { Appointment, Consultation, UserProfile, Patient } from '@/lib/types';
import { Loader2, AlertCircle } from 'lucide-react';
import { Suspense, useMemo, useEffect } from 'react';
import { ErrorBoundary } from '@/components/ui/error-boundary';
import { defaultPermissions } from '@/lib/data';

function ConsultationPageContent() {
  const firestore = useFirestore();
  const { user } = useUser();

  const userDocRef = useMemoFirebase(() => {
    if (!user || !firestore) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user]);

  const { data: userProfile, isLoading: profileLoading } = useDoc<UserProfile>(userDocRef);

  const userEmail = user?.email?.toLowerCase();
  const isMaster = userEmail === 'grupodallax@gmail.com' || 
                   userEmail === 'vasin71888@him6.com' || 
                   userEmail === 'angeloricardo_9@hotmail.com';
  const isAdmin = userProfile?.role === 'admin' || isMaster;
  const canView = isAdmin || userProfile?.permissions?.consultations?.view || userProfile?.status === 'active';

  // Auto-criação/reparo de perfil master se não existir no novo banco
  useEffect(() => {
    if (user && isMaster && !profileLoading && !userProfile && firestore) {
      const userRef = doc(firestore, 'users', user.uid);
      setDoc(userRef, {
        uid: user.uid,
        displayName: user.displayName || 'Administrador Master',
        email: user.email!,
        role: 'admin',
        status: 'active',
        createdAt: Timestamp.now(),
        permissions: defaultPermissions.admin,
      }, { merge: true }).catch(console.error);
    }
  }, [user, isMaster, profileLoading, userProfile, firestore]);

  // Busca agendamentos da clínica
  const appointmentsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !canView) return null;
    return collection(firestore, 'appointments');
  }, [firestore, user, canView]);

  const { data: appointments, isLoading: appointmentsLoading } = useCollection<Appointment>(appointmentsQuery);

  // Busca histórico completo de consultas
  const consultationsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !canView) return null;
    return collection(firestore, 'consultations');
  }, [firestore, user, canView]);

  const { data: consultations, isLoading: consultationsLoading } = useCollection<Consultation>(consultationsQuery);

  const patientsQuery = useMemoFirebase(() => {
    if (!firestore || !user || !canView) return null;
    return collection(firestore, 'patients');
  }, [firestore, user, canView]);

  const { data: patients, isLoading: patientsLoading } = useCollection<Patient>(patientsQuery);

  if (profileLoading || (canView && (appointmentsLoading || consultationsLoading || patientsLoading))) {
    return <div className="flex h-[400px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center p-4">
        <AlertCircle className="h-12 w-12 text-destructive mb-4" />
        <h2 className="text-2xl font-bold">Acesso Restrito</h2>
        <p className="text-muted-foreground mt-2">Você não tem permissão para visualizar o Módulo de Atendimento.</p>
      </div>
    );
  }

  return (
    <ConsultationClient 
      appointments={appointments ?? []} 
      consultations={consultations ?? []}
      patients={patients ?? []}
      userProfile={userProfile} 
    />
  );
}

export default function ConsultationPage() {
  return (
    <AppLayout>
      <ErrorBoundary fallbackTitle="Módulo de Atendimento Clínico" fallbackDescription="Não foi possível renderizar a tela de atendimento. Verifique sua conexão e permissões.">
        <Suspense fallback={<div className="flex h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>}>
          <ConsultationPageContent />
        </Suspense>
      </ErrorBoundary>
    </AppLayout>
  );
}

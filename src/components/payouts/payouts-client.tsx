'use client';

import { useMemo, useState } from 'react';
import type {
  Appointment,
  Professional,
  ProfessionalPayout,
  ProfessionalPayoutConfig,
  UserProfile,
} from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import {
  CheckCircle2,
  Clock,
  Eye,
  HandCoins,
  Loader2,
  PlusCircle,
  RefreshCw,
  Search,
  Settings2,
  UserCheck,
  Users,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useFirestore, useUser } from '@/firebase';
import { deleteDoc, doc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { formatCurrencyBRL, parseFirestoreDate } from '@/lib/recurring-utils';
import { formatRuleLabel, syncPayoutsForAppointment } from '@/lib/payout-utils';
import { PayoutConfigDialog } from './payout-config-dialog';
import { ManualPayoutDialog } from './manual-payout-dialog';
import { PayPayoutsDialog } from './pay-payouts-dialog';
import { ProfessionalStatementView } from './professional-statement-view';

interface PayoutsClientProps {
  professionals: Professional[];
  configs: ProfessionalPayoutConfig[];
  payouts: ProfessionalPayout[];
  appointments: Appointment[];
  users: UserProfile[];
  userProfile: UserProfile | null | undefined;
  isLoading: boolean;
}

export function PayoutsClient({
  professionals,
  configs,
  payouts,
  appointments,
  users,
  userProfile,
  isLoading,
}: PayoutsClientProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'individual' | 'config'>('overview');
  const [selectedProfessionalId, setSelectedProfessionalId] = useState<string>('');
  const [searchOverview, setSearchOverview] = useState('');
  const [overviewMonth, setOverviewMonth] = useState<string>('all');

  const [configTarget, setConfigTarget] = useState<Professional | null>(null);
  const [isConfigOpen, setIsConfigOpen] = useState(false);

  const [isManualOpen, setIsManualOpen] = useState(false);
  const [editingPayout, setEditingPayout] = useState<ProfessionalPayout | null>(null);
  const [manualDefaultProfId, setManualDefaultProfId] = useState<string | undefined>(undefined);

  const [payDialogItems, setPayDialogItems] = useState<ProfessionalPayout[]>([]);
  const [isPayDialogOpen, setIsPayDialogOpen] = useState(false);

  const [isSyncing, setIsSyncing] = useState(false);

  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const isAdmin =
    userProfile?.role === 'admin' ||
    ['grupodallax@gmail.com', 'vasin71888@him6.com', 'angeloricardo_9@hotmail.com'].includes(
      (user?.email || '').toLowerCase()
    );
  const canManage = !!(
    isAdmin ||
    userProfile?.permissions?.payouts?.edit ||
    userProfile?.permissions?.transactions?.edit
  );

  const configsMap = useMemo(() => {
    const map = new Map<string, ProfessionalPayoutConfig>();
    configs.forEach((c) => map.set(c.professionalId || c.id, c));
    return map;
  }, [configs]);

  const professionalsMap = useMemo(() => {
    const map = new Map<string, Professional>();
    professionals.forEach((p) => map.set(p.id, p));
    return map;
  }, [professionals]);

  const activeSelectedProfId = useMemo(() => {
    if (selectedProfessionalId && professionalsMap.has(selectedProfessionalId)) {
      return selectedProfessionalId;
    }
    return professionals[0]?.id || '';
  }, [selectedProfessionalId, professionalsMap, professionals]);

  const selectedProfessional = useMemo(
    () => professionals.find((p) => p.id === activeSelectedProfId) || null,
    [professionals, activeSelectedProfId]
  );

  const availableMonths = useMemo(() => {
    const map = new Map<string, string>();
    payouts.forEach((p) => {
      const d = parseFirestoreDate(p.serviceDate);
      if (d.getTime() <= 0) return;
      const key = format(d, 'yyyy-MM');
      if (!map.has(key)) {
        map.set(key, format(d, 'MMM/yyyy', { locale: ptBR }));
      }
    });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [payouts]);

  const filteredOverviewPayouts = useMemo(() => {
    if (overviewMonth === 'all') return payouts;
    return payouts.filter((p) => {
      const d = parseFirestoreDate(p.serviceDate);
      return format(d, 'yyyy-MM') === overviewMonth;
    });
  }, [payouts, overviewMonth]);

  const globalStats = useMemo(() => {
    let totalPending = 0;
    let totalPaid = 0;
    const profsWithPending = new Set<string>();

    filteredOverviewPayouts.forEach((p) => {
      const amt = Number(p.payoutAmount) || 0;
      if (p.status === 'paid') {
        totalPaid += amt;
      } else {
        totalPending += amt;
        if (amt > 0) profsWithPending.add(p.professionalId);
      }
    });

    return {
      totalPending,
      totalPaid,
      totalServices: filteredOverviewPayouts.length,
      profsWithPendingCount: profsWithPending.size,
    };
  }, [filteredOverviewPayouts]);

  const professionalSummaries = useMemo(() => {
    const term = searchOverview.trim().toLowerCase();

    return professionals
      .filter((p) => {
        if (!term) return true;
        return (
          p.fullName.toLowerCase().includes(term) ||
          (p.specialty || '').toLowerCase().includes(term)
        );
      })
      .map((prof) => {
        const items = filteredOverviewPayouts.filter((p) => p.professionalId === prof.id);
        const pendingAmount = items
          .filter((i) => i.status === 'pending')
          .reduce((acc, i) => acc + (Number(i.payoutAmount) || 0), 0);
        const paidAmount = items
          .filter((i) => i.status === 'paid')
          .reduce((acc, i) => acc + (Number(i.payoutAmount) || 0), 0);
        const execCount = items.filter((i) => i.role === 'execution').length;
        const saleCount = items.filter((i) => i.role === 'sale').length;

        return {
          professional: prof,
          config: configsMap.get(prof.id),
          pendingAmount,
          paidAmount,
          execCount,
          saleCount,
          totalCount: items.length,
        };
      })
      .sort((a, b) => b.pendingAmount - a.pendingAmount || b.totalCount - a.totalCount);
  }, [professionals, filteredOverviewPayouts, configsMap, searchOverview]);

  const selectedProfessionalPayouts = useMemo(() => {
    if (!activeSelectedProfId) return [];
    return payouts.filter((p) => p.professionalId === activeSelectedProfId);
  }, [payouts, activeSelectedProfId]);

  const handleSyncFinishedAppointments = async () => {
    if (!firestore || !user) return;
    setIsSyncing(true);
    try {
      const finishedApps = appointments.filter((a) => a.status === 'finished');
      let totalCreatedOrUpdated = 0;
      let totalSkippedPaid = 0;

      for (const app of finishedApps) {
        const res = await syncPayoutsForAppointment({
          firestore,
          appointment: app,
          currentUser: user,
          configsMap,
          professionalsMap,
        });
        totalCreatedOrUpdated += res.createdOrUpdated;
        totalSkippedPaid += res.skippedPaid;
      }

      toast({
        title: 'Sincronização Concluída!',
        description: `${finishedApps.length} atendimento(s) finalizado(s) verificados • ${totalCreatedOrUpdated} repasse(s) atualizado(s)${totalSkippedPaid > 0 ? ` • ${totalSkippedPaid} já pago(s) preservados` : ''}.`,
      });
    } catch (error) {
      console.error('Erro ao sincronizar atendimentos:', error);
      toast({
        variant: 'destructive',
        title: 'Erro na Sincronização',
        description: 'Não foi possível sincronizar todos os atendimentos.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDeletePayout = async (payout: ProfessionalPayout) => {
    if (!firestore) return;
    if (
      !confirm(
        `Deseja excluir o lançamento "${payout.serviceName}" (${formatCurrencyBRL(payout.payoutAmount)}) do extrato de ${payout.professionalName}?`
      )
    ) {
      return;
    }
    try {
      await deleteDoc(doc(firestore, 'professionalPayouts', payout.id));
      toast({ title: 'Lançamento excluído do extrato.' });
    } catch (error) {
      console.error('Erro ao excluir repasse:', error);
      toast({ variant: 'destructive', title: 'Erro ao excluir lançamento' });
    }
  };

  const openConfigureFor = (prof: Professional) => {
    setConfigTarget(prof);
    setIsConfigOpen(true);
  };

  const openIndividualStatement = (profId: string) => {
    setSelectedProfessionalId(profId);
    setActiveTab('individual');
  };

  const openPayDialog = (items: ProfessionalPayout[]) => {
    setPayDialogItems(items);
    setIsPayDialogOpen(true);
  };

  const payDialogConfig = useMemo(() => {
    if (payDialogItems.length === 0) return null;
    const uniqueIds = Array.from(new Set(payDialogItems.map((i) => i.professionalId)));
    if (uniqueIds.length === 1) {
      return configsMap.get(uniqueIds[0]) || null;
    }
    return null;
  }, [payDialogItems, configsMap]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-80" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PayoutConfigDialog
        open={isConfigOpen}
        onOpenChange={(v) => {
          setIsConfigOpen(v);
          if (!v) setConfigTarget(null);
        }}
        professional={configTarget}
        existingConfig={configTarget ? configsMap.get(configTarget.id) : null}
        users={users}
      />

      <ManualPayoutDialog
        open={isManualOpen}
        onOpenChange={(v) => {
          setIsManualOpen(v);
          if (!v) {
            setEditingPayout(null);
            setManualDefaultProfId(undefined);
          }
        }}
        professionals={professionals}
        configsMap={configsMap}
        defaultProfessionalId={manualDefaultProfId}
        editingPayout={editingPayout}
      />

      <PayPayoutsDialog
        open={isPayDialogOpen}
        onOpenChange={(v) => {
          setIsPayDialogOpen(v);
          if (!v) setPayDialogItems([]);
        }}
        payouts={payDialogItems}
        config={payDialogConfig}
      />

      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight text-primary flex items-center gap-2">
            <HandCoins className="h-7 w-7" />
            Repasses e Comissões
          </h1>
          <p className="text-muted-foreground">
            Configure regras de repasse (% ou valor fixo), acompanhe serviços realizados e gerencie
            os extratos de todos os profissionais.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={handleSyncFinishedAppointments}
              disabled={isSyncing}
              className="gap-2"
            >
              {isSyncing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Sincronizar Atendimentos
            </Button>
            <Button
              onClick={() => {
                setEditingPayout(null);
                setManualDefaultProfId(
                  activeTab === 'individual' ? activeSelectedProfId : undefined
                );
                setIsManualOpen(true);
              }}
              className="gap-2"
            >
              <PlusCircle className="h-4 w-4" />
              Lançar Repasse Manual
            </Button>
          </div>
        )}
      </header>

      <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)} className="space-y-4">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="overview" className="gap-1.5">
            <Users className="h-4 w-4" />
            Visão Geral (Todos)
          </TabsTrigger>
          <TabsTrigger value="individual" className="gap-1.5">
            <Eye className="h-4 w-4" />
            Extrato Individual
          </TabsTrigger>
          <TabsTrigger value="config" className="gap-1.5">
            <Settings2 className="h-4 w-4" />
            Configurador de Pagamentos
          </TabsTrigger>
        </TabsList>

        {/* ABA 1: VISÃO GERAL DE TODOS OS PROFISSIONAIS */}
        <TabsContent value="overview" className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-amber-200/80 dark:border-amber-900/60">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
                  Total a Pagar (Pendente)
                </CardTitle>
                <Clock className="h-4 w-4 text-amber-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
                  {formatCurrencyBRL(globalStats.totalPending)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {globalStats.profsWithPendingCount} profissional(is) com saldo aberto
                </p>
              </CardContent>
            </Card>

            <Card className="border-emerald-200/80 dark:border-emerald-900/60">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
                  Total Já Pago
                </CardTitle>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {formatCurrencyBRL(globalStats.totalPaid)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">Repasses quitados no período</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
                  Serviços / Comissões
                </CardTitle>
                <HandCoins className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{globalStats.totalServices}</div>
                <p className="text-xs text-muted-foreground mt-1">Lançamentos vinculados no período</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
                  Profissionais Configurados
                </CardTitle>
                <UserCheck className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {configs.length} / {professionals.length}
                </div>
                <p className="text-xs text-muted-foreground mt-1">Com regra de repasse ativa</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Resumo por Profissional</CardTitle>
              <CardDescription>
                Acompanhe os valores a receber e já pagos de cada profissional e clique em
                &ldquo;Ver Extrato&rdquo; para abrir a tela individual detalhada.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar profissional ou especialidade..."
                    value={searchOverview}
                    onChange={(e) => setSearchOverview(e.target.value)}
                    className="pl-8 h-9"
                  />
                </div>
                <Select value={overviewMonth} onValueChange={setOverviewMonth}>
                  <SelectTrigger className="w-full sm:w-[170px] h-9">
                    <SelectValue placeholder="Período" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os meses</SelectItem>
                    {availableMonths.map(([key, label]) => (
                      <SelectItem key={key} value={key} className="uppercase">
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Profissional</TableHead>
                      <TableHead>Regra Configurada</TableHead>
                      <TableHead className="text-center">Atend. / Vendas</TableHead>
                      <TableHead className="text-right">A Receber</TableHead>
                      <TableHead className="text-right">Já Recebido</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {professionalSummaries.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                          Nenhum profissional cadastrado.
                        </TableCell>
                      </TableRow>
                    ) : (
                      professionalSummaries.map(
                        ({
                          professional,
                          config,
                          pendingAmount,
                          paidAmount,
                          execCount,
                          saleCount,
                        }) => (
                          <TableRow key={professional.id}>
                            <TableCell>
                              <div className="flex flex-col">
                                <span className="font-semibold">{professional.fullName}</span>
                                <span className="text-xs text-muted-foreground">
                                  {professional.specialty || 'Profissional'}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell>
                              {config ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {config.executionEnabled && (
                                    <Badge variant="secondary" className="text-[11px] font-mono">
                                      Atend: {formatRuleLabel(config.executionType, config.executionValue)}
                                    </Badge>
                                  )}
                                  {config.saleEnabled && (
                                    <Badge
                                      variant="outline"
                                      className="text-[11px] font-mono border-purple-300 text-purple-700 dark:border-purple-800 dark:text-purple-300"
                                    >
                                      Venda: {formatRuleLabel(config.saleType, config.saleValue)}
                                    </Badge>
                                  )}
                                  {!config.executionEnabled && !config.saleEnabled && (
                                    <Badge variant="outline" className="text-[11px] text-muted-foreground">
                                      Desativado
                                    </Badge>
                                  )}
                                </div>
                              ) : (
                                <Badge variant="outline" className="text-[11px] text-amber-600 border-amber-300">
                                  Não configurado
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-center text-xs">
                              <span className="font-medium">{execCount}</span> /{' '}
                              <span className="font-medium">{saleCount}</span>
                            </TableCell>
                            <TableCell className="text-right font-mono font-bold text-amber-600 dark:text-amber-400">
                              {formatCurrencyBRL(pendingAmount)}
                            </TableCell>
                            <TableCell className="text-right font-mono font-medium text-emerald-600 dark:text-emerald-400">
                              {formatCurrencyBRL(paidAmount)}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  className="h-8 gap-1.5 text-xs"
                                  onClick={() => openIndividualStatement(professional.id)}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  Ver Extrato
                                </Button>
                                {canManage && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1 text-xs"
                                    onClick={() => openConfigureFor(professional)}
                                  >
                                    <Settings2 className="h-3.5 w-3.5" />
                                    Configurar
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      )
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ABA 2: EXTRATO INDIVIDUAL (VISÃO DO ADMIN PARA QUALQUER PROFISSIONAL) */}
        <TabsContent value="individual" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border bg-muted/30 p-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold whitespace-nowrap">
              <Eye className="h-4 w-4 text-primary" />
              Visualizando tela individual de:
            </div>
            <Select value={activeSelectedProfId} onValueChange={setSelectedProfessionalId}>
              <SelectTrigger className="w-full sm:w-[320px] bg-background">
                <SelectValue placeholder="Selecione um profissional..." />
              </SelectTrigger>
              <SelectContent>
                {professionals.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.fullName} {p.specialty ? `(${p.specialty})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedProfessional ? (
            <ProfessionalStatementView
              professionalName={selectedProfessional.fullName}
              professionalSpecialty={selectedProfessional.specialty}
              payouts={selectedProfessionalPayouts}
              config={configsMap.get(selectedProfessional.id) || null}
              canManage={canManage}
              onPaySelected={openPayDialog}
              onEditPayout={(item) => {
                setEditingPayout(item);
                setIsManualOpen(true);
              }}
              onDeletePayout={handleDeletePayout}
              onAddManual={() => {
                setEditingPayout(null);
                setManualDefaultProfId(selectedProfessional.id);
                setIsManualOpen(true);
              }}
              onConfigureRule={() => openConfigureFor(selectedProfessional)}
            />
          ) : (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                Cadastre ao menos um profissional em Operacional ➔ Cadastro de Profissionais para
                visualizar o extrato individual.
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ABA 3: CONFIGURADOR DE PAGAMENTOS */}
        <TabsContent value="config" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Configuradores de Pagamento por Profissional</CardTitle>
              <CardDescription>
                Defina para cada médico, massoterapeuta ou profissional se o repasse é por
                percentual (%) ou valor fixo (R$), tanto para atendimentos quanto para vendas.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {professionals.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  Nenhum profissional cadastrado ainda.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {professionals.map((prof) => {
                    const cfg = configsMap.get(prof.id);
                    const linkedUser = cfg?.linkedUserId
                      ? users.find((u) => (u.uid || u.id) === cfg.linkedUserId)
                      : null;

                    return (
                      <Card key={prof.id} className="flex flex-col">
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <CardTitle className="text-base">{prof.fullName}</CardTitle>
                              <CardDescription className="text-xs">
                                {prof.specialty || 'Profissional'}
                              </CardDescription>
                            </div>
                            <Badge variant={cfg ? 'default' : 'outline'} className="text-[10px]">
                              {cfg ? 'Configurado' : 'Pendente'}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="flex-1 space-y-2.5 text-xs">
                          <div className="flex items-center justify-between py-1 border-b border-dashed">
                            <span className="text-muted-foreground">Atendimento (Execução):</span>
                            <span className="font-mono font-semibold">
                              {cfg
                                ? cfg.executionEnabled
                                  ? formatRuleLabel(cfg.executionType, cfg.executionValue)
                                  : 'Desativado'
                                : '—'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between py-1 border-b border-dashed">
                            <span className="text-muted-foreground">Comissão por Venda:</span>
                            <span className="font-mono font-semibold">
                              {cfg
                                ? cfg.saleEnabled
                                  ? formatRuleLabel(cfg.saleType, cfg.saleValue)
                                  : 'Desativada'
                                : '—'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between py-1 border-b border-dashed">
                            <span className="text-muted-foreground">Regras por Serviço:</span>
                            <span className="font-semibold">
                              {cfg?.serviceRules?.length || 0}
                            </span>
                          </div>
                          <div className="flex items-center justify-between py-1">
                            <span className="text-muted-foreground">Usuário (Meu Extrato):</span>
                            <span className="truncate max-w-[150px] font-medium">
                              {linkedUser
                                ? linkedUser.displayName || linkedUser.email
                                : cfg?.linkedUserEmail || 'Não vinculado'}
                            </span>
                          </div>
                          {canManage && (
                            <div className="pt-2">
                              <Button
                                size="sm"
                                variant="outline"
                                className="w-full gap-1.5"
                                onClick={() => openConfigureFor(prof)}
                              >
                                <Settings2 className="h-3.5 w-3.5" />
                                {cfg ? 'Editar Regra' : 'Configurar Regra'}
                              </Button>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

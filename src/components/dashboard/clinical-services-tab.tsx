'use client';

import { useMemo, useState } from 'react';
import type {
  Appointment,
  Patient,
  ProfessionalPayout,
  StockItem,
} from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  AlertTriangle,
  Award,
  CalendarCheck,
  CalendarX2,
  DollarSign,
  Package,
  Sparkles,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { differenceInDays, format, isWithinInterval, startOfDay } from 'date-fns';
import type { DateRange } from 'react-day-picker';
import { formatCurrencyBRL, parseFirestoreDate } from '@/lib/recurring-utils';

interface ClinicalServicesTabProps {
  appointments: Appointment[];
  payouts: ProfessionalPayout[];
  patients: Patient[];
  stockItems: StockItem[];
  filterDate?: DateRange;
}

type ServiceRankingMode =
  | 'volume'
  | 'ticket'
  | 'revenue'
  | 'margin'
  | 'no_show';

const BAR_COLORS = [
  '#673AB7',
  '#009688',
  '#3B82F6',
  '#F59E0B',
  '#10B981',
  '#EC4899',
  '#6366F1',
  '#14B8A6',
];

function normalizeServiceLabel(raw?: string): { key: string; label: string } {
  const cleaned = (raw || 'Sem nome').trim();
  const key = cleaned
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return { key, label: cleaned };
}

export function ClinicalServicesTab({
  appointments,
  payouts,
  patients,
  stockItems,
  filterDate,
}: ClinicalServicesTabProps) {
  const [rankingMode, setRankingMode] = useState<ServiceRankingMode>('volume');
  const today = useMemo(() => startOfDay(new Date()), []);

  // Aplica filtro de período global do Dashboard
  const inRange = (dateVal: any): boolean => {
    if (!filterDate?.from) return true;
    const d = parseFirestoreDate(dateVal);
    if (d.getTime() <= 0) return false;
    const end =
      filterDate.to ||
      new Date(
        filterDate.from.getFullYear(),
        filterDate.from.getMonth(),
        filterDate.from.getDate(),
        23,
        59,
        59
      );
    return isWithinInterval(d, { start: filterDate.from, end });
  };

  const filteredAppointments = useMemo(
    () => appointments.filter((a) => inRange(a.startTime)),
    [appointments, filterDate]
  );

  const filteredPayouts = useMemo(
    () => payouts.filter((p) => inRange(p.serviceDate)),
    [payouts, filterDate]
  );

  const newPatientsCount = useMemo(
    () => patients.filter((p) => inRange(p.createdAt)).length,
    [patients, filterDate]
  );

  // 1. KPIs Clínicos & Agenda (No-Show, Conclusão, Ticket Médio, Pacientes)
  const clinicalKpis = useMemo(() => {
    const total = filteredAppointments.length;
    const finished = filteredAppointments.filter((a) => a.status === 'finished');
    const cancelled = filteredAppointments.filter((a) => a.status === 'cancelled');
    const noShow = filteredAppointments.filter((a) => a.status === 'no_show');

    // Receita por atendimento finalizado (prioriza valor no agendamento ou nos repasses vinculados)
    const payoutByAppointment = new Map<string, number>();
    filteredPayouts.forEach((p) => {
      if (p.appointmentId && Number(p.serviceAmount) > 0) {
        payoutByAppointment.set(p.appointmentId, Number(p.serviceAmount));
      }
    });

    let finishedRevenue = 0;
    let pricedFinishedCount = 0;
    finished.forEach((a) => {
      const val = Number(a.serviceValue) || payoutByAppointment.get(a.id) || 0;
      if (val > 0) {
        finishedRevenue += val;
        pricedFinishedCount++;
      }
    });

    // Também soma lançamentos manuais de atendimento em repasses (sem appointmentId)
    filteredPayouts
      .filter((p) => !p.appointmentId && p.role === 'execution' && Number(p.serviceAmount) > 0)
      .forEach((p) => {
        finishedRevenue += Number(p.serviceAmount) || 0;
        pricedFinishedCount++;
      });

    const avgTicket = pricedFinishedCount > 0 ? finishedRevenue / pricedFinishedCount : 0;

    const lostRevenueEstimate = [...noShow, ...cancelled].reduce(
      (acc, a) => acc + (Number(a.serviceValue) || avgTicket || 0),
      0
    );

    const completionRate = total > 0 ? (finished.length / total) * 100 : 0;
    const absenceRate = total > 0 ? ((noShow.length + cancelled.length) / total) * 100 : 0;

    // Pacientes únicos atendidos vs retornos
    const patientVisitCounts = new Map<string, number>();
    finished.forEach((a) => {
      if (a.patientId) {
        patientVisitCounts.set(a.patientId, (patientVisitCounts.get(a.patientId) || 0) + 1);
      }
    });
    const uniquePatientsAttended = patientVisitCounts.size;
    const returningPatients = Array.from(patientVisitCounts.values()).filter((c) => c > 1).length;

    return {
      total,
      finishedCount: finished.length,
      cancelledCount: cancelled.length,
      noShowCount: noShow.length,
      completionRate,
      absenceRate,
      avgTicket,
      lostRevenueEstimate,
      uniquePatientsAttended,
      returningPatients,
    };
  }, [filteredAppointments, filteredPayouts]);

  // 2. Inteligência de Serviços (Volume, Ticket Médio / Mais Caros, Faturamento, Margem Líquida, Faltas)
  const serviceMetrics = useMemo(() => {
    type ServiceAgg = {
      key: string;
      name: string;
      finishedCount: number;
      totalScheduledCount: number;
      noShowOrCancelCount: number;
      totalRevenue: number;
      pricedCount: number;
      totalPayouts: number;
    };

    const map = new Map<string, ServiceAgg>();
    const getOrCreate = (rawName?: string): ServiceAgg => {
      const { key, label } = normalizeServiceLabel(rawName);
      let existing = map.get(key);
      if (!existing) {
        existing = {
          key,
          name: label,
          finishedCount: 0,
          totalScheduledCount: 0,
          noShowOrCancelCount: 0,
          totalRevenue: 0,
          pricedCount: 0,
          totalPayouts: 0,
        };
        map.set(key, existing);
      }
      return existing;
    };

    const appServiceAmountFromPayout = new Map<string, number>();
    filteredPayouts.forEach((p) => {
      if (p.appointmentId && Number(p.serviceAmount) > 0) {
        appServiceAmountFromPayout.set(p.appointmentId, Number(p.serviceAmount));
      }
    });

    // Processa agendamentos
    filteredAppointments.forEach((app) => {
      const agg = getOrCreate(app.serviceName);
      agg.totalScheduledCount += 1;

      if (app.status === 'finished') {
        agg.finishedCount += 1;
        const val = Number(app.serviceValue) || appServiceAmountFromPayout.get(app.id) || 0;
        if (val > 0) {
          agg.totalRevenue += val;
          agg.pricedCount += 1;
        }
      } else if (app.status === 'no_show' || app.status === 'cancelled') {
        agg.noShowOrCancelCount += 1;
      }
    });

    // Processa repasses (soma custo de repasses/comissões por serviço e inclui lançamentos manuais)
    filteredPayouts.forEach((p) => {
      const agg = getOrCreate(p.serviceName);
      agg.totalPayouts += Number(p.payoutAmount) || 0;

      if (!p.appointmentId && p.role === 'execution') {
        agg.finishedCount += 1;
        agg.totalScheduledCount += 1;
        const val = Number(p.serviceAmount) || 0;
        if (val > 0) {
          agg.totalRevenue += val;
          agg.pricedCount += 1;
        }
      }
    });

    return Array.from(map.values()).map((s) => {
      const avgTicket = s.pricedCount > 0 ? s.totalRevenue / s.pricedCount : 0;
      const clinicMargin = s.totalRevenue - s.totalPayouts;
      const marginPct = s.totalRevenue > 0 ? (clinicMargin / s.totalRevenue) * 100 : 0;
      const noShowRate =
        s.totalScheduledCount > 0 ? (s.noShowOrCancelCount / s.totalScheduledCount) * 100 : 0;

      return {
        ...s,
        avgTicket,
        clinicMargin,
        marginPct,
        noShowRate,
      };
    });
  }, [filteredAppointments, filteredPayouts]);

  const rankedServices = useMemo(() => {
    return [...serviceMetrics].sort((a, b) => {
      switch (rankingMode) {
        case 'ticket':
          return b.avgTicket - a.avgTicket || b.finishedCount - a.finishedCount;
        case 'revenue':
          return b.totalRevenue - a.totalRevenue || b.finishedCount - a.finishedCount;
        case 'margin':
          return b.clinicMargin - a.clinicMargin || b.totalRevenue - a.totalRevenue;
        case 'no_show':
          return b.noShowOrCancelCount - a.noShowOrCancelCount || b.noShowRate - a.noShowRate;
        case 'volume':
        default:
          return b.finishedCount - a.finishedCount || b.totalRevenue - a.totalRevenue;
      }
    });
  }, [serviceMetrics, rankingMode]);

  const topChartServices = useMemo(() => {
    return rankedServices.slice(0, 8).map((s) => {
      let metricValue = s.finishedCount;
      if (rankingMode === 'ticket') metricValue = Number(s.avgTicket.toFixed(2));
      else if (rankingMode === 'revenue') metricValue = Number(s.totalRevenue.toFixed(2));
      else if (rankingMode === 'margin') metricValue = Number(s.clinicMargin.toFixed(2));
      else if (rankingMode === 'no_show') metricValue = s.noShowOrCancelCount;

      return {
        name: s.name.length > 22 ? `${s.name.slice(0, 20)}…` : s.name,
        fullName: s.name,
        value: metricValue,
      };
    });
  }, [rankedServices, rankingMode]);

  // Destaques rápidos de Serviços (Mais realizado, Mais caro, Maior Faturamento)
  const serviceHighlights = useMemo(() => {
    if (serviceMetrics.length === 0) return null;
    const mostDone = [...serviceMetrics].sort((a, b) => b.finishedCount - a.finishedCount)[0];
    const mostExpensive = [...serviceMetrics]
      .filter((s) => s.avgTicket > 0)
      .sort((a, b) => b.avgTicket - a.avgTicket)[0];
    const topRevenue = [...serviceMetrics]
      .filter((s) => s.totalRevenue > 0)
      .sort((a, b) => b.totalRevenue - a.totalRevenue)[0];
    return { mostDone, mostExpensive, topRevenue };
  }, [serviceMetrics]);

  // 3. Ranking de Produtividade & Rentabilidade por Profissional
  const professionalMetrics = useMemo(() => {
    type ProfAgg = {
      id: string;
      name: string;
      executions: number;
      sales: number;
      grossRevenue: number;
      totalPayout: number;
      pendingPayout: number;
    };
    const map = new Map<string, ProfAgg>();
    const getOrCreate = (id: string, name: string): ProfAgg => {
      let item = map.get(id);
      if (!item) {
        item = {
          id,
          name: name || 'Profissional',
          executions: 0,
          sales: 0,
          grossRevenue: 0,
          totalPayout: 0,
          pendingPayout: 0,
        };
        map.set(id, item);
      }
      return item;
    };

    const countedAppExec = new Set<string>();

    filteredPayouts.forEach((p) => {
      const agg = getOrCreate(p.professionalId, p.professionalName);
      if (p.role === 'execution') {
        agg.executions += 1;
        agg.grossRevenue += Number(p.serviceAmount) || 0;
        if (p.appointmentId) countedAppExec.add(p.appointmentId);
      } else {
        agg.sales += 1;
      }
      agg.totalPayout += Number(p.payoutAmount) || 0;
      if (p.status === 'pending') {
        agg.pendingPayout += Number(p.payoutAmount) || 0;
      }
    });

    // Inclui atendimentos finalizados que ainda não foram sincronizados para repasse
    filteredAppointments
      .filter((a) => a.status === 'finished' && a.professionalId && !countedAppExec.has(a.id))
      .forEach((a) => {
        const agg = getOrCreate(a.professionalId, a.professionalName);
        agg.executions += 1;
        agg.grossRevenue += Number(a.serviceValue) || 0;
      });

    return Array.from(map.values())
      .map((p) => ({
        ...p,
        clinicMargin: p.grossRevenue - p.totalPayout,
      }))
      .sort((a, b) => b.grossRevenue - a.grossRevenue || b.executions - a.executions);
  }, [filteredAppointments, filteredPayouts]);

  // 4. Alertas de Estoque & Validade
  const stockAlerts = useMemo(() => {
    const lowStock = stockItems
      .filter((item) => item.quantity <= item.minQuantity)
      .sort((a, b) => a.quantity - b.quantity);

    const expiringSoon = stockItems
      .filter((item) => {
        if (!item.expiryDate) return false;
        const d = startOfDay(parseFirestoreDate(item.expiryDate));
        return d.getTime() > 0 && differenceInDays(d, today) <= 60;
      })
      .map((item) => {
        const d = startOfDay(parseFirestoreDate(item.expiryDate));
        return { item, expiryDate: d, daysLeft: differenceInDays(d, today) };
      })
      .sort((a, b) => a.daysLeft - b.daysLeft);

    return { lowStock, expiringSoon };
  }, [stockItems, today]);

  const isCurrencyRanking =
    rankingMode === 'ticket' || rankingMode === 'revenue' || rankingMode === 'margin';

  const rankingLabelMap: Record<ServiceRankingMode, string> = {
    volume: 'Atendimentos Realizados',
    ticket: 'Ticket Médio (Mais Caros)',
    revenue: 'Faturamento Bruto',
    margin: 'Margem Líquida da Clínica',
    no_show: 'Faltas e Cancelamentos',
  };

  return (
    <div className="space-y-6">
      {/* KPIs Clínicos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Atendimentos Realizados
            </CardTitle>
            <CalendarCheck className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{clinicalKpis.finishedCount}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {clinicalKpis.completionRate.toFixed(0)}% de {clinicalKpis.total} agendado(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Ticket Médio por Serviço
            </CardTitle>
            <DollarSign className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono text-primary">
              {formatCurrencyBRL(clinicalKpis.avgTicket)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Média dos atendimentos com valor registrado
            </p>
          </CardContent>
        </Card>

        <Card className="border-rose-200/70 dark:border-rose-900/50">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Faltas &amp; Cancelamentos
            </CardTitle>
            <CalendarX2 className="h-4 w-4 text-rose-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-rose-600 dark:text-rose-400">
              {clinicalKpis.absenceRate.toFixed(1)}%
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {clinicalKpis.noShowCount} falta(s) • {clinicalKpis.cancelledCount} cancel.
              {clinicalKpis.lostRevenueEstimate > 0 && (
                <> • Est. {formatCurrencyBRL(clinicalKpis.lostRevenueEstimate)}</>
              )}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Novos Pacientes / Retornos
            </CardTitle>
            <UserPlus className="h-4 w-4 text-teal-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{newPatientsCount}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Base: {patients.length} • {clinicalKpis.returningPatients} paciente(s) com retorno
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Destaques Rápidos de Serviços */}
      {serviceHighlights && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {serviceHighlights.mostDone && (
            <div className="rounded-lg border bg-primary/5 border-primary/20 p-4 flex items-start gap-3">
              <div className="p-2 rounded-md bg-primary/15 text-primary shrink-0">
                <Award className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                  Serviço Mais Realizado
                </span>
                <p className="font-bold text-base truncate" title={serviceHighlights.mostDone.name}>
                  {serviceHighlights.mostDone.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {serviceHighlights.mostDone.finishedCount} atendimento(s) concluído(s)
                </p>
              </div>
            </div>
          )}

          {serviceHighlights.mostExpensive && (
            <div className="rounded-lg border bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900 p-4 flex items-start gap-3">
              <div className="p-2 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  Serviço Mais Caro (Ticket Médio)
                </span>
                <p
                  className="font-bold text-base truncate"
                  title={serviceHighlights.mostExpensive.name}
                >
                  {serviceHighlights.mostExpensive.name}
                </p>
                <p className="text-xs text-muted-foreground font-mono">
                  Média de {formatCurrencyBRL(serviceHighlights.mostExpensive.avgTicket)} por sessão
                </p>
              </div>
            </div>
          )}

          {serviceHighlights.topRevenue && (
            <div className="rounded-lg border bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900 p-4 flex items-start gap-3">
              <div className="p-2 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                <TrendingUp className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Campeão de Faturamento
                </span>
                <p
                  className="font-bold text-base truncate"
                  title={serviceHighlights.topRevenue.name}
                >
                  {serviceHighlights.topRevenue.name}
                </p>
                <p className="text-xs text-muted-foreground font-mono">
                  {formatCurrencyBRL(serviceHighlights.topRevenue.totalRevenue)} bruto •{' '}
                  {formatCurrencyBRL(serviceHighlights.topRevenue.clinicMargin)} líquido
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Inteligência de Serviços & Procedimentos (Gráfico + Tabela Completa) */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <CardTitle className="font-headline text-xl">
                Inteligência de Serviços &amp; Procedimentos
              </CardTitle>
              <CardDescription>
                Compare os serviços mais realizados, os mais caros (ticket médio), os campeões de
                faturamento e os que deixam maior margem líquida após repasses.
              </CardDescription>
            </div>
          </div>

          {/* Botões de Ranking */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['volume', 'Mais Realizados'],
                ['ticket', 'Mais Caros (Ticket Médio)'],
                ['revenue', 'Maior Faturamento'],
                ['margin', 'Mais Rentáveis (Margem)'],
                ['no_show', 'Mais Faltas / Cancel.'],
              ] as [ServiceRankingMode, string][]
            ).map(([mode, label]) => (
              <Button
                key={mode}
                type="button"
                size="sm"
                variant={rankingMode === mode ? 'default' : 'outline'}
                onClick={() => setRankingMode(mode)}
                className="text-xs h-8"
              >
                {label}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {rankedServices.length === 0 ? (
            <div className="flex h-44 items-center justify-center text-sm text-muted-foreground text-center">
              Nenhum serviço encontrado no período. Finalize atendimentos na Agenda (com o valor do
              serviço) ou lance repasses para alimentar este ranking automaticamente.
            </div>
          ) : (
            <>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topChartServices}
                    layout="vertical"
                    margin={{ top: 5, right: 24, left: 10, bottom: 5 }}
                  >
                    <XAxis
                      type="number"
                      fontSize={11}
                      stroke="hsl(var(--muted-foreground))"
                      tickFormatter={(v) => (isCurrencyRanking ? `R$${Math.round(v)}` : `${v}`)}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={150}
                      fontSize={11}
                      stroke="hsl(var(--muted-foreground))"
                    />
                    <Tooltip
                      formatter={(val: any) =>
                        isCurrencyRanking
                          ? formatCurrencyBRL(Number(val) || 0)
                          : `${val} registro(s)`
                      }
                      labelFormatter={(_, payload) =>
                        payload?.[0]?.payload?.fullName || rankingLabelMap[rankingMode]
                      }
                    />
                    <Bar
                      dataKey="value"
                      name={rankingLabelMap[rankingMode]}
                      radius={[0, 4, 4, 0]}
                    >
                      {topChartServices.map((_, idx) => (
                        <Cell key={idx} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Serviço / Procedimento</TableHead>
                      <TableHead className="text-center">Realizados</TableHead>
                      <TableHead className="text-center">Faltas / Cancel.</TableHead>
                      <TableHead className="text-right">Ticket Médio</TableHead>
                      <TableHead className="text-right">Faturamento</TableHead>
                      <TableHead className="text-right">Repasses</TableHead>
                      <TableHead className="text-right">Margem Clínica</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rankedServices.map((s) => (
                      <TableRow key={s.key}>
                        <TableCell className="font-medium text-sm">{s.name}</TableCell>
                        <TableCell className="text-center font-semibold">
                          {s.finishedCount}
                        </TableCell>
                        <TableCell className="text-center text-xs">
                          {s.noShowOrCancelCount > 0 ? (
                            <Badge variant="destructive" className="text-[10px]">
                              {s.noShowOrCancelCount} ({s.noShowRate.toFixed(0)}%)
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {s.avgTicket > 0 ? formatCurrencyBRL(s.avgTicket) : '—'}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm font-semibold">
                          {formatCurrencyBRL(s.totalRevenue)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-muted-foreground">
                          {formatCurrencyBRL(s.totalPayouts)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm font-bold">
                          <span
                            className={
                              s.clinicMargin >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {formatCurrencyBRL(s.clinicMargin)}
                          </span>
                          {s.totalRevenue > 0 && (
                            <span className="block text-[10px] font-normal text-muted-foreground">
                              {s.marginPct.toFixed(0)}% margem
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Ranking de Profissionais */}
      <Card>
        <CardHeader className="flex flex-row items-start justify-between">
          <div>
            <CardTitle className="font-headline text-xl flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />
              Desempenho &amp; Rentabilidade por Profissional
            </CardTitle>
            <CardDescription>
              Produção clínica, comissões por venda, repasses gerados e margem líquida para a
              clínica.
            </CardDescription>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/payouts">Ver Repasses</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {professionalMetrics.length === 0 ? (
            <div className="flex h-36 items-center justify-center text-sm text-muted-foreground">
              Nenhum atendimento finalizado ou repasse registrado no período.
            </div>
          ) : (
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Profissional</TableHead>
                    <TableHead className="text-center">Atendimentos</TableHead>
                    <TableHead className="text-center">Vendas</TableHead>
                    <TableHead className="text-right">Faturamento Gerado</TableHead>
                    <TableHead className="text-right">Total Repasse</TableHead>
                    <TableHead className="text-right">Margem Clínica</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {professionalMetrics.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-semibold text-sm">{p.name}</TableCell>
                      <TableCell className="text-center">{p.executions}</TableCell>
                      <TableCell className="text-center">{p.sales}</TableCell>
                      <TableCell className="text-right font-mono text-sm font-medium">
                        {formatCurrencyBRL(p.grossRevenue)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {formatCurrencyBRL(p.totalPayout)}
                        {p.pendingPayout > 0 && (
                          <span className="block text-[10px] text-amber-600 dark:text-amber-400">
                            ({formatCurrencyBRL(p.pendingPayout)} a pagar)
                          </span>
                        )}
                      </TableCell>
                      <TableCell
                        className={`text-right font-mono text-sm font-bold ${
                          p.clinicMargin >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatCurrencyBRL(p.clinicMargin)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Alertas de Estoque & Validade */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle className="font-headline text-lg flex items-center gap-2">
                <Package className="h-5 w-5 text-amber-500" />
                Estoque Abaixo do Mínimo
              </CardTitle>
              <CardDescription>
                Insumos que precisam de reposição para não faltar nos atendimentos.
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/supplies/stock">Abrir Estoque</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {stockAlerts.lowStock.length === 0 ? (
              <div className="flex h-36 items-center justify-center text-sm text-muted-foreground">
                Todos os itens estão acima do estoque mínimo!
              </div>
            ) : (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                {stockAlerts.lowStock.slice(0, 10).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-md border p-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{item.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.category} {item.locationName ? `• ${item.locationName}` : ''}
                      </p>
                    </div>
                    <Badge
                      variant={item.quantity === 0 ? 'destructive' : 'secondary'}
                      className="font-mono shrink-0"
                    >
                      {item.quantity} / mín. {item.minQuantity} {item.unit}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle className="font-headline text-lg flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-rose-500" />
                Insumos Vencidos ou a Vencer (60 dias)
              </CardTitle>
              <CardDescription>
                Controle de validade para evitar perdas de materiais e medicamentos.
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/supplies/stock">Ver Lotes</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {stockAlerts.expiringSoon.length === 0 ? (
              <div className="flex h-36 items-center justify-center text-sm text-muted-foreground">
                Nenhum insumo vencido ou próximo da validade nos próximos 60 dias.
              </div>
            ) : (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                {stockAlerts.expiringSoon.slice(0, 10).map(({ item, expiryDate, daysLeft }) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-md border p-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{item.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Lote: {item.batch || 'N/A'} • Qtd: {item.quantity} {item.unit}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono">{format(expiryDate, 'dd/MM/yyyy')}</p>
                      <Badge
                        variant={daysLeft < 0 ? 'destructive' : 'secondary'}
                        className="text-[10px]"
                      >
                        {daysLeft < 0
                          ? `Vencido há ${Math.abs(daysLeft)}d`
                          : daysLeft === 0
                            ? 'Vence hoje'
                            : `Vence em ${daysLeft}d`}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

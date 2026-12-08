'use client';

import { useMemo, useState } from 'react';
import type { ProfessionalPayout, ProfessionalPayoutConfig } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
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
import {
  CheckCircle2,
  Clock,
  Download,
  Edit,
  HandCoins,
  PlusCircle,
  Search,
  ShoppingBag,
  Stethoscope,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import Papa from 'papaparse';
import { useToast } from '@/hooks/use-toast';
import { formatCurrencyBRL, parseFirestoreDate } from '@/lib/recurring-utils';
import { formatRuleLabel } from '@/lib/payout-utils';

interface ProfessionalStatementViewProps {
  professionalName: string;
  professionalSpecialty?: string;
  payouts: ProfessionalPayout[];
  config?: ProfessionalPayoutConfig | null;
  canManage?: boolean;
  onPaySelected?: (selected: ProfessionalPayout[]) => void;
  onEditPayout?: (payout: ProfessionalPayout) => void;
  onDeletePayout?: (payout: ProfessionalPayout) => void;
  onAddManual?: () => void;
  onConfigureRule?: () => void;
}

export function ProfessionalStatementView({
  professionalName,
  professionalSpecialty,
  payouts,
  config,
  canManage = false,
  onPaySelected,
  onEditPayout,
  onDeletePayout,
  onAddManual,
  onConfigureRule,
}: ProfessionalStatementViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterRole, setFilterRole] = useState<'all' | 'execution' | 'sale'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'paid'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const { toast } = useToast();

  const sortedPayouts = useMemo(() => {
    return [...payouts].sort(
      (a, b) => parseFirestoreDate(b.serviceDate).getTime() - parseFirestoreDate(a.serviceDate).getTime()
    );
  }, [payouts]);

  const availableMonths = useMemo(() => {
    const map = new Map<string, string>();
    sortedPayouts.forEach((p) => {
      const d = parseFirestoreDate(p.serviceDate);
      if (d.getTime() <= 0) return;
      const key = format(d, 'yyyy-MM');
      if (!map.has(key)) {
        map.set(key, format(d, 'MMM/yyyy', { locale: ptBR }));
      }
    });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [sortedPayouts]);

  const filteredPayouts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return sortedPayouts.filter((p) => {
      if (term) {
        const patientMatch = (p.patientName || '').toLowerCase().includes(term);
        const serviceMatch = (p.serviceName || '').toLowerCase().includes(term);
        const notesMatch = (p.notes || '').toLowerCase().includes(term);
        if (!patientMatch && !serviceMatch && !notesMatch) return false;
      }
      if (filterMonth !== 'all') {
        const d = parseFirestoreDate(p.serviceDate);
        if (format(d, 'yyyy-MM') !== filterMonth) return false;
      }
      if (filterRole !== 'all' && p.role !== filterRole) return false;
      if (filterStatus !== 'all' && p.status !== filterStatus) return false;
      return true;
    });
  }, [sortedPayouts, searchTerm, filterMonth, filterRole, filterStatus]);

  const stats = useMemo(() => {
    let pendingAmount = 0;
    let paidAmount = 0;
    let executionCount = 0;
    let saleCount = 0;

    filteredPayouts.forEach((p) => {
      const val = Number(p.payoutAmount) || 0;
      if (p.status === 'paid') paidAmount += val;
      else pendingAmount += val;

      if (p.role === 'execution') executionCount++;
      else saleCount++;
    });

    return {
      pendingAmount,
      paidAmount,
      totalAmount: pendingAmount + paidAmount,
      executionCount,
      saleCount,
    };
  }, [filteredPayouts]);

  const selectablePending = useMemo(
    () => filteredPayouts.filter((p) => p.status === 'pending'),
    [filteredPayouts]
  );

  const selectedPendingItems = useMemo(
    () => selectablePending.filter((p) => selectedIds.has(p.id)),
    [selectablePending, selectedIds]
  );

  const selectedPendingTotal = useMemo(
    () => selectedPendingItems.reduce((acc, p) => acc + (Number(p.payoutAmount) || 0), 0),
    [selectedPendingItems]
  );

  const allPendingSelected =
    selectablePending.length > 0 && selectedPendingItems.length === selectablePending.length;

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(selectablePending.map((p) => p.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const toggleSelectOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleExportCsv = () => {
    if (filteredPayouts.length === 0) {
      toast({
        title: 'Sem dados para exportar',
        description: 'Não há lançamentos no filtro atual.',
      });
      return;
    }

    const rows = filteredPayouts.map((p) => ({
      Data: format(parseFirestoreDate(p.serviceDate), 'dd/MM/yyyy'),
      Profissional: p.professionalName,
      Paciente: p.patientName || '-',
      'Serviço Realizado': p.serviceName,
      Origem: p.role === 'execution' ? 'Atendimento' : 'Comissão por Venda',
      'Valor Serviço (R$)': (Number(p.serviceAmount) || 0).toFixed(2),
      'Regra Aplicada': formatRuleLabel(p.calculationType, p.calculationRate),
      'Valor Repasse (R$)': (Number(p.payoutAmount) || 0).toFixed(2),
      Status: p.status === 'paid' ? 'Pago' : 'A Receber',
      'Data Pagamento': p.paidAt ? format(parseFirestoreDate(p.paidAt), 'dd/MM/yyyy') : '-',
      Observações: p.notes || '',
    }));

    const csv = Papa.unparse(rows, { delimiter: ';' });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `extrato_${professionalName.toLowerCase().replace(/\s+/g, '_')}_${format(new Date(), 'yyyy-MM-dd')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const hasFilters =
    searchTerm.trim() !== '' ||
    filterMonth !== 'all' ||
    filterRole !== 'all' ||
    filterStatus !== 'all';

  const clearFilters = () => {
    setSearchTerm('');
    setFilterMonth('all');
    setFilterRole('all');
    setFilterStatus('all');
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho do Extrato */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-lg border bg-card p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold font-headline">{professionalName}</h2>
            {professionalSpecialty && <Badge variant="secondary">{professionalSpecialty}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {config ? (
              <>
                <span>
                  Atendimento:{' '}
                  <strong className="text-foreground">
                    {config.executionEnabled
                      ? formatRuleLabel(config.executionType, config.executionValue)
                      : 'Desativado'}
                  </strong>
                </span>
                <span>•</span>
                <span>
                  Comissão Venda:{' '}
                  <strong className="text-foreground">
                    {config.saleEnabled
                      ? formatRuleLabel(config.saleType, config.saleValue)
                      : 'Desativada'}
                  </strong>
                </span>
                {config.serviceRules && config.serviceRules.length > 0 && (
                  <>
                    <span>•</span>
                    <span>{config.serviceRules.length} regra(s) por serviço</span>
                  </>
                )}
              </>
            ) : (
              <span className="text-amber-600 dark:text-amber-400">
                Regra de repasse ainda não configurada.
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCsv} className="gap-1.5">
            <Download className="h-4 w-4" />
            Exportar CSV
          </Button>
          {canManage && onConfigureRule && (
            <Button variant="outline" size="sm" onClick={onConfigureRule}>
              Configurar Regra
            </Button>
          )}
          {canManage && onAddManual && (
            <Button size="sm" onClick={onAddManual} className="gap-1.5">
              <PlusCircle className="h-4 w-4" />
              Lançar Manual
            </Button>
          )}
        </div>
      </div>

      {/* Cards de Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-amber-200/80 dark:border-amber-900/60">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              A Receber (Pendente)
            </CardTitle>
            <Clock className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
              {formatCurrencyBRL(stats.pendingAmount)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {selectablePending.length}{' '}
              {selectablePending.length === 1 ? 'lançamento pendente' : 'lançamentos pendentes'}
            </p>
          </CardContent>
        </Card>

        <Card className="border-emerald-200/80 dark:border-emerald-900/60">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Já Recebido (Pago)
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
              {formatCurrencyBRL(stats.paidAmount)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {filteredPayouts.length - selectablePending.length} pagos no filtro
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Total Gerado
            </CardTitle>
            <Wallet className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono">
              {formatCurrencyBRL(stats.totalAmount)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Soma de pendentes + recebidos
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Serviços Vinculados
            </CardTitle>
            <HandCoins className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{filteredPayouts.length}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {stats.executionCount} atendimento(s) • {stats.saleCount} venda(s)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros + Ação em Lote */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Extrato Detalhado de Serviços e Comissões</CardTitle>
              <CardDescription>
                Somente serviços efetivamente realizados ou lançamentos confirmados entram no extrato.
              </CardDescription>
            </div>

            {canManage && selectedPendingItems.length > 0 && onPaySelected && (
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                onClick={() => {
                  onPaySelected(selectedPendingItems);
                  setSelectedIds(new Set());
                }}
              >
                <CheckCircle2 className="h-4 w-4" />
                Pagar {selectedPendingItems.length} selecionado(s) (
                {formatCurrencyBRL(selectedPendingTotal)})
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-col md:flex-row flex-wrap items-stretch md:items-center gap-2 rounded-lg border bg-muted/30 p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar paciente ou serviço..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 h-9 bg-background"
              />
            </div>

            <Select value={filterMonth} onValueChange={setFilterMonth}>
              <SelectTrigger className="w-full md:w-[155px] h-9 bg-background">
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

            <Select value={filterRole} onValueChange={(v: any) => setFilterRole(v)}>
              <SelectTrigger className="w-full md:w-[165px] h-9 bg-background">
                <SelectValue placeholder="Origem" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as origens</SelectItem>
                <SelectItem value="execution">Atendimento</SelectItem>
                <SelectItem value="sale">Comissão por Venda</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterStatus} onValueChange={(v: any) => setFilterStatus(v)}>
              <SelectTrigger className="w-full md:w-[155px] h-9 bg-background">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os status</SelectItem>
                <SelectItem value="pending">A Receber</SelectItem>
                <SelectItem value="paid">Pago</SelectItem>
              </SelectContent>
            </Select>

            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 px-2.5">
                <X className="mr-1 h-4 w-4" />
                Limpar
              </Button>
            )}
          </div>

          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {canManage && (
                    <TableHead className="w-10">
                      <Checkbox
                        checked={allPendingSelected}
                        onCheckedChange={(v) => toggleSelectAll(v === true)}
                        disabled={selectablePending.length === 0}
                        aria-label="Selecionar todos pendentes"
                      />
                    </TableHead>
                  )}
                  <TableHead>Data</TableHead>
                  <TableHead>Paciente</TableHead>
                  <TableHead>Serviço Realizado</TableHead>
                  <TableHead>Origem</TableHead>
                  <TableHead className="text-right">Valor Serviço</TableHead>
                  <TableHead className="text-center">Regra</TableHead>
                  <TableHead className="text-right">Repasse</TableHead>
                  <TableHead>Status</TableHead>
                  {canManage && <TableHead className="text-right">Ações</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPayouts.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={canManage ? 10 : 8}
                      className="h-28 text-center text-muted-foreground"
                    >
                      Nenhum serviço ou comissão encontrado para este profissional com os filtros atuais.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredPayouts.map((item) => {
                    const isPaid = item.status === 'paid';
                    const isChecked = selectedIds.has(item.id);

                    return (
                      <TableRow key={item.id}>
                        {canManage && (
                          <TableCell>
                            <Checkbox
                              checked={isChecked}
                              disabled={isPaid}
                              onCheckedChange={(v) => toggleSelectOne(item.id, v === true)}
                            />
                          </TableCell>
                        )}
                        <TableCell className="whitespace-nowrap text-xs font-mono">
                          {format(parseFirestoreDate(item.serviceDate), 'dd/MM/yyyy')}
                        </TableCell>
                        <TableCell className="font-medium text-sm">
                          {item.patientName || '-'}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="text-sm font-medium">{item.serviceName}</span>
                            {item.notes && (
                              <span className="text-[11px] text-muted-foreground truncate max-w-[220px]" title={item.notes}>
                                {item.notes}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {item.role === 'execution' ? (
                            <Badge variant="secondary" className="gap-1 text-[11px]">
                              <Stethoscope className="h-3 w-3" />
                              Atendimento
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="gap-1 text-[11px] border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300"
                            >
                              <ShoppingBag className="h-3 w-3" />
                              Venda
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-muted-foreground">
                          {formatCurrencyBRL(item.serviceAmount, 'R$ 0,00')}
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {formatRuleLabel(item.calculationType, item.calculationRate)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-sm">
                          {formatCurrencyBRL(item.payoutAmount, 'R$ 0,00')}
                        </TableCell>
                        <TableCell>
                          {isPaid ? (
                            <div className="flex flex-col gap-0.5">
                              <Badge
                                variant="secondary"
                                className="bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-300 text-[11px] w-fit gap-1"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Pago
                              </Badge>
                              {item.paidAt && (
                                <span className="text-[10px] text-muted-foreground">
                                  em {format(parseFirestoreDate(item.paidAt), 'dd/MM/yyyy')}
                                </span>
                              )}
                            </div>
                          ) : (
                            <Badge
                              variant="secondary"
                              className="bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/50 dark:text-amber-300 text-[11px] gap-1"
                            >
                              <Clock className="h-3 w-3" />
                              A Receber
                            </Badge>
                          )}
                        </TableCell>
                        {canManage && (
                          <TableCell className="text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              {!isPaid && onPaySelected && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs text-emerald-700 border-emerald-300 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800"
                                  onClick={() => onPaySelected([item])}
                                >
                                  Pagar
                                </Button>
                              )}
                              {!isPaid && onEditPayout && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7"
                                  onClick={() => onEditPayout(item)}
                                  title="Editar valor ou regra"
                                >
                                  <Edit className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {onDeletePayout && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 text-destructive hover:text-destructive"
                                  onClick={() => onDeletePayout(item)}
                                  title="Excluir lançamento"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

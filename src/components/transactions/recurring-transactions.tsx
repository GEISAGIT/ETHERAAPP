'use client';
import type { Contract, ContractBoleto, ExpenseTransaction, UserProfile } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { format, isAfter, startOfDay, isBefore, differenceInDays, endOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { PayRecurringTransactionDialog } from './pay-recurring-transaction-dialog';
import { AttachBoletoDialog } from './attach-boleto-dialog';
import {
  AlertCircleIcon,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import {
  formatCurrencyBRL,
  frequencyFunctionMap,
  getDueDateForMonth,
  getRecurringDocId,
  getRecurringKey,
  isRecurringCyclePaid,
  parseFirestoreDate,
} from '@/lib/recurring-utils';

export {
  parseFirestoreDate,
  getRecurringKey,
  getRecurringDocId,
  isRecurringCyclePaid,
};

type PaymentStatus = {
  status: 'Vencido' | 'Vence hoje' | 'Vence em breve' | 'Em dia';
  daysRemaining: number;
  originalDueDate: Date;
  dueDate: Date; // Data efetiva (boleto ou contrato)
  effectiveAmount?: number;
  boleto?: ContractBoleto;
  isDue: boolean;
};

type PendingPaymentItem = Contract & { paymentStatus: PaymentStatus };

export function RecurringTransactions({
  contracts,
  expenses,
  boletos = [],
  userProfile,
  onDeleteContract,
}: {
  contracts: Contract[];
  expenses: ExpenseTransaction[];
  boletos?: ContractBoleto[];
  userProfile: UserProfile | null | undefined;
  onDeleteContract: (contract: Contract) => void;
}) {
  const [isPayDialogOpen, setIsPayDialogOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<{
    contract: Contract;
    dueDate: Date;
    boleto?: ContractBoleto | null;
  } | null>(null);

  const [isBoletoDialogOpen, setIsBoletoDialogOpen] = useState(false);
  const [selectedBoletoTarget, setSelectedBoletoTarget] = useState<{
    contract: Contract;
    originalDueDate: Date;
    existingBoleto?: ContractBoleto | null;
  } | null>(null);

  const [upcomingPayments, setUpcomingPayments] = useState<PendingPaymentItem[]>([]);
  const [optimisticPaidKeys, setOptimisticPaidKeys] = useState<Set<string>>(() => new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterContract, setFilterContract] = useState<string>('all');
  const [filterBoleto, setFilterBoleto] = useState<'all' | 'with_boleto' | 'without_boleto'>('all');
  const [isClient, setIsClient] = useState(false);
  const { toast } = useToast();
  const isAdmin = userProfile?.role === 'admin';
  const canEditBoleto = !!(
    isAdmin ||
    userProfile?.permissions?.transactions?.create ||
    userProfile?.permissions?.transactions?.edit ||
    userProfile?.permissions?.contracts?.edit
  );

  useEffect(() => {
    setIsClient(true);
  }, []);

  const boletoMap = useMemo(() => {
    const map = new Map<string, ContractBoleto>();
    boletos.forEach((b) => {
      const key = `${b.contractId}_${b.originalDueDate}`;
      map.set(key, b);
    });
    return map;
  }, [boletos]);

  useEffect(() => {
    if (!isClient) return;

    const pendencies: PendingPaymentItem[] = [];
    const today = startOfDay(new Date());
    const currentMonthEnd = endOfMonth(today);

    contracts.forEach((contract) => {
      if (contract.status !== 'active' || !contract.paymentDueDate) return;

      const { paymentFrequency, paymentDueDate, createdAt, expirationDate } = contract;
      const frequencyFn = frequencyFunctionMap[paymentFrequency] || frequencyFunctionMap.monthly;
      const createdDay = startOfDay(parseFirestoreDate(createdAt));
      const expDate = expirationDate ? startOfDay(parseFirestoreDate(expirationDate)) : null;

      let currentDueDate = getDueDateForMonth(
        createdDay.getFullYear(),
        createdDay.getMonth(),
        paymentDueDate
      );
      if (isBefore(startOfDay(currentDueDate), createdDay)) {
        const nextRaw = frequencyFn(currentDueDate, 1);
        currentDueDate = getDueDateForMonth(nextRaw.getFullYear(), nextRaw.getMonth(), paymentDueDate);
      }

      let iterations = 0;
      while (iterations < 120) {
        iterations++;

        if (expDate && isAfter(startOfDay(currentDueDate), expDate)) {
          break;
        }

        const originalDaysRemaining = differenceInDays(startOfDay(currentDueDate), today);
        const key = getRecurringKey(contract.id, currentDueDate);
        const linkedBoleto = boletoMap.get(key);

        // Acumula todos os meses em aberto até o ciclo atual (e até 15 dias à frente),
        // mantendo também ciclos futuros que já tenham um boleto anexado.
        if (
          !linkedBoleto &&
          isAfter(startOfDay(currentDueDate), currentMonthEnd) &&
          originalDaysRemaining > 15
        ) {
          break;
        }

        // Limite de segurança para não varrer muitos meses futuros mesmo se houver boleto distante
        if (isAfter(startOfDay(currentDueDate), currentMonthEnd) && originalDaysRemaining > 65) {
          break;
        }

        const isPaid = isRecurringCyclePaid(contract, currentDueDate, expenses, optimisticPaidKeys);

        if (!isPaid) {
          const effectiveDueDate = linkedBoleto?.dueDate
            ? startOfDay(parseFirestoreDate(linkedBoleto.dueDate))
            : startOfDay(currentDueDate);

          const effectiveAmount =
            linkedBoleto?.amount !== undefined && linkedBoleto?.amount !== null
              ? linkedBoleto.amount
              : contract.amount;

          const daysRemaining = differenceInDays(effectiveDueDate, today);

          let status: 'Vencido' | 'Vence hoje' | 'Vence em breve' | 'Em dia' = 'Em dia';

          if (daysRemaining < 0) {
            status = 'Vencido';
          } else if (daysRemaining === 0) {
            status = 'Vence hoje';
          } else if (daysRemaining <= 10) {
            status = 'Vence em breve';
          }

          pendencies.push({
            ...contract,
            paymentStatus: {
              status,
              daysRemaining,
              originalDueDate: currentDueDate,
              dueDate: effectiveDueDate,
              effectiveAmount,
              boleto: linkedBoleto,
              isDue: true,
            },
          });
        }

        const nextRaw = frequencyFn(currentDueDate, 1);
        currentDueDate = getDueDateForMonth(nextRaw.getFullYear(), nextRaw.getMonth(), paymentDueDate);
      }
    });

    setUpcomingPayments(
      pendencies.sort((a, b) => a.paymentStatus.dueDate.getTime() - b.paymentStatus.dueDate.getTime())
    );
  }, [contracts, expenses, boletoMap, optimisticPaidKeys, isClient]);

  const handlePayClick = (
    contract: Contract,
    originalDueDate: Date,
    boleto?: ContractBoleto | null
  ) => {
    if (isRecurringCyclePaid(contract, originalDueDate, expenses, optimisticPaidKeys)) {
      toast({
        variant: 'destructive',
        title: 'Vencimento já pago',
        description: `O pagamento de "${contract.name}" referente a ${format(originalDueDate, 'dd/MM/yyyy')} já foi registrado.`,
      });
      return;
    }
    setSelectedPayment({ contract, dueDate: originalDueDate, boleto: boleto || null });
    setIsPayDialogOpen(true);
  };

  const handleAttachBoletoClick = (
    contract: Contract,
    originalDueDate: Date,
    existingBoleto?: ContractBoleto | null
  ) => {
    setSelectedBoletoTarget({
      contract,
      originalDueDate,
      existingBoleto: existingBoleto || null,
    });
    setIsBoletoDialogOpen(true);
  };

  const handleCopyDigitableLine = async (line: string) => {
    try {
      await navigator.clipboard.writeText(line);
      toast({
        title: 'Linha digitável copiada!',
        description: 'Cole no aplicativo do banco para realizar o pagamento.',
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'Não foi possível copiar o código.',
      });
    }
  };

  const handlePaymentSuccess = useCallback((recurringKey: string) => {
    setOptimisticPaidKeys((prev) => {
      const next = new Set(prev);
      next.add(recurringKey);
      return next;
    });
  }, []);

  const handleDialogOpenChange = (open: boolean) => {
    setIsPayDialogOpen(open);
    if (!open) {
      setSelectedPayment(null);
    }
  };

  const handleBoletoDialogOpenChange = (open: boolean) => {
    setIsBoletoDialogOpen(open);
    if (!open) {
      setSelectedBoletoTarget(null);
    }
  };

  const availableMonths = useMemo(() => {
    const map = new Map<string, string>();
    upcomingPayments.forEach((p) => {
      const key = format(p.paymentStatus.originalDueDate, 'yyyy-MM');
      if (!map.has(key)) {
        map.set(key, format(p.paymentStatus.originalDueDate, 'MMM/yyyy', { locale: ptBR }));
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [upcomingPayments]);

  const availableContracts = useMemo(() => {
    const map = new Map<string, string>();
    upcomingPayments.forEach((p) => {
      if (!map.has(p.id)) {
        map.set(p.id, p.name);
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  }, [upcomingPayments]);

  const filteredPayments = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return upcomingPayments.filter((p) => {
      if (term) {
        const nameMatch = p.name.toLowerCase().includes(term);
        const catMatch = (p.fullCategoryPath?.description || '').toLowerCase().includes(term);
        const groupMatch = (p.fullCategoryPath?.category || '').toLowerCase().includes(term);
        const boletoNotesMatch = (p.paymentStatus.boleto?.notes || '').toLowerCase().includes(term);
        if (!nameMatch && !catMatch && !groupMatch && !boletoNotesMatch) return false;
      }
      if (filterContract !== 'all' && p.id !== filterContract) return false;
      if (
        filterMonth !== 'all' &&
        format(p.paymentStatus.originalDueDate, 'yyyy-MM') !== filterMonth
      ) {
        return false;
      }
      if (filterStatus !== 'all' && p.paymentStatus.status !== filterStatus) return false;
      if (filterBoleto === 'with_boleto' && !p.paymentStatus.boleto) return false;
      if (filterBoleto === 'without_boleto' && p.paymentStatus.boleto) return false;
      return true;
    });
  }, [upcomingPayments, searchTerm, filterContract, filterMonth, filterStatus, filterBoleto]);

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    filterContract !== 'all' ||
    filterMonth !== 'all' ||
    filterStatus !== 'all' ||
    filterBoleto !== 'all';

  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterContract('all');
    setFilterMonth('all');
    setFilterStatus('all');
    setFilterBoleto('all');
  };

  const overdueCount = filteredPayments.filter((p) => p.paymentStatus.status === 'Vencido').length;
  const upcomingCount = filteredPayments.length - overdueCount;
  const withBoletoCount = filteredPayments.filter((p) => Boolean(p.paymentStatus.boleto)).length;
  const totalPendingAmount = filteredPayments.reduce(
    (sum, p) => sum + (Number(p.paymentStatus.effectiveAmount) || 0),
    0
  );

  const getStatusComponent = (paymentStatus: PaymentStatus) => {
    switch (paymentStatus.status) {
      case 'Vencido': {
        const overdueDays = Math.abs(paymentStatus.daysRemaining);
        return (
          <Badge variant="destructive" className="items-center gap-1">
            <XCircle className="h-3.5 w-3.5" />
            <span>
              Vencido há {overdueDays} {overdueDays === 1 ? 'dia' : 'dias'}
            </span>
          </Badge>
        );
      }
      case 'Vence hoje':
        return (
          <Badge variant="destructive" className="bg-amber-500 hover:bg-amber-600 items-center gap-1">
            <AlertCircleIcon className="h-3.5 w-3.5" />
            <span>Vence hoje!</span>
          </Badge>
        );
      case 'Vence em breve':
        return (
          <Badge
            variant="secondary"
            className="bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/50 dark:text-amber-300 dark:border-amber-700 items-center gap-1"
          >
            <AlertCircleIcon className="h-3.5 w-3.5" />
            <span>
              Vence em {paymentStatus.daysRemaining}{' '}
              {paymentStatus.daysRemaining === 1 ? 'dia' : 'dias'}
            </span>
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" className="items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
            <span>Em dia</span>
          </Badge>
        );
    }
  };

  return (
    <>
      <PayRecurringTransactionDialog
        open={isPayDialogOpen}
        onOpenChange={handleDialogOpenChange}
        payment={selectedPayment}
        expenses={expenses}
        optimisticPaidKeys={optimisticPaidKeys}
        onPaymentSuccess={handlePaymentSuccess}
      />
      <AttachBoletoDialog
        open={isBoletoDialogOpen}
        onOpenChange={handleBoletoDialogOpenChange}
        contract={selectedBoletoTarget?.contract ?? null}
        originalDueDate={selectedBoletoTarget?.originalDueDate ?? null}
        existingBoleto={selectedBoletoTarget?.existingBoleto ?? null}
      />
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <CardTitle>Próximos Vencimentos</CardTitle>
            <CardDescription>
              Contas recorrentes em aberto por mês. Anexe o boleto mensal para atualizar valor e
              vencimento da parcela antes de pagar.
            </CardDescription>
          </div>
          {upcomingPayments.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {overdueCount > 0 && (
                <Badge variant="destructive">
                  {overdueCount} {overdueCount === 1 ? 'vencida' : 'vencidas'}
                </Badge>
              )}
              {upcomingCount > 0 && <Badge variant="secondary">{upcomingCount} a vencer</Badge>}
              {withBoletoCount > 0 && (
                <Badge
                  variant="outline"
                  className="border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 gap-1"
                >
                  <FileText className="h-3 w-3" />
                  {withBoletoCount} {withBoletoCount === 1 ? 'boleto anexado' : 'boletos anexados'}
                </Badge>
              )}
              {totalPendingAmount > 0 && (
                <Badge variant="outline" className="font-mono font-semibold">
                  Em aberto: {formatCurrencyBRL(totalPendingAmount)}
                </Badge>
              )}
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {upcomingPayments.length > 0 && (
            <div className="flex flex-col md:flex-row flex-wrap items-stretch md:items-center gap-2 rounded-lg border bg-muted/30 p-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar conta ou categoria..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-9 bg-background"
                />
              </div>
              <Select value={filterContract} onValueChange={setFilterContract}>
                <SelectTrigger className="w-full md:w-[180px] h-9 bg-background">
                  <SelectValue placeholder="Contrato" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as contas</SelectItem>
                  {availableContracts.map(([id, name]) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterMonth} onValueChange={setFilterMonth}>
                <SelectTrigger className="w-full md:w-[145px] h-9 bg-background">
                  <SelectValue placeholder="Mês" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os meses</SelectItem>
                  {availableMonths.map(([key, label]) => (
                    <SelectItem key={key} value={key} className="uppercase">
                      Ref. {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="w-full md:w-[155px] h-9 bg-background">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os status</SelectItem>
                  <SelectItem value="Vencido">Vencido</SelectItem>
                  <SelectItem value="Vence hoje">Vence hoje</SelectItem>
                  <SelectItem value="Vence em breve">Vence em breve</SelectItem>
                  <SelectItem value="Em dia">Em dia</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={filterBoleto}
                onValueChange={(val: 'all' | 'with_boleto' | 'without_boleto') =>
                  setFilterBoleto(val)
                }
              >
                <SelectTrigger className="w-full md:w-[155px] h-9 bg-background">
                  <SelectValue placeholder="Boleto" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os boletos</SelectItem>
                  <SelectItem value="with_boleto">Com boleto</SelectItem>
                  <SelectItem value="without_boleto">Sem boleto</SelectItem>
                </SelectContent>
              </Select>
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={handleClearFilters} className="h-9 px-2.5">
                  <X className="mr-1 h-4 w-4" />
                  Limpar
                </Button>
              )}
            </div>
          )}

          {upcomingPayments.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-center">
              <p className="text-muted-foreground">Nenhuma pendência de pagamento encontrada.</p>
            </div>
          ) : filteredPayments.length === 0 ? (
            <div className="flex h-36 flex-col items-center justify-center gap-2 text-center">
              <p className="text-muted-foreground">
                Nenhuma conta encontrada com os filtros selecionados.
              </p>
              <Button variant="outline" size="sm" onClick={handleClearFilters}>
                Limpar filtros
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredPayments.map((payment) => {
                const { originalDueDate, dueDate, effectiveAmount, boleto } = payment.paymentStatus;
                const rowKey = `${payment.id}_${format(originalDueDate, 'yyyy-MM-dd')}`;
                const isAlreadyPaid = isRecurringCyclePaid(
                  payment,
                  originalDueDate,
                  expenses,
                  optimisticPaidKeys
                );
                const refLabel = format(originalDueDate, 'MMM/yyyy', { locale: ptBR });
                const dueDateChanged =
                  format(dueDate, 'yyyy-MM-dd') !== format(originalDueDate, 'yyyy-MM-dd');

                return (
                  <div
                    key={rowKey}
                    className={`flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 rounded-md border p-4 transition-colors ${
                      boleto
                        ? 'border-blue-200/80 bg-blue-50/20 dark:border-blue-900/60 dark:bg-blue-950/15'
                        : ''
                    }`}
                  >
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{payment.name}</p>
                        <Badge variant="outline" className="text-[11px] uppercase">
                          Ref. {refLabel}
                        </Badge>
                        {boleto ? (
                          <Badge
                            variant="secondary"
                            className="bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/50 dark:text-blue-200 dark:border-blue-800 text-[11px] gap-1"
                          >
                            <FileText className="h-3 w-3" />
                            Boleto anexado • Aguardando pgto
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[11px] text-muted-foreground font-normal">
                            Sem boleto
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {payment.fullCategoryPath?.description || 'Sem categoria'}
                      </p>
                      {boleto && (boleto.boletoUrl || boleto.digitableLine || boleto.notes) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs">
                          {boleto.boletoUrl && (
                            <a
                              href={boleto.boletoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Abrir boleto ({boleto.boletoFileName || 'arquivo'})
                            </a>
                          )}
                          {boleto.digitableLine && (
                            <button
                              type="button"
                              onClick={() => handleCopyDigitableLine(boleto.digitableLine!)}
                              className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground transition-colors"
                              title={boleto.digitableLine}
                            >
                              <Copy className="h-3 w-3" />
                              Copiar código de barras
                            </button>
                          )}
                          {boleto.notes && (
                            <span className="text-muted-foreground truncate max-w-[260px]" title={boleto.notes}>
                              • {boleto.notes}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
                      <div className="flex items-center justify-between sm:justify-start gap-3">
                        <Badge
                          variant={boleto ? 'default' : 'outline'}
                          className={
                            boleto
                              ? 'bg-blue-600 hover:bg-blue-700 text-white font-mono'
                              : 'font-mono'
                          }
                        >
                          {formatCurrencyBRL(effectiveAmount)}
                        </Badge>
                        <div className="text-sm">
                          <p className="font-medium whitespace-nowrap">
                            Vence em: {format(dueDate, 'dd/MM/yyyy', { locale: ptBR })}
                          </p>
                          {dueDateChanged && (
                            <p className="text-[11px] text-muted-foreground">
                              Previsto: {format(originalDueDate, 'dd/MM/yyyy')}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
                        {getStatusComponent(payment.paymentStatus)}

                        {canEditBoleto && (
                          <Button
                            size="sm"
                            variant={boleto ? 'outline' : 'secondary'}
                            onClick={() =>
                              handleAttachBoletoClick(payment, originalDueDate, boleto)
                            }
                            className="gap-1.5"
                          >
                            {boleto ? (
                              <>
                                <Pencil className="h-3.5 w-3.5" />
                                Boleto
                              </>
                            ) : (
                              <>
                                <Paperclip className="h-3.5 w-3.5" />
                                Anexar Boleto
                              </>
                            )}
                          </Button>
                        )}

                        <Button
                          size="sm"
                          disabled={isAlreadyPaid}
                          onClick={() => handlePayClick(payment, originalDueDate, boleto)}
                        >
                          {isAlreadyPaid ? 'Pago' : 'Pagar'}
                        </Button>

                        {isAdmin && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <span className="sr-only">Abrir menu</span>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() => onDeleteContract(payment)}
                                className="text-red-500 focus:text-red-500"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Excluir Contrato
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

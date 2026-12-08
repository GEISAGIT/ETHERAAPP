'use client';

import { useMemo, useState } from 'react';
import type { Contract, ContractBoleto, ExpenseTransaction } from '@/lib/types';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Paperclip,
  Pencil,
  XCircle,
} from 'lucide-react';
import { addMonths, differenceInDays, format, startOfDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import {
  formatCurrencyBRL,
  generateContractCycleDates,
  getRecurringKey,
  isRecurringCyclePaid,
  parseFirestoreDate,
  parseIsoDateLocal,
} from '@/lib/recurring-utils';
import { AttachBoletoDialog } from '../transactions/attach-boleto-dialog';
import { PayRecurringTransactionDialog } from '../transactions/pay-recurring-transaction-dialog';

interface ContractBoletosDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contract: Contract | null;
  boletos: ContractBoleto[];
  expenses: ExpenseTransaction[];
}

export function ContractBoletosDialog({
  open,
  onOpenChange,
  contract,
  boletos,
  expenses,
}: ContractBoletosDialogProps) {
  const [selectedCycleIso, setSelectedCycleIso] = useState<string>('');
  const [attachTarget, setAttachTarget] = useState<{
    originalDueDate: Date;
    existingBoleto?: ContractBoleto | null;
  } | null>(null);
  const [isAttachOpen, setIsAttachOpen] = useState(false);

  const [payTarget, setPayTarget] = useState<{
    contract: Contract;
    dueDate: Date;
    boleto?: ContractBoleto | null;
  } | null>(null);
  const [isPayOpen, setIsPayOpen] = useState(false);
  const [optimisticPaidKeys, setOptimisticPaidKeys] = useState<Set<string>>(() => new Set());
  const { toast } = useToast();

  const contractBoletos = useMemo(() => {
    if (!contract) return [];
    return boletos
      .filter((b) => b.contractId === contract.id)
      .sort((a, b) => b.originalDueDate.localeCompare(a.originalDueDate));
  }, [boletos, contract]);

  const boletoByOriginalDate = useMemo(() => {
    const map = new Map<string, ContractBoleto>();
    contractBoletos.forEach((b) => map.set(b.originalDueDate, b));
    return map;
  }, [contractBoletos]);

  // Ciclos disponíveis para vincular um novo boleto (até 2 meses à frente)
  const availableCycles = useMemo(() => {
    if (!contract || !contract.paymentDueDate) return [];
    const maxDate = addMonths(new Date(), 2);
    const dates = generateContractCycleDates(contract, maxDate);
    return dates.reverse(); // Mais recentes primeiro
  }, [contract]);

  const effectiveSelectedCycleIso = useMemo(() => {
    if (selectedCycleIso && availableCycles.some((d) => format(d, 'yyyy-MM-dd') === selectedCycleIso)) {
      return selectedCycleIso;
    }
    if (!contract || availableCycles.length === 0) return '';
    // Padrão: ciclo em aberto mais próximo do mês atual
    const unpaid = availableCycles.filter(
      (d) => !isRecurringCyclePaid(contract, d, expenses, optimisticPaidKeys)
    );
    const target = unpaid.length > 0 ? unpaid[unpaid.length - 1] : availableCycles[0];
    return format(target, 'yyyy-MM-dd');
  }, [selectedCycleIso, availableCycles, contract, expenses, optimisticPaidKeys]);

  const handleOpenAttachForCycle = () => {
    if (!effectiveSelectedCycleIso) return;
    const dueDate = parseIsoDateLocal(effectiveSelectedCycleIso);
    const existing = boletoByOriginalDate.get(effectiveSelectedCycleIso) || null;
    setAttachTarget({ originalDueDate: dueDate, existingBoleto: existing });
    setIsAttachOpen(true);
  };

  const handleEditBoleto = (boleto: ContractBoleto) => {
    const origDate = parseIsoDateLocal(boleto.originalDueDate);
    setAttachTarget({ originalDueDate: origDate, existingBoleto: boleto });
    setIsAttachOpen(true);
  };

  const handlePayBoleto = (boleto: ContractBoleto) => {
    if (!contract) return;
    const origDate = parseIsoDateLocal(boleto.originalDueDate);
    setPayTarget({ contract, dueDate: origDate, boleto });
    setIsPayOpen(true);
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast({ title: 'Linha digitável copiada!' });
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível copiar' });
    }
  };

  if (!contract) return null;

  const today = startOfDay(new Date());

  return (
    <>
      <AttachBoletoDialog
        open={isAttachOpen}
        onOpenChange={(val) => {
          setIsAttachOpen(val);
          if (!val) setAttachTarget(null);
        }}
        contract={contract}
        originalDueDate={attachTarget?.originalDueDate ?? null}
        existingBoleto={attachTarget?.existingBoleto ?? null}
      />

      <PayRecurringTransactionDialog
        open={isPayOpen}
        onOpenChange={(val) => {
          setIsPayOpen(val);
          if (!val) setPayTarget(null);
        }}
        payment={payTarget}
        expenses={expenses}
        optimisticPaidKeys={optimisticPaidKeys}
        onPaymentSuccess={(key) => {
          setOptimisticPaidKeys((prev) => {
            const next = new Set(prev);
            next.add(key);
            return next;
          });
        }}
      />

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-2xl max-h-[88vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="font-headline flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              Boletos — {contract.name}
            </DialogTitle>
            <DialogDescription>
              Histórico de boletos vinculados a este contrato e atalho rápido para anexar o boleto do mês.
            </DialogDescription>
          </DialogHeader>

          {contract.status === 'active' && availableCycles.length > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-lg border bg-muted/30 p-3">
              <div className="flex-1">
                <p className="text-xs font-medium text-muted-foreground mb-1">
                  Vincular ou atualizar boleto para a competência:
                </p>
                <Select
                  value={effectiveSelectedCycleIso}
                  onValueChange={setSelectedCycleIso}
                >
                  <SelectTrigger className="h-9 bg-background">
                    <SelectValue placeholder="Selecione o mês" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableCycles.map((cycleDate) => {
                      const iso = format(cycleDate, 'yyyy-MM-dd');
                      const hasBoleto = boletoByOriginalDate.has(iso);
                      const paid = isRecurringCyclePaid(contract, cycleDate, expenses, optimisticPaidKeys);
                      return (
                        <SelectItem key={iso} value={iso}>
                          <span className="capitalize">
                            {format(cycleDate, 'MMM/yyyy', { locale: ptBR })}
                          </span>{' '}
                          (prev. {format(cycleDate, 'dd/MM/yyyy')})
                          {paid ? ' • Pago' : hasBoleto ? ' • Com boleto' : ''}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                onClick={handleOpenAttachForCycle}
                className="sm:mt-5 gap-1.5"
                disabled={!effectiveSelectedCycleIso}
              >
                <Paperclip className="h-4 w-4" />
                {boletoByOriginalDate.has(effectiveSelectedCycleIso)
                  ? 'Editar Boleto'
                  : 'Anexar Boleto'}
              </Button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {contractBoletos.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-md border border-dashed py-10 text-center">
                <FileText className="h-8 w-8 text-muted-foreground/50 mb-2" />
                <p className="text-sm font-medium">Nenhum boleto vinculado ainda</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  Use o botão acima ou a aba Transações Recorrentes para anexar o boleto mensal e atualizar valor e vencimento.
                </p>
              </div>
            ) : (
              contractBoletos.map((boleto) => {
                const origDate = parseIsoDateLocal(boleto.originalDueDate);
                const effDueDate = startOfDay(parseFirestoreDate(boleto.dueDate));
                const isPaid =
                  boleto.status === 'paid' ||
                  isRecurringCyclePaid(contract, origDate, expenses, optimisticPaidKeys);
                const daysRemaining = differenceInDays(effDueDate, today);
                const isOverdue = !isPaid && daysRemaining < 0;

                return (
                  <div
                    key={boleto.id || getRecurringKey(contract.id, origDate)}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-md border p-3.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="text-[11px] uppercase">
                          Ref. {format(origDate, 'MMM/yyyy', { locale: ptBR })}
                        </Badge>
                        <span className="font-mono font-semibold text-sm">
                          {formatCurrencyBRL(boleto.amount)}
                        </span>
                        {isPaid ? (
                          <Badge
                            variant="secondary"
                            className="bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-300 dark:border-emerald-800 gap-1 text-[11px]"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Pago
                          </Badge>
                        ) : isOverdue ? (
                          <Badge variant="destructive" className="gap-1 text-[11px]">
                            <XCircle className="h-3 w-3" />
                            Vencido ({Math.abs(daysRemaining)}d)
                          </Badge>
                        ) : (
                          <Badge
                            variant="secondary"
                            className="bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/50 dark:text-blue-300 dark:border-blue-800 gap-1 text-[11px]"
                          >
                            <Clock className="h-3 w-3" />
                            Aguardando pagamento
                          </Badge>
                        )}
                      </div>

                      <p className="text-xs text-muted-foreground">
                        Vencimento: <strong className="text-foreground">{format(effDueDate, 'dd/MM/yyyy')}</strong>
                        {boleto.paidAt && isPaid && (
                          <>
                            {' • '}Pago em{' '}
                            <strong className="text-foreground">
                              {format(parseFirestoreDate(boleto.paidAt), 'dd/MM/yyyy')}
                            </strong>
                          </>
                        )}
                      </p>

                      {boleto.notes && (
                        <p className="text-xs text-muted-foreground truncate" title={boleto.notes}>
                          {boleto.notes}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs">
                        {boleto.boletoUrl && (
                          <a
                            href={boleto.boletoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                          >
                            <ExternalLink className="h-3 w-3" />
                            {boleto.boletoFileName || 'Abrir boleto'}
                          </a>
                        )}
                        {boleto.digitableLine && (
                          <button
                            type="button"
                            onClick={() => handleCopyCode(boleto.digitableLine!)}
                            className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
                          >
                            <Copy className="h-3 w-3" />
                            Copiar código
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleEditBoleto(boleto)}
                        className="gap-1"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar
                      </Button>
                      {!isPaid && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handlePayBoleto(boleto)}
                        >
                          Pagar
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

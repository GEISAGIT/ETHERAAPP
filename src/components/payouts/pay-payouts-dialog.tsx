'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CheckCircle2, Copy, Loader2 } from 'lucide-react';
import { useFirestore, useUser } from '@/firebase';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { ProfessionalPayout, ProfessionalPayoutConfig } from '@/lib/types';
import { format } from 'date-fns';
import { formatCurrencyBRL, parseIsoDateLocal } from '@/lib/recurring-utils';

interface PayPayoutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payouts: ProfessionalPayout[];
  config?: ProfessionalPayoutConfig | null;
  onPaid?: () => void;
}

export function PayPayoutsDialog({
  open,
  onOpenChange,
  payouts,
  config,
  onPaid,
}: PayPayoutsDialogProps) {
  const [paymentDateStr, setPaymentDateStr] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [paymentMethod, setPaymentMethod] = useState('pix');
  const [createExpense, setCreateExpense] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  useEffect(() => {
    if (open) {
      setPaymentDateStr(format(new Date(), 'yyyy-MM-dd'));
      setPaymentMethod('pix');
      setCreateExpense(true);
    }
  }, [open]);

  const totalAmount = payouts.reduce((acc, p) => acc + (Number(p.payoutAmount) || 0), 0);
  const uniqueProfessionals = Array.from(new Set(payouts.map((p) => p.professionalName)));
  const profLabel =
    uniqueProfessionals.length === 1
      ? uniqueProfessionals[0]
      : `${uniqueProfessionals.length} profissionais`;

  const handleCopyPix = async () => {
    if (!config?.pixKey) return;
    try {
      await navigator.clipboard.writeText(config.pixKey);
      toast({ title: 'Chave PIX copiada!' });
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível copiar a chave PIX' });
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !user || payouts.length === 0) return;

    setIsSaving(true);
    try {
      const paidDate = parseIsoDateLocal(paymentDateStr);
      let expenseId: string | undefined;

      if (createExpense && totalAmount > 0) {
        const expRef = await addDoc(collection(firestore, 'expenses'), {
          userId: user.uid,
          createdByName: user.displayName || 'Usuário',
          date: Timestamp.fromDate(paidDate),
          amount: Math.round(totalAmount * 100) / 100,
          description: `Repasse / Comissão — ${profLabel}`,
          type: 'expense',
          costType: 'variable',
          category: 'Repasses a Profissionais',
          fullCategoryPath: {
            group: 'PESSOAL E ENCARGOS',
            category: 'Repasses e Comissões',
            description: `Repasse — ${profLabel}`,
          },
          notes: `Pagamento de ${payouts.length} ${payouts.length === 1 ? 'serviço/comissão' : 'serviços/comissões'} via ${paymentMethod.toUpperCase()}.`,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        });
        expenseId = expRef.id;
      }

      await Promise.all(
        payouts.map((item) => {
          const updatePayload: Record<string, any> = {
            status: 'paid',
            paidAt: Timestamp.fromDate(paidDate),
            paymentMethod,
            updatedAt: serverTimestamp(),
            updatedBy: user.uid,
          };
          if (expenseId) {
            updatePayload.expenseId = expenseId;
          }
          return setDoc(doc(firestore, 'professionalPayouts', item.id), updatePayload, {
            merge: true,
          });
        })
      );

      toast({
        title: 'Repasse Marcado como Pago!',
        description: `${payouts.length} ${payouts.length === 1 ? 'item baixado' : 'itens baixados'} totalizando ${formatCurrencyBRL(totalAmount)}.`,
      });

      onPaid?.();
      onOpenChange(false);
    } catch (error) {
      console.error('Erro ao baixar repasses:', error);
      toast({
        variant: 'destructive',
        title: 'Erro ao registrar pagamento',
        description: 'Não foi possível concluir a baixa dos repasses.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (payouts.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-headline flex items-center gap-2 text-emerald-600">
            <CheckCircle2 className="h-5 w-5" />
            Confirmar Pagamento de Repasse
          </DialogTitle>
          <DialogDescription>
            Baixa de {payouts.length}{' '}
            {payouts.length === 1 ? 'item selecionado' : 'itens selecionados'} para{' '}
            <span className="font-semibold text-foreground">{profLabel}</span>.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="rounded-lg border bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 p-4 flex items-center justify-between">
            <span className="text-sm font-medium text-emerald-900 dark:text-emerald-200">
              Total a Pagar
            </span>
            <span className="text-2xl font-bold font-mono text-emerald-700 dark:text-emerald-300">
              {formatCurrencyBRL(totalAmount)}
            </span>
          </div>

          {config?.pixKey && uniqueProfessionals.length === 1 && (
            <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs">
              <div className="min-w-0">
                <span className="text-muted-foreground block">Chave PIX cadastrada:</span>
                <span className="font-mono font-semibold truncate block">{config.pixKey}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 shrink-0"
                onClick={handleCopyPix}
              >
                <Copy className="h-3 w-3" />
                Copiar
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Data do Pagamento</Label>
              <Input
                type="date"
                value={paymentDateStr}
                onChange={(e) => setPaymentDateStr(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Forma de Pagamento</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pix">PIX</SelectItem>
                  <SelectItem value="transfer">Transferência / TED</SelectItem>
                  <SelectItem value="cash">Dinheiro</SelectItem>
                  <SelectItem value="other">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-start space-x-2 rounded-md border bg-muted/30 p-3">
            <Checkbox
              id="create-payout-expense"
              checked={createExpense}
              onCheckedChange={(v) => setCreateExpense(v === true)}
            />
            <div className="grid gap-1 leading-none">
              <Label htmlFor="create-payout-expense" className="text-sm font-medium cursor-pointer">
                Lançar automaticamente como Despesa no Financeiro
              </Label>
              <p className="text-xs text-muted-foreground">
                Registra a saída de {formatCurrencyBRL(totalAmount)} em Transações ➔ Despesas.
              </p>
            </div>
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost" disabled={isSaving}>
                Cancelar
              </Button>
            </DialogClose>
            <Button
              type="submit"
              disabled={isSaving}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar Pagamento
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

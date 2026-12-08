'use client';

import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import { ExternalLink, FileText, Loader2, UploadCloud } from 'lucide-react';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser, useStorage } from '@/firebase';
import { doc, getDoc, setDoc, Timestamp, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import type { Contract, ContractBoleto, ExpenseTransaction } from '@/lib/types';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  formatCurrencyBRL,
  getRecurringDocId,
  getRecurringKey,
  isRecurringCyclePaid,
  parseFirestoreDate,
  parseIsoDateLocal,
} from '@/lib/recurring-utils';

const createFormSchema = (contractType: 'fixed' | 'variable') => {
  return z
    .object({
      amount: z.coerce.number().positive('O valor deve ser um número positivo.'),
      paymentDateStr: z.string().min(1, 'Informe a data do pagamento.'),
      receipt: z.instanceof(File).optional(),
    })
    .refine((data) => contractType === 'fixed' || data.amount > 0, {
      message: 'O valor é obrigatório para despesas variáveis.',
      path: ['amount'],
    });
};

type FormValues = z.infer<ReturnType<typeof createFormSchema>>;

interface PayRecurringTransactionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payment: { contract: Contract; dueDate: Date; boleto?: ContractBoleto | null } | null;
  expenses?: ExpenseTransaction[];
  optimisticPaidKeys?: Set<string>;
  onPaymentSuccess?: (recurringKey: string) => void;
}

export function PayRecurringTransactionDialog({
  open,
  onOpenChange,
  payment,
  expenses = [],
  optimisticPaidKeys,
  onPaymentSuccess,
}: PayRecurringTransactionDialogProps) {
  const [isUploading, setIsUploading] = useState(false);
  const submittingRef = useRef(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();

  const contractType = payment?.contract.type ?? 'fixed';
  const formSchema = createFormSchema(contractType);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      paymentDateStr: format(new Date(), 'yyyy-MM-dd'),
    },
  });

  useEffect(() => {
    if (payment) {
      const prefilledAmount =
        payment.boleto?.amount !== undefined && payment.boleto?.amount !== null
          ? payment.boleto.amount
          : payment.contract.amount;

      form.reset({
        paymentDateStr: format(new Date(), 'yyyy-MM-dd'),
        amount: prefilledAmount,
        receipt: undefined,
      });
    }
  }, [payment, form]);

  const onSubmit = async (values: FormValues) => {
    if (submittingRef.current) return;
    if (!user || !firestore || !storage || !payment) {
      toast({ variant: 'destructive', title: 'Erro de sistema' });
      return;
    }

    const dueDateIso = format(payment.dueDate, 'yyyy-MM-dd');
    const dueDateBr = format(payment.dueDate, 'dd/MM/yyyy');
    const recurringKey = getRecurringKey(payment.contract.id, payment.dueDate);
    const deterministicId = getRecurringDocId(payment.contract.id, payment.dueDate);
    const paymentDate = parseIsoDateLocal(values.paymentDateStr);

    // Camada 1: Bloqueia duplicidade imediatamente via estado local e lista de despesas
    if (isRecurringCyclePaid(payment.contract, payment.dueDate, expenses, optimisticPaidKeys)) {
      toast({
        variant: 'destructive',
        title: 'Pagamento já registrado',
        description: `O vencimento de ${dueDateBr} para "${payment.contract.name}" já consta como pago. Duplicidade bloqueada.`,
      });
      onOpenChange(false);
      return;
    }

    submittingRef.current = true;
    setIsUploading(true);

    try {
      const expenseDocRef = doc(firestore, 'expenses', deterministicId);

      // Camada 2: Verificação direta no Firestore pelo ID determinístico antes de gravar
      try {
        const existingSnap = await getDoc(expenseDocRef);
        if (existingSnap.exists()) {
          onPaymentSuccess?.(recurringKey);
          toast({
            variant: 'destructive',
            title: 'Pagamento já registrado',
            description: `O vencimento de ${dueDateBr} para "${payment.contract.name}" já está pago no sistema.`,
          });
          onOpenChange(false);
          return;
        }
      } catch {
        // Segue para gravação determinística caso a regra de leitura em doc inexistente restrinja getDoc
      }

      let receiptUrl: string | undefined = undefined;
      if (values.receipt) {
        try {
          const receiptRef = ref(storage, `receipts/${user.uid}/${Date.now()}_${values.receipt.name}`);
          const snapshot = await uploadBytes(receiptRef, values.receipt);
          receiptUrl = await getDownloadURL(snapshot.ref);
        } catch (error) {
          console.error('Erro no upload do comprovante:', error);
          toast({
            variant: 'destructive',
            title: 'Erro no Upload',
            description: 'Não foi possível enviar o comprovante. A transação não foi salva.',
          });
          return;
        }
      }

      const boletoDueDateBr = payment.boleto?.dueDate
        ? format(parseFirestoreDate(payment.boleto.dueDate), 'dd/MM/yyyy')
        : null;

      let notesText = `Pagamento recorrente. Vencimento original: ${dueDateBr}`;
      if (boletoDueDateBr && boletoDueDateBr !== dueDateBr) {
        notesText += ` | Vencimento boleto: ${boletoDueDateBr}`;
      }
      if (payment.boleto?.notes) {
        notesText += ` | ${payment.boleto.notes}`;
      }

      const expenseData: Record<string, any> = {
        userId: user.uid,
        createdByName: user.displayName || 'Usuário',
        date: Timestamp.fromDate(paymentDate),
        amount: values.amount,
        description: payment.contract.name,
        type: 'expense' as const,
        costType: payment.contract.type === 'variable' ? 'variable' : 'fixed',
        fullCategoryPath: payment.contract.fullCategoryPath,
        category: payment.contract.fullCategoryPath?.category || 'N/A', // Legacy
        notes: notesText,
        contractId: payment.contract.id,
        recurringDueDate: dueDateIso,
        recurringKey,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      };

      if (receiptUrl) {
        expenseData.receiptUrl = receiptUrl;
      }

      if (payment.boleto) {
        expenseData.boletoId = payment.boleto.id;
        if (payment.boleto.boletoUrl) {
          expenseData.boletoUrl = payment.boleto.boletoUrl;
        }
      }

      // Camada 3: Gravação com ID determinístico (rec_<contractId>_<yyyy-MM-dd>) impede documentos duplicados mesmo em cliques simultâneos
      await setDoc(expenseDocRef, expenseData);

      // Atualiza status do boleto vinculado para 'paid'
      if (payment.boleto) {
        try {
          const boletoRef = doc(firestore, 'contractBoletos', payment.boleto.id);
          await setDoc(
            boletoRef,
            {
              status: 'paid',
              expenseId: deterministicId,
              paidAt: Timestamp.fromDate(paymentDate),
              amount: values.amount,
              updatedAt: serverTimestamp(),
              updatedBy: user.uid,
            },
            { merge: true }
          );
        } catch (boletoErr) {
          console.warn('Despesa salva, mas não foi possível atualizar o status do boleto:', boletoErr);
        }
      }

      // Remove imediatamente da lista de pendências na UI
      onPaymentSuccess?.(recurringKey);

      toast({
        title: 'Pagamento Registrado!',
        description: `O pagamento de "${payment.contract.name}" (vencimento ${boletoDueDateBr || dueDateBr}) foi registrado e removido das pendências.`,
      });

      onOpenChange(false);
    } catch (error) {
      console.error('Erro ao registrar pagamento recorrente:', error);
      toast({
        variant: 'destructive',
        title: 'Erro ao registrar pagamento',
        description: 'Não foi possível concluir o pagamento. Tente novamente.',
      });
    } finally {
      submittingRef.current = false;
      setIsUploading(false);
    }
  };

  if (!payment) return null;

  const effectiveDueDate = payment.boleto?.dueDate
    ? parseFirestoreDate(payment.boleto.dueDate)
    : payment.dueDate;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-headline">Registrar Pagamento de Contrato</DialogTitle>
          <DialogDescription>
            Confirme os detalhes do pagamento para{' '}
            <span className="font-semibold">{payment.contract.name}</span>. Vencimento em{' '}
            {format(effectiveDueDate, "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}.
          </DialogDescription>
        </DialogHeader>

        {payment.boleto && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50/70 dark:border-blue-800 dark:bg-blue-950/40 px-3 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <div className="min-w-0">
                <p className="font-medium text-blue-900 dark:text-blue-200">
                  Boleto vinculado ({formatCurrencyBRL(payment.boleto.amount)})
                </p>
                <p className="text-blue-700/80 dark:text-blue-300/80 truncate">
                  O boleto será marcado como pago e ficará salvo na despesa.
                </p>
              </div>
            </div>
            {payment.boleto.boletoUrl && (
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs shrink-0" asChild>
                <a href={payment.boleto.boletoUrl} target="_blank" rel="noopener noreferrer">
                  Ver <ExternalLink className="ml-1 h-3 w-3" />
                </a>
              </Button>
            )}
          </div>
        )}

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="amount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Valor do Pagamento (R$)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="1500,00"
                        {...field}
                        disabled={isUploading}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="paymentDateStr"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Data do Pagamento</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} disabled={isUploading} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="receipt"
              render={({ field: { onChange, value, ...rest } }) => (
                <FormItem>
                  <FormLabel>Comprovante de Pagamento (Opcional)</FormLabel>
                  <FormControl>
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="receipt-upload"
                        className="flex-1 cursor-pointer items-center gap-2 rounded-md border border-input bg-background p-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                      >
                        <UploadCloud className="mr-2 inline h-4 w-4" />
                        {value?.name || 'Selecionar comprovante'}
                      </label>
                      <Input
                        id="receipt-upload"
                        type="file"
                        className="sr-only"
                        onChange={(e) => onChange(e.target.files?.[0])}
                        {...rest}
                        disabled={isUploading}
                      />
                    </div>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter className="pt-4">
              <DialogClose asChild>
                <Button type="button" variant="ghost" disabled={isUploading}>
                  Cancelar
                </Button>
              </DialogClose>
              <Button type="submit" disabled={isUploading}>
                {isUploading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirmar Pagamento
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import {
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useStorage, useUser } from '@/firebase';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import type { Contract, ContractBoleto } from '@/lib/types';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  getRecurringKey,
  parseFirestoreDate,
  parseIsoDateLocal,
} from '@/lib/recurring-utils';

interface AttachBoletoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contract: Contract | null;
  originalDueDate: Date | null;
  existingBoleto?: ContractBoleto | null;
  onSaved?: () => void;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.readAsDataURL(file);
  });
}

export function AttachBoletoDialog({
  open,
  onOpenChange,
  contract,
  originalDueDate,
  existingBoleto,
  onSaved,
}: AttachBoletoDialogProps) {
  const [amount, setAmount] = useState<string>('');
  const [dueDateStr, setDueDateStr] = useState<string>('');
  const [digitableLine, setDigitableLine] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [file, setFile] = useState<File | null>(null);
  const [updateContractDefault, setUpdateContractDefault] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isReadingAI, setIsReadingAI] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();
  const { toast } = useToast();

  useEffect(() => {
    if (!open || !contract || !originalDueDate) return;

    if (existingBoleto) {
      setAmount(
        existingBoleto.amount !== undefined && existingBoleto.amount !== null
          ? String(existingBoleto.amount)
          : ''
      );
      const effectiveDue = parseFirestoreDate(existingBoleto.dueDate);
      setDueDateStr(
        effectiveDue.getTime() > 0
          ? format(effectiveDue, 'yyyy-MM-dd')
          : format(originalDueDate, 'yyyy-MM-dd')
      );
      setDigitableLine(existingBoleto.digitableLine || '');
      setNotes(existingBoleto.notes || '');
    } else {
      setAmount(
        contract.amount !== undefined && contract.amount !== null
          ? String(contract.amount)
          : ''
      );
      setDueDateStr(format(originalDueDate, 'yyyy-MM-dd'));
      setDigitableLine('');
      setNotes('');
    }
    setFile(null);
    setUpdateContractDefault(false);
    setAiMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [open, contract, originalDueDate, existingBoleto]);

  const handleExtractWithAI = async (targetFile: File) => {
    if (!contract) return;
    setIsReadingAI(true);
    setAiMessage(null);

    try {
      const fileBase64 = await fileToBase64(targetFile);
      const response = await fetch('/api/ai/extract-boleto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileBase64,
          mimeType: targetFile.type || 'application/pdf',
          contractName: contract.name,
        }),
      });

      const payload = await response.json();

      if (!payload?.success || !payload?.data) {
        toast({
          title: 'Leitura automática indisponível',
          description:
            payload?.error ||
            'Preencha o valor e a data de vencimento manualmente.',
        });
        return;
      }

      const extracted = payload.data as {
        amount?: number;
        dueDate?: string;
        digitableLine?: string;
        beneficiary?: string;
        notes?: string;
      };

      const filledFields: string[] = [];

      if (typeof extracted.amount === 'number' && extracted.amount > 0) {
        setAmount(extracted.amount.toFixed(2));
        filledFields.push('valor');
      }

      if (extracted.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(extracted.dueDate)) {
        setDueDateStr(extracted.dueDate);
        filledFields.push('vencimento');
      }

      if (extracted.digitableLine && extracted.digitableLine.trim().length > 0) {
        setDigitableLine(extracted.digitableLine.trim());
        filledFields.push('linha digitável');
      }

      if (extracted.notes && !notes.trim()) {
        setNotes(extracted.notes.trim());
      }

      if (filledFields.length > 0) {
        setAiMessage(`Preenchido automaticamente pela IA: ${filledFields.join(', ')}. Confira antes de salvar.`);
        toast({
          title: 'Boleto lido com IA!',
          description: `Campos identificados: ${filledFields.join(', ')}.`,
        });
      } else {
        toast({
          title: 'Nenhum dado extraído',
          description: 'Não foi possível identificar valor ou vencimento no arquivo. Preencha manualmente.',
        });
      }
    } catch (error) {
      console.error('Erro ao ler boleto com IA:', error);
      toast({
        title: 'Não foi possível ler automaticamente',
        description: 'Você pode preencher o valor e o vencimento manualmente.',
      });
    } finally {
      setIsReadingAI(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] || null;
    setFile(selected);
    setAiMessage(null);
    if (selected) {
      const supportedForAI = [
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/jpg',
        'image/webp',
      ].includes(selected.type.toLowerCase());
      if (supportedForAI && selected.size <= 10 * 1024 * 1024) {
        void handleExtractWithAI(selected);
      }
    }
  };

  const handleCopyDigitableLine = async () => {
    if (!digitableLine.trim()) return;
    try {
      await navigator.clipboard.writeText(digitableLine.trim());
      toast({ title: 'Linha digitável copiada!' });
    } catch {
      toast({
        variant: 'destructive',
        title: 'Não foi possível copiar',
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !storage || !user || !contract || !originalDueDate) {
      toast({ variant: 'destructive', title: 'Erro de sistema' });
      return;
    }

    const parsedAmount = Number(String(amount).replace(',', '.'));
    if (!parsedAmount || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      toast({
        variant: 'destructive',
        title: 'Valor inválido',
        description: 'Informe um valor positivo para o boleto.',
      });
      return;
    }

    if (!dueDateStr) {
      toast({
        variant: 'destructive',
        title: 'Vencimento obrigatório',
        description: 'Informe a data de vencimento do boleto.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const originalDueDateIso = format(originalDueDate, 'yyyy-MM-dd');
      const boletoDocId = getRecurringKey(contract.id, originalDueDate);

      let boletoUrl = existingBoleto?.boletoUrl;
      let boletoFileName = existingBoleto?.boletoFileName;

      if (file) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `contract-boletos/${contract.id}/${originalDueDateIso}_${Date.now()}_${safeName}`;
        const storageRef = ref(storage, storagePath);
        const snap = await uploadBytes(storageRef, file);
        boletoUrl = await getDownloadURL(snap.ref);
        boletoFileName = file.name;
      }

      const effectiveDueDate = parseIsoDateLocal(dueDateStr);
      const boletoDocRef = doc(firestore, 'contractBoletos', boletoDocId);

      const boletoPayload: Record<string, any> = {
        contractId: contract.id,
        contractName: contract.name,
        originalDueDate: originalDueDateIso,
        dueDate: Timestamp.fromDate(effectiveDueDate),
        amount: parsedAmount,
        status: existingBoleto?.status || 'pending',
        userId: existingBoleto?.userId || user.uid,
        createdByName: existingBoleto?.createdByName || user.displayName || 'Usuário',
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      };

      if (!existingBoleto) {
        boletoPayload.createdAt = serverTimestamp();
      }
      if (boletoUrl) {
        boletoPayload.boletoUrl = boletoUrl;
      }
      if (boletoFileName) {
        boletoPayload.boletoFileName = boletoFileName;
      }
      if (digitableLine.trim()) {
        boletoPayload.digitableLine = digitableLine.trim();
      } else {
        boletoPayload.digitableLine = '';
      }
      if (notes.trim()) {
        boletoPayload.notes = notes.trim();
      } else {
        boletoPayload.notes = '';
      }

      await setDoc(boletoDocRef, boletoPayload, { merge: true });

      if (updateContractDefault) {
        const contractRef = doc(firestore, 'contracts', contract.id);
        await updateDoc(contractRef, {
          amount: parsedAmount,
          updatedAt: serverTimestamp(),
        });
      }

      toast({
        title: existingBoleto ? 'Boleto atualizado!' : 'Boleto vinculado!',
        description: updateContractDefault
          ? `Parcela de ${format(originalDueDate, 'MMM/yyyy', { locale: ptBR })} e valor padrão do contrato atualizados.`
          : `Valor e vencimento da parcela de ${format(originalDueDate, 'MMM/yyyy', { locale: ptBR })} atualizados conforme o boleto.`,
      });

      onSaved?.();
      onOpenChange(false);
    } catch (error) {
      console.error('Erro ao salvar boleto do contrato:', error);
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar boleto',
        description: 'Não foi possível vincular o boleto. Verifique suas permissões e tente novamente.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteBoleto = async () => {
    if (!firestore || !existingBoleto) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(firestore, 'contractBoletos', existingBoleto.id));
      toast({
        title: 'Boleto removido',
        description: 'A parcela voltou a usar o valor e vencimento padrão do contrato.',
      });
      onSaved?.();
      onOpenChange(false);
    } catch (error) {
      console.error('Erro ao remover boleto:', error);
      toast({
        variant: 'destructive',
        title: 'Erro ao remover boleto',
        description: 'Não foi possível remover o boleto.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  if (!contract || !originalDueDate) return null;

  const refMonthLabel = format(originalDueDate, "MMMM 'de' yyyy", { locale: ptBR });
  const isPaidBoleto = existingBoleto?.status === 'paid';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-headline flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            {existingBoleto ? 'Editar Boleto Vinculado' : 'Vincular Boleto ao Contrato'}
          </DialogTitle>
          <DialogDescription>
            Contrato <span className="font-semibold text-foreground">{contract.name}</span> •
            Competência <span className="capitalize font-medium text-foreground">{refMonthLabel}</span>
            {' '}(previsto para {format(originalDueDate, 'dd/MM/yyyy')}).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4">
          {/* Upload do arquivo + Leitura automática por IA */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="boleto-file-upload">Arquivo do Boleto (PDF ou Imagem)</Label>
              <Badge variant="secondary" className="text-[11px] gap-1">
                <Sparkles className="h-3 w-3 text-primary" />
                Leitura automática IA
              </Badge>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="boleto-file-upload"
                className="flex flex-1 cursor-pointer items-center gap-2 rounded-md border border-dashed border-input bg-muted/30 p-3 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                <UploadCloud className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate">
                  {file?.name ||
                    existingBoleto?.boletoFileName ||
                    'Clique para selecionar PDF ou foto do boleto'}
                </span>
              </label>
              <Input
                ref={fileInputRef}
                id="boleto-file-upload"
                type="file"
                accept=".pdf,image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={handleFileChange}
                disabled={isSaving || isReadingAI}
              />
              {file && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleExtractWithAI(file)}
                  disabled={isReadingAI || isSaving}
                  title="Ler novamente com IA"
                >
                  {isReadingAI ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                </Button>
              )}
            </div>

            {isReadingAI && (
              <div className="flex items-center gap-2 rounded-md bg-primary/10 px-3 py-2 text-xs text-primary">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Lendo valor, vencimento e código de barras do boleto com IA...</span>
              </div>
            )}

            {aiMessage && !isReadingAI && (
              <div className="flex items-center gap-2 rounded-md bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>{aiMessage}</span>
              </div>
            )}

            {existingBoleto?.boletoUrl && !file && (
              <div className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2 text-xs">
                <span className="text-muted-foreground truncate">
                  Arquivo atual: <strong className="text-foreground">{existingBoleto.boletoFileName || 'Boleto anexado'}</strong>
                </span>
                <Button variant="link" size="sm" className="h-auto p-0 text-xs" asChild>
                  <a href={existingBoleto.boletoUrl} target="_blank" rel="noopener noreferrer">
                    Abrir arquivo <ExternalLink className="ml-1 h-3 w-3" />
                  </a>
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="boleto-amount">Valor do Boleto (R$)</Label>
              <Input
                id="boleto-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0,00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={isSaving}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="boleto-due-date">Data de Vencimento</Label>
              <Input
                id="boleto-due-date"
                type="date"
                value={dueDateStr}
                onChange={(e) => setDueDateStr(e.target.value)}
                disabled={isSaving}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="boleto-digitable-line">Linha Digitável / Código de Barras (Opcional)</Label>
            <div className="flex items-center gap-2">
              <Input
                id="boleto-digitable-line"
                placeholder="Ex: 34191.79001 01043.510047 91020.150008 ..."
                value={digitableLine}
                onChange={(e) => setDigitableLine(e.target.value)}
                disabled={isSaving}
                className="font-mono text-xs"
              />
              {digitableLine.trim() && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={handleCopyDigitableLine}
                  title="Copiar linha digitável"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="boleto-notes">Observações (Opcional)</Label>
            <Textarea
              id="boleto-notes"
              placeholder="Ex: Reajuste anual, desconto para pagamento em dia..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isSaving}
              rows={2}
            />
          </div>

          {contract.type === 'fixed' && (
            <div className="flex items-start space-x-2 rounded-md border bg-muted/30 p-3">
              <Checkbox
                id="update-contract-default"
                checked={updateContractDefault}
                onCheckedChange={(checked) => setUpdateContractDefault(checked === true)}
                disabled={isSaving}
              />
              <div className="grid gap-1 leading-none">
                <Label
                  htmlFor="update-contract-default"
                  className="text-sm font-medium cursor-pointer"
                >
                  Atualizar também o valor padrão do contrato
                </Label>
                <p className="text-xs text-muted-foreground">
                  Marque apenas em caso de reajuste fixo. Desmarcado, altera somente esta parcela mensal.
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-2">
            <div>
              {existingBoleto && !isPaidBoleto && (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={handleDeleteBoleto}
                  disabled={isSaving || isDeleting}
                >
                  {isDeleting ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="mr-2 h-4 w-4" />
                  )}
                  Remover Boleto
                </Button>
              )}
            </div>
            <div className="flex items-center justify-end gap-2">
              <DialogClose asChild>
                <Button type="button" variant="ghost" disabled={isSaving || isDeleting}>
                  Cancelar
                </Button>
              </DialogClose>
              <Button type="submit" disabled={isSaving || isDeleting || isReadingAI}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {existingBoleto ? 'Salvar Alterações' : 'Vincular Boleto'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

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
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Loader2, PlusCircle } from 'lucide-react';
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
import type {
  PayoutCalculationType,
  PayoutRole,
  Professional,
  ProfessionalPayout,
  ProfessionalPayoutConfig,
} from '@/lib/types';
import { format } from 'date-fns';
import {
  calculatePayoutAmount,
  resolvePayoutRule,
} from '@/lib/payout-utils';
import {
  formatCurrencyBRL,
  parseFirestoreDate,
  parseIsoDateLocal,
} from '@/lib/recurring-utils';

interface ManualPayoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  professionals: Professional[];
  configsMap: Map<string, ProfessionalPayoutConfig>;
  defaultProfessionalId?: string;
  editingPayout?: ProfessionalPayout | null;
}

export function ManualPayoutDialog({
  open,
  onOpenChange,
  professionals,
  configsMap,
  defaultProfessionalId,
  editingPayout,
}: ManualPayoutDialogProps) {
  const [professionalId, setProfessionalId] = useState('');
  const [role, setRole] = useState<PayoutRole>('execution');
  const [patientName, setPatientName] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [serviceDateStr, setServiceDateStr] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [serviceAmount, setServiceAmount] = useState('');
  const [calculationType, setCalculationType] = useState<PayoutCalculationType>('percentage');
  const [calculationRate, setCalculationRate] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  useEffect(() => {
    if (!open) return;

    if (editingPayout) {
      setProfessionalId(editingPayout.professionalId);
      setRole(editingPayout.role);
      setPatientName(editingPayout.patientName || '');
      setServiceName(editingPayout.serviceName || '');
      const d = parseFirestoreDate(editingPayout.serviceDate);
      setServiceDateStr(d.getTime() > 0 ? format(d, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'));
      setServiceAmount(String(editingPayout.serviceAmount ?? 0));
      setCalculationType(editingPayout.calculationType || 'fixed');
      setCalculationRate(String(editingPayout.calculationRate ?? 0));
      setPayoutAmount(String(editingPayout.payoutAmount ?? 0));
      setNotes(editingPayout.notes || '');
    } else {
      const initialProfId = defaultProfessionalId || professionals[0]?.id || '';
      setProfessionalId(initialProfId);
      setRole('execution');
      setPatientName('');
      setServiceName('');
      setServiceDateStr(format(new Date(), 'yyyy-MM-dd'));
      setServiceAmount('');
      const cfg = initialProfId ? configsMap.get(initialProfId) : undefined;
      const rule = resolvePayoutRule(cfg, '', 'execution');
      setCalculationType(rule.type);
      setCalculationRate(String(rule.rate));
      setPayoutAmount(rule.type === 'fixed' ? String(rule.rate) : '0');
      setNotes('');
    }
  }, [open, editingPayout, defaultProfessionalId, professionals, configsMap]);

  const applyConfiguredRule = (profId: string, nextRole: PayoutRole, nextServiceName: string, nextServiceAmt: string) => {
    const cfg = configsMap.get(profId);
    const rule = resolvePayoutRule(cfg, nextServiceName, nextRole);
    setCalculationType(rule.type);
    setCalculationRate(String(rule.rate));
    const parsedService = parseFloat(nextServiceAmt.replace(',', '.')) || 0;
    const calc = calculatePayoutAmount(parsedService, rule.type, rule.rate);
    setPayoutAmount(calc.toFixed(2));
  };

  const recalcPayout = (nextServiceAmt: string, nextType: PayoutCalculationType, nextRate: string) => {
    const parsedService = parseFloat(nextServiceAmt.replace(',', '.')) || 0;
    const parsedRate = parseFloat(nextRate.replace(',', '.')) || 0;
    const calc = calculatePayoutAmount(parsedService, nextType, parsedRate);
    setPayoutAmount(calc.toFixed(2));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !user) return;

    if (!professionalId) {
      toast({ variant: 'destructive', title: 'Selecione um profissional' });
      return;
    }
    if (!serviceName.trim()) {
      toast({ variant: 'destructive', title: 'Informe o serviço realizado' });
      return;
    }

    const parsedServiceAmt = Math.max(0, parseFloat(serviceAmount.replace(',', '.')) || 0);
    const parsedRate = Math.max(0, parseFloat(calculationRate.replace(',', '.')) || 0);
    const parsedPayout = Math.max(0, parseFloat(payoutAmount.replace(',', '.')) || 0);

    const prof = professionals.find((p) => p.id === professionalId);
    const cfg = configsMap.get(professionalId);
    const linkedUserId = cfg?.linkedUserId || prof?.userId || '';
    const linkedUserEmail = (cfg?.linkedUserEmail || prof?.email || '').trim().toLowerCase();

    setIsSaving(true);
    try {
      const payload: Record<string, any> = {
        professionalId,
        professionalName: prof?.fullName || editingPayout?.professionalName || 'Profissional',
        linkedUserId,
        linkedUserEmail,
        patientName: patientName.trim() || 'Não informado',
        serviceName: serviceName.trim(),
        serviceDate: Timestamp.fromDate(parseIsoDateLocal(serviceDateStr)),
        role,
        serviceAmount: parsedServiceAmt,
        calculationType,
        calculationRate: parsedRate,
        payoutAmount: parsedPayout,
        status: editingPayout?.status || 'pending',
        notes: notes.trim(),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      };

      if (editingPayout) {
        await setDoc(doc(firestore, 'professionalPayouts', editingPayout.id), payload, {
          merge: true,
        });
        toast({
          title: 'Repasse Atualizado!',
          description: `Lançamento de ${formatCurrencyBRL(parsedPayout)} atualizado.`,
        });
      } else {
        payload.manual = true;
        payload.createdAt = serverTimestamp();
        payload.createdBy = user.uid;
        payload.createdByName = user.displayName || 'Usuário';
        await addDoc(collection(firestore, 'professionalPayouts'), payload);
        toast({
          title: 'Repasse Lançado!',
          description: `Repasse de ${formatCurrencyBRL(parsedPayout)} adicionado ao extrato do profissional.`,
        });
      }

      onOpenChange(false);
    } catch (error) {
      console.error('Erro ao salvar repasse:', error);
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar repasse',
        description: 'Não foi possível gravar o lançamento. Tente novamente.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-headline flex items-center gap-2">
            <PlusCircle className="h-5 w-5 text-primary" />
            {editingPayout ? 'Editar Repasse / Comissão' : 'Lançar Repasse Manual'}
          </DialogTitle>
          <DialogDescription>
            {editingPayout
              ? 'Ajuste o valor do serviço, a regra ou o valor final do repasse pendente.'
              : 'Registre um serviço realizado ou comissão de venda diretamente no extrato do profissional.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Profissional</Label>
              <Select
                value={professionalId}
                onValueChange={(val) => {
                  setProfessionalId(val);
                  if (!editingPayout) {
                    applyConfiguredRule(val, role, serviceName, serviceAmount);
                  }
                }}
                disabled={Boolean(editingPayout)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  {professionals.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Origem</Label>
              <Select
                value={role}
                onValueChange={(val: PayoutRole) => {
                  setRole(val);
                  if (!editingPayout) {
                    applyConfiguredRule(professionalId, val, serviceName, serviceAmount);
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="execution">Atendimento Realizado</SelectItem>
                  <SelectItem value="sale">Comissão por Venda</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Serviço / Procedimento</Label>
              <Input
                placeholder="Ex: Sessão de Massoterapia"
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Paciente (Opcional)</Label>
              <Input
                placeholder="Nome do paciente"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Data do Serviço</Label>
              <Input
                type="date"
                value={serviceDateStr}
                onChange={(e) => setServiceDateStr(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Valor do Serviço Cobrado (R$)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={serviceAmount}
                onChange={(e) => {
                  setServiceAmount(e.target.value);
                  recalcPayout(e.target.value, calculationType, calculationRate);
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border bg-muted/20 p-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Tipo de Cálculo</Label>
              <Select
                value={calculationType}
                onValueChange={(v: PayoutCalculationType) => {
                  setCalculationType(v);
                  recalcPayout(serviceAmount, v, calculationRate);
                }}
              >
                <SelectTrigger className="bg-background h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percentage">Percentual (%)</SelectItem>
                  <SelectItem value="fixed">Valor Fixo (R$)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">
                {calculationType === 'percentage' ? 'Taxa (%)' : 'Fixo (R$)'}
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={calculationRate}
                onChange={(e) => {
                  setCalculationRate(e.target.value);
                  recalcPayout(serviceAmount, calculationType, e.target.value);
                }}
                className="bg-background h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-primary">Valor do Repasse (R$)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                className="bg-background h-9 font-mono font-bold"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Observações (Opcional)</Label>
            <Textarea
              rows={2}
              placeholder="Detalhes adicionais..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost" disabled={isSaving}>
                Cancelar
              </Button>
            </DialogClose>
            <Button type="submit" disabled={isSaving}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editingPayout ? 'Salvar Alterações' : 'Lançar Repasse'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

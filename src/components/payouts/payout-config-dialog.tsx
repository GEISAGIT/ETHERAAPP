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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Loader2, Plus, Settings2, Trash2 } from 'lucide-react';
import { useFirestore, useUser } from '@/firebase';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type {
  PayoutCalculationType,
  PayoutRole,
  PayoutServiceRule,
  Professional,
  ProfessionalPayoutConfig,
  UserProfile,
} from '@/lib/types';
import { formatRuleLabel } from '@/lib/payout-utils';

interface PayoutConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  professional: Professional | null;
  existingConfig?: ProfessionalPayoutConfig | null;
  users: UserProfile[];
  onSaved?: () => void;
}

export function PayoutConfigDialog({
  open,
  onOpenChange,
  professional,
  existingConfig,
  users,
  onSaved,
}: PayoutConfigDialogProps) {
  const [linkedUserId, setLinkedUserId] = useState<string>('none');
  const [pixKey, setPixKey] = useState<string>('');
  const [executionEnabled, setExecutionEnabled] = useState<boolean>(true);
  const [executionType, setExecutionType] = useState<PayoutCalculationType>('percentage');
  const [executionValue, setExecutionValue] = useState<string>('50');

  const [saleEnabled, setSaleEnabled] = useState<boolean>(false);
  const [saleType, setSaleType] = useState<PayoutCalculationType>('percentage');
  const [saleValue, setSaleValue] = useState<string>('10');

  const [serviceRules, setServiceRules] = useState<PayoutServiceRule[]>([]);
  const [newRuleService, setNewRuleService] = useState('');
  const [newRuleRole, setNewRuleRole] = useState<PayoutRole>('execution');
  const [newRuleType, setNewRuleType] = useState<PayoutCalculationType>('fixed');
  const [newRuleValue, setNewRuleValue] = useState('');

  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  useEffect(() => {
    if (!open || !professional) return;

    if (existingConfig) {
      setLinkedUserId(existingConfig.linkedUserId || professional.userId || 'none');
      setPixKey(existingConfig.pixKey || '');
      setExecutionEnabled(existingConfig.executionEnabled ?? true);
      setExecutionType(existingConfig.executionType || 'percentage');
      setExecutionValue(String(existingConfig.executionValue ?? 0));
      setSaleEnabled(existingConfig.saleEnabled ?? false);
      setSaleType(existingConfig.saleType || 'percentage');
      setSaleValue(String(existingConfig.saleValue ?? 0));
      setServiceRules(existingConfig.serviceRules || []);
      setNotes(existingConfig.notes || '');
    } else {
      // Tenta pré-vincular automaticamente por e-mail se existir usuário com mesmo email
      const matchedUser = professional.email
        ? users.find(
            (u) => u.email?.toLowerCase() === professional.email?.trim().toLowerCase()
          )
        : undefined;

      setLinkedUserId(professional.userId || matchedUser?.uid || matchedUser?.id || 'none');
      setPixKey('');
      setExecutionEnabled(true);
      setExecutionType('percentage');
      setExecutionValue('50');
      setSaleEnabled(false);
      setSaleType('percentage');
      setSaleValue('10');
      setServiceRules([]);
      setNotes('');
    }
    setNewRuleService('');
    setNewRuleRole('execution');
    setNewRuleType('fixed');
    setNewRuleValue('');
  }, [open, professional, existingConfig, users]);

  const handleAddServiceRule = () => {
    const trimmed = newRuleService.trim();
    const parsed = parseFloat(newRuleValue.replace(',', '.'));
    if (!trimmed) {
      toast({
        variant: 'destructive',
        title: 'Informe o nome do serviço',
      });
      return;
    }
    if (Number.isNaN(parsed) || parsed < 0) {
      toast({
        variant: 'destructive',
        title: 'Valor inválido',
        description: 'Informe um valor válido para a regra.',
      });
      return;
    }

    const rule: PayoutServiceRule = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      serviceName: trimmed,
      role: newRuleRole,
      type: newRuleType,
      value: parsed,
    };

    setServiceRules((prev) => [...prev, rule]);
    setNewRuleService('');
    setNewRuleValue('');
  };

  const handleRemoveServiceRule = (ruleId: string) => {
    setServiceRules((prev) => prev.filter((r) => r.id !== ruleId));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !user || !professional) return;

    const execVal = parseFloat(executionValue.replace(',', '.')) || 0;
    const saleVal = parseFloat(saleValue.replace(',', '.')) || 0;

    if (execVal < 0 || saleVal < 0) {
      toast({
        variant: 'destructive',
        title: 'Valores inválidos',
        description: 'Os valores de repasse não podem ser negativos.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const selectedUser =
        linkedUserId && linkedUserId !== 'none'
          ? users.find((u) => (u.uid || u.id) === linkedUserId)
          : undefined;

      const configRef = doc(firestore, 'professionalPayoutConfigs', professional.id);

      const payload: Record<string, any> = {
        professionalId: professional.id,
        professionalName: professional.fullName,
        linkedUserId: selectedUser ? selectedUser.uid || selectedUser.id : '',
        linkedUserEmail: (selectedUser?.email || professional.email || '').trim().toLowerCase(),
        pixKey: pixKey.trim(),
        executionEnabled,
        executionType,
        executionValue: execVal,
        saleEnabled,
        saleType,
        saleValue: saleVal,
        serviceRules,
        notes: notes.trim(),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      };

      if (!existingConfig) {
        payload.createdAt = serverTimestamp();
      }

      await setDoc(configRef, payload, { merge: true });

      toast({
        title: 'Configuração de Repasse Salva!',
        description: `Regras de pagamento de ${professional.fullName} atualizadas com sucesso.`,
      });

      onSaved?.();
      onOpenChange(false);
    } catch (error) {
      console.error('Erro ao salvar configuração de repasse:', error);
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar configuração',
        description: 'Verifique suas permissões e tente novamente.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (!professional) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-headline flex items-center gap-2">
            <Settings2 className="h-5 w-5 text-primary" />
            Configurador de Repasse — {professional.fullName}
          </DialogTitle>
          <DialogDescription>
            Defina como este profissional recebe por atendimentos realizados e por vendas fechadas
            (percentual ou valor fixo).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-5">
          {/* Vínculo de Usuário e Chave PIX */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border bg-muted/20 p-3.5">
            <div className="space-y-1.5">
              <Label>Conta de Usuário Vinculada (Extrato Individual)</Label>
              <Select value={linkedUserId} onValueChange={setLinkedUserId}>
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="Selecione um usuário..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum usuário vinculado</SelectItem>
                  {users.map((u) => {
                    const uid = u.uid || u.id || '';
                    return (
                      <SelectItem key={uid} value={uid}>
                        {u.displayName || u.email} ({u.email})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Permite que o profissional acesse somente o seu extrato em &ldquo;Meus Repasses&rdquo;.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label>Chave PIX / Dados Bancários (Opcional)</Label>
              <Input
                placeholder="CPF, E-mail, Telefone ou Chave Aleatória"
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                className="bg-background"
              />
              <p className="text-[11px] text-muted-foreground">
                Exibida ao financeiro na hora de realizar o pagamento do repasse.
              </p>
            </div>
          </div>

          {/* Cenário 2: Atendimento / Execução */}
          <div className="rounded-lg border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold">Repasse por Atendimento Realizado</h4>
                <p className="text-xs text-muted-foreground">
                  Aplicado quando este profissional realiza o atendimento (médico, massoterapeuta, etc.).
                </p>
              </div>
              <Switch checked={executionEnabled} onCheckedChange={setExecutionEnabled} />
            </div>

            {executionEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t">
                <div className="space-y-1.5">
                  <Label>Tipo de Cálculo</Label>
                  <Select
                    value={executionType}
                    onValueChange={(v: PayoutCalculationType) => setExecutionType(v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Percentual (%) sobre o serviço</SelectItem>
                      <SelectItem value="fixed">Valor Fixo (R$) por atendimento</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>
                    {executionType === 'percentage' ? 'Percentual (%)' : 'Valor Fixo (R$)'}
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={executionType === 'percentage' ? 'Ex: 50' : 'Ex: 120.00'}
                    value={executionValue}
                    onChange={(e) => setExecutionValue(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Cenário 1: Comissão por Venda */}
          <div className="rounded-lg border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold">Comissão por Venda Fechada (Opcional)</h4>
                <p className="text-xs text-muted-foreground">
                  Aplicada quando este profissional for vinculado como vendedor no agendamento realizado.
                </p>
              </div>
              <Switch checked={saleEnabled} onCheckedChange={setSaleEnabled} />
            </div>

            {saleEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t">
                <div className="space-y-1.5">
                  <Label>Tipo de Comissão</Label>
                  <Select
                    value={saleType}
                    onValueChange={(v: PayoutCalculationType) => setSaleType(v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Percentual (%) sobre a venda</SelectItem>
                      <SelectItem value="fixed">Valor Fixo (R$) por venda</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>
                    {saleType === 'percentage' ? 'Percentual (%)' : 'Valor Fixo (R$)'}
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={saleType === 'percentage' ? 'Ex: 10' : 'Ex: 30.00'}
                    value={saleValue}
                    onChange={(e) => setSaleValue(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Regras Específicas por Serviço */}
          <div className="rounded-lg border p-4 space-y-3">
            <div>
              <h4 className="text-sm font-semibold">Regras Específicas por Serviço (Opcional)</h4>
              <p className="text-xs text-muted-foreground">
                Sobrescreve a regra padrão quando o nome do serviço no agendamento corresponder (ex:
                &ldquo;Massagem Relaxante&rdquo;, &ldquo;Consulta Retorno&rdquo;).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-4 space-y-1">
                <Label className="text-xs">Serviço</Label>
                <Input
                  placeholder="Ex: Massagem Relaxante"
                  value={newRuleService}
                  onChange={(e) => setNewRuleService(e.target.value)}
                  className="h-9"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <Label className="text-xs">Origem</Label>
                <Select value={newRuleRole} onValueChange={(v: PayoutRole) => setNewRuleRole(v)}>
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="execution">Atendimento</SelectItem>
                    <SelectItem value="sale">Venda</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs">Tipo</Label>
                <Select
                  value={newRuleType}
                  onValueChange={(v: PayoutCalculationType) => setNewRuleType(v)}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">%</SelectItem>
                    <SelectItem value="fixed">R$ Fixo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs">Valor</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  value={newRuleValue}
                  onChange={(e) => setNewRuleValue(e.target.value)}
                  className="h-9"
                />
              </div>
              <div className="sm:col-span-1">
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  onClick={handleAddServiceRule}
                  className="h-9 w-full"
                  title="Adicionar regra"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {serviceRules.length > 0 && (
              <div className="space-y-1.5 pt-2">
                {serviceRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{rule.serviceName}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {rule.role === 'execution' ? 'Atendimento' : 'Venda'}
                      </Badge>
                      <Badge variant="secondary" className="font-mono text-[11px]">
                        {formatRuleLabel(rule.type, rule.value)}
                      </Badge>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive"
                      onClick={() => handleRemoveServiceRule(rule.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Observações do Acordo (Opcional)</Label>
            <Textarea
              rows={2}
              placeholder="Ex: Repasse fechado todo dia 05 do mês seguinte..."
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
              Salvar Configuração
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

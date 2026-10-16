import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Loader2, Calendar } from 'lucide-react';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { doc, updateDoc, serverTimestamp, query, collection, orderBy } from 'firebase/firestore';
import type { Professional, Specialty } from '@/lib/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { ScrollArea } from '@/components/ui/scroll-area';

const availabilityDaySchema = z.object({
  active: z.boolean(),
  start: z.string().min(5, 'Obrigatório'),
  end: z.string().min(5, 'Obrigatório'),
  interval: z.coerce.number().min(5, 'Mínimo 5 min'),
});

const UF_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
  'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
];

const COUNCIL_TYPES = [
  { value: 'CRM', label: 'CRM - Conselho Regional de Medicina' },
  { value: 'CRO', label: 'CRO - Conselho Regional de Odontologia' },
  { value: 'CRP', label: 'CRP - Conselho Regional de Psicologia' },
  { value: 'COREN', label: 'COREN - Conselho Regional de Enfermagem' },
  { value: 'CREFITO', label: 'CREFITO - Fisioterapia e Terapia Ocupacional' },
  { value: 'CRN', label: 'CRN - Conselho Regional de Nutricionistas' },
  { value: 'CRF', label: 'CRF - Conselho Regional de Farmácia' },
  { value: 'CRESS', label: 'CRESS - Serviço Social' },
  { value: 'CRFa', label: 'CRFa - Fonoaudiologia' },
  { value: 'RMS', label: 'RMS - Registro Ministério da Saúde' },
  { value: 'OUTRO', label: 'Outro Conselho' },
];

const formSchema = z.object({
  fullName: z.string().min(3, 'O nome deve ter pelo menos 3 caracteres.'),
  cpf: z.string().optional(),
  email: z.string().email('Email inválido.').optional().or(z.literal('')),
  phone: z.string().optional(),
  crm: z.string().optional(),
  council: z.string().optional(),
  councilNumber: z.string().optional(),
  councilState: z.string().optional(),
  rqe: z.string().optional(),
  specialty: z.string().optional(),
  status: z.enum(['active', 'inactive'] as const),
  availability: z.record(z.string(), availabilityDaySchema),
});

type FormValues = z.infer<typeof formSchema>;

interface EditProfessionalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  professional: Professional | null;
  onSuccess?: () => void;
}

const defaultAvailability = {
  '0': { active: false, start: '08:00', end: '18:00', interval: 30 },
  '1': { active: true, start: '08:00', end: '18:00', interval: 30 },
  '2': { active: true, start: '08:00', end: '18:00', interval: 30 },
  '3': { active: true, start: '08:00', end: '18:00', interval: 30 },
  '4': { active: true, start: '08:00', end: '18:00', interval: 30 },
  '5': { active: true, start: '08:00', end: '18:00', interval: 30 },
  '6': { active: false, start: '08:00', end: '18:00', interval: 30 },
};

const DAYS_OF_WEEK = [
  { id: '0', name: 'Domingo' },
  { id: '1', name: 'Segunda-feira' },
  { id: '2', name: 'Terça-feira' },
  { id: '3', name: 'Quarta-feira' },
  { id: '4', name: 'Quinta-feira' },
  { id: '5', name: 'Sexta-feira' },
  { id: '6', name: 'Sábado' },
];

export function EditProfessionalDialog({ open, onOpenChange, professional, onSuccess }: EditProfessionalDialogProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('basic');

  const { data: specialties } = useCollection<Specialty>(
    useMemoFirebase(() => {
      if (!firestore) return null;
      return query(collection(firestore, 'specialties'), orderBy('name', 'asc'));
    }, [firestore])
  );

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      fullName: '',
      cpf: '',
      email: '',
      phone: '',
      crm: '',
      council: 'CRM',
      councilNumber: '',
      councilState: '',
      rqe: '',
      specialty: '',
      status: 'active',
      availability: defaultAvailability,
    },
  });

  useEffect(() => {
    if (open && professional) {
      form.reset({
        fullName: professional.fullName || '',
        cpf: professional.cpf || '',
        email: professional.email || '',
        phone: professional.phone || '',
        crm: professional.crm || '',
        council: professional.council || 'CRM',
        councilNumber: professional.councilNumber || '',
        councilState: professional.councilState || '',
        rqe: professional.rqe || '',
        specialty: professional.specialty || '',
        status: professional.status || 'active',
        availability: professional.availability || defaultAvailability,
      });
      setActiveTab('basic');
    } else if (!open) {
      form.reset();
    }
  }, [open, professional, form]);

  const onSubmit = async (values: FormValues) => {
    if (!firestore || !professional) return;
    setLoading(true);

    try {
      const docRef = doc(firestore, 'professionals', professional.id);

      const councilStr = values.council || 'CRM';
      const numStr = values.councilNumber?.trim() || values.crm?.trim() || '';
      const stateStr = values.councilState?.trim() || '';
      const formattedCrm = numStr ? `${councilStr}-${stateStr} ${numStr}`.trim() : (values.crm?.trim() || null);

      const updateValues = {
        fullName: values.fullName.trim(),
        cpf: values.cpf?.trim() || null,
        email: values.email?.trim() || null,
        phone: values.phone?.trim() || null,
        council: councilStr,
        councilNumber: numStr || null,
        councilState: stateStr || null,
        rqe: values.rqe?.trim() || null,
        crm: formattedCrm,
        specialty: values.specialty?.trim() || null,
        status: values.status,
        availability: values.availability,
        updatedAt: serverTimestamp(),
      };

      await updateDoc(docRef, updateValues);

      toast({
        title: 'Sucesso',
        description: 'Profissional atualizado com sucesso!',
      });

      if (onSuccess) onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      console.error('Error updating professional: ', error);
      toast({
        variant: 'destructive',
        title: 'Erro',
        description: 'Erro ao atualizar profissional. Tente novamente.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[650px]">
        <DialogHeader>
          <DialogTitle>Editar Médico/Profissional</DialogTitle>
          <DialogDescription>
            Atualize as informações cadastrais e escala de horários do profissional de saúde.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <TabsList className="grid w-full grid-cols-2 mb-4">
                <TabsTrigger value="basic">Dados Cadastrais</TabsTrigger>
                <TabsTrigger value="schedule">Dias de Atendimento</TabsTrigger>
              </TabsList>

              <TabsContent value="basic" className="space-y-4 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <FormField
                      control={form.control}
                      name="fullName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Nome Completo *</FormLabel>
                          <FormControl>
                            <Input placeholder="Dr. Fulano de Tal" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={form.control}
                    name="cpf"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>CPF</FormLabel>
                        <FormControl>
                          <Input placeholder="000.000.000-00" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Conselho Profissional, Número do Registro e UF */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FormField
                    control={form.control}
                    name="council"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Conselho</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || 'CRM'}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Conselho" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {COUNCIL_TYPES.map((c) => (
                              <SelectItem key={c.value} value={c.value}>
                                {c.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="councilNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Nº do Registro</FormLabel>
                        <FormControl>
                          <Input placeholder="Ex: 123456" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="councilState"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Estado (UF)</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || undefined}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="UF" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {UF_STATES.map((uf) => (
                              <SelectItem key={uf} value={uf}>
                                {uf}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* RQE e Especialidade */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="rqe"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>RQE (Registro de Qualificação de Especialidade)</FormLabel>
                        <FormControl>
                          <Input placeholder="Ex: 98765 (Opcional)" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="specialty"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Especialidade</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || undefined}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Selecione..." />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {specialties && specialties.length > 0 ? (
                              specialties.map((spec) => (
                                <SelectItem key={spec.id} value={spec.name}>
                                  {spec.name}
                                </SelectItem>
                              ))
                            ) : (
                              <SelectItem value="_empty" disabled>
                                Nenhuma especialidade cadastrada
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>E-mail</FormLabel>
                        <FormControl>
                          <Input type="email" placeholder="medico@exemplo.com" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Telefone / WhatsApp</FormLabel>
                        <FormControl>
                          <Input placeholder="(11) 99999-9999" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Status de Atividade</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Selecione o status" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="active">Ativo (Pode receber agendamentos)</SelectItem>
                          <SelectItem value="inactive">Inativo (Não listado na agenda)</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>

              <TabsContent value="schedule" className="pt-1">
                <ScrollArea className="h-[320px] pr-2">
                  <div className="space-y-3">
                    {DAYS_OF_WEEK.map((day) => {
                      const isActive = form.watch(`availability.${day.id}.active`);
                      return (
                        <div key={day.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 rounded-lg border bg-muted/40 transition-colors duration-200">
                          <div className="flex items-center gap-3">
                            <FormField
                              control={form.control}
                              name={`availability.${day.id}.active`}
                              render={({ field }) => (
                                <FormItem className="flex items-center space-y-0 gap-2">
                                  <FormControl>
                                    <Switch
                                      checked={field.value}
                                      onCheckedChange={field.onChange}
                                    />
                                  </FormControl>
                                  <span className="font-semibold text-sm w-28 text-foreground">{day.name}</span>
                                </FormItem>
                              )}
                            />
                          </div>

                          {isActive ? (
                            <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap justify-end">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs text-muted-foreground font-medium">Início</span>
                                <FormField
                                  control={form.control}
                                  name={`availability.${day.id}.start`}
                                  render={({ field }) => (
                                    <FormItem className="space-y-0">
                                      <FormControl>
                                        <Input type="time" className="h-8 w-24 py-1 text-xs" {...field} />
                                      </FormControl>
                                    </FormItem>
                                  )}
                                />
                              </div>

                              <div className="flex items-center gap-1.5">
                                <span className="text-xs text-muted-foreground font-medium">Fim</span>
                                <FormField
                                  control={form.control}
                                  name={`availability.${day.id}.end`}
                                  render={({ field }) => (
                                    <FormItem className="space-y-0">
                                      <FormControl>
                                        <Input type="time" className="h-8 w-24 py-1 text-xs" {...field} />
                                      </FormControl>
                                    </FormItem>
                                  )}
                                />
                              </div>

                              <div className="flex items-center gap-1.5">
                                <span className="text-xs text-muted-foreground font-medium">Intervalo</span>
                                <FormField
                                  control={form.control}
                                  name={`availability.${day.id}.interval`}
                                  render={({ field }) => (
                                    <FormItem className="space-y-0">
                                      <FormControl>
                                        <Input type="number" min="5" className="h-8 w-16 py-1 text-xs text-center font-medium" {...field} />
                                      </FormControl>
                                    </FormItem>
                                  )}
                                />
                                <span className="text-xs text-muted-foreground">min</span>
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground/70 italic mr-2">Sem atendimento</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              </TabsContent>
            </Tabs>

            <DialogFooter className="pt-4 border-t gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
                Cancelar
              </Button>
              {activeTab === 'basic' ? (
                <Button type="button" onClick={() => setActiveTab('schedule')}>
                  Próximo: Escala
                </Button>
              ) : (
                <Button type="submit" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    'Salvar Alterações'
                  )}
                </Button>
              )}
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

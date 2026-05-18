'use client';

import { useEffect, useState } from 'react';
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
import { Loader2, CalendarIcon, UserX } from 'lucide-react';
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { changeUserEmailInAuth } from '@/actions/auth-actions';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { updateDocumentNonBlocking, useFirestore } from '@/firebase';
import { doc, Timestamp, serverTimestamp, writeBatch } from 'firebase/firestore';
import type { Employee } from '@/lib/types';

const formSchema = z.object({
  fullName: z.string().min(3, 'O nome deve ter pelo menos 3 caracteres.'),
  cpf: z.string().min(11, 'CPF inválido.').max(14, 'CPF inválido.'),
  email: z.string().email('Email inválido.').optional().or(z.literal('')),
  phone: z.string().optional(),
  position: z.string().min(2, 'Cargo é obrigatório.'),
  department: z.string().optional(),
  hireDate: z.date().optional(),
  status: z.enum(['active', 'inactive', 'on_leave'] as const),
  regimeType: z.enum(['CLT', 'PJ', 'intern', 'other'] as const),
  overtimePolicy: z.enum(['overtime', 'time_bank'] as const),
});

type FormValues = z.infer<typeof formSchema>;

export function EditEmployeeDialog({ open, onOpenChange, employee }: { open: boolean, onOpenChange: (open: boolean) => void, employee: Employee | null }) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const [hireDateInput, setHireDateInput] = useState("");

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
  });

  const hireDateValue = form.watch("hireDate");

  useEffect(() => {
    if (employee && open) {
      form.reset({
        fullName: employee.fullName,
        cpf: employee.cpf,
        email: employee.email || '',
        phone: employee.phone || '',
        position: employee.position || '',
        department: employee.department || '',
        hireDate: employee.hireDate ? employee.hireDate.toDate() : undefined,
        status: employee.status,
        regimeType: employee.regimeType || 'CLT',
        overtimePolicy: employee.overtimePolicy || 'overtime',
      });
    }
  }, [employee, open, form]);

  useEffect(() => {
    if (hireDateValue) {
      setHireDateInput(format(hireDateValue, "dd/MM/yyyy"));
    } else {
      setHireDateInput("");
    }
  }, [hireDateValue]);

  const handleDateInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setHireDateInput(val);
    
    const parts = val.split("/");
    if (parts.length === 3 && parts[2].length === 4) {
      const d = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const y = parseInt(parts[2], 10);
      const date = new Date(y, m, d);
      if (!isNaN(date.getTime()) && y > 1900 && d === date.getDate()) {
        form.setValue("hireDate", date, { shouldValidate: true });
      }
    }
  };

  const [isDismissing, setIsDismissing] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [useNotice, setUseNotice] = useState(false); // aviso prévio
  const [noticeEndDate, setNoticeEndDate] = useState<string>(''); // yyyy-mm-dd
  const [useReuseEmail, setUseReuseEmail] = useState(false); // reuso de e‑mail setorial

  const handleDismiss = async () => {
    if (!employee || !firestore) {
      toast({ variant: 'destructive', title: 'Erro de Dados', description: 'Dados do funcionário ou banco não carregados.' });
      return;
    }

    if (!showConfirm) {
      setShowConfirm(true);
      return;
    }

    setIsDismissing(true);
    try {
      console.log('Iniciando desligamento para:', employee.id);
      const batch = writeBatch(firestore);
      const timestamp = Date.now();
      const currentEmail = employee.email || 'sem_email';
      const dismissalDate = Timestamp.now();

      // Gerar e‑mail temporário se for reuso
      const tempEmail = useReuseEmail
        ? `${currentEmail.split('@')[0]}+temp-${timestamp}@${currentEmail.split('@')[1]}`
        : null;
      const archivedEmail = currentEmail.includes('@') 
        ? `${currentEmail.split('@')[0]}+desligado-${timestamp}@${currentEmail.split('@')[1]}`
        : `${currentEmail}+desligado-${timestamp}@exemplo.com`;

      // -------- employees --------
      const employeeRef = doc(firestore, 'employees', employee.id);
      const employeeUpdates: any = {
        status: useNotice ? 'notice' : 'inactive',
        dismissalDate,
        updatedAt: serverTimestamp(),
        originalEmail: currentEmail,
      };

      if (useReuseEmail && tempEmail) {
        employeeUpdates.tempEmail = tempEmail;
        employeeUpdates.email = tempEmail; // login será o temporário
      } else {
        employeeUpdates.email = archivedEmail;
      }

      if (useNotice && noticeEndDate) {
        employeeUpdates.noticeEndDate = Timestamp.fromDate(new Date(noticeEndDate));
      }

      batch.update(employeeRef, employeeUpdates);

      // -------- users (auth) --------
      const userRef = doc(firestore, 'users', employee.id);
      const userUpdates: any = {
        status: useNotice ? 'pending_termination' : 'rejected',
        updatedAt: serverTimestamp(),
        originalEmail: currentEmail,
      };

      if (useReuseEmail && tempEmail) {
        userUpdates.tempEmail = tempEmail;
        userUpdates.email = tempEmail;
      } else {
        userUpdates.email = archivedEmail;
      }

      if (useNotice && noticeEndDate) {
        userUpdates.noticeEndDate = Timestamp.fromDate(new Date(noticeEndDate));
      }

      batch.set(userRef, userUpdates, { merge: true });

      await batch.commit();

      // ---------- auth (server action) ----------
      const targetAuthEmail = (useReuseEmail && tempEmail) ? tempEmail : archivedEmail;
      const authResult = await changeUserEmailInAuth(employee.id, targetAuthEmail);
      
      if (!authResult.success) {
        toast({ 
          variant: 'destructive', 
          title: 'Aviso (Auth)', 
          description: `O banco de dados foi atualizado, mas falhou ao liberar o e-mail no Firebase Auth: ${authResult.error}. Você pode precisar alterar o e-mail no console do Firebase manualmente.`,
          duration: 8000
        });
      }

      // ---------- toast ----------
      toast({
        title: useReuseEmail
          ? 'Desligamento com Reuso de E‑mail'
          : useNotice
          ? 'Aviso Prévio Iniciado'
          : 'Funcionário Desligado',
        description: useReuseEmail
          ? 'O e‑mail original permanece para ponto (armazenado em originalEmail) e um novo usuário pode usar o mesmo endereço imediatamente.'
          : useNotice
          ? `O funcionário permanecerá ativo até ${format(new Date(noticeEndDate), 'dd/MM/yyyy')}. O e‑mail será arquivado ao término do aviso.`
          : 'Status atualizado e e‑mail arquivado no banco. Use a funcionalidade “Reaproveitar” para cadastrar outro com este e‑mail.',
        duration: 12000,
      });

      onOpenChange(false);
    } catch (error: any) {
      console.error('Erro ao processar desligamento:', error);
      toast({
        variant: 'destructive',
        title: 'Falha no Desligamento',
        description: error.message || 'Erro desconhecido ao processar no banco de dados.',
      });
    } finally {
      setIsDismissing(false);
    }
  };

  const onSubmit = async (values: FormValues) => {
    if (!employee || !firestore) return;

    // Limpeza de campos undefined para evitar erro de gravação no Firestore
    const cleanValues = Object.entries(values).reduce((acc, [key, value]) => {
      if (value !== undefined) {
        (acc as any)[key] = value;
      }
      return acc;
    }, {} as any);

    const docRef = doc(firestore, 'employees', employee.id);
    updateDocumentNonBlocking(docRef, {
      ...cleanValues,
      hireDate: values.hireDate ? Timestamp.fromDate(values.hireDate) : null,
      updatedAt: serverTimestamp(),
    });
    
    toast({ title: 'Funcionário Atualizado', description: 'As alterações foram salvas com sucesso.' });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-headline">Editar Funcionário</DialogTitle>
          <DialogDescription>Atualize os dados cadastrais do colaborador.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="fullName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome Completo</FormLabel>
                  <FormControl><Input {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="cpf"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>CPF</FormLabel>
                    <FormControl><Input {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Telefone</FormLabel>
                    <FormControl><Input {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>E-mail</FormLabel>
                  <FormControl><Input {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="position"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cargo</FormLabel>
                    <FormControl><Input {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="department"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Departamento</FormLabel>
                    <FormControl><Input {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="regimeType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tipo de Regime</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="CLT">CLT</SelectItem>
                        <SelectItem value="PJ">PJ</SelectItem>
                        <SelectItem value="intern">Estagiário</SelectItem>
                        <SelectItem value="other">Outro</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="overtimePolicy"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Compensação</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="overtime">Hora Extra</SelectItem>
                        <SelectItem value="time_bank">Banco de Horas</SelectItem>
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
                name="hireDate"
                render={({ field }) => (
                  <FormItem className="flex flex-col pt-2">
                    <FormLabel>Data de Contratação</FormLabel>
                    <div className="flex gap-2">
                      <FormControl>
                        <Input 
                          placeholder="DD/MM/AAAA"
                          value={hireDateInput}
                          onChange={handleDateInputChange}
                          className="flex-1"
                        />
                      </FormControl>
                      <Popover modal>
                        <PopoverTrigger asChild>
                          <Button variant="outline" size="icon" className="shrink-0">
                            <CalendarIcon className="h-4 w-4 opacity-50" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="end">
                          <Calendar 
                            mode="single" 
                            selected={field.value} 
                            onSelect={(date) => {
                              field.onChange(date);
                              if (date) setHireDateInput(format(date, "dd/MM/yyyy"));
                            }} 
                            initialFocus 
                            locale={ptBR} 
                          />
                        </PopoverContent>
                      </Popover>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Status</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="active">Ativo</SelectItem>
                        <SelectItem value="inactive">Inativo</SelectItem>
                        <SelectItem value="on_leave">Afastado</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <DialogFooter className="pt-4 flex flex-col sm:flex-row gap-2">
              <div className="flex-1">
                {employee?.status === 'active' && (
                  <div className="flex flex-col sm:flex-row gap-2 items-center">
                    <div className="flex items-center space-x-2">
  <input
    type="checkbox"
    id="useNotice"
    checked={useNotice}
    onChange={e => setUseNotice(e.target.checked)}
    className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
  />
  <label htmlFor="useNotice" className="text-sm font-medium">
    Desligamento com Aviso Prévio
  </label>
</div>
{useNotice && (
  <input
    type="date"
    value={noticeEndDate}
    onChange={e => setNoticeEndDate(e.target.value)}
    className="rounded border-gray-300 text-sm focus:ring-primary focus:border-primary ml-2"
  />
)}
<div className="flex items-center space-x-2 ml-4">
  <input
    type="checkbox"
    id="useReuseEmail"
    checked={useReuseEmail}
    onChange={e => setUseReuseEmail(e.target.checked)}
    className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
  />
  <label htmlFor="useReuseEmail" className="text-sm font-medium">
    Reusar e‑mail setorial imediatamente
  </label>
</div>
<Button
  type="button"
  variant={showConfirm ? "destructive" : "outline"}
  disabled={isDismissing || (useNotice && !noticeEndDate)}
  className={cn(
    "w-full sm:w-auto",
    !showConfirm && "text-destructive hover:bg-destructive/10 border-destructive/20"
  )}
  onClick={handleDismiss}
>
  {isDismissing ? (
    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
  ) : (
    <UserX className="mr-2 h-4 w-4" />
  )}
  {showConfirm ? "Confirmar Desligamento?" : "Desligar Funcionário"}
</Button>
{showConfirm && (
  <Button
    type="button"
    variant="ghost"
    size="sm"
    onClick={() => setShowConfirm(false)}
    className="text-xs"
  >
    Cancelar
  </Button>
)}
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <DialogClose asChild><Button type="button" variant="ghost">Cancelar</Button></DialogClose>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Salvar Alterações
                </Button>
              </div>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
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
} from '@/components/ui/dialog';
import { Loader2 } from 'lucide-react';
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

const formSchema = z.object({
  fullName: z.string().min(3, 'O nome deve ter pelo menos 3 caracteres.'),
  email: z.string().email('Email inválido.').optional().or(z.literal('')),
  phone: z.string().optional(),
  crm: z.string().optional(),
  specialty: z.string().optional(),
  status: z.enum(['active', 'inactive'] as const),
});

type FormValues = z.infer<typeof formSchema>;

interface EditProfessionalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  professional: Professional | null;
  onSuccess?: () => void;
}

export function EditProfessionalDialog({ open, onOpenChange, professional, onSuccess }: EditProfessionalDialogProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const [loading, setLoading] = useState(false);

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
      email: '',
      phone: '',
      crm: '',
      specialty: '',
      status: 'active',
    },
  });

  useEffect(() => {
    if (open && professional) {
      form.reset({
        fullName: professional.fullName || '',
        email: professional.email || '',
        phone: professional.phone || '',
        crm: professional.crm || '',
        specialty: professional.specialty || '',
        status: professional.status || 'active',
      });
    } else if (!open) {
      form.reset();
    }
  }, [open, professional, form]);

  const onSubmit = async (values: FormValues) => {
    if (!firestore || !professional) return;
    setLoading(true);

    try {
      const docRef = doc(firestore, 'professionals', professional.id);

      const updateValues = {
        fullName: values.fullName.trim(),
        email: values.email?.trim() || null,
        phone: values.phone?.trim() || null,
        crm: values.crm?.trim() || null,
        specialty: values.specialty?.trim() || null,
        status: values.status,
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
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Editar Médico/Profissional</DialogTitle>
          <DialogDescription>
            Atualize as informações do profissional de saúde.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-2">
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

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="crm"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Registro (CRM/CRP/CRO)</FormLabel>
                    <FormControl>
                      <Input placeholder="Ex: CRM-SP 123456" {...field} />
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

            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
                Cancelar
              </Button>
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
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

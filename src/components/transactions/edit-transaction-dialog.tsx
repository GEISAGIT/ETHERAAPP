
'use client';

import { useState, useMemo, useEffect } from 'react';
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
import { Loader2, CalendarIcon, Check, ChevronsUpDown, UploadCloud } from 'lucide-react';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '@/hooks/use-toast';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Calendar } from '../ui/calendar';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { updateDocumentNonBlocking, useFirestore, useUser, useCollection, useMemoFirebase, deleteDocumentNonBlocking, addDocumentNonBlocking, useStorage } from '@/firebase';
import { collection, Timestamp, query, doc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import type { IncomeCategory, ExpenseCategoryGroup, Transaction, ExpenseTransaction } from '@/lib/types';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';


const formSchema = z.object({
  date: z.date({ required_error: 'A data é obrigatória.'}),
  amount: z.coerce.number().positive('O valor deve ser positivo'),
  type: z.enum(['income', 'expense']),
  description: z.string().min(1, 'A descrição/classificação é obrigatória.'),
  category: z.string().optional(),
  group: z.string().optional(),
  costType: z.enum(['fixed', 'variable']).optional(),
  notes: z.string().optional(),
  receipt: z.union([z.instanceof(File), z.string()]).optional(),
});

type FormValues = z.infer<typeof formSchema>;

interface EditTransactionDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    transaction: Transaction | null;
}

export function EditTransactionDialog({ open, onOpenChange, transaction }: EditTransactionDialogProps) {
  const [comboboxOpen, setComboboxOpen] = useState(false);
  const [manualEntry, setManualEntry] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [dateInput, setDateInput] = useState("");
  const { toast } = useToast();
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
  });
  
  const transactionType = useWatch({ control: form.control, name: 'type' });
  const selectedGroup = useWatch({ control: form.control, name: "group" });
  const selectedCategory = useWatch({ control: form.control, name: "category" });
  const dateValue = form.watch("date");

  const incomeCategoriesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'incomeCategories'));
  }, [firestore, user]);

  const expenseCategoryGroupsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'expenseCategoryGroups'));
  }, [firestore, user]);

  const { data: incomeCategories } = useCollection<IncomeCategory>(incomeCategoriesQuery);
  const { data: expenseCategoryGroups } = useCollection<ExpenseCategoryGroup>(expenseCategoryGroupsQuery);

  useEffect(() => {
    if (transaction && open) {
      const isExpense = transaction.type === 'expense';
      const expenseTransaction = transaction as ExpenseTransaction;
      
      form.reset({
        date: transaction.date.toDate(),
        description: isExpense ? expenseTransaction.fullCategoryPath?.description : transaction.description,
        amount: transaction.amount,
        type: transaction.type,
        category: isExpense ? expenseTransaction.fullCategoryPath?.category : transaction.category,
        notes: transaction.notes || '',
        costType: isExpense ? expenseTransaction.costType : undefined,
        group: isExpense ? expenseTransaction.fullCategoryPath?.group : undefined,
        receipt: isExpense ? expenseTransaction.receiptUrl : undefined,
      });
       setManualEntry(false);
    } else if (!open) {
      form.reset();
      setDateInput("");
    }
  }, [transaction, open, form]);

  useEffect(() => {
    if (dateValue) {
      setDateInput(format(dateValue, "dd/MM/yyyy"));
    }
  }, [dateValue]);

  const handleDateInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDateInput(val);
    
    const parts = val.split("/");
    if (parts.length === 3 && parts[2].length === 4) {
      const d = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const y = parseInt(parts[2], 10);
      const date = new Date(y, m, d);
      if (!isNaN(date.getTime()) && y > 1900 && d === date.getDate()) {
        form.setValue("date", date, { shouldValidate: true });
      }
    }
  };

  const incomeCategoryOptions = useMemo(() => {
    return incomeCategories?.map(c => c.name).filter((name): name is string => Boolean(name && name.trim())).sort() ?? [];
  }, [incomeCategories]);

  const expenseClassificationOptions = useMemo(() => {
    if (!expenseCategoryGroups) return [];
    return expenseCategoryGroups.flatMap(group =>
      group.categories.flatMap(category =>
        category.subCategories.map(subCategory => ({
          label: subCategory.name,
          value: subCategory.name,
          group: group.name,
          category: category.name
        }))
      )
    ).filter((value, index, self) => Boolean(value.value && value.value.trim()) && self.findIndex(t => t.label === value.label) === index)
     .sort((a, b) => a.label.localeCompare(b.label));
  }, [expenseCategoryGroups]);

  const groupOptions = useMemo(() => expenseCategoryGroups?.map(g => g.name).filter((name): name is string => Boolean(name && name.trim())) ?? [], [expenseCategoryGroups]);
  
  const categoryOptions = useMemo(() => {
    if (!selectedGroup) return [];
    const group = expenseCategoryGroups?.find(g => g.name === selectedGroup);
    return group?.categories.map(c => c.name).filter((name): name is string => Boolean(name && name.trim())) ?? [];
  }, [selectedGroup, expenseCategoryGroups]);

  const descriptionOptions = useMemo(() => {
    if (!selectedGroup || !selectedCategory) return [];
    const group = expenseCategoryGroups?.find(g => g.name === selectedGroup);
    const category = group?.categories.find(c => c.name === selectedCategory);
    return category?.subCategories.map(sc => sc.name).filter((name): name is string => Boolean(name && name.trim())) ?? [];
  }, [selectedGroup, selectedCategory, expenseCategoryGroups]);

  const handleExpenseSelection = (currentValue: string) => {
    const selected = expenseClassificationOptions.find(opt => opt.value === currentValue);
    if (selected) {
        form.setValue('group', selected.group);
        form.setValue('category', selected.category);
        form.setValue('description', selected.value);
    }
    form.trigger('description');
    setComboboxOpen(false);
  }

  const onSubmit = async (values: FormValues) => {
    if (!user || !transaction || !storage) return;
    setIsUploading(true);

    const isExpense = values.type === 'expense';
    let receiptUrl: string | undefined = isExpense ? (transaction as ExpenseTransaction).receiptUrl : undefined;

    if (isExpense && values.receipt instanceof File) {
      if (receiptUrl) {
          try { await deleteObject(ref(storage, receiptUrl)); } catch (e) {}
      }
      try {
        const newReceiptRef = ref(storage, `receipts/${user.uid}/${Date.now()}_${values.receipt.name}`);
        const snapshot = await uploadBytes(newReceiptRef, values.receipt);
        receiptUrl = await getDownloadURL(snapshot.ref);
      } catch (e) {}
    }

    const baseData: Record<string, any> = {
      date: Timestamp.fromDate(values.date),
      description: values.description,
      amount: values.amount,
      notes: values.notes,
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    };

    if (isExpense) {
        baseData.costType = values.costType;
        baseData.category = values.category;
        baseData.receiptUrl = receiptUrl;
        baseData.fullCategoryPath = {
            group: values.group,
            category: values.category,
            description: values.description,
        };
    } else {
      baseData.category = values.category;
    }
    
    if (values.type !== transaction.type) {
        deleteDocumentNonBlocking(doc(firestore, transaction.type === 'income' ? 'incomes' : 'expenses', transaction.id));
        addDocumentNonBlocking(collection(firestore, values.type === 'income' ? 'incomes' : 'expenses'), { ...baseData, userId: transaction.userId, createdByName: transaction.createdByName });
    } else {
        updateDocumentNonBlocking(doc(firestore, values.type === 'income' ? 'incomes' : 'expenses', transaction.id), baseData);
    }
    
    toast({ title: 'Transação Atualizada' });
    setIsUploading(false);
    onOpenChange(false);
  };

  return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-headline">Editar Transação</DialogTitle>
            <DialogDescription>Ajuste os detalhes do lançamento.</DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tipo</FormLabel>
                    <Select onValueChange={(v) => { field.onChange(v); form.resetField('description'); form.resetField('category'); }} value={field.value}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="expense">Despesa</SelectItem>
                        <SelectItem value="income">Receita</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="amount"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Valor</FormLabel>
                      <FormControl><Input type="number" placeholder="0,00" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="date"
                  render={({ field }) => (
                    <FormItem className="flex flex-col pt-2">
                      <FormLabel>Data</FormLabel>
                      <div className="flex gap-2">
                        <FormControl>
                          <Input 
                            placeholder="DD/MM/AAAA"
                            value={dateInput}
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
                                if (date) setDateInput(format(date, "dd/MM/yyyy"));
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
              </div>
              
              {transactionType === 'income' ? (
                 <>
                  <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Descrição</FormLabel>
                        <FormControl><Input placeholder="..." {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="category"
                    render={({ field }) => (
                       <FormItem>
                        <FormLabel>Categoria</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                          <SelectContent>
                            {incomeCategoryOptions.map((cat) => <SelectItem key={cat} value={cat}>{cat}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </>
              ) : (
                <div className="space-y-4 rounded-md border p-4">
                  <div className="flex items-center justify-between">
                     <h4 className="font-medium text-sm">Classificação</h4>
                      <div className="flex items-center space-x-2">
                        <Label htmlFor="manual-edit" className="text-sm font-normal">Manual</Label>
                        <Switch id="manual-edit" checked={manualEntry} onCheckedChange={setManualEntry} />
                      </div>
                  </div>
                  {manualEntry ? (
                    <div className="space-y-4">
                       <FormField
                          control={form.control}
                          name="group"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Grupo</FormLabel>
                              <Select onValueChange={(v) => { field.onChange(v); form.resetField('category'); form.resetField('description'); }} value={field.value}>
                                <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                <SelectContent>
                                  {groupOptions.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="category"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Categoria</FormLabel>
                              <Select onValueChange={(v) => { field.onChange(v); form.resetField('description'); }} value={field.value} disabled={!selectedGroup}>
                                <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                <SelectContent>
                                  {categoryOptions.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="description"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Descrição</FormLabel>
                              <Select onValueChange={field.onChange} value={field.value} disabled={!selectedCategory}>
                                <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                <SelectContent>
                                  {descriptionOptions.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                    </div>
                  ) : (
                    <FormField
                      control={form.control}
                      name="description"
                      render={({ field }) => (
                        <FormItem className="flex flex-col">
                           <FormLabel>Classificação</FormLabel>
                          <Popover open={comboboxOpen} onOpenChange={setComboboxOpen}>
                            <PopoverTrigger asChild>
                              <FormControl>
                                <Button variant="outline" role="combobox" className={cn("w-full justify-between", !field.value && "text-muted-foreground")}>
                                  {field.value ? field.value : "Selecione..."}
                                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                </Button>
                              </FormControl>
                            </PopoverTrigger>
                            <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                              <Command>
                                <CommandInput placeholder="Pesquisar..." />
                                <CommandList>
                                  <CommandEmpty>Não encontrado.</CommandEmpty>
                                  <CommandGroup>
                                    {expenseClassificationOptions.map((opt) => (
                                      <CommandItem value={opt.value} key={opt.value} onSelect={handleExpenseSelection}>
                                        <Check className={cn("mr-2 h-4 w-4", field.value === opt.value ? "opacity-100" : "opacity-0")} />
                                        {opt.label}
                                      </CommandItem>
                                    ))}
                                  </CommandGroup>
                                </CommandList>
                              </Command>
                            </PopoverContent>
                          </Popover>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>
              )}
               {transactionType === 'expense' && (
                <>
                  <FormField
                    control={form.control}
                    name="costType"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>Tipo de Custo</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                            <SelectContent>
                            <SelectItem value="fixed">Fixo</SelectItem>
                            <SelectItem value="variable">Variável</SelectItem>
                            </SelectContent>
                        </Select>
                        <FormMessage />
                        </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="receipt"
                    render={({ field: { onChange, value, ...rest } }) => (
                      <FormItem>
                          <FormLabel>Comprovante</FormLabel>
                          <FormControl>
                              <div className="flex items-center gap-2">
                                  <label htmlFor="receipt-edit" className="flex-1 cursor-pointer items-center gap-2 rounded-md border border-input bg-background p-2 text-sm text-muted-foreground hover:bg-accent flex">
                                      <UploadCloud className="mr-2 h-4 w-4" /> {typeof value === 'string' ? 'Substituir' : value?.name || 'Selecionar'}
                                  </label>
                                  <Input id="receipt-edit" type="file" className="sr-only" onChange={e => onChange(e.target.files?.[0])} {...rest} />
                              </div>
                          </FormControl>
                          {typeof value === 'string' && value && (
                            <p className='text-xs text-muted-foreground'>Arquivo atual: <a href={value} target='_blank' rel='noopener noreferrer' className='underline'>Ver arquivo</a></p>
                          )}
                          <FormMessage />
                      </FormItem>
                    )}
                  />
                </>
              )}

              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Observação</FormLabel>
                    <FormControl><Textarea placeholder="..." className="resize-none" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <DialogFooter className="pt-4">
                <DialogClose asChild><Button type="button" variant="ghost">Cancelar</Button></DialogClose>
                <Button type="submit" disabled={isUploading || form.formState.isSubmitting}>
                  {(isUploading || form.formState.isSubmitting) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Salvar
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
  );
}

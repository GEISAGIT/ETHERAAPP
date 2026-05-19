'use client';

import { useState, useMemo } from 'react';
import type { Specialty, UserProfile } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { PlusCircle, Search, MoreHorizontal, Edit, Trash2, Award } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { AddSpecialtyDialog } from './add-specialty-dialog';
import { EditSpecialtyDialog } from './edit-specialty-dialog';
import { DeleteSpecialtyAlert } from './delete-specialty-alert';
import { 
    Table, 
    TableBody, 
    TableCell, 
    TableHead, 
    TableHeader, 
    TableRow 
} from '@/components/ui/table';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useFirestore, deleteDocumentNonBlocking } from '@/firebase';
import { doc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';

export function SpecialtiesClient({ specialties, userProfile }: { specialties: Specialty[], userProfile: UserProfile | null | undefined }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteAlertOpen] = useState(false);
  const [selectedSpecialty, setSelectedSpecialty] = useState<Specialty | null>(null);

  const firestore = useFirestore();
  const { toast } = useToast();

  const isAdmin = userProfile?.role === 'admin';
  const canCreate = !!(isAdmin || userProfile?.permissions?.specialties?.create || userProfile?.permissions?.professionals?.create);
  const canEdit = !!(isAdmin || userProfile?.permissions?.specialties?.edit || userProfile?.permissions?.professionals?.edit);
  const canDelete = !!(isAdmin || userProfile?.permissions?.specialties?.delete || userProfile?.permissions?.professionals?.delete);

  const filteredSpecialties = useMemo(() => {
    return specialties.filter(spec => 
        spec.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (spec.description && spec.description.toLowerCase().includes(searchTerm.toLowerCase()))
    );
  }, [specialties, searchTerm]);

  const handleEdit = (spec: Specialty) => {
    setSelectedSpecialty(spec);
    setIsEditOpen(true);
  };

  const handleDelete = (spec: Specialty) => {
    setSelectedSpecialty(spec);
    setIsDeleteAlertOpen(true);
  };

  const handleConfirmDelete = () => {
    if (!firestore || !selectedSpecialty) return;
    deleteDocumentNonBlocking(doc(firestore, 'specialties', selectedSpecialty.id));
    toast({ title: 'Especialidade Removida', description: 'O registro foi excluído permanentemente.' });
    setIsDeleteAlertOpen(false);
    setSelectedSpecialty(null);
  };

  return (
    <div className="space-y-8">
      <AddSpecialtyDialog 
        open={isAddOpen} 
        onOpenChange={setIsAddOpen}
      />
      
      <EditSpecialtyDialog 
        open={isEditOpen} 
        onOpenChange={(open) => {
            setIsEditOpen(open);
            if (!open) setSelectedSpecialty(null);
        }} 
        specialty={selectedSpecialty}
      />

      <DeleteSpecialtyAlert 
        open={isDeleteOpen} 
        onOpenChange={setIsDeleteAlertOpen} 
        onConfirm={handleConfirmDelete} 
      />

      <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight text-primary">Cadastro de Especialidades</h1>
          <p className="text-muted-foreground">Definição das especialidades médicas para classificação e busca rápida dos profissionais.</p>
        </div>
        {canCreate && (
          <Button onClick={() => setIsAddOpen(true)}>
            <PlusCircle className="mr-2 h-4 w-4" />
            Nova Especialidade
          </Button>
        )}
      </header>

      <div className="flex items-center space-x-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por especialidade ou descrição..."
            className="pl-8"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Especialidade</TableHead>
              <TableHead>Descrição</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredSpecialties.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="h-24 text-center text-muted-foreground italic">
                  Nenhuma especialidade encontrada.
                </TableCell>
              </TableRow>
            ) : (
              filteredSpecialties.map((spec) => (
                <TableRow key={spec.id} className="group">
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-full">
                        <Award className="h-4 w-4 text-primary" />
                      </div>
                      <div className="flex flex-col">
                        <span className="font-bold text-foreground">{spec.name}</span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm text-muted-foreground max-w-md block truncate">
                      {spec.description || 'Sem descrição'}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    {(canEdit || canDelete) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Gerenciar</DropdownMenuLabel>
                          {canEdit && (
                            <DropdownMenuItem onClick={() => handleEdit(spec)}>
                              <Edit className="mr-2 h-4 w-4" /> Editar Cadastro
                            </DropdownMenuItem>
                          )}
                          {canDelete && (
                            <DropdownMenuItem onClick={() => handleDelete(spec)} className="text-red-600 focus:text-red-600">
                              <Trash2 className="mr-2 h-4 w-4" /> Excluir Registro
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

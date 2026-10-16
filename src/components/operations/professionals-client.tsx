'use client';

import { useState, useMemo } from 'react';
import type { Professional, UserProfile, ProfessionalStatus } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { PlusCircle, Search, MoreHorizontal, Edit, Trash2, Phone, Mail, Stethoscope } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { AddProfessionalDialog } from './add-professional-dialog';
import { EditProfessionalDialog } from './edit-professional-dialog';
import { DeleteProfessionalAlert } from './delete-professional-alert';
import { Badge } from '@/components/ui/badge';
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

const statusConfig: Record<ProfessionalStatus, { text: string; variant: "default" | "secondary" }> = {
    active: { text: "Ativo", variant: "default" },
    inactive: { text: "Inativo", variant: "secondary" }
};

export function ProfessionalsClient({ professionals, userProfile }: { professionals: Professional[], userProfile: UserProfile | null | undefined }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteAlertOpen] = useState(false);
  const [selectedProfessional, setSelectedProfessional] = useState<Professional | null>(null);

  const firestore = useFirestore();
  const { toast } = useToast();

  const isAdmin = userProfile?.role === 'admin';
  const canCreate = !!(isAdmin || userProfile?.permissions?.professionals?.create);
  const canEdit = !!(isAdmin || userProfile?.permissions?.professionals?.edit);
  const canDelete = !!(isAdmin || userProfile?.permissions?.professionals?.delete);

  const filteredProfessionals = useMemo(() => {
    return professionals.filter(prof => 
        prof.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (prof.crm && prof.crm.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (prof.specialty && prof.specialty.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (prof.email && prof.email.toLowerCase().includes(searchTerm.toLowerCase()))
    );
  }, [professionals, searchTerm]);

  const handleEdit = (prof: Professional) => {
    setSelectedProfessional(prof);
    setIsEditOpen(true);
  };

  const handleDelete = (prof: Professional) => {
    setSelectedProfessional(prof);
    setIsDeleteAlertOpen(true);
  };

  const handleConfirmDelete = () => {
    if (!firestore || !selectedProfessional) return;
    deleteDocumentNonBlocking(doc(firestore, 'professionals', selectedProfessional.id));
    toast({ title: 'Profissional Removido', description: 'O registro foi excluído permanentemente.' });
    setIsDeleteAlertOpen(false);
    setSelectedProfessional(null);
  };

  return (
    <div className="space-y-8">
      <AddProfessionalDialog 
        open={isAddOpen} 
        onOpenChange={setIsAddOpen}
      />
      
      <EditProfessionalDialog 
        open={isEditOpen} 
        onOpenChange={(open) => {
            setIsEditOpen(open);
            if (!open) setSelectedProfessional(null);
        }} 
        professional={selectedProfessional}
      />

      <DeleteProfessionalAlert 
        open={isDeleteOpen} 
        onOpenChange={setIsDeleteAlertOpen} 
        onConfirm={handleConfirmDelete} 
      />

      <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight text-primary">Cadastro de Médicos e Profissionais</h1>
          <p className="text-muted-foreground">Gestão de profissionais de saúde habilitados para a agenda de consultas.</p>
        </div>
        {canCreate && (
          <Button onClick={() => setIsAddOpen(true)}>
            <PlusCircle className="mr-2 h-4 w-4" />
            Novo Profissional
          </Button>
        )}
      </header>

      <div className="flex items-center space-x-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por nome, CRM ou especialidade..."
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
              <TableHead>Profissional</TableHead>
              <TableHead>Registro / CRM</TableHead>
              <TableHead>Especialidade</TableHead>
              <TableHead>Contato</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredProfessionals.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground italic">
                  Nenhum profissional encontrado.
                </TableCell>
              </TableRow>
            ) : (
              filteredProfessionals.map((prof) => (
                <TableRow key={prof.id} className="group">
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-full">
                        <Stethoscope className="h-4 w-4 text-primary" />
                      </div>
                      <div className="flex flex-col">
                        <span className="font-bold text-foreground">{prof.fullName}</span>
                        {prof.cpf && (
                          <span className="text-xs text-muted-foreground font-mono">
                            CPF: {prof.cpf}
                          </span>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col text-sm">
                      <span className="font-mono font-medium">
                        {prof.councilNumber ? `${prof.council || 'CRM'}-${prof.councilState || ''} ${prof.councilNumber}`.trim() : (prof.crm || 'Não informado')}
                      </span>
                      {prof.rqe && (
                        <span className="text-xs text-muted-foreground font-mono">
                          RQE: {prof.rqe}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm">{prof.specialty || 'Não informada'}</span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col text-xs gap-1">
                      {prof.phone && <div className="flex items-center gap-1.5"><Phone className="h-3 w-3 text-primary" /> {prof.phone}</div>}
                      {prof.email && <div className="flex items-center gap-1.5 text-muted-foreground"><Mail className="h-3 w-3" /> {prof.email}</div>}
                      {!prof.phone && !prof.email && <span className="text-muted-foreground italic">Sem contato</span>}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusConfig[prof.status]?.variant || "secondary"} className="text-[10px]">
                      {statusConfig[prof.status]?.text || prof.status}
                    </Badge>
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
                            <DropdownMenuItem onClick={() => handleEdit(prof)}>
                              <Edit className="mr-2 h-4 w-4" /> Editar Cadastro
                            </DropdownMenuItem>
                          )}
                          {canDelete && (
                            <DropdownMenuItem onClick={() => handleDelete(prof)} className="text-red-600 focus:text-red-600">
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

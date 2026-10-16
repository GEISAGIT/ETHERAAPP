'use client';

import { useState, useMemo } from 'react';
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  eachDayOfInterval, 
  isSameMonth, 
  isSameDay, 
  addMonths, 
  subMonths, 
  addWeeks, 
  subWeeks, 
  addDays, 
  subDays,
  startOfDay,
  endOfDay,
  getHours,
  setHours,
  setMinutes
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Calendar as CalendarIcon, 
  Clock, 
  User, 
  MoreVertical,
  Filter,
  Users
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { Appointment, AppointmentStatus, UserProfile, Professional } from '@/lib/types';
import { AddAppointmentDialog } from './add-appointment-dialog';
import { AppointmentDetailsDialog } from './appointment-details-dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const STATUS_CONFIG: Record<AppointmentStatus, { label: string; color: string; border: string; bg: string }> = {
  scheduled: { label: 'Agendado', color: 'text-blue-700', border: 'border-blue-200', bg: 'bg-blue-50' },
  confirmed: { label: 'Confirmado', color: 'text-emerald-700', border: 'border-emerald-200', bg: 'bg-emerald-50' },
  arrived: { label: 'Chegou', color: 'text-cyan-700', border: 'border-cyan-200', bg: 'bg-cyan-50' },
  in_progress: { label: 'Em Atendimento', color: 'text-amber-700', border: 'border-amber-200', bg: 'bg-amber-50' },
  finished: { label: 'Finalizado', color: 'text-slate-700', border: 'border-slate-200', bg: 'bg-slate-50' },
  cancelled: { label: 'Cancelado', color: 'text-red-700', border: 'border-red-200', bg: 'bg-red-50' },
  no_show: { label: 'Faltou', color: 'text-purple-700', border: 'border-purple-200', bg: 'bg-purple-50' },
};

type ViewMode = 'month' | 'week' | 'day';

interface CalendarClientProps {
  appointments: Appointment[];
  professionals: Professional[];
  userProfile: UserProfile | null | undefined;
}

export function CalendarClient({ appointments, professionals = [], userProfile }: CalendarClientProps) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<ViewMode>('week');
  const [selectedProfessionalFilter, setSelectedProfessionalFilter] = useState<string>('all');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [initialAppointmentData, setInitialAppointmentData] = useState<{
    professionalId?: string;
    date?: Date;
    startTime?: string;
    endTime?: string;
  } | undefined>(undefined);

  // Navegação
  const next = () => {
    if (viewMode === 'month') setCurrentDate(addMonths(currentDate, 1));
    else if (viewMode === 'week') setCurrentDate(addWeeks(currentDate, 1));
    else setCurrentDate(addDays(currentDate, 1));
  };

  const prev = () => {
    if (viewMode === 'month') setCurrentDate(subMonths(currentDate, 1));
    else if (viewMode === 'week') setCurrentDate(subWeeks(currentDate, 1));
    else setCurrentDate(subDays(currentDate, 1));
  };

  const goToToday = () => setCurrentDate(new Date());

  // Dias para exibição
  const days = useMemo(() => {
    if (viewMode === 'month') {
      const start = startOfWeek(startOfMonth(currentDate));
      const end = endOfWeek(endOfMonth(currentDate));
      return eachDayOfInterval({ start, end });
    }
    if (viewMode === 'week') {
      const start = startOfWeek(currentDate);
      const end = endOfWeek(currentDate);
      return eachDayOfInterval({ start, end });
    }
    return [currentDate];
  }, [currentDate, viewMode]);

  const hours = Array.from({ length: 15 }, (_, i) => i + 7); // 07:00 as 21:00

  const getAppointmentsForDay = (day: Date) => {
    return appointments.filter(app => {
      if (!isSameDay(app.startTime.toDate(), day)) return false;
      if (selectedProfessionalFilter === 'all') return true;
      return app.professionalId === selectedProfessionalFilter;
    });
  };

  const renderMonthView = () => {
    return (
      <div className="grid grid-cols-7 border rounded-lg overflow-hidden bg-background shadow-sm">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(d => (
          <div key={d} className="bg-muted/50 p-2 text-center text-xs font-bold uppercase tracking-wider border-b">{d}</div>
        ))}
        {days.map((day, idx) => {
          const dayApps = getAppointmentsForDay(day);
          const isToday = isSameDay(day, new Date());
          const isCurrentMonth = isSameMonth(day, currentDate);

          return (
            <div 
              key={idx} 
              className={cn(
                "min-h-[120px] p-2 border-r border-b last:border-r-0 hover:bg-muted/10 transition-colors",
                !isCurrentMonth && "bg-muted/20 opacity-50"
              )}
            >
              <div className="flex justify-between items-center mb-1">
                <span className={cn(
                  "h-7 w-7 flex items-center justify-center rounded-full text-sm font-semibold",
                  isToday ? "bg-primary text-primary-foreground" : "text-foreground"
                )}>
                  {format(day, 'd')}
                </span>
                {dayApps.length > 0 && <Badge variant="outline" className="text-[10px] h-4 px-1">{dayApps.length}</Badge>}
              </div>
              <div className="space-y-1 overflow-y-auto max-h-[80px]">
                {dayApps.slice(0, 3).map(app => (
                  <div 
                    key={app.id} 
                    onClick={() => { setSelectedAppointment(app); setIsDetailsOpen(true); }}
                    className={cn(
                      "text-[10px] p-1 rounded border truncate cursor-pointer transition-transform hover:scale-[1.02]",
                      STATUS_CONFIG[app.status].bg,
                      STATUS_CONFIG[app.status].border,
                      STATUS_CONFIG[app.status].color
                    )}
                  >
                    <b>{format(app.startTime.toDate(), 'HH:mm')}</b> {app.patientName.split(' ')[0]}
                  </div>
                ))}
                {dayApps.length > 3 && (
                  <div className="text-[9px] text-center text-muted-foreground italic">
                    + {dayApps.length - 3} mais
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderTimeGrid = () => {
    return (
      <div className="flex flex-col border rounded-lg bg-background shadow-sm overflow-hidden h-[700px]">
        {/* Header da Grade */}
        <div className="flex border-b bg-muted/30">
          <div className="w-16 border-r flex items-center justify-center text-[10px] font-bold text-muted-foreground uppercase">H</div>
          {days.map((day, idx) => (
            <div key={idx} className={cn(
              "flex-1 p-3 text-center border-r last:border-r-0",
              isSameDay(day, new Date()) && "bg-primary/5"
            )}>
              <div className="text-xs font-medium uppercase text-muted-foreground">{format(day, 'eee', { locale: ptBR })}</div>
              <div className={cn(
                "text-lg font-bold inline-block h-8 w-8 leading-8 rounded-full",
                isSameDay(day, new Date()) && "bg-primary text-primary-foreground"
              )}>
                {format(day, 'd')}
              </div>
            </div>
          ))}
        </div>

        {/* Corpo da Grade */}
        <div className="flex-1 overflow-y-auto">
          <div className="flex relative">
            {/* Coluna de Horas */}
            <div className="w-16 bg-muted/10 shrink-0">
              {hours.map(h => (
                <div key={h} className="h-20 border-b border-r text-[10px] flex justify-center pt-2 text-muted-foreground font-mono">
                  {h.toString().padStart(2, '0')}:00
                </div>
              ))}
            </div>

            {/* Colunas de Dias */}
            {days.map((day, dayIdx) => {
              const dayApps = getAppointmentsForDay(day);
              return (
                <div key={dayIdx} className="flex-1 relative group">
                  {hours.map(h => (
                    <div key={h} className="h-20 border-b border-r last:border-r-0 group-hover:bg-muted/5 transition-colors" />
                  ))}
                  
                  {/* Agendamentos do dia */}
                  {dayApps.map(app => {
                    const start = app.startTime.toDate();
                    const end = app.endTime.toDate();
                    const startH = getHours(start);
                    const startM = start.getMinutes();
                    const durationM = (end.getTime() - start.getTime()) / 60000;
                    
                    // Cálculo de posição (80px por hora)
                    const top = ((startH - 7) * 80) + (startM * 80 / 60);
                    const height = (durationM * 80 / 60);

                    return (
                      <div 
                        key={app.id}
                        onClick={() => { setSelectedAppointment(app); setIsDetailsOpen(true); }}
                        style={{ top: `${top}px`, height: `${height}px` }}
                        className={cn(
                          "absolute left-1 right-1 rounded-md border-l-4 p-2 shadow-sm cursor-pointer z-10 overflow-hidden transition-all hover:ring-2 hover:ring-offset-1 hover:z-20",
                          STATUS_CONFIG[app.status].bg,
                          STATUS_CONFIG[app.status].border,
                          STATUS_CONFIG[app.status].color
                        )}
                      >
                        <div className="font-bold text-[11px] leading-tight mb-0.5 truncate">{app.patientName}</div>
                        <div className="flex items-center gap-1 text-[9px] opacity-80 mb-1">
                          <Clock className="h-2.5 w-2.5" />
                          {format(start, 'HH:mm')} - {format(end, 'HH:mm')}
                        </div>
                        <div className="text-[9px] font-medium uppercase tracking-tight truncate">
                          {app.serviceName}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const activeProfessionals = useMemo(() => {
    const list = (professionals || []).filter(p => p.status === 'active');
    if (selectedProfessionalFilter === 'all') return list;
    return list.filter(p => p.id === selectedProfessionalFilter);
  }, [professionals, selectedProfessionalFilter]);

  const hourToMinutes = (timeStr: string): number => {
    if (!timeStr) return 0;
    const [h, m] = timeStr.split(':').map(Number);
    return h * 60 + (m || 0);
  };

  const timeSlots = useMemo(() => {
    const slots: string[] = [];
    for (let h = 7; h < 21; h++) {
      slots.push(`${h.toString().padStart(2, '0')}:00`);
      slots.push(`${h.toString().padStart(2, '0')}:30`);
    }
    return slots;
  }, []);

  const handleBookSlot = (professionalId: string, timeStr: string, intervalMin: number = 30) => {
    const [h, m] = timeStr.split(':').map(Number);
    const date = new Date(currentDate);
    date.setHours(h);
    date.setMinutes(m);
    
    // Calculate end time
    const endMinutes = h * 60 + m + intervalMin;
    const endH = Math.floor(endMinutes / 60);
    const endM = endMinutes % 60;
    const endTimeStr = `${endH.toString().padStart(2, '0')}:${endM.toString().padStart(2, '0')}`;

    setInitialAppointmentData({
      professionalId,
      date,
      startTime: timeStr,
      endTime: endTimeStr,
    });
    setIsAddOpen(true);
  };

  const renderDayViewByProfessional = () => {
    const dayOfWeek = currentDate.getDay(); // 0 is Sunday, 1 is Monday, etc.

    if (activeProfessionals.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center h-[400px] border border-dashed rounded-lg bg-card p-6 text-center">
          <Users className="h-12 w-12 text-muted-foreground mb-4" />
          <h3 className="text-lg font-bold">Nenhum médico ativo cadastrado</h3>
          <p className="text-muted-foreground text-sm max-w-sm mt-1">
            Cadastre ou ative médicos/profissionais no módulo de Médicos para visualizar suas agendas aqui.
          </p>
        </div>
      );
    }

    return (
      <div className="border rounded-lg bg-card shadow-sm overflow-hidden flex flex-col h-[700px]">
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse table-fixed">
            <thead className="sticky top-0 z-30 bg-muted/95 border-b backdrop-blur">
              <tr>
                <th className="w-24 p-3 text-center text-xs font-bold text-muted-foreground uppercase border-r sticky left-0 bg-muted/95 z-40">
                  Horário
                </th>
                {activeProfessionals.map((prof) => (
                  <th key={prof.id} className="min-w-[220px] p-3 text-left border-r last:border-r-0">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-primary truncate leading-tight flex items-center gap-1.5">
                        <div className="h-2 w-2 rounded-full bg-emerald-500" />
                        {prof.fullName}
                      </span>
                      <span className="text-[11px] font-medium text-muted-foreground truncate mt-0.5">
                        {prof.specialty || "Clínico Geral"} • CRM {prof.crm || "N/A"}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {timeSlots.map((time) => {
                const slotMin = hourToMinutes(time);
                const slotEndMin = slotMin + 30;

                return (
                  <tr key={time} className="hover:bg-muted/5 transition-colors">
                    <td className="p-2.5 text-center text-xs font-mono font-bold text-muted-foreground border-r sticky left-0 bg-card z-20 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)]">
                      {time}
                    </td>
                    
                    {activeProfessionals.map((prof) => {
                      const av = prof.availability?.[dayOfWeek];
                      const isAvailableDay = av?.active === true;
                      let isDoctorAvailable = false;
                      
                      if (isAvailableDay && av) {
                        const startMin = hourToMinutes(av.start);
                        const endMin = hourToMinutes(av.end);
                        isDoctorAvailable = slotMin >= startMin && slotMin < endMin;
                      }

                      const dayApps = appointments.filter(app => 
                        app.professionalId === prof.id && 
                        isSameDay(app.startTime.toDate(), currentDate)
                      );

                      const startingApp = dayApps.find(app => {
                        const start = app.startTime.toDate();
                        const appStartMin = start.getHours() * 60 + start.getMinutes();
                        return appStartMin >= slotMin && appStartMin < slotEndMin;
                      });

                      if (startingApp) {
                        const appEnd = startingApp.endTime.toDate();
                        const appStart = startingApp.startTime.toDate();
                        const durationMin = (appEnd.getTime() - appStart.getTime()) / 60000;
                        const rowSpan = Math.max(1, Math.ceil(durationMin / 30));

                        return (
                          <td 
                            key={prof.id} 
                            rowSpan={rowSpan} 
                            className="p-1 border-r last:border-r-0 align-top"
                          >
                            <div
                              onClick={() => { setSelectedAppointment(startingApp); setIsDetailsOpen(true); }}
                              className={cn(
                                "w-full h-full p-2.5 rounded border-l-4 shadow-sm cursor-pointer text-left transition-all hover:ring-2 hover:ring-primary/20 flex flex-col justify-between",
                                STATUS_CONFIG[startingApp.status].bg,
                                STATUS_CONFIG[startingApp.status].border,
                                STATUS_CONFIG[startingApp.status].color
                              )}
                              style={{ minHeight: `${rowSpan * 45 - 8}px` }}
                            >
                              <div className="font-bold text-xs truncate leading-tight">{startingApp.patientName}</div>
                              <div className="flex flex-wrap items-center justify-between gap-1 mt-1.5 text-[10px] opacity-90 font-medium">
                                <div className="flex items-center gap-1 shrink-0">
                                  <Clock className="h-3 w-3" />
                                  <span>{format(appStart, 'HH:mm')} - {format(appEnd, 'HH:mm')}</span>
                                </div>
                                <Badge variant="outline" className={cn("text-[9px] py-0 px-1 border-current uppercase tracking-wider scale-90 origin-right shrink-0", STATUS_CONFIG[startingApp.status].color)}>
                                  {STATUS_CONFIG[startingApp.status].label}
                                </Badge>
                              </div>
                              {startingApp.serviceName && (
                                <div className="text-[9px] font-bold uppercase tracking-wide opacity-75 mt-1 border-t pt-1 border-current/10 truncate">
                                  {startingApp.serviceName}
                                </div>
                              )}
                            </div>
                          </td>
                        );
                      }

                      const isCovered = dayApps.some(app => {
                        const start = app.startTime.toDate();
                        const end = app.endTime.toDate();
                        const appStartMin = start.getHours() * 60 + start.getMinutes();
                        const appEndMin = end.getHours() * 60 + end.getMinutes();
                        return appStartMin < slotMin && appEndMin > slotMin;
                      });

                      if (isCovered) {
                        return null;
                      }

                      return (
                        <td key={prof.id} className="p-1 border-r last:border-r-0 align-middle">
                          {isDoctorAvailable ? (
                            <button
                              onClick={() => handleBookSlot(prof.id, time, av?.intervalMinutes || 30)}
                              className="w-full h-full min-h-[40px] flex items-center justify-center gap-1.5 py-1.5 px-3 rounded text-xs font-semibold border border-dashed border-emerald-300 bg-emerald-500/5 text-emerald-600 dark:border-emerald-800 dark:bg-emerald-500/5 dark:text-emerald-400 hover:bg-emerald-500/10 hover:border-emerald-400 dark:hover:border-emerald-600 transition-all cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>{time}</span>
                            </button>
                          ) : (
                            <div className="w-full h-full min-h-[40px] flex items-center justify-center py-1.5 px-3 rounded text-xs font-medium text-muted-foreground/40 bg-muted/20 dark:bg-muted/10 select-none">
                              <span>Sem agenda</span>
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 h-full flex flex-col">
      <AddAppointmentDialog open={isAddOpen} onOpenChange={setIsAddOpen} initialData={initialAppointmentData} />
      {selectedAppointment && (
        <AppointmentDetailsDialog 
          open={isDetailsOpen} 
          onOpenChange={setIsDetailsOpen} 
          appointment={selectedAppointment} 
        />
      )}

      <header className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight text-primary">Agenda Interativa</h1>
          <p className="text-muted-foreground">Gerencie consultas, procedimentos e fluxos de atendimento.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="flex items-center bg-muted/50 p-1 rounded-lg border">
            <Button 
              variant={viewMode === 'month' ? 'secondary' : 'ghost'} 
              size="sm" 
              className="h-8 text-xs" 
              onClick={() => setViewMode('month')}
            >Mês</Button>
            <Button 
              variant={viewMode === 'week' ? 'secondary' : 'ghost'} 
              size="sm" 
              className="h-8 text-xs" 
              onClick={() => setViewMode('week')}
            >Semana</Button>
            <Button 
              variant={viewMode === 'day' ? 'secondary' : 'ghost'} 
              size="sm" 
              className="h-8 text-xs" 
              onClick={() => setViewMode('day')}
            >Dia</Button>
          </div>

          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" className="h-9 w-9" onClick={prev}><ChevronLeft className="h-4 w-4" /></Button>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="h-9 min-w-[180px] font-bold">
                  <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
                  {viewMode === 'month' ? format(currentDate, 'MMMM yyyy', { locale: ptBR }) : 
                   viewMode === 'week' ? `Semana ${format(startOfWeek(currentDate), 'dd/MM')} - ${format(endOfWeek(currentDate), 'dd/MM')}` :
                   format(currentDate, "dd 'de' MMMM", { locale: ptBR })}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="center">
                <Calendar 
                  mode="single" 
                  selected={currentDate} 
                  onSelect={(d) => d && setCurrentDate(d)} 
                  initialFocus 
                  locale={ptBR} 
                />
              </PopoverContent>
            </Popover>
            <Button variant="outline" size="icon" className="h-9 w-9" onClick={next}><ChevronRight className="h-4 w-4" /></Button>
          </div>

          <Button variant="outline" size="sm" onClick={goToToday} className="h-9 font-bold px-4">Hoje</Button>
          
          <Button onClick={() => { setInitialAppointmentData(undefined); setIsAddOpen(true); }} className="h-9 font-bold">
            <Plus className="mr-2 h-4 w-4" /> Novo Agendamento
          </Button>
        </div>
      </header>

      <div className="flex flex-col xl:flex-row gap-6 flex-1 min-h-0">
        {/* Painel Esquerdo: Mini Calendário e Legenda */}
        <aside className="w-full xl:w-72 shrink-0 space-y-4">
          <Card className="shadow-sm border border-primary/10 overflow-hidden">
            <CardHeader className="p-3 pb-0">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <CalendarIcon className="h-4 w-4 text-primary" /> Mini Calendário
              </CardTitle>
            </CardHeader>
            <CardContent className="p-2 flex justify-center">
              <Calendar 
                mode="single" 
                selected={currentDate} 
                onSelect={(d) => d && setCurrentDate(d)} 
                locale={ptBR} 
                className="w-full p-1"
              />
            </CardContent>
          </Card>

          <Card className="shadow-sm border border-primary/10 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-primary" /> Filtrar por Profissional
            </h4>
            <Select 
              value={selectedProfessionalFilter} 
              onValueChange={setSelectedProfessionalFilter}
            >
              <SelectTrigger className="w-full text-xs h-9 bg-background">
                <SelectValue placeholder="Todos os Médicos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs font-semibold">
                  👥 Todos os Profissionais ({professionals.filter(p => p.status === 'active').length})
                </SelectItem>
                {professionals
                  .filter(p => p.status === 'active')
                  .map(p => (
                    <SelectItem key={p.id} value={p.id} className="text-xs">
                      {p.fullName} ({p.specialty || 'Geral'})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Card>

          <Card className="shadow-sm border border-primary/10 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-primary" /> Status dos Agendamentos
            </h4>
            <div className="grid grid-cols-1 gap-2">
              {Object.entries(STATUS_CONFIG).map(([key, config]) => (
                <div key={key} className="flex items-center gap-2 text-xs font-medium text-foreground/80">
                  <div className={cn("h-3 w-3 rounded-full shrink-0", config.bg, "border", config.border)} />
                  <span>{config.label}</span>
                </div>
              ))}
            </div>
          </Card>
        </aside>

        {/* Área Principal da Agenda */}
        <main className="flex-1 min-w-0">
          {viewMode === 'month' && renderMonthView()}
          {viewMode === 'week' && renderTimeGrid()}
          {viewMode === 'day' && renderDayViewByProfessional()}
        </main>
      </div>
    </div>
  );
}

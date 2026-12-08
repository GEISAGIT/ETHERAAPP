'use client';

import { Timestamp } from 'firebase/firestore';

export type IncomeTransaction = {
  id: string;
  userId: string;
  createdByName: string;
  date: Timestamp;
  description: string;
  amount: number;
  type: 'income';
  category: string;
  notes?: string;
  receiptUrl?: string;
  updatedAt?: Timestamp;
  updatedBy?: string;
}

export type ExpenseTransaction = {
  id:string;
  userId: string;
  createdByName: string;
  date: Timestamp;
  description: string;
  amount: number;
  type: 'expense';
  category: string;
  costType?: 'fixed' | 'variable';
  notes?: string;
  receiptUrl?: string;
  boletoUrl?: string;
  boletoId?: string;
  contractId?: string;
  recurringDueDate?: string;
  recurringKey?: string;
  updatedAt?: Timestamp;
  updatedBy?: string;
  fullCategoryPath?: {
    group: string;
    category: string;
    description: string;
  }
}

export type Transaction = IncomeTransaction | ExpenseTransaction;

export type Budget = {
  id: string;
  name: string;
  amount: number;
  spent: number;
};

export type IncomeCategory = {
  id: string;
  name: string;
  description?: string;
};

export interface ExpenseSubCategory {
  id: string;
  name: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  subCategories: ExpenseSubCategory[];
}

export interface ExpenseCategoryGroup {
  id: string;
  name: string;
  categories: ExpenseCategory[];
}

export type CrudActions = {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
};

export type Permissions = {
  // Financeiro
  dashboard: CrudActions;
  transactions: CrudActions;
  payouts?: CrudActions;
  contracts: CrudActions;
  expenses: CrudActions;
  budgets: CrudActions;
  reports: CrudActions;
  apiBank: CrudActions;
  // RH
  timeTracking: CrudActions;
  employees: CrudActions;
  hrTimesheet: CrudActions;
  // Suprimentos
  suppliesStock: CrudActions;
  stockCategories: CrudActions;
  addresses: CrudActions;
  // Operacional
  activities: CrudActions;
  patients: CrudActions;
  calendar: CrudActions;
  consultations: CrudActions;
  professionals: CrudActions;
  specialties: CrudActions;
  // Administração
  upload: CrudActions;
  userManagement: CrudActions;
  // Geral
  home: CrudActions;
  profile: CrudActions;
  settings: CrudActions;
};

export type UserStatus = 'pending' | 'active' | 'rejected';

export type UserProfile = {
    uid: string;
    displayName: string;
    email: string;
    photoURL?: string;
    role: 'admin' | 'user';
    status: UserStatus;
    createdAt: Timestamp;
    permissions: Permissions;
    mustChangePassword?: boolean;
    statusText?: string;
    id?: string;
}

export type UserManagement = Omit<UserProfile, 'permissions'>;

export type Role = {
  id: 'admin' | 'user';
  permissions: Permissions;
};

export type MenuItemKey = keyof Permissions;

export type ContractStatus = 'active' | 'cancelled' | 'expired';

export type ContractBoletoStatus = 'pending' | 'paid';

export type ContractBoleto = {
  id: string; // `${contractId}_${originalDueDate}`
  contractId: string;
  contractName: string;
  originalDueDate: string; // 'yyyy-MM-dd'
  dueDate: Timestamp;
  amount: number;
  boletoUrl?: string;
  boletoFileName?: string;
  digitableLine?: string;
  notes?: string;
  status: ContractBoletoStatus;
  expenseId?: string;
  paidAt?: Timestamp;
  userId: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  updatedBy?: string;
};

export type Contract = {
  id: string;
  userId: string;
  name: string;
  description?: string;
  type: 'fixed' | 'variable';
  amount?: number;
  status: ContractStatus;
  paymentFrequency: 'monthly' | 'bimonthly' | 'quarterly' | 'semiannually' | 'annually';
  paymentDueDate?: number;
  expirationDate?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  fullCategoryPath?: {
    group: string;
    category: string;
    description: string;
  }
};

export type EmployeeStatus = 'active' | 'inactive' | 'on_leave';
export type EmployeeRegime = 'CLT' | 'PJ' | 'intern' | 'other';
export type OvertimePolicy = 'overtime' | 'time_bank';
export type WorkStatus = 'regular' | 'temporary' | 'probation' | 'inactive';
export type WorkScheduleType = '5x2' | '6x1' | '12x36' | 'custom';

export interface DailySchedule {
  workDay: boolean;
  start: string; // HH:mm
  end: string;
  lunchStart: string;
  lunchEnd: string;
}

export interface WorkSchedule {
  type: WorkScheduleType;
  days: Record<number, DailySchedule>; // 0 (Dom) a 6 (Sab)
}

export type AdjustmentType = 'absence' | 'medical_certificate' | 'holiday' | 'day_off' | 'compensation' | 'bank_reset' | 'bank_payout' | 'other';

export interface EmployeeDiscount {
  id: string;
  name: string;
  percentage: number;
}

export interface TimeAdjustment {
  id: string;
  date: Timestamp;
  type: AdjustmentType;
  description: string;
  hoursToAcknowledge?: number;
  minutesToAcknowledge?: number;
  attachmentUrl?: string;
  attachmentName?: string;
}

export interface CompensationRecord {
  id: string;
  date?: Timestamp;
  startDate?: Timestamp;
  endDate?: Timestamp;
  type: 'date' | 'period';
  description: string;
}

export interface EmployeeDocument {
  id: string;
  name: string;
  url: string;
  uploadedAt: Timestamp;
}

export type Employee = {
  id: string;
  userId: string;
  fullName: string;
  cpf: string;
  email?: string;
  phone?: string;
  position?: string;
  department?: string;
  hireDate?: Timestamp;
  dismissalDate?: Timestamp;
  status: EmployeeStatus;
  regimeType: EmployeeRegime;
  overtimePolicy: OvertimePolicy;
  workSchedule?: WorkSchedule;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  registrationNumber?: string;
  pisPasep?: string;
  ctps?: string;
  workStatus?: WorkStatus;
  discounts?: EmployeeDiscount[];
  experienceEndDate?: Timestamp;
  adjustments?: TimeAdjustment[];
  compensations?: CompensationRecord[];
  vacationExpirationDate?: Timestamp;
  documents?: EmployeeDocument[];
};

export type AttendanceType = 'clock_in' | 'clock_out' | 'break_start' | 'break_end';

export type AttendanceRecord = {
  id: string;
  employeeId: string;
  employeeName: string;
  timestamp: Timestamp;
  type: AttendanceType;
  photoUrl?: string;
  location?: {
    latitude: number;
    longitude: number;
  };
  manual?: boolean;
  notes?: string;
  updatedBy?: string;
  updatedByName?: string;
};

export type TimeClockEntry = {
  id: string;
  userId: string;
  userName: string;
  timestamp: Timestamp;
  type: 'entrada' | 'saida_almoco' | 'volta_almoco' | 'saida';
  dateStr: string;
}

export type StorageLocation = {
  id: string;
  userId: string;
  name: string;
  description?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type Address = StorageLocation;

export type StockItem = {
  id: string;
  code: string;
  name: string;
  category: string;
  subCategory?: string;
  derivation?: string;
  quantity: number;
  minQuantity: number;
  unit: string;
  locationId: string;
  locationName?: string;
  batch?: string;
  supplier?: string;
  manufacturingDate?: Timestamp;
  expiryDate?: Timestamp;
  lastRestock?: Timestamp;
  updatedAt: Timestamp;
  updatedBy: string;
  vialVolume?: string;
  doseVolume?: number;
}

export interface StockOption {
  id: string;
  name: string;
}

export interface StockSubCategory {
  id: string;
  name: string;
  options: StockOption[];
}

export interface StockCategory {
  id: string;
  name: string;
  subCategories: StockSubCategory[];
}

export type CoraToken = {
    userId: string;
    accessToken: string;
    refreshToken: string;
    expiresAt: Timestamp;
    scope: string;
    tokenType: string;
};

export type CoraAccountData = {
  agency: string;
  accountNumber: string;
  accountDigit: string;
  bankCode: string;
  bankName: string;
};

export type CoraStatementEntry = {
  id: string;
  type: 'CREDIT' | 'DEBIT';
  amount: number;
  createdAt: string;
  transaction: {
    description: string;
    counterParty?: { name: string };
  };
};

export type CoraStatement = {
  entries: CoraStatementEntry[];
};

export type CoraInvoiceRequestBody = {
    code?: string;
    customer: {
        name: string;
        email: string;
        document: { identity: string; type: 'CPF' | 'CNPJ' };
        address: { street: string; number: string; district: string; city: string; state: string; zip_code: string; complement?: string };
    };
    services: Array<{ name: string; description: string; amount: number }>;
    payment_terms: { due_date: string };
    payment_forms: Array<'BANK_SLIP' | 'PIX'>;
};

export type CoraInvoiceResponse = {
    id: string;
    bank_slip?: { digitable_line: string; barcode: string; url: string };
    pix?: { emv: string; image_url?: string };
    payment_options?: { bank_slip?: { url: string }, pix?: { emv: string; image_url?: string } };
};

export type CoraPaymentInitiationResponse = {
    id: string;
    status: string;
    amount: number;
    creditor: { name: string };
};

export type ActivityStatus = 'pending' | 'in_progress' | 'waiting_validation' | 'completed' | 'rework';
export type ActivityPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface ActivityHistoryItem {
  content: string;
  timestamp: Timestamp;
  userName: string;
  userId: string;
}

export type Activity = {
  id: string;
  title: string;
  description: string;
  status: ActivityStatus;
  priority: ActivityPriority;
  requesterId: string;
  requesterName: string;
  assigneeId?: string;
  assigneeName?: string;
  isPrivate?: boolean;
  viewerIds?: string[];
  deadline?: Timestamp;
  startDescription?: string;
  completionDescription?: string;
  rejectionReason?: string;
  history?: ActivityHistoryItem[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type PatientStatus = 'active' | 'inactive' | 'death';
export type Gender = 'male' | 'female' | 'other' | 'not_informed';
export type BloodType = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export type Patient = {
  id: string;
  fullName: string;
  cpf: string;
  rg?: string;
  birthDate: Timestamp;
  gender: Gender;
  bloodType?: BloodType;
  motherName?: string;
  // Contact
  email?: string;
  phone: string;
  // Address
  address: {
    zipCode: string;
    street: string;
    number: string;
    complement?: string;
    district: string;
    city: string;
    state: string;
  };
  // Clinical
  allergies?: string;
  chronicConditions?: string;
  clinicalNotes?: string;
  // Health Insurance
  insurance?: {
    provider: string;
    plan?: string;
    cardNumber?: string;
    expirationDate?: Timestamp;
  };
  // Emergency
  emergencyContact?: {
    name: string;
    relation: string;
    phone: string;
  };
  status: PatientStatus;
  isPreRegistration?: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
};

export type AppointmentStatus = 'scheduled' | 'confirmed' | 'arrived' | 'in_progress' | 'finished' | 'cancelled' | 'no_show';

export type Appointment = {
  id: string;
  patientId: string;
  patientName: string;
  patientPhone?: string;
  professionalId: string;
  professionalName: string;
  serviceName: string;
  serviceValue?: number;
  sellerProfessionalId?: string;
  sellerProfessionalName?: string;
  startTime: Timestamp;
  endTime: Timestamp;
  status: AppointmentStatus;
  notes?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
};

export type ConsultationStatus = 'draft' | 'completed';

export type Consultation = {
  id: string;
  patientId: string;
  patientName: string;
  appointmentId: string;
  professionalId: string;
  professionalName: string;
  date: Timestamp;
  anamnesis: {
    chiefComplaint: string;
    historyOfPresentIllness: string;
    pastMedicalHistory: string;
    familyHistory: string;
    socialHistory: string;
  };
  vitals?: {
    bloodPressure?: string;
    heartRate?: string;
    temperature?: string;
    weight?: string;
    height?: string;
  };
  physicalExam: string;
  diagnosis: string;
  prescription: string;
  labExamsRequested?: string;
  reportsAndCertificates?: string;
  referrals?: string;
  productsUsed?: { id: string; name: string; qty: number; unitPrice?: number }[];
  evolution: string;
  status: ConsultationStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type ProfessionalStatus = 'active' | 'inactive';

export type ProfessionalAvailabilityDay = {
  active: boolean;
  start: string; // HH:mm
  end: string;   // HH:mm
  interval: number; // minutes
};

export type ProfessionalAvailability = Record<number, ProfessionalAvailabilityDay>;

export type Professional = {
  id: string;
  fullName: string;
  cpf?: string;
  email?: string;
  phone?: string;
  crm?: string; // Legacy / combined register field
  council?: string; // e.g. CRM, CRO, CRP, COREN, CREFITO, RMS, etc.
  councilNumber?: string;
  councilState?: string;
  rqe?: string;
  specialty?: string;
  status: ProfessionalStatus;
  userId?: string;
  availability?: ProfessionalAvailability;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type Specialty = {
  id: string;
  name: string;
  description?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type PayoutCalculationType = 'percentage' | 'fixed';
export type PayoutRole = 'execution' | 'sale';
export type PayoutStatus = 'pending' | 'paid';

export type PayoutServiceRule = {
  id: string;
  serviceName: string;
  role: PayoutRole;
  type: PayoutCalculationType;
  value: number;
};

export type ProfessionalPayoutConfig = {
  id: string; // professionalId
  professionalId: string;
  professionalName: string;
  linkedUserId?: string;
  linkedUserEmail?: string;
  pixKey?: string;
  executionEnabled: boolean;
  executionType: PayoutCalculationType;
  executionValue: number;
  saleEnabled: boolean;
  saleType: PayoutCalculationType;
  saleValue: number;
  serviceRules?: PayoutServiceRule[];
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  updatedBy?: string;
};

export type ProfessionalPayout = {
  id: string;
  professionalId: string;
  professionalName: string;
  linkedUserId?: string;
  linkedUserEmail?: string;
  appointmentId?: string;
  patientId?: string;
  patientName?: string;
  serviceName: string;
  serviceDate: Timestamp;
  role: PayoutRole;
  serviceAmount: number;
  calculationType: PayoutCalculationType;
  calculationRate: number;
  payoutAmount: number;
  status: PayoutStatus;
  paidAt?: Timestamp;
  paymentMethod?: string;
  expenseId?: string;
  notes?: string;
  manual?: boolean;
  createdAt?: Timestamp;
  createdBy?: string;
  createdByName?: string;
  updatedAt?: Timestamp;
  updatedBy?: string;
};



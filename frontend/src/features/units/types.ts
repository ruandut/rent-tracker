export type RentalUnit = {
  id: number;
  name: string;
  address: string;
  /** Who the unit's invoices are made out to. */
  tenant_name: string;
  tenant_email: string;
  notes: string;
  is_active: boolean;
  income: number;
  expense: number;
};

export type UnitForm = {
  name: string;
  address: string;
  tenant_name: string;
  tenant_email: string;
  notes: string;
  is_active: boolean;
};

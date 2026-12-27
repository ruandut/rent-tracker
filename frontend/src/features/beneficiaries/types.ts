export type Beneficiary = {
  id: number;
  name: string;
  relationship: string;
  notes: string;
  paid: number;
  received: number;
  count: number;
};

export type BeneficiaryForm = { name: string; relationship: string; notes: string };

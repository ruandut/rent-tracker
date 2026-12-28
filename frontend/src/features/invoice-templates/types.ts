/** Who a unit's invoices come from and where its tenant pays, printed on its invoice PDFs. */
export type InvoiceTemplate = {
  id: number;
  name: string;
  /** Used for units no other template names, and for the owner's invoice. */
  is_default: boolean;
  rental_units: number[];
  from_name: string;
  from_address: string;
  email: string;
  phone: string;
  bank_name: string;
  account_holder: string;
  account_number: string;
  branch_code: string;
  account_type: string;
  footer: string;
  has_payment_details: boolean;
};

export type InvoiceTemplateForm = Omit<InvoiceTemplate, "id" | "has_payment_details">;

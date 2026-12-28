import { useState } from "react";

/** A form's values, and `set` to change one of them. */
export function useForm<Form>(initial: () => Form) {
  const [form, setForm] = useState(initial);
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((now) => ({ ...now, [key]: value }));
  return { form, set, setForm };
}

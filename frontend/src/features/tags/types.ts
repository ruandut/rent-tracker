export type Tag = {
  id: number;
  name: string;
  color: string;
  is_system: boolean;
  total: number;
  count: number;
};

export type TagForm = { name: string; color: string };

import { useFiltered } from "@/lib/queries";

import type { Dashboard } from "./types";

export const useDashboard = () => useFiltered<Dashboard>("dashboard");

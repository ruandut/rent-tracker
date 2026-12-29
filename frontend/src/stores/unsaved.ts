import { useEffect } from "react";
import { create } from "zustand";

/** Whether the screen holds work that isn't saved. Switching realm asks first, because it
 * replaces the screen without leaving the page, which the router can't stop. */
export const useUnsaved = create<{ unsaved: boolean }>()(() => ({ unsaved: false }));

/** Says so for as long as the component is on screen and `unsaved` holds. */
export function useMarkUnsaved(unsaved: boolean) {
  useEffect(() => {
    useUnsaved.setState({ unsaved });
    return () => useUnsaved.setState({ unsaved: false });
  }, [unsaved]);
}

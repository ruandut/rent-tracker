import { useSidebar } from "@/components/ui/sidebar";

/** On a phone the sidebar is a drawer over the page, so choosing a link should dismiss it. */
export function useCloseOnMobile() {
  const { isMobile, setOpenMobile } = useSidebar();
  return () => {
    if (isMobile) setOpenMobile(false);
  };
}

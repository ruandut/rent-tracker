import { toast } from "sonner";

/** Copies text and says so, or what to do when the browser won't let it. */
export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Couldn't copy. Select it and copy it yourself.");
  }
}

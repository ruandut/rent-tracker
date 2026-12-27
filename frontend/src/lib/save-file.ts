/** Hands the browser a file to save under `name`. */
export function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers start the download after click() returns, and need the URL until then.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

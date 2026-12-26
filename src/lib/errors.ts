import { toast } from "sonner";
import { ApiError } from "./api";

export function toastApiError(error: unknown, fallback = "L’action n’a pas pu aboutir."): void {
  if (error instanceof ApiError) {
    if (error.fields) {
      const first = Object.values(error.fields)[0];
      if (first && first !== error.message) {
        toast.error(error.message, { description: first });
        return;
      }
    }
    toast.error(error.message);
    return;
  }
  if (error instanceof Error) {
    toast.error(error.message);
    return;
  }
  toast.error(fallback);
}

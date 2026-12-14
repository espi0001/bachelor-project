/** Makes an image the product's main image in Instant and reloads the page data. Shared by the Fix dialog and the extra images' button. */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { chooseMainImage } from "./actions";

export function useChooseMainImage(productId: string) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** True when the image is now the main image. On failure `error` holds a message for the user. */
  async function choose(imageId: string): Promise<boolean> {
    setError(null);
    setIsPending(true);
    try {
      const result = await chooseMainImage(productId, imageId);
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      router.refresh();
      return true;
    } catch {
      // The call itself failed (e.g. lost connection or the app was redeployed).
      setError("Could not reach the server. Try again.");
      return false;
    } finally {
      setIsPending(false);
    }
  }

  return { choose, isPending, error, clearError: () => setError(null) };
}

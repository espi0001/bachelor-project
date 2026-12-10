'use client';
/** "Choose as main image" on a product image: moves it first in Instant and reloads the images in the new order. */

import { useRouter } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { chooseMainImage } from "./actions";

export function ChooseMainImageButton({ productId, imageId }: { productId: string; imageId: string }) {
  const router = useRouter();
  return (
    <ActionButton
      action={chooseMainImage.bind(null, productId, imageId)}
      variant="secondary"
      label="Choose as main image"
      pendingLabel="Choosing…"
      onResult={(result) => {
        if (result.ok) router.refresh();
      }}
    />
  );
}

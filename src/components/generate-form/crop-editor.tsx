'use client';
/**
 * The "Choose what the AI focuses on" view in the generate dialog: a large view of the chosen source image with a frame
 * the user drags or resizes, so only the area inside it is sent to the AI. The source image itself is never changed.
 */

import Image from "next/image";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { DialogStep } from "@/components/generate-form/dialog-step";
import { areaStyle, FULL_IMAGE, MIN_CROP_SIDE, type CropArea } from "@/lib/source-image";

const CORNERS = ["topLeft", "topRight", "bottomRight", "bottomLeft"] as const;
type Corner = (typeof CORNERS)[number];

/** Where each corner is, how its handle is turned (the design draws only the top left one) and where it sits. */
const CORNER_INFO: Record<
  Corner,
  { label: string; isRight: boolean; isBottom: boolean; rotate: number; position: string }
> = {
  topLeft: { label: "top left", isRight: false, isBottom: false, rotate: 0, position: "-top-2 -left-2" },
  topRight: { label: "top right", isRight: true, isBottom: false, rotate: 90, position: "-top-2 -right-2" },
  bottomRight: { label: "bottom right", isRight: true, isBottom: true, rotate: 180, position: "-right-2 -bottom-2" },
  bottomLeft: { label: "bottom left", isRight: false, isBottom: true, rotate: 270, position: "-bottom-2 -left-2" },
};

/** How far one arrow key press moves the frame or a corner, as a share of the image. Shift moves ten times as far. */
const KEY_STEP = 0.01;

/** What a drag started from: where the pointer was, and the frame at that moment. */
type Drag = { kind: "move" | Corner; startX: number; startY: number; start: CropArea };

export function CropEditor({
  imageUrl,
  isLocal,
  imageLabel,
  width,
  height,
  initialCrop,
  onUse,
  onCancel,
}: {
  imageUrl: string;
  /** True for a blob: link to a file on the device, which the image optimizer cannot fetch. */
  isLocal: boolean;
  /** Which image the focus area is set on, e.g. "Image 1". */
  imageLabel: string;
  /** The image's size in pixels, when known. Otherwise it is read from the image once it has loaded. */
  width: number | null;
  height: number | null;
  /** The crop saved earlier for this image, or null for the whole image. */
  initialCrop: CropArea | null;
  /** Called with the chosen area, or null when the frame covers the whole image. */
  onUse: (crop: CropArea | null) => void;
  onCancel: () => void;
}) {
  const [crop, setCrop] = useState<CropArea>(initialCrop ?? FULL_IMAGE);
  // Read from the loaded image when the size is not known in advance. Only then is the image loaded unoptimized, so
  // the size read is the file's own and not a resized copy's.
  const [loadedSize, setLoadedSize] = useState<{ width: number; height: number } | null>(null);
  // Read out to screen readers. Set only when a key moves the frame or a drag ends: during a drag the size changes on
  // every pointer move, which would be far too much to hear.
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const imageBoxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);

  const knownSize = width && height ? { width, height } : null;
  const size = knownSize ?? loadedSize;
  const imageRatio = size ? size.width / size.height : 1;
  const cropPixels = size ? pixelsOf(crop, size) : null;

  /** The frame after the pointer or a key moved it, or one of its corners (`kind`), by (dx, dy) in shares of the image. */
  function movedFrame(kind: Drag["kind"], start: CropArea, dx: number, dy: number): CropArea {
    if (kind === "move") {
      return {
        ...start,
        x: clamp(start.x + dx, 0, 1 - start.width),
        y: clamp(start.y + dy, 0, 1 - start.height),
      };
    }
    const { isRight, isBottom } = CORNER_INFO[kind];
    // The opposite corner stays put; the dragged corner follows the pointer.
    const anchorX = isRight ? start.x : start.x + start.width;
    const anchorY = isBottom ? start.y : start.y + start.height;
    const pointX = clamp((isRight ? start.x + start.width : start.x) + dx, 0, 1);
    const pointY = clamp((isBottom ? start.y + start.height : start.y) + dy, 0, 1);
    // Room from the anchor to the image edge in the direction the corner points.
    const roomX = isRight ? 1 - anchorX : anchorX;
    const roomY = isBottom ? 1 - anchorY : anchorY;
    const width = clamp(isRight ? pointX - anchorX : anchorX - pointX, MIN_CROP_SIDE, roomX);
    const height = clamp(isBottom ? pointY - anchorY : anchorY - pointY, MIN_CROP_SIDE, roomY);
    return { x: isRight ? anchorX : anchorX - width, y: isBottom ? anchorY : anchorY - height, width, height };
  }

  function handlePointerDown(e: PointerEvent<HTMLElement>, kind: Drag["kind"]) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    drag.current = { kind, startX: e.clientX, startY: e.clientY, start: crop };
  }

  function handlePointerMove(e: PointerEvent<HTMLElement>) {
    const current = drag.current;
    const box = imageBoxRef.current?.getBoundingClientRect();
    if (!current || !box) return;
    const dx = (e.clientX - current.startX) / box.width;
    const dy = (e.clientY - current.startY) / box.height;
    setCrop(movedFrame(current.kind, current.start, dx, dy));
  }

  function handlePointerUp() {
    if (drag.current && size) setAnnouncement(announcementOf(crop, size));
    drag.current = null;
  }

  // Shared by the frame and each corner: once a drag has started on one of them, it follows the pointer from there.
  const followDrag = { onPointerMove: handlePointerMove, onPointerUp: handlePointerUp, onPointerCancel: handlePointerUp };

  /** Arrow keys move the frame, or the corner that has focus, so the crop works without a mouse. */
  function handleKeyDown(e: KeyboardEvent<HTMLElement>, kind: Drag["kind"]) {
    const step = e.shiftKey ? KEY_STEP * 10 : KEY_STEP;
    const delta =
      e.key === "ArrowLeft" ? [-step, 0]
      : e.key === "ArrowRight" ? [step, 0]
      : e.key === "ArrowUp" ? [0, -step]
      : e.key === "ArrowDown" ? [0, step]
      : null;
    if (!delta) return;
    e.preventDefault();
    const next = movedFrame(kind, crop, delta[0], delta[1]);
    setCrop(next);
    if (size) setAnnouncement(announcementOf(next, size));
  }

  function reset() {
    setCrop(FULL_IMAGE);
    if (size) setAnnouncement(announcementOf(FULL_IMAGE, size));
  }

  const isFullImage = crop.x <= 0 && crop.y <= 0 && crop.width >= 1 && crop.height >= 1;

  return (
    <DialogStep
      top={
        <>
          <p className="typography-label text-primary">{imageLabel}</p>
          <p className="typography-body-sm text-secondary">
            This does not crop your product image. Drag the frame or its corners to mark the part the AI looks at when
            it makes the new image.
          </p>
        </>
      }
      bottom={
        <>
          <p className="rounded-lg bg-subtle p-4 typography-body-sm text-secondary">
            Your product image stays as it is. You can change the focus area again before you generate.
          </p>
        </>
      }
      footer={
        <div className="flex flex-wrap items-center justify-end gap-3">
          <p className="mr-auto typography-body-sm text-secondary">{cropPixels && `Area: ${cropPixels}`}</p>
          {/* Only for screen readers: the size and position after a key press or a drag (see announcement). */}
          <p aria-live="polite" className="sr-only">
            {announcement && `Area: ${announcement}`}
          </p>
          <Button variant="tertiary" onClick={reset}>
            Reset
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={() => onUse(isFullImage ? null : crop)}>Save focus area</Button>
        </div>
      }
    >
      {/* From sm up the canvas fills the space between the intro and the info box, so nothing scrolls. On mobile
          the step scrolls as a whole, so it gets a height of its own. */}
      <div className="h-[55dvh] rounded-lg bg-zinc-900 dark-surface p-4 sm:h-full sm:min-h-60">
        {/* A size container, so the image box below can be as large as fits both its width and height. */}
        <div className="flex size-full items-center justify-center" style={{ containerType: "size" }}>
          {/* Exactly the image's proportions, so the frame's shares of this box are shares of the image. */}
          <div
            ref={imageBoxRef}
            className="relative touch-none select-none"
            style={{ width: `min(100cqw, 100cqh * ${imageRatio})`, aspectRatio: imageRatio }}
          >
            <Image
              src={imageUrl}
              alt={`${imageLabel}, whole image`}
              width={size?.width ?? 1024}
              height={size?.height ?? 1024}
              unoptimized={isLocal || !knownSize}
              draggable={false}
              onLoad={(e) => {
                if (!knownSize) {
                  const img = e.currentTarget;
                  setLoadedSize({ width: img.naturalWidth, height: img.naturalHeight });
                }
              }}
              className="block size-full bg-surface"
            />

            {/* overflow-hidden on the box keeps the dimming shadow to the image. The same darkening as FocusFrame on
                the thumbnails, so the focus area looks the same everywhere. */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div
                className="absolute shadow-[0_0_0_9999px] shadow-zinc-950/50"
                style={areaStyle(crop)}
              />
            </div>

            <div
              role="group"
              aria-label="Focus frame"
              className="absolute rounded-sm border-[1.5px] border-white"
              style={areaStyle(crop)}
            >
              {/* No rule-of-thirds lines (the design has them): they are a photo-crop convention, and user tests showed
                  the view read as cropping. The label says what the frame does instead. Hidden from screen readers:
                  the intro text says it. */}
              <p
                aria-hidden="true"
                className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-sm bg-zinc-950/80 px-2 py-0.5 typography-label-sm whitespace-nowrap text-white"
              >
                AI focuses here
              </p>

              <button
                type="button"
                aria-label="Move frame. Use the arrow keys."
                onPointerDown={(e) => handlePointerDown(e, "move")}
                {...followDrag}
                onKeyDown={(e) => handleKeyDown(e, "move")}
                className="absolute inset-0 cursor-move focus-ring hover:bg-white/10"
              />

              {CORNERS.map((corner) => {
                const info = CORNER_INFO[corner];
                return (
                  <button
                    key={corner}
                    type="button"
                    aria-label={`Resize from the ${info.label} corner. Use the arrow keys.`}
                    onPointerDown={(e) => handlePointerDown(e, corner)}
                    {...followDrag}
                    onKeyDown={(e) => handleKeyDown(e, corner)}
                    // Grows a little on hover, so it is clear the corner can be dragged.
                    className={`absolute size-6 rounded-sm transition-transform hover:scale-125 ${info.position} ${
                      info.isRight === info.isBottom ? "cursor-nwse-resize" : "cursor-nesw-resize"
                    } focus-ring motion-reduce:transition-none`}
                  >
                    {/* Handle · TL from the design (572:2617), turned for the other corners. */}
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                      className="size-6"
                      style={{ rotate: `${info.rotate}deg` }}
                    >
                      <path
                        d="M3 23V11C3 8.87827 3.84285 6.84344 5.34315 5.34315C6.84344 3.84285 8.87827 3 11 3H23"
                        strokeWidth="4"
                        strokeLinecap="round"
                        stroke="white"
                      />
                    </svg>
                  </button>
                );
              })}
            </div>

            {cropPixels && (
              <p
                aria-hidden="true"
                className="pointer-events-none absolute mt-2 rounded-sm bg-zinc-950 px-2 py-0.5 typography-label-sm whitespace-nowrap text-white"
                // Below the frame, or inside its bottom edge when the frame reaches the bottom of the image.
                style={{
                  left: `${crop.x * 100}%`,
                  top: `${(crop.y + crop.height) * 100}%`,
                  translate: crop.y + crop.height > 0.9 ? "0.5rem calc(-100% - 1rem)" : undefined,
                }}
              >
                {cropPixels}
              </p>
            )}
          </div>
        </div>
      </div>
    </DialogStep>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * What screen readers hear about the frame, e.g. "960 × 1200 px, left 120 px, top 80 px". With the position, so moving
 * the frame (which keeps its size) still changes the text and is read out.
 */
function announcementOf(crop: CropArea, size: { width: number; height: number }): string {
  return `${pixelsOf(crop, size)}, left ${Math.round(crop.x * size.width)} px, top ${Math.round(crop.y * size.height)} px`;
}

/** The frame's size in the image's own pixels, e.g. "960 × 1200 px". */
function pixelsOf(crop: CropArea, size: { width: number; height: number }): string {
  return `${Math.round(crop.width * size.width)} × ${Math.round(crop.height * size.height)} px`;
}

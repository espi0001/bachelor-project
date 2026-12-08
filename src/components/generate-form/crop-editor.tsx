'use client';
/**
 * The "Adjust reference area" view in the generate dialog: a large view of the chosen source image with a frame the
 * user drags or resizes, so only the area inside it is sent to the AI.
 */

import Image from "next/image";
import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { DialogStep } from "@/components/generate-form/dialog-step";
import { MIN_CROP_SIDE, type CropArea } from "@/lib/source-image";

const FULL_IMAGE: CropArea = { x: 0, y: 0, width: 1, height: 1 };

/** Width divided by height in pixels. Null is "Free"; "original" is the image's own proportions. */
const ASPECT_RATIOS = [
  { id: "free", label: "Free", ratio: null },
  { id: "square", label: "1:1", ratio: 1 },
  { id: "portrait", label: "4:5", ratio: 4 / 5 },
  { id: "original", label: "Original", ratio: "original" },
] as const;
type AspectRatioId = (typeof ASPECT_RATIOS)[number]["id"];

const CORNERS = ["topLeft", "topRight", "bottomRight", "bottomLeft"] as const;
type Corner = (typeof CORNERS)[number];

const CORNER_INFO: Record<Corner, { label: string; sx: 0 | 1; sy: 0 | 1; rotate: number; position: string }> = {
  topLeft: { label: "top left", sx: 0, sy: 0, rotate: 0, position: "-top-2 -left-2" },
  topRight: { label: "top right", sx: 1, sy: 0, rotate: 90, position: "-top-2 -right-2" },
  bottomRight: { label: "bottom right", sx: 1, sy: 1, rotate: 180, position: "-right-2 -bottom-2" },
  bottomLeft: { label: "bottom left", sx: 0, sy: 1, rotate: 270, position: "-bottom-2 -left-2" },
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
  /** Which image is being cropped, e.g. "Image 1". */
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
  const [aspectRatioId, setAspectRatioId] = useState<AspectRatioId>("free");
  // Read from the loaded image when the size is not known in advance. Only then is the image loaded unoptimized, so
  // the size read is the file's own and not a resized copy's.
  const [loadedSize, setLoadedSize] = useState<{ width: number; height: number } | null>(null);
  const imageBoxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const aspectRatioLabelId = useId();

  const knownSize = width && height ? { width, height } : null;
  const size = knownSize ?? loadedSize;
  // Width over height of the image itself, which turns a pixel ratio into a ratio of shares.
  const imageRatio = size ? size.width / size.height : 1;
  const ratio = ratioOf(aspectRatioId, imageRatio);
  const cropPixels = size ? `${Math.round(crop.width * size.width)} × ${Math.round(crop.height * size.height)} px` : null;

  /** The frame for `kind` after the pointer or a key moved by (dx, dy), in shares of the image. */
  function moved(kind: Drag["kind"], start: CropArea, dx: number, dy: number): CropArea {
    if (kind === "move") {
      return {
        ...start,
        x: clamp(start.x + dx, 0, 1 - start.width),
        y: clamp(start.y + dy, 0, 1 - start.height),
      };
    }
    const { sx, sy } = CORNER_INFO[kind];
    // The opposite corner stays put; the dragged corner follows the pointer.
    const anchorX = sx === 1 ? start.x : start.x + start.width;
    const anchorY = sy === 1 ? start.y : start.y + start.height;
    const pointX = clamp((sx === 1 ? start.x + start.width : start.x) + dx, 0, 1);
    const pointY = clamp((sy === 1 ? start.y + start.height : start.y) + dy, 0, 1);
    // Room from the anchor to the image edge in the direction the corner points.
    const roomX = sx === 1 ? 1 - anchorX : anchorX;
    const roomY = sy === 1 ? 1 - anchorY : anchorY;
    let w = clamp(sx === 1 ? pointX - anchorX : anchorX - pointX, MIN_CROP_SIDE, roomX);
    let h = clamp(sy === 1 ? pointY - anchorY : anchorY - pointY, MIN_CROP_SIDE, roomY);
    if (ratio) ({ w, h } = fitRatio(w, h, ratio, roomX, roomY));
    return { x: sx === 1 ? anchorX : anchorX - w, y: sy === 1 ? anchorY : anchorY - h, width: w, height: h };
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
    setCrop(moved(current.kind, current.start, dx, dy));
  }

  function handlePointerUp() {
    drag.current = null;
  }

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
    setCrop(moved(kind, crop, delta[0], delta[1]));
  }

  function chooseAspectRatio(id: AspectRatioId) {
    setAspectRatioId(id);
    const next = ratioOf(id, imageRatio);
    if (next) setCrop(largestCentred(crop, next));
  }

  function reset() {
    setAspectRatioId("free");
    setCrop(FULL_IMAGE);
  }

  const isFullImage = crop.x <= 0 && crop.y <= 0 && crop.width >= 1 && crop.height >= 1;

  return (
    <DialogStep
      top={
        <>
          <p className="typography-label text-primary">{imageLabel}</p>
          <p className="typography-body-sm text-secondary">
            Drag the frame or its corners. Only the area inside the frame is sent to the AI as reference.
          </p>
        </>
      }
      bottom={
        <>
          <div className="flex flex-wrap items-center gap-2">
            <p id={aspectRatioLabelId} className="mr-1 typography-label text-primary">
              Aspect ratio
            </p>
            {/* Toggle buttons rather than radios: each one also changes the frame at once. */}
            <div role="group" aria-labelledby={aspectRatioLabelId} className="flex flex-wrap gap-2">
              {ASPECT_RATIOS.map((option) => {
                const isActive = option.id === aspectRatioId;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => chooseAspectRatio(option.id)}
                    className={`rounded-full px-3 py-1.5 typography-label-sm focus-ring ${
                      isActive
                        ? "bg-zinc-800 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "bg-subtle text-secondary hover:text-primary"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <Button variant="tertiary" onClick={reset} className="ml-auto">
              Reset
            </Button>
          </div>
          <p className="mt-4 rounded-lg bg-subtle p-4 typography-body-sm text-secondary">
            The original image is not changed. You can adjust the area again before you generate.
          </p>
        </>
      }
      footer={
        <div className="flex flex-wrap items-center justify-end gap-3">
          {/* Announced while the frame is moved with the keyboard, so screen reader users hear the new size. */}
          <p aria-live="polite" className="mr-auto typography-body-sm text-secondary">
            {cropPixels && `Area: ${cropPixels}`}
          </p>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={() => onUse(isFullImage ? null : crop)}>Use this area</Button>
        </div>
      }
    >
      {/* From sm up the canvas fills the space between the intro and the aspect ratio row, so nothing scrolls. On mobile
          the step scrolls as a whole, so it gets a height of its own. */}
      <div className="h-[55dvh] rounded-lg bg-zinc-900 p-4 sm:h-full sm:min-h-60">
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
              alt={`${imageLabel}, to crop`}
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
              className="block size-full bg-zinc-100"
            />

            {/* overflow-hidden on the box keeps the dimming shadow to the image. */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div
                className="absolute shadow-[0_0_0_9999px_rgb(9_9_11/0.6)]"
                style={frameStyle(crop)}
              />
            </div>

            <div
              role="group"
              aria-label="Crop frame"
              className="absolute rounded-sm border-[1.5px] border-white"
              style={frameStyle(crop)}
            >
              {/* Rule of thirds, as in the design. */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/70" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/70" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/70" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/70" />
              </div>

              <button
                type="button"
                aria-label="Move frame. Use the arrow keys."
                onPointerDown={(e) => handlePointerDown(e, "move")}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onKeyDown={(e) => handleKeyDown(e, "move")}
                className="absolute inset-0 cursor-move focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              />

              {CORNERS.map((corner) => {
                const info = CORNER_INFO[corner];
                return (
                  <button
                    key={corner}
                    type="button"
                    aria-label={`Resize from the ${info.label} corner. Use the arrow keys.`}
                    onPointerDown={(e) => handlePointerDown(e, corner)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onKeyDown={(e) => handleKeyDown(e, corner)}
                    className={`absolute size-6 rounded-sm ${info.position} ${
                      info.sx === info.sy ? "cursor-nwse-resize" : "cursor-nesw-resize"
                    } focus-visible:outline-2 focus-visible:outline-blue-400`}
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
                className="pointer-events-none absolute mt-2 rounded-sm bg-zinc-950 px-2 py-1 text-[11px] font-medium text-white"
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

/** The ratio of shares for an aspect ratio option: a pixel ratio divided by the image's own. Null for "Free". */
function ratioOf(id: AspectRatioId, imageRatio: number): number | null {
  const option = ASPECT_RATIOS.find((o) => o.id === id);
  if (!option || option.ratio === null) return null;
  return option.ratio === "original" ? 1 : option.ratio / imageRatio;
}

/** Shrinks one side of a w × h frame so it has `ratio`, without going past the room to the image edge. */
function fitRatio(w: number, h: number, ratio: number, roomX: number, roomY: number): { w: number; h: number } {
  let width = w;
  let height = h;
  if (width / height > ratio) width = height * ratio;
  else height = width / ratio;
  // Never smaller than the minimum, unless the room to the edge does not allow it.
  if (width < MIN_CROP_SIDE) [width, height] = [MIN_CROP_SIDE, MIN_CROP_SIDE / ratio];
  if (height < MIN_CROP_SIDE) [width, height] = [MIN_CROP_SIDE * ratio, MIN_CROP_SIDE];
  if (width > roomX) [width, height] = [roomX, roomX / ratio];
  if (height > roomY) [width, height] = [roomY * ratio, roomY];
  return { w: width, h: height };
}

/** The largest frame with `ratio` that fits the image, centred where the current frame is. */
function largestCentred(current: CropArea, ratio: number): CropArea {
  const width = ratio >= 1 ? 1 : ratio;
  const height = ratio >= 1 ? 1 / ratio : 1;
  const centreX = current.x + current.width / 2;
  const centreY = current.y + current.height / 2;
  return {
    x: clamp(centreX - width / 2, 0, 1 - width),
    y: clamp(centreY - height / 2, 0, 1 - height),
    width,
    height,
  };
}

function frameStyle(crop: CropArea) {
  return {
    left: `${crop.x * 100}%`,
    top: `${crop.y * 100}%`,
    width: `${crop.width * 100}%`,
    height: `${crop.height * 100}%`,
  };
}

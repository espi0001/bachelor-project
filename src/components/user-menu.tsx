'use client';
/** User menu in the header: shows the signed-in user and opens on click, tap or Enter with links to the dashboard and logout. */

import { useEffect, useId, useRef, useState, type FocusEvent } from "react";
import Link from "next/link";
import { SignOutButton, useUser } from "@clerk/nextjs";

const ITEM_CLASSES =
  "block w-full cursor-pointer rounded-md px-3 py-2 text-left text-sm hover:bg-subtle focus-ring dark:hover:bg-zinc-800";

export function UserMenu() {
  const { user } = useUser();
  const name = user?.firstName ?? user?.primaryEmailAddress?.emailAddress ?? "Account";
  const [isOpen, setIsOpen] = useState(false);
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // While open: close on Escape (focus goes back to the button) or on a click outside the menu.
  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      const target = event.target;
      if (target instanceof Node && containerRef.current?.contains(target)) return;
      setIsOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      buttonRef.current?.focus();
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // Tabbing out of the menu closes it, so it never stays open behind the keyboard user.
  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setIsOpen(false);
  }

  return (
    <div ref={containerRef} className="relative" onBlur={handleBlur}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={menuId}
        onClick={() => setIsOpen((open) => !open)}
        className="flex cursor-pointer items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm font-medium hover:bg-subtle focus-ring dark:hover:bg-zinc-800"
      >
        <span
          aria-hidden="true"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-sm font-semibold uppercase text-on-brand"
        >
          {name.charAt(0)}
        </span>
        {name}
        <span aria-hidden="true" className="text-xs text-secondary">
          ▾
        </span>
      </button>

      <div id={menuId} hidden={!isOpen} className="absolute right-0 top-full z-10 pt-2">
        <nav
          aria-label="User menu"
          className="w-44 rounded-lg border border-default bg-background p-1 shadow-lg dark:border-white/15"
        >
          <Link href="/dashboard" className={ITEM_CLASSES} onClick={() => setIsOpen(false)}>
            Dashboard
          </Link>
          <SignOutButton>
            <button type="button" className={ITEM_CLASSES}>
              Log out
            </button>
          </SignOutButton>
        </nav>
      </div>
    </div>
  );
}

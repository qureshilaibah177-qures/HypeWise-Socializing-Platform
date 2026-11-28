import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useClickOutside } from '@/hooks/useClickOutside';
import { cn } from '@/utils/cn';

export interface DropdownItem {
  key: string;
  label: string;
  icon?: ReactNode;
  /** Renders the item as a router link. */
  to?: string;
  onSelect?: () => void;
  /** Styles the item as a destructive action. */
  danger?: boolean;
  /** Draw a divider above this item. */
  separatorBefore?: boolean;
}

interface DropdownProps {
  /** Accessible name for the trigger button. */
  label: string;
  trigger: ReactNode;
  items: DropdownItem[];
  align?: 'left' | 'right';
  /** Optional content rendered above the items (e.g. account summary). */
  header?: ReactNode;
  triggerClassName?: string;
  menuClassName?: string;
}

/** Menu button with keyboard support: Arrow keys, Home/End, Escape, Tab to leave. */
export function Dropdown({ label, trigger, items, align = 'right', header, triggerClassName, menuClassName }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useClickOutside(rootRef, () => close(), open);

  const focusItem = (index: number) => {
    const nodes = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (!nodes || nodes.length === 0) return;
    const next = (index + nodes.length) % nodes.length;
    nodes[next]?.focus();
  };

  useEffect(() => {
    if (open) focusItem(0);
  }, [open]);

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' && !open) {
      event.preventDefault();
      setOpen(true);
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const nodes = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const current = nodes.indexOf(document.activeElement as HTMLElement);
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusItem(current + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusItem(current - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusItem(0);
        break;
      case 'End':
        event.preventDefault();
        focusItem(nodes.length - 1);
        break;
      case 'Escape':
        event.preventDefault();
        close(true);
        break;
      case 'Tab':
        close();
        break;
    }
  };

  const itemClass = (danger?: boolean) =>
    cn(
      'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors',
      'focus:outline-none focus-visible:bg-surface-muted',
      danger ? 'text-danger hover:bg-danger/10 focus-visible:bg-danger/10' : 'text-ink hover:bg-surface-muted',
    );

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={onTriggerKeyDown}
        className={cn(
          'rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-electric',
          triggerClassName,
        )}
      >
        {trigger}
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          className={cn(
            'absolute z-50 mt-2 w-64 origin-top animate-scale-in rounded-2xl border border-line bg-surface p-1.5 shadow-pop',
            align === 'right' ? 'right-0' : 'left-0',
            menuClassName,
          )}
        >
          {header && <div className="mb-1.5 border-b border-line px-3 pb-3 pt-2">{header}</div>}
          {items.map((item) => (
            <div key={item.key} role="none">
              {item.separatorBefore && <div role="separator" className="my-1.5 h-px bg-line" />}
              {item.to ? (
                <Link role="menuitem" tabIndex={-1} to={item.to} onClick={() => close()} className={itemClass(item.danger)}>
                  {item.icon}
                  {item.label}
                </Link>
              ) : (
                <button
                  role="menuitem"
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    close(true);
                    item.onSelect?.();
                  }}
                  className={itemClass(item.danger)}
                >
                  {item.icon}
                  {item.label}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

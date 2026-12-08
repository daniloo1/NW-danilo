import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface LiquidSelectOption {
  value: string;
  label: string;
  color?: string;
}

interface LiquidSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: LiquidSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  alignMenu?: 'left' | 'right';
  size?: 'xs' | 'sm' | 'md';
}

export function LiquidSelect({
  value,
  onChange,
  options,
  placeholder = 'Seleziona...',
  disabled = false,
  className = '',
  alignMenu = 'left',
  size = 'sm',
}: LiquidSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const sizeCls =
    size === 'xs'
      ? 'px-2.5 py-1.5 text-xs'
      : size === 'md'
      ? 'px-3.5 py-2.5 text-sm'
      : 'px-3 py-2 text-xs sm:text-sm';

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        data-open={open ? 'true' : 'false'}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`lg-select w-full flex items-center justify-between gap-2 text-left font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${sizeCls}`}
      >
        <span className="flex items-center gap-2 truncate">
          {selected?.color && (
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: selected.color }}
            />
          )}
          <span className={selected ? 'text-white truncate' : 'text-slate-400 truncate'}>
            {selected?.label ?? placeholder}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-indigo-300' : ''
          }`}
        />
      </button>

      {open && (
        <div
          className={`lg-popover lg-animate-pop absolute z-50 mt-1.5 min-w-full w-max max-w-[280px] max-h-64 overflow-y-auto rounded-2xl p-1.5 space-y-0.5 ${
            alignMenu === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {options.length === 0 && (
            <div className="px-3 py-2 text-xs text-slate-400">Nessuna opzione</div>
          )}
          {options.map((opt) => {
            const isActive = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-left text-xs sm:text-sm transition cursor-pointer ${
                  isActive
                    ? 'bg-white/12 text-white font-semibold'
                    : 'text-zinc-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  {opt.color && (
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: opt.color }}
                    />
                  )}
                  <span className="truncate">{opt.label}</span>
                </span>
                {isActive && <Check className="h-3.5 w-3.5 text-indigo-300 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

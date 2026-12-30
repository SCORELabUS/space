import React, { Children, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiCheck, FiChevronDown } from 'react-icons/fi';

type Props = Pick<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'id' | 'name' | 'className' | 'disabled' | 'aria-label' | 'aria-describedby' | 'children'
> & {
  value?: string | number;
  onValueChange?: (value: string) => void;
};

export default function CustomSelect({
  children,
  value,
  onValueChange,
  name,
  className = '',
  ...props
}: Props) {
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const pointerMove = useRef(false);
  const search = useRef({ text: '', time: 0 });
  const [local, setLocal] = useState<string>();
  const [active, setActive] = useState<number | null>(null);
  const options = Children.toArray(children).flatMap(child => {
    if (!React.isValidElement<React.OptionHTMLAttributes<HTMLOptionElement>>(child)) return [];
    const label = Children.toArray(child.props.children).join('');
    return [{ label, value: String(child.props.value ?? label), disabled: child.props.disabled }];
  });
  const selected = Math.max(
    0,
    options.findIndex(o => o.value === String(value ?? local ?? ''))
  );
  const current = options[selected];
  const open = active !== null && !!current && !props.disabled;
  const enabled = options.map((_, i) => i).filter(i => !options[i].disabled);
  const start = enabled.includes(selected) ? selected : enabled[0];

  function choose(index: number) {
    if (!options[index] || options[index].disabled || trigger.current?.matches(':disabled')) return;
    setActive(null);
    trigger.current?.focus({ preventScroll: true });
    if (index === selected) return;
    if (value === undefined) setLocal(options[index].value);
    onValueChange?.(options[index].value);
  }

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current!;
    const list = menu.current!;
    // The top layer keeps the menu clear of scrolling tables and modal boundaries.
    list.showPopover?.();
    function position() {
      const rect = button.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 14;
      const above = rect.top - 14;
      list.style.minWidth = Math.min(window.innerWidth - 16, Math.max(rect.width, 144)) + 'px';
      const up = below < Math.min(list.scrollHeight + 2, 296) && above > below;
      list.style.maxHeight = Math.max(0, Math.min(up ? above : below, 296)) + 'px';
      list.style.left =
        Math.max(8, Math.min(rect.left, window.innerWidth - list.offsetWidth - 8)) + 'px';
      list.style.top = (up ? rect.top - list.offsetHeight - 6 : rect.bottom + 6) + 'px';
      list.style.transformOrigin = up ? 'bottom' : 'top';
    }
    function outside(event: Event) {
      if (!list.contains(event.target as Node) && !button.contains(event.target as Node))
        setActive(null);
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(button);
    observer.observe(list);
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open && active !== null && !pointerMove.current)
      menu.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function keyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    pointerMove.current = false;
    const { key } = event;
    if (key === 'Tab') return setActive(null);
    if (event.ctrlKey || event.metaKey || !enabled.length) return;
    if (key === 'Escape') {
      if (!open) return;
      event.stopPropagation();
      setActive(null);
    } else if (key === 'Enter' || key === ' ') {
      if (open) choose(active);
      else setActive(start);
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      const index = enabled.indexOf(active ?? start) + (key === 'ArrowDown' ? 1 : -1);
      setActive(open ? enabled[Math.max(0, Math.min(index, enabled.length - 1))] : start);
    } else if (key === 'Home' || key === 'End') {
      setActive(key === 'Home' ? enabled[0] : enabled[enabled.length - 1]);
    } else if (key.length === 1 && !event.altKey) {
      const now = Date.now();
      const prefix = now - search.current.time < 600 ? search.current.text : '';
      const text = prefix === key.toLowerCase() ? prefix : prefix + key.toLowerCase();
      search.current = { text, time: now };
      const from = (active ?? selected) + (text.length === 1 ? 1 : 0);
      const match = [...enabled.filter(i => i >= from), ...enabled.filter(i => i < from)].find(i =>
        options[i].label.toLowerCase().startsWith(text)
      );
      if (match !== undefined) setActive(match);
    } else return;
    event.preventDefault();
  }

  return (
    <>
      <button
        {...props}
        type="button"
        ref={trigger}
        role="combobox"
        className={`space-select cursor-pointer ${className}`}
        disabled={props.disabled || !enabled.length}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        onKeyDown={keyDown}
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          pointerMove.current = false;
          setActive(open ? null : start);
        }}
      >
        <span>{current?.label}</span>
        <FiChevronDown aria-hidden="true" />
      </button>
      {name && (
        <input type="hidden" name={name} value={current?.value ?? ''} disabled={props.disabled} />
      )}
      {open &&
        createPortal(
          <div
            ref={menu}
            id={listId}
            role="listbox"
            popover="manual"
            className="space-options"
            aria-label={
              props['aria-label'] ?? trigger.current?.labels?.[0]?.textContent ?? 'Options'
            }
            onMouseDown={event => event.preventDefault()}
          >
            {options.map((option, i) => (
              <div
                key={option.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={selected === i}
                aria-disabled={option.disabled}
                data-active={active === i}
                onPointerMove={event => {
                  if (event.pointerType !== 'mouse' || option.disabled) return;
                  pointerMove.current = true;
                  setActive(i);
                }}
                onClick={() => choose(i)}
              >
                <span>{option.label}</span>
                {selected === i && <FiCheck aria-hidden="true" />}
              </div>
            ))}
          </div>,
          trigger.current?.closest('dialog') ?? document.body
        )}
    </>
  );
}

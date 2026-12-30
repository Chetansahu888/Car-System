import { Children, Fragment, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

function textOf(node) {
  return Children.toArray(node).map(child => isValidElement(child) ? textOf(child.props.children) : String(child ?? '')).join('');
}

function readOptions(children, groupDisabled = false) {
  const options = [];
  Children.forEach(children, child => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment || child.type === 'optgroup') {
      options.push(...readOptions(child.props.children, groupDisabled || child.props.disabled));
    } else if (child.type === 'option') {
      const label = textOf(child.props.children);
      options.push({ value: String(child.props.value ?? label), label, disabled: Boolean(groupDisabled || child.props.disabled), hidden: child.props.hidden });
    }
  });
  return options;
}

// Retain the native field for form values, validation and existing change handlers.
export default function Select({ children, className = '', style, value, defaultValue, disabled, onChange, onInvalid, ...props }) {
  const id = useId();
  const nativeRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const listRef = useRef(null);
  const typeahead = useRef({ text: '', time: 0 });
  const [open, setOpen] = useState(false);
  const [localValue, setLocalValue] = useState(defaultValue);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [label, setLabel] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0, width: 0, maxHeight: 280 });
  const options = readOptions(children);
  const current = value !== undefined ? value : localValue;
  const selected = options.find(option => option.value === String(current)) || options[0];
  const filtered = options.map((option, index) => ({ ...option, index })).filter(option => !option.hidden && option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const enabled = filtered.filter(option => !option.disabled);
  const searchable = options.length > 7;

  useEffect(() => {
    const native = nativeRef.current;
    const group = native.closest('.form-group, .wg-work-select, label');
    setLabel(native.labels?.[0]?.textContent || group?.querySelector('.form-label')?.textContent || group?.firstChild?.textContent || '');
    const reset = () => {
      setOpen(false);
      setInvalid(false);
      queueMicrotask(() => setLocalValue(native.value));
    };
    native.form?.addEventListener('reset', reset);
    return () => native.form?.removeEventListener('reset', reset);
  }, []);

  useLayoutEffect(() => {
    if (!open || disabled) return;
    function place() {
      const rect = triggerRef.current.getBoundingClientRect();
      const viewport = window.visualViewport;
      const leftEdge = viewport?.offsetLeft || 0;
      const topEdge = viewport?.offsetTop || 0;
      const viewportWidth = viewport?.width || innerWidth;
      const bottomEdge = topEdge + (viewport?.height || innerHeight);
      const scrollArea = triggerRef.current.closest('.modal-body');
      const visible = scrollArea?.getBoundingClientRect();
      if (rect.bottom < Math.max(topEdge, visible?.top || 0) || rect.top > Math.min(bottomEdge, visible?.bottom ?? bottomEdge)) {
        setOpen(false);
        return;
      }
      const width = Math.min(rect.width, viewportWidth - 24);
      const below = bottomEdge - rect.bottom - 18;
      const above = rect.top - topEdge - 18;
      const up = below < 200 && above > below;
      const maxHeight = Math.max(0, Math.min(320, up ? above : below));
      setPosition({ left: Math.max(leftEdge + 12, Math.min(rect.left, leftEdge + viewportWidth - width - 12)), top: up ? undefined : rect.bottom + 6, bottom: up ? innerHeight - rect.top + 6 : undefined, width, maxHeight });
    }
    function outside(event) {
      if (!triggerRef.current.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false);
    }
    function scroll(event) { if (!menuRef.current?.contains(event.target)) place(); }
    place();
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', scroll, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', scroll, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [open, disabled]);

  useEffect(() => {
    if (!open) return;
    const option = document.getElementById(`${id}-option-${active}`);
    const list = listRef.current;
    if (option && list) {
      if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
      else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  }, [active, open, id]);

  function expand() {
    if (disabled) return;
    setQuery('');
    setActive(Math.max(0, options.indexOf(selected)));
    setOpen(true);
  }

  function choose(index) {
    const option = options[index];
    if (!option || option.disabled) return;
    const native = nativeRef.current;
    native.value = option.value;
    native.dispatchEvent(new Event('change', { bubbles: true }));
    setOpen(false);
    setInvalid(false);
    triggerRef.current.focus({ preventScroll: true });
  }

  function keyDown(event) {
    const searching = event.target.tagName === 'INPUT';
    if (event.key === 'Escape') {
      if (open) { event.preventDefault(); event.stopPropagation(); setOpen(false); triggerRef.current.focus({ preventScroll: true }); }
    } else if (event.key === 'Tab') {
      // Search is an optional focus target inside the portal; let Tab leave the field.
      setOpen(false);
      if (searching) triggerRef.current.focus({ preventScroll: true });
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && !(searching && ['Home', 'End'].includes(event.key))) {
      event.preventDefault();
      if (!open) { expand(); return; }
      const at = enabled.findIndex(option => option.index === active);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 : event.key === 'ArrowDown' ? (at + 1) % enabled.length : (at <= 0 ? enabled.length - 1 : at - 1);
      setActive(enabled[next]?.index ?? -1);
    } else if (event.key === 'Enter' || (!searching && event.key === ' ')) {
      event.preventDefault();
      if (open) choose(active); else expand();
    } else if (!searching && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const now = event.timeStamp;
      typeahead.current = { text: now - typeahead.current.time > 650 ? event.key : typeahead.current.text + event.key, time: now };
      const found = options.findIndex(option => !option.disabled && !option.hidden && option.label.toLocaleLowerCase().startsWith(typeahead.current.text.toLocaleLowerCase()));
      if (found >= 0) { if (open) setActive(found); else choose(found); }
    }
  }

  return (
    <span className={`select-control ${className}${disabled ? ' is-disabled' : ''}${invalid ? ' error' : ''}`} style={{ ...style, '--select-height': style?.height ? `${parseFloat(style.height)}px` : undefined }}>
      <select {...props} ref={nativeRef} className="select-native" value={value} defaultValue={defaultValue} disabled={disabled} aria-hidden="true" tabIndex={-1}
        onFocus={() => triggerRef.current?.focus()}
        onChange={event => { setLocalValue(event.target.value); setInvalid(false); onChange?.(event); }}
        onInvalid={event => { event.preventDefault(); setInvalid(true); triggerRef.current.focus(); onInvalid?.(event); }}>
        {children}
      </select>
      <button ref={triggerRef} type="button" role="combobox" className="select-trigger" disabled={disabled} aria-label={props['aria-label'] || label || selected?.label || 'Select an option'}
        aria-expanded={open && !disabled} aria-controls={open ? `${id}-list` : undefined} aria-haspopup="listbox" aria-required={props.required || undefined}
        aria-invalid={invalid || props['aria-invalid'] || className.includes('error') || undefined} aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
        title={selected?.label} onKeyDown={keyDown} onClick={() => open ? setOpen(false) : expand()}>
        <span className={`select-value${!selected?.value ? ' is-placeholder' : ''}`}>{selected?.label || 'Select an option'}</span>
        <ChevronDown size={16} className={open ? 'select-chevron is-open' : 'select-chevron'} />
      </button>
      {open && !disabled && createPortal(
        <div ref={menuRef} className="select-menu" style={position} onKeyDown={keyDown}>
          {searchable && <label className="select-search"><Search size={16} /><input type="text" value={query} placeholder="Search options…" aria-label={`Search ${label || 'options'}`} autoComplete="off"
            onChange={event => { const text = event.target.value; setQuery(text); setActive(options.findIndex(option => !option.hidden && !option.disabled && option.label.toLocaleLowerCase().includes(text.toLocaleLowerCase()))); }} /></label>}
          <div ref={listRef} id={`${id}-list`} className="select-options" role="listbox" aria-label={label || props['aria-label'] || 'Options'}>
            {filtered.map(option => <div key={option.index} id={`${id}-option-${option.index}`} role="option" aria-selected={selected?.value === option.value} aria-disabled={option.disabled || undefined}
              className={`select-option${active === option.index ? ' is-active' : ''}`} onPointerMove={() => !option.disabled && setActive(option.index)}
              onMouseDown={event => event.preventDefault()} onClick={() => choose(option.index)}>
              <span>{option.label}</span>{selected?.value === option.value && <Check size={16} />}
            </div>)}
            {!filtered.length && <p className="select-no-results">No matching options</p>}
          </div>
        </div>, document.body
      )}
    </span>
  );
}

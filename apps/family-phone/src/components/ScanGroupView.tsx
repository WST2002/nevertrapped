import type { ReactNode } from 'react';

export interface ScanItemView {
  /** Local item id, for example "call". */
  id: string;
  /** Visible label. Also the accessible name. */
  label: ReactNode;
  onSelect: () => void;
  /** When set, the control is a real link (for example a 	el: link). */
  href?: string;
  /** Extra class names added after `scan-item`. */
  className?: string;
}

export interface ScanGroupViewProps {
  /** Local group id, for example "actions". */
  id: string;
  /** Optional visible heading. */
  label?: string;
  items: readonly ScanItemView[];
  /** Large centred buttons, for screens with only a few choices. */
  big?: boolean;
}

/** One group of controls. Each control carries `data-scan-id="group/item"`. */
export function ScanGroupView({ id, label, items, big = false }: ScanGroupViewProps) {
  return (
    <div className={big ? 'scan-group scan-group-big' : 'scan-group'} data-scan-group={id} role="group" aria-label={label ?? id}>
      {label ? <p className="scan-group-label">{label}</p> : null}
      {items.map((item) =>
        item.href ? (
          <a
            key={item.id}
            className={item.className ? `scan-item ${item.className}` : 'scan-item'}
            href={item.href}
            data-scan-id={`${id}/${item.id}`}
            onClick={item.onSelect}
          >
            {item.label}
          </a>
        ) : (
        <button
          key={item.id}
          type="button"
          className="scan-item"
          data-scan-id={`${id}/${item.id}`}
          onClick={item.onSelect}
        >
          {item.label}
        </button>
        ),
      )}
    </div>
  );
}

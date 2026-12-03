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
  /** A large picture shown with the label. Hidden from screen readers; the label stays the name. */
  icon?: string;
}

export interface ScanGroupViewProps {
  /** Local group id, for example "actions". */
  id: string;
  /** Optional visible heading. */
  label?: string;
  items: readonly ScanItemView[];
  /** Large centred buttons, for screens with only a few choices. */
  big?: boolean;
  /** Big tiles in a grid, for the Home_Screen's main actions. */
  tiles?: boolean;
}

function groupClass(big: boolean, tiles: boolean, single: boolean): string {
  if (tiles) return 'scan-group scan-group-tiles';
  if (big) return 'scan-group scan-group-big';
  return single ? 'scan-group scan-group-single' : 'scan-group';
}

function itemContent(item: ScanItemView): ReactNode {
  if (!item.icon) return item.label;
  return (
    <>
      <span className="scan-item-icon" aria-hidden="true">
        {item.icon}
      </span>
      <span className="scan-item-text">{item.label}</span>
    </>
  );
}

/** With a picture, the label alone is the accessible name. */
function nameOf(item: ScanItemView): string | undefined {
  return item.icon && typeof item.label === 'string' ? item.label : undefined;
}

/** One group of controls. Each control carries `data-scan-id="group/item"`. */
export function ScanGroupView({ id, label, items, big = false, tiles = false }: ScanGroupViewProps) {
  return (
    <div className={groupClass(big, tiles, items.length === 1)} data-scan-group={id} role="group" aria-label={label ?? id}>
      {label ? <p className="scan-group-label">{label}</p> : null}
      {items.map((item) =>
        item.href ? (
          <a
            key={item.id}
            className={item.className ? `scan-item ${item.className}` : 'scan-item'}
            href={item.href}
            data-scan-id={`${id}/${item.id}`}
            aria-label={nameOf(item)}
            onClick={item.onSelect}
          >
            {itemContent(item)}
          </a>
        ) : (
        <button
          key={item.id}
          type="button"
          className="scan-item"
          data-scan-id={`${id}/${item.id}`}
          aria-label={nameOf(item)}
          onClick={item.onSelect}
        >
          {itemContent(item)}
        </button>
        ),
      )}
    </div>
  );
}

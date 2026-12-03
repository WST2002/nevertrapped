export interface ScanItemView {
  /** Local item id, for example "i-am-thirsty". */
  id: string;
  /** Visible label. Also the accessible name. */
  label: string;
  onSelect: () => void;
  /** Optional decorative emoji for this item; overrides the group icon. */
  icon?: string;
}

export interface ScanGroupViewProps {
  /** Local group id, for example "needs". */
  id: string;
  /** Optional visible heading. */
  label?: string;
  /** Optional decorative emoji shown before each item label. */
  icon?: string;
  items: readonly ScanItemView[];
}

/**
 * One group of controls. Each control carries `data-scan-id="group/item"`.
 * The controls sit in their own box, so a layout can grid them while the
 * engine's Back and Pause steps, added to the group, get a row of their own.
 */
export function ScanGroupView({ id, label, icon, items }: ScanGroupViewProps) {
  return (
    <div
      className="scan-group"
      data-scan-group={id}
      role="group"
      aria-label={label ?? id}
    >
      {label ? <p className="scan-group-label">{label}</p> : null}
      <div className="scan-items">
        {items.map((item) => {
          const itemIcon = item.icon ?? icon;
          return (
            <button
              key={item.id}
              type="button"
              className="scan-item"
              data-scan-id={`${id}/${item.id}`}
              aria-label={itemIcon ? item.label : undefined}
              onClick={item.onSelect}
            >
              {itemIcon ? (
                <span className="item-icon" aria-hidden="true">
                  {itemIcon}
                </span>
              ) : null}
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface ScanItemView {
  /** Local item id, for example "i-am-thirsty". */
  id: string;
  /** Visible label. Also the accessible name. */
  label: string;
  onSelect: () => void;
}

export interface ScanGroupViewProps {
  /** Local group id, for example "needs". */
  id: string;
  /** Optional visible heading. */
  label?: string;
  items: readonly ScanItemView[];
}

/** One group of controls. Each control carries `data-scan-id="group/item"`. */
export function ScanGroupView({ id, label, items }: ScanGroupViewProps) {
  return (
    <div className="scan-group" data-scan-group={id} role="group" aria-label={label ?? id}>
      {label ? <p className="scan-group-label">{label}</p> : null}
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="scan-item"
          data-scan-id={`${id}/${item.id}`}
          onClick={item.onSelect}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

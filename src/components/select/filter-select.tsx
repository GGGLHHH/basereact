import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from '@gedatou/cadenza-ui'

/** 工具栏里的筛选下拉。 */
export function FilterSelect<V extends string>({
  className = 'w-36',
  items,
  label,
  onChange,
  value,
}: {
  className?: string
  items: readonly { label: string; value: V }[]
  /** 无障碍名。 */
  label: string
  value: V
  onChange: (value: V) => void
}) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={next => {
        if (next !== null) {
          onChange(next)
        }
      }}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectPopup>
        {items.map(item => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  )
}

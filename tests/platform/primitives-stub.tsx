import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'

export function Menu({ open, anchor, items, selectedId, onSelect }: {
  open: boolean
  anchor: ReactNode
  items: ReadonlyArray<{ id: string; label: string }>
  selectedId?: string
  onSelect: (id: string) => void
}) {
  return (
    <>
      {anchor}
      {open && (
        <div data-testid="menu-items">
          {items.map(item => (
            <button
              key={item.id}
              type="button"
              data-testid={`menu-item-${item.id}`}
              data-active={item.id === selectedId ? 'true' : undefined}
              onClick={() => { onSelect(item.id) }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

export function Button({ variant, size, className, children, ...rest }: {
  variant?: string
  size?: string
  className?: string | undefined
  children?: ReactNode
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={className} {...rest}>
      {children}
    </button>
  )
}

export function Switch({ checked, onChange, label, disabled, title, className }: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
  title?: string
  className?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      title={title}
      className={className}
      onClick={() => { onChange(!checked) }}
    />
  )
}

export const Input = forwardRef<HTMLInputElement, {
  icon?: ReactNode
  className?: string
} & InputHTMLAttributes<HTMLInputElement>>(function Input({ icon: _icon, ...rest }, ref) {
  return <input ref={ref} {...rest} />
})

export const IconAgentPresetOutlineRegular = (_props: { size?: number; className?: string }) => null
export const IconChevronDownOutlineRegular = (_props: { size?: number; className?: string }) => null
export const IconCheckOutlineRegular = (_props: { size?: number; className?: string }) => null
export const IconQuestionOutlineRegular = (_props: { size?: number; className?: string }) => null
export const IconSpeakerOutlineMedium = (_props: { size?: number; className?: string }) => null
export const IconSpeakerOutlineRegular = (_props: { size?: number; className?: string }) => null
export const IconWarningOutlineRegular = (_props: { size?: number; className?: string }) => null
